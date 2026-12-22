import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { PhotoTooLargeError, pickProfilePhoto } from '@/lib/photos';
import { firstFreePosition } from '@/lib/profile';
import { IconButton } from '@/ui/Button';
import { Body, ErrorText, Notice } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, fonts, radii, spacing, type } from '@/ui/theme';

type Photo = PhotoRow & { url: string | null };

/**
 * Fotos do perfil (UX-3): adicionar e remover pelos mesmos fluxos do onboarding (storage +
 * profile_photos). Cada ação já grava; não há "Salvar". Reordenar exige RPC nova (OPEN QUESTION
 * UX3-OQ-01): o banco não concede UPDATE em `position`.
 */
export default function EditPhotosScreen() {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listPhotos()
      .then(async (rows) =>
        setPhotos(
          await Promise.all(rows.map(async (r) => ({ ...r, url: await signedPhotoUrl(r.path) }))),
        ),
      )
      .catch(() => setError('Não foi possível carregar suas fotos.'));
  }, []);

  const list = [...(photos ?? [])].sort((a, b) => a.position - b.position);
  const onlyOne = list.length <= 1;

  async function addPhoto() {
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
          : 'Não foi possível enviar a foto. Tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function deletePhoto(photo: Photo) {
    setError(null);
    setBusy(true);
    try {
      await removePhoto(photo);
      setPhotos((prev) => (prev ?? []).filter((p) => p.id !== photo.id));
      AccessibilityInfo.announceForAccessibility('Foto removida');
    } catch {
      setError('Não foi possível remover a foto. Tente novamente.');
    } finally {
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
      {photos === null && !error ? <SkeletonGroup accessibilityLabel="Carregando fotos" /> : null}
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
