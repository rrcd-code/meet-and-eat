import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { onboardingStep } from '@/lib/onboarding-rules';
import { loadMyExtras, saveDetails } from '@/lib/profile-extras';
import { errorMessage } from '@/lib/profile-extras-rules';
import {
  Body,
  ErrorText,
  Notice,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  StepHeader,
} from '@/ui/components';
import {
  detailsPayload,
  DetailsForm,
  draftErrors,
  draftFromDetails,
  emptyDraft,
  type DetailsDraft,
} from '@/ui/DetailsForm';
import { DRAFT_LOAD_ERROR } from '@/lib/use-saved-draft';
import { stepBack } from '@/ui/stepBack';

/** Passo opcional "Mais sobre você" (US-56..US-60): tudo opcional, cada campo com visibilidade. */
export default function DetailsStep() {
  const [draft, setDraft] = useState<DetailsDraft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inReview, setInReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadMyExtras()
      .then((e) => {
        if (!alive) return;
        setDraft(draftFromDetails(e.details, e.hidden_fields));
        setInReview(e.profession_hidden_by_moderation);
      })
      .catch(() => alive && setLoadError(DRAFT_LOAD_ERROR))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const invalid = Object.keys(draftErrors(draft)).length > 0;

  async function handleNext() {
    setError(null);
    setBusy(true);
    try {
      const { details, hidden } = detailsPayload(draft);
      await saveDetails(details, hidden);
      router.push('/availability');
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível salvar. Tente novamente.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      footer={
        <>
          <PrimaryButton
            title="Continuar"
            onPress={() => void handleNext()}
            disabled={loading || invalid}
            loading={busy}
          />
          <SecondaryButton title="Pular" onPress={() => router.push('/availability')} />
        </>
      }
    >
      <StepHeader
        {...onboardingStep('details')}
        onBack={stepBack()}
        title="Mais sobre você"
        subtitle="Tudo aqui é opcional. Você escolhe o que aparece no perfil."
      />
      {loading ? <Body>Carregando o que você já salvou…</Body> : null}
      {loadError ? <Notice>{loadError}</Notice> : null}
      {loading ? null : (
        <DetailsForm draft={draft} onChange={setDraft} professionInReview={inReview} />
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
