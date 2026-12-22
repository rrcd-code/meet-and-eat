// Surpresa no painel (M8-C painel, D-18 US-45/46/48/49, D19-03, M8C-03/10). Tipos, textos, erros e prazos.
// Sem Supabase (testável isolado). Fonte da verdade: supabase/migrations/20261222020000_m8c_surprise.sql e
// 20261222030000_m8c_panel_followups.sql. O servidor decide tudo; aqui só a interface.

import type { PanelRole } from './menu-view';

/** Status efetivo devolvido por `restaurant_list_surprises` (só surpresas já aceitas pelo convidado). */
export type SurpriseStatus =
  | 'aguardando_convidado'
  | 'ajuste_necessario'
  | 'aguardando_restaurante'
  | 'confirmada'
  | 'realizada'
  | 'recusada_convidado'
  | 'recusada_restaurante'
  | 'cancelada'
  | 'revogada'
  | 'expirada';

/**
 * Linha de `restaurant_list_surprises`. Por contrato NÃO traz nome nem id de usuário (US-46): o destinatário é
 * só `titular`/`acompanhante`. Tipo, item, observações e limites vêm nulos fora de aguardando/confirmada/realizada.
 */
export interface RestaurantSurprise {
  surprise_id: string;
  request_id: string;
  recipient: 'titular' | 'acompanhante';
  recipient_label: string;
  status: SurpriseStatus;
  surprise_type: string | null;
  menu_item_id: string | null;
  menu_item_name: string | null;
  creator_note: string | null;
  invitee_limits: string[] | null;
  invitee_note: string | null;
  starts_at: string;
  decline_reason: string | null;
  decline_text: string | null;
  decided_at: string | null;
  can_decide: boolean;
  updated_at: string;
  /** D20-04: 1 ou 2 (nova ideia depois da recusa do restaurante). Opcional para respostas antigas. */
  attempt?: number | null;
  /** D20-06: prazo do restaurante calculado no servidor (horário − `restaurant_min_hours_before`). */
  decide_until?: string | null;
  /** D20-03/07: o prato escolhido ficou esgotado, oculto ou foi excluído (sem nome). Null sem prato. */
  menu_item_unavailable?: boolean | null;
}

/** Visão do admin (`admin_get_surprise`, auditada). Os ids de usuário que a RPC devolve nunca são exibidos. */
export interface AdminSurprise {
  surprise_id: string;
  status: SurpriseStatus;
  type: string;
  menu_item_id: string | null;
  creator_note: string | null;
  creator_note_hidden: boolean;
  invitee_limits: string[];
  invitee_note: string | null;
  invitee_note_hidden: boolean;
  decline_reason: string | null;
  decline_text: string | null;
  decline_text_hidden: boolean;
  starts_at: string;
  history: { from: string | null; to: string; actor: string; reason: string | null; at: string }[];
  attempt?: number | null;
  menu_item_unavailable?: boolean | null;
}

/** Cópia guardada na denúncia (`admin_get_report_surprise`, auditada). */
export interface ReportSurpriseSnapshot {
  surprise_id: string | null;
  captured_at: string;
  reporter_role: 'criador' | 'convidado';
  status: string;
  type: string;
  creator_note: string | null;
  invitee_limits: string[];
  invitee_note: string | null;
  menu_item_name: string | null;
  decline_reason: string | null;
  decline_text: string | null;
  starts_at: string;
}

export type NoteField = 'criador' | 'convidado' | 'restaurante';

// ---------------------------------------------------------------------------
// Rótulos (listas fechadas M8C-02; textos PROPOSTA)
// ---------------------------------------------------------------------------
export const TYPE_LABEL: Record<string, string> = {
  comida_especifica: 'Comida específica',
  aniversario: 'Aniversário',
  pedido_de_namoro: 'Pedido de namoro',
  musica: 'Música',
  decoracao: 'Decoração',
  outro: 'Outro',
};

