// Regras puras do planejamento de encontro (Marco 4: US-19, US-20, US-21, US-22, US-24).
// Sem dependência de rede: tudo recebe `now` para ser testável.
// Fuso: America/Recife (UTC-3 fixo, sem horário de verão desde 2019). Usamos o deslocamento fixo em vez de
// Intl para o resultado ser idêntico no Hermes (Android) e no Jest.

export const RECIFE_OFFSET_MS = -3 * 60 * 60 * 1000;
/** M4-02 (PROPOSTA): antecedência mínima de 1 h e horizonte de 30 dias. */
export const LEAD_TIME_MS = 60 * 60 * 1000;
export const HORIZON_DAYS = 30;
export const DATE_CHIP_DAYS = 14;
/** M4-03 (PROPOSTA): número de pessoas fixo. */
export const PARTY_SIZE = 2;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

export type ProposalStatus =
  'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired' | 'cancelled';
export type ReservationStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

/** Linha de `get_match_plans` (mais recente primeiro). */
export interface PlanRow {
  proposal_id: string;
  proposed_by_me: boolean;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_neighborhood: string | null;
  starts_at: string;
  proposal_status: ProposalStatus;
  reservation_id: string | null;
  reservation_status: ReservationStatus | null;
  decline_reason: string | null;
  updated_at: string;
}

export interface DayOption {
  /** `YYYY-MM-DD` no fuso de Recife (parâmetro `p_date` de get_restaurant_slots). */
  date: string;
  label: string;
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hours: number;
  minutes: number;
}

