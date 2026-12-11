import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import {
  interact,
  isRateLimited,
  loadFeed,
  undoLastPass,
  updateApproxLocation,
  type Candidate,
} from '@/lib/discovery';
import { CandidateCard } from '@/ui/CandidateCard';
import {
  Body,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  Title,
} from '@/ui/components';
import { colors, spacing } from '@/ui/theme';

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
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} accessibilityLabel="Carregando" />
      </View>
    );
  }

  if (state === 'sem_localizacao') {
    return (
      <ScrollScreen>
        <Title>Precisamos da sua região</Title>
        <Body>
          Usamos só a localização aproximada (cerca de 1 km) para mostrar pessoas e restaurantes
          perto de você. Ninguém vê onde você está.
        </Body>
        <PrimaryButton title="Permitir localização" onPress={refresh} />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      footer={
        current ? (
          <View style={styles.actions}>
            <View style={styles.action}>
              <SecondaryButton title="Passar" onPress={() => void act('pass')} disabled={busy} />
            </View>
            <View style={styles.action}>
              <PrimaryButton title="Curtir" onPress={() => void act('like')} loading={busy} />
            </View>
          </View>
        ) : undefined
      }
    >
      {current ? (
        <>
          <CandidateCard candidate={current} />
          <SecondaryButton
            title="Denunciar"
            onPress={() =>
              router.push({
                pathname: '/report',
                params: { target: current.profile_id, context: 'card' },
              })
            }
          />
        </>
      ) : error ? null : (
        <>
          <Title>Por enquanto é só</Title>
          <Body>Não há mais pessoas compatíveis perto de você agora. Volte mais tarde.</Body>
          <PrimaryButton title="Atualizar" onPress={refresh} />
        </>
      )}
      {canUndo ? (
        <SecondaryButton title="Desfazer último passar" onPress={() => void undo()} />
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
});
