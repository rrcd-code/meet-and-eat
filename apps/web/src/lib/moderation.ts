// Chamadas da moderação de conteúdo (Marco 9). Toda autorização e auditoria são feitas no banco
// (private.require_admin() + private.admin_audit em cada RPC).
import { supabase } from './supabase';
import { AdminError } from './admin-view';
import {
  normalizeContent,
  normalizeQueue,
  type ModerationTarget,
  type ProfileContent,
  type ReviewQueue,
} from './moderation-view';

export * from './moderation-view';

function fail(error: { message?: string } | null): never {
  throw new AdminError(error?.message ?? '');
}

const noteOrNull = (note: string) => (note.trim() === '' ? null : note.trim());

export async function listReviewQueue(): Promise<ReviewQueue> {
  const { data, error } = await supabase.rpc('admin_list_review_queue');
  if (error) fail(error);
  return normalizeQueue(data);
}

/** Ocultar (`hide`, nota obrigatória no banco) ou aprovar/reexibir (nota opcional). */
export async function moderateContent(
  target: ModerationTarget,
  hide: boolean,
  note: string,
): Promise<void> {
  const { error } = await supabase.rpc('admin_moderate_content', {
    p_kind: target.kind,
    p_id: target.id,
    p_hide: hide,
    p_note: noteOrNull(note),
    p_author: target.author ?? null,
  });
  if (error) fail(error);
}

export async function clearReview(userId: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('admin_clear_review', {
    p_user_id: userId,
    p_note: noteOrNull(note),
  });
  if (error) fail(error);
}

export async function getProfileContent(userId: string): Promise<ProfileContent> {
  const { data, error } = await supabase.rpc('admin_get_profile_content', { p_user_id: userId });
  if (error) fail(error);
  return normalizeContent(data, userId);
}
