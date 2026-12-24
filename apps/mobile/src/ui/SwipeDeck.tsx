import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from './haptics';
import { colors, fonts, palette, radii, withAlpha } from './theme';

export type SwipeDirection = 'like' | 'pass';

/** Limiares do gesto (fração da largura e velocidade em pt/s). */
export const SWIPE = { distance: 0.28, velocity: 900, minTravel: 48, maxRotation: 12 } as const;

/** Decide o resultado de um arrasto solto (função pura, testada). */
export function swipeDecision(
  translationX: number,
  velocityX: number,
  width: number,
): SwipeDirection | null {
  'worklet';
  const far = Math.abs(translationX) > width * SWIPE.distance;
  const flung =
    Math.abs(velocityX) > SWIPE.velocity &&
    Math.abs(translationX) > SWIPE.minTravel &&
    Math.sign(velocityX) === Math.sign(translationX);
  if (!far && !flung) return null;
  return translationX > 0 ? 'like' : 'pass';
}

/** Rotação do cartão (graus) para um deslocamento; zero com "reduzir movimento". */
export function cardRotation(translationX: number, width: number, reduced: boolean): number {
  'worklet';
  if (reduced || width <= 0) return 0;
  const r = (translationX / width) * SWIPE.maxRotation;
  return Math.max(-SWIPE.maxRotation, Math.min(SWIPE.maxRotation, r));
}

export interface SwipeDeckHandle {
  /** Volta o cartão do topo ao centro (ex.: a RPC falhou depois do gesto). */
  reset: () => void;
}

export interface SwipeDeckProps {
  /** Identidade do cartão do topo: muda → posição zerada. */
  topKey: string;
  top: ReactNode;
  behind?: ReactNode;
  /** Gesto concluído além do limiar. A ação de verdade (RPC) fica com a tela. */
  onSwipe: (dir: SwipeDirection) => void;
  /** Sem rotação nem voo: o cartão some por opacidade. */
  reducedMotion: boolean;
  enabled?: boolean;
  /** Animação de saída do cartão do topo (Reanimated layout animation). */
  exiting?: ComponentProps<typeof Animated.View>['exiting'];
}

/**
 * Pilha de cartões com arrastar (gesture-handler v3 + Reanimated 4).
 * Direita = curtir ("QUERO"), esquerda = passar ("AGORA NÃO"). Abaixo do limiar, volta com mola.
 * O gesto é opcional: os botões da tela continuam sendo o caminho acessível principal.
 * O cartão do topo é remontado a cada pessoa (`key`), então sempre nasce centralizado.
 */
export const SwipeDeck = forwardRef<SwipeDeckHandle, SwipeDeckProps>(function SwipeDeck(
  { topKey, top, behind, ...rest },
  ref,
) {
  return (
    <View style={styles.deck}>
      {behind ? (
        <View
          style={[styles.layer, styles.behind]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {behind}
        </View>
      ) : null}
      <SwipeCard key={topKey} ref={ref} {...rest}>
        {top}
      </SwipeCard>
    </View>
  );
});

type SwipeCardProps = Omit<SwipeDeckProps, 'topKey' | 'top' | 'behind'> & { children: ReactNode };

const SwipeCard = forwardRef<SwipeDeckHandle, SwipeCardProps>(function SwipeCard(
  { children, onSwipe, reducedMotion, enabled = true, exiting },
  ref,
) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const opacity = useSharedValue(1);
  const reduced = useSharedValue(reducedMotion);

  useEffect(() => {
    reduced.value = reducedMotion;
  }, [reduced, reducedMotion]);

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        x.value = reducedMotion ? 0 : withSpring(0);
        y.value = reducedMotion ? 0 : withSpring(0);
        opacity.value = reducedMotion ? 1 : withTiming(1, { duration: 120 });
      },
    }),
    [opacity, reducedMotion, x, y],
  );

  const commit = (dir: SwipeDirection) => {
    haptic(dir === 'like' ? 'medium' : 'light');
    onSwipe(dir);
  };

  const pan = usePanGesture({
    testID: 'swipe-pan',
    enabled,
    activeOffsetX: [-12, 12],
    failOffsetY: [-24, 24],
    onUpdate: (e) => {
      'worklet';
      x.value = e.translationX;
      y.value = reduced.value ? 0 : e.translationY * 0.2;
    },
    onDeactivate: (e) => {
      'worklet';
      const dir = swipeDecision(e.translationX, e.velocityX, width);
      if (dir === null) {
        x.value = reduced.value ? withTiming(0, { duration: 120 }) : withSpring(0);
        y.value = reduced.value ? withTiming(0, { duration: 120 }) : withSpring(0);
        return;
      }
      if (reduced.value) {
        opacity.value = withTiming(0, { duration: 150 });
      } else {
        const sign = dir === 'like' ? 1 : -1;
        x.value = withTiming(sign * width * 1.5, { duration: 220 });
      }
      scheduleOnRN(commit, dir);
    },
  });

  const cardStyle = useAnimatedStyle(() => {
    const rotate = cardRotation(x.value, width, reduced.value);
    return {
      opacity: opacity.value,
      transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${rotate}deg` }],
    };
  });
  const likeStamp = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [0, width * SWIPE.distance], [0, 1], Extrapolation.CLAMP),
  }));
  const passStamp = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-width * SWIPE.distance, 0], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View testID="deck-top" exiting={exiting} style={[styles.layer, cardStyle]}>
        {children}
        <Animated.View
          pointerEvents="none"
          style={[styles.stamp, styles.stampLike, likeStamp]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Text style={[styles.stampText, { color: palette.mare }]}>QUERO</Text>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.stamp, styles.stampPass, passStamp]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Text style={[styles.stampText, { color: palette.tinta }]}>AGORA NÃO</Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  deck: { flex: 1 },
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  behind: { top: 12, transform: [{ scale: 0.95 }], opacity: 0.9 },
  stamp: {
    position: 'absolute',
    top: 72,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 4,
    borderRadius: radii.md,
    backgroundColor: withAlpha(palette.carvao, 0.88),
  },
  stampLike: { left: 24, borderColor: palette.mare, transform: [{ rotate: '-14deg' }] },
  stampPass: { right: 24, borderColor: colors.muted, transform: [{ rotate: '14deg' }] },
  stampText: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, letterSpacing: 1 },
});
