import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { loadCatalog, loadSavedDietary, saveDietary, type CatalogItem } from '@/lib/onboarding';
import { useSavedDraft } from '@/lib/use-saved-draft';
import { toggleWithLimit, onboardingStep } from '@/lib/onboarding-rules';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  Notice,
  Section,
  SecondaryButton,
  StepHeader,
} from '@/ui/components';
import { stepBack } from '@/ui/stepBack';

export default function DietaryScreen() {
  const [options, setOptions] = useState<CatalogItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useSavedDraft(loadSavedDietary, (saved) => {
    setSelected(saved.restrictions);
    setAuthorized(saved.authorized && saved.restrictions.length > 0);
  });

  useEffect(() => {
    loadCatalog('catalog_dietary_restrictions')
      .then(setOptions)
      .catch(() => setError('Não foi possível carregar as opções.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleNext() {
    setError(null);
    setBusy(true);
    try {
      await saveDietary(selected);
      router.push('/favorites');
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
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
            onPress={handleNext}
            disabled={(selected.length > 0 && !authorized) || draft.loading}
            loading={busy}
          />
          <SecondaryButton title="Pular" onPress={() => router.push('/favorites')} />
        </>
      }
    >
      <StepHeader
        {...onboardingStep('dietary')}
        onBack={stepBack()}
        title="Restrições alimentares"
      />
      <Body>
        Opcional. Usamos só para filtrar restaurantes — nunca para escolher pessoas, e ninguém mais
        vê. Você pode revogar quando quiser, e as restrições são apagadas.
      </Body>
      {draft.loading ? <Body>Carregando o que você já salvou…</Body> : null}
      {draft.error ? <Notice>{draft.error}</Notice> : null}
      {loading ? <Body>Carregando opções…</Body> : null}
      {!loading && options.length === 0 && !error ? (
        <Body>Nenhuma opção disponível agora.</Body>
      ) : null}
      <ChipGroup>
        {(draft.loading ? [] : options).map((o) => (
          <Chip
            key={o.key}
            label={o.label}
            selected={selected.includes(o.key)}
            onPress={() => setSelected(toggleWithLimit(selected, o.key, options.length))}
          />
        ))}
      </ChipGroup>
      {selected.length > 0 ? (
        <Section
          label="Autorização (LGPD)"
          hint="Restrições como halal, kosher ou alergias podem revelar religião ou saúde."
        >
          <Chip
            label="Autorizo o uso das minhas restrições só para filtrar restaurantes"
            selected={authorized}
            onPress={() => setAuthorized(!authorized)}
          />
        </Section>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
