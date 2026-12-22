import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { activeConsents, grantConsents, loadSavedBasics } from '@/lib/onboarding';
import { GENDER_LABEL, SEEKING_LABEL, toggleWithLimit, type Gender } from '@/lib/onboarding-rules';
import { saveAbout } from '@/lib/profile';
import { Body, Chip, ChipGroup, ErrorText, Field, Notice, Section } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { SkeletonGroup } from '@/ui/Skeleton';

const GENDERS: Gender[] = ['mulher', 'homem', 'nao_binario'];

/**
 * Sobre você (UX-3): nome, gênero, "quero conhecer" e bairro. Gênero e preferência exigem o
 * consentimento `genero_preferencia`; sem ele, a pessoa pode autorizar de novo aqui.
 */
export default function EditAboutScreen() {
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [seeking, setSeeking] = useState<Gender[]>([]);
  const [neighborhood, setNeighborhood] = useState('');
  const [consented, setConsented] = useState(false);
  const [authorize, setAuthorize] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadSavedBasics(), activeConsents()])
      .then(([saved, consents]) => {
        setDisplayName(saved.displayName);
        setGender(saved.gender);
        setSeeking(saved.seeking);
        setNeighborhood(saved.neighborhood);
        setConsented(consents.includes('genero_preferencia'));
      })
      .catch(() => setError('Não foi possível carregar seus dados.'))
      .finally(() => setLoading(false));
  }, []);

  const name = displayName.trim();
  const genderAllowed = consented || authorize;
  const genderComplete = gender !== null && seeking.length >= 1;
  // com consentimento, gênero e "quero conhecer" seguem obrigatórios (descoberta depende deles)
  const ready = name.length >= 1 && name.length <= 40 && (!genderAllowed || genderComplete);

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      if (!consented && authorize) await grantConsents(['genero_preferencia']);
      await saveAbout({
        displayName,
        neighborhood,
        gender: genderAllowed && gender ? { gender, seeking } : null,
      });
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditScreen
      title="Sobre você"
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={!ready || loading}
      saving={saving}
    >
      {loading ? <SkeletonGroup accessibilityLabel="Carregando seus dados" /> : null}
      {loading ? null : (
        <>
          <Field
            label="Como quer ser chamado(a)"
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={40}
          />
          {!consented ? (
            <Section
              label="Gênero e quem você quer conhecer"
              hint="Usamos só para mostrar pessoas compatíveis. Nunca aparece no seu perfil nem é enviado a restaurantes."
            >
              <Notice>
                Você não autorizou o uso do seu gênero e preferência, então a descoberta não mostra
                pessoas. Autorize para voltar a usar.
              </Notice>
              <Chip
                label="Autorizo o uso do meu gênero e preferência"
                selected={authorize}
                onPress={() => setAuthorize(!authorize)}
              />
            </Section>
          ) : null}
          {genderAllowed ? (
            <>
              <Section label="Seu gênero">
                <ChipGroup>
                  {GENDERS.map((g) => (
                    <Chip
                      key={g}
                      label={GENDER_LABEL[g]}
                      single
                      selected={gender === g}
                      onPress={() => setGender(g)}
                    />
                  ))}
                </ChipGroup>
              </Section>
              <Section label="Quero conhecer" hint="Pode escolher mais de uma opção.">
                <ChipGroup>
                  {GENDERS.map((g) => (
                    <Chip
                      key={g}
                      label={SEEKING_LABEL[g]}
                      selected={seeking.includes(g)}
                      onPress={() => setSeeking(toggleWithLimit(seeking, g, 3))}
                    />
                  ))}
                </ChipGroup>
              </Section>
            </>
          ) : null}
          <Field
            label="Bairro (opcional)"
            value={neighborhood}
            onChangeText={setNeighborhood}
            maxLength={80}
            placeholder="Ex.: Boa Viagem"
          />
          <Body>O bairro fica só no sistema e nunca aparece no seu perfil.</Body>
        </>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}
