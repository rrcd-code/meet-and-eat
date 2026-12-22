import { router } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { SkeletonGroup } from '@/ui/Skeleton';

/** Restaurantes favoritos (UX-3): troca a lista inteira pela RPC `set_favorites`. */
export default function EditFavoritesScreen() {
  const [loading, setLoading] = useState(true);
  const [options, setOptions] = useState<RestaurantOption[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadRestaurants(), loadSavedFavorites()])
      .then(([o, saved]) => {
        setOptions(o);
        setSelected(saved);
      })
      .catch(() => setError('Não foi possível carregar os restaurantes.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      // favorito de restaurante que saiu da lista não volta a ser enviado
      const available = new Set(options.map((o) => o.id));
      await saveFavorites(selected.filter((id) => available.has(id)));
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditScreen
      title="Restaurantes favoritos"
      subtitle={`${selected.length} de ${MAX_FAVORITES}`}
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={loading}
      saving={saving}
    >
      <Body>Favoritos em comum aumentam a compatibilidade e rendem assunto.</Body>
      {loading ? <SkeletonGroup accessibilityLabel="Carregando restaurantes" /> : null}
      {!loading && options.length === 0 && !error ? (
        <Body>Ainda não há restaurantes parceiros cadastrados.</Body>
      ) : null}
      <ChipGroup>
        {(loading ? [] : options).map((r) => (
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
    </EditScreen>
  );
}
