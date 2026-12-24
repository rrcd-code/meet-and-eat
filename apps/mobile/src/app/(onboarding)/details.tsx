import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { onboardingStep } from '@/lib/onboarding-rules';
import { loadMyBio, saveBio } from '@/lib/profile';
import { loadMyExtras, saveDetails } from '@/lib/profile-extras';
import { bioText, bioValid, errorMessage } from '@/lib/profile-extras-rules';
import { BioField } from '@/ui/BioField';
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

/**
 * Passo opcional "Mais sobre você" (US-56..US-60 + D-34): descrição pessoal "Sobre mim" (≤ 500)
 * e detalhes, tudo opcional, cada detalhe com visibilidade.
 */
export default function DetailsStep() {
  const [draft, setDraft] = useState<DetailsDraft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inReview, setInReview] = useState(false);
  const [bio, setBio] = useState('');
  const [savedBio, setSavedBio] = useState<string | null>(null);
  const [bioInReview, setBioInReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([loadMyExtras(), loadMyBio()])
      .then(([e, b]) => {
        if (!alive) return;
        setDraft(draftFromDetails(e.details, e.hidden_fields));
        setInReview(e.profession_hidden_by_moderation);
        setBio(b);
        setSavedBio(bioText(b));
        setBioInReview(e.bio_hidden_by_moderation);
      })
      .catch(() => alive && setLoadError(DRAFT_LOAD_ERROR))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const invalid = Object.keys(draftErrors(draft)).length > 0 || !bioValid(bio);

  async function handleNext() {
    setError(null);
    setBusy(true);
    try {
      // só grava a bio se mudou (o servidor modera cada alteração)
      if (bioText(bio) !== savedBio) {
        await saveBio(bio);
        setSavedBio(bioText(bio));
      }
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
        <>
          <BioField value={bio} onChange={setBio} inReview={bioInReview} />
          <DetailsForm draft={draft} onChange={setDraft} professionInReview={inReview} />
        </>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
