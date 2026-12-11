import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { loadRestaurants, saveFavorites, type RestaurantOption } from '@/lib/onboarding';
import { MAX_FAVORITES, toggleWithLimit } from '@/lib/onboarding-rules';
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

export default function FavoritesScreen() {
  const [options, setOptions] = useState<RestaurantOption[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadRestaurants()
      .then(setOptions)
      .catch(() => setError('Não foi possível carregar os restaurantes.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleNext() {
    setError(null);
    setBusy(true);
    try {
      await saveFavorites(selected);
      router.push('/availability');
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
          <PrimaryButton title="Continuar" onPress={handleNext} loading={busy} />
          <SecondaryButton title="Pular" onPress={() => router.push('/availability')} />
        </>
      }
    >
      <StepHeader step={4} total={5} title="Restaurantes favoritos" />
      <Body>{`Opcional, até ${MAX_FAVORITES}. Favoritos em comum aumentam a compatibilidade e rendem assunto.`}</Body>
      {loading ? <Body>Carregando restaurantes…</Body> : null}
      {!loading && options.length === 0 && !error ? (
        <Body>Ainda não há restaurantes parceiros cadastrados. Você pode pular.</Body>
      ) : null}
      <ChipGroup>
        {options.map((r) => (
          <Chip
            key={r.id}
            label={`${r.name} · ${r.neighborhood}`}
            selected={selected.includes(r.id)}
            disabled={!selected.includes(r.id) && selected.length >= MAX_FAVORITES}
            onPress={() => setSelected(toggleWithLimit(selected, r.id, MAX_FAVORITES))}
          />
        ))}
      </ChipGroup>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
