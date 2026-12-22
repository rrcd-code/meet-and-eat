// Reencode da foto do cardápio no navegador (US-39 / M8A-06): desenhar num canvas e exportar de novo descarta
// EXIF, GPS e qualquer outro metadado do arquivo original. O servidor não processa imagem (sem serviço pago).
import {
  MenuError,
  PHOTO_MAX_BYTES,
  PHOTO_MIN_BYTES,
  PHOTO_TYPES,
  validatePhotoFile,
} from './menu-view';

/** Maior lado da foto salva (reduz peso no plano gratuito do Storage). */
export const PHOTO_MAX_SIDE = 1600;
const QUALITY = 0.85;

export interface ImageSource {
  width: number;
  height: number;
  close?: () => void;
}

/** Dependências do navegador, injetáveis nos testes (jsdom não tem canvas). */
export interface ReencodeDeps {
  decode: (file: Blob) => Promise<ImageSource>;
  encode: (image: ImageSource, width: number, height: number, type: string) => Promise<Blob | null>;
}

export const browserDeps: ReencodeDeps = {
  // 'from-image' aplica a orientação do EXIF antes de descartá-lo (a foto não fica deitada)
  decode: (file) => createImageBitmap(file, { imageOrientation: 'from-image' }),
  encode: (image, width, height, type) =>
    new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(image as unknown as CanvasImageSource, 0, 0, width, height);
      canvas.toBlob((blob) => resolve(blob), type, QUALITY);
    }),
};

export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Confere tipo/tamanho, reencoda (sem metadados) e confere de novo o resultado. Mantém o tipo original;
 * se o navegador devolver outro tipo (ex.: sem suporte a WebP), usa o tipo devolvido se ele for aceito.
 */
export async function reencodePhoto(
  file: File,
  deps: ReencodeDeps = browserDeps,
): Promise<{ blob: Blob; type: string }> {
  const invalid = validatePhotoFile(file);
  if (invalid) throw new MenuError('invalid_photo', invalid);
  let image: ImageSource;
  try {
    image = await deps.decode(file);
  } catch {
    throw new MenuError('photo_decode_failed');
  }
  try {
    const { width, height } = fitWithin(image.width, image.height);
    const blob = await deps.encode(image, width, height, file.type);
    if (!blob) throw new MenuError('photo_decode_failed');
    const type = blob.type in PHOTO_TYPES ? blob.type : '';
    if (!type) throw new MenuError('photo_upload_failed');
    if (blob.size < PHOTO_MIN_BYTES || blob.size > PHOTO_MAX_BYTES) {
      throw new MenuError(blob.size < PHOTO_MIN_BYTES ? 'photo_too_small' : 'photo_upload_failed');
    }
    return { blob, type };
  } finally {
    image.close?.();
  }
}
