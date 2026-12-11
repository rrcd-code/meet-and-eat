import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import {
  GENERIC_ERROR,
  ReservationError,
  canDecide,
  decideReservation,
  errorMessage,
  formatDateTime,
  getOperatorRestaurants,
  getRequestHistory,
  getRestaurantRequests,
  isPastPending,
  type RestaurantRequest,
} from './reservations';

beforeEach(() => rpc.mockReset());

describe('wrappers das RPCs do operador', () => {
  it('lista restaurantes do operador', async () => {
    rpc.mockResolvedValue({ data: [{ restaurant_id: 'r1', name: 'Mar' }], error: null });
    await expect(getOperatorRestaurants()).resolves.toEqual([{ restaurant_id: 'r1', name: 'Mar' }]);
    expect(rpc).toHaveBeenCalledWith('get_operator_restaurants');
  });

  it('passa o filtro de status e null para "Todas"', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await getRestaurantRequests('r1', 'pending');
    expect(rpc).toHaveBeenLastCalledWith('get_restaurant_requests', {
      p_restaurant_id: 'r1',
      p_status: 'pending',
    });
    await getRestaurantRequests('r1', 'all');
    expect(rpc).toHaveBeenLastCalledWith('get_restaurant_requests', {
      p_restaurant_id: 'r1',
      p_status: null,
    });
  });

  it('confirma sem motivo e recusa com motivo aparado', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await decideReservation('q1', true, 'ignorado');
    expect(rpc).toHaveBeenLastCalledWith('decide_reservation', {
      p_request_id: 'q1',
      p_confirm: true,
      p_reason: null,
    });
    await decideReservation('q1', false, '  lotado  ');
    expect(rpc).toHaveBeenLastCalledWith('decide_reservation', {
      p_request_id: 'q1',
      p_confirm: false,
      p_reason: 'lotado',
    });
    await decideReservation('q1', false, '   ');
    expect(rpc).toHaveBeenLastCalledWith('decide_reservation', {
      p_request_id: 'q1',
      p_confirm: false,
      p_reason: null,
    });
  });

  it('busca o histórico do pedido', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await getRequestHistory('q1');
    expect(rpc).toHaveBeenCalledWith('get_request_history', { p_request_id: 'q1' });
  });

  it('traduz o código do banco em mensagem em português', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'reservation_unavailable' } });
    const err = await decideReservation('q1', true).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ReservationError);
    expect((err as ReservationError).code).toBe('reservation_unavailable');
    expect((err as Error).message).toMatch(/não pode mais ser decidido/);
  });
});

describe('mapeamento de erros', () => {
  it.each([
    ['not_allowed', /não tem acesso/],
    ['reservation_unavailable', /já foi decidido, cancelado ou o horário passou/],
    ['reason too long', /200 caracteres/],
    ['not authenticated', /sessão expirou/],
  ])('%s', (code, text) => {
    expect(new ReservationError(code).message).toMatch(text);
    expect(errorMessage({ message: code })).toMatch(text);
  });

  it('usa mensagem genérica para erro desconhecido', () => {
    expect(new ReservationError('boom').message).toBe(GENERIC_ERROR);
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe(GENERIC_ERROR);
    expect(errorMessage(null)).toBe(GENERIC_ERROR);
  });
});

describe('formatação e regras de exibição', () => {
  const base: RestaurantRequest = {
    request_id: 'q',
    contact_first_name: 'Ana',
    party_size: 2,
    starts_at: '2026-12-12T22:30:00Z',
    status: 'pending',
    decline_reason: null,
    created_at: '2026-12-10T10:00:00Z',
    decided_at: null,
  };

  it('mostra data e hora no fuso de Recife (UTC-3)', () => {
    const text = formatDateTime('2026-12-12T22:30:00Z');
    expect(text).toContain('12/12/2026');
    expect(text).toContain('19:30');
  });

  it('pendente com horário passado não pode ser decidido', () => {
    const now = Date.parse('2026-12-13T00:00:00Z');
    expect(isPastPending(base, now)).toBe(true);
    expect(canDecide(base, now)).toBe(false);
    const before = Date.parse('2026-12-12T12:00:00Z');
    expect(isPastPending(base, before)).toBe(false);
    expect(canDecide(base, before)).toBe(true);
    expect(canDecide({ ...base, status: 'confirmed' }, before)).toBe(false);
  });
});
