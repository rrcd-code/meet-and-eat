import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { IconName } from './Button';
import { haptic } from './haptics';
import { colors, radii, spacing, touch, type } from './theme';

export interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Escolha única (radio) em vez de múltipla (checkbox). */
  single?: boolean;
  /** Emoji decorativo antes do texto (ex.: 🍣). Não entra no nome acessível. */
  emoji?: string;
  icon?: IconName;
  /** Nome acessível quando o texto visível não serve ao leitor de tela (ex.: cifrões, M14 §10). */
  accessibilityLabel?: string;
}

/**
 * Chip de opção (D-17; contraste revisto no M14-A2, D-45). Não selecionado: fundo
 * `superficie-controle`, borda `contorno` e texto `tinta`. Selecionado: fundo `selecionado`
 * (laranja sólido), texto e check `sobre-selecionado`;
 * o check garante que o estado não depende só da cor. Pares medidos em `ui/contrast.test.ts`.
 */
export function Chip({
  label,
  selected,
  onPress,
  disabled,
  single,
  emoji,
  icon,
  accessibilityLabel,
}: ChipProps) {
  const fg = selected ? colors.chipSelectedText : colors.text;
  return (
    <Pressable
      accessibilityRole={single ? 'radio' : 'checkbox'}
      accessibilityState={
        single ? { selected, disabled: !!disabled } : { checked: selected, disabled: !!disabled }
      }
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={() => {
        haptic('selection');
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.selected,
        disabled && !selected && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {emoji ? (
        <Text style={styles.emoji} importantForAccessibility="no" accessibilityElementsHidden>
          {emoji}
        </Text>
      ) : null}
      {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.text, selected && styles.textSelected]}>{label}</Text>
      {selected ? (
        <Ionicons name="checkmark" size={16} color={colors.chipSelectedText} testID="chip-check" />
      ) : null}
    </Pressable>
  );
}

export function ChipGroup({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    backgroundColor: colors.chipBg,
  },
  selected: { backgroundColor: colors.chipSelectedBg, borderColor: colors.chipSelectedBg },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
  emoji: { fontSize: 18 },
  text: { ...type.label, color: colors.text },
  textSelected: { color: colors.chipSelectedText },
});
