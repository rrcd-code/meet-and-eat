/**
 * Capa do restaurante no app (M10-B, D-24; backend M10A-03). O bucket `restaurant-covers` é
 * PRIVADO: só a capa atual, não oculta, de restaurante ativo é alcançável, e o app só usa link
 * assinado curto (nunca URL pública). Sem capa, oculta ou com erro, o app mostra a capa ilustrada
 * (DS-03/UX-4).
 */
import { supabase } from './supabase';

export const COVER_BUCKET = 'restaurant-covers';
/**
 * Validade do link assinado: 60 s — critério M10A-03 (DECISION-LOG): link assinado curto, ≤ 60 s.
 * Renovado 5 s antes de vencer; a capa ocultada pelo admin deixa de ser assinável na hora e some
 * da tela em até 60 s (próxima renovação recusada). O cache só em memória não muda isso.
 */
export const COVER_URL_TTL_S = 60;
/** Renova um pouco antes de vencer, para a imagem nunca ficar com link vencido. */
export const COVER_REFRESH_MARGIN_MS = 5_000;
/** QA #49 P3-2: primeira assinatura recusada (talvez rede) tenta de novo uma vez depois disso. */
export const COVER_SIGN_RETRY_MS = 15_000;

export interface SignedCover {
  url: string;
  expiresAt: number;
}

/** Link assinado curto para o caminho da capa; null se não houver (oculta, trocada, sem rede). */
export async function signCover(
  path: string | null | undefined,
  now: number = Date.now(),
): Promise<SignedCover | null> {
  if (!path) return null;
  try {
    const { data, error } = await supabase.storage
      .from(COVER_BUCKET)
      .createSignedUrl(path, COVER_URL_TTL_S);
    if (error || !data?.signedUrl) return null;
    return { url: data.signedUrl, expiresAt: now + COVER_URL_TTL_S * 1000 };
  } catch {
    return null;
  }
}

/** Quanto esperar para renovar o link (nunca negativo). */
export function coverRefreshDelay(expiresAt: number, now: number): number {
  return Math.max(0, expiresAt - now - COVER_REFRESH_MARGIN_MS);
}

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/** Capas atuais de restaurantes ativos (`get_restaurant_covers`, até 100 ids). */
export async function loadRestaurantCovers(ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = (check(
    await supabase.rpc('get_restaurant_covers', { p_restaurant_ids: ids.slice(0, 100) }),
  ) ?? []) as { restaurant_id: string; cover_path: string | null }[];
  const map = new Map<string, string>();
  for (const r of rows) if (r.cover_path) map.set(r.restaurant_id, r.cover_path);
  return map;
}

export interface RestaurantHeaderInfo {
  name: string;
  neighborhood: string | null;
  coverPath: string | null;
}

/**
 * Nome (e bairro) do restaurante vindos do servidor para o cabeçalho do cardápio (GK33-1: o
 * parâmetro `name` da rota não é confiável) + capa. RLS: só restaurante ativo. null = não achou.
 */
export async function loadRestaurantHeader(
  restaurantId: string,
): Promise<RestaurantHeaderInfo | null> {
  const row = check(
    await supabase
      .from('restaurants')
      .select('id, name, neighborhood')
      .eq('id', restaurantId)
      .maybeSingle(),
  ) as { id: string; name: string; neighborhood: string | null } | null;
  if (!row) return null;
  const covers = await loadRestaurantCovers([restaurantId]).catch(() => new Map<string, string>());
  return { name: row.name, neighborhood: row.neighborhood, coverPath: covers.get(row.id) ?? null };
}
