import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, Text, View } from 'react-native';
import { FadeOut, SlideOutLeft, SlideOutRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  interact,
  isRateLimited,
  loadFeed,
  undoLastPass,
  updateApproxLocation,
  type Candidate,
  type LikeTarget,
} from '@/lib/discovery';
import type { PriceRange } from '@meet-and-eat/shared';
import type { Intent } from '@/lib/onboarding-rules';
import { priceButtonA11y, priceButtonText } from '@/lib/price-range-rules';
import { loadMyPriceState } from '@/lib/price-ranges';
import { loadLikeQuota, loadMyExtras } from '@/lib/profile-extras';
import {
  canUseIntentFilter,
  cleanIntentFilter,
  consumeLike,
  errorMessage,
  intentFilterA11y,
  isDailyLimit,
  isUnavailable,
  LIMIT_REACHED_TEXT,
  LIMIT_REACHED_TITLE,
  QUOTA_RETRY_DELAYS_MS,
  quotaRefreshDelay,
  UNAVAILABLE_MESSAGE,
  type ActOutcome,
  type LikeQuota,
} from '@/lib/profile-extras-rules';
import { Button, IconButton } from '@/ui/Button';
import { CandidateCard } from '@/ui/CandidateCard';
import { ErrorText, PrimaryButton, ScrollScreen } from '@/ui/components';
import { EmptyState } from '@/ui/EmptyState';
import { IntentFilterSheet } from '@/ui/IntentFilterSheet';
import { Logo } from '@/ui/Logo';
import { PriceRangeSheet } from '@/ui/PriceRangeSheet';
import { ProfileDetail } from '@/ui/ProfileDetail';
import { SkeletonGroup } from '@/ui/Skeleton';
import { SwipeDeck, type SwipeDeckHandle, type SwipeDirection } from '@/ui/SwipeDeck';
import { colors, radii, spacing, type as typography } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

function BrandBar({ right, below }: { right?: ReactNode; below?: ReactNode }) {
  return (
    <View style={styles.brandBarWrap}>
      <View style={styles.brandBar}>
        <Logo size={32} />
        {right ?? null}
      </View>
      {below ? <View style={styles.toolbar}>{below}</View> : null}
    </View>
  );
}

type State = 'carregando' | 'sem_localizacao' | 'pronto';

interface FeedResult {
  state: State;
  feed: Candidate[];
  error: string | null;
}

async function fetchFeed(): Promise<FeedResult> {
  try {
    if ((await updateApproxLocation()) === 'negada') {
      return { state: 'sem_localizacao', feed: [], error: null };
    }
    return { state: 'pronto', feed: await loadFeed(), error: null };
  } catch {
    return { state: 'pronto', feed: [], error: 'Não foi possível carregar a descoberta.' };
  }
}

