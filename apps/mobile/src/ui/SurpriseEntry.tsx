// Entrada da surpresa no encontro confirmado (US-42, US-43). Carrega a surpresa da reserva e mostra:
// convidado → card "Há uma surpresa para você" com Aceitar/Recusar; criador → status curto;
// nenhuma → "Planejar uma surpresa" (até 12 h antes, PROPOSTA).
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, StyleSheet, Text, View } from 'react-native';
import { loadReservationSurprise, respondSurprise } from '@/lib/surprise';
import {
  canPlanAnotherIdea,
  canStillCreate,
  CREATE_MIN_HOURS,
  creatorStatusShort,
  isCreatorStatus,
  surpriseErrorMessage,
  toInviteeView,
  type SurpriseRow,
} from '@/lib/surprise-rules';
import { Button } from './Button';
import { ErrorText } from './Toast';
import { InviteeSurpriseView } from './SurpriseViews';
import { colors, radii, shadows, spacing, type } from './theme';
import { usePushOnce } from './usePushOnce';

export interface SurpriseEntryProps {
  reservationId: string;
  startsAt: string;
  person: string;
  /** id da outra pessoa (bloqueio opcional na denúncia) */
  otherId: string | null;
  /** muda a cada recarga da tela do encontro (puxar/voltar) */
  refreshKey: number;
  /**
   * Pós-encontro (QA #35 P2-1, US-50): o horário da reserva confirmada passou. Sem surpresa não mostra
   * nada; com surpresa, o criador vê o status final e ambos têm "Denunciar". Só usa o que a RPC devolve.
   */
  past?: boolean;
  /** Restaurante da reserva: lista o cardápio no prato opcional da surpresa de comida (D20-03). */
  restaurantId?: string | null;
}

export function SurpriseEntry({
  reservationId,
  startsAt,
  person,
  otherId,
  refreshKey,
  past = false,
  restaurantId = null,
}: SurpriseEntryProps) {
  const push = usePushOnce();
  const [row, setRow] = useState<SurpriseRow | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  // recarga local depois de uma ação (soma-se ao refreshKey da tela)
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    loadReservationSurprise(reservationId)
      .then((r) => {
        if (!active) return;
        setRow(r);
        setLoadError(null);
      })
      .catch((e) => {
        if (active) setLoadError(surpriseErrorMessage(e, 'load'));
      });
    return () => {
      active = false;
    };
  }, [reservationId, refreshKey, nonce]);

  const params = {
    reservationId,
    name: person,
    other: otherId ?? '',
    startsAt,
    restaurantId: restaurantId ?? '',
  };

  function openStatus() {
    push({ pathname: '/surprise/[reservationId]', params });
  }

  function report(surpriseId: string) {
    push({
      pathname: '/report',
      params: { target: otherId ?? '', context: 'surpresa', surprise: surpriseId },
    });
  }

  function decline(surpriseId: string) {
    Alert.alert(
      'Recusar a surpresa?',
      'Recusar é normal. Quem preparou não recebe motivo e o encontro continua igual.',
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Recusar',
          onPress: () => {
            if (inFlight.current) return;
            inFlight.current = true;
            setBusy(true);
            setError(null);
            respondSurprise({ surpriseId, accept: false })
              .then(() => AccessibilityInfo.announceForAccessibility('Surpresa recusada.'))
              .catch((e) => setError(surpriseErrorMessage(e, 'respond')))
              .finally(() => {
                inFlight.current = false;
                setBusy(false);
                reload();
              });
          },
        },
      ],
    );
  }

  if (row === undefined) {
    return loadError ? <ErrorText>{loadError}</ErrorText> : null;
  }

  if (row === null) {
    // depois do horário não há o que planejar
    if (past) return loadError ? <ErrorText>{loadError}</ErrorText> : null;
    // GK35-4: sem rótulo no contêiner (View não acessível não é lida pelo TalkBack e agrupar
    // esconderia os botões); o título "header" nomeia o card.
    return (
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>
          Quer fazer uma surpresa?
        </Text>
        {canStillCreate(startsAt, new Date()) ? (
          <>
            <Text style={styles.body}>
              {person} só fica sabendo que existe uma surpresa e decide se aceita. Depois, o
              restaurante também precisa aceitar.
            </Text>
            <Button
              title="Planejar uma surpresa"
              variant="secondary"
              icon="gift-outline"
              onPress={() => push({ pathname: '/surprise/plan', params })}
            />
          </>
        ) : (
          <Text style={styles.body}>
            Surpresas podem ser preparadas até {CREATE_MIN_HOURS} horas antes do encontro.
          </Text>
        )}
        {loadError ? <ErrorText>{loadError}</ErrorText> : null}
      </View>
    );
  }

  if (row.my_role === 'convidado') {
    const view = toInviteeView(row);
    return (
      <View style={styles.stack}>
        <InviteeSurpriseView
          view={view}
          person={person}
          busy={busy}
          error={error ?? loadError}
          onAccept={() =>
            push({
              pathname: '/surprise/accept',
              params: { ...params, surpriseId: view.surpriseId },
            })
          }
          onDecline={() => decline(view.surpriseId)}
          onReport={past ? () => report(view.surpriseId) : undefined}
        />
        {!view.canRespond ? (
          <Button title="Ver surpresa" variant="ghost" onPress={openStatus} />
        ) : null}
      </View>
    );
  }

  const status = isCreatorStatus(row.status) ? row.status : null;
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Sua surpresa
      </Text>
      {status ? <Text style={styles.status}>{creatorStatusShort(status)}</Text> : null}
      {!past && canPlanAnotherIdea(row) ? (
        <Button
          title="Planejar outra ideia"
          icon="gift-outline"
          onPress={() => push({ pathname: '/surprise/plan', params: { ...params, again: '1' } })}
        />
      ) : null}
      <Button
        title={row.can_edit ? 'Ver e ajustar a surpresa' : 'Ver surpresa'}
        variant="secondary"
        icon="gift-outline"
        onPress={openStatus}
      />
      {past ? (
        <Button
          title="Denunciar"
          variant="ghost"
          icon="flag-outline"
          accessibilityLabel="Denunciar a surpresa"
          onPress={() => report(row.surprise_id)}
        />
      ) : null}
      {loadError ? <ErrorText>{loadError}</ErrorText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.xs },
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    gap: spacing.sm,
    ...shadows.card,
  },
  title: { ...type.subheading, color: colors.text },
  status: { ...type.bodyStrong, color: colors.primary },
  body: { ...type.small, color: colors.text },
});
