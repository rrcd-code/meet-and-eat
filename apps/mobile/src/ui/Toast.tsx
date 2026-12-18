import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import type { IconName } from './Button';
import { colors, radii, shadows, spacing, type } from './theme';
import { useReducedMotion } from './useReducedMotion';

type Tone = 'info' | 'success' | 'error';

const TONES: Record<Tone, { bg: string; fg: string; icon: IconName }> = {
  info: { bg: colors.text, fg: colors.surface, icon: 'information-circle' },
  success: { bg: colors.success, fg: colors.successText, icon: 'checkmark-circle' },
  error: { bg: colors.error, fg: colors.surface, icon: 'alert-circle' },
};

export interface ToastProps {
  message: string | null;
  tone?: Tone;
  /** Chamado após `duration` ms para o pai limpar a mensagem. */
  onHide?: () => void;
  duration?: number;
}

/**
 * Aviso flutuante e passageiro (posicione-o no rodapé da tela).
 * Sucesso/info são "polite"; erro usa role alert. Some sozinho após `duration`.
 */
export function Toast({ message, tone = 'info', onHide, duration = 3500 }: ToastProps) {
  const reduced = useReducedMotion();
  const [y] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!message) return;
    y.setValue(reduced ? 0 : 24);
    if (!reduced) Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: true }).start();
    if (!onHide) return;
    const t = setTimeout(onHide, duration);
    return () => clearTimeout(t);
  }, [message, reduced, y, onHide, duration]);

  if (!message) return null;
  const t = TONES[tone];
  return (
    <Animated.View
      accessible
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
      style={[styles.toast, { backgroundColor: t.bg, transform: [{ translateY: y }] }]}
    >
      <Ionicons name={t.icon} size={20} color={t.fg} />
      <Text style={[styles.text, { color: t.fg }]}>{message}</Text>
    </Animated.View>
  );
}

/** Erro em linha, junto do campo/ação que falhou. */
export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <View accessible accessibilityRole="alert" style={styles.inline}>
      <Ionicons name="alert-circle" size={18} color={colors.error} />
      <Text style={styles.inlineText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderRadius: radii.md,
    marginHorizontal: spacing.md,
    ...shadows.raised,
  },
  text: { ...type.smallStrong, flex: 1 },
  inline: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
    backgroundColor: colors.errorSoft,
  },
  inlineText: { ...type.smallStrong, color: colors.error, flex: 1 },
});
