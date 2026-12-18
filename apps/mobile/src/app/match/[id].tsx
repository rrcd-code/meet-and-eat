import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  blockUser,
  loadMatches,
  loadMatchRestaurants,
  unmatch,
  type MatchSummary,
  type SuggestedRestaurant,
} from '@/lib/discovery';
import { loadMatchPlans } from '@/lib/plans';
import { derivePlanState, planStatusLabel, type PlanState } from '@/lib/plans-rules';
import {
  Body,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  Title,
} from '@/ui/components';
import { colors, radii, shadows, spacing, type } from '@/ui/theme';

export default function MatchScreen() {
  const { id, novo } = useLocalSearchParams<{ id: string; novo?: string }>();
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [restaurants, setRestaurants] = useState<SuggestedRestaurant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanState | null>(null);
  const [planError, setPlanError] = useState(false);

  // Situação do encontro (Marco 4); recarrega ao voltar da tela de planejamento
  const loadPlan = useCallback(() => {
    if (!id) return;
    setPlanError(false);
    loadMatchPlans(id)
      .then((rows) => setPlan(derivePlanState(rows, new Date())))
      .catch(() => {
        setPlan(null);
        setPlanError(true);
      });
  }, [id]);
  useFocusEffect(loadPlan);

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
      {match ? (
        <>
          <View style={styles.plan}>
            <Text accessibilityRole="header" style={styles.name}>
              Planejar encontro
            </Text>
            {plan ? <Text style={styles.meta}>{planStatusLabel(plan)}</Text> : null}
            {planError ? (
              <>
                <ErrorText>Não foi possível carregar a situação do encontro.</ErrorText>
                <SecondaryButton title="Tentar de novo" onPress={loadPlan} />
              </>
            ) : null}
            <PrimaryButton
              title={plan && plan.kind !== 'none' ? 'Ver encontro' : 'Planejar encontro'}
              onPress={() =>
                router.push({
                  pathname: '/plan/[matchId]',
                  params: {
                    matchId: match.match_id,
                    name: match.display_name ?? '',
                    other: match.other_id,
                  },
                })
              }
            />
          </View>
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
  plan: {
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    gap: spacing.sm,
    ...shadows.card,
  },
  restaurant: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    gap: spacing.xs,
    ...shadows.card,
  },
  name: { ...type.subheading, color: colors.text },
  meta: { ...type.small, color: colors.muted },
  reason: { ...type.smallStrong, color: colors.success },
});
