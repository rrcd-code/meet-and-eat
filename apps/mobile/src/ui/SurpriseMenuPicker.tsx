// D20-03: prato opcional na surpresa de comida. Lista os itens do cardápio do restaurante da reserva pela mesma
// RPC da tela de cardápio (`get_restaurant_menu`: só itens disponíveis e não ocultos) e agrupa como ela
// (`groupMenu`). Escolha única, com "Sem prato" como primeira opção. O servidor confere de novo (`invalid_item`).
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { loadRestaurantMenu } from '@/lib/menu';
import { formatPrice, groupMenu, spokenPrice, type MenuSection } from '@/lib/menu-rules';
import { LoadError } from './LoadError';
import { SkeletonGroup } from './Skeleton';
import { colors, radii, spacing, touch, type } from './theme';

export interface ChosenMenuItem {
  id: string;
  name: string;
}

export interface SurpriseMenuPickerProps {
  restaurantId: string;
  selected: ChosenMenuItem | null;
  onSelect: (item: ChosenMenuItem | null) => void;
  /** Muda para recarregar a lista (ex.: depois de `invalid_item`). */
  refreshKey?: number;
}

export function SurpriseMenuPicker({
  restaurantId,
  selected,
  onSelect,
  refreshKey = 0,
}: SurpriseMenuPickerProps) {
  const [sections, setSections] = useState<MenuSection[] | null>(null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    loadRestaurantMenu(restaurantId)
      .then((rows) => {
        if (!active) return;
        setSections(groupMenu(rows));
        setError(false);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [restaurantId, refreshKey, nonce]);

  if (error && sections === null) {
    return (
      <LoadError
        message="Não foi possível carregar o cardápio. Você pode continuar sem prato."
        onRetry={() => {
          setError(false);
          setNonce((n) => n + 1);
        }}
      />
    );
  }
  if (sections === null) {
    return <SkeletonGroup variant="list" accessibilityLabel="Carregando o cardápio" />;
  }
  const empty = sections.every((s) => s.data.length === 0);

  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Prato do cardápio">
      <Option
        label="Sem prato"
        hint="O restaurante prepara a surpresa sem um prato específico."
        selected={selected === null}
        onPress={() => onSelect(null)}
      />
      {empty ? (
        <Text style={styles.hint}>
          O cardápio deste restaurante não tem pratos disponíveis agora.
        </Text>
      ) : null}
      {sections.map((s) =>
        s.data.length === 0 ? null : (
          <View key={s.id} style={styles.section}>
            <Text style={styles.category}>{s.title}</Text>
            {s.data.map((item) => (
              <Option
                key={item.id}
                label={item.name}
                price={formatPrice(item.priceCents)}
                spoken={`${item.name}, ${spokenPrice(item.priceCents)}`}
                selected={selected?.id === item.id}
                onPress={() => onSelect({ id: item.id, name: item.name })}
              />
            ))}
          </View>
        ),
      )}
    </View>
  );
}

function Option(props: {
  label: string;
  hint?: string;
  price?: string;
  spoken?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: props.selected }}
      accessibilityLabel={props.spoken ?? props.label}
      accessibilityHint={props.hint}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.option,
        props.selected && styles.optionSelected,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={props.selected ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={props.selected ? colors.primary : colors.muted}
      />
      <View style={styles.texts}>
        <Text style={styles.name}>{props.label}</Text>
        {props.price ? <Text style={styles.price}>{props.price}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  section: { gap: spacing.xs },
  category: { ...type.smallStrong, color: colors.text },
  hint: { ...type.caption, color: colors.muted },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touch.min,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionSelected: { borderColor: colors.primary },
  pressed: { opacity: 0.85 },
  texts: { flex: 1, gap: spacing.xxs },
  name: { ...type.bodyStrong, color: colors.text },
  price: { ...type.small, color: colors.muted },
});
