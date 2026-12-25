import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { activeConsents, grantConsents, loadSavedBasics } from '@/lib/onboarding';
import { GENDER_LABEL, SEEKING_LABEL, toggleWithLimit, type Gender } from '@/lib/onboarding-rules';
import { loadMyBio, saveAbout, saveBio } from '@/lib/profile';
import {
  confirmChildrenPlans,
  loadMyExtras,
  saveDetails,
  type MyProfileExtras,
} from '@/lib/profile-extras';
import {
  bioText,
  bioValid,
  errorMessage,
  type ChildrenPlans,
  type ChildrenReview,
} from '@/lib/profile-extras-rules';
import { BioField } from '@/ui/BioField';
import { Body, Chip, ChipGroup, ErrorText, Field, Notice, Section } from '@/ui/components';
import {
  detailsPayload,
  DetailsForm,
  draftErrors,
  draftFromDetails,
  emptyDraft,
  type DetailsDraft,
} from '@/ui/DetailsForm';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, type } from '@/ui/theme';
import { useEditForm } from '@/ui/useEditForm';

const GENDERS: Gender[] = ['mulher', 'homem', 'nao_binario'];

/**
 * "Sobre você" (UX-3 + D-34): uma tela só com o que antes ficava em "Sobre você" (nome, gênero,
 * "quero conhecer", bairro) e em "Mais sobre você" (estilo de vida, altura, signo, filhos,
 * profissão, escolaridade), mais a descrição pessoal "Sobre mim" (≤ 500). Gênero e preferência
 * exigem o consentimento `genero_preferencia`; sem ele, a pessoa pode autorizar de novo aqui.
 * Só grava a parte que mudou: bio e detalhes têm moderação própria no servidor.
 * GK58-1: se só `loadMyExtras` falhar, o resto (nome, bio, gênero, bairro) continua editável e os
 * detalhes mostram erro com "Tentar novamente" (sem gravar detalhes que não foram carregados).
 */
