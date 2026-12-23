import {
  answerError,
  availableQuestions,
  gameErrorMessage,
  gameView,
  pendingForMe,
  pendingLabel,
  sendBlock,
  shouldReloadGames,
  visibleGame,
  type Game,
} from '@/lib/game-rules';
import { likeContextSummary, resolveLikeTarget } from '@/lib/like-context';

// Fixtures sintéticas (regra 9).
const g = (over: Partial<Game> = {}): Game => ({
  game_id: 'g1',
  question_key: 'cafe',
  question: 'Como você toma seu café?',
  sent_by_me: true,
  status: 'aguardando',
  my_answer: null,
  other_answer: null,
  pending_for_me: true,
  created_at: '2026-12-23T15:00:00Z',
  expires_at: '2026-12-30T15:00:00Z',
  revealed_at: null,
  ...over,
});

describe('gameView', () => {
  it('responder → aguardando → revelada / expirada', () => {
    expect(gameView(g())).toBe('responder');
    expect(gameView(g({ my_answer: 'Puro' }))).toBe('aguardando');
    expect(gameView(g({ status: 'revelada', my_answer: 'a' }))).toBe('revelada');
    expect(gameView(g({ status: 'expirada' }))).toBe('expirada');
  });
});

describe('indicador "pergunta para você" (US-68)', () => {
  it('conta só as abertas esperando a minha resposta', () => {
    const list = [
      g({ pending_for_me: true }),
      g({ game_id: 'g2', pending_for_me: false, my_answer: 'x' }),
      g({ game_id: 'g3', pending_for_me: true, status: 'expirada' }),
    ];
    expect(pendingForMe(list)).toBe(1);
    expect(pendingLabel(1)).toBe('1 pergunta para você');
    expect(pendingLabel(2)).toBe('2 perguntas para você');
    expect(pendingLabel(0)).toBeNull();
  });
});

describe('limites por conversa e por dia (US-66)', () => {
  const now = new Date('2026-12-23T20:00:00-03:00');
  it('1 aberta minha bloqueia', () => {
    expect(sendBlock([g({ sent_by_me: true })], now)).toBe('aberta');
    expect(sendBlock([g({ sent_by_me: false })], now)).toBeNull();
  });
  it('3 hoje (dia de Recife) bloqueiam; as de ontem não contam', () => {
    const today = (id: string) =>
      g({ game_id: id, status: 'revelada', created_at: '2026-12-23T13:00:00Z' });
    expect(sendBlock([today('a'), today('b')], now)).toBeNull();
    expect(sendBlock([today('a'), today('b'), today('c')], now)).toBe('dia');
    // 23/12 01:00 UTC = 22/12 22:00 em Recife: é ontem
    const yesterday = g({ game_id: 'y', status: 'revelada', created_at: '2026-12-23T01:00:00Z' });
    expect(sendBlock([today('a'), today('b'), yesterday], now)).toBeNull();
  });
  it('catálogo sem as perguntas já usadas', () => {
    const cat = [
      { key: 'cafe', label: 'Café?' },
      { key: 'pimenta', label: 'Pimenta?' },
    ];
    expect(availableQuestions(cat, [g()])).toEqual([{ key: 'pimenta', label: 'Pimenta?' }]);
  });
});

describe('resposta e erros', () => {
  it('1–200 caracteres após aparar', () => {
    expect(answerError('   ')).toBe('Escreva sua resposta.');
    expect(answerError('a')).toBeNull();
    expect(answerError('x'.repeat(201))).toBe('Use no máximo 200 caracteres.');
    expect(answerError(`  ${'x'.repeat(200)}  `)).toBeNull();
  });
  it('códigos do servidor viram pt-BR neutro; desconhecido cai no fallback', () => {
    const e = (message: string) => ({ message, code: 'P0001' });
    expect(gameErrorMessage(e('game_limit'), 'f')).toMatch(/Por agora não dá/);
    expect(gameErrorMessage(e('game_expired'), 'f')).toBe('O prazo desta pergunta acabou.');
    expect(gameErrorMessage({ message: 'no active match', code: '42501' }, 'f')).toBe(
      'Esta conversa não está mais disponível.',
    );
    expect(gameErrorMessage(e('erro interno xyz'), 'Falhou.')).toBe('Falhou.');
    expect(gameErrorMessage(null, 'Falhou.')).toBe('Falhou.');
    expect(shouldReloadGames(e('game_answered'))).toBe(true);
    expect(shouldReloadGames(e('answer_not_allowed'))).toBe(false);
  });
  it('nenhuma mensagem fala de moderação ou revisão', () => {
    const codes = [
      'game_limit',
      'question_unavailable',
      'game_unavailable',
      'game_expired',
      'game_answered',
      'answer_invalid',
      'answer_not_allowed',
      'no active match',
    ];
    for (const c of codes) {
      expect(gameErrorMessage({ message: c }, '')).not.toMatch(/moder|revis|ocult|análise/i);
    }
  });
});

