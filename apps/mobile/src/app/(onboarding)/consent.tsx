import { router } from 'expo-router';
import { useState } from 'react';
import { CONSENT_VERSION, onboardingStep } from '@/lib/onboarding-rules';
import { grantConsents } from '@/lib/onboarding';
import {
  Body,
  Chip,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  Section,
  StepHeader,
} from '@/ui/components';

// Textos PROVISÓRIOS: termos e política de privacidade definitivos dependem da revisão jurídica (OQ-09/OQ-11).
export default function ConsentScreen() {
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [gender, setGender] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = terms && privacy && gender;

  async function handleContinue() {
    setError(null);
    setSaving(true);
    try {
      await grantConsents(['termos', 'privacidade', 'genero_preferencia']);
      router.replace('/basics');
    } catch {
      setError('Não foi possível registrar seu aceite. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollScreen
      footer={
        <PrimaryButton
          title="Concordo e continuar"
          onPress={handleContinue}
          disabled={!ready}
          loading={saving}
        />
      }
    >
      <StepHeader {...onboardingStep('consent')} title="Antes de começar" />
      <Body>
        O Meet & Eat usa seus gostos gastronômicos, disponibilidade e localização aproximada para
        sugerir pessoas e restaurantes. Você pode ver, corrigir ou apagar seus dados no app.
      </Body>
      <Section label="Termos de uso" hint={`Versão ${CONSENT_VERSION} (provisória)`}>
        <Chip
          label="Li e aceito os termos de uso"
          selected={terms}
          onPress={() => setTerms(!terms)}
        />
      </Section>
      <Section label="Privacidade">
        <Chip
          label="Li e aceito a política de privacidade"
          selected={privacy}
          onPress={() => setPrivacy(!privacy)}
        />
      </Section>
      <Section
        label="Gênero e quem você quer conhecer"
        hint="Usamos só para mostrar pessoas compatíveis. Nunca aparece no seu perfil nem é enviado a restaurantes. Você pode revogar depois, mas a descoberta deixa de funcionar."
      >
        <Chip
          label="Autorizo o uso do meu gênero e preferência"
          selected={gender}
          onPress={() => setGender(!gender)}
        />
      </Section>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
