// Regras puras da surpresa com consentimento (Marco 8-C, US-42..US-50; D-18 §5, DECISION-LOG M8C-*).
// Contrato: RPCs de supabase/migrations/20261222020000_m8c_surprise.sql. O servidor é a autoridade;
// aqui só ficam rótulos, recortes e espelhos de regras para orientar a pessoa antes de enviar.

/** Tipos (lista fechada C-7; slugs PROPOSTA). `outro` é aceito pela RPC (OPEN QUESTION M8C-08 item 2). */
export const SURPRISE_TYPES = [
  'comida_especifica',
  'aniversario',
  'pedido_de_namoro',
  'musica',
  'decoracao',
  'outro',
] as const;
export type SurpriseType = (typeof SURPRISE_TYPES)[number];

export const SURPRISE_TYPE_LABEL: Record<SurpriseType, string> = {
  comida_especifica: 'Comida especial',
  aniversario: 'Aniversário',
  pedido_de_namoro: 'Pedido de namoro',
  musica: 'Música',
  decoracao: 'Decoração',
  outro: 'Outra ideia',
};

export const SURPRISE_TYPE_HINT: Record<SurpriseType, string> = {
  comida_especifica: 'Um prato ou sobremesa que a pessoa ama.',
  aniversario: 'Comemorar a data no restaurante.',
  pedido_de_namoro: 'Um momento especial para o pedido.',
  musica: 'Uma música tocada no restaurante.',
  decoracao: 'Um detalhe na mesa.',
  outro: 'Explique na observação para o restaurante.',
};

/** Limites do convidado (lista fechada C-7; códigos PROPOSTA). */
export const SURPRISE_LIMITS = [
  'sem_musica_ao_vivo',
  'nada_em_publico',
  'sem_fotos_ou_video',
  'sem_alcool',
  'sem_decoracao_chamativa',
] as const;
export type SurpriseLimit = (typeof SURPRISE_LIMITS)[number];

export const SURPRISE_LIMIT_LABEL: Record<SurpriseLimit, string> = {
  sem_musica_ao_vivo: 'Sem música ao vivo',
  nada_em_publico: 'Nada em público (sem plateia ou anúncio no salão)',
  sem_fotos_ou_video: 'Sem fotos ou vídeo',
  sem_alcool: 'Sem bebida alcoólica',
  sem_decoracao_chamativa: 'Sem decoração chamativa',
};

export type DeclineReason =
  'nao_oferecemos' | 'sem_estrutura_no_horario' | 'item_indisponivel' | 'outro';

export const DECLINE_REASON_LABEL: Record<DeclineReason, string> = {
  nao_oferecemos: 'O restaurante não oferece esse tipo de surpresa',
  sem_estrutura_no_horario: 'Sem estrutura nesse horário',
  item_indisponivel: 'Item indisponível',
  outro: 'Outro motivo',
};

/** Tamanhos máximos das observações (M8C-05). */
export const CREATOR_NOTE_MAX = 200;
export const INVITEE_NOTE_MAX = 140;
/** Espelho do prazo PROPOSTA `create_min_hours` (app_config); só orienta, o servidor decide. */
export const CREATE_MIN_HOURS = 12;

/** Status do criador = status efetivo (`surprise_effective_status`). */
export type CreatorStatus =
  | 'aguardando_convidado'
  | 'ajuste_necessario'
  | 'aguardando_restaurante'
  | 'confirmada'
  | 'recusada_convidado'
  | 'recusada_restaurante'
  | 'expirada'
  | 'cancelada'
  | 'revogada'
  | 'realizada';

/** Status do convidado (`surprise_invitee_status`, M8C-09): nunca revela o estado interno. */
export type InviteeStatus =
  | 'aguardando_resposta'
  | 'recusada'
  | 'expirada'
  | 'aguardando_confirmacao'
  | 'confirmada'
  | 'nao_vai_acontecer'
  | 'revogada'
  | 'realizada';

/** Linha de `get_my_surprises`. Para o convidado os campos do criador vêm nulos. */
export interface SurpriseRow {
  surprise_id: string;
  reservation_id: string;
  my_role: 'criador' | 'convidado';
  status: string;
  surprise_type: string | null;
  creator_note: string | null;
  creator_note_hidden: boolean | null;
  menu_item_id: string | null;
  menu_item_name: string | null;
  invitee_limits: string[] | null;
  invitee_note: string | null;
  decline_reason: string | null;
  decline_text: string | null;
  starts_at: string;
  invitee_deadline: string;
  can_respond: boolean;
  can_edit: boolean;
  can_revoke: boolean;
  can_cancel: boolean;
  created_at: string;
  updated_at: string | null;
  /**
   * D-20 (d/e): só o criador, na tentativa recusada pelo restaurante, enquanto ainda dá para criar outra ideia.
   * Opcional para tolerar respostas antigas; o convidado nunca usa este campo.
   */
  can_create_again?: boolean | null;
}

