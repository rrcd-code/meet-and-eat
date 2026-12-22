import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { localFileSize, MIN_PHOTO_BYTES, PhotoUnreadableError } from './photo-bytes';

const MAX_SIDE = 1080;
const MAX_BYTES = 5 * 1024 * 1024;

export class PhotoTooLargeError extends Error {}

/**
 * Abre a galeria e devolve um JPEG de no máximo 1080 px.
 * A reexportação pelo manipulador descarta metadados EXIF, inclusive GPS (ADR-008).
 */
export async function pickProfilePhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 5],
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const resize =
    asset.width >= asset.height
      ? { width: Math.min(asset.width, MAX_SIDE) }
      : { height: Math.min(asset.height, MAX_SIDE) };
  const context = ImageManipulator.manipulate(asset.uri).resize(resize);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  const size = localFileSize(saved.uri);
  if (size < MIN_PHOTO_BYTES) throw new PhotoUnreadableError();
  if (size > MAX_BYTES) throw new PhotoTooLargeError('Foto acima de 5 MB');
  return saved.uri;
}
