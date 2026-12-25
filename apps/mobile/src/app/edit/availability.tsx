import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { loadSavedAvailability, saveAvailability } from '@/lib/onboarding';
import { RADIUS_OPTIONS, slotKey, type Slot } from '@/lib/onboarding-rules';
import { AvailabilityGrid } from '@/ui/AvailabilityGrid';
import { Body, Chip, ChipGroup, ErrorText, Notice, Section } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { useEditForm } from '@/ui/useEditForm';

const DEFAULT_RADIUS = 10;

const validRadius = (km: number | null) =>
  km !== null && (RADIUS_OPTIONS as readonly number[]).includes(km) ? km : DEFAULT_RADIUS;
const sortedKeys = (slots: readonly Slot[]) => slots.map(slotKey).sort();

/**
 * Disponibilidade e distância (UX-3). É o destino do "Ampliar raio" da Descobrir.
 * Grava com `set_availability` + `radius_km` (o mesmo caminho do onboarding).
 */
export default function EditAvailabilityScreen() {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [radius, setRadius] = useState<number>(DEFAULT_RADIUS);
  const [error, setError] = useState<string | null>(null);
  const form = useEditForm({
    load: loadSavedAvailability,
    apply: (saved) => {
      setSlots(saved.slots);
      setRadius(validRadius(saved.radiusKm));
    },
    snapshot: (saved) => ({ slots: sortedKeys(saved.slots), radius: validRadius(saved.radiusKm) }),
    current: { slots: sortedKeys(slots), radius },
  });

  async function handleSave() {
    setError(null);
    try {
      if (!(await form.save(() => saveAvailability(slots, radius)))) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    }
  }

  return (
    <EditScreen
      title="Disponibilidade e distância"
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={!form.ready || slots.length === 0}
      saving={form.saving}
    >
      {form.status === 'loading' ? (
        <SkeletonGroup accessibilityLabel="Carregando sua disponibilidade" />
      ) : null}
      {form.status === 'error' ? (
        <LoadError message="Não foi possível carregar sua disponibilidade." onRetry={form.retry} />
      ) : null}
      {form.ready ? (
        <>
          <Section
            label="Distância máxima para encontros"
            hint="Um raio maior mostra mais pessoas e restaurantes."
          >
            <ChipGroup>
              {RADIUS_OPTIONS.map((r) => (
                <Chip
                  key={r}
                  label={`${r} km`}
                  single
                  selected={radius === r}
                  onPress={() => setRadius(r)}
                />
              ))}
            </ChipGroup>
          </Section>
          <Section label="Quando você topa um encontro">
            <Body>Marque dias e períodos. Isso conta na compatibilidade.</Body>
            <AvailabilityGrid slots={slots} onChange={setSlots} />
          </Section>
          {slots.length === 0 ? <Notice>Marque pelo menos um horário para salvar.</Notice> : null}
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}
