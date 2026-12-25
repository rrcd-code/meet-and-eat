import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  cancelReservation,
  loadMatches,
  loadMatchPlans,
  loadMatchRestaurants,
  loadRestaurantSlots,
  planErrorMessage,
  proposeDate,
  respondDateProposal,
  withdrawDateProposal,
  type SuggestedRestaurant,
} from '@/lib/plans';
import {
  allowedActions,
  dayParts,
  derivePlanState,
  formatSlot,
  formatTime,
  nextDays,
  PARTY_SIZE,
  planStatusLabel,
  planTimeline,
  SAFETY_TIPS,
  type DayOption,
  type PlanRow,
  type PlanState,
} from '@/lib/plans-rules';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Notice,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  Section,
} from '@/ui/components';
import { Button } from '@/ui/Button';
import { haptic } from '@/ui/haptics';
import { Header } from '@/ui/Header';
import { RestaurantCard } from '@/ui/RestaurantCard';
import { SkeletonGroup } from '@/ui/Skeleton';
import { StatusTimeline } from '@/ui/StatusTimeline';
import { SurpriseEntry } from '@/ui/SurpriseEntry';
import { colors, radii, spacing, type } from '@/ui/theme';

export default function PlanScreen() {
  const { matchId, name, other } = useLocalSearchParams<{
    matchId: string;
    name?: string;
    other?: string;
  }>();
  const [restaurants, setRestaurants] = useState<SuggestedRestaurant[] | null>(null);
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // recarrega a surpresa junto com os planos (M8-C)
  const [loadCount, setLoadCount] = useState(0);

  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  // Horários do par restaurante+dia: guardados com a chave da busca e derivados
  // no render, sem setState síncrono no efeito (react-hooks/set-state-in-effect).
  const [slotsResult, setSlotsResult] = useState<{
    key: string;
    slots: string[] | null;
    error: string | null;
  } | null>(null);
  const slotsKey = restaurantId && date ? `${restaurantId}|${date}` : null;
  const current = slotsResult && slotsResult.key === slotsKey ? slotsResult : null;
  const slots = current?.slots ?? null;
  const slotsError = current?.error ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // trava síncrona contra toque duplo (o estado `busy` só vale no próximo render)
  const inFlight = useRef(false);
  // id da outra pessoa para a denúncia: vem do parâmetro ou dos dados do match
  const [otherId, setOtherId] = useState<string | null>(other || null);
  const [otherError, setOtherError] = useState(false);
  // GK10-3: busca os matches uma vez por instância da tela (só tenta de novo após falha)
  const matchesLoaded = useRef(false);

  const loadOther = useCallback(async () => {
    if (other || !matchId || matchesLoaded.current) return;
    matchesLoaded.current = true;
    try {
      const all = await loadMatches();
      setOtherId(all.find((x) => x.match_id === matchId)?.other_id ?? null);
      setOtherError(false);
    } catch {
      // GK10-4: falha aqui só esconde o atalho de denúncia; os planos continuam visíveis
      matchesLoaded.current = false;
      setOtherError(true);
    }
  }, [matchId, other]);

  const load = useCallback(async () => {
    if (!matchId) return;
    try {
      const [rs, ps] = await Promise.all([loadMatchRestaurants(matchId), loadMatchPlans(matchId)]);
      setRestaurants(rs);
      setPlans(ps);
      setLoadError(null);
      setLoadCount((n) => n + 1);
    } catch {
      setLoadError('Não foi possível carregar o planejamento. Puxe para atualizar.');
      return;
    }
    await loadOther();
  }, [matchId, loadOther]);

  // Sem push por enquanto (PENDENTE DE APROVAÇÃO): atualiza ao voltar para a tela e ao puxar.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  useEffect(() => {
    if (!restaurantId || !date) return;
    const key = `${restaurantId}|${date}`;
    let active = true;
    loadRestaurantSlots(restaurantId, date)
      .then((s) => {
        if (active) setSlotsResult({ key, slots: s, error: null });
      })
      .catch((e) => {
        if (active) setSlotsResult({ key, slots: null, error: planErrorMessage(e) });
      });
    return () => {
      active = false;
    };
  }, [restaurantId, date]);

  // trocar restaurante ou dia descarta o horário escolhido (no evento, não num efeito)
  function chooseRestaurant(id: string) {
    setRestaurantId(id);
    setSlot(null);
  }
  function chooseDate(d: string) {
    setDate(d);
    setSlot(null);
  }

  async function submit() {
    if (!matchId || !restaurantId || !slot || inFlight.current) return;
    inFlight.current = true;
    setFormError(null);
    setSubmitting(true);
    try {
      await proposeDate(matchId, restaurantId, slot);
      setRestaurantId(null);
      setDate(null);
      setSlot(null);
      await load();
    } catch (e) {
      setFormError(planErrorMessage(e));
    } finally {
      setSubmitting(false);
      inFlight.current = false;
    }
  }

  async function run(action: () => Promise<unknown>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setActionError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setActionError(planErrorMessage(e));
    } finally {
      await load();
      setBusy(false);
      inFlight.current = false;
    }
  }

  function confirmCancel(requestId: string) {
    Alert.alert('Cancelar reserva?', 'O restaurante e a outra pessoa verão a reserva cancelada.', [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Cancelar reserva',
        style: 'destructive',
        onPress: () => void run(() => cancelReservation(requestId)),
      },
    ]);
  }

  const state: PlanState = derivePlanState(plans ?? [], new Date());
  const statusLabel = state.plan ? planStatusLabel(state) : null;

  // GK10-2: anuncia ao leitor de tela quando o status muda (não na primeira carga)
  const lastStatus = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (plans === null) return;
    const previous = lastStatus.current;
    lastStatus.current = statusLabel;
    if (previous !== undefined && statusLabel && statusLabel !== previous) {
      AccessibilityInfo.announceForAccessibility(statusLabel);
    }
  }, [plans, statusLabel]);
  const actions = allowedActions(state);
  const days = nextDays(new Date());
  const person = name || 'essa pessoa';
  const selected = restaurants?.find((r) => r.restaurant_id === restaurantId);

  const timeline = planTimeline(state);

  // US-35: cardápio na proposta, na resposta e no detalhe da reserva (Marco 8-C)
  function openMenu(id: string, restaurantName: string) {
    router.push({
      pathname: '/menu/[restaurantId]',
      params: { restaurantId: id, name: restaurantName },
    });
  }
  const showForm = plans !== null && actions.propose;
  // QA #35 P2-1 (US-50): a surpresa continua acessível no pós-encontro (reserva confirmada cujo
  // horário passou), para o criador ver o status final e ambos poderem denunciar.
  const surpriseReachable =
    state.kind === 'confirmed' ||
    (state.kind === 'past' && state.plan?.reservation_status === 'confirmed');

  return (
    <ScrollScreen
      header={
        <Header title="Planejar encontro" subtitle={`Com ${person}`} onBack={() => router.back()} />
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          colors={[colors.primary]}
        />
      }
      footer={
        showForm ? (
          <View style={styles.summary}>
            <Text style={styles.summaryText} accessibilityLiveRegion="polite">
              {selected && slot
                ? `${selected.name} · ${formatSlot(slot)} · ${PARTY_SIZE} pessoas`
                : 'Escolha restaurante, dia e horário.'}
            </Text>
            <PrimaryButton
              title="Enviar proposta"
              disabled={!restaurantId || !slot}
              loading={submitting}
              onPress={() => void submit()}
            />
            {formError ? <ErrorText>{formError}</ErrorText> : null}
          </View>
        ) : undefined
      }
    >
      <Body>Vocês escolhem o lugar e o horário; o restaurante confirma.</Body>
      {plans === null && !loadError ? (
        <SkeletonGroup variant="list" accessibilityLabel="Carregando planejamento" />
      ) : null}
      {loadError ? <ErrorText>{loadError}</ErrorText> : null}

      {state.plan ? (
        <View style={styles.card} accessibilityLabel="Plano atual">
          <Text style={styles.status}>{statusLabel}</Text>
          <Text style={styles.name}>{state.plan.restaurant_name}</Text>
          <Text style={styles.meta}>
            {state.plan.restaurant_neighborhood ? `${state.plan.restaurant_neighborhood} · ` : ''}
            {formatSlot(state.plan.starts_at)} · {PARTY_SIZE} pessoas
          </Text>
          <StatusTimeline steps={timeline} />
          <Button
            title="Ver cardápio"
            variant="secondary"
            icon="book-outline"
            accessibilityLabel={`Ver cardápio de ${state.plan.restaurant_name}`}
            onPress={() => openMenu(state.plan!.restaurant_id, state.plan!.restaurant_name)}
          />
          {state.kind === 'restaurant_declined' && state.plan.decline_reason ? (
            <Text style={styles.meta}>Motivo: {state.plan.decline_reason}</Text>
          ) : null}
          {state.kind === 'to_answer' ? (
            <Text style={styles.hint}>
              Ao aceitar, o pedido vai para o restaurante só com o primeiro nome de quem propôs, o
              dia, o horário e o número de pessoas.
            </Text>
          ) : null}
          {actions.accept && state.plan ? (
            <PrimaryButton
              title="Aceitar"
              loading={busy}
              onPress={() => {
                const id = state.plan!.proposal_id;
                void run(() => respondDateProposal(id, true));
              }}
            />
          ) : null}
          {actions.decline && state.plan ? (
            <SecondaryButton
              title="Recusar"
              disabled={busy}
              onPress={() => {
                const id = state.plan!.proposal_id;
                void run(() => respondDateProposal(id, false));
              }}
            />
          ) : null}
          {actions.withdraw && state.plan ? (
            <SecondaryButton
              title="Retirar proposta"
              disabled={busy}
              onPress={() => {
                const id = state.plan!.proposal_id;
                void run(() => withdrawDateProposal(id));
              }}
            />
          ) : null}
          {actions.cancelReservation && state.plan?.reservation_id ? (
            <SecondaryButton
              title="Cancelar reserva"
              disabled={busy}
              onPress={() => confirmCancel(state.plan!.reservation_id!)}
            />
          ) : null}
          {actionError ? <ErrorText>{actionError}</ErrorText> : null}
        </View>
      ) : null}

      {surpriseReachable && state.plan?.reservation_id ? (
        <SurpriseEntry
          reservationId={state.plan.reservation_id}
          startsAt={state.plan.starts_at}
          person={person}
          otherId={otherId}
          refreshKey={loadCount}
          past={state.kind === 'past'}
          restaurantId={state.plan.restaurant_id}
        />
      ) : null}

      {state.kind === 'confirmed' ? (
        <View style={styles.tips} accessibilityLabel="Dicas de encontro seguro">
          <Text style={styles.tipsTitle}>Dicas para um encontro seguro</Text>
          {SAFETY_TIPS.map((t) => (
            <Text key={t} style={styles.tip}>
              • {t}
            </Text>
          ))}
          {otherId ? (
            <SecondaryButton
              title="Denunciar"
              onPress={() =>
                router.push({
                  pathname: '/report',
                  params: { target: otherId, context: 'encontro' },
                })
              }
            />
          ) : otherError ? (
            <Notice>
              Não foi possível carregar o atalho de denúncia agora. Puxe para atualizar.
            </Notice>
          ) : null}
        </View>
      ) : null}

      {showForm ? (
        <>
          <Section label="1. Restaurante" hint="Sugestões pelo gosto e pelo bolso de vocês dois.">
            {restaurants?.length === 0 ? (
              <Body>Ainda não temos parceiros que combinem com vocês dois nessa região.</Body>
            ) : null}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rail}
              accessibilityRole="radiogroup"
            >
              {restaurants?.map((r) => (
                // card (radio) e "Ver cardápio" (botão) lado a lado na ordem do TalkBack, sem aninhar
                <View key={r.restaurant_id} style={styles.railItem}>
                  <RestaurantCard
                    id={r.restaurant_id}
                    name={r.name}
                    neighborhood={r.neighborhood}
                    reason={r.reason}
                    coverPath={r.cover_path}
                    selected={r.restaurant_id === restaurantId}
                    onPress={() => chooseRestaurant(r.restaurant_id)}
                  />
                  <Button
                    title="Ver cardápio"
                    variant="ghost"
                    icon="book-outline"
                    accessibilityLabel={`Ver cardápio de ${r.name}`}
                    onPress={() => openMenu(r.restaurant_id, r.name)}
                  />
                </View>
              ))}
            </ScrollView>
          </Section>

          {restaurantId ? (
            <Section label="2. Dia">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.days}
                accessibilityRole="radiogroup"
              >
                {days.map((d) => (
                  <DayChip
                    key={d.date}
                    day={d}
                    selected={d.date === date}
                    onPress={() => chooseDate(d.date)}
                  />
                ))}
              </ScrollView>
            </Section>
          ) : null}

          {restaurantId && date ? (
            <Section label="3. Horário">
              {slots === null && !slotsError ? <Body>Carregando horários…</Body> : null}
              {slots?.length === 0 ? (
                <Body>Sem horários livres nesse dia. Tente outro.</Body>
              ) : null}
              {slotsError ? <ErrorText>{slotsError}</ErrorText> : null}
              <ChipGroup>
                {slots?.map((s) => (
                  <Chip
                    key={s}
                    single
                    icon="time-outline"
                    label={formatTime(s)}
                    selected={s === slot}
                    onPress={() => setSlot(s)}
                  />
                ))}
              </ChipGroup>
            </Section>
          ) : null}
        </>
      ) : null}
    </ScrollScreen>
  );
}