/**
 * Recorte do convidado: só o que a RPC define para ele (status neutro, os próprios limites/observação,
 * prazo de resposta e ações). Tipo, observação do criador, item, motivo do restaurante e datas de
 * mudança nunca entram, mesmo que venham por engano (defesa em profundidade, US-43).
 */
export interface InviteeView {
  surpriseId: string;
  status: InviteeStatus;
  limits: SurpriseLimit[];
  note: string | null;
  inviteeDeadline: string;
  canRespond: boolean;
  canRevoke: boolean;
}

const INVITEE_STATUSES: readonly InviteeStatus[] = [
  'aguardando_resposta',
  'recusada',
  'expirada',
  'aguardando_confirmacao',
  'confirmada',
  'nao_vai_acontecer',
  'revogada',
  'realizada',
];

function knownLimits(raw: string[] | null): SurpriseLimit[] {
  return (raw ?? []).filter((x): x is SurpriseLimit =>
    (SURPRISE_LIMITS as readonly string[]).includes(x),
  );
}

export function toInviteeView(row: SurpriseRow): InviteeView {
  const status = (INVITEE_STATUSES as readonly string[]).includes(row.status)
    ? (row.status as InviteeStatus)
    : // valor fora do vocabulário do convidado: mostra o estado neutro de espera
      'aguardando_confirmacao';
  return {
    surpriseId: row.surprise_id,
    status,
    limits: knownLimits(row.invitee_limits),
    note: row.invitee_note,
    inviteeDeadline: row.invitee_deadline,
    canRespond: row.can_respond && status === 'aguardando_resposta',
    canRevoke: row.can_revoke && (status === 'aguardando_confirmacao' || status === 'confirmada'),
  };
}

/** Texto principal do convidado. Igual para qualquer tipo de surpresa (não sugere o conteúdo). */
export function inviteeStatusText(status: InviteeStatus, person: string): string {
  switch (status) {
    case 'aguardando_resposta':
      return `${person} preparou uma surpresa para o encontro. Você aceita?`;
    case 'aguardando_confirmacao':
      return 'Você aceitou a surpresa. O restaurante ainda vai confirmar; o resultado aparece aqui algumas horas antes do encontro.';
    case 'confirmada':
      return 'A surpresa está confirmada.';
    case 'nao_vai_acontecer':
      return 'A surpresa não vai acontecer.';
    case 'recusada':
      return 'Você recusou a surpresa. Tudo certo: o encontro continua igual.';
    case 'expirada':
      return 'O prazo para responder terminou. A surpresa não vai acontecer.';
    case 'revogada':
      return 'Você não quer mais a surpresa. Ela não vai acontecer.';
    case 'realizada':
      return 'O encontro com a surpresa já aconteceu.';
  }
}

export function isCreatorStatus(s: string): s is CreatorStatus {
  return [
    'aguardando_convidado',
    'ajuste_necessario',
    'aguardando_restaurante',
    'confirmada',
    'recusada_convidado',
    'recusada_restaurante',
    'expirada',
    'cancelada',
    'revogada',
    'realizada',
  ].includes(s);
}

export function creatorStatusText(status: CreatorStatus, person: string): string {
  switch (status) {
    case 'aguardando_convidado':
      return `Esperando ${person} responder.`;
    case 'ajuste_necessario':
      return `${person} aceitou, mas com limites que não combinam com a surpresa. Ajuste para enviar ao restaurante.`;
    case 'aguardando_restaurante':
      return `${person} aceitou. Esperando o restaurante confirmar.`;
    case 'confirmada':
      return 'O restaurante confirmou a surpresa.';
    case 'recusada_convidado':
      return 'A surpresa não foi aceita.';
    case 'recusada_restaurante':
      return 'O restaurante não pode fazer a surpresa.';
    case 'expirada':
      return 'O prazo terminou e a surpresa não vai acontecer.';
    case 'cancelada':
      return 'A surpresa foi cancelada.';
    case 'revogada':
      return `${person} não quer mais a surpresa. Ela foi cancelada.`;
    case 'realizada':
      return 'A surpresa já aconteceu.';
  }
}

/** Título curto do status do criador (card do encontro). */
export function creatorStatusShort(status: CreatorStatus): string {
  switch (status) {
    case 'aguardando_convidado':
      return 'Esperando resposta';
    case 'ajuste_necessario':
      return 'Precisa de ajuste';
    case 'aguardando_restaurante':
      return 'Esperando o restaurante';
    case 'confirmada':
      return 'Confirmada';
    case 'realizada':
      return 'Realizada';
    default:
      return 'Não vai acontecer';
  }
}

export function surpriseTypeLabel(t: string | null): string | null {
  return t && (SURPRISE_TYPES as readonly string[]).includes(t)
    ? SURPRISE_TYPE_LABEL[t as SurpriseType]
    : null;
}

export function declineReasonLabel(r: string | null): string | null {
  return r && Object.prototype.hasOwnProperty.call(DECLINE_REASON_LABEL, r)
    ? DECLINE_REASON_LABEL[r as DeclineReason]
    : null;
}

