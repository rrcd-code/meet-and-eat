import type { PriceRange } from '@meet-and-eat/shared';
import { readPhotoBytes } from './photo-bytes';
import { normalizeRanges } from './price-range-rules';
import { supabase } from './supabase';
import {
  CONSENT_VERSION,
  firstFreePosition,
  type Gender,
  type Intent,
  type Period,
  type Slot,
} from './onboarding-rules';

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

/** Revoga o consentimento ativo do tipo; devolve quantos registros foram revogados (0 = nada ativo). */
export async function revokeConsent(type: ConsentType): Promise<number> {
  const profileId = await uid();
  const rows = check(
    await supabase
      .from('consents')
      .update({ revoked_at: new Date().toISOString() }) // o servidor troca por now()
      .eq('profile_id', profileId)
      .eq('type', type)
      .is('revoked_at', null)
      .select('id'),
  ) as unknown[] | null;
  return rows?.length ?? 0;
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

/** Código do Postgres para violação de unicidade (`unique (profile_id, position)`). */
const UNIQUE_VIOLATION = '23505';

/**
 * Envia JPEG já redimensionado e sem metadados (ver lib/photos.ts) para a primeira posição livre.
 * A posição é calculada a partir da lista atual do servidor, não do estado da tela (bug do
 * aparelho, UX-4: a foto nova não entrava no primeiro lugar livre). Se outra aba/aparelho ocupar a
 * posição entre a leitura e o insert, tenta de novo uma vez com a lista atualizada.
 */
export async function uploadPhoto(localUri: string): Promise<PhotoRow> {
  const profileId = await uid();
  // bytes reais do arquivo local; recusa arquivos vazios/minúsculos antes do envio
  const body = await readPhotoBytes(localUri);
  for (let attempt = 0; ; attempt++) {
    const position = firstFreePosition(await listPhotos());
    const path = `${profileId}/${Date.now()}-${position}.jpg`;
    const { error } = await supabase.storage
      .from('profile-photos')
      .upload(path, body, { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    const inserted = await supabase
      .from('profile_photos')
      .insert({ profile_id: profileId, path, position })
      .select('id, path, position')
      .single();
    if (!inserted.error) return inserted.data as PhotoRow;
    // não deixa arquivo órfão no storage se o registro falhar
    await supabase.storage.from('profile-photos').remove([path]);
    const code = (inserted.error as { code?: string }).code;
    if (code !== UNIQUE_VIOLATION || attempt >= 1) throw inserted.error;
  }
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
  /** M14 (R-P1): 1 a 4 faixas; o gatilho do servidor ordena e recusa vazia ou repetida. */
  priceRanges: PriceRange[];
  intent: Intent;
}): Promise<void> {
  const profileId = await uid();
  await saveOwnRow('food_profiles', profileId, {
    cuisines: input.cuisines,
    outing_styles: input.outingStyles,
    price_ranges: normalizeRanges(input.priceRanges),
    relationship_intent: input.intent,
  });
}

export async function saveDietary(restrictions: string[]): Promise<void> {
  const profileId = await uid();
  if (restrictions.length === 0) {
    // I-06: desmarcar tudo apaga as restrições E revoga o consentimento (o gatilho do servidor
    // também apaga a linha ao revogar). Sem consentimento ativo a revogação não muda nada.
    check(await supabase.from('dietary_private').delete().eq('profile_id', profileId));
    await revokeConsent('restricoes_alimentares');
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

// ---------------------------------------------------------------------------
// Retomada do onboarding (US-10): lê o que já está salvo para preencher cada
// passo. Só tabelas que o próprio usuário pode ler (RLS "select own").
// ---------------------------------------------------------------------------

export interface SavedBasics {
  displayName: string;
  gender: Gender | null;
  seeking: Gender[];
  neighborhood: string;
}

export async function loadSavedBasics(): Promise<SavedBasics> {
  const profileId = await uid();
  const [profile, priv] = await Promise.all([
    supabase.from('profiles').select('display_name').eq('id', profileId).maybeSingle(),
    supabase
      .from('profile_private')
      .select('gender, seeking, neighborhood')
      .eq('profile_id', profileId)
      .maybeSingle(),
  ]);
  const p = check(profile) as { display_name: string | null } | null;
  const q = check(priv) as {
    gender: Gender | null;
    seeking: Gender[] | null;
    neighborhood: string | null;
  } | null;
  return {
    displayName: p?.display_name ?? '',
    gender: q?.gender ?? null,
    seeking: q?.seeking ?? [],
    neighborhood: q?.neighborhood ?? '',
  };
}

export interface SavedFood {
  cuisines: string[];
  outingStyles: string[];
  /** Vazia = ainda não escolheu (cadastro em andamento). */
  priceRanges: PriceRange[];
  intent: Intent | null;
}

export async function loadSavedFood(): Promise<SavedFood> {
  const profileId = await uid();
  const row = check(
    await supabase
      .from('food_profiles')
      .select('cuisines, outing_styles, price_ranges, relationship_intent')
      .eq('profile_id', profileId)
      .maybeSingle(),
  ) as {
    cuisines: string[] | null;
    outing_styles: string[] | null;
    price_ranges: number[] | null;
    relationship_intent: Intent | null;
  } | null;
  return {
    cuisines: row?.cuisines ?? [],
    outingStyles: row?.outing_styles ?? [],
    priceRanges: normalizeRanges(row?.price_ranges),
    intent: row?.relationship_intent ?? null,
  };
}

export interface SavedDietary {
  restrictions: string[];
  /** Consentimento de restrições alimentares ainda ativo. */
  authorized: boolean;
}

export async function loadSavedDietary(): Promise<SavedDietary> {
  // GK33-2 (minimização): primeiro o consentimento; a restrição só é lida com ele ativo
  const consents = await activeConsents();
  if (!consents.includes('restricoes_alimentares')) return { restrictions: [], authorized: false };
  const profileId = await uid();
  const r = check(
    await supabase
      .from('dietary_private')
      .select('restrictions')
      .eq('profile_id', profileId)
      .maybeSingle(),
  ) as { restrictions: string[] | null } | null;
  return { restrictions: r?.restrictions ?? [], authorized: true };
}

export async function loadSavedFavorites(): Promise<string[]> {
  const profileId = await uid();
  const rows = check(
    await supabase
      .from('favorite_restaurants')
      .select('restaurant_id')
      .eq('profile_id', profileId)
      .order('created_at'),
  ) as { restaurant_id: string }[] | null;
  return (rows ?? []).map((r) => r.restaurant_id);
}

export interface SavedAvailability {
  slots: Slot[];
  radiusKm: number | null;
}

export async function loadSavedAvailability(): Promise<SavedAvailability> {
  const profileId = await uid();
  const [slots, priv] = await Promise.all([
    supabase
      .from('availability')
      .select('weekday, period')
      .eq('profile_id', profileId)
      .order('weekday'),
    supabase.from('profile_private').select('radius_km').eq('profile_id', profileId).maybeSingle(),
  ]);
  const s = check(slots) as { weekday: number; period: Period }[] | null;
  const p = check(priv) as { radius_km: number | null } | null;
  return {
    slots: (s ?? []).map((x) => ({ weekday: x.weekday, period: x.period })),
    radiusKm: p?.radius_km ?? null,
  };
}
