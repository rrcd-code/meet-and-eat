import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { loadCatalog, saveDietary, type CatalogItem } from '@/lib/onboarding';
import { toggleWithLimit } from '@/lib/onboarding-rules';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  Section,
  SecondaryButton,
  StepHeader,
} from '@/ui/components';

export default function DietaryScreen() {
  const [options, setOptions] = useState<CatalogItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
            disabled={selected.length > 0 && !authorized}
            loading={busy}
          />
          <SecondaryButton title="Pular" onPress={() => router.push('/favorites')} />
        </>
      }
    >
      <StepHeader step={3} total={5} title="Restrições alimentares" />
      <Body>
        Opcional. Usamos só para filtrar restaurantes — nunca para escolher pessoas, e ninguém mais
        vê. Você pode revogar quando quiser, e as restrições são apagadas.
      </Body>
      {loading ? <Body>Carregando opções…</Body> : null}
      {!loading && options.length === 0 && !error ? (
        <Body>Nenhuma opção disponível agora.</Body>
      ) : null}
      <ChipGroup>
        {options.map((o) => (
          <Chip
            key={o.key}
            label={o.label}
            selected={selected.includes(o.key)}
            onPress={() => setSelected(toggleWithLimit(selected, o.key, 8))}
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
