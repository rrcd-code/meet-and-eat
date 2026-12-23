import type { Message } from '@/lib/chat';
import {
  chatItems,
  clockTime,
  dayLabel,
  firstName,
  icebreakerChips,
  listTime,
  previewText,
  readMarkFor,
  splitMatches,
  unreadA11y,
  unreadBadge,
} from '@/lib/chat-format';
import type { MatchSummary } from '@/lib/discovery';
import type { Game } from '@/lib/game-rules';

// Horários em UTC; Recife = UTC-3. "Agora" = 22/12/2026 (ter) 15:00 em Recife.
const NOW = new Date('2026-12-22T18:00:00Z');

const msg = (id: number, sender: string | null, at: string, body = `m${id}`): Message => ({
  id,
  match_id: 'm1',
  sender_id: sender,
  body,
  created_at: at,
});

const match = (id: string, created = '2026-12-20T12:00:00Z'): MatchSummary => ({
  match_id: id,
  other_id: `o-${id}`,
  display_name: `Pessoa ${id}`,
  photo_path: null,
  created_at: created,
});

describe('horas no fuso de Recife', () => {
  it('clockTime converte UTC para Recife', () => {
    expect(clockTime('2026-12-22T17:05:00Z')).toBe('14:05');
  });

  it('listTime: hoje mostra a hora; ontem; dia da semana até 6 dias; depois a data', () => {
    expect(listTime('2026-12-22T12:00:00Z', NOW)).toBe('09:00');
    expect(listTime('2026-12-21T12:00:00Z', NOW)).toBe('ontem');
    expect(listTime('2026-12-18T12:00:00Z', NOW)).toBe('sex');
    expect(listTime('2026-12-10T12:00:00Z', NOW)).toBe('10/12');
  });

  it('a virada do dia segue Recife, não UTC (01:00 UTC = 22:00 do dia anterior)', () => {
    expect(listTime('2026-12-22T01:00:00Z', NOW)).toBe('ontem');
    expect(dayLabel('2026-12-22T02:59:00Z', NOW)).toBe('Ontem');
    expect(dayLabel('2026-12-22T03:00:00Z', NOW)).toBe('Hoje');
  });

  it('dayLabel usa o nome completo do dia e a data completa depois de uma semana', () => {
    expect(dayLabel('2026-12-19T12:00:00Z', NOW)).toBe('Sábado');
    expect(dayLabel('2026-12-01T12:00:00Z', NOW)).toBe('01/12/2026');
  });
});

describe('chatItems', () => {
  it('insere separador por dia e marca o fim de cada sequência do mesmo remetente', () => {
    const items = chatItems(
      [
        msg(1, 'eu', '2026-12-21T12:00:00Z'),
        msg(2, 'eu', '2026-12-21T12:01:00Z'),
        msg(3, 'ela', '2026-12-21T12:02:00Z'),
        msg(4, 'ela', '2026-12-22T12:00:00Z'),
      ],
      'eu',
      NOW,
    );
    expect(
      items.map((i) =>
        i.kind === 'message'
          ? `${i.key}:${i.mine}:${i.lastOfGroup}`
          : i.kind === 'day'
            ? i.label
            : i.key,
      ),
    ).toEqual(['Ontem', '1:true:false', '2:true:true', '3:false:true', 'Hoje', '4:false:true']);
  });

  it('sem sessão nenhuma mensagem é "minha"; mensagem de sistema (sender null) também não', () => {
    const items = chatItems([msg(1, null, '2026-12-22T12:00:00Z')], undefined, NOW);
    expect(items[1]).toMatchObject({ kind: 'message', mine: false });
  });

  it('lista vazia não gera separador', () => {
    expect(chatItems([], 'eu', NOW)).toEqual([]);
  });
});

const gameAt = (id: string, at: string, over: Partial<Game> = {}): Game => ({
  game_id: id,
  question_key: `k-${id}`,
  question: `Pergunta ${id}`,
  sent_by_me: false,
  status: 'aguardando',
  my_answer: null,
  other_answer: null,
  pending_for_me: true,
  created_at: at,
  expires_at: '2026-12-29T12:00:00Z',
  revealed_at: null,
  ...over,
});
const keys = (items: ReturnType<typeof chatItems>) =>
  items.map((i) => (i.kind === 'day' ? `[${i.label}]` : i.key));

