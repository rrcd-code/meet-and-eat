import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Button, type IconName } from './Button';
import { PlateScene, type PlateVariant } from './Illustrations';
import { colors, radii, spacing, type } from './theme';

export interface EmptyStateProps {
  icon: IconName;
  /** Cena de pratos da marca no lugar do ícone (Descobrir, Matches, conversa, erro). */
  illustration?: PlateVariant;
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
  secondaryAction?: { label: string; onPress: () => void };
}

/** Estado vazio: sempre diz o que aconteceu e oferece um próximo passo. */
export function EmptyState({
  icon,
  illustration,
  title,
  text,
  action,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      {illustration ? (
        <View style={styles.scene}>
          <PlateScene variant={illustration} />
        </View>
      ) : (
        <View
          style={styles.plate}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Ionicons name={icon} size={40} color={colors.brand} />
        </View>
      )}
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
    gap: spacing.smd,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
  },
  scene: { marginBottom: spacing.sm },
  // "prato": círculo em superficie-2 com aro em linha, motivo visual recorrente dos vazios
  plate: {
    width: 96,
    height: 96,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderWidth: 6,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  title: { ...type.heading, color: colors.text, textAlign: 'center' },
  text: { ...type.body, color: colors.muted, textAlign: 'center', maxWidth: 320 },
  action: { alignSelf: 'stretch', marginTop: spacing.sm },
});
