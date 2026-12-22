import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FadeOut, SlideOutLeft, SlideOutRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  interact,
  isRateLimited,
  loadFeed,
  undoLastPass,
  updateApproxLocation,
  type Candidate,
} from '@/lib/discovery';
import { IconButton } from '@/ui/Button';
import { CandidateCard } from '@/ui/CandidateCard';
import { ErrorText, PrimaryButton, ScrollScreen } from '@/ui/components';
import { EmptyState } from '@/ui/EmptyState';
import { Logo } from '@/ui/Logo';
import { ProfileDetail } from '@/ui/ProfileDetail';
import { SkeletonGroup } from '@/ui/Skeleton';
import { SwipeDeck, type SwipeDeckHandle, type SwipeDirection } from '@/ui/SwipeDeck';
import { colors, spacing } from '@/ui/theme';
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
    }, []),
  );

  function refresh() {
    setError(null);
    setState('carregando');
    void fetchFeed().then(apply);
  }

  const current = feed[0];
  const next = feed[1];

  /** Mesmas RPCs de antes (interact / undo_last_pass); gesto e botões passam por aqui. */
  async function act(type: SwipeDirection, fromGesture = false) {
    const target = current;
    if (!target || inFlight.current !== null || acted.current.has(target.profile_id)) {
      if (fromGesture && target && !acted.current.has(target.profile_id)) deck.current?.reset();
      return;
    }
    inFlight.current = target.profile_id;
    setError(null);
    setBusy(true);
    setExitDir(type);
    try {
      const matchId = await interact(target.profile_id, type);
      acted.current.add(target.profile_id);
      setFeed((f) => f.filter((c) => c.profile_id !== target.profile_id));
      setCanUndo(type === 'pass');
      if (matchId) router.push({ pathname: '/match/[id]', params: { id: matchId, novo: '1' } });
    } catch (e) {
      if (fromGesture) deck.current?.reset();
      setError(
        isRateLimited(e)
          ? 'Calma! Muitas ações em pouco tempo. Tente em um minuto.'
          : 'Não foi possível registrar.',
      );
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
          disabled={busy}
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
});
