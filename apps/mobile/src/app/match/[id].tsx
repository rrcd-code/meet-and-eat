import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  blockUser,
  loadMatches,
  loadMatchRestaurants,
  unmatch,
  type MatchSummary,
  type SuggestedRestaurant,
} from '@/lib/discovery';
import {
  Body,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  Title,
} from '@/ui/components';
import { colors, spacing } from '@/ui/theme';

export default function MatchScreen() {
  const { id, novo } = useLocalSearchParams<{ id: string; novo?: string }>();
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [restaurants, setRestaurants] = useState<SuggestedRestaurant[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([loadMatches(), loadMatchRestaurants(id)])
      .then(([all, rs]) => {
        setMatch(all.find((m) => m.match_id === id) ?? null);
        setRestaurants(rs);
      })
      .catch(() => setError('Não foi possível carregar este match.'));
  }, [id]);

  function confirm(title: string, message: string, action: () => Promise<void>) {
    Alert.alert(title, message, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Confirmar',
        style: 'destructive',
        onPress: () =>
          void action()
            .then(() => router.back())
            .catch(() => setError('Não foi possível concluir.')),
      },
    ]);
  }

  const name = match?.display_name ?? 'essa pessoa';

  return (
    <ScrollScreen>
      <Title>{novo ? `Deu match com ${name}!` : name}</Title>
      <Body>Que tal um destes lugares? Escolhemos pelo gosto e pelo bolso de vocês dois.</Body>
      {restaurants === null && !error ? <Body>Carregando sugestões…</Body> : null}
      {restaurants?.length === 0 ? (
        <Body>Ainda não temos parceiros que combinem com vocês dois nessa região.</Body>
      ) : null}
      {restaurants?.map((r) => (
        <View key={r.restaurant_id} style={styles.restaurant}>
          <Text style={styles.name}>{r.name}</Text>
          <Text style={styles.meta}>
            {r.neighborhood} · {r.address}
          </Text>
          <Text style={styles.reason}>{r.reason}</Text>
        </View>
      ))}
      <Body>O pedido de reserva chega no Marco 4, junto com o painel dos restaurantes.</Body>
      {match ? (
        <>
          <PrimaryButton
            title="Conversar"
            onPress={() =>
              router.push({
                pathname: '/chat/[id]',
                params: {
                  id: match.match_id,
                  name: match.display_name ?? '',
                  other: match.other_id,
                },
              })
            }
          />
          <SecondaryButton
            title="Denunciar"
            onPress={() =>
              router.push({
                pathname: '/report',
                params: { target: match.other_id, context: 'card' },
              })
            }
          />
          <SecondaryButton
            title="Desfazer match"
            onPress={() =>
              confirm('Desfazer match?', 'Vocês deixam de se ver nos matches.', () =>
                unmatch(match.match_id),
              )
            }
          />
          <SecondaryButton
            title="Bloquear"
            onPress={() =>
              confirm('Bloquear?', `${name} não verá mais você e não será avisado(a).`, () =>
                blockUser(match.other_id),
              )
            }
          />
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  restaurant: {
    padding: spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.muted },
  reason: { fontSize: 14, color: colors.primary, fontWeight: '600' },
});
