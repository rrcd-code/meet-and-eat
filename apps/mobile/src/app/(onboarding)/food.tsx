import type { PriceRange } from '@meet-and-eat/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  foodComplete,
  INTENT_LABEL,
  MAX_CUISINES,
  MIN_CUISINES,
  toggleWithLimit,
  type Intent,
} from '@/lib/onboarding-rules';
import { loadCatalog, loadSavedFood, saveFood, type CatalogItem } from '@/lib/onboarding';
import { PRICE_EDIT_TEXT } from '@/lib/price-range-rules';
import { useSavedDraft } from '@/lib/use-saved-draft';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  Section,
  Notice,
  StepHeader,
} from '@/ui/components';
import { onboardingStep } from '@/lib/onboarding-rules';
import { PriceRangeChips } from '@/ui/PriceRangeChips';
import { stepBack } from '@/ui/stepBack';
import { VisibilityNotice } from '@/ui/VisibilityNotice';
import { SIGNUP_VISIBILITY_NOTICE } from '@/lib/profile-food-rules';

const INTENTS: Intent[] = ['namoro_serio', 'casual', 'amizade', 'ainda_descobrindo'];

export default function FoodScreen() {
  const [cuisineOptions, setCuisineOptions] = useState<CatalogItem[]>([]);
  const [styleOptions, setStyleOptions] = useState<CatalogItem[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [prices, setPrices] = useState<PriceRange[]>([]);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useSavedDraft(loadSavedFood, (saved) => {
    setCuisines(saved.cuisines);
    setStyles(saved.outingStyles);
    setPrices(saved.priceRanges);
    setIntent(saved.intent);
  });

  useEffect(() => {
    Promise.all([loadCatalog('catalog_cuisines'), loadCatalog('catalog_outing_styles')])
      .then(([c, s]) => {
        setCuisineOptions(c);
        setStyleOptions(s);
      })
      .catch(() => setError('Não foi possível carregar as opções.'));
  }, []);

  const ready = foodComplete({ cuisines, outingStyles: styles, priceRanges: prices, intent });

  async function handleNext() {
    if (prices.length === 0 || intent === null) return;
    setError(null);
    setBusy(true);
    try {
      await saveFood({ cuisines, outingStyles: styles, priceRanges: prices, intent });
      router.push('/dietary');
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      footer={
        <PrimaryButton
          title="Continuar"
          onPress={handleNext}
          disabled={!ready || draft.loading}
          loading={busy}
        />
      }
    >
      <StepHeader {...onboardingStep('food')} onBack={stepBack()} title="O que você ama comer?" />
      <VisibilityNotice text={SIGNUP_VISIBILITY_NOTICE} />
      {draft.loading ? <Body>Carregando o que você já salvou…</Body> : null}
      {draft.error ? <Notice>{draft.error}</Notice> : null}
      {draft.loading ? null : (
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
    </ScrollScreen>
  );
}
