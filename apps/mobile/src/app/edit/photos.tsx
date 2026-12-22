import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MAX_PHOTOS } from '@/lib/onboarding-rules';
import {
  listPhotos,
  removePhoto,
  signedPhotoUrl,
  uploadPhoto,
  type PhotoRow,
} from '@/lib/onboarding';
import { PhotoUnreadableError } from '@/lib/photo-bytes';
import { PhotoTooLargeError, pickProfilePhoto } from '@/lib/photos';
import { firstFreePosition } from '@/lib/profile';
import { IconButton } from '@/ui/Button';
import { Body, ErrorText, Notice } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, fonts, radii, spacing, type } from '@/ui/theme';

type Photo = PhotoRow & { url: string | null };

async function fetchPhotos(): Promise<Photo[]> {
  const rows = await listPhotos();
  return Promise.all(rows.map(async (r) => ({ ...r, url: await signedPhotoUrl(r.path) })));
}

/**
 * Fotos do perfil (UX-3): adicionar e remover pelos mesmos fluxos do onboarding (storage +
 * profile_photos). Cada ação já grava; não há "Salvar". Reordenar exige RPC nova (OPEN QUESTION
 * UX3-OQ-01): o banco não concede UPDATE em `position`.
 */
export default function EditPhotosScreen() {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // guarda síncrona: dois toques no mesmo tick não disparam duas ações (QA #27 P3-2)
  const busyRef = useRef(false);

  useEffect(() => {
    let alive = true;
    fetchPhotos()
      .then((p) => {
        if (!alive) return;
        setPhotos(p);
        setLoadFailed(false);
      })
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, [attempt]);

  function retry() {
    setLoadFailed(false);
    setPhotos(null);
    setAttempt((a) => a + 1);
  }

  const list = [...(photos ?? [])].sort((a, b) => a.position - b.position);
  const onlyOne = list.length <= 1;

  async function addPhoto() {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    try {
      const uri = await pickProfilePhoto();
      if (!uri) return;
      setBusy(true);
      const row = await uploadPhoto(uri, firstFreePosition(list));
      setPhotos((prev) => [...(prev ?? []), { ...row, url: uri }]);
      AccessibilityInfo.announceForAccessibility('Foto adicionada');
    } catch (e) {
      setError(
        e instanceof PhotoTooLargeError
          ? 'A foto passou de 5 MB. Escolha outra.'
          : e instanceof PhotoUnreadableError
            ? e.message
            : 'Não foi possível enviar a foto. Tente novamente.',
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function deletePhoto(photo: Photo) {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setBusy(true);
    try {
      await removePhoto(photo);
      setPhotos((prev) => (prev ?? []).filter((p) => p.id !== photo.id));
      AccessibilityInfo.announceForAccessibility('Foto removida');
    } catch {
      // QA #27 P3-3: o registro pode ter sido apagado antes da falha no storage; recarrega do
      // servidor para a grade não mostrar uma foto que já saiu do perfil.
      setError('Não foi possível remover a foto. Confira a lista e tente novamente.');
      await fetchPhotos()
        .then(setPhotos)
        .catch(() => undefined);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function confirmDelete(photo: Photo) {
    Alert.alert('Remover foto?', 'A foto será apagada do seu perfil.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => void deletePhoto(photo) },
    ]);
  }

  return (
    <EditScreen title="Fotos" subtitle={`${list.length} de ${MAX_PHOTOS}`} onBack={router.back}>
      <Body>
        A primeira é a principal. Uma foto nova ocupa o primeiro lugar livre: para trocar a
        principal, remova-a e envie outra. A localização da foto é removida antes do envio.
      </Body>
      {photos === null && !loadFailed ? (
        <SkeletonGroup accessibilityLabel="Carregando fotos" />
      ) : null}
      {loadFailed ? (
        <LoadError message="Não foi possível carregar suas fotos." onRetry={retry} />
      ) : null}
      <View style={styles.grid}>
        {list.map((p, i) => (
          <View key={p.id} style={styles.tile}>
            {p.url ? (
              <Image
                source={{ uri: p.url }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                accessibilityLabel={i === 0 ? 'Foto principal' : `Foto ${i + 1}`}
                accessible
              />
            ) : null}
            {i === 0 ? (
              <Text style={styles.badge} importantForAccessibility="no">
                Principal
              </Text>
            ) : null}
            <View style={styles.remove}>
              <IconButton
                icon="close"
                accessibilityLabel={i === 0 ? 'Remover foto principal' : `Remover foto ${i + 1}`}
                onPress={() => confirmDelete(p)}
                disabled={busy || onlyOne}
              />
            </View>
          </View>
        ))}
        {photos !== null && list.length < MAX_PHOTOS ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Adicionar foto"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={addPhoto}
            style={[styles.tile, styles.add]}
          >
            <Ionicons name="add" size={32} color={colors.primary} />
            <Text style={styles.addText}>Adicionar</Text>
          </Pressable>
        ) : null}
      </View>
      {photos !== null && onlyOne ? (
        <Notice>Seu perfil precisa de pelo menos uma foto. Adicione outra antes de remover.</Notice>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    width: 104,
    height: 130,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.skeleton,
  },
  badge: {
    position: 'absolute',
    bottom: spacing.xs,
    left: spacing.xs,
    ...type.caption,
    color: colors.primaryText,
    backgroundColor: colors.overlay,
    paddingHorizontal: spacing.xs + 2,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  remove: { position: 'absolute', top: spacing.xxs, right: spacing.xxs },
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  addText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
});