export default function EditAboutScreen() {
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [seeking, setSeeking] = useState<Gender[]>([]);
  const [neighborhood, setNeighborhood] = useState('');
  const [bio, setBio] = useState('');
  const [bioInReview, setBioInReview] = useState(false);
  const [draft, setDraft] = useState<DetailsDraft>(emptyDraft);
  const [professionInReview, setProfessionInReview] = useState(false);
  /** M14-B: revisão de filhos pendente e o valor carregado (D49-05: mudar o campo também confirma). */
  const [childrenReview, setChildrenReview] = useState<ChildrenReview | null>(null);
  const [loadedChildren, setLoadedChildren] = useState<ChildrenPlans | null>(null);
  const [consented, setConsented] = useState(false);
  const [authorize, setAuthorize] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // GK58-1: carga parcial — os detalhes vêm de get_my_profile_extras, que pode falhar sozinho
  const [extrasState, setExtrasState] = useState<'ok' | 'error' | 'loading'>('ok');
  // detalhes como carregados (ou já gravados nesta tela); estado, porque o render compara com eles
  const [loadedDetails, setLoadedDetails] = useState('');
  // o que foi carregado (ou já gravado nesta tela), para gravar só o que mudou
  const loaded = useRef<{ bio: string | null }>({ bio: null });

  const form = useEditForm({
    load: () =>
      Promise.all([
        loadSavedBasics(),
        activeConsents(),
        loadMyBio(),
        loadMyExtras().catch(() => null),
      ]),
    apply: ([saved, consents, savedBio, extras]) => {
      setDisplayName(saved.displayName);
      setGender(saved.gender);
      setSeeking(saved.seeking);
      setNeighborhood(saved.neighborhood);
      setConsented(consents.includes('genero_preferencia'));
      setBio(savedBio);
      loaded.current = { ...loaded.current, bio: bioText(savedBio) };
      if (extras) applyExtras(extras);
      else setExtrasState('error');
    },
    snapshot: ([saved, , savedBio]) => ({
      name: saved.displayName,
      gender: saved.gender,
      seeking: [...saved.seeking].sort(),
      neighborhood: saved.neighborhood,
      authorize: false,
      bio: bioText(savedBio),
      details: 'unchanged',
    }),
    current: {
      name: displayName,
      gender,
      seeking: [...seeking].sort(),
      neighborhood,
      authorize,
      bio: bioText(bio),
      // comparado com o que foi carregado (também depois de "Tentar novamente" só nos detalhes)
      details: detailsChanged() ? detailsPayload(draft) : 'unchanged',
    },
  });

  function applyExtras(extras: MyProfileExtras) {
    setBioInReview(extras.bio_hidden_by_moderation);
    const d = draftFromDetails(extras.details, extras.hidden_fields);
    setDraft(d);
    setProfessionInReview(extras.profession_hidden_by_moderation);
    setChildrenReview(extras.children_review);
    setLoadedChildren(extras.details.children_plans ?? null);
    setLoadedDetails(JSON.stringify(detailsPayload(d)));
    setExtrasState('ok');
  }

  function detailsChanged() {
    return extrasState === 'ok' && JSON.stringify(detailsPayload(draft)) !== loadedDetails;
  }

  function retryExtras() {
    setExtrasState('loading');
    loadMyExtras()
      .then(applyExtras)
      .catch(() => setExtrasState('error'));
  }

  const name = displayName.trim();
  const genderAllowed = consented || authorize;
  const genderComplete = gender !== null && seeking.length >= 1;
  const detailsInvalid = extrasState === 'ok' && Object.keys(draftErrors(draft)).length > 0;
  // com consentimento, gênero e "quero conhecer" seguem obrigatórios (descoberta depende deles)
  const valid =
    name.length >= 1 &&
    name.length <= 40 &&
    (!genderAllowed || genderComplete) &&
    bioValid(bio) &&
    !detailsInvalid;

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
        const nextBio = bioText(bio);
        if (nextBio !== loaded.current.bio) {
          await saveBio(bio);
          loaded.current = { ...loaded.current, bio: nextBio };
        }
        const payload = detailsPayload(draft);
        if (detailsChanged()) {
          await saveDetails(payload.details, payload.hidden);
          setLoadedDetails(JSON.stringify(payload));
        }
        // D49-05 / QA68-S3: set_profile_details não zera a revisão; mudar o campo de filhos aqui conta como
        // confirmação, então o app chama confirm_children_plans com o valor salvo
        const children = payload.details.children_plans ?? null;
        if (extrasState === 'ok' && childrenReview !== null && children !== loadedChildren) {
          await confirmChildrenPlans(children);
          setChildrenReview(null);
          setLoadedChildren(children);
        }
      });
      if (!saved) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível salvar. Tente novamente.'));
    }
  }

  return (
    <EditScreen
      title="Sobre você"
      subtitle="Nome, descrição e detalhes. Você escolhe o que aparece."
      onBack={router.back}
      onSave={() => void handleSave()}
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
          <BioField value={bio} onChange={setBio} inReview={bioInReview} />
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
          <Text style={styles.hint}>
            Os campos abaixo são opcionais. Você escolhe o que aparece no perfil.
          </Text>
          {extrasState === 'ok' ? (
            <DetailsForm
              draft={draft}
              onChange={setDraft}
              professionInReview={professionInReview}
              childrenReview={childrenReview}
            />
          ) : extrasState === 'loading' ? (
            <SkeletonGroup accessibilityLabel="Carregando os detalhes" />
          ) : (
            <LoadError
              message="Não foi possível carregar os detalhes. O resto pode ser editado e salvo."
              onRetry={retryExtras}
            />
          )}
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}

const styles = StyleSheet.create({
  hint: { ...type.small, color: colors.muted },
});
