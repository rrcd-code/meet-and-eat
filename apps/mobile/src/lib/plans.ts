// Planejamento de encontro e pedido de reserva (Marco 4). Tudo passa pelas RPCs de
// supabase/migrations/20261211040000_reservations.sql; usuários não leem as tabelas direto.
import { loadMatches, loadMatchRestaurants, type SuggestedRestaurant } from './discovery';
import type { PlanRow } from './plans-rules';
import { supabase } from './supabase';

export { loadMatches, loadMatchRestaurants, type SuggestedRestaurant };

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/** Horários de início livres (30 min) do restaurante no dia `YYYY-MM-DD` (Recife). */
export async function loadRestaurantSlots(restaurantId: string, date: string): Promise<string[]> {
  const rows = check(
    await supabase.rpc('get_restaurant_slots', { p_restaurant_id: restaurantId, p_date: date }),
  ) as { starts_at: string }[] | null;
  return (rows ?? []).map((r) => r.starts_at);
}

/** Retorna o id da proposta. O número de pessoas é sempre 2 (definido no servidor). */
export async function proposeDate(
  matchId: string,
  restaurantId: string,
  startsAt: string,
): Promise<string> {
  return check(
    await supabase.rpc('propose_date', {
      p_match_id: matchId,
      p_restaurant_id: restaurantId,
      p_starts_at: startsAt,
    }),
  ) as string;
}

/** Ao aceitar, retorna o id do pedido de reserva criado; ao recusar, null. */
export async function respondDateProposal(
  proposalId: string,
  accept: boolean,
): Promise<string | null> {
  return check(
    await supabase.rpc('respond_date_proposal', { p_proposal_id: proposalId, p_accept: accept }),
  ) as string | null;
}

export async function withdrawDateProposal(proposalId: string): Promise<void> {
  check(await supabase.rpc('withdraw_date_proposal', { p_proposal_id: proposalId }));
}

export async function cancelReservation(requestId: string): Promise<void> {
  check(await supabase.rpc('cancel_reservation', { p_request_id: requestId }));
}

/** Até 10 planos do match, mais recente primeiro. */
export async function loadMatchPlans(matchId: string): Promise<PlanRow[]> {
  return (check(await supabase.rpc('get_match_plans', { p_match_id: matchId })) ?? []) as PlanRow[];
}

export type PlanErrorCode =
  | 'match_unavailable'
  | 'restaurant_unavailable'
  | 'past_date'
  | 'too_far'
  | 'outside_hours'
  | 'open_plan_exists'
  | 'proposal_unavailable'
  | 'reservation_unavailable';

export const PLAN_ERROR_MESSAGES: Record<PlanErrorCode, string> = {
  match_unavailable: 'Este match não está mais disponível.',
  restaurant_unavailable: 'Este restaurante não está recebendo pedidos agora. Escolha outro.',
  past_date: 'Escolha um horário com pelo menos 1 hora de antecedência.',
  too_far: 'Escolha uma data dentro dos próximos 30 dias.',
  outside_hours: 'Esse horário não está disponível no restaurante. Escolha outro.',
  open_plan_exists: 'Vocês já têm um encontro em aberto. Atualize a tela para ver.',
  proposal_unavailable: 'Esta proposta não está mais disponível. Atualize a tela.',
  reservation_unavailable: 'Esta reserva não pode mais ser alterada. Atualize a tela.',
};

export const PLAN_GENERIC_ERROR = 'Não foi possível concluir. Verifique a conexão e tente de novo.';

/** Erros de negócio vêm com errcode P0001 e a mensagem igual ao código (contrato M4). */
export function planErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (
      typeof message === 'string' &&
      Object.prototype.hasOwnProperty.call(PLAN_ERROR_MESSAGES, message)
    ) {
      return PLAN_ERROR_MESSAGES[message as PlanErrorCode];
    }
  }
  return PLAN_GENERIC_ERROR;
}
