import type { Message } from '@/lib/chat';
import {
  chatItems,
  clockTime,
  dayLabel,
  firstName,
  icebreakerChips,
  listTime,
  previewText,
  splitMatches,
} from '@/lib/chat-format';
import type { MatchSummary } from '@/lib/discovery';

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
      items.map((i) => (i.kind === 'day' ? i.label : `${i.key}:${i.mine}:${i.lastOfGroup}`)),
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

describe('splitMatches', () => {
  it('sem mensagens vai para "novos" (mais recente primeiro); com mensagens vira conversa', () => {
    const last = new Map<string, Message | null>([
      ['a', null],
      ['b', msg(10, 'x', '2026-12-21T12:00:00Z')],
      ['c', msg(20, 'x', '2026-12-22T12:00:00Z')],
      ['d', null],
    ]);
    const { fresh, conversations } = splitMatches(
      [
        match('a', '2026-12-01T00:00:00Z'),
        match('b'),
        match('c'),
        match('d', '2026-12-05T00:00:00Z'),
      ],
      last,
    );
    expect(fresh.map((m) => m.match_id)).toEqual(['d', 'a']);
    expect(conversations.map((c) => c.match.match_id)).toEqual(['c', 'b']);
  });

  it('match ausente do mapa conta como novo', () => {
    expect(splitMatches([match('z')], new Map()).fresh).toHaveLength(1);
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
