// Tipos, textos, validações e formatação da área admin (Marco 5). Sem dependência do Supabase.
// Fonte da verdade: supabase/migrations/20261212000000_admin_trust.sql (nomes, colunas e códigos de erro).

// ---------------------------------------------------------------------------
// Erros: o banco devolve o código de negócio (P0001) na mensagem; a Edge Function devolve { error: código }.
// ---------------------------------------------------------------------------
export const ADMIN_ERROR_TEXT: Record<string, string> = {
  not_allowed: 'Sua conta não tem permissão para esta ação.',
  'not authenticated': 'Sua sessão expirou. Entre novamente.',
  invalid_status: 'Filtro de status inválido.',
  report_unavailable:
    'Esta denúncia não pode mais ser tratada (já foi tratada, ou a conta denunciada foi excluída, é de menor ou de admin — nesse caso, só arquivar).',
  invalid_action: 'Ação inválida para a denúncia.',
  invalid_note: 'A nota pode ter no máximo 500 caracteres.',
  not_suspended: 'Só contas suspensas podem ser reativadas (banimento não é revertido por aqui).',
  invalid_restaurant:
    'Dados do restaurante inválidos. Confira nome, bairro, endereço, faixa de preço (1 a 4) e coordenadas.',
  restaurant_unavailable: 'Restaurante não encontrado.',
  invalid_hours:
    'Horários inválidos: use intervalos de 30 min, abertura antes do fechamento e sem sobreposição no mesmo dia.',
  user_not_found: 'Nenhuma conta encontrada para este e-mail. Tente convidar novamente.',
  account_in_use:
    'Esta conta já é usada no app como usuário comum. O acesso ao painel precisa de um e-mail dedicado.',
  account_not_eligible:
    'Esta conta não pode receber acesso ao painel (é admin, está suspensa, banida, é de menor ou foi excluída).',
  photo_unavailable: 'A foto já foi removida.',
  invalid_range: 'Período inválido: escolha meses inteiros já encerrados, até 12 meses.',
  invalid_email: 'Informe um e-mail válido.',
  invite_failed: 'Não foi possível enviar o convite. Tente novamente.',
  link_failed: 'O convite foi enviado, mas o vínculo falhou. Tente novamente.',
  invalid_session: 'Sua sessão expirou. Entre novamente.',
  missing_authorization: 'Sua sessão expirou. Entre novamente.',
  // Moderação de conteúdo (Marco 9, M9A1-03)
  content_unavailable:
    'Este conteúdo não está mais disponível para esta ação (foi alterado, removido ou já tratado). Atualize a lista.',
  review_unavailable: 'Esta conta não está mais em revisão.',
  user_unavailable: 'Conta não encontrada.',
};

export const GENERIC_ERROR = 'Não foi possível concluir. Verifique a conexão e tente novamente.';

/** Erro com texto em português pronto para mostrar; `code` guarda o código do servidor. */
export class AdminError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(ADMIN_ERROR_TEXT[code] ?? GENERIC_ERROR);
    this.name = 'AdminError';
    this.code = code;
  }
}

export function adminErrorMessage(error: unknown): string {
  if (error instanceof AdminError) return error.message;
  const code =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  return ADMIN_ERROR_TEXT[code] ?? GENERIC_ERROR;
}

// ---------------------------------------------------------------------------
// Datas (fuso de Recife)
// ---------------------------------------------------------------------------
const TIME_ZONE = 'America/Recife';
const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

// ---------------------------------------------------------------------------
// US-27: denúncias. Quem denunciou NUNCA vem do servidor (M5-06/M5-15).
// ---------------------------------------------------------------------------
export type ReportStatus = 'open' | 'actioned' | 'archived';
export type ReportAction = 'archive' | 'warn' | 'suspend' | 'ban';

export interface ReportRow {
  report_id: string;
  created_at: string;
  category: string;
  context: string;
  status: ReportStatus;
  reported_id: string;
  reported_display_name: string | null;
  reported_status: string | null;
  reports_against_count: number;
  has_evidence: boolean;
}

export interface EvidenceMessage {
  sender: string;
  body: string;
  sent_at: string;
}

export interface ReportDetail extends ReportRow {
  warnings_count: number;
  description: string | null;
  evidence: EvidenceMessage[];
  /** Cópia do perfil no momento da denúncia (contexto `card`, Marco 9). */
  profile_evidence?: ProfileEvidence | null;
  /** Cópia do jogo do match (só o que foi revelado + a resposta de quem denunciou, Marco 9). */
  game_evidence?: GameEvidence[] | null;
}