/** Dia em duas linhas ("sex" / "26/12"); o nome acessível é o rótulo completo. */
function DayChip({
  day,
  selected,
  onPress,
}: {
  day: DayOption;
  selected: boolean;
  onPress: () => void;
}) {
  const { top, bottom } = dayParts(day);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={day.label}
      accessibilityState={{ selected, checked: selected }}
      onPress={() => {
        haptic('selection');
        onPress();
      }}
      style={[styles.day, selected && styles.daySelected]}
    >
      <Text style={[styles.dayTop, selected && styles.dayTextSelected]}>{top}</Text>
      <Text style={[styles.dayBottom, selected && styles.dayTextSelected]}>{bottom}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  status: { ...type.bodyStrong, color: colors.primary },
  name: { ...type.subheading, color: colors.text },
  meta: { ...type.small, color: colors.muted },
  hint: { ...type.caption, color: colors.muted },
  railItem: { width: 220, gap: spacing.xs },
  rail: { gap: spacing.sm + 4, paddingVertical: spacing.xs, paddingRight: spacing.md },
  days: { gap: spacing.sm, paddingRight: spacing.md },
  day: {
    minWidth: 64,
    minHeight: 64,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    // M14-A2: fundo de controle (superficie-controle) com borda contorno
    backgroundColor: colors.chipBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // M14-A2 (QA69-3): mesmo selecionado do Chip
  daySelected: { backgroundColor: colors.chipSelectedBg, borderColor: colors.chipSelectedBg },
  dayTop: { ...type.smallStrong, color: colors.text },
  dayBottom: { ...type.caption, color: colors.muted },
  dayTextSelected: { color: colors.chipSelectedText },
  summary: { gap: spacing.sm },
  summaryText: { ...type.smallStrong, color: colors.text, textAlign: 'center' },
  tips: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.successSoft,
    gap: spacing.xs,
  },
  tipsTitle: { ...type.bodyStrong, color: colors.success },
  tip: { ...type.small, color: colors.text },
});
