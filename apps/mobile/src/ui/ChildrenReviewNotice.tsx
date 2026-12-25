import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { confirmChildrenPlans } from '@/lib/profile-extras';
import {
  CHILDREN_HIDDEN_UNTIL_CONFIRM,
  childrenHiddenUntilConfirm,
  CHILDREN_REVIEW_ACTIONS,
  CHILDREN_REVIEW_TEXT,
  errorMessage,
  type ChildrenPlans,
  type ChildrenReview,
} from '@/lib/profile-extras-rules';
import { Button } from './Button';
import { ErrorText } from './components';
import { colors, radii, spacing, type } from './theme';

/**
 * Aviso de revisão de filhos no Perfil próprio (M14-24a, §13, §10). Só aparece com `children_review` não
 * nulo; texto comum focável (sem papel de alerta). "Está certo" confirma o valor atual e "Revisar" abre o
 * campo de filhos; os dois gravam só por `confirm_children_plans` (D49-05). Com `tinha_sim` ou `sem_resposta_filhos` (D-50) avisa
 * que o plano está oculto para os outros até a confirmação (QA68-S4).
 */
export function ChildrenReviewNotice({
  review,
  current,
  onConfirmed,
  onReview,
}: {
  review: ChildrenReview | null;
  current: ChildrenPlans | null;
  onConfirmed: () => void;
  onReview: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  if (!review) return null;

  async function confirm() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await confirmChildrenPlans(current);
      AccessibilityInfo.announceForAccessibility('Resposta sobre filhos confirmada');
      onConfirmed();
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível confirmar. Tente novamente.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.box} testID="children-review">
      <Text style={styles.text} accessible>
        {CHILDREN_REVIEW_TEXT[review]}
      </Text>
      {childrenHiddenUntilConfirm(review) ? (
        <Text style={styles.text} accessible testID="children-hidden-until-confirm">
          {CHILDREN_HIDDEN_UNTIL_CONFIRM}
        </Text>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <View style={styles.actions}>
        <Button
          title={CHILDREN_REVIEW_ACTIONS.review}
          variant="secondary"
          onPress={onReview}
          disabled={busy}
        />
        <Button
          title={CHILDREN_REVIEW_ACTIONS.confirm}
          onPress={() => void confirm()}
          loading={busy}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: 'stretch',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.controlBorder,
    backgroundColor: colors.surface,
  },
  text: { ...type.body, color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