function recifeParts(d: Date): LocalParts {
  const t = new Date(d.getTime() + RECIFE_OFFSET_MS);
  return {
    year: t.getUTCFullYear(),
    month: t.getUTCMonth() + 1,
    day: t.getUTCDate(),
    weekday: t.getUTCDay(),
    hours: t.getUTCHours(),
    minutes: t.getUTCMinutes(),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Início do dia (00:00 de Recife) em UTC. */
function recifeMidnight(d: Date): number {
  const p = recifeParts(d);
  return Date.UTC(p.year, p.month - 1, p.day) - RECIFE_OFFSET_MS;
}

/**
 * Próximos dias (a partir de hoje em Recife) para os chips de data, limitados pelo horizonte de 30 dias:
 * só entram dias cujo começo ainda está dentro de now + 30 dias.
 */
export function nextDays(now: Date, count: number = DATE_CHIP_DAYS): DayOption[] {
  const limit = now.getTime() + HORIZON_DAYS * DAY_MS;
  const start = recifeMidnight(now);
  const days: DayOption[] = [];
  for (let i = 0; i < count; i++) {
    const ts = start + i * DAY_MS;
    if (ts > limit) break;
    const p = recifeParts(new Date(ts));
    const date = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
    const label =
      i === 0
        ? 'Hoje'
        : i === 1
          ? 'Amanhã'
          : `${WEEKDAYS[p.weekday]}, ${pad(p.day)}/${pad(p.month)}`;
    days.push({ date, label });
  }
  return days;
}

/** "19:30" no horário de Recife. */
export function formatTime(iso: string): string {
  const p = recifeParts(new Date(iso));
  return `${pad(p.hours)}:${pad(p.minutes)}`;
}

/** "sex, 12/12 · 19:30" no horário de Recife. */
export function formatSlot(iso: string): string {
  const p = recifeParts(new Date(iso));
  return `${WEEKDAYS[p.weekday]}, ${pad(p.day)}/${pad(p.month)} · ${pad(p.hours)}:${pad(p.minutes)}`;
}

export type PlanStateKind =
  | 'none'
  | 'waiting' // eu propus, aguardando a outra pessoa
  | 'to_answer' // a outra pessoa propôs, eu respondo
  | 'proposal_declined' // a proposta foi recusada pela outra pessoa
  | 'withdrawn' // quem propôs retirou
  | 'expired' // o horário passou sem resposta
  | 'reservation_pending' // aceita; aguardando o restaurante
  | 'confirmed' // restaurante confirmou
  | 'restaurant_declined' // restaurante recusou (com motivo opcional)
  | 'cancelled' // reserva/proposta cancelada (participante ou sistema)
  | 'past'; // reserva pendente/confirmada cujo horário já passou (M4-05: não bloqueia novo plano)

export interface PlanState {
  kind: PlanStateKind;
  plan: PlanRow | null;
}

/** Estado atual a partir das linhas de get_match_plans (a primeira é a mais recente). */
export function derivePlanState(rows: readonly PlanRow[], now: Date): PlanState {
  const plan = rows[0];
  if (!plan) return { kind: 'none', plan: null };
  const passed = new Date(plan.starts_at).getTime() <= now.getTime();
  switch (plan.proposal_status) {
    case 'pending':
      // o servidor já devolve 'expired' quando falta menos de 1 h; conferimos de novo com o relógio local
      if (new Date(plan.starts_at).getTime() < now.getTime() + LEAD_TIME_MS) {
        return { kind: 'expired', plan };
      }
      return { kind: plan.proposed_by_me ? 'waiting' : 'to_answer', plan };
    case 'declined':
      return { kind: 'proposal_declined', plan };
    case 'withdrawn':
      return { kind: 'withdrawn', plan };
    case 'expired':
      return { kind: 'expired', plan };
    case 'cancelled':
      return { kind: 'cancelled', plan };
    case 'accepted':
      switch (plan.reservation_status) {
        case 'confirmed':
          return { kind: passed ? 'past' : 'confirmed', plan };
        case 'declined':
          return { kind: 'restaurant_declined', plan };
        case 'cancelled':
          return { kind: 'cancelled', plan };
        case 'pending':
        default:
          return { kind: passed ? 'past' : 'reservation_pending', plan };
      }
    default:
      return { kind: 'none', plan: null };
  }
}

export interface PlanActions {
  propose: boolean;
  accept: boolean;
  decline: boolean;
  withdraw: boolean;
  cancelReservation: boolean;
}

/** Ações permitidas em cada estado (espelha as regras das RPCs; o servidor continua sendo a fonte da verdade). */
export function allowedActions(state: PlanState): PlanActions {
  const k = state.kind;
  return {
    // propose_date recusa com open_plan_exists quando há proposta pendente ou reserva pendente/confirmada futura
    propose: !['waiting', 'to_answer', 'reservation_pending', 'confirmed'].includes(k),
    accept: k === 'to_answer',
    decline: k === 'to_answer',
    withdraw: k === 'waiting',
    cancelReservation:
      (k === 'reservation_pending' || k === 'confirmed') && !!state.plan?.reservation_id,
  };
}

/** Texto curto do estado (cartão do plano e resumo na tela do match). */
export function planStatusLabel(state: PlanState): string {
  switch (state.kind) {
    case 'none':
      return 'Nenhum encontro planejado ainda.';
    case 'waiting':
      return 'Proposta enviada. Aguardando resposta.';
    case 'to_answer':
      return 'Você recebeu uma proposta de encontro.';
    case 'proposal_declined':
      return state.plan?.proposed_by_me
        ? 'Sua proposta foi recusada.'
        : 'Você recusou esta proposta.';
    case 'withdrawn':
      return 'A proposta foi retirada.';
    case 'expired':
      return 'A proposta venceu sem resposta.';
    case 'reservation_pending':
      return 'Pedido de reserva enviado. Aguardando o restaurante.';
    case 'confirmed':
      return 'Reserva confirmada pelo restaurante!';
    case 'restaurant_declined':
      return 'O restaurante não pôde aceitar a reserva.';
    case 'cancelled':
      return 'Este encontro foi cancelado.';
    case 'past':
      return 'O horário deste encontro já passou.';
  }
}

/** US-24: dicas exibidas em toda confirmação. */
export const SAFETY_TIPS: readonly string[] = [
  'Encontre a pessoa em um lugar público — o restaurante combinado.',
  'Conte a um amigo ou familiar onde, quando e com quem você vai.',
  'Vá e volte com o seu próprio transporte.',
  'Você pode ir embora quando quiser, sem precisar dar explicações.',
  'Se algo der errado, denuncie pelo app.',
];

export type TimelineStatus = 'done' | 'current' | 'todo' | 'failed';
export interface TimelineStep {
  key: 'proposal' | 'answer' | 'restaurant';
  label: string;
  status: TimelineStatus;
}

const STATUS_WORD: Record<TimelineStatus, string> = {
  done: 'concluído',
  current: 'em andamento',
  todo: 'ainda não',
  failed: 'não aconteceu',
};

/** Nome acessível de um passo: "Passo 2 de 3, Aceita, concluído". */
export function timelineStepLabel(step: TimelineStep, index: number, total: number): string {
  return `Passo ${index + 1} de ${total}, ${step.label}, ${STATUS_WORD[step.status]}`;
}

/**
 * Linha do tempo do encontro (UX-4): proposta → resposta da outra pessoa → restaurante.
 * Só traduz os status existentes de `get_match_plans` (derivePlanState); não cria estados novos.
 */
export function planTimeline(state: PlanState): TimelineStep[] {
  const plan = state.plan;
  if (!plan) return [];
  const mine = plan.proposed_by_me;
  const proposal: TimelineStep = {
    key: 'proposal',
    label: mine ? 'Você propôs' : 'Proposta recebida',
    status: 'done',
  };
  const answer = (label: string, status: TimelineStatus): TimelineStep => ({
    key: 'answer',
    label,
    status,
  });
  const restaurant = (label: string, status: TimelineStatus): TimelineStep => ({
    key: 'restaurant',
    label,
    status,
  });
  switch (state.kind) {
    case 'none':
      return [];
    case 'waiting':
      return [
        proposal,
        answer('Resposta pendente', 'current'),
        restaurant('Restaurante confirma', 'todo'),
      ];
    case 'to_answer':
      return [
        proposal,
        answer('Sua resposta', 'current'),
        restaurant('Restaurante confirma', 'todo'),
      ];
    case 'proposal_declined':
      return [proposal, answer('Recusada', 'failed')];
    case 'withdrawn':
      return [{ ...proposal, label: 'Proposta retirada', status: 'failed' }];
    case 'expired':
      return [proposal, answer('Venceu sem resposta', 'failed')];
    case 'reservation_pending':
      return [
        proposal,
        answer('Aceita', 'done'),
        restaurant('Restaurante vai confirmar', 'current'),
      ];
    case 'confirmed':
      return [proposal, answer('Aceita', 'done'), restaurant('Reserva confirmada', 'done')];
    case 'restaurant_declined':
      return [proposal, answer('Aceita', 'done'), restaurant('Restaurante recusou', 'failed')];
    case 'cancelled':
      return plan.reservation_id
        ? [proposal, answer('Aceita', 'done'), restaurant('Reserva cancelada', 'failed')]
        : [proposal, answer('Cancelada', 'failed')];
    case 'past':
      return plan.reservation_status === 'confirmed'
        ? [proposal, answer('Aceita', 'done'), restaurant('Reserva confirmada', 'done')]
        : [proposal, answer('Aceita', 'done'), restaurant('Sem confirmação a tempo', 'failed')];
  }
}

/** Dia em duas linhas para o seletor ("Hoje" / "22/12"). */
export function dayParts(day: DayOption): { top: string; bottom: string } {
  const [, m, d] = day.date.split('-');
  const short = `${d}/${m}`;
  if (day.label === 'Hoje' || day.label === 'Amanhã') return { top: day.label, bottom: short };
  return { top: day.label.split(',')[0] ?? day.label, bottom: short };
}

/**
 * M14 (D47-01, D48-01): cada pessoa recebe os restaurantes pela própria faixa e pelas próprias restrições.
 * A linha é fixa e igual para todos (M14-15a), com ou sem restrições de qualquer lado. Textos da §13 (PROPOSTA).
 */
export const MATCH_OWN_PROFILE_LINE =
  'Sugestões pelo seu perfil. Confirme com a outra pessoa se o lugar serve para os dois.';
/** Vazio do match sem restaurante (M14-17): texto, não erro. */
export const MATCH_NO_RESTAURANT =
  'Nenhum restaurante combina com as suas escolhas por enquanto. Vocês podem combinar o lugar pela conversa.';
