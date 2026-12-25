/**
 * Regras puras do perfil completo e das curtidas (D-21, Marco 9 parte B). Testáveis sem rede.
 * O servidor (M9-A1, 20261223000000_m9a1_profiles_likes.sql) revalida tudo: aqui só ajudamos a
 * pessoa a acertar antes de enviar e traduzimos os códigos de erro para pt-BR.
 */
import type { Intent } from './onboarding-rules';

// ---------------------------------------------------------------------------
// Limites (mesmos valores de app_config.profile_rules e dos CHECKs; PROPOSTA no D-21)
// ---------------------------------------------------------------------------
export const MAX_PROMPTS = 3;
export const PROMPT_ANSWER_MIN = 2;
export const PROMPT_ANSWER_MAX = 200;
export const LIKE_COMMENT_MAX = 140;
export const PROFESSION_MIN = 2;
export const PROFESSION_MAX = 40;
export const HEIGHT_MIN = 120;
export const HEIGHT_MAX = 230;
/**
 * 25 por dia (C-6, CONFIRMADO). D-34: é métrica interna — o app nunca mostra o número (nem o
 * total nem o que resta); o servidor (get_like_quota/interact) continua aplicando o limite.
 */
export const DAILY_LIKE_LIMIT = 25;
/** Descrição pessoal "Sobre mim" (D-34): mesmo limite do CHECK de `profiles.bio` (≤ 500). */
export const BIO_MAX = 500;
/** Limite de digitação (texto cru): quebras e espaços repetidos viram um só no servidor (QA58 P3-1). */
export const BIO_RAW_MAX = 1000;

// ---------------------------------------------------------------------------
// Campos do perfil (US-56..US-59): listas fechadas iguais às do servidor
// ---------------------------------------------------------------------------
export type Frequency = 'nunca' | 'as_vezes' | 'frequente';
export type Sign =
  | 'aries'
  | 'touro'
  | 'gemeos'
  | 'cancer'
  | 'leao'
  | 'virgem'
  | 'libra'
  | 'escorpiao'
  | 'sagitario'
  | 'capricornio'
  | 'aquario'
  | 'peixes';
/** M14 (D44-01, D47-02): 6 opções; "Tem filhos?" saiu do app e do banco. */
export type ChildrenPlans =
  | 'quero'
  | 'nao_quero'
  | 'tenho_quero_mais'
  | 'tenho_nao_quero_mais'
  | 'talvez_futuro'
  | 'prefiro_nao_dizer';
/** M14-B §5.2: o que a conversão não representou; só a própria pessoa lê (get_my_profile_extras). */
export type ChildrenReview = 'sem_resposta_filhos' | 'tinha_sim' | 'tinha_nao';
export type Education = 'medio' | 'tecnico' | 'superior_cursando' | 'superior' | 'pos_graduacao';

export interface ProfileDetails {
  drinking?: Frequency | null;
  smoking?: Frequency | null;
  exercise?: Frequency | null;
  height_cm?: number | null;
  sign?: Sign | null;
  children_plans?: ChildrenPlans | null;
  profession?: string | null;
  education?: Education | null;
}

export type DetailField = keyof ProfileDetails;

/** Ordem de exibição (formulário, chips e leitor de tela). */
export const DETAIL_FIELDS: DetailField[] = [
  'drinking',
  'smoking',
  'exercise',
  'height_cm',
  'sign',
  'children_plans',
  'profession',
  'education',
];

export const FIELD_LABEL: Record<DetailField, string> = {
  drinking: 'Bebida',
  smoking: 'Cigarro',
  exercise: 'Atividade física',
  height_cm: 'Altura',
  sign: 'Signo',
  children_plans: 'Planos de ter filhos',
  profession: 'Profissão',
  education: 'Escolaridade',
};

export const FREQUENCIES: Frequency[] = ['nunca', 'as_vezes', 'frequente'];
export const FREQUENCY_LABEL: Record<Frequency, string> = {
  nunca: 'Nunca',
  as_vezes: 'Às vezes',
  frequente: 'Com frequência',
};

