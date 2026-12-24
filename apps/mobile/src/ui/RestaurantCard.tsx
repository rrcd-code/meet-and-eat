import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { pressedStyle } from './Button';
import { coverFor } from './coverFor';
import { haptic } from './haptics';
import { colors, fonts, palette, radii, spacing, type, withAlpha } from './theme';
import { RestaurantCover } from './RestaurantCover';
import { useReducedMotion } from './useReducedMotion';

export { coverFor } from './coverFor';

export interface RestaurantCardProps {
  id: string;
  name: string;
  neighborhood: string;
  reason?: string;
  /** M10-B: capa atual (bucket privado); sem ela, a ilustrada. */
  coverPath?: string | null;
  selected: boolean;
  onPress: () => void;
}

/** Cartão selecionável (radio) de restaurante para o planejamento do encontro. */
export function RestaurantCard({
  id,
  name,
  neighborhood,
  reason,
  coverPath,
  selected,
  onPress,
}: RestaurantCardProps) {
  const reduced = useReducedMotion();
  const cover = coverFor(id);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={`${name} · ${neighborhood}`}
      accessibilityHint={reason}
      onPress={() => {
        haptic('selection');
        onPress();
      }}
      style={({ pressed }) => [
        styles.card,
        selected && styles.selected,
        pressed && pressedStyle(reduced),
      ]}
    >
      <RestaurantCover id={id} coverPath={coverPath} style={styles.cover} testID={`cover-${id}`}>
        {(hasPhoto) => (
          <>
            {hasPhoto ? null : (
              <Text
                style={styles.initial}
                importantForAccessibility="no"
                accessibilityElementsHidden
              >
                {name.trim()[0]?.toUpperCase() ?? '?'}
              </Text>
            )}
            <View style={styles.badge}>
              <Ionicons name={cover.icon} size={18} color={colors.brand} />
            </View>
            {selected ? (
              <View style={styles.check}>
                <Ionicons name="checkmark" size={18} color={colors.primaryText} />
              </View>
            ) : null}
          </>
        )}
      </RestaurantCover>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={14} color={colors.muted} />
          <Text style={styles.meta} numberOfLines={1}>
            {neighborhood}
          </Text>
        </View>
        {reason ? (
          <Text style={styles.reason} numberOfLines={2}>
            {reason}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 220,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  selected: { borderColor: colors.primary },
  cover: { height: 96, justifyContent: 'flex-end', padding: spacing.sm },
  initial: {
    position: 'absolute',
    right: spacing.md,
    top: spacing.xs,
    fontFamily: fonts.display,
    fontSize: 56,
    lineHeight: 64,
    color: withAlpha(palette.tinta, 0.14),
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: spacing.md, gap: spacing.xxs },
  name: { ...type.subheading, color: colors.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  meta: { ...type.small, color: colors.muted, flexShrink: 1 },
  reason: { ...type.caption, color: colors.success },
});
