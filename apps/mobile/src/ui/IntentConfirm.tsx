import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { INTENT_LABEL, type Intent } from '@/lib/onboarding-rules';
import { confirmIntent, dismissIntentConfirm, loadMyExtras } from '@/lib/profile-extras';
import { errorMessage, INTENT_ICON } from '@/lib/profile-extras-rules';
import { Button } from './Button';
import { Chip, ChipGroup, ErrorText } from './components';
import { Sheet } from './Sheet';
import { colors, type } from './theme';

const INTENTS: Intent[] = ['namoro_serio', 'casual', 'amizade', 'ainda_descobrindo'];

/**
 * "Confirme sua intenção" (US-55, OQ-D21-01): aparece UMA vez para quem foi migrado de
 * "conhecer pessoas" (intent_confirm_needed). Confirmar (mesmo mantendo o valor) limpa a marca no
 * servidor (`confirm_relationship_intent`). Fechar no X conta como visto (D-24, CONFIRMADO): chama
 * `dismiss_intent_confirm`, que apaga a marca sem mudar a intenção; não volta na próxima abertura.
 * Se a chamada falhar, tenta mais uma vez; a folha não reabre nesta sessão de qualquer jeito.
 */
export function IntentConfirm() {
  const [visible, setVisible] = useState(false);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadMyExtras()
      .then((e) => {
        if (!alive || !e.intent_confirm_needed) return;
        setIntent(e.intent);
        setVisible(true);
      })
      .catch(() => undefined); // falha silenciosa: tenta de novo na próxima abertura
    return () => {
      alive = false;
    };
  }, []);

  async function confirm() {
    if (!intent || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await confirmIntent(intent);
      setVisible(false);
      AccessibilityInfo.announceForAccessibility('Intenção confirmada');
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível confirmar. Tente novamente.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        // confirmação em andamento: espera a resposta do servidor (não some no meio)
        if (busyRef.current) return;
        setVisible(false);
        // fechar = visto (D-24): some de vez, sem mudar a intenção
        dismissIntentConfirm()
          .catch(() => dismissIntentConfirm())
          .catch(() => undefined);
      }}
      title="Confirme sua intenção"
    >
      <Text style={styles.body}>
        Atualizamos as opções do que você procura. Ela aparece no seu perfil para todo mundo.
        Confira se continua valendo:
      </Text>
      <ChipGroup>
        {INTENTS.map((i) => (
          <Chip
            key={i}
            label={INTENT_LABEL[i]}
            icon={INTENT_ICON[i]}
            single
            selected={intent === i}
            onPress={() => setIntent(i)}
          />
        ))}
      </ChipGroup>
      <Text style={styles.hint}>
        Quem escolhe amizade só vê e só é visto por quem também escolheu amizade.
      </Text>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        title="Confirmar"
        icon="checkmark"
        onPress={() => void confirm()}
        disabled={!intent}
        loading={busy}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { ...type.body, color: colors.text },
  hint: { ...type.small, color: colors.muted },
});
