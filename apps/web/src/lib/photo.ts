// Reencode da foto do cardápio no navegador (US-39 / M8A-06): desenhar num canvas e exportar de novo descarta
// EXIF, GPS e qualquer outro metadado do arquivo original. O servidor não processa imagem (sem serviço pago).
//
// Orientação: JPEG/PNG usam `imageOrientation: 'from-image'` (o navegador gira). O Chrome NÃO aplica a orientação
// EXIF de WebP (QA PR #32, P3-6), então para WebP o painel lê a tag Orientation do chunk EXIF, decodifica sem
// orientação e gira no canvas. Tamanho: se o resultado passar de 5 MB, tenta de novo menor/mais comprimido.
import {
  MenuError,
  PHOTO_MAX_BYTES,
  PHOTO_MIN_BYTES,
  PHOTO_TYPES,
  validatePhotoFile,
} from './menu-view';

/** Maior lado da foto salva (reduz peso no plano gratuito do Storage). */
export const PHOTO_MAX_SIDE = 1600;

/** Tentativas: maior lado e qualidade. PNG que não cabe vira WebP (mantém transparência). */
export const ATTEMPTS: { side: number; quality: number }[] = [
  { side: 1600, quality: 0.85 },
  { side: 1280, quality: 0.75 },
  { side: 1024, quality: 0.7 },
  { side: 800, quality: 0.6 },
];

export interface ImageSource {
  width: number;
  height: number;
  close?: () => void;
}

export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** Dependências do navegador, injetáveis nos testes (jsdom não tem canvas). */
export interface ReencodeDeps {
  /** `fromImage` = o navegador aplica a orientação EXIF; senão decodifica sem girar. */
  decode: (file: Blob, fromImage: boolean) => Promise<ImageSource>;
  /** width/height = tamanho FINAL (já trocado se a orientação gira 90°). */
  encode: (
    image: ImageSource,
    width: number,
    height: number,
    type: string,
    quality: number,
    orientation: Orientation,
  ) => Promise<Blob | null>;
  readBytes: (file: Blob) => Promise<ArrayBuffer>;
}

/** Transformação do canvas para cada orientação EXIF (desenho com o tamanho original w×h). */
export function orientationTransform(
  o: Orientation,
  w: number,
  h: number,
): [number, number, number, number, number, number] {
  switch (o) {
    case 2:
      return [-1, 0, 0, 1, w, 0];
    case 3:
      return [-1, 0, 0, -1, w, h];
    case 4:
      return [1, 0, 0, -1, 0, h];
    case 5:
      return [0, 1, 1, 0, 0, 0];
    case 6:
      return [0, 1, -1, 0, h, 0];
    case 7:
      return [0, -1, -1, 0, h, w];
    case 8:
      return [0, -1, 1, 0, 0, w];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

export const browserDeps: ReencodeDeps = {
  decode: (file, fromImage) =>
    createImageBitmap(file, { imageOrientation: fromImage ? 'from-image' : 'none' }),
  encode: (image, width, height, type, quality, orientation) =>
    new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      const swap = orientation >= 5;
      const drawW = swap ? height : width;
      const drawH = swap ? width : height;
      ctx.setTransform(...orientationTransform(orientation, drawW, drawH));
      ctx.drawImage(image as unknown as CanvasImageSource, 0, 0, drawW, drawH);
      canvas.toBlob((blob) => resolve(blob), type, quality);
    }),
  readBytes: (file) => file.arrayBuffer(),
};

/** Lê a tag Orientation (0x0112) do chunk EXIF de um WebP. 1 se não houver ou se o arquivo for estranho. */
export function readWebpOrientation(buffer: ArrayBuffer): Orientation {
  const v = new DataView(buffer);
  const tag = (at: number) =>
    at + 4 <= v.byteLength
      ? String.fromCharCode(
          v.getUint8(at),
          v.getUint8(at + 1),
          v.getUint8(at + 2),
          v.getUint8(at + 3),
        )
      : '';
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return 1;
  let pos = 12;
  while (pos + 8 <= v.byteLength) {
    const name = tag(pos);
    const size = v.getUint32(pos + 4, true);
    const data = pos + 8;
    if (name === 'EXIF') return readTiffOrientation(v, data, Math.min(size, v.byteLength - data));
    pos = data + size + (size % 2);
  }
  return 1;
}

function readTiffOrientation(v: DataView, start: number, length: number): Orientation {
  try {
    let base = start;
    const end = start + length;
    // alguns codificadores mantêm o prefixo "Exif\0\0" do JPEG
    if (length >= 6 && v.getUint32(base) === 0x45786966 && v.getUint16(base + 4) === 0) base += 6;
    const order = v.getUint16(base);
    if (order !== 0x4949 && order !== 0x4d4d) return 1;
    const le = order === 0x4949;
    if (v.getUint16(base + 2, le) !== 42) return 1;
    const ifd = base + v.getUint32(base + 4, le);
    if (ifd + 2 > end) return 1;
    const count = v.getUint16(ifd, le);
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12;
      if (entry + 12 > end) return 1;
      if (v.getUint16(entry, le) === 0x0112) {
        const value = v.getUint16(entry + 8, le);
        return value >= 1 && value <= 8 ? (value as Orientation) : 1;
      }
    }
  } catch {
    // arquivo truncado: sem orientação
  }
  return 1;
}

export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Confere tipo/tamanho, reencoda (sem metadados, orientação aplicada) e confere de novo o resultado. Mantém o tipo
 * original; se passar de 5 MB, reduz e comprime (PNG passa para WebP). Se o navegador devolver outro tipo aceito
 * (ex.: sem suporte a WebP → PNG), usa o tipo devolvido.
 */
export async function reencodePhoto(
  file: File,
  deps: ReencodeDeps = browserDeps,
): Promise<{ blob: Blob; type: string }> {
  const invalid = validatePhotoFile(file);
  if (invalid) throw new MenuError('invalid_photo', invalid);
  const isWebp = file.type === 'image/webp';
  let orientation: Orientation = 1;
  if (isWebp) {
    try {
      orientation = readWebpOrientation(await deps.readBytes(file));
    } catch {
      orientation = 1;
    }
  }
  let image: ImageSource;
  try {
    // WebP: o painel gira (o Chrome ignora a orientação EXIF de WebP); JPEG/PNG: o navegador gira
    image = await deps.decode(file, !isWebp);
  } catch {
    throw new MenuError('photo_decode_failed');
  }
  try {
    const swap = orientation >= 5;
    const srcW = swap ? image.height : image.width;
    const srcH = swap ? image.width : image.height;
    for (const [i, attempt] of ATTEMPTS.entries()) {
      const { width, height } = fitWithin(srcW, srcH, attempt.side);
      const type = i > 0 && file.type === 'image/png' ? 'image/webp' : file.type;
      const blob = await deps.encode(image, width, height, type, attempt.quality, orientation);
      if (!blob) throw new MenuError('photo_decode_failed');
      if (!(blob.type in PHOTO_TYPES)) throw new MenuError('photo_upload_failed');
      if (blob.size < PHOTO_MIN_BYTES) throw new MenuError('photo_too_small');
      if (blob.size <= PHOTO_MAX_BYTES) return { blob, type: blob.type };
    }
    throw new MenuError('photo_too_large');
  } finally {
    image.close?.();
  }
}
