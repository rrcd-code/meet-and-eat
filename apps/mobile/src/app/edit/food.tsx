import type { PriceRange } from '@meet-and-eat/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { loadCatalog, loadSavedFood, saveFood, type CatalogItem } from '@/lib/onboarding';
import {
  foodComplete,
  INTENT_LABEL,
  MAX_CUISINES,
  MIN_CUISINES,
  toggleWithLimit,
  type Intent,
} from '@/lib/onboarding-rules';
import { PRICE_EDIT_TEXT } from '@/lib/price-range-rules';
import { CUISINE_EMOJI } from '@/lib/profile-blocks';
import { Chip, ChipGroup, ErrorText, Section } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { PriceRangeChips } from '@/ui/PriceRangeChips';
import { SkeletonGroup } from '@/ui/Skeleton';
import { useEditForm } from '@/ui/useEditForm';

const INTENTS: Intent[] = ['namoro_serio', 'casual', 'amizade', 'ainda_descobrindo'];

/** Gostos gastronômicos (UX-3). As mesmas regras do onboarding: o servidor revalida. */
export default function EditFoodScreen() {
  const [cuisineOptions, setCuisineOptions] = useState<CatalogItem[]>([]);
  const [styleOptions, setStyleOptions] = useState<CatalogItem[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [prices, setPrices] = useState<PriceRange[]>([]);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useEditForm({
    load: () =>
      Promise.all([
        loadCatalog('catalog_cuisines'),
        loadCatalog('catalog_outing_styles'),
        loadSavedFood(),
      ]),
    apply: ([c, s, saved]) => {
      setCuisineOptions(c);
      setStyleOptions(s);
      setCuisines(saved.cuisines);
      setStyles(saved.outingStyles);
      setPrices(saved.priceRanges);
      setIntent(saved.intent);
    },
    snapshot: ([, , saved]) => ({
      c: [...saved.cuisines].sort(),
      s: [...saved.outingStyles].sort(),
      p: saved.priceRanges.join(','),
      i: saved.intent,
    }),
    current: { c: [...cuisines].sort(), s: [...styles].sort(), p: prices.join(','), i: intent },
  });

  const ready = foodComplete({ cuisines, outingStyles: styles, priceRanges: prices, intent });

  async function handleSave() {
    if (prices.length === 0 || intent === null) return;
    setError(null);
    try {
      const saved = await form.save(() =>
        saveFood({ cuisines, outingStyles: styles, priceRanges: prices, intent }),
      );
      if (!saved) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    }
  }

  return (
    <EditScreen
      title="Gostos gastronômicos"
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={!form.ready || !ready}
      saving={form.saving}
    >
      {form.status === 'loading' ? (
        <SkeletonGroup accessibilityLabel="Carregando seus gostos" />
      ) : null}
      {form.status === 'error' ? (
        <LoadError message="Não foi possível carregar seus gostos." onRetry={form.retry} />
      ) : null}
      {!form.ready ? null : (
        <>
          <Section
            label="Culinárias"
            hint={`Escolha de ${MIN_CUISINES} a ${MAX_CUISINES}. Selecionadas: ${cuisines.length}`}
          >
            <ChipGroup>
              {cuisineOptions.map((c) => (
                <Chip
                  key={c.key}
                  label={c.label}
                  emoji={CUISINE_EMOJI[c.label]}
                  selected={cuisines.includes(c.key)}
                  disabled={!cuisines.includes(c.key) && cuisines.length >= MAX_CUISINES}
                  onPress={() => setCuisines(toggleWithLimit(cuisines, c.key, MAX_CUISINES))}
                />
              ))}
            </ChipGroup>
          </Section>
          <Section label="Como você gosta de sair">
            <ChipGroup>
              {styleOptions.map((s) => (
                <Chip
                  key={s.key}
                  label={s.label}
                  selected={styles.includes(s.key)}
                  onPress={() => setStyles(toggleWithLimit(styles, s.key, 7))}
                />
              ))}
            </ChipGroup>
          </Section>
          <Section label={PRICE_EDIT_TEXT.label} hint={PRICE_EDIT_TEXT.hint}>
            <PriceRangeChips value={prices} onChange={setPrices} />
          </Section>
          <Section
            label="O que você procura"
            hint="Obrigatório e sempre visível no seu perfil. Quem escolhe amizade só vê e só é visto por quem também escolheu amizade."
          >
            <ChipGroup>
              {INTENTS.map((i) => (
                <Chip
                  key={i}
                  label={INTENT_LABEL[i]}
                  single
                  selected={intent === i}
                  onPress={() => setIntent(i)}
                />
              ))}
            </ChipGroup>
          </Section>
        </>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}
