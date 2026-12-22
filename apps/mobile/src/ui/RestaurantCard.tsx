import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { pressedStyle, type IconName } from './Button';
import { haptic } from './haptics';
import { colors, fonts, palette, radii, shadows, spacing, type } from './theme';
import { useReducedMotion } from './useReducedMotion';

/**
 * Capas ilustradas (DS-03): os restaurantes não têm imagem nos dados atuais, então a capa é um
 * gradiente da paleta + ícone + inicial do nome. Nada de fotos de banco de imagens.
 */
const COVERS: readonly { colors: [string, string]; icon: IconName }[] = [
  { colors: [palette.tomatoSoft, '#F8C9B5'], icon: 'restaurant' },
  { colors: [palette.basilSoft, '#BFDCC8'], icon: 'leaf' },
  { colors: ['#FCEFD2', '#F6D88E'], icon: 'cafe' },
  { colors: ['#F3E6DB', '#E2CDBB'], icon: 'wine' },
];

export function coverFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length]!;
}

export interface RestaurantCardProps {
  id: string;
  name: string;
  neighborhood: string;
  reason?: string;
  selected: boolean;
  onPress: () => void;
}

/** Cartão selecionável (radio) de restaurante para o planejamento do encontro. */
export function RestaurantCard({
  id,
  name,
  neighborhood,
  reason,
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
      <LinearGradient
        colors={cover.colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.cover}
      >
        <Text style={styles.initial} importantForAccessibility="no" accessibilityElementsHidden>
          {name.trim()[0]?.toUpperCase() ?? '?'}
        </Text>
        <View style={styles.badge}>
          <Ionicons name={cover.icon} size={18} color={colors.brand} />
        </View>
        {selected ? (
          <View style={styles.check}>
            <Ionicons name="checkmark" size={18} color={colors.primaryText} />
          </View>
        ) : null}
      </LinearGradient>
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
    ...shadows.card,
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
    color: 'rgba(42, 30, 26, 0.18)',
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
