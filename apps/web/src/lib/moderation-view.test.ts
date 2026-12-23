import { describe, expect, it } from 'vitest';
import { AdminError, adminErrorMessage } from './admin-view';
import {
  daysRemaining,
  daysRemainingLabel,
  kindLabel,
  normalizeContent,
  normalizeQueue,
  paginate,
  pendingKey,
  shortId,
  targetFor,
} from './moderation-view';

const NOW = new Date('2026-12-23T12:00:00Z');

describe('moderation-view', () => {
  it('dias restantes arredonda para cima e não fica negativo', () => {
    expect(daysRemaining('2027-01-22T12:00:00Z', NOW)).toBe(30);
    expect(daysRemaining('2026-12-23T13:00:00Z', NOW)).toBe(1);
    expect(daysRemaining('2026-12-22T12:00:00Z', NOW)).toBe(0);
    expect(daysRemaining('invalida', NOW)).toBe(0);
    expect(daysRemainingLabel(0)).toBe('Encerra hoje');
    expect(daysRemainingLabel(1)).toBe('1 dia');
    expect(daysRemainingLabel(12)).toBe('12 dias');
  });

  it('paginação limita a página ao intervalo', () => {
    const list = Array.from({ length: 45 }, (_, i) => i);
    expect(paginate(list, 1)).toMatchObject({ page: 1, pages: 3, total: 45 });
    expect(paginate(list, 3).items).toEqual([40, 41, 42, 43, 44]);
    expect(paginate(list, 9).page).toBe(3);
    expect(paginate([], 2)).toMatchObject({ page: 1, pages: 1, total: 0, items: [] });
  });

  it('resposta do jogo leva o autor (p_author); demais tipos não', () => {
    const game = {
      kind: 'jogo_resposta',
      id: 'g1',
      user_id: 'u1',
      text: 'x',
      created_at: null,
    } as const;
    expect(targetFor(game)).toEqual({ kind: 'jogo_resposta', id: 'g1', author: 'u1' });
    expect(targetFor({ ...game, kind: 'bio', id: 'u1' })).toEqual({ kind: 'bio', id: 'u1' });
    expect(pendingKey(game)).toBe('jogo_resposta:g1:u1');
  });

  it('rótulos, id curto e normalização das respostas', () => {
    expect(kindLabel('profissao')).toBe('Profissão');
    expect(kindLabel('desconhecido')).toBe('Conteúdo');
    expect(shortId('11111111-1111-4111-8111-1111abcd1234')).toBe('…abcd1234');
    expect(normalizeQueue(null)).toEqual({ pending: [], users_in_review: [] });
    expect(normalizeContent({}, 'u1')).toEqual({
      user_id: 'u1',
      prompts: [],
      bio: null,
      profession: null,
      comments_sent: [],
    });
  });

  it('códigos de erro da moderação viram texto neutro em português', () => {
    expect(new AdminError('content_unavailable').message).toMatch(/não está mais disponível/);
    expect(new AdminError('review_unavailable').message).toBe(
      'Esta conta não está mais em revisão.',
    );
    expect(adminErrorMessage({ message: 'not_allowed' })).toMatch(/não tem permissão/);
    expect(adminErrorMessage(new Error('duplicate key value violates unique constraint'))).toMatch(
      /Não foi possível concluir/,
    );
  });
});
