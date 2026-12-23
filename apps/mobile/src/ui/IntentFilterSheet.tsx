import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { INTENT_LABEL, type Intent } from '@/lib/onboarding-rules';
import { saveIntentFilter } from '@/lib/profile-extras';
import { errorMessage, FILTER_INTENTS, INTENT_ICON } from '@/lib/profile-extras-rules';
import { Button } from './Button';
import { Chip, ChipGroup, ErrorText } from './components';
import { Sheet } from './Sheet';
import { colors, type } from './theme';

export interface IntentFilterSheetProps {
  visible: boolean;
  /** Filtro salvo no servidor (vazio = desligado). */
  value: Intent[];
  onClose: () => void;
  /** Chamado depois que o servidor aceitou o filtro novo. */
  onSaved: (intents: Intent[]) => void;
}

/**
 * Filtro opcional por intenção (US-62): múltipla escolha entre namoro sério, casual e ainda
 * descobrindo; desligado por padrão; salvo no servidor (set_discovery_intent_filter). Quem é
 * amizade não vê este filtro (a tela nem mostra o botão).
 */
export function IntentFilterSheet({ visible, value, onClose, onSaved }: IntentFilterSheetProps) {
  const [draft, setDraft] = useState<Intent[]>(value);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // ao abrir, o rascunho volta ao filtro salvo (ajuste durante o render, sem efeito)
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setDraft(value);
      setError(null);
    }
  }

  function toggle(i: Intent) {
    setDraft((d) => (d.includes(i) ? d.filter((x) => x !== i) : [...d, i]));
  }

  async function save(next: Intent[]) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const ordered = FILTER_INTENTS.filter((i) => next.includes(i));
    try {
      await saveIntentFilter(ordered);
      AccessibilityInfo.announceForAccessibility(
        ordered.length ? 'Filtro de intenção salvo' : 'Filtro de intenção desligado',
      );
      onSaved(ordered);
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível salvar o filtro. Tente novamente.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        if (!busyRef.current) onClose();
      }}
      title="Filtrar por intenção"
    >
      <Text style={styles.body}>
        Escolha o que você quer ver no Descobrir. Sem nada marcado, aparecem todas as intenções
        compatíveis com você.
      </Text>
      <ChipGroup>
        {FILTER_INTENTS.map((i) => (
          <Chip
            key={i}
            label={INTENT_LABEL[i]}
            icon={INTENT_ICON[i]}
            selected={draft.includes(i)}
            onPress={() => toggle(i)}
            disabled={busy}
          />
        ))}
      </ChipGroup>
      <Text style={styles.hint}>Ninguém vê o seu filtro.</Text>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        title="Aplicar filtro"
        icon="checkmark"
        onPress={() => void save(draft)}
        loading={busy}
      />
      {value.length > 0 ? (
        <Button
          title="Desligar filtro"
          variant="ghost"
          icon="close-circle-outline"
          onPress={() => void save([])}
          disabled={busy}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { ...type.body, color: colors.text },
  hint: { ...type.small, color: colors.muted },
});
