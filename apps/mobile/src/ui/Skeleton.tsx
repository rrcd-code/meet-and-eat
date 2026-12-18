import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type DimensionValue } from 'react-native';
import { colors, radii, spacing } from './theme';
import { useReducedMotion } from './useReducedMotion';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
}

/** Bloco de carregamento com pulsação suave. Parado quando "reduzir movimento" está ativo. */
export function Skeleton({ width = '100%', height = 16, radius = radii.sm }: SkeletonProps) {
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, opacity]);

  return (
    <Animated.View
      testID="skeleton"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.block, { width, height, borderRadius: radius, opacity }]}
    />
  );
}

/**
 * Grupo de esqueletos anunciado como "Carregando" uma única vez.
 * `variant` escolhe o desenho: cartão de pessoa ou lista.
 */
export function SkeletonGroup({
  variant = 'list',
  accessibilityLabel = 'Carregando',
}: {
  variant?: 'card' | 'list';
  accessibilityLabel?: string;
}) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: true }}
      style={styles.group}
    >
      {variant === 'card' ? (
        <>
          <Skeleton height={420} radius={radii.xl} />
          <Skeleton width="60%" height={28} />
          <Skeleton width="40%" height={16} />
          <Skeleton width="85%" height={16} />
        </>
      ) : (
        [0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.row}>
            <Skeleton width={56} height={56} radius={radii.pill} />
            <View style={styles.lines}>
              <Skeleton width="50%" height={18} />
              <Skeleton width="80%" height={14} />
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.skeleton },
  group: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  lines: { flex: 1, gap: spacing.sm },
});
