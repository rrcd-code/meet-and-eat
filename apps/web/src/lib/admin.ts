// Chamadas da área admin (Marco 5). Toda autorização é feita no banco (private.is_admin() em cada RPC).
import { supabase } from './supabase';
import {
  AdminError,
  PHOTO_BUCKET,
  SIGNED_URL_SECONDS,
  firstDay,
  lastDay,
  type AdminRestaurant,
  type CatalogItem,
  type D30Row,
  type FunnelRow,
  type HoursRange,
  type InviteResult,
  type OperatorRow,
  type ProfilePhoto,
  type ReportAction,
  type ReportDetail,
  type ReportRow,
  type ReportStatus,
  type RestaurantData,
} from './admin-view';

export * from './admin-view';

function fail(error: { message?: string } | null): never {
  throw new AdminError(error?.message ?? '');
}

// ---------------------------------------------------------------------------
// Denúncias (US-27)
// ---------------------------------------------------------------------------
export async function listReports(status: ReportStatus): Promise<ReportRow[]> {
  const { data, error } = await supabase.rpc('admin_list_reports', {
    p_status: status,
    p_limit: 100,
  });
  if (error) fail(error);
  return (data ?? []) as ReportRow[];
}

export async function getReport(reportId: string): Promise<ReportDetail> {
  const { data, error } = await supabase.rpc('admin_get_report', { p_report_id: reportId });
  if (error) fail(error);
  return data as ReportDetail;
}

export async function resolveReport(
  reportId: string,
  action: ReportAction,
  note: string,
): Promise<void> {
  const trimmed = note.trim();
  const { error } = await supabase.rpc('admin_resolve_report', {
    p_report_id: reportId,
    p_action: action,
    p_note: trimmed === '' ? null : trimmed,
  });
  if (error) fail(error);
}

export async function reinstateAccount(userId: string, note: string): Promise<void> {
  const trimmed = note.trim();
  const { error } = await supabase.rpc('admin_reinstate_account', {
    p_user_id: userId,
    p_note: trimmed === '' ? null : trimmed,
  });
  if (error) fail(error);
}

// ---------------------------------------------------------------------------
// Restaurantes (US-30)
// ---------------------------------------------------------------------------
export async function listRestaurants(): Promise<AdminRestaurant[]> {
  const { data, error } = await supabase.rpc('admin_list_restaurants');
  if (error) fail(error);
  return (data ?? []) as AdminRestaurant[];
}

export async function upsertRestaurant(id: string | null, data: RestaurantData): Promise<string> {
  const { data: newId, error } = await supabase.rpc('admin_upsert_restaurant', {
    p_id: id,
    p_data: data,
  });
  if (error) fail(error);
  return newId as string;
}

export async function setRestaurantStatus(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_set_restaurant_status', {
    p_id: id,
    p_active: active,
  });
  if (error) fail(error);
}

export async function setRestaurantHours(id: string, hours: HoursRange[]): Promise<void> {
  const { error } = await supabase.rpc('admin_set_restaurant_hours', {
    p_id: id,
    p_hours: hours.map(({ weekday, opens, closes }) => ({ weekday, opens, closes })),
  });
  if (error) fail(error);
}

export async function loadCatalogs(): Promise<{
  cuisines: CatalogItem[];
  dietary: CatalogItem[];
}> {
  const [c, d] = await Promise.all([
    supabase.from('catalog_cuisines').select('key, label').order('position'),
    supabase.from('catalog_dietary_restrictions').select('key, label').order('position'),
  ]);
  if (c.error) fail(c.error);
  if (d.error) fail(d.error);
  return { cuisines: (c.data ?? []) as CatalogItem[], dietary: (d.data ?? []) as CatalogItem[] };
}

// ---------------------------------------------------------------------------
// Operadores (US-31)
// ---------------------------------------------------------------------------
export async function listOperators(): Promise<OperatorRow[]> {
  const { data, error } = await supabase.rpc('admin_list_operators', { p_restaurant_id: null });
  if (error) fail(error);
  return (data ?? []) as OperatorRow[];
}

/** Edge Function invite-operator: { status } no sucesso, { error: código } na falha. */
export async function inviteOperator(email: string, restaurantId: string): Promise<InviteResult> {
  const { data, error } = await supabase.functions.invoke('invite-operator', {
    method: 'POST',
    body: { email: email.trim().toLowerCase(), restaurant_id: restaurantId },
  });
  if (error) {
    let code = '';
    const context = (error as { context?: unknown }).context;
    if (context && typeof (context as Response).json === 'function') {
      try {
        const body = (await (context as Response).json()) as { error?: unknown };
        if (typeof body.error === 'string') code = body.error;
      } catch {
        // corpo não é JSON: fica o erro genérico
      }
    }
    throw new AdminError(code);
  }
  const status = (data as { status?: unknown } | null)?.status;
  if (status !== 'invited' && status !== 'linked') throw new AdminError('');
  return status;
}

export async function unlinkOperator(userId: string, restaurantId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_unlink_operator', {
    p_user_id: userId,
    p_restaurant_id: restaurantId,
  });
  if (error) fail(error);
}

// ---------------------------------------------------------------------------
// Moderação de fotos (M5-05): a RPC apaga o registro; depois o painel apaga o arquivo (política de storage
// do admin só apaga arquivo sem registro).
// ---------------------------------------------------------------------------
export async function listProfilePhotos(
  userId: string,
): Promise<(ProfilePhoto & { url: string | null })[]> {
  const { data, error } = await supabase.rpc('admin_list_profile_photos', {
    p_user_id: userId.trim(),
  });
  if (error) fail(error);
  const photos = (data ?? []) as ProfilePhoto[];
  if (photos.length === 0) return [];
  const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(
    photos.map((p) => p.storage_path),
    SIGNED_URL_SECONDS,
  );
  return photos.map((p, i) => ({ ...p, url: signed?.[i]?.signedUrl ?? null }));
}

/** Devolve false se o registro saiu mas o arquivo não pôde ser apagado (fica órfão; M5-12). */
export async function removePhoto(photo: ProfilePhoto, reason: string): Promise<boolean> {
  const trimmed = reason.trim();
  const { error } = await supabase.rpc('admin_remove_photo', {
    p_photo_id: photo.photo_id,
    p_reason: trimmed === '' ? null : trimmed,
  });
  if (error) fail(error);
  // Política que bloqueia não gera erro: o storage devolve só os arquivos que de fato apagou (QA PR #18).
  const { data: removed, error: storageError } = await supabase.storage
    .from(PHOTO_BUCKET)
    .remove([photo.storage_path]);
  if (storageError) return false;
  return (removed ?? []).some((o) => o.name === photo.storage_path);
}

// ---------------------------------------------------------------------------
// Métricas (US-33)
// ---------------------------------------------------------------------------
export async function metricsFunnel(fromMonth: string, toMonth: string): Promise<FunnelRow[]> {
  const { data, error } = await supabase.rpc('admin_metrics_funnel', {
    p_from: firstDay(fromMonth),
    p_to: lastDay(toMonth),
  });
  if (error) fail(error);
  return (data ?? []) as FunnelRow[];
}

export async function metricsD30(fromMonth: string, toMonth: string): Promise<D30Row[]> {
  const { data, error } = await supabase.rpc('admin_metrics_d30', {
    p_cohort_from: firstDay(fromMonth),
    p_cohort_to: lastDay(toMonth),
  });
  if (error) fail(error);
  return (data ?? []) as D30Row[];
}
