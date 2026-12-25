import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { confirmChildrenPlans, loadMyExtras } from '@/lib/profile-extras';
import {
  CHILDREN_HIDDEN_UNTIL_CONFIRM,
  childrenHiddenUntilConfirm,
  CHILDREN_REVIEW_TEXT,
  errorMessage,
  FIELD_LABEL,
  type ChildrenPlans,
  type ChildrenReview,
} from '@/lib/profile-extras-rules';
import { ErrorText, Section } from '@/ui/components';
import { ChildrenPlansChips } from '@/ui/DetailsForm';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, type } from '@/ui/theme';
import { useEditForm } from '@/ui/useEditForm';

/**
 * Fluxo "Revisar" do aviso de filhos (M14-24a, GK68-9, D49-05): só o campo de filhos, em foco. Salvar grava
 * pela ÚNICA escrita `confirm_children_plans` (valor e fim da revisão numa transação); salvar o mesmo valor
 * também confirma. O "Mostrar no perfil" do campo continua em Perfil → Sobre você.
 */
export default function ReviewChildrenScreen() {
  const [value, setValue] = useState<ChildrenPlans | null>(null);
  const [review, setReview] = useState<ChildrenReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useEditForm({
    load: loadMyExtras,
    apply: (e) => {
      setValue(e.details.children_plans ?? null);
      setReview(e.children_review);
    },
    snapshot: (e) => e.details.children_plans ?? null,
    current: value,
  });

  async function handleSave() {
    setError(null);
    try {
      if (!(await form.save(() => confirmChildrenPlans(value)))) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível salvar. Tente novamente.'));
    }
  }

  return (
    <EditScreen
      title="Planos sobre filhos"
      onBack={router.back}
      onSave={() => void handleSave()}
      saveDisabled={!form.ready}
      saving={form.saving}
    >
      {form.status === 'loading' ? <SkeletonGroup accessibilityLabel="Carregando" /> : null}
      {form.status === 'error' ? (
        <LoadError message="Não foi possível carregar seus dados." onRetry={form.retry} />
      ) : null}
      {form.ready ? (
        <>
          {review ? <Text style={styles.body}>{CHILDREN_REVIEW_TEXT[review]}</Text> : null}
          <Section label={FIELD_LABEL.children_plans}>
            <ChildrenPlansChips value={value} onChange={setValue} disabled={form.saving} />
          </Section>
          {childrenHiddenUntilConfirm(review) ? (
            <Text style={styles.hint}>{CHILDREN_HIDDEN_UNTIL_CONFIRM}</Text>
          ) : null}
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}

const styles = StyleSheet.create({
  body: { ...type.body, color: colors.text },
  hint: { ...type.small, color: colors.muted },
});
