import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, spacing } from './theme';

export interface CardProps {
  children: ReactNode;
  /** Com `onPress` o cartão vira botão; informe `accessibilityLabel`. */
  onPress?: () => void;
  accessibilityLabel?: string;
  /**
   * `default` = superficie sobre carvao; `nested` = superficie-2 dentro de outro cartão;
   * `outlined` = borda de destaque (ex.: plano ativo); `flat` = só a borda fina. Sem sombras (M12-A).
   */
  tone?: 'default' | 'nested' | 'outlined' | 'flat';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Card({
  children,
  onPress,
  accessibilityLabel,
  tone = 'default',
  style,
  testID,
}: CardProps) {
  const base = [
    styles.card,
    tone === 'nested' && styles.nested,
    tone === 'outlined' && styles.outlined,
    tone === 'flat' && styles.flat,
    style,
  ];
  if (!onPress) {
    return (
      <View testID={testID} style={base}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  nested: { backgroundColor: colors.surface2, borderRadius: radii.md },
  outlined: { borderWidth: 1.5, borderColor: colors.primary },
  flat: { borderWidth: 1, borderColor: colors.border },
  pressed: { opacity: 0.9 },
});
