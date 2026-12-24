// Visões da surpresa (Marco 8-C). Componentes só de apresentação: recebem a linha já recortada e callbacks.
// Ordem do TalkBack = ordem visual: título, status, detalhes, ações.
import { StyleSheet, Text, View } from 'react-native';
import { formatSlot } from '@/lib/plans-rules';
import {
  canPlanAnotherIdea,
  creatorStatusText,
  declineReasonLabel,
  inviteeStatusText,
  limitLabels,
  SURPRISE_LIMIT_LABEL,
  surpriseTypeLabel,
  type CreatorStatus,
  type InviteeView,
  type SurpriseRow,
} from '@/lib/surprise-rules';
import { Button } from './Button';
import { ErrorText } from './Toast';
import { colors, radii, spacing, type } from './theme';

interface InviteeProps {
  view: InviteeView;
  person: string;
  busy?: boolean;
  error?: string | null;
  onAccept?: () => void;
  onDecline?: () => void;
  onRevoke?: () => void;
  onReport?: () => void;
}

/**
 * Visão do convidado. Só usa `InviteeView` (sem tipo, observação do criador, item, motivo do restaurante
 * nem datas de mudança). Mesmo texto para qualquer estado interno que a RPC resuma no mesmo status.
 */
export function InviteeSurpriseView({
  view,
  person,
  busy,
  error,
  onAccept,
  onDecline,
  onRevoke,
  onReport,
}: InviteeProps) {
  const asking = view.status === 'aguardando_resposta';
  const accepted = view.status === 'aguardando_confirmacao' || view.status === 'confirmada';
  // GK35-4: sem rótulo no contêiner (View não acessível não é lida pelo TalkBack e agrupar
  // esconderia os botões); o título "header" nomeia o card.
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Há uma surpresa para você
      </Text>
      <Text style={styles.status} accessibilityLiveRegion="polite">
        {inviteeStatusText(view.status, person)}
      </Text>
      {asking ? (
        <>
          <Text style={styles.body}>
            Você só fica sabendo que existe uma surpresa. Se aceitar, pode marcar o que não quer.
            Recusar é normal e não precisa de justificativa.
          </Text>
          <Text style={styles.meta}>Responda até {formatSlot(view.inviteeDeadline)}.</Text>
        </>
      ) : null}
      {view.limits.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.label}>Seus limites</Text>
          {view.limits.map((l) => (
            <Text key={l} style={styles.body}>
              • {SURPRISE_LIMIT_LABEL[l]}
            </Text>
          ))}
        </View>
      ) : null}
      {view.note ? (
        <View style={styles.block}>
          <Text style={styles.label}>Sua observação</Text>
          <Text style={styles.body}>{view.note}</Text>
        </View>
      ) : null}
      {accepted && !view.canRevoke ? (
        <Text style={styles.meta}>
          Faltando 2 horas ou menos, avise a equipe no restaurante se mudar de ideia, ou use
          &quot;Denunciar&quot;.
        </Text>
      ) : null}
      {view.canRespond && onAccept ? (
        <Button title="Aceitar" loading={busy} onPress={onAccept} />
      ) : null}
      {view.canRespond && onDecline ? (
        <Button title="Recusar" variant="secondary" disabled={busy} onPress={onDecline} />
      ) : null}
      {view.canRevoke && onRevoke ? (
        <Button
          title="Não quero mais a surpresa"
          variant="secondary"
          disabled={busy}
          onPress={onRevoke}
        />
      ) : null}
      {onReport ? (
        <Button
          title="Denunciar"
          variant="ghost"
          icon="flag-outline"
          accessibilityLabel="Denunciar a surpresa"
          disabled={busy}
          onPress={onReport}
        />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

interface CreatorProps {
  row: SurpriseRow;
  status: CreatorStatus;
  person: string;
  busy?: boolean;
  error?: string | null;
  onEdit?: () => void;
  onCancel?: () => void;
  onReport?: () => void;
  /** D20-04: "Planejar outra ideia" depois da recusa do restaurante (uma vez; o servidor decide). */
  onPlanAgain?: () => void;
}

export function CreatorSurpriseView({
  row,
  status,
  person,
  busy,
  error,
  onEdit,
  onCancel,
  onReport,
  onPlanAgain,
}: CreatorProps) {
  const again = canPlanAnotherIdea(row);
  const typeLabel = surpriseTypeLabel(row.surprise_type);
  const limits = limitLabels(row.invitee_limits);
  const reason = declineReasonLabel(row.decline_reason);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Sua surpresa
      </Text>
      <Text style={styles.status} accessibilityLiveRegion="polite">
        {creatorStatusText(status, person)}
      </Text>
      {status === 'aguardando_convidado' ? (
        <Text style={styles.meta}>
          {person} pode responder até {formatSlot(row.invitee_deadline)}.
        </Text>
      ) : null}
      {typeLabel ? (
        <View style={styles.block}>
          <Text style={styles.label}>Tipo</Text>
          <Text style={styles.body}>{typeLabel}</Text>
        </View>
      ) : null}
      {row.menu_item_name ? (
        <View style={styles.block}>
          <Text style={styles.label}>Item do cardápio</Text>
          <Text style={styles.body}>{row.menu_item_name}</Text>
        </View>
      ) : null}
      {row.creator_note ? (
        <View style={styles.block}>
          <Text style={styles.label}>Sua observação para o restaurante</Text>
          <Text style={styles.body}>{row.creator_note}</Text>
        </View>
      ) : row.creator_note_hidden ? (
        <Text style={styles.meta}>Sua observação foi ocultada pela moderação.</Text>
      ) : null}
      {limits.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.label}>Limites de {person}</Text>
          {limits.map((l) => (
            <Text key={l} style={styles.body}>
              • {l}
            </Text>
          ))}
        </View>
      ) : null}
      {row.invitee_note ? (
        <View style={styles.block}>
          <Text style={styles.label}>Observação de {person}</Text>
          <Text style={styles.body}>{row.invitee_note}</Text>
        </View>
      ) : null}
      {reason ? (
        <View style={styles.block}>
          <Text style={styles.label}>Motivo do restaurante</Text>
          <Text style={styles.body}>{reason}</Text>
          {row.decline_text ? <Text style={styles.body}>{row.decline_text}</Text> : null}
        </View>
      ) : null}
      <Text style={styles.meta}>Custos combinados e pagos no restaurante.</Text>
      {again && onPlanAgain ? (
        <>
          <Text style={styles.body}>
            Você pode planejar outra ideia uma vez. {person} já aceitou e não recebe um novo
            convite; os limites que marcou continuam valendo.
          </Text>
          <Button title="Planejar outra ideia" disabled={busy} onPress={onPlanAgain} />
        </>
      ) : null}
      {row.can_edit && onEdit ? (
        <Button
          title="Ajustar a surpresa"
          // um só botão brasa por tela (docs/BRAND): com "Planejar outra ideia", este é secundário
          variant={again && onPlanAgain ? 'secondary' : 'primary'}
          disabled={busy}
          onPress={onEdit}
        />
      ) : null}
      {row.can_cancel && onCancel ? (
        <Button
          title="Cancelar a surpresa"
          variant="secondary"
          disabled={busy}
          loading={busy}
          onPress={onCancel}
        />
      ) : null}
      {onReport ? (
        <Button
          title="Denunciar"
          variant="ghost"
          icon="flag-outline"
          accessibilityLabel="Denunciar a surpresa"
          disabled={busy}
          onPress={onReport}
        />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  title: { ...type.subheading, color: colors.text },
  status: { ...type.bodyStrong, color: colors.primary },
  block: { gap: spacing.xxs },
  label: { ...type.smallStrong, color: colors.text },
  body: { ...type.small, color: colors.text },
  meta: { ...type.caption, color: colors.muted },
});
