import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatPrice, itemAccessibilityLabel, type MenuItem } from '@/lib/menu-rules';
import { coverFor } from './RestaurantCard';
import { colors, radii, spacing, type } from './theme';
import { useReducedMotion } from './useReducedMotion';

export interface MenuItemRowProps {
  item: MenuItem;
  /** URL pública da foto (bucket `menu-photos`) ou null → marcador ilustrado. */
  photoUrl: string | null;
  tagLabels: string[];
  /** Destaque do filtro pessoal "Compatível comigo" (só as restrições de quem vê). */
  compatible: boolean;
}

/**
 * Linha de item do cardápio (US-35). Não é interativa: TalkBack lê a linha inteira como um
 * bloco (nome, preço por extenso, descrição, etiquetas, destaque). Foto e marcador são
 * decorativos — a informação está no texto.
 */
export function MenuItemRow({ item, photoUrl, tagLabels, compatible }: MenuItemRowProps) {
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const cover = coverFor(item.id);
  const showPhoto = !!photoUrl && !failed;
  return (
    <View
      accessible
      accessibilityLabel={itemAccessibilityLabel(item, tagLabels, compatible)}
      style={[styles.row, compatible && styles.rowCompatible]}
      testID={`menu-item-${item.id}`}
    >
      <View style={styles.texts}>
        <Text style={styles.name}>{item.name}</Text>
        {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
        <Text style={styles.price}>{formatPrice(item.priceCents)}</Text>
        {tagLabels.length > 0 ? (
          <View style={styles.tags}>
            {tagLabels.map((l) => (
              <View key={l} style={styles.tag}>
                <Text style={styles.tagText}>{l}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {compatible ? (
          <View style={styles.match}>
            <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            <Text style={styles.matchText}>Combina com suas restrições</Text>
          </View>
        ) : null}
      </View>
      <View
        style={styles.media}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {showPhoto ? (
          <Image
            testID="menu-item-photo"
            source={{ uri: photoUrl }}
            style={styles.photo}
            contentFit="cover"
            transition={reduced ? 0 : 200}
            onError={() => setFailed(true)}
          />
        ) : (
          <LinearGradient
            testID="menu-item-placeholder"
            colors={cover.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.photo, styles.placeholder]}
          >
            <Ionicons name={cover.icon} size={24} color={colors.brand} />
          </LinearGradient>
        )}
      </View>
    </View>
  );
}

const PHOTO = 88;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    minHeight: 48,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  rowCompatible: { borderColor: colors.success, backgroundColor: colors.successSoft },
  texts: { flex: 1, gap: spacing.xs },
  name: { ...type.bodyStrong, color: colors.text },
  description: { ...type.small, color: colors.muted },
  price: { ...type.smallStrong, color: colors.text },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tagText: { ...type.caption, color: colors.text },
  match: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  matchText: { ...type.caption, color: colors.success },
  media: { width: PHOTO },
  photo: { width: PHOTO, height: PHOTO, borderRadius: radii.md },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
