/**
 * Componentes de tela compartilhados. Mantém a API usada pelas telas existentes
 * (PrimaryButton, SecondaryButton, Chip, Field…) sobre o kit do design system (D-17).
 */
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type RefreshControlProps,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from './Button';
import { ProgressBar } from './ProgressBar';
import { colors, radii, spacing, touch, type } from './theme';

export { Chip, ChipGroup } from './Chip';
export { ErrorText } from './Toast';

export function Screen({ children, header }: { children: ReactNode; header?: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen}>
      {header}
      <View style={styles.content}>{children}</View>
    </SafeAreaView>
  );
}

export function ScrollScreen({
  children,
  footer,
  header,
  refreshControl,
}: {
  children: ReactNode;
  footer?: ReactNode;
  /** Cabeçalho fixo acima da rolagem (ex.: <Header />). */
  header?: ReactNode;
  /** Puxar para atualizar (RefreshControl). */
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  return (
    <SafeAreaView style={styles.screen}>
      {header}
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
      >
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function StepHeader({ step, total, title }: { step: number; total: number; title: string }) {
  return (
    <View style={styles.stepHeader}>
      <ProgressBar value={step} max={total} accessibilityLabel="Progresso do cadastro" />
      <Text style={styles.stepCount} importantForAccessibility="no" accessibilityElementsHidden>
        Passo {step} de {total}
      </Text>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
    </View>
  );
}

export function Section({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

export function SecondaryButton({
  title,
  onPress,
  disabled,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return <Button title={title} onPress={onPress} disabled={disabled} variant="ghost" />;
}

export function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return <Button title={title} onPress={onPress} disabled={disabled} loading={loading} />;
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}

export function Body({ children }: { children: ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

/** Aviso não bloqueante, anunciado ao leitor de tela sem interromper. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.notice}>
      {children}
    </Text>
  );
}

export function Field({ label, onFocus, onBlur, ...props }: TextInputProps & { label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[styles.input, focused && styles.inputFocused]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, padding: spacing.lg, gap: spacing.md, justifyContent: 'center' },
  title: { ...type.title, color: colors.text },
  body: { ...type.body, color: colors.muted },
  notice: {
    ...type.small,
    color: colors.text,
    backgroundColor: colors.primarySoft,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  field: { gap: spacing.xs + 2 },
  label: { ...type.label, color: colors.text },
  input: {
    minHeight: touch.min + 4,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    ...type.body,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  // foco: cor primária (5,42:1) e traço mais grosso — muda forma e cor
  inputFocused: { borderColor: colors.primary, borderWidth: 2.5 },
  scroll: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  stepHeader: { gap: spacing.sm },
  stepCount: { ...type.caption, color: colors.primary },
  section: { gap: spacing.sm },
  hint: { ...type.caption, color: colors.muted },
});
