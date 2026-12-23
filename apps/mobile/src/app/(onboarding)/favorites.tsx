import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  loadRestaurants,
  loadSavedFavorites,
  saveFavorites,
  type RestaurantOption,
} from '@/lib/onboarding';
import { useSavedDraft } from '@/lib/use-saved-draft';
import { MAX_FAVORITES, toggleWithLimit, onboardingStep } from '@/lib/onboarding-rules';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Notice,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  StepHeader,
} from '@/ui/components';
import { stepBack } from '@/ui/stepBack';
import { VisibilityNotice } from '@/ui/VisibilityNotice';
import { SIGNUP_FAVORITES_NOTICE } from '@/lib/profile-food-rules';

export default function FavoritesScreen() {
  const [options, setOptions] = useState<RestaurantOption[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useSavedDraft(loadSavedFavorites, setSelected);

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
      // favorito de restaurante que saiu da lista não volta a ser enviado
      const available = new Set(options.map((o) => o.id));
      await saveFavorites(selected.filter((id) => available.has(id)));
      router.push('/prompts');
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
            disabled={draft.loading || loading}
            loading={busy}
          />
          <SecondaryButton title="Pular" onPress={() => router.push('/prompts')} />
        </>
      }
    >
      <StepHeader
        {...onboardingStep('favorites')}
        onBack={stepBack()}
        title="Restaurantes favoritos"
      />
      <Body>{`Opcional, até ${MAX_FAVORITES}. Favoritos em comum aumentam a compatibilidade e rendem assunto.`}</Body>
      <VisibilityNotice text={SIGNUP_FAVORITES_NOTICE} />
      {draft.loading ? <Body>Carregando o que você já salvou…</Body> : null}
      {draft.error ? <Notice>{draft.error}</Notice> : null}
      {loading ? <Body>Carregando restaurantes…</Body> : null}
      {!loading && options.length === 0 && !error ? (
        <Body>Ainda não há restaurantes parceiros cadastrados. Você pode pular.</Body>
      ) : null}
      <ChipGroup>
        {(draft.loading ? [] : options).map((r) => (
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
