/** M14-A1 — lib do perfil: `children_review` (só a própria pessoa lê) e `confirm_children_plans` (D49-05). */
import { confirmChildrenPlans, loadMyExtras } from '@/lib/profile-extras';

const mockRpc = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));

beforeEach(() => mockRpc.mockReset());

describe('children_review e confirm_children_plans', () => {
  it.each(['tinha_sim', 'tinha_nao', 'sem_resposta_filhos'] as const)(
    'loadMyExtras devolve children_review = %s',
    async (v) => {
      mockRpc.mockResolvedValue({ data: { children_review: v, details: {} }, error: null });
      expect((await loadMyExtras()).children_review).toBe(v);
    },
  );

  it('ausente, nulo ou desconhecido vira null (sem aviso)', async () => {
    for (const data of [{}, { children_review: null }, { children_review: 'outra' }, null]) {
      mockRpc.mockResolvedValue({ data, error: null });
      expect((await loadMyExtras()).children_review).toBeNull();
    }
  });

  it('confirmChildrenPlans chama a RPC com o valor (ou nulo) e propaga o erro', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await confirmChildrenPlans('talvez_futuro');
    expect(mockRpc).toHaveBeenCalledWith('confirm_children_plans', { p_value: 'talvez_futuro' });
    await confirmChildrenPlans(null);
    expect(mockRpc).toHaveBeenLastCalledWith('confirm_children_plans', { p_value: null });
    mockRpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'invalid_option' } });
    await expect(confirmChildrenPlans('quero')).rejects.toMatchObject({ code: 'P0001' });
  });
});
