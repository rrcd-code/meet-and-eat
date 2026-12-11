import {
  PLAN_ERROR_MESSAGES,
  PLAN_GENERIC_ERROR,
  planErrorMessage,
  proposeDate,
  loadRestaurantSlots,
} from '@/lib/plans';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as unknown as jest.Mock;

describe('planErrorMessage', () => {
  it.each(Object.keys(PLAN_ERROR_MESSAGES))('traduz %s', (code) => {
    expect(planErrorMessage({ code: 'P0001', message: code })).toBe(
      PLAN_ERROR_MESSAGES[code as keyof typeof PLAN_ERROR_MESSAGES],
    );
  });
  it('mensagens específicas', () => {
    expect(planErrorMessage({ message: 'open_plan_exists' })).toMatch(/encontro em aberto/);
    expect(planErrorMessage({ message: 'past_date' })).toMatch(/1 hora/);
  });
  it('erro desconhecido ou de rede vira mensagem genérica', () => {
    expect(planErrorMessage(new TypeError('Network request failed'))).toBe(PLAN_GENERIC_ERROR);
    expect(planErrorMessage(null)).toBe(PLAN_GENERIC_ERROR);
    expect(planErrorMessage({ message: 'toString' })).toBe(PLAN_GENERIC_ERROR);
  });
});

describe('wrappers das RPCs', () => {
  beforeEach(() => rpc.mockReset());
  it('propose_date com os nomes de parâmetro do SQL', async () => {
    rpc.mockResolvedValue({ data: 'p1', error: null });
    await expect(proposeDate('m1', 'r1', '2026-12-12T22:30:00Z')).resolves.toBe('p1');
    expect(rpc).toHaveBeenCalledWith('propose_date', {
      p_match_id: 'm1',
      p_restaurant_id: 'r1',
      p_starts_at: '2026-12-12T22:30:00Z',
    });
  });
  it('get_restaurant_slots devolve só os horários', async () => {
    rpc.mockResolvedValue({ data: [{ starts_at: 'a' }, { starts_at: 'b' }], error: null });
    await expect(loadRestaurantSlots('r1', '2026-12-12')).resolves.toEqual(['a', 'b']);
    expect(rpc).toHaveBeenCalledWith('get_restaurant_slots', {
      p_restaurant_id: 'r1',
      p_date: '2026-12-12',
    });
  });
  it('propaga o erro do servidor', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'too_far' } });
    await expect(proposeDate('m1', 'r1', 'x')).rejects.toMatchObject({ message: 'too_far' });
  });
});