describe('chatItems com jogos (M11-J, US-89 e D-28)', () => {
  it('mensagem, jogo, mensagem: intercalados pelo created_at', () => {
    const items = chatItems(
      [msg(1, 'ela', '2026-12-22T12:00:00Z'), msg(2, 'eu', '2026-12-22T12:10:00Z')],
      'eu',
      NOW,
      [gameAt('g1', '2026-12-22T12:05:00Z')],
    );
    expect(keys(items)).toEqual(['[Hoje]', '1', 'game-g1', '2']);
  });

  it('o jogo recebe separador de dia como as mensagens', () => {
    const items = chatItems([msg(1, 'ela', '2026-12-22T12:00:00Z')], 'eu', NOW, [
      gameAt('g1', '2026-12-21T12:00:00Z'),
    ]);
    expect(keys(items)).toEqual(['[Ontem]', 'game-g1', '[Hoje]', '1']);
  });

  it('a revelação não move o card (D-28): a posição é do created_at, não do revealed_at', () => {
    const msgs = [msg(1, 'ela', '2026-12-22T12:00:00Z'), msg(2, 'eu', '2026-12-22T12:10:00Z')];
    const open = chatItems(msgs, 'eu', NOW, [gameAt('g1', '2026-12-22T12:05:00Z')]);
    const revealed = chatItems(msgs, 'eu', NOW, [
      gameAt('g1', '2026-12-22T12:05:00Z', {
        status: 'revelada',
        my_answer: 'a',
        other_answer: 'b',
        pending_for_me: false,
        revealed_at: '2026-12-22T17:00:00Z',
      }),
    ]);
    expect(keys(revealed)).toEqual(keys(open));
  });

  it('empate no horário: mensagem antes do jogo; entre jogos, pelo id', () => {
    const t = '2026-12-22T12:00:00Z';
    const items = chatItems([msg(7, 'ela', t)], 'eu', NOW, [gameAt('gb', t), gameAt('ga', t)]);
    expect(keys(items)).toEqual(['[Hoje]', '7', 'game-ga', 'game-gb']);
  });

  it('empate no mesmo instante: a mensagem vem antes mesmo se o id do jogo "ganharia" (QA #54)', () => {
    const t = '2026-12-22T12:00:00Z';
    // uuid que começa com zeros: pelo id puro ("00000000-" < "000…07") o jogo viria antes
    const items = chatItems([msg(7, 'ela', t)], 'eu', NOW, [
      gameAt('00000000-0000-4000-8000-000000000001', t),
    ]);
    expect(keys(items)).toEqual(['[Hoje]', '7', 'game-00000000-0000-4000-8000-000000000001']);
  });

  it('jogo repetido na recarga (sinal duas vezes) vira um card só, com a versão mais nova', () => {
    const items = chatItems([], 'eu', NOW, [
      gameAt('g1', '2026-12-22T12:00:00Z'),
      gameAt('g1', '2026-12-22T12:00:00Z', { my_answer: 'nova', pending_for_me: false }),
    ]);
    expect(keys(items)).toEqual(['[Hoje]', 'game-g1']);
    expect(items[1]).toMatchObject({ kind: 'game', game: { my_answer: 'nova' } });
  });

  it('um card no meio encerra a sequência: a mensagem antes dele mostra a hora', () => {
    const items = chatItems(
      [msg(1, 'ela', '2026-12-22T12:00:00Z'), msg(2, 'ela', '2026-12-22T12:10:00Z')],
      'eu',
      NOW,
      [gameAt('g1', '2026-12-22T12:05:00Z')],
    );
    expect(items[1]).toMatchObject({ key: '1', lastOfGroup: true });
    expect(items[3]).toMatchObject({ key: '2', lastOfGroup: true });
  });

  it('ids numéricos de mensagem ordenam como número no empate (2 antes de 10)', () => {
    const t = '2026-12-22T12:00:00Z';
    const items = chatItems([msg(10, 'ela', t), msg(2, 'ela', t)], 'eu', NOW);
    expect(keys(items)).toEqual(['[Hoje]', '2', '10']);
  });
});

