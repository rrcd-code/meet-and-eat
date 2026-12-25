import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  blockUser,
  loadMatches,
  loadMatchRestaurants,
  photoUrl,
  unmatch,
  type MatchSummary,
  type SuggestedRestaurant,
} from '@/lib/discovery';
import { listPhotos } from '@/lib/onboarding';
import { loadMatchPlans } from '@/lib/plans';
import {
  derivePlanState,
  MATCH_NO_RESTAURANT,
  MATCH_OWN_PROFILE_LINE,
  planStatusLabel,
  type PlanState,
} from '@/lib/plans-rules';
import { Button, IconButton } from '@/ui/Button';
import { ErrorText, ScrollScreen } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { MatchCelebration } from '@/ui/MatchCelebration';
import { RestaurantCover } from '@/ui/RestaurantCover';
import { Sheet } from '@/ui/Sheet';
import { Skeleton } from '@/ui/Skeleton';
import { colors, radii, spacing, type } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

function RestaurantCard({ r, featured }: { r: SuggestedRestaurant; featured: boolean }) {
  return (
    <View
      style={[styles.restaurant, featured && styles.restaurantFeatured]}
      accessible
      accessibilityLabel={`${featured ? 'Sugestão principal: ' : ''}${r.name}, ${r.neighborhood}, ${r.address}. ${r.reason}`}
    >
      {/* M10-B: foto de capa atual (link assinado curto) ou a ilustrada */}
      <RestaurantCover
        id={r.restaurant_id}
        coverPath={r.cover_path}
        style={styles.plate}
        testID={`cover-${r.restaurant_id}`}
      >
        {(hasPhoto) =>
          hasPhoto ? null : <Ionicons name="restaurant" size={22} color={colors.brand} />
        }
      </RestaurantCover>
      <View style={styles.restaurantText}>
        <Text style={styles.restaurantName}>{r.name}</Text>
        <Text style={styles.meta}>
          {r.neighborhood} · {r.address}
        </Text>
        <View style={styles.reasonRow}>
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={styles.reason}>{r.reason}</Text>
        </View>
      </View>
    </View>
  );
}

