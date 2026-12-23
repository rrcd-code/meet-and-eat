import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  answerError,
  cleanAnswer,
  GAME_ANSWER_MAX,
  gameView,
  type Game,
  type GameView,
} from '@/lib/game-rules';
import { Button } from './Button';
import { ErrorText, Field } from './components';
import { colors, radii, shadows, spacing, type } from './theme';

export interface GameCardProps {
  /**
   * Só os campos que a tela usa. De propósito não há nada de moderação: o servidor não manda, e a
   * espera tem de ser idêntica para "não respondeu", "em revisão" e "oculta" (GK #41 P2).
   */
  game: Pick<Game, 'game_id' | 'question' | 'sent_by_me' | 'status' | 'my_answer' | 'other_answer'>;
  otherName: string;
  /** Envia a resposta; resolve com `null` (deu certo) ou a mensagem de erro pt-BR. */
  onAnswer?: (gameId: string, answer: string) => Promise<string | null>;
}

const VIEW_ICON: Record<GameView, keyof typeof Ionicons.glyphMap> = {
  responder: 'create-outline',
  aguardando: 'hourglass-outline',
  revelada: 'sparkles-outline',
  expirada: 'time-outline',
};

/** Card de uma pergunta do jogo: responder → aguardando → revelada (ou expirada). */
export function GameCard({ game, otherName, onAnswer }: GameCardProps) {
  const view = gameView(game);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const who = game.sent_by_me ? 'Você perguntou' : `${otherName} perguntou`;
  const count = cleanAnswer(draft).length;

  async function submit() {
    if (!onAnswer || sendingRef.current) return;
    const invalid = answerError(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const err = await onAnswer(game.game_id, cleanAnswer(draft));
      if (err) setError(err);
      else setDraft('');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <View style={styles.card} testID={`game-${view}`}>
      <View style={styles.head}>
        <Ionicons
          name={VIEW_ICON[view]}
          size={18}
          color={colors.primary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <Text style={styles.who}>{who}</Text>
      </View>
      <Text accessibilityRole="header" style={styles.question}>
        {game.question}
      </Text>

      {view === 'responder' ? (
        <>
          <Field
            label="Sua resposta"
            value={draft}
            onChangeText={setDraft}
            multiline
            maxLength={GAME_ANSWER_MAX + 20}
            placeholder="Escreva do seu jeito"
            accessibilityHint={`Até ${GAME_ANSWER_MAX} caracteres. Depois de enviada, não dá para editar.`}
          />
          <Text
            style={[styles.counter, count > GAME_ANSWER_MAX && styles.counterOver]}
            accessibilityLabel={`${count} de ${GAME_ANSWER_MAX} caracteres`}
          >
            {`${count}/${GAME_ANSWER_MAX}`}
          </Text>
          <Text style={styles.hint}>
            {`A resposta de ${otherName} aparece quando vocês dois responderem. Depois de enviada, a sua não pode ser editada.`}
          </Text>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button
            title="Responder"
            icon="send"
            onPress={() => void submit()}
            loading={sending}
            disabled={count === 0}
          />
        </>
      ) : null}

      {view === 'aguardando' ? (
        <>
          <Answer label="Sua resposta (enviada)" text={game.my_answer} />
          <View style={styles.wait} accessible accessibilityLiveRegion="polite">
            <Text style={styles.waitText}>
              {`Aguardando ${otherName}. As duas respostas aparecem ao mesmo tempo para vocês dois.`}
            </Text>
          </View>
        </>
      ) : null}

      {view === 'revelada' ? (
        <>
          <Answer label="Você" text={game.my_answer} />
          <Answer label={otherName} text={game.other_answer} highlight />
        </>
      ) : null}

      {view === 'expirada' ? (
        <>
          {game.my_answer ? <Answer label="Sua resposta" text={game.my_answer} /> : null}
          <Text style={styles.hint}>O prazo desta pergunta acabou sem as duas respostas.</Text>
        </>
      ) : null}
    </View>
  );
}

function Answer({
  label,
  text,
  highlight,
}: {
  label: string;
  text: string | null;
  highlight?: boolean;
}) {
  if (!text) return null;
  return (
    <View
      style={[styles.answer, highlight && styles.answerOther]}
      accessible
      accessibilityLabel={`${label}: ${text}`}
    >
      <Text style={styles.answerLabel}>{label}</Text>
      <Text style={styles.answerText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  who: { ...type.caption, color: colors.muted },
  question: { ...type.subheading, color: colors.text },
  counter: { ...type.caption, color: colors.muted, alignSelf: 'flex-end' },
  counterOver: { color: colors.error },
  hint: { ...type.small, color: colors.muted },
  wait: {
    padding: spacing.sm + 4,
    borderRadius: radii.md,
    backgroundColor: colors.skeleton,
  },
  waitText: { ...type.small, color: colors.text },
  answer: {
    gap: spacing.xxs,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  answerOther: { backgroundColor: colors.primarySoft },
  answerLabel: { ...type.smallStrong, color: colors.text },
  answerText: { ...type.body, color: colors.text },
});