export const SIGNS: Sign[] = [
  'aries',
  'touro',
  'gemeos',
  'cancer',
  'leao',
  'virgem',
  'libra',
  'escorpiao',
  'sagitario',
  'capricornio',
  'aquario',
  'peixes',
];
export const SIGN_LABEL: Record<Sign, string> = {
  aries: 'Áries',
  touro: 'Touro',
  gemeos: 'Gêmeos',
  cancer: 'Câncer',
  leao: 'Leão',
  virgem: 'Virgem',
  libra: 'Libra',
  escorpiao: 'Escorpião',
  sagitario: 'Sagitário',
  capricornio: 'Capricórnio',
  aquario: 'Aquário',
  peixes: 'Peixes',
};

/** Ordem da D44-01 (M14-19): escolha única; deixar em branco é outra opção do formulário. */
export const CHILDREN_PLANS: ChildrenPlans[] = [
  'quero',
  'nao_quero',
  'tenho_quero_mais',
  'tenho_nao_quero_mais',
  'talvez_futuro',
  'prefiro_nao_dizer',
];
/** Rótulos literais da D44-01 (CONFIRMADO), sem variação de gênero (M14-22). */
export const CHILDREN_PLANS_LABEL: Record<ChildrenPlans, string> = {
  quero: 'Quero ter filhos',
  nao_quero: 'Não quero ter filhos',
  tenho_quero_mais: 'Tenho filhos e quero mais',
  tenho_nao_quero_mais: 'Tenho filhos e não quero mais',
  talvez_futuro: 'Talvez no futuro',
  prefiro_nao_dizer: 'Prefiro não dizer',
};
/** Chips para quem vê (§13, PROPOSTA). "Prefiro não dizer" não gera chip. */
export const CHILDREN_PLANS_CHIP: Record<ChildrenPlans, string | null> = {
  quero: 'Quer ter filhos',
  nao_quero: 'Não quer ter filhos',
  tenho_quero_mais: 'Tem filhos e quer mais',
  tenho_nao_quero_mais: 'Tem filhos e não quer mais',
  talvez_futuro: 'Talvez filhos no futuro',
  prefiro_nao_dizer: null,
};
/** Opção de deixar o campo de filhos em branco (M14-19; texto PROPOSTA, fora da §13). */
export const CHILDREN_BLANK_LABEL = 'Deixar em branco';

export function isChildrenReview(v: unknown): v is ChildrenReview {
  return v === 'sem_resposta_filhos' || v === 'tinha_sim' || v === 'tinha_nao';
}

/** Aviso de revisão no Perfil (§13, PROPOSTA). */
export const CHILDREN_REVIEW_TEXT: Record<ChildrenReview, string> = {
  tinha_sim:
    'Atualizamos as opções sobre filhos. Você tinha marcado que tem filhos: escolha a opção que combina com você.',
  tinha_nao:
    'Atualizamos as opções sobre filhos. Você tinha marcado que não tem filhos: escolha seus planos, se quiser.',
  sem_resposta_filhos:
    'Atualizamos as opções sobre filhos. Confira se a sua resposta continua certa.',
};
/**
 * QA68-S4 / D-50 (texto PROPOSTA, fora da §13): com `tinha_sim` (QA68-R4) ou `sem_resposta_filhos` (D-50,
 * CONFIRMADO pelo dono: "Esconder até a pessoa confirmar") o plano fica oculto para terceiros até a
 * confirmação, mesmo com "Mostrar no perfil" ligado.
 */
export function childrenHiddenUntilConfirm(review: ChildrenReview | null | undefined): boolean {
  return review === 'tinha_sim' || review === 'sem_resposta_filhos';
}
export const CHILDREN_HIDDEN_UNTIL_CONFIRM =
  'Até você confirmar, seus planos sobre filhos não aparecem para outras pessoas.';
export const CHILDREN_REVIEW_ACTIONS = { review: 'Revisar', confirm: 'Está certo' } as const;

export const EDUCATIONS: Education[] = [
  'medio',
  'tecnico',
  'superior_cursando',
  'superior',
  'pos_graduacao',
];
export const EDUCATION_LABEL: Record<Education, string> = {
  medio: 'Ensino médio',
  tecnico: 'Técnico',
  superior_cursando: 'Superior em andamento',
  superior: 'Superior completo',
  pos_graduacao: 'Pós-graduação',
};