export interface ProfileEvidence {
  respostas?: { id: string; pergunta: string; texto: string | null; oculta: boolean }[];
  profissao?: string | null;
  bio?: string | null;
  comentario?: { id: string; texto: string; alvo: string; em: string } | null;
}

export interface GameEvidence {
  pergunta: string;
  enviada_por: string;
  revelada: boolean;
  resposta_denunciante: string | null;
  resposta_denunciado: string | null;
  em: string;
}

export const REPORT_FILTERS: { value: ReportStatus; label: string }[] = [
  { value: 'open', label: 'Abertas' },
  { value: 'actioned', label: 'Tratadas' },
  { value: 'archived', label: 'Arquivadas' },
];

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  open: 'Aberta',
  actioned: 'Tratada',
  archived: 'Arquivada',
};

const CATEGORY_LABEL: Record<string, string> = {
  perfil_falso: 'Perfil falso',
  assedio: 'Assédio',
  conteudo_improprio: 'Conteúdo impróprio',
  parece_menor: 'Parece menor de idade',
  aconteceu_no_encontro: 'Aconteceu no encontro',
  golpe: 'Golpe',
  outro: 'Outro',
};

const CONTEXT_LABEL: Record<string, string> = {
  card: 'Cartão da descoberta',
  chat: 'Conversa',
  encontro: 'Encontro',
  surpresa: 'Surpresa',
};

const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  active: 'Ativa',
  pending_onboarding: 'Cadastro incompleto',
  suspended: 'Suspensa',
  banned: 'Banida',
  underage: 'Menor de idade',
  deleted: 'Excluída',
};

const SENDER_LABEL: Record<string, string> = {
  denunciante: 'Denunciante',
  denunciado: 'Denunciado',
  removido: 'Conta removida',
};

export const categoryLabel = (v: string) => CATEGORY_LABEL[v] ?? v;
export const contextLabel = (v: string) => CONTEXT_LABEL[v] ?? v;
export const accountStatusLabel = (v: string | null) =>
  v ? (ACCOUNT_STATUS_LABEL[v] ?? v) : 'Sem perfil';
export const senderLabel = (v: string) => SENDER_LABEL[v] ?? 'Outro participante';

export const NOTE_MAX = 500;

export const ACTION_TEXT: Record<
  ReportAction,
  { label: string; title: string; confirm: string; noteRequired: boolean; warning?: string }
> = {
  archive: {
    label: 'Arquivar',
    title: 'Arquivar denúncia',
    confirm: 'Arquivar',
    noteRequired: false,
  },
  warn: {
    label: 'Advertir',
    title: 'Advertir a conta denunciada',
    confirm: 'Advertir',
    noteRequired: true,
  },
  suspend: {
    label: 'Suspender',
    title: 'Suspender a conta denunciada',
    confirm: 'Suspender',
    noteRequired: true,
    warning: 'A conta deixa de usar o app até ser reativada.',
  },
  ban: {
    label: 'Banir',
    title: 'Banir a conta denunciada',
    confirm: 'Banir',
    noteRequired: true,
    warning: 'Banimento não é revertido pelo painel.',
  },
};

// ---------------------------------------------------------------------------
// US-30: restaurantes e horários
// ---------------------------------------------------------------------------
export interface HoursRange {
  weekday: number;
  opens: string;
  closes: string;
}

export interface AdminRestaurant {
  restaurant_id: string;
  name: string;
  neighborhood: string;
  address: string;
  cuisines: string[];
  price_range: number;
  dietary_options: string[];
  lat: number | null;
  lng: number | null;
  status: 'active' | 'inactive';
  operators_count: number;
  hours: HoursRange[];
  created_at: string;
  updated_at: string;
  /** M10-A: capa atual (null sem capa ou oculta) e motivo da ocultação pelo admin. */
  cover_path?: string | null;
  cover_hidden_reason?: string | null;
}

export interface CatalogItem {
  key: string;
  label: string;
}

export interface RestaurantForm {
  name: string;
  neighborhood: string;
  address: string;
  cuisines: string[];
  price_range: string;
  dietary_options: string[];
  lat: string;
  lng: string;
}

export interface RestaurantData {
  name: string;
  neighborhood: string;
  address: string;
  cuisines: string[];
  price_range: number;
  dietary_options: string[];
  lat: number | null;
  lng: number | null;
}

