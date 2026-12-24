/**
 * Ilustrações da marca (docs/BRAND/README.md, "Iconografia e imagens"): só formas de prato —
 * círculos, meias-luas e pílulas — nas cores da paleta. Nunca rostos nem mascotes.
 * Todas são decorativas (escondidas do leitor de tela); o texto ao lado diz o que acontece.
 */
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { initials } from './initials';
import { BrandSymbol, Logo } from './Logo';
import { colors, fonts, palette, spacing, type } from './theme';
import { useReducedMotion } from './useReducedMotion';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const,
};

export type PlateVariant = 'descobrir' | 'matches' | 'conversa' | 'erro';

/** Cenas de prato para os estados vazios e de erro (160×120). */
export function PlateScene({ variant, size = 160 }: { variant: PlateVariant; size?: number }) {
  const h = (size * 3) / 4;
  return (
    <Svg
      width={size}
      height={h}
      viewBox="0 0 160 120"
      testID={`plate-scene-${variant}`}
      {...hidden}
    >
      {variant === 'descobrir' ? (
        <G>
          {/* prato grande vazio, um prato menor em dendê chegando e o talher (pílula) em maré */}
          <Circle cx="70" cy="62" r="44" fill={palette.superficie2} />
          <Circle cx="70" cy="62" r="30" fill="none" stroke={palette.linha} strokeWidth="4" />
          <Circle cx="122" cy="36" r="18" fill={palette.dende} />
          <Circle cx="122" cy="36" r="9" fill="none" stroke={palette.carvao} strokeWidth="3" />
          <Rect x="14" y="20" width="10" height="56" rx="5" fill={palette.mare} />
        </G>
      ) : null}
      {variant === 'matches' ? (
        <G>
          {/* dois pratos que ainda não se tocam; a meia-lua em brasa embaixo é a mesa */}
          <Circle cx="48" cy="52" r="32" fill="none" stroke={palette.tinta} strokeWidth="6" />
          <Circle cx="112" cy="52" r="32" fill="none" stroke={palette.tintaSuave} strokeWidth="6" />
          <Path d="M40 104 A40 40 0 0 1 120 104 Z" fill={palette.brasa} />
        </G>
      ) : null}
      {variant === 'conversa' ? (
        <G>
          {/* duas pílulas de conversa sobre um prato */}
          <Circle cx="80" cy="74" r="40" fill={palette.superficie2} />
          <Circle cx="80" cy="74" r="26" fill="none" stroke={palette.linha} strokeWidth="4" />
          <Rect x="10" y="14" width="78" height="26" rx="13" fill={palette.brasa} />
          <Rect x="72" y="46" width="78" height="26" rx="13" fill={palette.mare} />
        </G>
      ) : null}
      {variant === 'erro' ? (
        <G>
          {/* prato pela metade: algo não chegou à mesa */}
          <Circle cx="80" cy="64" r="44" fill="none" stroke={palette.linha} strokeWidth="6" />
          <Path d="M36 64 A44 44 0 0 1 124 64 Z" fill={palette.superficie2} />
          <Rect x="56" y="98" width="48" height="10" rx="5" fill={palette.tintaSuave} />
        </G>
      ) : null}
    </Svg>
  );
}

const ACCENTS = [palette.brasa, palette.mare, palette.dende] as const;

/** Cor de acento estável por nome (a mesma pessoa sempre recebe o mesmo prato). */
export function accentFor(name: string | null): string {
  const n = (name ?? '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return ACCENTS[n % ACCENTS.length] ?? palette.brasa;
}

/**
 * Substituto ilustrado da foto do perfil: um prato visto de cima (círculo + aro) com uma
 * meia-lua de acento e as iniciais em `display`. Ocupa todo o contêiner pai.
 * Não é um "bloco de letra": a letra fica dentro do prato, em tamanho moderado.
 */
export function PlatePlaceholder({
  name,
  style,
  size,
  testID = 'plate-placeholder',
}: {
  name: string | null;
  /** Lado do contêiner, quando já conhecido (avatar); senão é medido no layout. */
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const [measured, setMeasured] = useState(0);
  const box = size ?? measured;
  const accent = accentFor(name);
  const fontSize = Math.min(56, Math.max(14, Math.round(box * 0.26)));
  return (
    <View
      testID={testID}
      style={[StyleSheet.absoluteFill, styles.placeholder, style]}
      onLayout={
        size
          ? undefined
          : (e) =>
              setMeasured(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height) || 0)
      }
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" {...hidden}>
        <Circle cx="50" cy="50" r="40" fill={palette.superficie} />
        <Circle cx="50" cy="50" r="31" fill="none" stroke={palette.linha} strokeWidth="2.5" />
        <Path d="M22 74 A34 34 0 0 0 78 74 Z" fill={accent} opacity={0.9} />
      </Svg>
      <View style={styles.initialsWrap} pointerEvents="none" {...hidden}>
        <Text
          testID={`${testID}-initials`}
          style={[styles.initials, { fontSize, lineHeight: Math.round(fontSize * 1.15) }]}
          allowFontScaling={false}
        >
          {initials(name)}
        </Text>
      </View>
    </View>
  );
}

/**
 * Espera com a marca: símbolo + "Meet & Eat." e uma legenda. Pulsa devagar; com
 * "Remover animações" fica parado. Anunciado uma vez como "Carregando".
 */
export function BrandLoading({
  label = 'Carregando',
  caption = 'Arrumando a mesa…',
}: {
  label?: string;
  caption?: string;
}) {
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.55, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, opacity]);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={styles.loading}
      testID="brand-loading"
    >
      <Animated.View style={{ opacity }}>
        <BrandSymbol size={56} />
      </Animated.View>
      <Logo size={40} />
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontFamily: fonts.display, color: colors.text, letterSpacing: -0.5 },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  caption: { ...type.caption, color: colors.muted },
});
