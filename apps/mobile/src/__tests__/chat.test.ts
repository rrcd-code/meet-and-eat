import { mergeMessages, type Message } from '@/lib/chat';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const msg = (id: number, body = `m${id}`): Message => ({
  id,
  match_id: 'x',
  sender_id: 'a',
  body,
  created_at: '2026-12-11T00:00:00Z',
});

describe('mergeMessages', () => {
  it('não duplica mensagens que chegam pela assinatura e pela recarga', () => {
    expect(mergeMessages([msg(1), msg(2)], [msg(2), msg(3)]).map((m) => m.id)).toEqual([1, 2, 3]);
  });
  it('mantém a ordem por id', () => {
    expect(mergeMessages([msg(5)], [msg(2)]).map((m) => m.id)).toEqual([2, 5]);
  });
});
