import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { completeOnboarding, saveAvailability } from '@/lib/onboarding';
import {
  describeMissing,
  PERIOD_LABEL,
  slotKey,
  toggleSlot,
  WEEKDAY_SHORT,
  type Period,
  type Slot,
} from '@/lib/onboarding-rules';
import { useSession } from '@/providers/session';
import { Body, Chip, ErrorText, PrimaryButton, ScrollScreen, StepHeader } from '@/ui/components';
import { colors, spacing } from '@/ui/theme';

const PERIODS: Period[] = ['manha', 'tarde', 'noite'];

export default function AvailabilityScreen() {
  const { refreshAccount } = useSession();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keys = new Set(slots.map(slotKey));

  async function handleFinish() {
    setError(null);
    setBusy(true);
    try {
      await saveAvailability(slots);
      await completeOnboarding();
      await refreshAccount(); // status vira "active" e a navegação leva à tela inicial
    } catch (e) {
      const missing = describeMissing(
        e instanceof Error ? e.message : String((e as { message?: string })?.message ?? ''),
      );
      setError(
        missing.length
          ? `Falta completar: ${missing.join(', ')}.`
          : 'Não foi possível concluir. Tente novamente.',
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
          disabled={slots.length === 0}
          loading={busy}
        />
      }
    >
      <StepHeader step={5} total={5} title="Quando você costuma estar livre?" />
      <Body>Marque os dias e períodos em que topa um encontro. Isso conta na compatibilidade.</Body>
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
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  day: { width: 40, fontSize: 15, fontWeight: '600', color: colors.text },
});
