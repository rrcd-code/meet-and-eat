import { StyleSheet, View } from 'react-native';
import { colors, radii } from './theme';

export interface ProgressBarProps {
  /** Passo atual (1-based). */
  value: number;
  max: number;
  /** Nome acessível, ex.: "Progresso do cadastro". */
  accessibilityLabel?: string;
}

/** Barra segmentada: um gomo por passo — mostra quantos faltam sem precisar ler número. */
export function ProgressBar({ value, max, accessibilityLabel = 'Progresso' }: ProgressBarProps) {
  const now = Math.max(0, Math.min(max, value));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max, now, text: `Passo ${now} de ${max}` }}
      style={styles.track}
    >
      {Array.from({ length: max }, (_, i) => (
        <View
          key={i}
          testID={i < now ? 'progress-segment-done' : 'progress-segment-todo'}
          style={[styles.segment, i < now && styles.done]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', gap: 4, height: 6 },
  segment: { flex: 1, borderRadius: radii.pill, backgroundColor: colors.border },
  done: { backgroundColor: colors.primary },
});
