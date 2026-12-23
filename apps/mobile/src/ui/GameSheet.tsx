import { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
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
  SEND_BLOCK_TEXT,
  sendBlock,
  type Game,
  type GameQuestion,
} from '@/lib/game-rules';
import { Button } from './Button';
import { ErrorText } from './components';
import { haptic } from './haptics';
import { GameCard } from './GameCard';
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
        color={selected ? colors.primary : colors.muted}
      />
    </Pressable>
  );
}

export interface GameSheetProps {
  visible: boolean;
  onClose: () => void;
  otherName: string;
  games: Game[];
  /** null = carregando; [] = sem catálogo (erro ou vazio). */
  catalog: GameQuestion[] | null;
  loading?: boolean;
  /** Erro ao carregar os jogos (pt-BR neutro). */
  loadError?: string | null;
  onSend: (questionKey: string | null) => Promise<string | null>;
  onAnswer: (gameId: string, answer: string) => Promise<string | null>;
  /** Abre "Segurança" (denunciar, desfazer match, bloquear): sempre a um toque. */
  onSafety: () => void;
  /** Relógio injetável para testes. */
  now?: () => Date;
}

const ORDER: Record<Game['status'], number> = { aguardando: 0, revelada: 1, expirada: 2 };

/**
 * "Jogo de perguntas" (US-66..US-69): uma pessoa escolhe uma pergunta da lista fechada (ou
 * "Surpreenda-me"); cada resposta só aparece quando as duas responderam. Limites por conversa e por
 * dia com mensagem amigável; denúncia e bloqueio continuam acessíveis.
 */
export function GameSheet({
  visible,
  onClose,
  otherName,
  games,
  catalog,
  loading,
  loadError,
  onSend,
  onAnswer,
  onSafety,
  now = () => new Date(),
}: GameSheetProps) {
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // ao fechar, volta para a lista (ajuste durante o render, sem efeito)
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (!visible) {
      setPicking(false);
      setChoice(null);
      setError(null);
    }
  }

  const block = sendBlock(games, now());
  const options = availableQuestions(catalog ?? [], games);
  const sorted = [...games].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || b.created_at.localeCompare(a.created_at),
  );

  async function send(key: string | null) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const err = await onSend(key);
      if (err) setError(err);
      else {
        setPicking(false);
        setChoice(null);
        AccessibilityInfo.announceForAccessibility('Pergunta enviada');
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
      title={picking ? 'Escolha uma pergunta' : 'Jogo de perguntas'}
    >
      {picking ? (
        <>
          <Text style={styles.body}>
            {`Vocês dois respondem. Nenhum vê a resposta do outro antes de responder também.`}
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
          <Button
            title="Voltar"
            variant="ghost"
            icon="chevron-back"
            onPress={() => setPicking(false)}
            disabled={sending}
          />
        </>
      ) : (
        <>
          <Text style={styles.body}>
            {`Mande uma pergunta para ${otherName}. As respostas de vocês só aparecem quando os dois responderem.`}
          </Text>
          {block ? (
            <View style={styles.block} accessible accessibilityLiveRegion="polite">
              <Text style={styles.blockText}>{SEND_BLOCK_TEXT[block]}</Text>
            </View>
          ) : (
            <Button
              title="Mandar uma pergunta"
              icon="add-circle-outline"
              onPress={() => {
                setError(null);
                setPicking(true);
              }}
              disabled={!!loading}
            />
          )}
          {loadError ? <ErrorText>{loadError}</ErrorText> : null}
          {loading && games.length === 0 ? (
            <ActivityIndicator color={colors.primary} accessibilityLabel="Carregando perguntas" />
          ) : null}
          {!loading && !loadError && games.length === 0 ? (
            <Text style={styles.hint}>Nenhuma pergunta nesta conversa ainda.</Text>
          ) : null}
          {sorted.map((g) => (
            <GameCard key={g.game_id} game={g} otherName={otherName} onAnswer={onAnswer} />
          ))}
          <Button
            title="Denunciar ou bloquear"
            variant="ghost"
            icon="shield-checkmark-outline"
            onPress={onSafety}
          />
        </>
      )}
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
    backgroundColor: colors.surface,
  },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionPressed: { opacity: 0.8 },
  optionText: { ...type.body, color: colors.text, flex: 1 },
  optionTextOn: { color: colors.primary },
  block: { padding: spacing.sm + 4, borderRadius: radii.md, backgroundColor: colors.skeleton },
  blockText: { ...type.small, color: colors.text },
});