export default function DiscoverScreen() {
  const reduced = useReducedMotion();
  const [state, setState] = useState<State>('carregando');
  const [feed, setFeed] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Candidate | null>(null);
  const [exitDir, setExitDir] = useState<SwipeDirection>('pass');
  const deck = useRef<SwipeDeckHandle>(null);
  /**
   * Guardas síncronas (QA #26 P2-1): botões, ações de acessibilidade, gesto e o perfil
   * detalhado podem disparar no mesmo tick, antes de `busy` re-renderizar. `inFlight` guarda o
   * id do cartão com RPC em andamento; `acted` guarda os ids já registrados com sucesso.
   */
  const inFlight = useRef<string | null>(null);
  const acted = useRef(new Set<string>());
  const undoing = useRef(false);
  /** Cota do dia (US-63), sempre do servidor; null = ainda não carregou (o servidor garante). */
  const [quota, setQuota] = useState<LikeQuota | null>(null);
  /** Rótulos das minhas respostas, para "curtiu sua resposta …" (US-65). */
  const [myPrompts, setMyPrompts] = useState<Record<string, string>>({});
  const exhausted = quota !== null && quota.remaining <= 0;
  /** Filtro de intenção (US-62): só para quem não é amizade; vazio = desligado. */
  const [myIntent, setMyIntent] = useState<Intent | null>(null);
  const [intentFilter, setIntentFilter] = useState<Intent[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterOn = canUseIntentFilter(myIntent) && intentFilter.length > 0;
  /** M14-02 (D-42, D49-02): faixa do perfil e troca rápida no topo; null = ainda não carregou. */
  const [prices, setPrices] = useState<PriceRange[] | null>(null);
  const [priceVisible, setPriceVisible] = useState<boolean | null>(null);
  const [priceOpen, setPriceOpen] = useState(false);

  const loadPrice = useCallback(() => {
    loadMyPriceState()
      .then((p) => {
        setPrices(p.ranges);
        setPriceVisible(p.visible);
      })
      .catch(() => undefined); // sem a faixa, o botão não aparece; o Descobrir segue funcionando
  }, []);

  useEffect(() => {
    loadPrice();
  }, [loadPrice]);

  useEffect(() => {
    let active = true;
    loadMyExtras()
      .then((e) => {
        if (!active) return;
        setQuota(e.like_quota);
        setMyPrompts(Object.fromEntries(e.prompts.map((p) => [p.id, p.prompt])));
        setMyIntent(e.intent);
        setIntentFilter(cleanIntentFilter(e.intent_filter));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const refreshQuota = useCallback(() => {
    loadLikeQuota()
      .then(setQuota)
      .catch(() => undefined);
  }, []);

  // P3-2 (QA #43): a cota vira à meia-noite de Recife mesmo com a tela aberta — um timer até o
  // `resets_at` do servidor e uma recarga ao voltar do segundo plano (o timer não roda em segundo plano)
  const resetsAt = quota?.resets_at;
  useEffect(() => {
    const delay = quotaRefreshDelay(resetsAt, Date.now());
    if (delay === null) return;
    let alive = true;
    let attempt = 0;
    let t: ReturnType<typeof setTimeout>;
    // GK45-3: se a recarga falhar, tenta de novo algumas vezes (o servidor protege o limite)
    const run = () => {
      loadLikeQuota()
        .then((q) => alive && setQuota(q))
        .catch(() => {
          const wait = QUOTA_RETRY_DELAYS_MS[attempt++];
          if (alive && wait !== undefined) t = setTimeout(run, wait);
        });
    };
    t = setTimeout(run, delay);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [resetsAt]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refreshQuota();
    });
    return () => sub.remove();
  }, [refreshQuota]);

  const apply = useCallback((r: FeedResult) => {
    setFeed(r.feed);
    setError(r.error);
    setState(r.state);
  }, []);

  useEffect(() => {
    let active = true;
    fetchFeed().then((r) => active && apply(r));
    return () => {
      active = false;
    };
  }, [apply]);

  // ao voltar da denúncia/match, recarrega o feed (quem foi bloqueado some)
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      loadFeed()
        .then((f) => setFeed(f))
        .catch(() => undefined);
      refreshQuota(); // a cota pode ter zerado à meia-noite (America/Recife)
      loadPrice(); // a faixa ou a visibilidade podem ter mudado em Perfil (M14-03)
    }, [refreshQuota, loadPrice]),
  );

  function refresh() {
    setError(null);
    setState('carregando');
    void fetchFeed().then(apply);
  }

  const current = feed[0];
  const next = feed[1];

  /**
   * Mesmas RPCs de antes (interact / undo_last_pass); gesto, botões e "Curtir isto" passam por
   * aqui. A ação vale sempre para `person`, o perfil que a pessoa tinha na frente (cartão do topo
   * ou perfil aberto) — nunca para o que estiver em `feed[0]` na hora (GK #43 P3-4: o feed pode
   * recarregar com o perfil aberto). Devolve `ok`, `busy` (nada enviado) ou o erro em pt-BR.
   */
  async function act(
    person: Candidate | null | undefined,
    type: SwipeDirection,
    opts: { fromGesture?: boolean; target?: LikeTarget } = {},
  ): Promise<ActOutcome> {
    const { fromGesture = false, target } = opts;
    if (!person || acted.current.has(person.profile_id)) {
      return { status: 'error', message: UNAVAILABLE_MESSAGE };
    }
    if (inFlight.current !== null) {
      if (fromGesture) deck.current?.reset();
      return { status: 'busy' };
    }
    if (type === 'like' && exhausted) {
      // curtidas do dia esgotadas: nada é enviado; passar continua liberado
      if (fromGesture) deck.current?.reset();
      AccessibilityInfo.announceForAccessibility(`${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}`);
      return { status: 'error', message: `${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}` };
    }
    inFlight.current = person.profile_id;
    setError(null);
    setBusy(true);
    setExitDir(type);
    try {
      const matchId = target
        ? await interact(person.profile_id, type, target)
        : await interact(person.profile_id, type);
      acted.current.add(person.profile_id);
      setFeed((f) => f.filter((c) => c.profile_id !== person.profile_id));
      setCanUndo(type === 'pass');
      if (type === 'like') {
        setQuota((q) => (q ? consumeLike(q) : q));
        refreshQuota();
      }
      setDetail((d) => (d?.profile_id === person.profile_id ? null : d));
      if (matchId) router.push({ pathname: '/match/[id]', params: { id: matchId, novo: '1' } });
      return { status: 'ok' };
    } catch (e) {
      if (fromGesture) deck.current?.reset();
      let message: string;
      if (isDailyLimit(e)) {
        setQuota((q) => (q ? { ...q, used: q.limit, remaining: 0 } : q));
        refreshQuota();
        message = `${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}`;
      } else if (isUnavailable(e)) {
        // erro único e neutro (QA #40 P2): o cartão sai da pilha sem explicar o motivo
        acted.current.add(person.profile_id);
        setFeed((f) => f.filter((c) => c.profile_id !== person.profile_id));
        setDetail((d) => (d?.profile_id === person.profile_id ? null : d));
        message = UNAVAILABLE_MESSAGE;
      } else {
        message = isRateLimited(e)
          ? 'Calma! Muitas ações em pouco tempo. Tente em um minuto.'
          : errorMessage(e, 'Não foi possível registrar.');
      }
      // erro de "Curtir isto" aparece no formulário do comentário; o resto, na tela
      if (!target || isUnavailable(e)) setError(message);
      return { status: 'error', message };
    } finally {
      inFlight.current = null;
      setBusy(false);
    }
  }

  async function undo() {
    if (undoing.current || inFlight.current !== null) return;
    undoing.current = true;
    try {
      const restored = await undoLastPass();
      setCanUndo(false);
      // a pessoa devolvida pode ser avaliada de novo
      acted.current.delete(restored);
      setFeed(await loadFeed());
    } catch {
      setCanUndo(false);
    } finally {
      undoing.current = false;
    }
  }

  function report(target: Candidate) {
    setDetail(null);
    router.push({ pathname: '/report', params: { target: target.profile_id, context: 'card' } });
  }

  if (state === 'carregando') {
    return (
      <ScrollScreen header={<BrandBar />}>
        <SkeletonGroup variant="card" accessibilityLabel="Carregando" />
      </ScrollScreen>
    );
  }

  if (state === 'sem_localizacao') {
    return (
      <ScrollScreen header={<BrandBar />}>
        <EmptyState
          icon="location-outline"
          title="Precisamos da sua região"
          text="Usamos só a localização aproximada (cerca de 1 km) para mostrar pessoas e restaurantes perto de você. Ninguém vê onde você está."
          action={{ label: 'Permitir localização', onPress: refresh }}
        />
      </ScrollScreen>
    );
  }

  const filterButton = canUseIntentFilter(myIntent) ? (
    <IconButton
      icon={filterOn ? 'funnel' : 'funnel-outline'}
      tone={filterOn ? 'accent' : 'neutral'}
      accessibilityLabel={intentFilterA11y(filterOn ? intentFilter : [])}
      onPress={() => setFilterOpen(true)}
      testID="intent-filter"
    />
  ) : null;

  const priceButton =
    prices && prices.length > 0 ? (
      <Button
        title={priceButtonText(prices)}
        variant="secondary"
        icon="wallet-outline"
        accessibilityLabel={priceButtonA11y(prices)}
        onPress={() => setPriceOpen(true)}
        testID="price-quick-switch"
      />
    ) : null;

  const priceSheet = prices ? (
    <PriceRangeSheet
      visible={priceOpen}
      value={prices}
      priceVisible={priceVisible}
      onClose={() => setPriceOpen(false)}
      onSaved={(next) => {
        setPrices(next);
        setPriceOpen(false);
        refresh(); // o score e a ordem do feed podem mudar (R-P3, R-P5)
      }}
      onOpenVisibility={() => {
        setPriceOpen(false);
        router.push('/edit/food-visibility');
      }}
    />
  ) : null;

  const filterSheet = (
    <IntentFilterSheet
      visible={filterOpen}
      value={intentFilter}
      onClose={() => setFilterOpen(false)}
      onSaved={(next) => {
        setIntentFilter(next);
        setFilterOpen(false);
        refresh();
      }}
    />
  );

  /**
   * Perfil aberto: também no ramo sem cartões (GK45-1). Antes, com o feed vazio o perfil sumia mas
   * `detail` continuava setado e reaparecia sozinho na próxima carga; agora ele segue visível até a
   * pessoa fechar ou agir (a ação vai para o perfil aberto, P3-4).
   */
  const profileDetail = (
    <ProfileDetail
      candidate={detail}
      busy={busy}
      onClose={() => setDetail(null)}
      onReport={() => detail && report(detail)}
      onLike={() => {
        // a ação vai para o perfil aberto, mesmo que o feed tenha recarregado (P3-4)
        const opened = detail;
        setDetail(null);
        void act(opened, 'like');
      }}
      onPass={() => {
        const opened = detail;
        setDetail(null);
        void act(opened, 'pass');
      }}
      onLikeTarget={(t) => act(detail, 'like', { target: t })}
      likesExhausted={exhausted}
      likedMeTargetLabel={detail ? likedMeLabel(detail) : null}
    />
  );

  if (!current) {
    return (
      <ScrollScreen header={<BrandBar right={filterButton} below={priceButton} />}>
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <PrimaryButton title="Tentar de novo" onPress={refresh} />
          </>
        ) : filterOn ? (
          <EmptyState
            icon="funnel-outline"
            illustration="descobrir"
            title="Amplie seus filtros"
            text="Ninguém por perto com as intenções que você escolheu agora. Inclua outras opções ou desligue o filtro."
            action={{ label: 'Ajustar filtro', onPress: () => setFilterOpen(true) }}
          />
        ) : (
          <EmptyState
            icon="restaurant-outline"
            illustration="descobrir"
            title="Ninguém por perto agora"
            text="Você já viu todo mundo compatível na sua região. Amplie o raio ou volte mais tarde: gente nova chega toda semana."
            action={{ label: 'Atualizar', onPress: refresh }}
            secondaryAction={{
              label: 'Ampliar raio',
              onPress: () => router.push('/edit/availability'),
            }}
          />
        )}
        {canUndo ? (
          <View style={styles.undoAlone}>
            <IconButton
              icon="arrow-undo"
              accessibilityLabel="Desfazer último passar"
              onPress={() => void undo()}
            />
          </View>
        ) : null}
        {profileDetail}
        {filterSheet}
        {priceSheet}
      </ScrollScreen>
    );
  }

  function likedMeLabel(c: Candidate): string | null {
    const lm = c.liked_me;
    return lm && lm.target_kind === 'resposta' ? (myPrompts[lm.target_ref] ?? null) : null;
  }

  const exiting = reduced
    ? FadeOut.duration(150)
    : exitDir === 'like'
      ? SlideOutRight.duration(220)
      : SlideOutLeft.duration(220);

  return (
    <SafeAreaView style={styles.screen}>
      <BrandBar right={filterButton} below={priceButton} />
      <View style={styles.deckArea}>
        <SwipeDeck
          ref={deck}
          topKey={current.profile_id}
          reducedMotion={reduced}
          enabled={!busy}
          exiting={exiting}
          onSwipe={(dir) => void act(current, dir, { fromGesture: true })}
          top={
            <CandidateCard
              candidate={current}
              likedMeTargetLabel={likedMeLabel(current)}
              onOpenProfile={() => setDetail(current)}
              onLike={() => void act(current, 'like')}
              onPass={() => void act(current, 'pass')}
            />
          }
          behind={next ? <CandidateCard candidate={next} behind /> : undefined}
        />
      </View>
      {error ? (
        <View style={styles.error}>
          <ErrorText>{error}</ErrorText>
        </View>
      ) : null}
      {exhausted ? (
        <View style={styles.limit} accessible accessibilityLiveRegion="polite" testID="like-limit">
          <Text style={styles.limitTitle}>{LIMIT_REACHED_TITLE}</Text>
          <Text style={styles.limitText}>{LIMIT_REACHED_TEXT}</Text>
        </View>
      ) : null}
      {/* D-34: o número de curtidas do dia é métrica interna — nenhum contador na tela */}
      <View style={styles.actions}>
        <IconButton
          icon="arrow-undo"
          accessibilityLabel="Desfazer último passar"
          onPress={() => void undo()}
          disabled={!canUndo || busy}
          tone="accent"
        />
        <IconButton
          icon="close"
          size="lg"
          accessibilityLabel="Passar"
          onPress={() => void act(current, 'pass')}
          disabled={busy}
          haptics="light"
        />
        <IconButton
          icon="heart"
          size="lg"
          tone="primary"
          accessibilityLabel="Curtir"
          onPress={() => void act(current, 'like')}
          disabled={busy || exhausted}
          haptics="medium"
        />
        <IconButton
          icon="flag-outline"
          accessibilityLabel="Denunciar"
          onPress={() => report(current)}
        />
      </View>
      {profileDetail}
      {filterSheet}
      {priceSheet}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  brandBarWrap: { backgroundColor: colors.background },
  toolbar: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 4,
    backgroundColor: colors.background,
  },
  deckArea: { flex: 1, paddingHorizontal: spacing.sm + 4 },
  error: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg - 4,
    paddingVertical: spacing.md,
  },
  undoAlone: { alignItems: 'center' },
  limit: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    padding: spacing.md,
    gap: spacing.xxs,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
  },
  limitTitle: { ...typography.bodyStrong, color: colors.text },
  limitText: { ...typography.small, color: colors.text },
});
