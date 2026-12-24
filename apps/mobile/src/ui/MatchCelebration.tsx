import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Avatar } from './Avatar';
import { colors, palette } from './theme';

const CONFETTI = ['🍣', '🥘', '🍕', '🌮', '🍰', '🦐', '🍝', '🥗', '🍢', '🍋', '🧆', '🍔'];

function Crumb({ emoji, i, height }: { emoji: string; i: number; height: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(
      120 + i * 45,
      withTiming(1, { duration: 1500 + (i % 4) * 180, easing: Easing.out(Easing.quad) }),
    );
  }, [i, p]);
  const left = `${(i * 37 + 7) % 92}%` as const;
  const drift = (i % 2 === 0 ? 1 : -1) * (12 + (i % 3) * 10);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.75 ? 1 : 1 - (p.value - 0.75) * 4,
    transform: [
      { translateY: -40 + p.value * height },
      { translateX: p.value * drift },
      { rotate: `${p.value * (i % 2 === 0 ? 160 : -160)}deg` },
    ],
  }));
  return (
    <Animated.Text style={[styles.crumb, { left }, style]} testID="confetti">
      {emoji}
    </Animated.Text>
  );
}

/**
 * Único momento orquestrado do app (docs/DESIGN/DESIGN-SYSTEM.md §6 Movimento, vigente; cores e
 * fontes em docs/BRAND, D-35): as duas fotos se aproximam e se sobrepõem, o selo em `brasa` com
 * coração e talher (Ionicons) aparece e caem alguns "farelos" de comida.
 * Com "reduzir movimento": tudo aparece parado, sem confete.
 */
export function MatchCelebration({
  me,
  other,
  reducedMotion,
  celebrate,
}: {
  me: { name: string | null; uri: string | null };
  other: { name: string | null; uri: string | null };
  reducedMotion: boolean;
  /** Só no match recém-criado; vindo da lista de matches, aparece estático. */
  celebrate: boolean;
}) {
  const { height } = useWindowDimensions();
  const animate = celebrate && !reducedMotion;
  const t = useSharedValue(animate ? 0 : 1);
  const pop = useSharedValue(animate ? 0 : 1);

  useEffect(() => {
    if (!animate) return;
    t.value = withSpring(1, { damping: 14, stiffness: 140 });
    pop.value = withDelay(260, withSpring(1, { damping: 9, stiffness: 180 }));
  }, [animate, pop, t]);

  const leftStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: (1 - t.value) * -60 },
      { rotate: `${-6 * t.value}deg` },
      { scale: 0.7 + 0.3 * t.value },
    ],
  }));
  const rightStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: (1 - t.value) * 60 },
      { rotate: `${6 * t.value}deg` },
      { scale: 0.7 + 0.3 * t.value },
    ],
  }));
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  return (
    <View style={styles.wrap}>
      {animate ? (
        <View
          style={styles.confetti}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {CONFETTI.map((e, i) => (
            <Crumb key={e} emoji={e} i={i} height={height * 0.6} />
          ))}
        </View>
      ) : null}
      <View style={styles.pair}>
        <Animated.View style={[styles.photo, leftStyle]}>
          <Avatar name={me.name ?? 'Você'} uri={me.uri} size={132} />
        </Animated.View>
        <Animated.View style={[styles.photo, styles.right, rightStyle]}>
          <Avatar name={other.name} uri={other.uri} size={132} />
        </Animated.View>
        <Animated.View
          style={[styles.seal, popStyle]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Ionicons name="heart" size={22} color={palette.sobreBrasa} />
          <Ionicons name="restaurant" size={14} color={palette.sobreBrasa} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: 24, paddingBottom: 8 },
  confetti: { position: 'absolute', top: 0, left: -24, right: -24, height: 600 },
  crumb: { position: 'absolute', top: 0, fontSize: 26 },
  pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 160 },
  photo: {
    borderRadius: 999,
    borderWidth: 5,
    borderColor: palette.carvao,
    backgroundColor: palette.carvao,
  },
  right: { marginLeft: -36 },
  seal: {
    position: 'absolute',
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: palette.carvao,
  },
});
