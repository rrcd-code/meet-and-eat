import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { verifyLoginCode } from '@/lib/auth';
import { isValidOtp } from '@/lib/validation';
import { Body, ErrorText, Field, PrimaryButton, Screen, Title } from '@/ui/components';

export default function VerifyScreen() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerify() {
    if (!email) return;
    setError(null);
    setChecking(true);
    try {
      await verifyLoginCode(email, code);
      // A navegação muda sozinha quando a sessão é criada (guards do _layout).
    } catch {
      setError('Código inválido ou expirado.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <Screen>
      <Title>Digite o código</Title>
      <Body>Enviamos um código para {email}.</Body>
      <Field
        label="Código de 6 dígitos"
        value={code}
        onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        maxLength={6}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <PrimaryButton
        title="Entrar"
        onPress={handleVerify}
        disabled={!isValidOtp(code)}
        loading={checking}
      />
    </Screen>
  );
}
