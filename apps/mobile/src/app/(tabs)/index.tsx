import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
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
import { loadLikeQuota, loadMyExtras } from '@/lib/profile-extras';
import {
  consumeLike,
  errorMessage,
  isDailyLimit,
  isUnavailable,
  LIMIT_REACHED_TEXT,
  LIMIT_REACHED_TITLE,
  quotaA11y,
  quotaLabel,
  UNAVAILABLE_MESSAGE,
  type LikeQuota,
} from '@/lib/profile-extras-rules';
import { IconButton } from '@/ui/Button';
import { CandidateCard } from '@/ui/CandidateCard';
import { ErrorText, PrimaryButton, ScrollScreen } from '@/ui/components';
import { EmptyState } from '@/ui/EmptyState';
import { Logo } from '@/ui/Logo';
import { ProfileDetail } from '@/ui/ProfileDetail';
import { SkeletonGroup } from '@/ui/Skeleton';
import { SwipeDeck, type SwipeDeckHandle, type SwipeDirection } from '@/ui/SwipeDeck';
import { colors, radii, spacing, type as typography } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

function BrandBar() {
  return (
    <View style={styles.brandBar}>
      <Logo size={32} />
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

  useEffect(() => {
    let active = true;
    loadMyExtras()
      .then((e) => {
        if (!active) return;
        setQuota(e.like_quota);
        setMyPrompts(Object.fromEntries(e.prompts.map((p) => [p.id, p.prompt])));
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
    }, [refreshQuota]),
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
   * aqui. Devolve `null` quando deu certo ou a mensagem de erro (pt-BR, neutra).
   */
  async function act(
    type: SwipeDirection,
    fromGesture = false,
    target?: LikeTarget,
  ): Promise<string | null> {
    const person = current;
    if (!person || inFlight.current !== null || acted.current.has(person.profile_id)) {
      if (fromGesture && person && !acted.current.has(person.profile_id)) deck.current?.reset();
      return null;
    }
    if (type === 'like' && exhausted) {
      // curtidas do dia esgotadas: nada é enviado; passar continua liberado
      if (fromGesture) deck.current?.reset();
      AccessibilityInfo.announceForAccessibility(`${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}`);
      return `${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}`;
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
      setDetail(null);
      if (matchId) router.push({ pathname: '/match/[id]', params: { id: matchId, novo: '1' } });
      return null;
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
        setDetail(null);
        message = UNAVAILABLE_MESSAGE;
      } else {
        message = isRateLimited(e)
          ? 'Calma! Muitas ações em pouco tempo. Tente em um minuto.'
          : errorMessage(e, 'Não foi possível registrar.');
      }
      // erro de "Curtir isto" aparece no formulário do comentário; o resto, na tela
      if (!target || isUnavailable(e)) setError(message);
      return message;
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

  if (!current) {
    return (
      <ScrollScreen header={<BrandBar />}>
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <PrimaryButton title="Tentar de novo" onPress={refresh} />
          </>
        ) : (
          <EmptyState
            icon="restaurant-outline"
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
      <BrandBar />
      <View style={styles.deckArea}>
        <SwipeDeck
          ref={deck}
          topKey={current.profile_id}
          reducedMotion={reduced}
          enabled={!busy}
          exiting={exiting}
          onSwipe={(dir) => void act(dir, true)}
          top={
            <CandidateCard
              candidate={current}
              likedMeTargetLabel={likedMeLabel(current)}
              onOpenProfile={() => setDetail(current)}
              onLike={() => void act('like')}
              onPass={() => void act('pass')}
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
      {quota && !exhausted ? (
        <View style={styles.quotaRow}>
          <Text
            testID="like-quota"
            style={styles.quota}
            accessibilityLabel={quotaA11y(quota)}
            accessibilityLiveRegion="polite"
          >
            {quotaLabel(quota)}
          </Text>
        </View>
      ) : null}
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
          onPress={() => void act('pass')}
          disabled={busy}
          haptics="light"
        />
        <IconButton
          icon="heart"
          size="lg"
          tone="primary"
          accessibilityLabel="Curtir"
          onPress={() => void act('like')}
          disabled={busy || exhausted}
          haptics="medium"
        />
        <IconButton
          icon="flag-outline"
          accessibilityLabel="Denunciar"
          onPress={() => report(current)}
        />
      </View>
      <ProfileDetail
        candidate={detail}
        busy={busy}
        onClose={() => setDetail(null)}
        onReport={() => detail && report(detail)}
        onLike={() => {
          setDetail(null);
          void act('like');
        }}
        onPass={() => {
          setDetail(null);
          void act('pass');
        }}
        onLikeTarget={(t) => act('like', false, t)}
        likesExhausted={exhausted}
        likedMeTargetLabel={detail ? likedMeLabel(detail) : null}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  brandBar: {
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
  quotaRow: { alignItems: 'center', paddingTop: spacing.sm },
  quota: {
    ...typography.smallStrong,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.skeleton,
    overflow: 'hidden',
  },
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
