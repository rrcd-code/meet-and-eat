import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { blockUser, REPORT_LABEL, reportUser, type ReportCategory } from '@/lib/discovery';
import { reportSurprise } from '@/lib/surprise';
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
  const { target, context, surprise } = useLocalSearchParams<{
    target: string;
    context?: string;
    /** US-50: denúncia a partir da surpresa (o servidor calcula o alvo e copia a surpresa) */
    surprise?: string;
  }>();
  const fromSurprise = context === 'surpresa' && !!surprise;
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [description, setDescription] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  // evita denúncia duplicada se só o bloqueio falhar e a pessoa tentar de novo
  const [reported, setReported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // QA #35 P3-1: trava síncrona contra toque duplo (`busy` só vale no próximo render e
  // report_surprise/report_user não são idempotentes)
  const inFlight = useRef(false);

  async function submit() {
    if ((!target && !fromSurprise) || !category || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setBusy(true);
    try {
      const ctx = context === 'chat' || context === 'encontro' ? context : 'card';
      if (!reported) {
        if (fromSurprise && surprise) {
          await reportSurprise({ surpriseId: surprise, category, description });
        } else {
          await reportUser({ targetId: target, context: ctx, category, description });
        }
        setReported(true);
      }
    } catch {
      setError('Não foi possível enviar a denúncia. Tente novamente.');
      setBusy(false);
      inFlight.current = false;
      return;
    }
    try {
      if (alsoBlock && target) await blockUser(target);
      router.back();
    } catch {
      setError(
        'Denúncia enviada, mas não foi possível bloquear. Toque de novo para tentar bloquear.',
      );
    } finally {
      setBusy(false);
      inFlight.current = false;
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
      {target ? (
        <Chip
          label="Também bloquear esta pessoa"
          selected={alsoBlock}
          onPress={() => setAlsoBlock(!alsoBlock)}
        />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
