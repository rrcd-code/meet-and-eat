import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { haptic, type HapticKind } from './haptics';
import { colors, radii, spacing, touch, type } from './theme';
import { useReducedMotion } from './useReducedMotion';

/**
 * Estilo de "pressionado": com "reduzir movimento" ativo, só a opacidade muda (sem escala).
 * Gatekeeper PR #25, P3.
 */
export function pressedStyle(reduced: boolean) {
  return reduced ? styles.pressedStatic : styles.pressed;
}

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  /**
   * Retorno tátil ao tocar. Padrão: nenhum — o háptico é opt-in por ação (curtir, match,
   * chips), não global (Gatekeeper PR #25, P3; docs/DESIGN/DESIGN-SYSTEM.md §6 Movimento, vigente —
   * cores e fontes seguem docs/BRAND, D-35).
   */
  haptics?: HapticKind;
  accessibilityHint?: string;
  /** Nome acessível quando o título sozinho é ambíguo (ex.: vários "Ver cardápio"). Padrão: `title`. */
  accessibilityLabel?: string;
  testID?: string;
}

const LABEL_COLOR: Record<ButtonVariant, string> = {
  primary: colors.primaryText,
  // M14-A2 (QA69-1): rótulo em brasa-texto (link), ≥4,5:1 também sobre superficie-controle
  secondary: colors.link,
  ghost: colors.link,
  danger: colors.error,
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  haptics,
  accessibilityHint,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const reduced = useReducedMotion();
  const inactive = !!disabled || !!loading;
  const tint = LABEL_COLOR[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      // nome explícito (também durante o carregamento, com busy): o glifo do ícone não entra no nome
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      accessibilityHint={accessibilityHint}
      disabled={inactive}
      onPress={() => {
        haptic(haptics ?? 'none');
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        inactive && styles.inactive,
        pressed && pressedStyle(reduced),
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tint} accessibilityElementsHidden />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={20} color={tint} /> : null}
          <Text style={[styles.label, { color: tint }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export interface IconButtonProps {
  icon: IconName;
  /** Obrigatório: botões só com ícone precisam de nome para o leitor de tela. */
  accessibilityLabel: string;
  onPress: () => void;
  tone?: 'primary' | 'neutral' | 'success' | 'accent';
  size?: 'md' | 'lg';
  disabled?: boolean;
  haptics?: HapticKind;
  testID?: string;
}

const TONE: Record<NonNullable<IconButtonProps['tone']>, { bg: string; fg: string }> = {
  primary: { bg: colors.primary, fg: colors.primaryText },
  neutral: { bg: colors.surface, fg: colors.text },
  success: { bg: colors.success, fg: colors.successText },
  accent: { bg: colors.accent, fg: colors.accentText },
};

/** Botão circular só com ícone (ações de descoberta, voltar, fechar). */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  tone = 'neutral',
  size = 'md',
  disabled,
  haptics = 'none',
  testID,
}: IconButtonProps) {
  const reduced = useReducedMotion();
  const dim = size === 'lg' ? touch.iconCircleLg : touch.min;
  const { bg, fg } = TONE[tone];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        haptic(haptics);
        onPress();
      }}
      style={({ pressed }) => [
        styles.circle,
        { width: dim, height: dim, backgroundColor: bg },
        tone === 'neutral' && styles.circleNeutral,
        disabled && styles.inactive,
        pressed && pressedStyle(reduced),
      ]}
    >
      <Ionicons name={icon} size={size === 'lg' ? 30 : 22} color={fg} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touch.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.primary },
  ghost: { backgroundColor: 'transparent', paddingHorizontal: spacing.sm },
  danger: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.error },
  label: { ...type.button, textAlign: 'center' },
  inactive: { opacity: 0.45 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  pressedStatic: { opacity: 0.85 },
  circle: {
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleNeutral: { borderWidth: 1, borderColor: colors.border },
});
