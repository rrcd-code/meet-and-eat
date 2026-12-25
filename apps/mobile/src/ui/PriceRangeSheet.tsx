import type { PriceRange } from '@meet-and-eat/shared';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text } from 'react-native';
import { PRICE_SHEET_TEXT, priceRangesValid, sameRanges } from '@/lib/price-range-rules';
import { setMyPriceRanges } from '@/lib/price-ranges';
import { errorMessage } from '@/lib/profile-extras-rules';
import { Button } from './Button';
import { ErrorText } from './components';
import { PriceRangeChips } from './PriceRangeChips';
import { Sheet } from './Sheet';
import { colors, touch, type } from './theme';

export interface PriceRangeSheetProps {
  visible: boolean;
  /** Faixas salvas no perfil (as mesmas de Perfil → gostos, R-P7). */
  value: PriceRange[];
  /** `price_range` em `visible_fields`; `null` = não deu para ler. */
  priceVisible: boolean | null;
  onClose: () => void;
  /** Chamado depois que o servidor gravou as faixas novas. */
  onSaved: (ranges: PriceRange[]) => void;
  /** Atalho "Mudar o que aparece no perfil" (abre `/edit/food-visibility`). */
  onOpenVisibility: () => void;
}

/**
 * Troca rápida da faixa no Descobrir (M14-02/02a, R-P2a). Diz o que a troca muda (restaurantes e,
 * com a R-P5, compatibilidade só com quem também mostra a faixa), que ela altera a faixa salva no perfil e
 * se a faixa aparece no perfil, com atalho para "O que aparece no perfil". Grava com uma chamada a
 * `set_my_price_ranges`.
 */
export function PriceRangeSheet({
  visible,
  value,
  priceVisible,
  onClose,
  onSaved,
  onOpenVisibility,
}: PriceRangeSheetProps) {
  const [draft, setDraft] = useState<PriceRange[]>(value);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // ao abrir, o rascunho volta à faixa salva (ajuste durante o render, como no filtro de intenção)
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setDraft(value);
      setError(null);
    }
  }

  async function save() {
    if (busyRef.current || !priceRangesValid(draft)) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = await setMyPriceRanges(draft);
      AccessibilityInfo.announceForAccessibility(PRICE_SHEET_TEXT.saved);
      onSaved(saved);
    } catch (e) {
      setError(errorMessage(e, PRICE_SHEET_TEXT.saveError));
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
      title={PRICE_SHEET_TEXT.title}
    >
      <Text style={styles.body}>{PRICE_SHEET_TEXT.hint}</Text>
      <PriceRangeChips value={draft} onChange={setDraft} disabled={busy} />
      <Text style={styles.body}>{PRICE_SHEET_TEXT.persistence}</Text>
      {priceVisible === true ? (
        <Text style={styles.body} testID="price-visibility-state">
          {PRICE_SHEET_TEXT.visible}
        </Text>
      ) : priceVisible === false ? (
        <Text style={styles.body} testID="price-visibility-state">
          {`${PRICE_SHEET_TEXT.hidden} ${PRICE_SHEET_TEXT.hiddenScore}`}
        </Text>
      ) : (
        <Text style={styles.muted} testID="price-visibility-state">
          {PRICE_SHEET_TEXT.visibilityUnknown}
        </Text>
      )}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={PRICE_SHEET_TEXT.shortcut}
        disabled={busy}
        onPress={onOpenVisibility}
        style={styles.link}
        hitSlop={4}
      >
        <Text style={styles.linkText}>{PRICE_SHEET_TEXT.shortcut}</Text>
      </Pressable>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        title={PRICE_SHEET_TEXT.save}
        icon="checkmark"
        onPress={() => void save()}
        loading={busy}
        disabled={!priceRangesValid(draft) || sameRanges(draft, value)}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { ...type.body, color: colors.text },
  muted: { ...type.small, color: colors.muted },
  link: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { ...type.bodyStrong, color: colors.link, textDecorationLine: 'underline' },
});
