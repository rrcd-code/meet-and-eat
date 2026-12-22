import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { loadSavedAvailability, saveAvailability } from '@/lib/onboarding';
import {
  PERIOD_LABEL,
  RADIUS_OPTIONS,
  slotKey,
  toggleSlot,
  WEEKDAY_SHORT,
  type Period,
  type Slot,
} from '@/lib/onboarding-rules';
import { Body, Chip, ChipGroup, ErrorText, Notice, Section } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, spacing, type } from '@/ui/theme';

const PERIODS: Period[] = ['manha', 'tarde', 'noite'];

/**
 * Disponibilidade e distância (UX-3). É o destino do "Ampliar raio" da Descobrir.
 * Grava com `set_availability` + `radius_km` (o mesmo caminho do onboarding).
 */
export default function EditAvailabilityScreen() {
  const [loading, setLoading] = useState(true);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [radius, setRadius] = useState<number>(10);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keys = new Set(slots.map(slotKey));

  useEffect(() => {
    loadSavedAvailability()
      .then((saved) => {
        setSlots(saved.slots);
        if (
          saved.radiusKm !== null &&
          (RADIUS_OPTIONS as readonly number[]).includes(saved.radiusKm)
        )
          setRadius(saved.radiusKm);
      })
      .catch(() => setError('Não foi possível carregar sua disponibilidade.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      await saveAvailability(slots, radius);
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
      title="Disponibilidade e distância"
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={slots.length === 0 || loading}
      saving={saving}
    >
      {loading ? <SkeletonGroup accessibilityLabel="Carregando sua disponibilidade" /> : null}
      {loading ? null : (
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
            {WEEKDAY_SHORT.map((day, weekday) => (
              <View key={day} style={styles.row}>
                <Text style={styles.day}>{day}</Text>
                {PERIODS.map((period) => (
                  <Chip
                    key={period}
                    label={PERIOD_LABEL[period]}
                    selected={keys.has(slotKey({ weekday, period }))}
                    onPress={() => setSlots(toggleSlot(slots, { weekday, period }))}
                  />
                ))}
              </View>
            ))}
          </Section>
          {slots.length === 0 ? <Notice>Marque pelo menos um horário para salvar.</Notice> : null}
        </>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  day: { width: 44, ...type.label, color: colors.text },
});