export function limitLabels(raw: string[] | null): string[] {
  return knownLimits(raw).map((l) => SURPRISE_LIMIT_LABEL[l]);
}

/**
 * Espelho de `private.surprise_conflicts` (PROPOSTA M8C-04; D20-01 CONFIRMADO para `pedido_de_namoro` ×
 * `nada_em_publico`) para desabilitar, no ajuste e na nova ideia, os tipos que o servidor recusaria com
 * `conflicts_with_limits`. O servidor decide; isto só orienta.
 */
const CONFLICTS: Partial<Record<SurpriseType, SurpriseLimit>> = {
  musica: 'sem_musica_ao_vivo',
  decoracao: 'sem_decoracao_chamativa',
  pedido_de_namoro: 'nada_em_publico',
};

export function conflictsWithLimits(t: SurpriseType, limits: readonly string[]): boolean {
  const limit = CONFLICTS[t];
  return !!limit && limits.includes(limit);
}

/** O limite do convidado que impede o tipo (para explicar por que a opção está desativada). */
export function conflictingLimitLabel(t: SurpriseType, limits: readonly string[]): string | null {
  const limit = CONFLICTS[t];
  return limit && limits.includes(limit) ? SURPRISE_LIMIT_LABEL[limit] : null;
}

/**
 * Linha que a tela usa para a reserva. O criador pode ter 2 linhas (tentativa recusada + nova ideia, D20-04):
 * vale a mais nova (`created_at`). O convidado tem uma só, com id estável (D20-05) — a ordem não muda nada.
 */
export function currentSurpriseRow(
  rows: readonly SurpriseRow[] | null | undefined,
): SurpriseRow | null {
  if (!rows || rows.length === 0) return null;
  const creator = rows.filter((r) => r.my_role === 'criador');
  if (creator.length === 0) return rows[0] ?? null;
  return creator.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
}

/** "Planejar outra ideia": só depois de recusa do restaurante e quando o servidor diz que dá (D20-04). */
export function canPlanAnotherIdea(row: SurpriseRow | null | undefined): boolean {
  return (
    !!row &&
    row.my_role === 'criador' &&
    row.status === 'recusada_restaurante' &&
    row.can_create_again === true
  );
}

/** Ainda dá para preparar uma surpresa para esse horário? (só orienta; o servidor responde `too_late`). */
export function canStillCreate(startsAt: string, now: Date): boolean {
  return new Date(startsAt).getTime() - now.getTime() > CREATE_MIN_HOURS * 3600_000;
}

// ---------------------------------------------------------------------------
// Erros: biz_error (P0001, mensagem = código). Mensagens neutras em pt-BR; nenhuma depende do tipo.
// ---------------------------------------------------------------------------
export type SurpriseAction =
  'create' | 'retry' | 'update' | 'respond' | 'revoke' | 'cancel' | 'load' | 'report';

const ERRORS: Record<string, string> = {
  reservation_unavailable: 'Esta reserva não aceita surpresa agora. Atualize a tela.',
  surprise_unavailable: 'Esta surpresa não está mais disponível. Atualize a tela.',
  surprise_exists: 'Já existe uma surpresa para este encontro.',
  surprise_blocked: 'Você não pode preparar surpresas no momento.',
  rate_limited: 'Você chegou ao limite de surpresas por agora. Tente de novo mais tarde.',
  invalid_type: 'Escolha uma das opções da lista.',
  invalid_limit: 'Escolha limites da lista.',
  invalid_item:
    'Esse prato não está mais disponível no cardápio. Escolha outro ou continue sem prato.',
  conflicts_with_limits: 'Esse tipo não combina com os limites escolhidos. Escolha outro.',
  note_too_long: 'A observação está longa demais.',
  note_not_allowed:
    'A observação não pode ter contatos: telefone, e-mail, @, links ou nomes de redes sociais.',
};

export const SURPRISE_GENERIC_ERROR =
  'Não foi possível concluir. Verifique a conexão e tente de novo.';

export function surpriseErrorMessage(error: unknown, action: SurpriseAction): string {
  const code =
    typeof error === 'object' && error !== null
      ? (error as { message?: unknown }).message
      : undefined;
  if (code === 'too_late') {
    return action === 'revoke'
      ? 'Faltam 2 horas ou menos para o encontro. Avise a equipe no restaurante ou use "Denunciar".'
      : `Surpresas só podem ser preparadas até ${CREATE_MIN_HOURS} horas antes do encontro.`;
  }
  if (action === 'retry' && code === 'surprise_exists') {
    return 'Não dá para planejar outra ideia para este encontro. Atualize a tela.';
  }
  if (action === 'retry' && code === 'conflicts_with_limits') {
    return 'Esse tipo não combina com os limites que já foram marcados. Escolha outro.';
  }
  if (typeof code === 'string' && Object.prototype.hasOwnProperty.call(ERRORS, code)) {
    return ERRORS[code]!;
  }
  return action === 'load'
    ? 'Não foi possível carregar a surpresa. Puxe para atualizar.'
    : SURPRISE_GENERIC_ERROR;
}