export const EMPTY_RESTAURANT_FORM: RestaurantForm = {
  name: '',
  neighborhood: '',
  address: '',
  cuisines: [],
  price_range: '2',
  dietary_options: [],
  lat: '',
  lng: '',
};

export function formFromRestaurant(r: AdminRestaurant): RestaurantForm {
  return {
    name: r.name,
    neighborhood: r.neighborhood,
    address: r.address,
    cuisines: [...r.cuisines],
    price_range: String(r.price_range),
    dietary_options: [...r.dietary_options],
    lat: r.lat === null ? '' : String(r.lat),
    lng: r.lng === null ? '' : String(r.lng),
  };
}

export type RestaurantFormErrors = Partial<Record<keyof RestaurantForm, string>>;

function parseCoord(v: string): number | null | 'invalid' {
  const t = v.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^-?\d+(\.\d+)?$/.test(t)) return 'invalid';
  return Number(t);
}

/** Mesmas regras do banco (tabela restaurants + admin_upsert_restaurant). */
export function validateRestaurant(
  form: RestaurantForm,
): { ok: true; data: RestaurantData } | { ok: false; errors: RestaurantFormErrors } {
  const errors: RestaurantFormErrors = {};
  const name = form.name.trim();
  const neighborhood = form.neighborhood.trim();
  const address = form.address.trim();
  if (name.length < 1 || name.length > 80) errors.name = 'Informe o nome (até 80 caracteres).';
  if (neighborhood.length < 1 || neighborhood.length > 80)
    errors.neighborhood = 'Informe o bairro (até 80 caracteres).';
  if (address.length < 1 || address.length > 200)
    errors.address = 'Informe o endereço (até 200 caracteres).';
  const price = Number(form.price_range);
  if (!Number.isInteger(price) || price < 1 || price > 4)
    errors.price_range = 'Faixa de preço de 1 a 4.';
  const lat = parseCoord(form.lat);
  const lng = parseCoord(form.lng);
  if (lat === 'invalid' || (typeof lat === 'number' && (lat < -90 || lat > 90)))
    errors.lat = 'Latitude entre -90 e 90.';
  if (lng === 'invalid' || (typeof lng === 'number' && (lng < -180 || lng > 180)))
    errors.lng = 'Longitude entre -180 e 180.';
  if (!errors.lat && !errors.lng && (lat === null) !== (lng === null))
    errors.lng = 'Informe latitude e longitude juntas, ou deixe as duas em branco.';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      name,
      neighborhood,
      address,
      cuisines: [...new Set(form.cuisines)],
      price_range: price,
      dietary_options: [...new Set(form.dietary_options)],
      lat: lat as number | null,
      lng: lng as number | null,
    },
  };
}

export const WEEKDAYS = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
] as const;

/** Opções de horário (múltiplos de 30 min); "24:00" só vale como fechamento. */
export const OPEN_TIMES: string[] = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, '0');
  return `${h}:${i % 2 ? '30' : '00'}`;
});
export const CLOSE_TIMES: string[] = [...OPEN_TIMES.slice(1), '24:00'];

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

const OPEN_RE = /^([01]\d|2[0-3]):(00|30)$/;
const CLOSE_RE = /^(([01]\d|2[0-3]):(00|30)|24:00)$/;

/** Mesmas regras de admin_set_restaurant_hours. Devolve mensagens por dia (vazio = válido). */
export function validateHours(hours: HoursRange[]): Record<number, string> {
  const errors: Record<number, string> = {};
  if (hours.length > 42) errors[-1] = 'No máximo 42 faixas.';
  for (let day = 0; day < 7; day++) {
    const ranges = hours.filter((h) => h.weekday === day);
    for (const r of ranges) {
      if (!OPEN_RE.test(r.opens) || !CLOSE_RE.test(r.closes)) {
        errors[day] = 'Use horários em intervalos de 30 min.';
        break;
      }
      if (toMinutes(r.opens) >= toMinutes(r.closes)) {
        errors[day] = 'A abertura precisa ser antes do fechamento.';
        break;
      }
    }
    if (errors[day]) continue;
    const sorted = [...ranges].sort((a, b) => toMinutes(a.opens) - toMinutes(b.opens));
    for (let i = 1; i < sorted.length; i++) {
      if (toMinutes(sorted[i]!.opens) < toMinutes(sorted[i - 1]!.closes)) {
        errors[day] = 'Faixas se sobrepõem neste dia.';
        break;
      }
    }
  }
  return errors;
}

