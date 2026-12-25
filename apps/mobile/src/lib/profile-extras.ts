/**
 * Perfil completo (D-21, M9-B): respostas do perfil, detalhes com visibilidade, intenção e cota de
 * curtidas. Só RPCs do M9-A1 (security definer); nenhuma escrita direta em tabela.
 */
import type { Intent } from './onboarding-rules';
import type { ProfileCardBio, ProfileFood } from '@meet-and-eat/shared';
import {
  isChildrenReview,
  type ChildrenPlans,
  type ChildrenReview,
  type DetailField,
  type LikeQuota,
  type ProfileDetails,
} from './profile-extras-rules';
import { supabase } from './supabase';

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export interface PromptOption {
  key: string;
  label: string;
}

/** Resposta como o dono vê (get_my_profile_extras). */
export interface MyPromptAnswer {
  id: string;
  prompt_key: string;
  prompt: string;
  prompt_active: boolean;
  position: number;
  kind: 'texto' | 'audio';
  answer: string | null;
  /** Oculta ou pendente de revisão. Só o autor recebe; o app mostra "Em análise", sem detalhes. */
  hidden_by_moderation: boolean;
}

export interface MyProfileExtras {
  intent: Intent | null;
  intent_confirm_needed: boolean;
  details: ProfileDetails;
  /** M14-B: aviso de revisão de filhos; null = sem aviso. Só a própria pessoa recebe. */
  children_review: ChildrenReview | null;
  hidden_fields: DetailField[];
  profession_hidden_by_moderation: boolean;
  bio_hidden_by_moderation: boolean;
  prompts: MyPromptAnswer[];
  intent_filter: string[];
  like_quota: LikeQuota;
}

/** Resposta pública (profile_public_card): só as não ocultas, sem estado de moderação. */
export interface PublicPrompt {
  id: string;
  prompt_key: string;
  prompt: string;
  position: number;
  kind: 'texto' | 'audio';
  answer?: string | null;
}

export interface PublicPhoto {
  id: string;
  path: string;
  position: number;
}

/** Card público de um perfil (get_profile_card): o que os outros recebem. */
export interface PublicCard extends ProfileCardBio {
  profile_id: string;
  display_name: string | null;
  intent: Intent | null;
  details: ProfileDetails;
  prompts: PublicPrompt[];
  photos: PublicPhoto[];
  /** M11-C1/C2: bloco gastronômico visível a quem pede o card (chave ausente = oculto). */
  food?: ProfileFood;
}

export async function loadMyExtras(): Promise<MyProfileExtras> {
  const raw = check(await supabase.rpc('get_my_profile_extras')) as Partial<MyProfileExtras> | null;
  return {
    intent: raw?.intent ?? null,
    intent_confirm_needed: !!raw?.intent_confirm_needed,
    details: raw?.details ?? {},
    children_review: isChildrenReview(raw?.children_review)
      ? (raw?.children_review as ChildrenReview)
      : null,
    hidden_fields: raw?.hidden_fields ?? [],
    profession_hidden_by_moderation: !!raw?.profession_hidden_by_moderation,
    bio_hidden_by_moderation: !!raw?.bio_hidden_by_moderation,
    prompts: raw?.prompts ?? [],
    intent_filter: raw?.intent_filter ?? [],
    like_quota: raw?.like_quota ?? { limit: 25, used: 0, remaining: 25, resets_at: '' },
  };
}

/**
 * Confirma o campo de filhos (M14-24a, D49-05): grava o valor (o atual, um novo ou nulo = em branco) e zera
 * `children_review` numa só transação. É a única escrita do "Está certo" e do "Revisar"; o Detalhes comum
 * também chama quando o campo muda com revisão pendente (QA68-S3).
 */
export async function confirmChildrenPlans(value: ChildrenPlans | null): Promise<void> {
  check(await supabase.rpc('confirm_children_plans', { p_value: value }));
}

export async function loadPromptCatalog(): Promise<PromptOption[]> {
  return check(
    await supabase
      .from('catalog_profile_prompts')
      .select('key, label')
      .eq('active', true)
      .order('position'),
  ) as PromptOption[];
}

/** Cria (sem `answerId`) ou edita uma resposta em texto; devolve o id. */
export async function savePrompt(input: {
  promptKey: string;
  answer: string;
  answerId?: string | null;
}): Promise<string> {
  return check(
    await supabase.rpc('save_profile_prompt', {
      p_prompt_key: input.promptKey,
      p_answer: input.answer,
      p_answer_id: input.answerId ?? null,
    }),
  ) as string;
}

export async function deletePrompt(answerId: string): Promise<void> {
  check(await supabase.rpc('delete_profile_prompt', { p_answer_id: answerId }));
}

export async function reorderPrompts(answerIds: string[]): Promise<void> {
  check(await supabase.rpc('reorder_profile_prompts', { p_answer_ids: answerIds }));
}

/** Substitui todos os detalhes (ausente = vazio) e a lista de campos ocultos. */
export async function saveDetails(details: ProfileDetails, hidden: DetailField[]): Promise<void> {
  check(await supabase.rpc('set_profile_details', { p_details: details, p_hidden: hidden }));
}

export async function confirmIntent(intent: Intent): Promise<void> {
  check(await supabase.rpc('confirm_relationship_intent', { p_intent: intent }));
}

/**
 * "Confirme sua intenção" uma vez só (D-24, M10A-04): fechar no X apaga a marca no servidor sem
 * mudar a intenção (idempotente).
 */
export async function dismissIntentConfirm(): Promise<void> {
  check(await supabase.rpc('dismiss_intent_confirm'));
}

export async function loadLikeQuota(): Promise<LikeQuota> {
  return check(await supabase.rpc('get_like_quota')) as LikeQuota;
}

/** Card público (o próprio perfil incluso): base da pré-visualização "como os outros me veem". */
export async function loadProfileCard(profileId: string): Promise<PublicCard> {
  const raw = check(
    await supabase.rpc('get_profile_card', { p_profile: profileId }),
  ) as Partial<PublicCard>;
  return {
    profile_id: raw.profile_id ?? profileId,
    display_name: raw.display_name ?? null,
    intent: raw.intent ?? null,
    details: raw.details ?? {},
    prompts: raw.prompts ?? [],
    photos: raw.photos ?? [],
    // servidor anterior ao M11-C1 não manda a chave: fica ausente (o app cai nos motivos)
    ...(raw.food && typeof raw.food === 'object' ? { food: raw.food } : {}),
    // M11-B (D34-06): bio já moderada pelo servidor; null = sem descrição, em análise ou oculta (indistinguíveis)
    ...('bio' in raw ? { bio: typeof raw.bio === 'string' ? raw.bio : null } : {}),
  };
}

/** Filtro de intenção do Descobrir (US-62). Lista vazia desliga. Só o dono vê. */
export async function saveIntentFilter(intents: readonly Intent[]): Promise<void> {
  check(await supabase.rpc('set_discovery_intent_filter', { p_intents: [...intents] }));
}
