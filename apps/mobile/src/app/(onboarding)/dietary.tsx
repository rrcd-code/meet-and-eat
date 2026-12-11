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
  SecondaryButton,
  StepHeader,
} from '@/ui/components';

export default function DietaryScreen() {
  const [options, setOptions] = useState<CatalogItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadCatalog('catalog_dietary_restrictions')
      .then(setOptions)
      .catch(() => setError('Não foi possível carregar as opções.'));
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
            title={selected.length ? 'Autorizar e continuar' : 'Continuar'}
            onPress={handleNext}
            loading={busy}
          />
          <SecondaryButton title="Pular" onPress={() => router.push('/favorites')} />
        </>
      }
    >
      <StepHeader step={3} total={5} title="Restrições alimentares" />
      <Body>
        Opcional. Usamos só para filtrar restaurantes — nunca para escolher pessoas, e ninguém mais
        vê. Ao salvar, você autoriza esse uso e pode revogar quando quiser.
      </Body>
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
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
