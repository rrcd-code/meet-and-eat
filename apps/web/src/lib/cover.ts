// Chamadas da capa do restaurante (Marco 10-C). Toda autorização é do servidor: políticas do bucket privado
// `restaurant-covers` e RPCs auditadas do M10-A. O painel só esconde o que o papel não pode fazer.
import { supabase } from './supabase';
import {
  COVER_BUCKET,
  COVER_URL_TTL_S,
  CoverError,
  coverPath,
  validateCoverFile,
} from './cover-view';
import { reencodePhoto } from './photo';

export * from './cover-view';

function fail(error: { message?: string } | null): never {
  throw new CoverError(error?.message ?? '');
}

/** Apaga um arquivo que deixou de ser capa. Falha aqui não desfaz a ação (fica inalcançável para o app). */
async function removeFile(path: string | null): Promise<boolean> {
  if (!path) return true;
  const { data, error } = await supabase.storage.from(COVER_BUCKET).remove([path]);
  if (error) return false;
  return (data ?? []).some((o) => o.name === path);
}

/**
 * Reencoda (sem EXIF/GPS) → envia ao bucket → grava pela RPC auditada → apaga a capa anterior. Se a RPC falhar,
 * apaga o arquivo recém-enviado (ainda não é capa, então a política de DELETE permite).
 * Devolve false se a capa anterior não pôde ser apagada do armazenamento.
 */
export async function uploadCover(restaurantId: string, file: File): Promise<boolean> {
  const invalid = validateCoverFile(file);
  if (invalid) throw new CoverError('invalid_photo');
  const { blob, type } = await reencodePhoto(file);
  const path = coverPath(restaurantId, crypto.randomUUID(), type);
  const bucket = supabase.storage.from(COVER_BUCKET);
  const { error: uploadError } = await bucket.upload(path, blob, {
    contentType: type,
    upsert: false,
    cacheControl: '300',
  });
  if (uploadError) throw new CoverError('photo_upload_failed');
  const { data, error } = await supabase.rpc('restaurant_set_cover', {
    p_restaurant_id: restaurantId,
    p_path: path,
  });
  if (error) {
    await removeFile(path);
    fail(error);
  }
  return removeFile((data as string | null) ?? null);
}

/** Remove a capa (p_path null) e apaga o arquivo devolvido pela RPC. */
export async function removeCover(restaurantId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('restaurant_set_cover', {
    p_restaurant_id: restaurantId,
    p_path: null,
  });
  if (error) fail(error);
  return removeFile((data as string | null) ?? null);
}

/** Admin: oculta (motivo obrigatório) — a capa sai na hora; o arquivo retirado é apagado em seguida. */
export async function hideCover(restaurantId: string, reason: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('admin_moderate_restaurant_cover', {
    p_restaurant_id: restaurantId,
    p_hidden: true,
    p_reason: reason.trim(),
  });
  if (error) fail(error);
  return removeFile((data as string | null) ?? null);
}

/** Admin: libera o restaurante para enviar nova capa (a antiga não volta). */
export async function unhideCover(restaurantId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_moderate_restaurant_cover', {
    p_restaurant_id: restaurantId,
    p_hidden: false,
    p_reason: null,
  });
  if (error) fail(error);
}

/** URL assinada curta (≤ 10 min, GK #47 P3-3). */
export async function signedCoverUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(COVER_BUCKET)
    .createSignedUrl(path, COVER_URL_TTL_S);
  if (error || !data?.signedUrl) throw new CoverError('cover_url_failed');
  return data.signedUrl;
}
