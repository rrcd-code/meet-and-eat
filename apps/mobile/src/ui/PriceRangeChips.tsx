import type { PriceRange } from '@meet-and-eat/shared';
import { useState } from 'react';
import { PRICE_LABEL } from '@/lib/onboarding-rules';
import {
  PRICE_EDIT_TEXT,
  PRICE_RANGES,
  priceChipA11y,
  togglePriceRange,
} from '@/lib/price-range-rules';
import { Chip, ChipGroup, ErrorText } from './components';

/**
 * Multiseleção das faixas de preço (M14-01, R-P1): 4 chips `checkbox`, nome acessível sem cifrões (§10).
 * Com 0 marcadas aparece o aviso "Escolha pelo menos uma faixa." e quem usa desativa o salvar. O aviso só
 * aparece depois que a pessoa desmarca a última (o cadastro novo começa vazio, com a dica "Escolha uma ou mais.").
 */
export function PriceRangeChips({
  value,
  onChange,
  disabled,
}: {
  value: readonly PriceRange[];
  onChange: (next: PriceRange[]) => void;
  disabled?: boolean;
}) {
  const [touched, setTouched] = useState(false);
  return (
    <>
      <ChipGroup>
        {PRICE_RANGES.map((p) => (
          <Chip
            key={p}
            label={PRICE_LABEL[p]}
            accessibilityLabel={priceChipA11y(p)}
            selected={value.includes(p)}
            disabled={disabled}
            onPress={() => {
              setTouched(true);
              onChange(togglePriceRange(value, p));
            }}
          />
        ))}
      </ChipGroup>
      {touched && value.length === 0 ? <ErrorText>{PRICE_EDIT_TEXT.minError}</ErrorText> : null}
    </>
  );
}
