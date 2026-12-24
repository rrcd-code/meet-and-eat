import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type TextInputProps,
} from 'react-native';
import {
  answerError,
  cleanAnswer,
  GAME_ANSWER_MAX,
  gameView,
  visibleGame,
  type Game,
  type GameView,
} from '@/lib/game-rules';
import { Button, IconButton } from './Button';
import { ErrorText, Field } from './components';
import { colors, radii, spacing, type } from './theme';

export interface GameCardProps {
  /**
   * Linha do get_icebreaker_games. De propósito não há nada de moderação: o servidor não manda, e a
   * espera tem de ser idêntica para "não respondeu", "em revisão" e "oculta" (GK #41 P2, US-91).
   */
  game: Game;
  otherName: string;
  /** Envia a resposta; resolve com `null` (deu certo) ou a mensagem de erro pt-BR. */
  onAnswer?: (gameId: string, answer: string) => Promise<string | null>;
  /** Menu do card: abre "Segurança" (denunciar, desfazer match, bloquear). */
  onSafety?: () => void;
  /** O campo do card ganhou foco (a tela rola até o card, acima do teclado). */
  onFieldFocus?: TextInputProps['onFocus'];
  onFieldBlur?: TextInputProps['onBlur'];
}

const VIEW_ICON: Record<GameView, keyof typeof Ionicons.glyphMap> = {
  responder: 'create-outline',
  aguardando: 'hourglass-outline',
  revelada: 'sparkles-outline',
  expirada: 'time-outline',
};

/**
 * Card do jogo de perguntas DENTRO da conversa (M11-J, D-27): fica na linha do tempo na posição do
 * `created_at` e é atualizado no lugar (D-28). Responder → aguardando → revelada (ou encerrado).
 * TalkBack lê em ordem: título "Jogo de perguntas" (header), quem perguntou, a pergunta, o estado e
 * a ação. Depois de responder, o foco vai para o estado novo do card.
 */
export function GameCard({
  game: raw,
  otherName,
  onAnswer,
  onSafety,
  onFieldFocus,
  onFieldBlur,
}: GameCardProps) {
  const game = visibleGame(raw);
  const view = gameView(game);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const who = game.sent_by_me ? 'Você perguntou' : `${otherName} perguntou`;
  const count = cleanAnswer(draft).length;

  // foco depois de responder: o campo some e o TalkBack iria para o topo da tela
  const stateRef = useRef<HostInstance>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (!answered.current || view === 'responder') return;
    answered.current = false;
    if (stateRef.current) AccessibilityInfo.sendAccessibilityEvent(stateRef.current, 'focus');
  }, [view]);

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
    // marcado antes: a recarga dentro de onAnswer já troca o estado do card
    answered.current = true;
    try {
      const err = await onAnswer(game.game_id, cleanAnswer(draft));
      if (err) {
        answered.current = false;
        setError(err);
      } else setDraft('');
    } catch (e) {
      answered.current = false;
      throw e;
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <View style={styles.card} testID={`game-${view}`}>
      <View style={styles.head}>
        <Ionicons
          name="dice-outline"
          size={18}
          color={colors.primary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <Text accessibilityRole="header" style={styles.title}>
          Jogo de perguntas
        </Text>
        {onSafety ? (
          <IconButton
            icon="ellipsis-horizontal"
            accessibilityLabel="Opções do jogo: denunciar ou bloquear"
            onPress={onSafety}
          />
        ) : null}
      </View>
      <Text style={styles.who}>{who}</Text>
      <Text style={styles.question}>{game.question}</Text>

      <View ref={stateRef} style={styles.state} accessible accessibilityLiveRegion="polite">
        <Ionicons
          name={VIEW_ICON[view]}
          size={16}
          color={colors.text}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <Text style={styles.stateText}>{STATE_TEXT[view](otherName)}</Text>
      </View>

      {view === 'responder' ? (
        <>
          <Field
            label="Sua resposta"
            value={draft}
            onChangeText={setDraft}
            onFocus={onFieldFocus}
            onBlur={onFieldBlur}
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
            title="Enviar resposta"
            icon="send"
            onPress={() => void submit()}
            loading={sending}
            disabled={count === 0}
          />
        </>
      ) : null}

      {view === 'aguardando' ? (
        <Answer label="Sua resposta (enviada)" text={game.my_answer} />
      ) : null}

      {view === 'revelada' ? (
        <View style={styles.pair}>
          <Answer label="Você" text={game.my_answer} />
          <Answer label={otherName} text={game.other_answer} highlight />
        </View>
      ) : null}

      {view === 'expirada' && game.my_answer ? (
        <Answer label="Sua resposta" text={game.my_answer} />
      ) : null}
    </View>
  );
}

/** Estado do card, do meu ponto de vista. A espera nunca diz por que a outra resposta não veio. */
const STATE_TEXT: Record<GameView, (other: string) => string> = {
  responder: () => 'Aguardando você',
  aguardando: (other) => `Aguardando ${other}. As duas respostas aparecem juntas.`,
  revelada: () => 'Respostas reveladas',
  expirada: () => 'Jogo encerrado. O prazo acabou sem as duas respostas.',
};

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
    alignSelf: 'stretch',
    gap: spacing.sm,
    padding: spacing.md,
    marginVertical: spacing.xs,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primarySoft,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { ...type.smallStrong, color: colors.primary, flex: 1 },
  who: { ...type.caption, color: colors.muted },
  question: { ...type.subheading, color: colors.text },
  state: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.skeleton,
  },
  stateText: { ...type.small, color: colors.text, flex: 1 },
  counter: { ...type.caption, color: colors.muted, alignSelf: 'flex-end' },
  counterOver: { color: colors.error },
  hint: { ...type.small, color: colors.muted },
  // lado a lado; com fonte grande cada resposta desce para a própria linha
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  answer: {
    flexGrow: 1,
    flexBasis: 140,
    gap: spacing.xxs,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  answerOther: { backgroundColor: colors.primarySoft },
  answerLabel: { ...type.smallStrong, color: colors.text },
  answerText: { ...type.body, color: colors.text },
});
