// Chamadas do cardápio no painel (Marco 8-A, painel). Toda autorização é feita no servidor (RPCs do M8-A e políticas do
// Storage); o painel só esconde o que o papel não pode fazer.
import { supabase } from './supabase';
import {
  MENU_PHOTO_BUCKET,
  MenuError,
  parsePrice,
  photoPath,
  type ItemForm,
  type MenuRow,
  type MenuTag,
} from './menu-view';
import { reencodePhoto } from './photo';

export * from './menu-view';

function fail(error: { message?: string } | null): never {
  throw new MenuError(error?.message ?? '');
}

export async function getMenu(restaurantId: string): Promise<MenuRow[]> {
  const { data, error } = await supabase.rpc('restaurant_get_menu', {
    p_restaurant_id: restaurantId,
  });
  if (error) fail(error);
  return (data ?? []) as MenuRow[];
}

export async function getMenuTags(): Promise<MenuTag[]> {
  const { data, error } = await supabase
    .from('catalog_menu_tags')
    .select('key, label')
    .eq('active', true)
    .order('position');
  if (error) fail(error);
  return (data ?? []) as MenuTag[];
}

export async function saveCategory(
  restaurantId: string,
  categoryId: string | null,
  name: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('menu_save_category', {
    p_restaurant_id: restaurantId,
    p_category_id: categoryId,
    p_name: name.trim(),
    p_position: null,
  });
  if (error) fail(error);
  return data as string;
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const { error } = await supabase.rpc('menu_delete_category', { p_category_id: categoryId });
  if (error) fail(error);
}

export async function saveItem(
  restaurantId: string,
  itemId: string | null,
  form: ItemForm,
): Promise<string> {
  const cents = parsePrice(form.price);
  if (cents === null) throw new MenuError('invalid_price');
  const { data, error } = await supabase.rpc('menu_save_item', {
    p_restaurant_id: restaurantId,
    p_item_id: itemId,
    p_category_id: form.categoryId,
    p_name: form.name.trim(),
    p_description: form.description.trim(),
    p_price_cents: cents,
    p_tags: form.tags,
    p_is_available: form.isAvailable,
    p_position: null,
  });
  if (error) fail(error);
  return data as string;
}

/** Apaga o arquivo devolvido pelo servidor. Falha aqui não desfaz a ação (arquivo órfão; limpeza no N-02). */
async function removeFile(path: string | null): Promise<boolean> {
  if (!path) return true;
  const { data, error } = await supabase.storage.from(MENU_PHOTO_BUCKET).remove([path]);
  if (error) return false;
  return (data ?? []).some((o) => o.name === path);
}

/** Exclui o item; devolve false se o arquivo da foto não pôde ser apagado. */
export async function deleteItem(itemId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('menu_delete_item', { p_item_id: itemId });
  if (error) fail(error);
  return removeFile((data as string | null) ?? null);
}

export async function setAvailability(itemId: string, available: boolean): Promise<void> {
  const { error } = await supabase.rpc('menu_set_item_availability', {
    p_item_id: itemId,
    p_available: available,
  });
  if (error) fail(error);
}

/**
 * Foto: reencoda (sem EXIF) → envia ao bucket → grava no item → apaga a antiga. Se gravar no item falhar, apaga o
 * arquivo recém-enviado (ele ainda não é referenciado, então a política de DELETE permite).
 */
export async function uploadItemPhoto(
  restaurantId: string,
  itemId: string,
  file: File,
): Promise<boolean> {
  const { blob, type } = await reencodePhoto(file);
  const path = photoPath(restaurantId, itemId, crypto.randomUUID(), type);
  const bucket = supabase.storage.from(MENU_PHOTO_BUCKET);
  const { error: uploadError } = await bucket.upload(path, blob, {
    contentType: type,
    upsert: false,
    cacheControl: '3600',
  });
  if (uploadError) throw new MenuError('photo_upload_failed');
  const { data, error } = await supabase.rpc('menu_set_item_photo', {
    p_item_id: itemId,
    p_photo_path: path,
  });
  if (error) {
    await removeFile(path);
    fail(error);
  }
  return removeFile((data as string | null) ?? null);
}

export async function removeItemPhoto(itemId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('menu_set_item_photo', {
    p_item_id: itemId,
    p_photo_path: null,
  });
  if (error) fail(error);
  return removeFile((data as string | null) ?? null);
}

/** URL pública da foto (bucket de leitura pública — PROPOSTA OQ-D18-04). */
export function photoUrl(path: string): string {
  return supabase.storage.from(MENU_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}