/** Altura em metros no padrão brasileiro: 172 → "1,72 m". */
export function formatHeight(cm: number): string {
  return `${(cm / 100).toFixed(2).replace('.', ',')} m`;
}

/** Converte o texto do campo de altura (só dígitos, em cm). Vazio → null; inválido → NaN. */
export function parseHeight(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d{2,3}$/.test(t)) return Number.NaN;
  return Number(t);
}

export function heightValid(cm: number | null): boolean {
  return cm === null || (Number.isInteger(cm) && cm >= HEIGHT_MIN && cm <= HEIGHT_MAX);
}

/** Igual ao servidor (clean_user_text): espaços colapsados e aparados. */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Bio como os outros a veem: espaços normalizados (igual ao gatilho do servidor); vazia = null. */
export function bioText(bio: string | null | undefined): string | null {
  const t = normalizeText(bio ?? '');
  return t ? t : null;
}

export function bioValid(text: string): boolean {
  return normalizeText(text).length <= BIO_MAX;
}

export function professionValid(text: string): boolean {
  const t = normalizeText(text);
  return t.length === 0 || (t.length >= PROFESSION_MIN && t.length <= PROFESSION_MAX);
}

/**
 * Uma linha legível por campo preenchido (chips do perfil e da pré-visualização). Só recebe o
 * que o servidor já liberou para quem vê (profile_public_card): campo oculto não chega aqui.
 */
export function detailChips(details: ProfileDetails | null | undefined): {
  key: DetailField;
  label: string;
}[] {
  if (!details) return [];
  const out: { key: DetailField; label: string }[] = [];
  for (const key of DETAIL_FIELDS) {
    const v = details[key];
    if (v === null || v === undefined || v === '') continue;
    let label: string | null = null;
    switch (key) {
      case 'drinking':
      case 'smoking':
      case 'exercise': {
        const f = FREQUENCY_LABEL[v as Frequency];
        if (f) label = `${FIELD_LABEL[key]}: ${f.toLowerCase()}`;
        break;
      }
      case 'height_cm':
        label = typeof v === 'number' ? formatHeight(v) : null;
        break;
      case 'sign':
        label = SIGN_LABEL[v as Sign] ?? null;
        break;
      case 'children_plans':
        label = CHILDREN_PLANS_CHIP[v as ChildrenPlans] ?? null;
        break;
      case 'profession':
        label = String(v);
        break;
      case 'education':
        label = EDUCATION_LABEL[v as Education] ?? null;
        break;
    }
    if (label) out.push({ key, label });
  }
  return out;
}

/** Ícone Ionicons por campo (decorativo; o texto do chip carrega a informação). */
export function detailIcon(
  key: DetailField,
):
  | 'wine-outline'
  | 'flame-outline'
  | 'barbell-outline'
  | 'resize-outline'
  | 'moon-outline'
  | 'people-outline'
  | 'briefcase-outline'
  | 'school-outline' {
  switch (key) {
    case 'drinking':
      return 'wine-outline';
    case 'smoking':
      return 'flame-outline';
    case 'exercise':
      return 'barbell-outline';
    case 'height_cm':
      return 'resize-outline';
    case 'sign':
      return 'moon-outline';
    case 'children_plans':
      return 'people-outline';
    case 'profession':
      return 'briefcase-outline';
    case 'education':
      return 'school-outline';
  }
}

export const INTENT_ICON: Record<
  Intent,
  'heart-outline' | 'sparkles-outline' | 'people-outline' | 'compass-outline'
> = {
  namoro_serio: 'heart-outline',
  casual: 'sparkles-outline',
  amizade: 'people-outline',
  ainda_descobrindo: 'compass-outline',
};

export function isIntent(v: unknown): v is Intent {
  return v === 'namoro_serio' || v === 'casual' || v === 'amizade' || v === 'ainda_descobrindo';
}

// ---------------------------------------------------------------------------
// Respostas do perfil (US-52)
// ---------------------------------------------------------------------------
export interface PromptAnswerDraft {
  promptKey: string | null;
  answer: string;
}