export function formatHoursSummary(hours: HoursRange[]): string {
  const days = new Set(hours.map((h) => h.weekday));
  if (days.size === 0) return 'Sem horários';
  return `${days.size} ${days.size === 1 ? 'dia' : 'dias'} com horário`;
}

// ---------------------------------------------------------------------------
// US-31: operadores
// ---------------------------------------------------------------------------
export interface OperatorRow {
  user_id: string;
  email: string | null;
  display_name: string | null;
  restaurant_id: string;
  restaurant_name: string;
  linked_at: string;
  /** Papel no restaurante (Marco 8-A): dono | gerente | funcionario. */
  member_role?: MemberRole;
}

export type MemberRole = 'dono' | 'gerente' | 'funcionario';

export function memberRoleLabel(role: string | null | undefined): string {
  if (role === 'dono') return 'Dono';
  if (role === 'gerente') return 'Gerente';
  if (role === 'funcionario') return 'Funcionário';
  return '—';
}

export type InviteResult = 'invited' | 'linked';

// ---------------------------------------------------------------------------
// Moderação de fotos
// ---------------------------------------------------------------------------
export interface ProfilePhoto {
  photo_id: string;
  storage_path: string;
  position: number;
  created_at: string;
}

export const PHOTO_BUCKET = 'profile-photos';
export const SIGNED_URL_SECONDS = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID_RE.test(v.trim());

// ---------------------------------------------------------------------------
// US-33: métricas (só meses fechados, até 12; células < 5 suprimidas — M5-04)
// ---------------------------------------------------------------------------
export interface FunnelRow {
  month: string;
  step: string;
  people: number;
  suppressed: boolean;
}

export interface D30Row {
  cohort_month: string;
  cohort_size: number;
  retained_d30: number;
  rate: number | null;
  suppressed: boolean;
}

export const FUNNEL_STEPS: { step: string; label: string }[] = [
  { step: 'onboarding_concluido', label: 'Onboarding concluído' },
  { step: 'match', label: 'Match' },
  { step: 'primeira_mensagem', label: 'Primeira mensagem' },
  { step: 'proposta_encontro', label: 'Proposta de encontro' },
  { step: 'reserva_confirmada', label: 'Reserva confirmada' },
];

export const MAX_MONTHS = 12;
export const D30_LAG_DAYS = 38;

/** "AAAA-MM" do mês civil de Recife que contém `now`. */
export function recifeMonth(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${y}-${m}`;
}

function recifeDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = (y ?? 1970) * 12 + ((m ?? 1) - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return ((ty ?? 0) - (fy ?? 0)) * 12 + ((tm ?? 0) - (fm ?? 0)) + 1;
}

export function firstDay(month: string): string {
  return `${month}-01`;
}

export function lastDay(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y ?? 1970, m ?? 1, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, '0')}`;
}

/** Último mês fechado (o mês anterior ao corrente em Recife). */
export const lastClosedMonth = (now: Date) => addMonths(recifeMonth(now), -1);

/** Último mês cuja coorte D30 já está completa (fim do mês + 38 dias < hoje). */
export function lastD30Month(now: Date): string {
  const today = recifeDate(now);
  let month = lastClosedMonth(now);
  for (let i = 0; i < 3; i++) {
    const end = new Date(`${lastDay(month)}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + D30_LAG_DAYS);
    if (end.toISOString().slice(0, 10) < today) return month;
    month = addMonths(month, -1);
  }
  return month;
}

export function validateMonthRange(from: string, to: string, maxMonth: string): string | null {
  if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to)) return 'Escolha os dois meses.';
  if (from > to) return 'O mês inicial precisa ser antes do final.';
  if (to > maxMonth) return 'Só meses já encerrados podem ser consultados.';
  if (monthsBetween(from, to) > MAX_MONTHS) return `No máximo ${MAX_MONTHS} meses.`;
  return null;
}

const monthFormat = new Intl.DateTimeFormat('pt-BR', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatMonth(isoDate: string): string {
  return monthFormat.format(new Date(`${isoDate.slice(0, 7)}-01T00:00:00Z`));
}

export function formatRate(rate: number | null): string {
  if (rate === null) return '—';
  return `${Math.round(rate * 100)}%`;
}
