// QA42-1: mapeamento da fila para admin_moderate_content (p_kind/p_author) com supabase.rpc mockado.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { AdminError } from './admin-view';
import { clearReview, moderateContent, targetFor, type PendingItem } from './moderation';

// dados sintéticos (regra 9)
const AUTHOR = '33333333-3333-4333-8333-3333cccc0003';
const item = (kind: PendingItem['kind'], id: string): PendingItem => ({
  kind,
  id,
  user_id: AUTHOR,
  text: 'Texto fictício',
  created_at: '2026-12-20T10:00:00Z',
});

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
});

describe('moderateContent — p_kind e p_author', () => {
  it('resposta do jogo envia p_author = autor do item da fila', async () => {
    await moderateContent(targetFor(item('jogo_resposta', 'game-1')), false, '  ');
    expect(rpc).toHaveBeenCalledWith('admin_moderate_content', {
      p_kind: 'jogo_resposta',
      p_id: 'game-1',
      p_hide: false,
      p_note: null,
      p_author: AUTHOR,
    });
  });

  it.each(['resposta', 'profissao', 'bio', 'comentario'] as const)(
    '%s envia p_kind igual ao tipo e p_author null',
    async (kind) => {
      await moderateContent(targetFor(item(kind, `${kind}-1`)), true, ' Nota de teste ');
      expect(rpc).toHaveBeenCalledWith('admin_moderate_content', {
        p_kind: kind,
        p_id: `${kind}-1`,
        p_hide: true,
        p_note: 'Nota de teste',
        p_author: null,
      });
    },
  );

  it('erro do servidor vira AdminError com o código (texto neutro na tela)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'content_unavailable' } });
    const promise = moderateContent(targetFor(item('bio', AUTHOR)), true, 'x');
    await expect(promise).rejects.toBeInstanceOf(AdminError);
    await expect(promise).rejects.toMatchObject({ code: 'content_unavailable' });
  });

  it('encerrar revisão chama admin_clear_review com nota limpa', async () => {
    await clearReview(AUTHOR, '');
    expect(rpc).toHaveBeenCalledWith('admin_clear_review', { p_user_id: AUTHOR, p_note: null });
  });
});
