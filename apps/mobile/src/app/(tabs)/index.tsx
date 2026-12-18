import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  interact,
  isRateLimited,
  loadFeed,
  undoLastPass,
  updateApproxLocation,
  type Candidate,
} from '@/lib/discovery';
import { CandidateCard } from '@/ui/CandidateCard';
import { Button } from '@/ui/Button';
import { ErrorText, PrimaryButton, ScrollScreen } from '@/ui/components';
import { EmptyState } from '@/ui/EmptyState';
import { Logo } from '@/ui/Logo';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, spacing } from '@/ui/theme';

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
  const [state, setState] = useState<State>('carregando');
  const [feed, setFeed] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  async function act(type: 'like' | 'pass') {
    if (!current) return;
    setError(null);
    setBusy(true);
    try {
      const matchId = await interact(current.profile_id, type);
      setFeed((f) => f.slice(1));
      setCanUndo(type === 'pass');
      if (matchId) router.push({ pathname: '/match/[id]', params: { id: matchId, novo: '1' } });
    } catch (e) {
      setError(
        isRateLimited(e)
          ? 'Calma! Muitas ações em pouco tempo. Tente em um minuto.'
          : 'Não foi possível registrar.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    try {
      await undoLastPass();
      setCanUndo(false);
      setFeed(await loadFeed());
    } catch {
      setCanUndo(false);
    }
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

  return (
    <ScrollScreen
      header={<BrandBar />}
      footer={
        current ? (
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button
                title="Passar"
                variant="secondary"
                icon="close"
                onPress={() => void act('pass')}
                disabled={busy}
              />
            </View>
            <View style={styles.action}>
              <Button
                title="Curtir"
                icon="heart"
                haptics="medium"
                onPress={() => void act('like')}
                loading={busy}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      {current ? (
        <>
          <CandidateCard candidate={current} />
          <Button
            title="Denunciar"
            variant="ghost"
            icon="flag-outline"
            onPress={() =>
              router.push({
                pathname: '/report',
                params: { target: current.profile_id, context: 'card' },
              })
            }
          />
        </>
      ) : error ? null : (
        <EmptyState
          icon="restaurant-outline"
          title="Por enquanto é só"
          text="Não há mais pessoas compatíveis perto de você agora. Volte mais tarde."
          action={{ label: 'Atualizar', onPress: refresh }}
        />
      )}
      {canUndo ? (
        <Button
          title="Desfazer último passar"
          variant="ghost"
          icon="arrow-undo"
          onPress={() => void undo()}
        />
      ) : null}
      {error ? (
        <>
          <ErrorText>{error}</ErrorText>
          <PrimaryButton title="Tentar de novo" onPress={refresh} />
        </>
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  brandBar: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 4,
    backgroundColor: colors.background,
  },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
});
