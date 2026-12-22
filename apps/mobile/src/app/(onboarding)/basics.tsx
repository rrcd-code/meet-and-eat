import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  basicsComplete,
  GENDER_LABEL,
  MAX_PHOTOS,
  SEEKING_LABEL,
  toggleWithLimit,
  type Gender,
} from '@/lib/onboarding-rules';
import {
  listPhotos,
  loadSavedBasics,
  removePhoto,
  saveBasics,
  signedPhotoUrl,
  uploadPhoto,
  type PhotoRow,
} from '@/lib/onboarding';
import { PhotoUnreadableError } from '@/lib/photo-bytes';
import { PhotoTooLargeError, pickProfilePhoto } from '@/lib/photos';
import { useSavedDraft } from '@/lib/use-saved-draft';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Field,
  PrimaryButton,
  ScrollScreen,
  Section,
  Notice,
  StepHeader,
} from '@/ui/components';
import { onboardingStep } from '@/lib/onboarding-rules';
import { colors, fonts, radii, spacing, type } from '@/ui/theme';

const GENDERS: Gender[] = ['mulher', 'homem', 'nao_binario'];

export default function BasicsScreen() {
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [seeking, setSeeking] = useState<Gender[]>([]);
  const [neighborhood, setNeighborhood] = useState('');
  const [photos, setPhotos] = useState<(PhotoRow & { url: string | null })[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useSavedDraft(loadSavedBasics, (saved) => {
    setDisplayName(saved.displayName);
    setGender(saved.gender);
    setSeeking(saved.seeking);
    setNeighborhood(saved.neighborhood);
  });

  useEffect(() => {
    listPhotos()
      .then(async (rows) =>
        setPhotos(
          await Promise.all(rows.map(async (r) => ({ ...r, url: await signedPhotoUrl(r.path) }))),
        ),
      )
      .catch(() => setError('Não foi possível carregar suas fotos.'));
  }, []);

  const adding = useRef(false);

  async function addPhoto() {
    // dois toques seguidos não abrem dois envios (mesma guarda da edição de fotos)
    if (adding.current) return;
    adding.current = true;
    setError(null);
    try {
      const uri = await pickProfilePhoto();
      if (!uri) return;
      const row = await uploadPhoto(uri);
      setPhotos((prev) => [...prev, { ...row, url: uri }]);
    } catch (e) {
      setError(
        e instanceof PhotoTooLargeError
          ? 'A foto passou de 5 MB. Escolha outra.'
          : e instanceof PhotoUnreadableError
            ? e.message
            : 'Não foi possível enviar a foto. Tente novamente.',
      );
    } finally {
      adding.current = false;
    }
  }

  function confirmDelete(photo: PhotoRow) {
    Alert.alert('Remover foto?', 'A foto será apagada do seu perfil.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => void deletePhoto(photo) },
    ]);
  }

  async function deletePhoto(photo: PhotoRow) {
    try {
      await removePhoto(photo);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    } catch {
      setError('Não foi possível remover a foto.');
    }
  }

  const ready = basicsComplete({ displayName, photoCount: photos.length, gender, seeking });

  async function handleNext() {
    if (!gender) return;
    setError(null);
    setBusy(true);
    try {
      await saveBasics({ displayName, gender, seeking, neighborhood });
      router.push('/food');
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
      <StepHeader {...onboardingStep('basics')} title="Sobre você" />
      {draft.loading ? <Body>Carregando o que você já salvou…</Body> : null}
      {draft.error ? <Notice>{draft.error}</Notice> : null}
      {draft.loading ? null : (
        <Field
          label="Como quer ser chamado(a)"
          value={displayName}
          onChangeText={setDisplayName}
          maxLength={40}
        />
      )}
      <Section
        label="Fotos"
        hint={`De 1 a ${MAX_PHOTOS}. A localização da foto é removida antes do envio.`}
      >
        <View style={styles.photos}>
          {[...photos]
            .sort((a, b) => a.position - b.position)
            .map((p, i) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={i === 0 ? 'Remover foto principal' : `Remover foto ${i + 1}`}
                onPress={() => confirmDelete(p)}
                style={styles.photo}
              >
                {p.url ? <Image source={{ uri: p.url }} style={styles.photoImage} /> : null}
                <Text style={styles.remove}>Remover</Text>
              </Pressable>
            ))}
          {photos.length < MAX_PHOTOS ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Adicionar foto"
              onPress={addPhoto}
              style={[styles.photo, styles.add]}
            >
              <Text style={styles.addText}>+</Text>
            </Pressable>
          ) : null}
        </View>
      </Section>
      {draft.loading ? null : (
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
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photo: {
    width: 96,
    height: 120,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.skeleton,
  },
  photoImage: { width: '100%', height: '100%' },
  remove: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    ...type.caption,
    color: colors.primaryText,
    backgroundColor: colors.overlay,
    paddingHorizontal: spacing.xs + 2,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  addText: { fontFamily: fonts.display, fontSize: 32, color: colors.primary },
});
