import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radii, spacing } from './theme';

/**
 * Selo de compatibilidade ("garfada"): número grande + ícone de talher.
 * Maré = compatível; o número sempre vem acompanhado de texto acessível.
 */
export function ScoreBadge({ score, size = 'md' }: { score: number; size?: 'sm' | 'md' }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`Compatibilidade de ${clamped} por cento`}
      style={[styles.badge, size === 'sm' && styles.small]}
    >
      <Ionicons name="restaurant" size={size === 'sm' ? 12 : 14} color={colors.success} />
      <Text style={[styles.text, size === 'sm' && styles.textSmall]}>{clamped}%</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    // selo de afinidade: maré a 20% + texto maré (docs/BRAND)
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.success,
  },
  small: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs + 1 },
  text: { fontFamily: fonts.display, fontSize: 18, lineHeight: 22, color: colors.success },
  textSmall: { fontSize: 14, lineHeight: 18 },
});
