import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, RefreshControl, StyleSheet, Text, View } from 'react-native';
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
  derivePlanState,
  formatSlot,
  formatTime,
  nextDays,
  PARTY_SIZE,
  planStatusLabel,
  SAFETY_TIPS,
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
  Title,
} from '@/ui/components';
import { colors, spacing } from '@/ui/theme';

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

  return (
    <ScrollScreen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          colors={[colors.primary]}
        />
      }
    >
      <Title>Planejar encontro</Title>
      <Body>Com {person}. Vocês escolhem o lugar e o horário; o restaurante confirma.</Body>
      {plans === null && !loadError ? <Body>Carregando…</Body> : null}
      {loadError ? <ErrorText>{loadError}</ErrorText> : null}

      {state.plan ? (
        <View style={styles.card} accessibilityLabel="Plano atual">
          <Text style={styles.status}>{statusLabel}</Text>
          <Text style={styles.name}>{state.plan.restaurant_name}</Text>
          <Text style={styles.meta}>
            {state.plan.restaurant_neighborhood ? `${state.plan.restaurant_neighborhood} · ` : ''}
            {formatSlot(state.plan.starts_at)} · {PARTY_SIZE} pessoas
          </Text>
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

      {plans !== null && actions.propose ? (
        <>
          <Section label="1. Restaurante" hint="Sugestões pelo gosto e pelo bolso de vocês dois.">
            {restaurants?.length === 0 ? (
              <Body>Ainda não temos parceiros que combinem com vocês dois nessa região.</Body>
            ) : null}
            <ChipGroup>
              {restaurants?.map((r) => (
                <Chip
                  key={r.restaurant_id}
                  single
                  label={`${r.name} · ${r.neighborhood}`}
                  selected={r.restaurant_id === restaurantId}
                  onPress={() => chooseRestaurant(r.restaurant_id)}
                />
              ))}
            </ChipGroup>
            {selected ? <Text style={styles.reason}>{selected.reason}</Text> : null}
          </Section>

          {restaurantId ? (
            <Section label="2. Dia">
              <ChipGroup>
                {days.map((d) => (
                  <Chip
                    key={d.date}
                    single
                    label={d.label}
                    selected={d.date === date}
                    onPress={() => chooseDate(d.date)}
                  />
                ))}
              </ChipGroup>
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
                    label={formatTime(s)}
                    selected={s === slot}
                    onPress={() => setSlot(s)}
                  />
                ))}
              </ChipGroup>
            </Section>
          ) : null}

          {slot ? <Body>{`${formatSlot(slot)} · ${PARTY_SIZE} pessoas`}</Body> : null}
          <PrimaryButton
            title="Enviar proposta"
            disabled={!restaurantId || !slot}
            loading={submitting}
            onPress={() => void submit()}
          />
          {formError ? <ErrorText>{formError}</ErrorText> : null}
        </>
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  status: { fontSize: 16, fontWeight: '700', color: colors.primary },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.muted },
  hint: { fontSize: 13, color: colors.muted },
  reason: { fontSize: 14, color: colors.primary, fontWeight: '600' },
  tips: {
    padding: spacing.md,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    gap: spacing.xs,
  },
  tipsTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  tip: { fontSize: 15, lineHeight: 22, color: colors.text },
});
