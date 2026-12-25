import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  availableQuestions,
  gameErrorMessage,
  type Game,
  type GameQuestion,
} from '@/lib/game-rules';
import { Button } from './Button';
import { ErrorText } from './components';
import { haptic } from './haptics';
import { Sheet } from './Sheet';
import { colors, radii, spacing, touch, type } from './theme';

/** Uma pergunta da lista (radio de linha inteira: textos longos quebram sem cortar). */
function QuestionOption({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        haptic('selection');
        onPress();
      }}
      style={({ pressed }) => [
        styles.option,
        selected && styles.optionOn,
        pressed && styles.optionPressed,
      ]}
    >
      <Text style={[styles.optionText, selected && styles.optionTextOn]}>{label}</Text>
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={selected ? colors.chipSelectedText : colors.muted}
      />
    </Pressable>
  );
}

export interface GameQuestionPickerProps {
  visible: boolean;
  onClose: () => void;
  games: Game[];
  /** null = carregando; [] = sem catálogo (erro ou vazio). */
  catalog: GameQuestion[] | null;
  /** Envia; resolve com `null` (deu certo) ou a mensagem de erro pt-BR. */
  onSend: (questionKey: string | null) => Promise<string | null>;
}

/**
 * Escolha da pergunta do jogo (US-88): aberta pelo botão ao lado do campo de mensagem. Lista
 * fechada + "Surpreenda-me"; ao enviar, fecha e o card aparece na conversa. Não é mais uma tela do
 * jogo (M11-J): os cards, as respostas e a revelação ficam na linha do tempo do chat.
 */
export function GameQuestionPicker({
  visible,
  onClose,
  games,
  catalog,
  onSend,
}: GameQuestionPickerProps) {
  const [choice, setChoice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // ao fechar, limpa a escolha (ajuste durante o render, sem efeito)
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (!visible) {
      setChoice(null);
      setError(null);
    }
  }

  const options = availableQuestions(catalog ?? [], games);

  async function send(key: string | null) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const err = await onSend(key);
      if (err) setError(err);
      else {
        setChoice(null);
        AccessibilityInfo.announceForAccessibility('Pergunta enviada');
        onClose();
      }
    } catch (e) {
      setError(gameErrorMessage(e, 'Não foi possível enviar a pergunta. Tente novamente.'));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        if (!sendingRef.current) onClose();
      }}
      title="Escolha uma pergunta"
    >
      <Text style={styles.body}>
        {`Vocês dois respondem na conversa. Nenhum vê a resposta do outro antes de responder também.`}
      </Text>
      <Button
        title="Surpreenda-me"
        variant="secondary"
        icon="shuffle"
        onPress={() => void send(null)}
        disabled={sending || (!!catalog && catalog.length > 0 && options.length === 0)}
        accessibilityHint="Sorteia uma pergunta que ainda não apareceu nesta conversa"
      />
      {catalog === null ? (
        <ActivityIndicator color={colors.primary} accessibilityLabel="Carregando perguntas" />
      ) : catalog.length === 0 ? (
        <Text style={styles.hint}>
          Não deu para carregar a lista agora. Você ainda pode usar “Surpreenda-me”.
        </Text>
      ) : options.length === 0 ? (
        <Text style={styles.hint}>Vocês já usaram todas as perguntas desta conversa.</Text>
      ) : (
        <View style={styles.options} accessibilityRole="radiogroup">
          {options.map((q) => (
            <QuestionOption
              key={q.key}
              label={q.label}
              selected={choice === q.key}
              onPress={() => setChoice(q.key)}
              disabled={sending}
            />
          ))}
        </View>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        title="Enviar pergunta"
        icon="send"
        onPress={() => choice && void send(choice)}
        disabled={!choice}
        loading={sending}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { ...type.body, color: colors.text },
  hint: { ...type.small, color: colors.muted },
  options: { gap: spacing.sm },
  option: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    backgroundColor: colors.chipBg,
  },
  // M14-A2 (D-45): selecionado em brasa sólido, como o Chip (≥3:1 contra o não selecionado)
  optionOn: { borderColor: colors.chipSelectedBg, backgroundColor: colors.chipSelectedBg },
  optionPressed: { opacity: 0.8 },
  optionText: { ...type.body, color: colors.text, flex: 1 },
  optionTextOn: { color: colors.chipSelectedText },
});
