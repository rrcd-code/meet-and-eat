import { File } from 'expo-file-system';

/**
 * Menor tamanho plausível para um JPEG de perfil. Abaixo disso o arquivo está vazio ou
 * corrompido (no aparelho, `fetch(file://)` devolvia 14 bytes em vez da imagem).
 */
export const MIN_PHOTO_BYTES = 1024;

export class PhotoUnreadableError extends Error {
  constructor() {
    super('Não foi possível ler a foto escolhida. Tente outra imagem.');
    this.name = 'PhotoUnreadableError';
  }
}

/** Tamanho real do arquivo local em bytes (0 se não existir ou não puder ser lido). */
export function localFileSize(uri: string): number {
  return new File(uri).size ?? 0;
}

/**
 * Lê os bytes reais de um arquivo local (file://) com a API `File` do expo-file-system,
 * que funciona no Expo Go. Não usar `fetch(uri).arrayBuffer()`/`.blob()`: no Android o
 * fetch do React Native não entrega o conteúdo de arquivos locais.
 */
export async function readPhotoBytes(uri: string): Promise<Uint8Array> {
  let bytes: Uint8Array;
  try {
    bytes = await new File(uri).bytes();
  } catch {
    throw new PhotoUnreadableError();
  }
  if (bytes.byteLength < MIN_PHOTO_BYTES) throw new PhotoUnreadableError();
  return bytes;
}
