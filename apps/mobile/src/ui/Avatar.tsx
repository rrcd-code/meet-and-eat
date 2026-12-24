import { Image, StyleSheet, View } from 'react-native';
import { PlatePlaceholder } from './Illustrations';
import { colors } from './theme';

export { initials } from './initials';

export interface AvatarProps {
  /** Nome exibido; usado para as iniciais e para o nome acessível. */
  name: string | null;
  uri?: string | null;
  size?: number;
  /** Anel na cor da marca (ex.: match novo). */
  ring?: boolean;
}

/** Foto redonda da pessoa; sem foto, o prato ilustrado da marca com as iniciais (M12-A). */
export function Avatar({ name, uri, size = 56, ring }: AvatarProps) {
  const label = `Foto de ${name ?? 'pessoa sem nome'}`;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[
        styles.base,
        { width: size, height: size, borderRadius: size / 2 },
        ring && styles.ring,
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={styles.image} accessibilityIgnoresInvertColors />
      ) : (
        <PlatePlaceholder name={name} size={size} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: colors.surface2,
  },
  ring: { borderWidth: 3, borderColor: colors.brand },
  image: { width: '100%', height: '100%' },
});
