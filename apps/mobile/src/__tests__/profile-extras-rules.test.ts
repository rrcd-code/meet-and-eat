import {
  BIO_MAX,
  bioText,
  bioValid,
  LIMIT_REACHED_TEXT,
  LIMIT_REACHED_TITLE,
  availablePrompts,
  canDeletePrompt,
  consumeLike,
  detailChips,
  errorMessage,
  formatHeight,
  hasRequiredPrompt,
  heightValid,
  isDailyLimit,
  isUnavailable,
  moveItem,
  parseHeight,
  professionValid,
  promptAnswerError,
  UNAVAILABLE_MESSAGE,
} from '@/lib/profile-extras-rules';
import { draftErrors, detailsPayload, draftFromDetails } from '@/ui/DetailsForm';

// Fixtures sintéticas (regra 9): ids e textos fictícios.
const biz = (message: string) => ({ message, code: 'P0001' });

describe('Respostas do perfil (US-52)', () => {
  it('valida pergunta escolhida e 2–200 caracteres após aparar', () => {
    expect(promptAnswerError({ promptKey: null, answer: 'Tapioca' })).toBe('Escolha uma pergunta.');
    expect(promptAnswerError({ promptKey: 'k', answer: '  a  ' })).toMatch(/pelo menos 2/);
    expect(promptAnswerError({ promptKey: 'k', answer: 'x'.repeat(201) })).toMatch(/máximo 200/);
    expect(promptAnswerError({ promptKey: 'k', answer: `  ${'x'.repeat(200)}  ` })).toBeNull();
    expect(promptAnswerError({ promptKey: 'k', answer: 'ok' })).toBeNull();
  });

  it('não oferece pergunta já respondida, exceto a que está em edição', () => {
    const catalog = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
    const answered = [
      { id: '1', prompt_key: 'a' },
      { id: '2', prompt_key: 'b' },
    ];
    expect(availablePrompts(catalog, answered, null).map((c) => c.key)).toEqual(['c']);
    expect(availablePrompts(catalog, answered, '2').map((c) => c.key)).toEqual(['b', 'c']);
  });

  it('exige ao menos 1 em texto e não deixa excluir a última', () => {
    expect(hasRequiredPrompt([])).toBe(false);
    expect(hasRequiredPrompt([{ kind: 'texto' }])).toBe(true);
    const one = [{ id: '1', kind: 'texto' }];
    expect(canDeletePrompt(one, '1')).toBe(false);
    expect(canDeletePrompt([...one, { id: '2', kind: 'texto' }], '1')).toBe(true);
  });

  it('reordena sem perder itens', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
});

describe('Campos do perfil (US-56..US-60)', () => {
  it('altura em cm, 120–230', () => {
    expect(parseHeight('')).toBeNull();
    expect(parseHeight('172')).toBe(172);
    expect(parseHeight('1,72')).toBeNaN();
    expect(heightValid(119)).toBe(false);
    expect(heightValid(230)).toBe(true);
    expect(formatHeight(172)).toBe('1,72 m');
  });

  it('profissão vazia ou 2–40 caracteres', () => {
    expect(professionValid('')).toBe(true);
    expect(professionValid('a')).toBe(false);
    expect(professionValid('Chef')).toBe(true);
    expect(professionValid('x'.repeat(41))).toBe(false);
  });

  it('chips só com o que chegou do servidor, na ordem fixa', () => {
    expect(
      detailChips({
        education: 'superior',
        drinking: 'as_vezes',
        height_cm: 165,
        has_children: 'nao',
        children_plans: 'aberto',
        profession: 'Confeiteira',
      }).map((c) => c.label),
    ).toEqual([
      'Bebida: às vezes',
      '1,65 m',
      'Não tem filhos',
      'Aberto(a) a ter filhos',
      'Confeiteira',
      'Superior completo',
    ]);
    expect(detailChips({})).toEqual([]);
    expect(detailChips(null)).toEqual([]);
  });

  it('payload: todas as chaves (vazio = null) e só campos preenchidos como ocultos', () => {
    const draft = draftFromDetails({ smoking: 'nunca', profession: 'Chef' }, ['smoking', 'sign']);
    const { details, hidden } = detailsPayload({
      ...draft,
      heightText: '180',
      profession: '  Chef  de cozinha ',
    });
    expect(details).toEqual({
      drinking: null,
      smoking: 'nunca',
      exercise: null,
      sign: null,
      has_children: null,
      children_plans: null,
      education: null,
      height_cm: 180,
      profession: 'Chef de cozinha',
    });
    expect(hidden).toEqual(['smoking']); // signo vazio não vai como oculto
  });

  it('erros locais de altura e profissão', () => {
    const d = draftFromDetails({}, []);
    expect(draftErrors({ ...d, heightText: '99' }).height_cm).toMatch(/120 a 230/);
    expect(draftErrors({ ...d, profession: 'x' }).profession).toMatch(/2 a 40/);
    expect(draftErrors(d)).toEqual({});
  });
});

describe('Limite diário (US-63)', () => {
  const q = { limit: 25, used: 24, remaining: 1, resets_at: '2026-12-24T03:00:00Z' };
  it('consumo local (só para o estado de limite; o número nunca vai para a tela, D-34)', () => {
    const after = consumeLike(q);
    expect(after).toMatchObject({ used: 25, remaining: 0 });
    expect(consumeLike(after)).toMatchObject({ used: 25, remaining: 0 });
  });

  it('D-34: aviso de limite neutro, sem número', () => {
    expect(LIMIT_REACHED_TITLE).toBe('Você chegou ao limite de curtidas por hoje.');
    expect(`${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}`).not.toMatch(/\d/);
    expect(errorMessage({ message: 'daily_like_limit' }, 'x')).not.toMatch(/\d/);
  });
});

describe('Descrição pessoal (D-34)', () => {
  it('normaliza espaços como o servidor e trata vazia como sem bio', () => {
    expect(bioText('  Oi,   tudo\n bem? ')).toBe('Oi, tudo bem?');
    expect(bioText('   ')).toBeNull();
    expect(bioText(null)).toBeNull();
  });

  it('até 500 caracteres (contados depois de normalizar)', () => {
    expect(BIO_MAX).toBe(500);
    expect(bioValid('a'.repeat(500))).toBe(true);
    expect(bioValid('a'.repeat(501))).toBe(false);
    expect(bioValid(`${'a'.repeat(499)}     `)).toBe(true);
  });
});

describe('Erros do servidor em pt-BR, neutros', () => {
  it('elegibilidade: uma única mensagem para qualquer recusa', () => {
    const neutral = [
      { message: 'target not available', code: '42501' },
      biz('profile_unavailable'),
      { message: 'already interacted', code: '23505' },
    ];
    for (const e of neutral) {
      expect(errorMessage(e, 'x')).toBe(UNAVAILABLE_MESSAGE);
      expect(isUnavailable(e)).toBe(true);
    }
    // a mensagem não menciona amizade, distância, bloqueio nem moderação
    expect(UNAVAILABLE_MESSAGE).not.toMatch(/amizade|dist|raio|bloque|moder|denúnc/i);
  });

  it('traduz os códigos do M9-A1 e cai no padrão para o resto', () => {
    expect(errorMessage(biz('prompt_limit'), 'x')).toMatch(/3 respostas/);
    expect(errorMessage(biz('prompt_duplicate'), 'x')).toMatch(/já respondeu/);
    expect(errorMessage(biz('answer_not_allowed'), 'x')).toMatch(/contatos, links/);
    expect(errorMessage(biz('comment_invalid'), 'x')).toMatch(/140/);
    expect(errorMessage(biz('height_invalid'), 'x')).toMatch(/120 a 230/);
    expect(errorMessage({ message: 'rate limit', code: '53400' }, 'x')).toMatch(/Calma/);
    expect(isDailyLimit(biz('daily_like_limit'))).toBe(true);
    expect(errorMessage(new Error('duplicate key value violates…'), 'Padrão')).toBe('Padrão');
    expect(errorMessage(null, 'Padrão')).toBe('Padrão');
  });
});
