// Moderação de conteúdo do admin (Marco 9, US-70 parte texto; áudio ADIADO, D-23). Sem dependência do Supabase.
// Fonte da verdade: supabase/migrations/20261223000000_m9a1_profiles_likes.sql e
// 20261223010000_m9a2_icebreaker_game.sql (admin_list_review_queue, admin_moderate_content,
// admin_clear_review, admin_get_profile_content). O painel mostra só o que essas RPCs devolvem.

/** Tipos aceitos por admin_moderate_content (exceto 'jogo', jogo inteiro: sem id na cópia da denúncia). */
export type ContentKind = 'resposta' | 'profissao' | 'bio' | 'comentario' | 'jogo_resposta';

export interface PendingItem {
  kind: ContentKind;
  /** resposta/comentário/jogo: id do item; profissão/bio: id da conta. */
  id: string;
  /** Autor do conteúdo (para 'jogo_resposta' é o p_author). */
  user_id: string;
  text: string | null;
  created_at: string | null;
}

export interface UserInReview {
  user_id: string;
  last_hide_at: string;
  review_until: string;
}

export interface ReviewQueue {
  pending: PendingItem[];
  users_in_review: UserInReview[];
}

export interface ContentState {
  text: string | null;
  hidden: boolean;
  hidden_note: string | null;
}

export interface ProfileContent {
  user_id: string;
  prompts: {
    id: string;
    prompt: string;
    kind: string;
    answer: string | null;
    hidden: boolean;
    hidden_note: string | null;
  }[];
  bio: ContentState | null;
  profession: ContentState | null;
  comments_sent: {
    id: string;
    comment: string;
    target_kind: string;
    hidden: boolean;
    hidden_note: string | null;
    created_at: string;
  }[];
}

/** Alvo de uma ação: o que vai para admin_moderate_content. */
export interface ModerationTarget {
  kind: ContentKind;
  id: string;
  author?: string;
}

export const KIND_LABEL: Record<ContentKind, string> = {
  resposta: 'Resposta do perfil',
  profissao: 'Profissão',
  bio: 'Bio',
  comentario: 'Comentário da curtida',
  jogo_resposta: 'Resposta do jogo',
};

export const kindLabel = (k: string) => KIND_LABEL[k as ContentKind] ?? 'Conteúdo';

const TARGET_LABEL: Record<string, string> = {
  foto: 'foto',
  resposta: 'resposta',
  audio: 'áudio',
};

export const commentTargetLabel = (v: string) => TARGET_LABEL[v] ?? v;

/** Alvo da ação para um item pendente da fila. */
export function targetFor(item: PendingItem): ModerationTarget {
  return item.kind === 'jogo_resposta'
    ? { kind: item.kind, id: item.id, author: item.user_id }
    : { kind: item.kind, id: item.id };
}

/** Chave estável do item (a mesma resposta do jogo pode ter as duas pessoas pendentes). */
export const pendingKey = (item: PendingItem) => `${item.kind}:${item.id}:${item.user_id}`;

/** Identificador curto para exibir (a RPC não devolve nome; o id completo fica no title/aria). */
export const shortId = (id: string) => (id.length > 8 ? `…${id.slice(-8)}` : id);

const DAY_MS = 24 * 60 * 60 * 1000;

/** Dias restantes de revisão, arredondado para cima (0 quando já venceu). */
export function daysRemaining(reviewUntil: string, now: Date): number {
  const diff = new Date(reviewUntil).getTime() - now.getTime();
  if (!Number.isFinite(diff) || diff <= 0) return 0;
  return Math.ceil(diff / DAY_MS);
}

export function daysRemainingLabel(days: number): string {
  if (days <= 0) return 'Encerra hoje';
  return days === 1 ? '1 dia' : `${days} dias`;
}

export const PAGE_SIZE = 20;

export interface Page<T> {
  items: T[];
  page: number;
  pages: number;
  total: number;
}

/** Paginação no cliente (as RPCs devolvem a lista inteira). Página fora do intervalo vai para a última. */
export function paginate<T>(list: T[], page: number, size = PAGE_SIZE): Page<T> {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return {
    items: list.slice((current - 1) * size, current * size),
    page: current,
    pages,
    total: list.length,
  };
}

/** Normaliza a resposta da RPC (listas ausentes viram vazias). */
export function normalizeQueue(data: unknown): ReviewQueue {
  const d = (data ?? {}) as Partial<ReviewQueue>;
  return {
    pending: Array.isArray(d.pending) ? d.pending : [],
    users_in_review: Array.isArray(d.users_in_review) ? d.users_in_review : [],
  };
}

export function normalizeContent(data: unknown, userId: string): ProfileContent {
  const d = (data ?? {}) as Partial<ProfileContent>;
  return {
    user_id: d.user_id ?? userId,
    prompts: Array.isArray(d.prompts) ? d.prompts : [],
    bio: d.bio ?? null,
    profession: d.profession ?? null,
    comments_sent: Array.isArray(d.comments_sent) ? d.comments_sent : [],
  };
}
