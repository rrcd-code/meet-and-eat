// lib/surprise.ts (D-20): parâmetros das RPCs e escolha da linha atual.
import { createSurprise, loadReservationSurprise } from '@/lib/surprise';

const mockRpc = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a) },
}));

beforeEach(() => mockRpc.mockReset());

describe('lib/surprise (D-20)', () => {
  it('createSurprise envia o prato só em comida_especifica', async () => {
    mockRpc.mockResolvedValue({ data: 's1', error: null });
    await createSurprise({
      reservationId: 'rq1',
      type: 'comida_especifica',
      note: '  ',
      menuItemId: 'i1',
    });
    expect(mockRpc).toHaveBeenLastCalledWith('create_surprise', {
      p_reservation_id: 'rq1',
      p_type: 'comida_especifica',
      p_note: null,
      p_menu_item_id: 'i1',
    });
    await createSurprise({
      reservationId: 'rq1',
      type: 'aniversario',
      note: 'x',
      menuItemId: 'i1',
    });
    expect(mockRpc).toHaveBeenLastCalledWith(
      'create_surprise',
      expect.objectContaining({ p_type: 'aniversario', p_menu_item_id: null }),
    );
  });

  it('loadReservationSurprise usa a tentativa mais nova do criador', async () => {
    mockRpc.mockResolvedValue({
      data: [
        { surprise_id: 't1', my_role: 'criador', created_at: '2027-01-13T10:00:00.000Z' },
        { surprise_id: 't2', my_role: 'criador', created_at: '2027-01-13T12:00:00.000Z' },
      ],
      error: null,
    });
    expect((await loadReservationSurprise('rq1'))?.surprise_id).toBe('t2');
    expect(mockRpc).toHaveBeenCalledWith('get_my_surprises', { p_reservation_id: 'rq1' });
  });

  it('erro da RPC sobe para a tela', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'invalid_item' } });
    await expect(
      createSurprise({
        reservationId: 'rq1',
        type: 'comida_especifica',
        note: '',
        menuItemId: 'x',
      }),
    ).rejects.toEqual({ message: 'invalid_item' });
  });
});
