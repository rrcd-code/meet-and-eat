import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { completeOnboarding, loadSavedAvailability, saveAvailability } from '@/lib/onboarding';
import { errorMessage } from '@/lib/profile-extras-rules';
import { useSavedDraft } from '@/lib/use-saved-draft';
import {
  describeMissing,
  PERIOD_LABEL,
  RADIUS_OPTIONS,
  slotKey,
  toggleSlot,
  WEEKDAY_SHORT,
  type Period,
  type Slot,
} from '@/lib/onboarding-rules';
import { useSession } from '@/providers/session';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Notice,
  PrimaryButton,
  ScrollScreen,
  Section,
  StepHeader,
} from '@/ui/components';
import { onboardingStep } from '@/lib/onboarding-rules';
import { stepBack } from '@/ui/stepBack';
import { VisibilityNotice } from '@/ui/VisibilityNotice';
import { SIGNUP_SLOTS_NOTICE } from '@/lib/profile-food-rules';
import { colors, spacing, type } from '@/ui/theme';

const PERIODS: Period[] = ['manha', 'tarde', 'noite'];

export default function AvailabilityScreen() {
  const { refreshAccount } = useSession();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [radius, setRadius] = useState<number>(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useSavedDraft(loadSavedAvailability, (saved) => {
    setSlots(saved.slots);
    if (saved.radiusKm !== null && (RADIUS_OPTIONS as readonly number[]).includes(saved.radiusKm))
      setRadius(saved.radiusKm);
  });
  const keys = new Set(slots.map(slotKey));

  async function handleFinish() {
    setError(null);
    setBusy(true);
    try {
      await saveAvailability(slots, radius);
      await completeOnboarding();
      await refreshAccount(); // status vira "active" e a navegação leva à tela inicial
    } catch (e) {
      const missing = describeMissing(
        e instanceof Error ? e.message : String((e as { message?: string })?.message ?? ''),
      );
      setError(
        missing.length
          ? `Falta completar: ${missing.join(', ')}.`
          : errorMessage(e, 'Não foi possível concluir. Tente novamente.'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      footer={
        <PrimaryButton
          title="Concluir"
          onPress={handleFinish}
          disabled={slots.length === 0 || draft.loading}
          loading={busy}
        />
      }
    >
      <StepHeader
        {...onboardingStep('availability')}
        onBack={stepBack()}
        title="Disponibilidade e distância"
      />
      <Body>Marque os dias e períodos em que topa um encontro. Isso conta na compatibilidade.</Body>
      <VisibilityNotice text={SIGNUP_SLOTS_NOTICE} />
      {draft.loading ? <Body>Carregando o que você já salvou…</Body> : null}
      {draft.error ? <Notice>{draft.error}</Notice> : null}
      {draft.loading ? null : (
        <>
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
          <Section label="Distância máxima para encontros">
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
        </>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  day: { width: 44, ...type.label, color: colors.text },
});
