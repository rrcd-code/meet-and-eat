import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { blockUser, REPORT_LABEL, reportUser, type ReportCategory } from '@/lib/discovery';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Field,
  PrimaryButton,
  ScrollScreen,
  Section,
  Title,
} from '@/ui/components';

const CATEGORIES = Object.keys(REPORT_LABEL) as ReportCategory[];

export default function ReportScreen() {
  const { target, context } = useLocalSearchParams<{ target: string; context?: string }>();
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [description, setDescription] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  // evita denúncia duplicada se só o bloqueio falhar e a pessoa tentar de novo
  const [reported, setReported] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!target || !category) return;
    setError(null);
    setBusy(true);
    try {
      const ctx = context === 'chat' || context === 'encontro' ? context : 'card';
      if (!reported) {
        await reportUser({ targetId: target, context: ctx, category, description });
        setReported(true);
      }
    } catch {
      setError('Não foi possível enviar a denúncia. Tente novamente.');
      setBusy(false);
      return;
    }
    try {
      if (alsoBlock) await blockUser(target);
      router.back();
    } catch {
      setError(
        'Denúncia enviada, mas não foi possível bloquear. Toque de novo para tentar bloquear.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      footer={
        <PrimaryButton
          title={reported ? 'Bloquear' : 'Enviar denúncia'}
          onPress={submit}
          disabled={!category}
          loading={busy}
        />
      }
    >
      <Title>Denunciar</Title>
      <Body>A pessoa não é avisada. Nossa equipe analisa cada denúncia.</Body>
      <Section label="O que aconteceu?">
        <ChipGroup>
          {CATEGORIES.map((c) => (
            <Chip
              key={c}
              label={REPORT_LABEL[c]}
              single
              selected={category === c}
              onPress={() => setCategory(c)}
            />
          ))}
        </ChipGroup>
      </Section>
      <Field
        label="Detalhes (opcional)"
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={2000}
      />
      <Chip
        label="Também bloquear esta pessoa"
        selected={alsoBlock}
        onPress={() => setAlsoBlock(!alsoBlock)}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
