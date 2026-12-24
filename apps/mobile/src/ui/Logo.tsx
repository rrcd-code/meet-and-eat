import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { BRAND_SYMBOL_ASPECT, BRAND_SYMBOL_XML } from './brand-symbol.generated';
import { colors, fonts } from './theme';

/**
 * Símbolo da marca — ÚNICO ponto do app que desenha o símbolo (M12-A, D-35).
 * O desenho vem de docs/BRAND/meet-and-eat-simbolo.svg via `scripts/brand-assets.mjs`
 * (que também gera ícone, adaptive icon e splash). Para trocar o símbolo: substitua o SVG
 * e rode o script; nada aqui muda. `size` é a altura; a largura segue a proporção do SVG.
 */
export function BrandSymbol({ size = 40 }: { size?: number }) {
  return (
    <View
      testID="brand-symbol"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size * BRAND_SYMBOL_ASPECT, height: size }}
    >
      <SvgXml xml={BRAND_SYMBOL_XML} width="100%" height="100%" />
    </View>
  );
}

/** @deprecated nome antigo (coração-garfo, D-17); use `BrandSymbol`. */
export const LogoMark = BrandSymbol;

/**
 * Palavra "Meet & Eat." em display 800 com o ponto em `brasa` — a mesma do Pitch v3.
 * `size` é a altura da linha; `showSymbol` põe o símbolo à esquerda.
 */
export function Logo({
  size = 40,
  showSymbol = false,
  accessibilityRole = 'image',
}: {
  size?: number;
  showSymbol?: boolean;
  /** `header` quando a palavra-marca é o título da tela (login). Um foco só, nome "Meet & Eat". */
  accessibilityRole?: 'image' | 'header';
}) {
  return (
    <View
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel="Meet & Eat"
      style={styles.row}
      testID="logo"
    >
      {showSymbol ? <BrandSymbol size={size * 0.8} /> : null}
      <Text
        testID="wordmark"
        allowFontScaling={false}
        style={[styles.word, { fontSize: size * 0.8, lineHeight: size }]}
      >
        Meet & Eat
        <Text testID="wordmark-dot" style={styles.dot}>
          .
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  word: { fontFamily: fonts.display, color: colors.text, letterSpacing: -0.6 },
  dot: { color: colors.brand },
});
