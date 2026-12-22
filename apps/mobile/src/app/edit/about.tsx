import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { activeConsents, grantConsents, loadSavedBasics } from '@/lib/onboarding';
import { GENDER_LABEL, SEEKING_LABEL, toggleWithLimit, type Gender } from '@/lib/onboarding-rules';
import { saveAbout } from '@/lib/profile';
import { Body, Chip, ChipGroup, ErrorText, Field, Notice, Section } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { useEditForm } from '@/ui/useEditForm';

const GENDERS: Gender[] = ['mulher', 'homem', 'nao_binario'];

/**
 * Sobre você (UX-3): nome, gênero, "quero conhecer" e bairro. Gênero e preferência exigem o
 * consentimento `genero_preferencia`; sem ele, a pessoa pode autorizar de novo aqui.
 */
export default function EditAboutScreen() {
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [seeking, setSeeking] = useState<Gender[]>([]);
  const [neighborhood, setNeighborhood] = useState('');
  const [consented, setConsented] = useState(false);
  const [authorize, setAuthorize] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useEditForm({
    load: () => Promise.all([loadSavedBasics(), activeConsents()]),
    apply: ([saved, consents]) => {
      setDisplayName(saved.displayName);
      setGender(saved.gender);
      setSeeking(saved.seeking);
      setNeighborhood(saved.neighborhood);
      setConsented(consents.includes('genero_preferencia'));
    },
    snapshot: ([saved]) => ({
      name: saved.displayName,
      gender: saved.gender,
      seeking: [...saved.seeking].sort(),
      neighborhood: saved.neighborhood,
      authorize: false,
    }),
    current: { name: displayName, gender, seeking: [...seeking].sort(), neighborhood, authorize },
  });

  const name = displayName.trim();
  const genderAllowed = consented || authorize;
  const genderComplete = gender !== null && seeking.length >= 1;
  // com consentimento, gênero e "quero conhecer" seguem obrigatórios (descoberta depende deles)
  const valid = name.length >= 1 && name.length <= 40 && (!genderAllowed || genderComplete);

  async function handleSave() {
    setError(null);
    try {
      const saved = await form.save(async () => {
        if (!consented && authorize) {
          await grantConsents(['genero_preferencia']);
          setConsented(true); // nova tentativa após falha não repete o aceite
        }
        await saveAbout({
          displayName,
          neighborhood,
          gender: genderAllowed && gender ? { gender, seeking } : null,
        });
      });
      if (!saved) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    }
  }

  return (
    <EditScreen
      title="Sobre você"
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={!form.ready || !valid}
      saving={form.saving}
    >
      {form.status === 'loading' ? (
        <SkeletonGroup accessibilityLabel="Carregando seus dados" />
      ) : null}
      {form.status === 'error' ? (
        <LoadError message="Não foi possível carregar seus dados." onRetry={form.retry} />
      ) : null}
      {form.ready ? (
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
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}