export const LIMIT_LABEL: Record<string, string> = {
  sem_musica_ao_vivo: 'Sem música ao vivo',
  nada_em_publico: 'Nada em público (sem plateia nem anúncio no salão)',
  sem_fotos_ou_video: 'Sem fotos ou vídeo',
  sem_alcool: 'Sem álcool',
  sem_decoracao_chamativa: 'Sem decoração chamativa',
};

export const STATUS_LABEL: Record<SurpriseStatus, string> = {
  aguardando_convidado: 'Aguardando o convidado',
  ajuste_necessario: 'Em ajuste',
  aguardando_restaurante: 'Aguardando sua decisão',
  confirmada: 'Confirmada',
  realizada: 'Realizada',
  recusada_convidado: 'Não aceita',
  recusada_restaurante: 'Recusada pelo restaurante',
  cancelada: 'Cancelada',
  revogada: 'Cancelada pelo convidado',
  expirada: 'Expirada',
};

/** Motivos fechados de recusa/cancelamento do restaurante (`surprise_decline_reason`). */
export const DECLINE_REASONS: { value: string; label: string }[] = [
  { value: 'nao_oferecemos', label: 'Não oferecemos este tipo de surpresa' },
  { value: 'sem_estrutura_no_horario', label: 'Sem estrutura no horário' },
  { value: 'item_indisponivel', label: 'Item indisponível' },
  { value: 'outro', label: 'Outro motivo' },
];

const ACTOR_LABEL: Record<string, string> = {
  criador: 'Quem preparou',
  convidado: 'Convidado',
  restaurante: 'Restaurante',
  sistema: 'Sistema',
  admin: 'Admin',
};

export const NOTE_FIELD_LABEL: Record<NoteField, string> = {
  criador: 'Observação de quem preparou',
  convidado: 'Observação do convidado',
  restaurante: 'Texto do restaurante',
};

export const typeLabel = (v: string | null) => (v ? (TYPE_LABEL[v] ?? v) : '—');
export const limitLabel = (v: string) => LIMIT_LABEL[v] ?? v;
export const statusLabel = (v: string) => STATUS_LABEL[v as SurpriseStatus] ?? v;
export const actorLabel = (v: string) => ACTOR_LABEL[v] ?? v;
export const reasonLabel = (v: string | null) =>
  v ? (DECLINE_REASONS.find((r) => r.value === v)?.label ?? v) : '';

/** O restaurante só recebe o rótulo calculado no servidor; nunca o nome (US-46). */
export function recipientText(s: Pick<RestaurantSurprise, 'recipient'>): string {
  return s.recipient === 'titular'
    ? 'Surpresa para o titular da reserva'
    : 'Surpresa para o acompanhante';
}

// ---------------------------------------------------------------------------
// Papéis e prazos
// ---------------------------------------------------------------------------
export const DECLINE_TEXT_MAX = 200;
export const ADMIN_NOTE_MAX = 500;
/**
 * Reserva só para respostas antigas sem `decide_until` (QA PR #36 P3-2): o prazo exibido vem do servidor
 * (D20-06). Espelho do padrão `restaurant_min_hours_before` (PROPOSTA OQ-D18-05: 3 h).
 */
export const RESTAURANT_DECIDE_HOURS_FALLBACK = 3;
const HOUR_MS = 3_600_000;

/** Dono e gerente decidem e cancelam; funcionário e admin só leem pelo painel (D19-03, M8C-10). */
export function canActOnSurprise(role: PanelRole | null): boolean {
  return role === 'dono' || role === 'gerente';
}

/** "Decidir até": `decide_until` do servidor; sem ele (resposta antiga), horário − 3 h. */
export function decideDeadline(s: Pick<RestaurantSurprise, 'starts_at' | 'decide_until'>): Date {
  if (s.decide_until) return new Date(s.decide_until);
  return new Date(new Date(s.starts_at).getTime() - RESTAURANT_DECIDE_HOURS_FALLBACK * HOUR_MS);
}