/** Erro de validação da resposta em pt-BR, ou null quando está tudo certo. */
export function promptAnswerError(draft: PromptAnswerDraft): string | null {
  if (!draft.promptKey) return 'Escolha uma pergunta.';
  const n = normalizeText(draft.answer).length;
  if (n < PROMPT_ANSWER_MIN) return `Escreva pelo menos ${PROMPT_ANSWER_MIN} caracteres.`;
  if (n > PROMPT_ANSWER_MAX) return `Use no máximo ${PROMPT_ANSWER_MAX} caracteres.`;
  return null;
}

/** Perguntas que ainda podem ser escolhidas: ativas e não respondidas (exceto a que está em edição). */
export function availablePrompts<T extends { key: string }>(
  catalog: readonly T[],
  answered: readonly { prompt_key: string; id: string }[],
  editingId: string | null,
): T[] {
  const used = new Set(answered.filter((a) => a.id !== editingId).map((a) => a.prompt_key));
  return catalog.filter((c) => !used.has(c.key));
}

/** Pelo menos 1 resposta em texto (C-2): exigida para concluir o cadastro e para excluir. */
export function hasRequiredPrompt(answers: readonly { kind: string }[]): boolean {
  return answers.some((a) => a.kind === 'texto');
}

/** Pode excluir esta resposta sem ficar sem nenhuma em texto? */
export function canDeletePrompt(
  answers: readonly { id: string; kind: string }[],
  id: string,
): boolean {
  return answers.some((a) => a.id !== id && a.kind === 'texto');
}

/** Move um item da lista (reordenar 1–3). Fora dos limites, devolve a lista igual. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to)
    return [...list];
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item as T);
  return out;
}

// ---------------------------------------------------------------------------
// Limite diário de curtidas (US-63)
// ---------------------------------------------------------------------------
export interface LikeQuota {
  limit: number;
  used: number;
  remaining: number;
  resets_at: string;
}

/** Depois de uma curtida aceita, sem esperar o servidor (o app recarrega o valor oficial). */
export function consumeLike(q: LikeQuota): LikeQuota {
  const used = Math.min(q.limit, q.used + 1);
  return { ...q, used, remaining: Math.max(q.limit - used, 0) };
}

// D-34 (PROPOSTA de texto): aviso neutro, sem o número de curtidas (métrica interna)
export const LIMIT_REACHED_TITLE = 'Você chegou ao limite de curtidas por hoje.';
export const LIMIT_REACHED_TEXT = 'Volte amanhã. Passar continua liberado.';

// ---------------------------------------------------------------------------
// Erros do servidor → pt-BR (neutros: nunca revelam regra de elegibilidade nem moderação)
// ---------------------------------------------------------------------------
/** Mensagem única para qualquer perfil indisponível (amizade, raio, bloqueio, conta…; QA #40 P2). */
export const UNAVAILABLE_MESSAGE = 'Este perfil não está mais disponível.';

const ERROR_COPY: Record<string, string> = {
  prompt_required: 'Responda pelo menos uma pergunta do perfil.',
  prompt_limit: `Você já tem ${MAX_PROMPTS} respostas. Troque ou exclua uma para responder outra.`,
  prompt_duplicate: 'Você já respondeu essa pergunta. Escolha outra.',
  answer_invalid: `A resposta precisa ter de ${PROMPT_ANSWER_MIN} a ${PROMPT_ANSWER_MAX} caracteres.`,
  answer_not_allowed: 'Não use contatos, links, @ ou nomes de redes sociais. Combine pelo chat.',
  answer_unavailable: 'Essa resposta não está mais disponível. Atualize a tela.',
  question_unavailable: 'Essa pergunta não está mais disponível. Escolha outra.',
  invalid_option: 'Escolha uma das opções da lista.',
  height_invalid: `Informe a altura em centímetros, de ${HEIGHT_MIN} a ${HEIGHT_MAX}.`,
  profession_invalid: `A profissão precisa ter de ${PROFESSION_MIN} a ${PROFESSION_MAX} caracteres.`,
  food_profile_missing: 'Complete seus gostos gastronômicos primeiro.',
  daily_like_limit: `${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}`,
  comment_invalid: `O comentário pode ter até ${LIKE_COMMENT_MAX} caracteres.`,
  like_target_invalid: 'Essa parte do perfil não está mais disponível. Tente curtir outra.',
  profile_unavailable: UNAVAILABLE_MESSAGE,
  'target not available': UNAVAILABLE_MESSAGE,
  'already interacted': UNAVAILABLE_MESSAGE,
  'rate limit': 'Calma! Muitas ações em pouco tempo. Tente em um minuto.',
};

