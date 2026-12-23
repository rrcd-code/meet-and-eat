import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { loadMyExtras, saveDetails } from '@/lib/profile-extras';
import { errorMessage } from '@/lib/profile-extras-rules';
import { ErrorText } from '@/ui/components';
import {
  detailsPayload,
  DetailsForm,
  draftErrors,
  draftFromDetails,
  emptyDraft,
  type DetailsDraft,
} from '@/ui/DetailsForm';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { useEditForm } from '@/ui/useEditForm';

/** Mais sobre você (US-56..US-60): estilo de vida, altura, signo, filhos, profissão, escolaridade. */
export default function EditDetailsScreen() {
  const [draft, setDraft] = useState<DetailsDraft>(emptyDraft);
  const [inReview, setInReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useEditForm({
    load: loadMyExtras,
    apply: (e) => {
      setDraft(draftFromDetails(e.details, e.hidden_fields));
      setInReview(e.profession_hidden_by_moderation);
    },
    snapshot: (e) => detailsPayload(draftFromDetails(e.details, e.hidden_fields)),
    current: detailsPayload(draft),
  });
  const invalid = Object.keys(draftErrors(draft)).length > 0;

  async function handleSave() {
    setError(null);
    try {
      const { details, hidden } = detailsPayload(draft);
      const saved = await form.save(() => saveDetails(details, hidden));
      if (!saved) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível salvar. Tente novamente.'));
    }
  }

  return (
    <EditScreen
      title="Mais sobre você"
      subtitle="Opcional. Você escolhe o que aparece."
      onBack={router.back}
      onSave={() => void handleSave()}
      saveDisabled={!form.ready || invalid}
      saving={form.saving}
    >
      {form.status === 'loading' ? (
        <SkeletonGroup accessibilityLabel="Carregando seus dados" />
      ) : null}
      {form.status === 'error' ? (
        <LoadError message="Não foi possível carregar seus dados." onRetry={form.retry} />
      ) : null}
      {form.ready ? (
        <DetailsForm draft={draft} onChange={setDraft} professionInReview={inReview} />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}