describe('Comentário da curtida (US-65)', () => {
  const card = {
    photos: [
      { id: 'f2', path: 'x/2.jpg', position: 1 },
      { id: 'f1', path: 'x/1.jpg', position: 0 },
    ],
    prompts: [
      {
        id: 'r1',
        prompt_key: 'k',
        prompt: 'Meu café da manhã de domingo ideal tem:',
        position: 1,
        kind: 'texto' as const,
      },
    ],
  };
  it('resolve foto (posição) e resposta (pergunta) no card do dono do conteúdo', () => {
    expect(
      resolveLikeTarget({ target_kind: 'foto', target_ref: 'f2', target_removed: false }, card),
    ).toEqual({ photoNumber: 2, photoPath: 'x/2.jpg' });
    expect(
      resolveLikeTarget({ target_kind: 'resposta', target_ref: 'r1', target_removed: false }, card),
    ).toEqual({ prompt: 'Meu café da manhã de domingo ideal tem:' });
    expect(
      resolveLikeTarget({ target_kind: 'foto', target_ref: 'f2', target_removed: true }, card),
    ).toEqual({});
    expect(
      resolveLikeTarget({ target_kind: 'foto', target_ref: 'f2', target_removed: false }, null),
    ).toEqual({});
  });
  it('frases dos dois lados', () => {
    const base = { target_removed: false };
    expect(
      likeContextSummary({ ...base, from_me: false, target_kind: 'foto' }, 'Bia', {
        photoNumber: 1,
      }),
    ).toBe('Bia curtiu sua foto 1');
    expect(
      likeContextSummary({ ...base, from_me: true, target_kind: 'resposta' }, 'Bia', {
        prompt: 'P:',
      }),
    ).toBe('Você curtiu a resposta “P:” de Bia');
    expect(likeContextSummary({ ...base, from_me: true, target_kind: 'foto' }, 'Bia', {})).toBe(
      'Você curtiu uma foto de Bia',
    );
    expect(
      likeContextSummary(
        { from_me: false, target_kind: 'resposta', target_removed: true },
        'Bia',
        {},
      ),
    ).toBe('Bia curtiu algo que não está mais no seu perfil');
  });
});

describe('visibleGame (M11-J §8.3-1): segunda tranca contra vazamento', () => {
  const base = {
    game_id: 'g1',
    question_key: 'k',
    question: 'Q?',
    sent_by_me: true,
    my_answer: 'minha',
    pending_for_me: false,
    created_at: '2026-12-22T12:00:00Z',
    expires_at: '2026-12-29T12:00:00Z',
  };

  it('sem revealed_at, a resposta do outro é descartada e o jogo não conta como revelado', () => {
    const v = visibleGame({
      ...base,
      status: 'revelada',
      other_answer: 'vazou',
      revealed_at: null,
    });
    expect(v.other_answer).toBeNull();
    expect(v.status).toBe('aguardando');
  });

  it('aguardando com other_answer (linha maliciosa): descartada', () => {
    const v = visibleGame({
      ...base,
      status: 'aguardando',
      other_answer: 'vazou',
      revealed_at: null,
    });
    expect(v.other_answer).toBeNull();
  });

  it('revelada de verdade: mantém as duas respostas', () => {
    const v = visibleGame({
      ...base,
      status: 'revelada',
      other_answer: 'dela',
      revealed_at: '2026-12-22T13:00:00Z',
    });
    expect(v).toMatchObject({ status: 'revelada', other_answer: 'dela' });
  });

  it('expirada nunca mostra a resposta do outro e campos extras saem', () => {
    const v = visibleGame({
      ...base,
      status: 'expirada',
      other_answer: 'vazou',
      revealed_at: null,
      answer_b_pending: true,
    } as never);
    expect(v.other_answer).toBeNull();
    expect('answer_b_pending' in v).toBe(false);
  });
});
