import { supabase } from './supabase';

export interface Message {
  id: number;
  match_id: string;
  sender_id: string | null;
  body: string;
  created_at: string;
}

export const MAX_MESSAGE = 1000;

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export async function loadMessages(matchId: string): Promise<Message[]> {
  return (
    check(
      await supabase
        .from('messages')
        .select('id, match_id, sender_id, body, created_at')
        .eq('match_id', matchId)
        // as 200 mais recentes, exibidas em ordem cronológica
        .order('id', { ascending: false })
        .limit(200),
    ) as Message[]
  ).reverse();
}

export async function sendMessage(matchId: string, body: string): Promise<void> {
  check(await supabase.rpc('send_message', { p_match: matchId, p_body: body }));
}

export async function loadIcebreakers(matchId: string): Promise<string[]> {
  return check(await supabase.rpc('get_icebreakers', { p_match: matchId })) as string[];
}

/** Assina novas mensagens do match. A RLS garante que só participantes recebem. */
export function subscribeMessages(matchId: string, onMessage: (m: Message) => void): () => void {
  const channel = supabase
    .channel(`messages:${matchId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${matchId}` },
      (payload) => onMessage(payload.new as Message),
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}

/** Junta mensagens novas sem duplicar e em ordem. */
export function mergeMessages(
  current: readonly Message[],
  incoming: readonly Message[],
): Message[] {
  const byId = new Map<number, Message>();
  for (const m of current) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) throw error;
  await supabase.auth.signOut();
}
