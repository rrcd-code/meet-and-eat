import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Button, type IconName } from './Button';
import { colors, radii, spacing, type } from './theme';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
  secondaryAction?: { label: string; onPress: () => void };
}

/** Estado vazio: sempre diz o que aconteceu e oferece um próximo passo. */
export function EmptyState({ icon, title, text, action, secondaryAction }: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      <View
        style={styles.plate}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Ionicons name={icon} size={40} color={colors.brand} />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.text}>{text}</Text>
      {action ? (
        <View style={styles.action}>
          <Button title={action.label} onPress={action.onPress} />
        </View>
      ) : null}
      {secondaryAction ? (
        <Button title={secondaryAction.label} onPress={secondaryAction.onPress} variant="ghost" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
  },
  // "prato": círculo creme com borda dupla, motivo visual recorrente dos vazios
  plate: {
    width: 96,
    height: 96,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 6,
    borderColor: colors.primarySoft,
    marginBottom: spacing.sm,
  },
  title: { ...type.heading, color: colors.text, textAlign: 'center' },
  text: { ...type.body, color: colors.muted, textAlign: 'center', maxWidth: 320 },
  action: { alignSelf: 'stretch', marginTop: spacing.sm },
});
