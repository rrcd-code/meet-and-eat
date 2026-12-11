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
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!target || !category) return;
    setError(null);
    setBusy(true);
    try {
      const ctx = context === 'chat' || context === 'encontro' ? context : 'card';
      await reportUser({ targetId: target, context: ctx, category, description });
      if (alsoBlock) await blockUser(target);
      router.back();
    } catch {
      setError('Não foi possível enviar a denúncia. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      footer={
        <PrimaryButton
          title="Enviar denúncia"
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
