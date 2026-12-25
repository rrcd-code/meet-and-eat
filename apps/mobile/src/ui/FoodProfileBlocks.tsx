import Ionicons from '@expo/vector-icons/Ionicons';
import type { FoodCatalogItem, ProfileFood } from '@meet-and-eat/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CUISINE_EMOJI } from '@/lib/profile-blocks';
import {
  commonFirst,
  itemA11yLabel,
  NO_COMMON_SLOT,
  priceText,
  slotText,
} from '@/lib/profile-food-rules';
import { colors, radii, spacing, type } from './theme';

type IconName = keyof typeof Ionicons.glyphMap;

function Block({
  title,
  icon,
  testID,
  children,
}: {
  title: string;
  icon: IconName;
  testID: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.block} testID={testID}>
      <View style={styles.head}>
        <Ionicons name={icon} size={18} color={colors.primary} />
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** Item do catálogo; o "em comum" tem destaque visual (cor + ícone) e no leitor de tela. */
function ItemTag({ item, emoji }: { item: FoodCatalogItem; emoji?: string }) {
  return (
    <View
      style={[styles.tag, item.common && styles.tagCommon]}
      accessible
      accessibilityLabel={itemA11yLabel(item)}
      testID={item.common ? 'food-item-common' : 'food-item'}
    >
      {emoji ? <Text style={styles.emoji}>{emoji}</Text> : null}
      <Text style={[styles.tagText, item.common && styles.tagTextCommon]}>{item.label}</Text>
      {item.common ? (
        <Ionicons name="checkmark-circle" size={16} color={colors.chipSelectedText} />
      ) : null}
    </View>
  );
}

function ItemList({ items, emojis }: { items: FoodCatalogItem[]; emojis?: boolean }) {
  return (
    <View style={styles.tags}>
      {commonFirst(items).map((i) => (
        <ItemTag
          key={i.key}
          item={i}
          emoji={emojis ? (CUISINE_EMOJI[i.label] ?? '🍽️') : undefined}
        />
      ))}
    </View>
  );
}

/**
 * Blocos do perfil completo (M11-C2, US-83..US-85): cozinhas e estilos (lista do dono, em comum
 * destacado), faixa de preço (só se ligada), horários em comum (só a interseção) e favoritos em
 * comum (só com match ativo). Mostra exatamente o que o servidor mandou: chave ausente = oculto.
 * Na pré-visualização do próprio perfil não há "em comum" (depende de quem vê).
 */
export function foodBlocks(food: ProfileFood, preview: boolean): ReactNode[] {
  const out: ReactNode[] = [];
  const anyCommon =
    !preview && [...(food.cuisines ?? []), ...(food.outing_styles ?? [])].some((i) => i.common);
  if (food.cuisines && food.cuisines.length > 0) {
    out.push(
      <Block
        key="food-cuisines"
        testID="food-cuisines"
        title="Cozinhas favoritas"
        icon="restaurant-outline"
      >
        <ItemList items={food.cuisines} emojis />
      </Block>,
    );
  }
  if ((food.outing_styles && food.outing_styles.length > 0) || food.price_range !== undefined) {
    const price = food.price_range !== undefined ? priceText(food.price_range) : null;
    out.push(
      <Block key="food-style" testID="food-style" title="Jeito de sair" icon="sparkles-outline">
        {food.outing_styles && food.outing_styles.length > 0 ? (
          <ItemList items={food.outing_styles} />
        ) : null}
        {price ? (
          <View style={styles.row} accessible accessibilityLabel={price.a11y} testID="food-price">
            <Ionicons name="wallet-outline" size={16} color={colors.text} />
            <Text style={styles.body}>{price.text}</Text>
          </View>
        ) : null}
      </Block>,
    );
  }
  if (anyCommon) {
    out.push(
      <View
        key="food-legend"
        style={styles.legend}
        accessible={false}
        importantForAccessibility="no"
      >
        <Ionicons name="checkmark-circle" size={14} color={colors.chipSelectedBg} />
        <Text style={styles.legendText}>Em comum com você</Text>
      </View>,
    );
  }
  if (!preview && food.common_slots !== undefined) {
    const slots = food.common_slots.map(slotText);
    out.push(
      <Block key="food-slots" testID="food-slots" title="Horários em comum" icon="calendar-outline">
        {slots.length > 0 ? (
          <Text
            style={styles.body}
            accessibilityLabel={`Vocês dois costumam ter livre: ${slots.map((s) => s.a11y).join(', ')}`}
          >
            {`Vocês dois costumam ter livre: ${slots.map((s) => s.text).join(', ')}`}
          </Text>
        ) : (
          <Text style={styles.muted}>{NO_COMMON_SLOT}</Text>
        )}
      </Block>,
    );
  }
  if (food.common_favorites && food.common_favorites.length > 0) {
    out.push(
      <Block
        key="food-favorites"
        testID="food-favorites"
        title="Restaurantes favoritos em comum"
        icon="storefront-outline"
      >
        {food.common_favorites.map((f) => (
          <View
            key={f.restaurant_id}
            style={styles.row}
            accessible
            accessibilityLabel={`${f.name}, ${f.neighborhood}, em comum`}
          >
            <Ionicons name="heart" size={16} color={colors.primary} />
            <Text style={styles.body}>
              {f.name}
              <Text style={styles.muted}>{` · ${f.neighborhood}`}</Text>
            </Text>
          </View>
        ))}
      </Block>,
    );
  }
  return out;
}

const styles = StyleSheet.create({
  block: {
    padding: spacing.md,
    gap: spacing.smd,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...type.tituloBloco, color: colors.text, flex: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md - 4,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    // M14-A2 (D-45): borda visível (contorno ≥3:1 contra superficie-2 e contra o bloco superficie)
    borderWidth: 1,
    borderColor: colors.controlBorder,
  },
  // "em comum" (M14-A2, QA69-6): fundo selecionado sólido, texto e check sobre-selecionado;
  // distingue-se da tag normal pela luminância (4,22:1 contra superficie-controle) e pelo check
  tagCommon: {
    backgroundColor: colors.chipSelectedBg,
    borderColor: colors.chipSelectedBg,
    borderWidth: 1.5,
  },
  emoji: { fontSize: 18 },
  tagText: { ...type.label, color: colors.text },
  tagTextCommon: { color: colors.chipSelectedText },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  body: { ...type.body, color: colors.text, flexShrink: 1 },
  muted: { ...type.small, color: colors.muted },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: -spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  legendText: { ...type.caption, color: colors.muted },
});
