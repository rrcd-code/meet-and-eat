import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { timelineStepLabel, type TimelineStep, type TimelineStatus } from '@/lib/plans-rules';
import type { IconName } from './Button';
import { colors, radii, spacing, type } from './theme';

const ICON: Record<TimelineStatus, { name: IconName; color: string }> = {
  done: { name: 'checkmark-circle', color: colors.success },
  current: { name: 'ellipse', color: colors.primary },
  // M14-A2 (QA69-6): divisor-controle (o contorno de antes) para não ter a mesma luminância de brasa
  todo: { name: 'ellipse-outline', color: colors.controlDivider },
  failed: { name: 'close-circle', color: colors.error },
};

/**
 * Linha do tempo vertical do encontro. Estado não depende só da cor: cada passo tem ícone
 * próprio e o nome acessível diz "concluído", "em andamento", "ainda não" ou "não aconteceu".
 */
export function StatusTimeline({ steps }: { steps: readonly TimelineStep[] }) {
  if (steps.length === 0) return null;
  return (
    <View accessibilityRole="list" accessibilityLabel="Andamento do encontro" style={styles.list}>
      {steps.map((s, i) => {
        const icon = ICON[s.status];
        const last = i === steps.length - 1;
        return (
          <View
            key={s.key}
            accessible
            accessibilityLabel={timelineStepLabel(s, i, steps.length)}
            testID={`timeline-${s.key}-${s.status}`}
            style={styles.row}
          >
            <View style={styles.rail}>
              <Ionicons name={icon.name} size={22} color={icon.color} />
              {!last ? (
                <View style={[styles.line, s.status === 'done' && styles.lineDone]} />
              ) : null}
            </View>
            <Text
              style={[
                styles.label,
                s.status === 'current' && styles.current,
                s.status === 'todo' && styles.todo,
                s.status === 'failed' && styles.failed,
              ]}
            >
              {s.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 0 },
  row: { flexDirection: 'row', gap: spacing.sm, minHeight: 40 },
  rail: { alignItems: 'center', width: 24 },
  line: { flex: 1, width: 2, backgroundColor: colors.border, borderRadius: radii.pill },
  lineDone: { backgroundColor: colors.success },
  label: { ...type.small, color: colors.text, paddingTop: 1, flex: 1 },
  current: { ...type.smallStrong, color: colors.primary },
  todo: { color: colors.muted },
  failed: { ...type.smallStrong, color: colors.error },
});
