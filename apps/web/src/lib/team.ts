// Chamadas de equipe e convites (Marco 8-A, painel). Autorização real no servidor (RPCs do M8-A e Edge Function).
import { supabase } from './supabase';
import {
  TeamError,
  type MemberRole,
  type MyInvitation,
  type TeamInvitation,
  type TeamMember,
} from './team-view';

export * from './team-view';

function fail(error: { message?: string } | null): never {
  throw new TeamError(error?.message ?? '');
}

export async function listMembers(restaurantId: string): Promise<TeamMember[]> {
  const { data, error } = await supabase.rpc('restaurant_list_members', {
    p_restaurant_id: restaurantId,
  });
  if (error) fail(error);
  return (data ?? []) as TeamMember[];
}

export async function listInvitations(restaurantId: string): Promise<TeamInvitation[]> {
  const { data, error } = await supabase.rpc('restaurant_list_invitations', {
    p_restaurant_id: restaurantId,
  });
  if (error) fail(error);
  return (data ?? []) as TeamInvitation[];
}

/**
 * Dono convida gerente/funcionário (Edge Function invite-operator). O servidor responde sempre { status: 'sent' }
 * depois de criar o convite pendente; só erros do próprio pedido voltam (not_allowed, invalid_*, rate_limited).
 */
export async function inviteMember(
  restaurantId: string,
  email: string,
  role: Exclude<MemberRole, 'dono'>,
): Promise<void> {
  const { data, error } = await supabase.functions.invoke('invite-operator', {
    method: 'POST',
    body: { email: email.trim().toLowerCase(), restaurant_id: restaurantId, role },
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
    throw new TeamError(code);
  }
  if ((data as { status?: unknown } | null)?.status !== 'sent') throw new TeamError('');
}

export async function revokeInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc('restaurant_revoke_invitation', {
    p_invitation_id: invitationId,
  });
  if (error) fail(error);
}

export async function removeMember(restaurantId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('restaurant_remove_member', {
    p_restaurant_id: restaurantId,
    p_user_id: userId,
  });
  if (error) fail(error);
}

export async function getMyInvitations(): Promise<MyInvitation[]> {
  const { data, error } = await supabase.rpc('get_my_restaurant_invitations');
  if (error) fail(error);
  return (data ?? []) as MyInvitation[];
}

export async function acceptInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc('accept_restaurant_invitation', {
    p_invitation_id: invitationId,
  });
  // not_allowed no aceite é sobre a CONTA de quem aceita (suspensa, banida, admin…), não sobre o papel
  if (error)
    throw new TeamError(error.message === 'not_allowed' ? 'accept_not_allowed' : error.message);
}
