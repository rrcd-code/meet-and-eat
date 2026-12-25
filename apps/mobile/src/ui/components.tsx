/**
 * Componentes de tela compartilhados. Mantém a API usada pelas telas existentes
 * (PrimaryButton, SecondaryButton, Chip, Field…) sobre o kit do design system (D-17).
 */
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type RefreshControlProps,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, IconButton } from './Button';
import { ProgressBar } from './ProgressBar';
import { colors, radii, spacing, touch, type } from './theme';

export { Chip, ChipGroup } from './Chip';
export { ErrorText } from './Toast';

export function Screen({ children, header }: { children: ReactNode; header?: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardSafe>
        {header}
        <View style={styles.content}>{children}</View>
      </KeyboardSafe>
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
      <KeyboardSafe>
        {header}
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardSafe>
    </SafeAreaView>
  );
}

/**
 * Edge-to-edge (SDK 58): no Android a janela não encolhe com o teclado, então o conteúdo sobe
 * com padding — o botão fixo do rodapé e o campo focado continuam visíveis (UX-4).
 */
function KeyboardSafe({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      {children}
    </KeyboardAvoidingView>
  );
}

export function StepHeader({
  step,
  total,
  title,
  subtitle,
  onBack,
}: {
  step: number;
  total: number;
  title: string;
  /** Texto de apoio logo abaixo do título. */
  subtitle?: string;
  /** "Voltar" ao passo anterior (só quando há tela anterior). */
  onBack?: () => void;
}) {
  return (
    <View style={styles.stepHeader}>
      <View style={styles.stepTop}>
        {onBack ? (
          <IconButton
            icon="chevron-back"
            accessibilityLabel="Voltar ao passo anterior"
            onPress={onBack}
          />
        ) : null}
        <View style={styles.flex}>
          <ProgressBar value={step} max={total} accessibilityLabel="Progresso do cadastro" />
        </View>
      </View>
      <Text style={styles.stepCount} importantForAccessibility="no" accessibilityElementsHidden>
        Passo {step} de {total}
      </Text>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {subtitle ? <Text style={styles.body}>{subtitle}</Text> : null}
    </View>
  );
}

/**
 * Área com rótulo e controles. M14-A2 (D-45): fundo `superficie-controle` (≥1,5:1 contra o
 * `carvao`), para a área se destacar da tela; os controles dentro dela têm o mesmo fundo e se
 * distinguem pela borda `contorno` (≥3:1). Não use dentro de um cartão `superficie` (1,42:1).
 */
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
    // testID: a auditoria de contraste por render (ui/contrast-render.test) acha as áreas por ele
    <View style={styles.section} testID="section-area">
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
        keyboardAppearance="dark"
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
  flex: { flex: 1 },
  content: { flex: 1, padding: spacing.lg, gap: spacing.md, justifyContent: 'center' },
  title: { ...type.title, color: colors.text },
  body: { ...type.body, color: colors.muted },
  notice: {
    ...type.small,
    color: colors.text,
    backgroundColor: colors.primarySoft,
    // M14-A2 (QA69-5): borda para a caixa não sumir dentro de uma Section (fundo a 1,10:1)
    borderWidth: 1,
    borderColor: colors.controlDivider,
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
    // M14-A2: o campo usa o fundo de controle (superficie-controle) com borda contorno
    backgroundColor: colors.chipBg,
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
  stepTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touch.min },
  stepCount: { ...type.caption, color: colors.primary },
  section: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.areaBg,
  },
  hint: { ...type.caption, color: colors.muted },
});
