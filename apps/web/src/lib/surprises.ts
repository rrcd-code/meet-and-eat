// Chamadas da surpresa no painel (restaurante e admin). Toda autorização é do banco (M8C-03/10).
import { supabase } from './supabase';
import {
  SurpriseError,
  type AdminSurprise,
  type NoteField,
  type ReportSurpriseSnapshot,
  type RestaurantSurprise,
} from './surprise-view';

export * from './surprise-view';

function fail(error: { message?: string } | null): never {
  throw new SurpriseError(error?.message ?? '');
}

const clean = (v: string | undefined) => {
  const t = v?.trim();
  return t ? t : null;
};

// ---------------------------------------------------------------- restaurante
export async function listSurprises(restaurantId: string): Promise<RestaurantSurprise[]> {
  const { data, error } = await supabase.rpc('restaurant_list_surprises', {
    p_restaurant_id: restaurantId,
  });
  if (error) fail(error);
  return (data ?? []) as RestaurantSurprise[];
}

export async function acceptSurprise(surpriseId: string): Promise<void> {
  const { error } = await supabase.rpc('restaurant_decide_surprise', {
    p_surprise_id: surpriseId,
    p_accept: true,
    p_reason: null,
    p_text: null,
  });
  if (error) fail(error);
}

export async function declineSurprise(surpriseId: string, reason: string, text?: string) {
  const { error } = await supabase.rpc('restaurant_decide_surprise', {
    p_surprise_id: surpriseId,
    p_accept: false,
    p_reason: reason,
    p_text: clean(text),
  });
  if (error) fail(error);
}

export async function cancelSurpriseByRestaurant(
  surpriseId: string,
  reason: string,
  text?: string,
) {
  const { error } = await supabase.rpc('restaurant_cancel_surprise', {
    p_surprise_id: surpriseId,
    p_reason: reason,
    p_text: clean(text),
  });
  if (error) fail(error);
}

// ---------------------------------------------------------------- admin (moderação; não decide pelo restaurante)
export async function adminGetSurprise(surpriseId: string): Promise<AdminSurprise> {
  const { data, error } = await supabase.rpc('admin_get_surprise', { p_surprise_id: surpriseId });
  if (error) fail(error);
  return data as AdminSurprise;
}

export async function adminGetReportSurprise(reportId: string): Promise<ReportSurpriseSnapshot> {
  const { data, error } = await supabase.rpc('admin_get_report_surprise', {
    p_report_id: reportId,
  });
  if (error) fail(error);
  return data as ReportSurpriseSnapshot;
}

export async function adminModerateNote(
  surpriseId: string,
  field: NoteField,
  hidden: boolean,
  reason?: string,
): Promise<void> {
  const { error } = await supabase.rpc('admin_moderate_surprise_note', {
    p_surprise_id: surpriseId,
    p_field: field,
    p_hidden: hidden,
    p_reason: clean(reason),
  });
  if (error) fail(error);
}

export async function adminCancelSurprise(surpriseId: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('admin_cancel_surprise', {
    p_surprise_id: surpriseId,
    p_note: clean(note),
  });
  if (error) fail(error);
}
