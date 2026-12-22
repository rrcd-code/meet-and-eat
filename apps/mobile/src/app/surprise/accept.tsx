// US-43: o convidado aceita a surpresa e marca limites (lista fechada, várias escolhas) e uma
// observação curta opcional. A tela não sabe nem mostra o tipo da surpresa.
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { respondSurprise } from '@/lib/surprise';
import {
  INVITEE_NOTE_MAX,
  SURPRISE_LIMIT_LABEL,
  SURPRISE_LIMITS,
  surpriseErrorMessage,
  type SurpriseLimit,
} from '@/lib/surprise-rules';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Field,
  PrimaryButton,
  ScrollScreen,
  Section,
} from '@/ui/components';
import { Header } from '@/ui/Header';
import { colors, type } from '@/ui/theme';

export default function AcceptSurpriseScreen() {
  const { surpriseId, name } = useLocalSearchParams<{ surpriseId: string; name?: string }>();
  const person = name || 'essa pessoa';
  const [limits, setLimits] = useState<SurpriseLimit[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  function toggle(l: SurpriseLimit) {
    setLimits((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]));
  }

  async function submit() {
    if (!surpriseId || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await respondSurprise({ surpriseId, accept: true, limits, note });
      AccessibilityInfo.announceForAccessibility('Surpresa aceita.');
      router.back();
    } catch (e) {
      setError(surpriseErrorMessage(e, 'respond'));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  const remaining = INVITEE_NOTE_MAX - note.length;

  return (
    <ScrollScreen
      header={
        <Header title="Aceitar a surpresa" subtitle={`De ${person}`} onBack={() => router.back()} />
      }
      footer={
        <>
          <PrimaryButton title="Aceitar a surpresa" loading={busy} onPress={() => void submit()} />
          {error ? <ErrorText>{error}</ErrorText> : null}
        </>
      }
    >
      <Body>
        Você não vai saber o que é a surpresa. Marque o que você não quer que aconteça: o
        restaurante e {person} vão respeitar esses limites. Se nada incomoda, é só aceitar.
      </Body>
      <Section label="O que você não quer (opcional)" hint="Pode marcar mais de uma opção.">
        <ChipGroup>
          {SURPRISE_LIMITS.map((l) => (
            <Chip
              key={l}
              label={SURPRISE_LIMIT_LABEL[l]}
              selected={limits.includes(l)}
              onPress={() => toggle(l)}
            />
          ))}
        </ChipGroup>
      </Section>
      <Field
        label="Observação para o restaurante (opcional)"
        value={note}
        onChangeText={setNote}
        maxLength={INVITEE_NOTE_MAX}
        multiline
        accessibilityHint="O restaurante e quem preparou a surpresa vão ler. Não inclua contatos nem dados pessoais sensíveis."
      />
      <Text style={styles.hint}>
        O restaurante e {person} vão ler. Não inclua telefone, e-mail, @, links ou dados pessoais
        sensíveis.
      </Text>
      <Text
        style={styles.counter}
        accessibilityLabel={`${remaining} caracteres restantes`}
        accessibilityLiveRegion={remaining <= 20 ? 'polite' : 'none'}
      >
        {note.length}/{INVITEE_NOTE_MAX}
      </Text>
      <Body>
        Custos combinados e pagos no restaurante. Você pode desistir depois, até 2 horas antes.
      </Body>
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  hint: { ...type.caption, color: colors.muted },
  counter: { ...type.caption, color: colors.muted, textAlign: 'right' },
});
