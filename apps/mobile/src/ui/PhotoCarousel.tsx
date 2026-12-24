import { Image } from 'expo-image';
import { useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { initials } from './Avatar';
import { colors, fonts, radii, spacing } from './theme';
import { useReducedMotion } from './useReducedMotion';

export interface CarouselPhoto {
  uri: string | null | undefined;
}

/** Rótulo de cada foto para o leitor de tela (D-34): "Foto 1 de 3". */
export function photoLabel(n: number, total: number): string {
  return `Foto ${n} de ${total}`;
}

/** Para onde rolar ao tocar num ponto; sem animação com "Remover animações" (D-34). */
export function pageScroll(target: number, width: number, reduced: boolean) {
  return { x: target * width, y: 0, animated: !reduced };
}

/**
 * Fotos do perfil em carrossel horizontal (D-34): uma por página, deslizar para o lado,
 * pontos embaixo. Cada ponto é um botão "Mostrar foto N de T" (caminho do TalkBack, que não
 * depende do gesto de deslizar). Com "Remover animações", a troca pelos pontos é instantânea.
 * `renderOverlay` desenha por cima de cada foto (ex.: "Curtir a foto N").
 */
export function PhotoCarousel({
  photos,
  name,
  renderOverlay,
  horizontalInset = 0,
}: {
  photos: CarouselPhoto[];
  name: string | null;
  renderOverlay?: (index: number) => ReactNode;
  /** Margem lateral do conteúdo em volta (para a largura antes do primeiro `onLayout`). */
  horizontalInset?: number;
}) {
  const reduced = useReducedMotion();
  const window = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);
  const width = measured ?? Math.max(window.width - horizontalInset * 2, 1);
  const [index, setIndex] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const total = photos.length;
  // fotos de menos (ex.: uma removida): o índice não passa do fim
  const current = Math.min(index, Math.max(total - 1, 0));

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== measured) setMeasured(w);
  }

  function settle(next: number, announce: boolean) {
    const target = Math.max(0, Math.min(total - 1, next));
    if (target === current) return;
    setIndex(target);
    if (announce) AccessibilityInfo.announceForAccessibility(photoLabel(target + 1, total));
  }

  function onMomentumEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    settle(Math.round(e.nativeEvent.contentOffset.x / width), true);
  }

  function goTo(target: number) {
    scrollRef.current?.scrollTo?.(pageScroll(target, width, reduced));
    settle(target, false); // o ponto já diz qual foto é: sem anúncio repetido
  }

  if (total === 0) {
    return (
      <View
        style={styles.slide}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${name ?? 'Pessoa sem nome'}, sem fotos`}
      >
        <Text style={styles.initials}>{initials(name)}</Text>
      </View>
    );
  }

  return (
    <View onLayout={onLayout} testID="photo-carousel">
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumEnd}
        style={styles.scroller}
        testID="photo-carousel-scroll"
      >
        {photos.map((p, i) => (
          <View key={i} style={[styles.slideWrap, { width }]}>
            <View
              style={styles.slide}
              accessible
              accessibilityRole="image"
              accessibilityLabel={photoLabel(i + 1, total)}
              testID={`photo-slide-${i + 1}`}
            >
              {p.uri ? (
                <Image
                  source={{ uri: p.uri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <Text style={styles.initials}>{initials(name)}</Text>
              )}
            </View>
            {renderOverlay ? <View style={styles.overlay}>{renderOverlay(i)}</View> : null}
          </View>
        ))}
      </ScrollView>
      {total > 1 ? (
        <View style={styles.dots}>
          {photos.map((_, i) => {
            const on = i === current;
            return (
              <Pressable
                key={i}
                onPress={() => goTo(i)}
                accessibilityRole="button"
                accessibilityLabel={`Mostrar foto ${i + 1} de ${total}`}
                accessibilityState={{ selected: on }}
                hitSlop={12}
                style={styles.dotHit}
                testID={`photo-dot-${i + 1}`}
              >
                <View style={[styles.dot, on && styles.dotOn]} />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scroller: { borderRadius: radii.xl },
  slideWrap: { position: 'relative' },
  slide: {
    aspectRatio: 4 / 5,
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontFamily: fonts.display, fontSize: 96, lineHeight: 108, color: colors.brand },
  overlay: { position: 'absolute', right: spacing.sm, bottom: spacing.sm },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    paddingTop: spacing.sm,
  },
  dotHit: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.muted },
  dotOn: { width: 20, backgroundColor: colors.primary },
});
