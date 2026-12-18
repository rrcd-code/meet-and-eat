import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors, fonts, palette } from './theme';

/**
 * Marca original do Meet & Eat: um coração cujo topo se abre em três dentes de garfo.
 * Desenhado do zero para o projeto (D-17) — não deriva de marca de terceiros.
 */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Rect x="0" y="0" width="48" height="48" rx="14" fill={palette.tomato} />
      {/* coração */}
      <Path
        d="M24 39 C 13 31, 8 25.5, 8 19.5 C 8 15, 11.5 12, 15.5 12 C 19 12, 22 14, 24 17.5 C 26 14, 29 12, 32.5 12 C 36.5 12, 40 15, 40 19.5 C 40 25.5, 35 31, 24 39 Z"
        fill={palette.flour}
      />
      {/* dentes do garfo recortados no coração */}
      <Rect x="19" y="10" width="2.6" height="11" rx="1.3" fill={palette.tomato} />
      <Rect x="22.7" y="10" width="2.6" height="12" rx="1.3" fill={palette.tomato} />
      <Rect x="26.4" y="10" width="2.6" height="11" rx="1.3" fill={palette.tomato} />
    </Svg>
  );
}

export function Logo({
  size = 40,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
}) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Meet & Eat" style={styles.row}>
      <LogoMark size={size} />
      {showWordmark ? (
        <Text style={[styles.word, { fontSize: size * 0.7, lineHeight: size * 0.85 }]}>
          Meet <Text style={styles.amp}>&</Text> Eat
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  word: { fontFamily: fonts.display, color: colors.text, letterSpacing: -0.5 },
  amp: { color: colors.brand },
});
