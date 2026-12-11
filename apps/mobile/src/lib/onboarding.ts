import { supabase } from './supabase';
import { CONSENT_VERSION, type Gender, type Intent, type Slot } from './onboarding-rules';

export interface CatalogItem {
  key: string;
  label: string;
}
export interface RestaurantOption {
  id: string;
  name: string;
  neighborhood: string;
}

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Sessão expirada');
  return id;
}

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/**
 * Grava a linha 1:1 do próprio perfil sem `upsert`: o upsert do PostgREST
 * também tenta atualizar `profile_id`, e o banco só concede UPDATE nas colunas
 * editáveis (42501). Atualiza se existir; senão, insere.
 */
async function saveOwnRow(
  table: 'food_profiles' | 'dietary_private',
  profileId: string,
  values: Record<string, unknown>,
): Promise<void> {
  const updated = check(
    await supabase.from(table).update(values).eq('profile_id', profileId).select('profile_id'),
  ) as unknown[] | null;
  if (updated && updated.length > 0) return;
  check(await supabase.from(table).insert({ profile_id: profileId, ...values }));
}

export async function loadCatalog(
  table: 'catalog_cuisines' | 'catalog_outing_styles' | 'catalog_dietary_restrictions',
): Promise<CatalogItem[]> {
  return check(
    await supabase.from(table).select('key, label').eq('active', true).order('position'),
  ) as CatalogItem[];
}

export async function loadRestaurants(): Promise<RestaurantOption[]> {
  return check(
    await supabase.from('restaurants').select('id, name, neighborhood').order('name'),
  ) as RestaurantOption[];
}

export type ConsentType =
  'termos' | 'privacidade' | 'genero_preferencia' | 'restricoes_alimentares';

export async function activeConsents(): Promise<ConsentType[]> {
  const rows = check(await supabase.from('consents').select('type').is('revoked_at', null)) as {
    type: ConsentType;
  }[];
  return [...new Set(rows.map((r) => r.type))];
}

export async function grantConsents(types: ConsentType[]): Promise<void> {
  if (types.length === 0) return;
  const profileId = await uid();
  const existing = await activeConsents();
  const rows = types
    .filter((t) => !existing.includes(t))
    .map((type) => ({ profile_id: profileId, type, version: CONSENT_VERSION }));
  if (rows.length > 0) check(await supabase.from('consents').insert(rows));
}

export async function revokeConsent(type: ConsentType): Promise<void> {
  const profileId = await uid();
  check(
    await supabase
      .from('consents')
      .update({ revoked_at: new Date().toISOString() }) // o servidor troca por now()
      .eq('profile_id', profileId)
      .eq('type', type)
      .is('revoked_at', null),
  );
}

export async function saveBasics(input: {
  displayName: string;
  gender: Gender;
  seeking: Gender[];
  neighborhood: string;
}): Promise<void> {
  const profileId = await uid();
  check(
    await supabase
      .from('profiles')
      .update({ display_name: input.displayName.trim() })
      .eq('id', profileId),
  );
  check(
    await supabase
      .from('profile_private')
      .update({
        gender: input.gender,
        seeking: input.seeking,
        neighborhood: input.neighborhood.trim() || null,
      })
      .eq('profile_id', profileId),
  );
}

export interface PhotoRow {
  id: string;
  path: string;
  position: number;
}

export async function listPhotos(): Promise<PhotoRow[]> {
  return check(
    await supabase.from('profile_photos').select('id, path, position').order('position'),
  ) as PhotoRow[];
}

/** Envia JPEG já redimensionado e sem metadados (ver lib/photos.ts). */
export async function uploadPhoto(localUri: string, position: number): Promise<PhotoRow> {
  const profileId = await uid();
  const path = `${profileId}/${Date.now()}-${position}.jpg`;
  const body = await (await fetch(localUri)).arrayBuffer();
  const { error } = await supabase.storage
    .from('profile-photos')
    .upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  const inserted = await supabase
    .from('profile_photos')
    .insert({ profile_id: profileId, path, position })
    .select('id, path, position')
    .single();
  if (inserted.error) {
    // não deixa arquivo órfão no storage se o registro falhar
    await supabase.storage.from('profile-photos').remove([path]);
    throw inserted.error;
  }
  return inserted.data as PhotoRow;
}

export async function removePhoto(photo: PhotoRow): Promise<void> {
  check(await supabase.from('profile_photos').delete().eq('id', photo.id));
  const { error } = await supabase.storage.from('profile-photos').remove([photo.path]);
  if (error) throw error;
}

export async function signedPhotoUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('profile-photos').createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

export async function saveFood(input: {
  cuisines: string[];
  outingStyles: string[];
  priceRange: number;
  intent: Intent;
}): Promise<void> {
  const profileId = await uid();
  await saveOwnRow('food_profiles', profileId, {
    cuisines: input.cuisines,
    outing_styles: input.outingStyles,
    price_range: input.priceRange,
    relationship_intent: input.intent,
  });
}

export async function saveDietary(restrictions: string[]): Promise<void> {
  const profileId = await uid();
  if (restrictions.length === 0) {
    check(await supabase.from('dietary_private').delete().eq('profile_id', profileId));
    return;
  }
  await grantConsents(['restricoes_alimentares']);
  await saveOwnRow('dietary_private', profileId, { restrictions });
}

export async function saveFavorites(restaurantIds: string[]): Promise<void> {
  check(await supabase.rpc('set_favorites', { p_restaurant_ids: restaurantIds }));
}

/** Troca a disponibilidade numa única transação no servidor. */
export async function saveAvailability(slots: Slot[], radiusKm: number): Promise<void> {
  const profileId = await uid();
  check(await supabase.rpc('set_availability', { p_slots: slots }));
  check(
    await supabase
      .from('profile_private')
      .update({ radius_km: radiusKm })
      .eq('profile_id', profileId),
  );
}

export async function completeOnboarding(): Promise<void> {
  const { error } = await supabase.rpc('complete_onboarding');
  if (error) throw error;
}
