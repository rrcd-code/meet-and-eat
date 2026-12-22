import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { loadCatalog, loadSavedDietary, saveDietary, type CatalogItem } from '@/lib/onboarding';
import { toggleWithLimit } from '@/lib/onboarding-rules';
import { Body, Chip, ChipGroup, ErrorText, Notice, Section } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { SkeletonGroup } from '@/ui/Skeleton';

/**
 * Restrições alimentares (UX-3). Mesma regra de consentimento do onboarding (LGPD art. 11):
 * gravar exige a autorização; desmarcar tudo apaga as restrições e revoga a autorização (I-06).
 */
export default function EditDietaryScreen() {
  const [loading, setLoading] = useState(true);
  const [options, setOptions] = useState<CatalogItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [hadConsent, setHadConsent] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadCatalog('catalog_dietary_restrictions'), loadSavedDietary()])
      .then(([o, saved]) => {
        setOptions(o);
        setSelected(saved.restrictions);
        setHadConsent(saved.authorized);
        setAuthorized(saved.authorized);
      })
      .catch(() => setError('Não foi possível carregar suas restrições.'))
      .finally(() => setLoading(false));
  }, []);

  const clearing = selected.length === 0;
  const ready = clearing ? hadConsent : authorized;

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      await saveDietary(selected);
      AccessibilityInfo.announceForAccessibility(
        clearing ? 'Restrições apagadas e autorização revogada' : 'Alterações salvas',
      );
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditScreen
      title="Restrições alimentares"
      subtitle="Privado"
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={!ready || loading}
      saving={saving}
    >
      <Body>
        Opcional. Usamos só para filtrar restaurantes — nunca para escolher pessoas, e ninguém mais
        vê. Se você desmarcar tudo e salvar, as restrições são apagadas e a autorização é revogada.
      </Body>
      {loading ? <SkeletonGroup accessibilityLabel="Carregando suas restrições" /> : null}
      {!loading && options.length === 0 && !error ? (
        <Body>Nenhuma opção disponível agora.</Body>
      ) : null}
      <ChipGroup>
        {(loading ? [] : options).map((o) => (
          <Chip
            key={o.key}
            label={o.label}
            selected={selected.includes(o.key)}
            onPress={() => setSelected(toggleWithLimit(selected, o.key, 8))}
          />
        ))}
      </ChipGroup>
      {!loading && clearing && hadConsent ? (
        <Notice>Ao salvar sem nenhuma restrição, a autorização será revogada.</Notice>
      ) : null}
      {!clearing && !hadConsent ? (
        <Section
          label="Autorização (LGPD)"
          hint="Restrições como halal, kosher ou alergias podem revelar religião ou saúde."
        >
          <Chip
            label="Autorizo o uso das minhas restrições só para filtrar restaurantes"
            selected={authorized}
            onPress={() => setAuthorized(!authorized)}
          />
        </Section>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}