/** Texto do prato no card: nome e aviso, ou só o aviso quando o item foi excluído (sem nome). */
export function menuItemText(
  s: Pick<RestaurantSurprise, 'menu_item_name' | 'menu_item_unavailable'>,
): { name: string | null; unavailable: boolean } | null {
  const unavailable = s.menu_item_unavailable === true;
  if (!s.menu_item_name && !unavailable) return null;
  return { name: s.menu_item_name, unavailable };
}

/**
 * Surpresa que vale para o pedido (QA PR #36 P3-1): a tentativa mais nova (`attempt`), depois a atualização
 * mais recente. A tentativa recusada continua na lista de surpresas, mas não manda na marca do pedido.
 */
export function latestSurpriseFor(
  list: readonly RestaurantSurprise[],
  requestId: string,
): RestaurantSurprise | null {
  let best: RestaurantSurprise | null = null;
  for (const s of list) {
    if (s.request_id !== requestId) continue;
    if (!best) {
      best = s;
      continue;
    }
    const a = s.attempt ?? 1;
    const b = best.attempt ?? 1;
    if (a > b || (a === b && Date.parse(s.updated_at) > Date.parse(best.updated_at))) best = s;
  }
  return best;
}

/** Aceitar/recusar: a RPC já diz se pode (`can_decide`); só esconde os botões quando o prazo exibido passou. */
export function showDecision(s: RestaurantSurprise, role: PanelRole | null, now = Date.now()) {
  return (
    canActOnSurprise(role) &&
    s.can_decide &&
    s.status === 'aguardando_restaurante' &&
    decideDeadline(s).getTime() > now
  );
}

/** Cancelar pelo restaurante: só confirmada e antes do horário (restaurant_cancel_surprise). */
export function showRestaurantCancel(
  s: RestaurantSurprise,
  role: PanelRole | null,
  now = Date.now(),
) {
  return (
    canActOnSurprise(role) && s.status === 'confirmada' && new Date(s.starts_at).getTime() > now
  );
}

const OPEN: SurpriseStatus[] = [
  'aguardando_convidado',
  'ajuste_necessario',
  'aguardando_restaurante',
  'confirmada',
];
export const isOpenStatus = (s: string) => OPEN.includes(s as SurpriseStatus);

export function pendingCount(list: RestaurantSurprise[]): number {
  return list.filter((s) => s.status === 'aguardando_restaurante').length;
}

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Recife',
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export const formatDateTime = (d: string | Date) =>
  dateTimeFormat.format(typeof d === 'string' ? new Date(d) : d);

// ---------------------------------------------------------------------------
// Erros (P0001: a mensagem é o código). Textos neutros: não revelam estado interno nem pessoas.
// ---------------------------------------------------------------------------
export const SURPRISE_ERROR_TEXT: Record<string, string> = {
  surprise_unavailable:
    'Esta surpresa não pode mais ser alterada por aqui (o prazo passou ou ela mudou). A lista foi atualizada.',
  not_allowed: 'Seu papel neste restaurante não permite esta ação. A lista foi atualizada.',
  invalid_reason: 'Escolha um motivo da lista.',
  note_too_long: `O texto pode ter no máximo ${DECLINE_TEXT_MAX} caracteres.`,
  note_not_allowed:
    'O texto não pode ter contato, links, @, e-mails ou telefones. Reescreva sem esses dados.',
  invalid_note: 'Escreva uma nota de até 500 caracteres.',
  invalid_value: 'Valor inválido. Recarregue a página.',
  report_unavailable: 'Esta denúncia não tem cópia de surpresa.',
  'invalid input': 'Dados inválidos. Recarregue a página.',
  'not authenticated': 'Sua sessão expirou. Entre novamente.',
};

export const SURPRISE_GENERIC_ERROR =
  'Não foi possível concluir. Verifique a conexão e tente novamente.';

export class SurpriseError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(SURPRISE_ERROR_TEXT[code] ?? SURPRISE_GENERIC_ERROR);
    this.name = 'SurpriseError';
    this.code = code;
  }
}

export function surpriseErrorMessage(error: unknown): string {
  if (error instanceof SurpriseError) return error.message;
  const code =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  return SURPRISE_ERROR_TEXT[code] ?? SURPRISE_GENERIC_ERROR;
}
