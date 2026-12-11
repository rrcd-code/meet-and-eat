import { supabase } from './supabase';
import {
  ReservationError,
  type HistoryEntry,
  type OperatorRestaurant,
  type RestaurantRequest,
  type StatusFilter,
} from './reservation-view';

export * from './reservation-view';

// O banco devolve o código do erro de negócio (P0001) na mensagem; traduzimos aqui.
function fail(error: { message?: string } | null): never {
  throw new ReservationError(error?.message ?? '');
}

export async function getOperatorRestaurants(): Promise<OperatorRestaurant[]> {
  const { data, error } = await supabase.rpc('get_operator_restaurants');
  if (error) fail(error);
  return (data ?? []) as OperatorRestaurant[];
}

export async function getRestaurantRequests(
  restaurantId: string,
  filter: StatusFilter,
): Promise<RestaurantRequest[]> {
  const { data, error } = await supabase.rpc('get_restaurant_requests', {
    p_restaurant_id: restaurantId,
    p_status: filter === 'all' ? null : filter,
  });
  if (error) fail(error);
  return (data ?? []) as RestaurantRequest[];
}

export async function decideReservation(
  requestId: string,
  confirm: boolean,
  reason?: string,
): Promise<void> {
  const trimmed = reason?.trim();
  const { error } = await supabase.rpc('decide_reservation', {
    p_request_id: requestId,
    p_confirm: confirm,
    p_reason: confirm || !trimmed ? null : trimmed,
  });
  if (error) fail(error);
}

export async function getRequestHistory(requestId: string): Promise<HistoryEntry[]> {
  const { data, error } = await supabase.rpc('get_request_history', { p_request_id: requestId });
  if (error) fail(error);
  return (data ?? []) as HistoryEntry[];
}
