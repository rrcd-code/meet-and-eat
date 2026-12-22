// Status da surpresa (US-44, US-47, US-48, US-50). Criador vê o status efetivo e o conteúdo;
// convidado vê só o recorte neutro da RPC (toInviteeView).
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, RefreshControl } from 'react-native';
import {
  cancelSurprise,
  loadReservationSurprise,
  respondSurprise,
  revokeSurprise,
} from '@/lib/surprise';
import {
  isCreatorStatus,
  surpriseErrorMessage,
  toInviteeView,
  type SurpriseRow,
} from '@/lib/surprise-rules';
import { Body, ErrorText, ScrollScreen } from '@/ui/components';
import { Header } from '@/ui/Header';
import { SkeletonGroup } from '@/ui/Skeleton';
import { CreatorSurpriseView, InviteeSurpriseView } from '@/ui/SurpriseViews';
import { colors } from '@/ui/theme';
import { usePushOnce } from '@/ui/usePushOnce';

export default function SurpriseStatusScreen() {
  const { reservationId, name, other, startsAt, restaurantId } = useLocalSearchParams<{
    reservationId: string;
    name?: string;
    other?: string;
    startsAt?: string;
    restaurantId?: string;
  }>();
  const push = usePushOnce();
  const person = name || 'essa pessoa';
  const [row, setRow] = useState<SurpriseRow | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (!reservationId) return;
    try {
      setRow(await loadReservationSurprise(reservationId));
      setLoadError(null);
    } catch (e) {
      setLoadError(surpriseErrorMessage(e, 'load'));
    }
  }, [reservationId]);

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

  async function run(
    action: () => Promise<void>,
    kind: 'revoke' | 'cancel' | 'respond',
    done: string,
  ): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      AccessibilityInfo.announceForAccessibility(done);
    } catch (e) {
      setError(surpriseErrorMessage(e, kind));
    } finally {
      await load();
      setBusy(false);
      inFlight.current = false;
    }
  }

  function confirmCancel(id: string) {
    Alert.alert(
      'Cancelar a surpresa?',
      'A surpresa não vai acontecer e não dá para criar outra para este encontro.',
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Cancelar a surpresa',
          style: 'destructive',
          onPress: () => void run(() => cancelSurprise(id), 'cancel', 'Surpresa cancelada.'),
        },
      ],
    );
  }

  function confirmDecline(id: string) {
    Alert.alert(
      'Recusar a surpresa?',
      'Recusar é normal. Quem preparou não recebe motivo e o encontro continua igual.',
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Recusar',
          onPress: () =>
            void run(
              () => respondSurprise({ surpriseId: id, accept: false }),
              'respond',
              'Surpresa recusada.',
            ),
        },
      ],
    );
  }

  function confirmRevoke(id: string) {
    Alert.alert(
      'Não quer mais a surpresa?',
      'Tudo bem mudar de ideia. Ninguém recebe um motivo e o encontro continua igual.',
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Não quero mais',
          style: 'destructive',
          onPress: () => void run(() => revokeSurprise(id), 'revoke', 'Surpresa desfeita.'),
        },
      ],
    );
  }

  function report(id: string) {
    push({
      pathname: '/report',
      params: { target: other ?? '', context: 'surpresa', surprise: id },
    });
  }

  const inviteeView = row && row.my_role === 'convidado' ? toInviteeView(row) : null;
  const params = {
    reservationId: reservationId ?? '',
    name: person,
    other: other ?? '',
    restaurantId: restaurantId ?? '',
  };

  return (
    <ScrollScreen
      header={<Header title="Surpresa" subtitle={`Com ${person}`} onBack={() => router.back()} />}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          colors={[colors.primary]}
        />
      }
    >
      {row === undefined && !loadError ? (
        <SkeletonGroup variant="list" accessibilityLabel="Carregando a surpresa" />
      ) : null}
      {loadError ? <ErrorText>{loadError}</ErrorText> : null}
      {row === null ? <Body>Não há surpresa para este encontro.</Body> : null}
      {inviteeView ? (
        <InviteeSurpriseView
          view={inviteeView}
          person={person}
          busy={busy}
          error={error}
          onAccept={() =>
            push({
              pathname: '/surprise/accept',
              params: { ...params, surpriseId: inviteeView.surpriseId },
            })
          }
          onDecline={() => confirmDecline(inviteeView.surpriseId)}
          onRevoke={() => confirmRevoke(inviteeView.surpriseId)}
          onReport={() => report(inviteeView.surpriseId)}
        />
      ) : null}
      {row && row.my_role === 'criador' && isCreatorStatus(row.status) ? (
        <CreatorSurpriseView
          row={row}
          status={row.status}
          person={person}
          busy={busy}
          error={error}
          onEdit={() =>
            push({
              pathname: '/surprise/plan',
              params: { ...params, startsAt: startsAt ?? row.starts_at, edit: '1' },
            })
          }
          onPlanAgain={() =>
            push({
              pathname: '/surprise/plan',
              params: { ...params, startsAt: startsAt ?? row.starts_at, again: '1' },
            })
          }
          onCancel={() => confirmCancel(row.surprise_id)}
          onReport={() => report(row.surprise_id)}
        />
      ) : null}
    </ScrollScreen>
  );
}
