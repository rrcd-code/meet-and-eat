import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import {
  deletePrompt,
  reorderPrompts,
  savePrompt,
  type MyPromptAnswer,
  type PromptOption,
} from '@/lib/profile-extras';
import {
  availablePrompts,
  canDeletePrompt,
  errorMessage,
  MAX_PROMPTS,
  moveItem,
  normalizeText,
  PROMPT_ANSWER_MAX,
  promptAnswerError,
} from '@/lib/profile-extras-rules';
import { Button, IconButton } from './Button';
import { Card } from './Card';
import { Chip, ChipGroup, ErrorText, Field, Section } from './components';
import { InReviewBadge } from './InReviewBadge';
import { Sheet } from './Sheet';
import { colors, spacing, type } from './theme';

interface Editing {
  id: string | null;
  promptKey: string | null;
  answer: string;
}

/**
 * Respostas do perfil (US-52): escolher pergunta da lista, responder (2–200 caracteres), editar,
 * trocar a pergunta, reordenar e excluir mantendo ao menos 1. Usado no cadastro e no perfil.
 * Estado de moderação só para o autor, como "Em análise" (InReviewBadge).
 */
export function PromptsEditor({
  answers,
  catalog,
  onChanged,
}: {
  answers: MyPromptAnswer[];
  catalog: PromptOption[];
  /** Recarrega do servidor depois de cada gravação (a lista oficial vem de lá). */
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const options = editing ? availablePrompts(catalog, answers, editing.id) : [];
  // pergunta já respondida que saiu do catálogo continua escolhível na própria resposta
  const current = editing?.id ? answers.find((a) => a.id === editing.id) : undefined;
  if (current && !options.some((o) => o.key === current.prompt_key))
    options.unshift({ key: current.prompt_key, label: current.prompt });
  const validation = editing ? promptAnswerError(editing) : null;
  const count = editing ? normalizeText(editing.answer).length : 0;

  async function run(fn: () => Promise<void>, onError: (m: string) => void, fallback: string) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      await fn();
      await onChanged();
      return true;
    } catch (e) {
      onError(errorMessage(e, fallback));
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function open(answer?: MyPromptAnswer) {
    setError(null);
    setTouched(false);
    setEditing(
      answer
        ? { id: answer.id, promptKey: answer.prompt_key, answer: answer.answer ?? '' }
        : { id: null, promptKey: null, answer: '' },
    );
  }

  async function submit() {
    if (!editing) return;
    setTouched(true);
    if (validation) return;
    setError(null);
    const ok = await run(
      () =>
        savePrompt({
          promptKey: editing.promptKey as string,
          answer: normalizeText(editing.answer),
          answerId: editing.id,
        }).then(() => undefined),
      setError,
      'Não foi possível salvar a resposta. Tente novamente.',
    );
    if (ok) {
      setEditing(null);
      AccessibilityInfo.announceForAccessibility('Resposta salva');
    }
  }

  async function remove(a: MyPromptAnswer) {
    setListError(null);
    const ok = await run(
      () => deletePrompt(a.id),
      setListError,
      'Não foi possível excluir. Tente novamente.',
    );
    if (ok) AccessibilityInfo.announceForAccessibility('Resposta excluída');
  }

  async function move(from: number, to: number) {
    setListError(null);
    const ids = moveItem(
      answers.map((a) => a.id),
      from,
      to,
    );
    const ok = await run(
      () => reorderPrompts(ids),
      setListError,
      'Não foi possível mudar a ordem. Tente novamente.',
    );
    if (ok) AccessibilityInfo.announceForAccessibility(`Resposta movida para a posição ${to + 1}`);
  }

  return (
    <View style={styles.root}>
      <Text style={styles.hint}>
        {`${answers.length} de ${MAX_PROMPTS} respostas. Pelo menos 1 é obrigatória.`}
      </Text>
      {answers.map((a, i) => {
        const deletable = canDeletePrompt(answers, a.id);
        return (
          <Card key={a.id} style={styles.card}>
            <View style={styles.cardBody} testID={`prompt-${i + 1}`}>
              <Text style={styles.prompt}>{a.prompt}</Text>
              <Text style={styles.answer}>{a.answer}</Text>
              {a.hidden_by_moderation ? <InReviewBadge /> : null}
              <View style={styles.actions}>
                <Button
                  title="Editar"
                  variant="ghost"
                  icon="create-outline"
                  accessibilityLabel={`Editar resposta ${i + 1}`}
                  onPress={() => open(a)}
                  disabled={busy}
                />
                <Button
                  title="Excluir"
                  variant="ghost"
                  icon="trash-outline"
                  accessibilityLabel={`Excluir resposta ${i + 1}`}
                  accessibilityHint={
                    deletable ? undefined : 'Mantenha pelo menos uma resposta no perfil'
                  }
                  onPress={() => void remove(a)}
                  disabled={busy || !deletable}
                />
                {answers.length > 1 ? (
                  <View style={styles.move}>
                    <IconButton
                      icon="arrow-up"
                      accessibilityLabel={`Mover resposta ${i + 1} para cima`}
                      onPress={() => void move(i, i - 1)}
                      disabled={busy || i === 0}
                    />
                    <IconButton
                      icon="arrow-down"
                      accessibilityLabel={`Mover resposta ${i + 1} para baixo`}
                      onPress={() => void move(i, i + 1)}
                      disabled={busy || i === answers.length - 1}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          </Card>
        );
      })}
      {listError ? <ErrorText>{listError}</ErrorText> : null}
      {answers.length < MAX_PROMPTS ? (
        <Button
          title={answers.length === 0 ? 'Responder uma pergunta' : 'Adicionar resposta'}
          variant="secondary"
          icon="add"
          onPress={() => open()}
          disabled={busy}
        />
      ) : null}

      <Sheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Editar resposta' : 'Nova resposta'}
      >
        {editing ? (
          <>
            <Section label="Escolha a pergunta">
              <ChipGroup>
                {options.map((o) => (
                  <Chip
                    key={o.key}
                    label={o.label}
                    single
                    selected={editing.promptKey === o.key}
                    onPress={() => setEditing({ ...editing, promptKey: o.key })}
                  />
                ))}
              </ChipGroup>
            </Section>
            <Field
              label="Sua resposta"
              value={editing.answer}
              onChangeText={(t) => setEditing({ ...editing, answer: t })}
              multiline
              maxLength={PROMPT_ANSWER_MAX + 20}
              placeholder="Conte do seu jeito"
              accessibilityHint={`De 2 a ${PROMPT_ANSWER_MAX} caracteres. Sem contatos ou redes sociais.`}
            />
            <Text
              style={[styles.counter, count > PROMPT_ANSWER_MAX && styles.counterOver]}
              accessibilityLabel={`${count} de ${PROMPT_ANSWER_MAX} caracteres`}
            >
              {`${count}/${PROMPT_ANSWER_MAX}`}
            </Text>
            {touched && validation ? <ErrorText>{validation}</ErrorText> : null}
            {error ? <ErrorText>{error}</ErrorText> : null}
            <Button title="Salvar resposta" onPress={() => void submit()} loading={busy} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  hint: { ...type.small, color: colors.muted },
  card: { padding: spacing.md },
  cardBody: { gap: spacing.sm },
  prompt: { ...type.label, color: colors.muted },
  answer: { ...type.body, color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  move: { flexDirection: 'row', gap: spacing.xs, marginLeft: 'auto' },
  counter: { ...type.caption, color: colors.muted, alignSelf: 'flex-end' },
  counterOver: { color: colors.error },
});
