// Equipe do restaurante e convites (Marco 8-A, painel; DECISION-LOG M8A-01, M8A-03, M8A-04, M8A-10). Sem Supabase.
import type { PanelRole } from './menu-view';

export type MemberRole = 'dono' | 'gerente' | 'funcionario';
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

/** `restaurant_list_members` (dono e admin). */
export interface TeamMember {
  user_id: string;
  email: string | null;
  display_name: string | null;
  member_role: MemberRole;
  linked_at: string;
}

/** `restaurant_list_invitations` (dono, gerente e admin): só e-mail, papel, status e datas. */
export interface TeamInvitation {
  invitation_id: string;
  email: string;
  member_role: MemberRole;
  status: InvitationStatus;
  invited_at: string;
  expires_at: string;
}

/** `get_my_restaurant_invitations`: convites pendentes para o e-mail de quem está logado. */
export interface MyInvitation {
  invitation_id: string;
  restaurant_id: string;
  restaurant_name: string;
  member_role: MemberRole;
  expires_at: string;
}

/** Texto único depois de convidar: não revela se o e-mail tem conta no app (Gatekeeper PR #31, P2). */
export const INVITE_NEUTRAL_MESSAGE = 'Convite enviado se o e-mail for válido.';

export const INVITATION_STATUS_LABEL: Record<InvitationStatus, string> = {
  pending: 'Pendente',
  accepted: 'Aceito',
  revoked: 'Revogado',
  expired: 'Expirado',
};

/** Ver a equipe (membros): dono e admin (`restaurant_list_members`). */
export function canSeeMembers(role: PanelRole | null | undefined): boolean {
  return role === 'dono' || role === 'admin';
}

/** Ver e revogar convites: dono, gerente e admin (PROPOSTA para o gerente — Gatekeeper PR #31, P3-4). */
export function canSeeInvitations(role: PanelRole | null | undefined): boolean {
  return role === 'dono' || role === 'gerente' || role === 'admin';
}

/** Convidar gerente/funcionário: só o dono (CONFIRMADO). O admin convida o dono na aba "Acessos". */
export function canInvite(role: PanelRole | null | undefined): boolean {
  return role === 'dono';
}

/** Aba "Equipe" aparece para quem vê membros ou convites. */
export function canSeeTeam(role: PanelRole | null | undefined): boolean {
  return canSeeMembers(role) || canSeeInvitations(role);
}

/**
 * Último dono (GK PR #32/#36): o próprio dono, sem outro dono na lista. A RPC recusa a saída com `last_owner`;
 * a tela esconde "Sair". A lista não traz o status da conta: se o outro dono estiver inativo, o botão aparece e o
 * servidor continua recusando com `last_owner` (mensagem própria).
 */
export function isLastOwner(
  members: readonly TeamMember[],
  member: TeamMember,
  currentUserId: string | null,
): boolean {
  if (member.user_id !== currentUserId || member.member_role !== 'dono') return false;
  return !members.some((m) => m.member_role === 'dono' && m.user_id !== member.user_id);
}

/** O dono remove gerente/funcionário (não outro dono); qualquer membro sai sozinho (M8A-04), menos o último dono. */
export function canRemoveMember(
  actor: PanelRole | null | undefined,
  member: TeamMember,
  currentUserId: string | null,
  members?: readonly TeamMember[],
): boolean {
  if (actor !== 'dono') return false;
  if (member.user_id === currentUserId)
    return !members || !isLastOwner(members, member, currentUserId);
  return member.member_role !== 'dono';
}

export const TEAM_ERROR_TEXT: Record<string, string> = {
  not_allowed: 'Seu papel neste restaurante não permite esta ação.',
  'not authenticated': 'Sua sessão expirou. Entre novamente.',
  invalid_session: 'Sua sessão expirou. Entre novamente.',
  missing_authorization: 'Sua sessão expirou. Entre novamente.',
  invalid_email: 'Informe um e-mail válido.',
  invalid_role: 'Escolha o papel: gerente ou funcionário.',
  rate_limited: 'Muitos convites na última hora. Tente de novo mais tarde.',
  invitation_unavailable:
    'Este convite não está mais disponível (venceu, foi revogado ou já foi usado).',
  last_owner:
    'Você é o último dono ativo deste restaurante. Peça ao admin da plataforma para convidar outro dono antes de sair.',
  account_in_use:
    'Este e-mail já é usado no app como usuário comum. Para o painel, peça um convite com um e-mail dedicado ao restaurante.',
  member_is_owner: 'Você já é dono deste restaurante; o convite não muda seu papel.',
  accept_not_allowed:
    'Esta conta não pode entrar no painel (é de admin, está suspensa, banida, é de menor ou foi excluída). Fale com o suporte da plataforma.',
  restaurant_unavailable: 'Restaurante não encontrado ou inativo.',
  invalid_restaurant: 'Restaurante inválido. Recarregue a página.',
  invitation_failed: 'Não foi possível registrar o convite. Tente novamente em instantes.',
  role_check_failed: 'Não foi possível confirmar seu papel neste restaurante. Tente novamente.',
  internal_error: 'Erro no servidor. Tente novamente em instantes.',
  server_not_configured: 'O envio de convites não está configurado neste ambiente.',
  invalid_body: 'Pedido inválido. Recarregue a página.',
  method_not_allowed: 'Pedido inválido. Recarregue a página.',
  invalid_value: 'Valor inválido.',
};

export const TEAM_GENERIC_ERROR =
  'Não foi possível concluir. Verifique a conexão e tente novamente.';

export class TeamError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(TEAM_ERROR_TEXT[code] ?? TEAM_GENERIC_ERROR);
    this.name = 'TeamError';
    this.code = code;
  }
}

export function teamErrorMessage(error: unknown): string {
  if (error instanceof TeamError) return error.message;
  const code =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  return TEAM_ERROR_TEXT[code] ?? TEAM_GENERIC_ERROR;
}