/** Código do servidor: a mensagem do biz_error ('prompt_limit') ou a de exceções conhecidas. */
export function errorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const e = error as { message?: unknown; code?: unknown };
  if (e.code === '53400') return 'rate limit';
  const msg = typeof e.message === 'string' ? e.message.trim() : '';
  if (msg in ERROR_COPY) return msg;
  return null;
}

/** Texto pt-BR para o erro; códigos desconhecidos caem no `fallback` (sem detalhes técnicos). */
export function errorMessage(error: unknown, fallback: string): string {
  const code = errorCode(error);
  return code ? (ERROR_COPY[code] as string) : fallback;
}

export function isDailyLimit(error: unknown): boolean {
  return errorCode(error) === 'daily_like_limit';
}

/** Erros que querem dizer "este perfil saiu do Descobrir" (tira o cartão da pilha). */
export function isUnavailable(error: unknown): boolean {
  const c = errorCode(error);
  return c === 'target not available' || c === 'profile_unavailable' || c === 'already interacted';
}

// ---------------------------------------------------------------------------
// Resultado de uma ação do Descobrir (GK #43 P3-3/P3-4)
// ---------------------------------------------------------------------------
/**
 * `ok` = registrado; `busy` = outra ação ainda em andamento (nada foi enviado — quem chamou
 * mantém o formulário aberto); `error` = recusado, com a mensagem pt-BR neutra.
 */
export type ActOutcome =
  { status: 'ok' } | { status: 'busy' } | { status: 'error'; message: string };

export const BUSY_MESSAGE = 'Aguarde um instante: ainda estamos registrando sua última ação.';

/**
 * Quanto esperar (ms) para recarregar a cota quando o dia vira (meia-noite de America/Recife,
 * `resets_at` do servidor). `null` quando não há o que agendar (data inválida, já passou ou longe
 * demais para um timer). +1 s de folga para o servidor já estar no dia novo.
 */
export function quotaRefreshDelay(resetsAt: string | null | undefined, now: number): number | null {
  if (!resetsAt) return null;
  const at = Date.parse(resetsAt);
  if (Number.isNaN(at)) return null;
  const delay = at - now + 1000;
  if (delay <= 0 || delay > 2_000_000_000) return null;
  return delay;
}

/**
 * GK45-3: se a recarga da cota no `resets_at` falhar (sem rede na virada do dia), tenta de novo
 * nesses intervalos. Só UX: o servidor protege o limite de qualquer jeito.
 */
export const QUOTA_RETRY_DELAYS_MS: readonly number[] = [5_000, 30_000, 120_000];

// ---------------------------------------------------------------------------
// Filtro de intenção do Descobrir (US-62): opcional, desligado por padrão, só para quem não é amizade
// ---------------------------------------------------------------------------
export const FILTER_INTENTS: Intent[] = ['namoro_serio', 'casual', 'ainda_descobrindo'];

/** Normaliza o que veio do servidor: só valores aceitos, sem repetição, na ordem da lista. */
export function cleanIntentFilter(values: readonly string[] | null | undefined): Intent[] {
  const set = new Set(values ?? []);
  return FILTER_INTENTS.filter((i) => set.has(i));
}

/** O filtro só aparece para quem não escolheu amizade (amizade já só vê amizade). */
export function canUseIntentFilter(intent: Intent | null | undefined): boolean {
  return !!intent && intent !== 'amizade';
}

export function intentFilterA11y(filter: readonly Intent[]): string {
  return filter.length === 0
    ? 'Filtrar por intenção. Desligado'
    : `Filtrar por intenção. Ligado: ${filter.length} de ${FILTER_INTENTS.length}`;
}
