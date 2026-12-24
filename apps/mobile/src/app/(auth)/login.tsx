import { router } from 'expo-router';
import { useState } from 'react';
import { sendLoginCode } from '@/lib/auth';
import { isValidEmail, normalizeEmail } from '@/lib/validation';
import { StyleSheet, Text, View } from 'react-native';
import { Body, ErrorText, Field, PrimaryButton, Screen } from '@/ui/components';
import { Logo } from '@/ui/Logo';
import { colors, spacing, type } from '@/ui/theme';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = isValidEmail(email);

  async function handleSend() {
    setError(null);
    setSending(true);
    try {
      await sendLoginCode(email);
      router.push({ pathname: '/verify', params: { email: normalizeEmail(email) } });
    } catch {
      setError('Não conseguimos enviar o código. Confira o e-mail e tente de novo.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen>
      {/* QA60-3: a palavra-marca é o cabeçalho (um foco, "Meet & Eat"); o slogan é lido em seguida */}
      <View style={styles.brand}>
        <Logo size={44} showSymbol accessibilityRole="header" />
        <Text style={styles.tagline}>Conectando pessoas pelo que elas amam comer.</Text>
      </View>
      <Body>Entre com seu e-mail. Vamos enviar um código de 6 dígitos.</Body>
      <Field
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        placeholder="voce@exemplo.com"
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <PrimaryButton
        title="Enviar código"
        onPress={handleSend}
        disabled={!valid}
        loading={sending}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { gap: spacing.smd, paddingTop: spacing.xl, paddingBottom: spacing.md },
  tagline: { ...type.tituloBloco, color: colors.muted },
});
