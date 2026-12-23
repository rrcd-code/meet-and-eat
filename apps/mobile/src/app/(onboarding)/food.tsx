import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  foodComplete,
  INTENT_LABEL,
  MAX_CUISINES,
  MIN_CUISINES,
  PRICE_LABEL,
  toggleWithLimit,
  type Intent,
} from '@/lib/onboarding-rules';
import { loadCatalog, loadSavedFood, saveFood, type CatalogItem } from '@/lib/onboarding';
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
import { stepBack } from '@/ui/stepBack';
import { VisibilityNotice } from '@/ui/VisibilityNotice';
import { SIGNUP_VISIBILITY_NOTICE } from '@/lib/profile-food-rules';

const INTENTS: Intent[] = ['namoro_serio', 'casual', 'amizade', 'ainda_descobrindo'];
const PRICES = [1, 2, 3, 4] as const;

export default function FoodScreen() {
  const [cuisineOptions, setCuisineOptions] = useState<CatalogItem[]>([]);
  const [styleOptions, setStyleOptions] = useState<CatalogItem[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [price, setPrice] = useState<number | null>(null);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useSavedDraft(loadSavedFood, (saved) => {
    setCuisines(saved.cuisines);
    setStyles(saved.outingStyles);
    setPrice(saved.priceRange);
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

  const ready = foodComplete({ cuisines, outingStyles: styles, priceRange: price, intent });

  async function handleNext() {
    if (price === null || intent === null) return;
    setError(null);
    setBusy(true);
    try {
      await saveFood({ cuisines, outingStyles: styles, priceRange: price, intent });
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
          <Section label="Faixa de preço preferida">
            <ChipGroup>
              {PRICES.map((p) => (
                <Chip
                  key={p}
                  label={PRICE_LABEL[p]}
                  single
                  selected={price === p}
                  onPress={() => setPrice(p)}
                />
              ))}
            </ChipGroup>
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
