import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, type } from './theme';

export const IN_REVIEW_TEXT = 'Em análise. Por enquanto, só você vê este conteúdo.';

/**
 * Estado de moderação mostrado SÓ ao autor (get_my_profile_extras), em tom neutro: sem motivo,
 * sem nota do admin, sem "oculto" ou "denúncia". Os outros simplesmente não recebem o conteúdo.
 */
export function InReviewBadge() {
  return (
    <View style={styles.badge} accessible accessibilityLabel={IN_REVIEW_TEXT}>
      <Ionicons name="time-outline" size={16} color={colors.muted} />
      <Text style={styles.text}>{IN_REVIEW_TEXT}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
    backgroundColor: colors.skeleton,
  },
  text: { ...type.caption, color: colors.muted, flexShrink: 1 },
});
