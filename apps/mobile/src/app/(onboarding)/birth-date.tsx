import { router } from 'expo-router';
import { useState } from 'react';
import { submitBirthDate } from '@/lib/auth';
import { checkBirthDate } from '@/lib/validation';
import { useSession } from '@/providers/session';
import { onboardingStep } from '@/lib/onboarding-rules';
import { ErrorText, Field, PrimaryButton, ScrollScreen, StepHeader } from '@/ui/components';

const MESSAGES = {
  formato: 'Use o formato dd/mm/aaaa com uma data válida.',
  futuro: 'A data não pode estar no futuro.',
  menor: 'O Meet & Eat é só para maiores de 18 anos.',
} as const;

function mask(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export default function BirthDateScreen() {
  const { refreshAccount } = useSession();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    const check = checkBirthDate(value);
    // Menor de idade também é enviado: o servidor bloqueia a conta e registra a tentativa (US-02).
    if (!check.ok && check.reason !== 'menor') {
      setError(MESSAGES[check.reason]);
      return;
    }
    const iso = check.ok ? check.iso : value.split('/').reverse().join('-');
    setError(null);
    setSaving(true);
    try {
      const status = await submitBirthDate(iso);
      await refreshAccount();
      if (status === 'pending_onboarding') router.replace('/consent');
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollScreen
      footer={
        <PrimaryButton
          title="Continuar"
          onPress={handleSave}
          disabled={value.length !== 10}
          loading={saving}
        />
      }
    >
      <StepHeader
        {...onboardingStep('birth-date')}
        title="Qual é a sua data de nascimento?"
        subtitle="Precisamos confirmar que você tem 18 anos ou mais. Ela não poderá ser alterada depois e outras pessoas só verão sua idade."
      />
      <Field
        label="Data de nascimento"
        value={value}
        onChangeText={(text) => setValue(mask(text))}
        keyboardType="number-pad"
        placeholder="dd/mm/aaaa"
        maxLength={10}
        returnKeyType="done"
        onSubmitEditing={() => {
          if (value.length === 10 && !saving) void handleSave();
        }}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
