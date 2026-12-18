import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { IconButton } from './Button';
import { colors, spacing, type } from './theme';

export interface HeaderProps {
  title: string;
  subtitle?: string;
  /** Mostra o botão "Voltar" à esquerda. */
  onBack?: () => void;
  /** Ações à direita (ex.: IconButton de denunciar). */
  right?: ReactNode;
}

export function Header({ title, subtitle, onBack, right }: HeaderProps) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <IconButton
          icon="chevron-back"
          accessibilityLabel="Voltar"
          onPress={onBack}
          haptics="none"
        />
      ) : null}
      <View style={styles.titles}>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.background,
  },
  titles: { flex: 1, gap: spacing.xxs },
  title: { ...type.heading, color: colors.text },
  subtitle: { ...type.small, color: colors.muted },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