export default function MatchScreen() {
  const { id, novo } = useLocalSearchParams<{ id: string; novo?: string }>();
  const reduced = useReducedMotion();
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [restaurants, setRestaurants] = useState<SuggestedRestaurant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanState | null>(null);
  const [planError, setPlanError] = useState(false);
  const [menu, setMenu] = useState(false);
  const [otherUri, setOtherUri] = useState<string | null>(null);
  const [myUri, setMyUri] = useState<string | null>(null);
  const celebrate = !!novo;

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
        const m = all.find((x) => x.match_id === id) ?? null;
        setMatch(m);
        setRestaurants(rs);
        if (m?.photo_path) photoUrl(m.photo_path).then(setOtherUri, () => undefined);
      })
      .catch(() => setError('Não foi possível carregar este match.'));
    // a própria foto (RLS "select own"); falha só deixa as iniciais
    listPhotos()
      .then((ps) => (ps[0] ? photoUrl(ps[0].path) : null))
      .then((u) => setMyUri(u ?? null))
      .catch(() => undefined);
  }, [id]);

  useEffect(() => {
    if (celebrate) haptic('success');
  }, [celebrate]);

  function confirm(title: string, message: string, action: () => Promise<void>) {
    setMenu(false);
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
  const hasPlan = !!plan && plan.kind !== 'none';

  const chatParams = match
    ? { id: match.match_id, name: match.display_name ?? '', other: match.other_id }
    : null;

  return (
    <ScrollScreen
      header={
        <View style={styles.topBar}>
          <IconButton
            icon="chevron-back"
            accessibilityLabel="Voltar"
            onPress={() => router.back()}
          />
          {match ? (
            <IconButton
              icon="ellipsis-horizontal"
              accessibilityLabel="Mais opções"
              onPress={() => setMenu(true)}
            />
          ) : null}
        </View>
      }
    >
      <MatchCelebration
        me={{ name: 'Você', uri: myUri }}
        other={{ name: match?.display_name ?? null, uri: otherUri }}
        reducedMotion={reduced}
        celebrate={celebrate}
      />
      <View style={styles.titles}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
          {celebrate ? `Deu match com ${name}!` : name}
        </Text>
        <Text style={styles.subtitle}>Que tal um destes lugares?</Text>
        <Text style={styles.subtitle} testID="match-own-profile-line">
          {MATCH_OWN_PROFILE_LINE}
        </Text>
      </View>

      {restaurants === null && !error ? (
        <View accessible accessibilityLabel="Carregando sugestões" style={styles.skeleton}>
          <Skeleton height={84} radius={radii.lg} />
        </View>
      ) : null}
      {restaurants?.length === 0 ? (
        <Text style={styles.subtitle}>{MATCH_NO_RESTAURANT}</Text>
      ) : null}
      {restaurants?.map((r, i) => (
        <RestaurantCard key={r.restaurant_id} r={r} featured={i === 0} />
      ))}

      {match && chatParams ? (
        <View style={styles.ctas}>
          <Button
            title="Mandar mensagem"
            icon="chatbubble-ellipses"
            haptics="light"
            onPress={() => router.push({ pathname: '/chat/[id]', params: chatParams })}
          />
          <Button
            title={hasPlan ? 'Ver encontro' : 'Planejar encontro'}
            variant="secondary"
            icon="calendar-outline"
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
          {plan ? <Text style={styles.planStatus}>{planStatusLabel(plan)}</Text> : null}
          {planError ? (
            <>
              <ErrorText>Não foi possível carregar a situação do encontro.</ErrorText>
              <Button title="Tentar de novo" variant="ghost" onPress={loadPlan} />
            </>
          ) : null}
          {celebrate ? (
            <Button title="Continuar descobrindo" variant="ghost" onPress={() => router.back()} />
          ) : null}
        </View>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}

      {match ? (
        <Sheet visible={menu} onClose={() => setMenu(false)} title="Opções">
          <Button
            title="Denunciar"
            variant="ghost"
            icon="flag-outline"
            onPress={() => {
              setMenu(false);
              router.push({
                pathname: '/report',
                params: { target: match.other_id, context: 'card' },
              });
            }}
          />
          <Button
            title="Desfazer match"
            variant="ghost"
            icon="heart-dislike-outline"
            onPress={() =>
              confirm('Desfazer match?', 'Vocês deixam de se ver nos matches.', () =>
                unmatch(match.match_id),
              )
            }
          />
          <Button
            title="Bloquear"
            variant="danger"
            icon="ban-outline"
            onPress={() =>
              confirm('Bloquear?', `${name} não verá mais você e não será avisado(a).`, () =>
                blockUser(match.other_id),
              )
            }
          />
        </Sheet>
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  titles: { gap: spacing.sm, alignItems: 'center' },
  title: { ...type.display, color: colors.text, textAlign: 'center' },
  subtitle: { ...type.body, color: colors.muted, textAlign: 'center', maxWidth: 320 },
  skeleton: { gap: spacing.sm },
  restaurant: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  restaurantFeatured: { borderWidth: 1.5, borderColor: colors.success },
  plate: {
    width: 64,
    height: 64,
    borderRadius: radii.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  restaurantText: { flex: 1, gap: spacing.xxs },
  restaurantName: { ...type.subheading, color: colors.text },
  meta: { ...type.small, color: colors.muted },
  reasonRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' },
  reason: { ...type.smallStrong, color: colors.success, flex: 1 },
  ctas: { gap: spacing.sm + 4, marginTop: spacing.sm },
  planStatus: { ...type.small, color: colors.muted, textAlign: 'center' },
});
