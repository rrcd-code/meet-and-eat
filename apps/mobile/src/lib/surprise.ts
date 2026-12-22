// Surpresa com consentimento (Marco 8-C). Tudo por RPC (supabase/migrations/20261222020000_m8c_surprise.sql):
// as tabelas não têm grants para o app.
import type { ReportCategory } from './discovery';
import type { SurpriseRow, SurpriseType, SurpriseLimit } from './surprise-rules';
import { supabase } from './supabase';

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/** A surpresa da reserva (no máximo uma por reserva), ou null. */
export async function loadReservationSurprise(reservationId: string): Promise<SurpriseRow | null> {
  const rows = check(
    await supabase.rpc('get_my_surprises', { p_reservation_id: reservationId }),
  ) as SurpriseRow[] | null;
  return rows?.[0] ?? null;
}

export async function createSurprise(input: {
  reservationId: string;
  type: SurpriseType;
  note: string;
}): Promise<string> {
  return check(
    await supabase.rpc('create_surprise', {
      p_reservation_id: input.reservationId,
      p_type: input.type,
      p_note: input.note.trim() || null,
      p_menu_item_id: null,
    }),
  ) as string;
}

/** Só em `ajuste_necessario`. Mantém o item do cardápio se o tipo continuar `comida_especifica`. */
export async function updateSurprise(input: {
  surpriseId: string;
  type: SurpriseType;
  note: string;
  menuItemId: string | null;
}): Promise<void> {
  check(
    await supabase.rpc('update_surprise', {
      p_surprise_id: input.surpriseId,
      p_type: input.type,
      p_note: input.note.trim() || null,
      p_menu_item_id: input.type === 'comida_especifica' ? input.menuItemId : null,
    }),
  );
}

/** Sem retorno de propósito: o resultado não pode revelar o tipo ao convidado. */
export async function respondSurprise(input: {
  surpriseId: string;
  accept: boolean;
  limits?: SurpriseLimit[];
  note?: string;
}): Promise<void> {
  check(
    await supabase.rpc('respond_surprise', {
      p_surprise_id: input.surpriseId,
      p_accept: input.accept,
      p_limits: input.accept ? (input.limits ?? []) : null,
      p_note: input.accept ? input.note?.trim() || null : null,
    }),
  );
}

export async function revokeSurprise(surpriseId: string): Promise<void> {
  check(await supabase.rpc('revoke_surprise', { p_surprise_id: surpriseId }));
}

export async function cancelSurprise(surpriseId: string): Promise<void> {
  check(await supabase.rpc('cancel_surprise', { p_surprise_id: surpriseId }));
}

/** US-50: o alvo é o outro participante (calculado no servidor). */
export async function reportSurprise(input: {
  surpriseId: string;
  category: ReportCategory;
  description?: string;
}): Promise<void> {
  check(
    await supabase.rpc('report_surprise', {
      p_surprise_id: input.surpriseId,
      p_category: input.category,
      p_description: input.description?.trim() || null,
    }),
  );
}
