import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, palette } from './theme';

export interface AvatarProps {
  /** Nome exibido; usado para as iniciais e para o nome acessível. */
  name: string | null;
  uri?: string | null;
  size?: number;
  /** Anel na cor da marca (ex.: match novo). */
  ring?: boolean;
}

const BACKGROUNDS = [palette.tomatoSoft, palette.basilSoft, '#FCEFD2'];

export function initials(name: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function Avatar({ name, uri, size = 56, ring }: AvatarProps) {
  const label = `Foto de ${name ?? 'pessoa sem nome'}`;
  const bg = BACKGROUNDS[(name?.length ?? 0) % BACKGROUNDS.length];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[
        styles.base,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg },
        ring && styles.ring,
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={styles.image} accessibilityIgnoresInvertColors />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.38 }]}>{initials(name)}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ring: { borderWidth: 3, borderColor: colors.brand },
  image: { width: '100%', height: '100%' },
  initials: { fontFamily: fonts.displayBold, color: colors.text },
});
