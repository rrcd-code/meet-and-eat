import { loadProfileCard } from '@/lib/profile-extras';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as unknown as jest.Mock;

describe('loadProfileCard repassa a bio do card (M11-B, D34-06)', () => {
  beforeEach(() => rpc.mockReset());

  it('bio aprovada chega como texto', async () => {
    rpc.mockResolvedValueOnce({ data: { profile_id: 'p', bio: 'Gosto de tapioca' }, error: null });
    expect((await loadProfileCard('p')).bio).toBe('Gosto de tapioca');
    expect(rpc).toHaveBeenCalledWith('get_profile_card', { p_profile: 'p' });
  });

  it('em análise, oculta ou sem bio: o servidor manda null e o app repassa null', async () => {
    rpc.mockResolvedValueOnce({ data: { profile_id: 'p', bio: null }, error: null });
    const card = await loadProfileCard('p');
    expect('bio' in card).toBe(true);
    expect(card.bio).toBeNull();
  });

  it('servidor antigo (sem a chave): a bio fica ausente, nada inventado', async () => {
    rpc.mockResolvedValueOnce({ data: { profile_id: 'p' }, error: null });
    expect('bio' in (await loadProfileCard('p'))).toBe(false);
  });

  it('valor que não é texto vira null', async () => {
    rpc.mockResolvedValueOnce({ data: { profile_id: 'p', bio: 42 }, error: null });
    expect((await loadProfileCard('p')).bio).toBeNull();
  });
});
