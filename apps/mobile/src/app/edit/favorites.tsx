import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  loadRestaurants,
  loadSavedFavorites,
  saveFavorites,
  type RestaurantOption,
} from '@/lib/onboarding';
import { MAX_FAVORITES, toggleWithLimit } from '@/lib/onboarding-rules';
import { Body, Chip, ChipGroup, ErrorText } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { useEditForm } from '@/ui/useEditForm';

/** Restaurantes favoritos (UX-3): troca a lista inteira pela RPC `set_favorites`. */
export default function EditFavoritesScreen() {
  const [options, setOptions] = useState<RestaurantOption[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const form = useEditForm({
    load: () => Promise.all([loadRestaurants(), loadSavedFavorites()]),
    apply: ([o, saved]) => {
      setOptions(o);
      setSelected(saved);
    },
    snapshot: ([, saved]) => saved,
    current: selected,
  });

  async function handleSave() {
    setError(null);
    try {
      // favorito de restaurante que saiu da lista não volta a ser enviado
      const available = new Set(options.map((o) => o.id));
      const saved = await form.save(() =>
        saveFavorites(selected.filter((id) => available.has(id))),
      );
      if (!saved) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    }
  }

  return (
    <EditScreen
      title="Restaurantes favoritos"
      subtitle={form.ready ? `${selected.length} de ${MAX_FAVORITES}` : undefined}
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={!form.ready}
      saving={form.saving}
    >
      <Body>Favoritos em comum aumentam a compatibilidade e rendem assunto.</Body>
      {form.status === 'loading' ? (
        <SkeletonGroup accessibilityLabel="Carregando restaurantes" />
      ) : null}
      {form.status === 'error' ? (
        <LoadError message="Não foi possível carregar os restaurantes." onRetry={form.retry} />
      ) : null}
      {form.ready && options.length === 0 ? (
        <Body>Ainda não há restaurantes parceiros cadastrados.</Body>
      ) : null}
      {form.ready ? (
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
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}
