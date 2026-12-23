// Tipos, textos e formatação do painel de reservas. Sem dependência do Supabase (testável isolado).

export type RequestStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

/** Só as colunas do contrato (US-23): nada de ids de usuários, chat, fotos ou preferências. */
export interface OperatorRestaurant {
  restaurant_id: string;
  name: string;
  /** Papel de quem está logado (Marco 8-A): dono | gerente | funcionario | admin. */
  member_role?: 'dono' | 'gerente' | 'funcionario' | 'admin';
  /** M10-A: capa (bucket restaurant-covers); oculta pelo admin = null com cover_hidden e motivo. */
  cover_path?: string | null;
  cover_hidden?: boolean;
  cover_hidden_reason?: string | null;
}

export interface RestaurantRequest {
  request_id: string;
  contact_first_name: string;
  party_size: number;
  starts_at: string;
  status: RequestStatus;
  decline_reason: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface HistoryEntry {
  from_status: RequestStatus | null;
  to_status: RequestStatus;
  actor: string;
  at: string;
}

export const DECLINE_REASON_MAX = 200;
export const REFRESH_MS = 30_000;
export const TIME_ZONE = 'America/Recife';

export const STATUS_LABEL: Record<RequestStatus, string> = {
  pending: 'Pendente',
  confirmed: 'Confirmada',
  declined: 'Recusada',
  cancelled: 'Cancelada',
};

export type StatusFilter = RequestStatus | 'all';

export const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'pending', label: 'Pendentes' },
  { value: 'confirmed', label: 'Confirmadas' },
  { value: 'declined', label: 'Recusadas' },
  { value: 'cancelled', label: 'Canceladas' },
  { value: 'all', label: 'Todas' },
];

const ACTOR_LABEL: Record<string, string> = {
  cliente: 'Cliente',
  sistema: 'Sistema',
  restaurante: 'Restaurante',
};

export function actorLabel(actor: string): string {
  return ACTOR_LABEL[actor] ?? actor;
}

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** Pendente cujo horário já passou: não pode mais ser decidido (M4-05). */
export function isPastPending(request: RestaurantRequest, now: number = Date.now()): boolean {
  return request.status === 'pending' && new Date(request.starts_at).getTime() <= now;
}

export function canDecide(request: RestaurantRequest, now: number = Date.now()): boolean {
  return request.status === 'pending' && !isPastPending(request, now);
}

const ERROR_TEXT: Record<string, string> = {
  reservation_unavailable:
    'Este pedido não pode mais ser decidido: ele já foi decidido, cancelado ou o horário passou.',
  not_allowed: 'Sua conta não tem acesso a este restaurante.',
  'reason too long': `O motivo pode ter no máximo ${DECLINE_REASON_MAX} caracteres.`,
  'not authenticated': 'Sua sessão expirou. Entre novamente.',
};

export const GENERIC_ERROR = 'Não foi possível concluir. Verifique a conexão e tente novamente.';

/** Erro com texto em português pronto para mostrar; `code` guarda o código do banco. */
export class ReservationError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(ERROR_TEXT[code] ?? GENERIC_ERROR);
    this.name = 'ReservationError';
    this.code = code;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ReservationError) return error.message;
  const code =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  return ERROR_TEXT[code] ?? GENERIC_ERROR;
}