describe('splitMatches (M10-B: última mensagem do get_my_matches)', () => {
  const withLast = (id: string, at: string, mine = false, created?: string): MatchSummary => ({
    ...match(id, created),
    last_message_at: at,
    last_message_body: `oi ${id}`,
    last_message_mine: mine,
  });

  it('sem mensagens vai para "novos" (mais recente primeiro); com mensagens vira conversa', () => {
    const { fresh, conversations } = splitMatches(
      [
        match('a', '2026-12-01T00:00:00Z'),
        withLast('b', '2026-12-21T12:00:00Z'),
        withLast('c', '2026-12-22T12:00:00Z', true),
        match('d', '2026-12-05T00:00:00Z'),
      ],
      'eu',
    );
    expect(fresh.map((m) => m.match_id)).toEqual(['d', 'a']);
    expect(conversations.map((c) => c.match.match_id)).toEqual(['c', 'b']);
    // "minha" vira remetente = eu (prévia "Você: …"); a outra = id do outro
    expect(previewText(conversations[0]!.last, 'eu')).toBe('Você: oi c');
    expect(previewText(conversations[1]!.last, 'eu')).toBe('oi b');
  });

  it('match sem os campos de última mensagem conta como novo', () => {
    expect(splitMatches([match('z')], 'eu').fresh).toHaveLength(1);
  });
});

describe('não lidas (M10-B)', () => {
  it('unreadBadge/unreadA11y: vazio no zero, singular/plural e teto 99+', () => {
    expect(unreadBadge(0)).toBe('');
    expect(unreadBadge(undefined)).toBe('');
    expect(unreadBadge(3)).toBe('3');
    expect(unreadBadge(99)).toBe('99+');
    expect(unreadA11y(0)).toBe('');
    expect(unreadA11y(1)).toBe('1 mensagem não lida');
    expect(unreadA11y(4)).toBe('4 mensagens não lidas');
    expect(unreadA11y(99)).toBe('Mais de 99 mensagens não lidas');
  });

  it('readMarkFor: só marca se houver mensagem da outra pessoa depois da marca', () => {
    const list = [msg(1, 'outra', NOW.toISOString()), msg(2, 'eu', NOW.toISOString())];
    expect(readMarkFor(list, 'eu', 0)).toBe(2);
    expect(readMarkFor(list, 'eu', 1)).toBeNull(); // depois da marca, só a minha
    expect(readMarkFor([], 'eu', 0)).toBeNull();
    expect(readMarkFor([msg(5, null, NOW.toISOString())], 'eu', 0)).toBeNull(); // conta excluída
  });
});

describe('textos curtos', () => {
  it('previewText prefixa "Você:" para a minha mensagem, junta espaços e corta com reticências', () => {
    expect(previewText(msg(1, 'eu', NOW.toISOString(), 'Oi!\n\nTudo bem?'), 'eu')).toBe(
      'Você: Oi! Tudo bem?',
    );
    expect(previewText(msg(1, 'ela', NOW.toISOString(), 'a'.repeat(80)), 'eu', 10)).toBe(
      `${'a'.repeat(9)}…`,
    );
  });

  it('firstName pega o primeiro nome e tem reserva para nome vazio', () => {
    expect(firstName('  Ana Clara ')).toBe('Ana');
    expect(firstName(null)).toBe('Sem nome');
  });

  it('icebreakerChips prefere os do servidor, sem repetir e com limite; reserva genérica se vazio', () => {
    expect(icebreakerChips(['A?', 'A?', ' B? ', '', 'C?', 'D?', 'E?'])).toEqual([
      'A?',
      'B?',
      'C?',
      'D?',
    ]);
    const fallback = icebreakerChips([]);
    expect(fallback.length).toBeGreaterThan(0);
    // reserva não cita ninguém: nenhum dado pessoal exposto
    fallback.forEach((q) => expect(q).not.toMatch(/Pessoa|@/));
  });
});
