/**
 * Perfil próprio e "Privacidade e dados" (UX-3). Só lê/grava o que o banco já permite ao dono
 * (RLS "select own" + grants de coluna). Nada aqui exige migração nova.
 */
import type { Candidate } from './discovery';
import type { ConsentType } from './onboarding';
import type { Gender } from './onboarding-rules';
import type { PublicCard } from './profile-extras';
import { bioText } from './profile-extras-rules';
import { supabase } from './supabase';

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Sessão expirada');
  return id;
}

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/** Idade completa em anos numa data de referência (data ISO "AAAA-MM-DD", sem fuso). */
export function ageFromBirthDate(iso: string, today: Date = new Date()): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  let age = today.getFullYear() - y;
  const month = today.getMonth() + 1;
  if (month < m || (month === m && today.getDate() < d)) age -= 1;
  return age;
}

export interface OwnSummary {
  profileId: string;
  displayName: string | null;
  /** Descrição pessoal "Sobre mim" (D-34), como gravada; `null` quando não há. */
  bio: string | null;
  age: number | null;
  /** Caminhos no storage, na ordem em que os outros veem (posição). */
  photoPaths: string[];
  radiusKm: number | null;
}

export async function loadOwnSummary(): Promise<OwnSummary> {
  const profileId = await uid();
  const [profile, priv, photos] = await Promise.all([
    supabase.from('profiles').select('display_name, bio').eq('id', profileId).maybeSingle(),
    supabase
      .from('profile_private')
      .select('birth_date, radius_km')
      .eq('profile_id', profileId)
      .maybeSingle(),
    supabase.from('profile_photos').select('path, position').order('position'),
  ]);
  const p = check(profile) as { display_name: string | null; bio: string | null } | null;
  const q = check(priv) as { birth_date: string | null; radius_km: number | null } | null;
  const ph = (check(photos) as { path: string }[] | null) ?? [];
  return {
    profileId,
    displayName: p?.display_name ?? null,
    bio: p?.bio?.trim() ? p.bio : null,
    age: q?.birth_date ? ageFromBirthDate(q.birth_date) : null,
    photoPaths: ph.map((x) => x.path),
    radiusKm: q?.radius_km ?? null,
  };
}

/**
 * Monta o "cartão" do próprio perfil para a pré-visualização. Usa só o que o feed mostra a
 * quem vê: nome, idade, bio (se houver) e fotos. Motivos, distância e score dependem de quem vê, então ficam
 * de fora (nada inventado).
 */
export function previewCandidate(
  s: OwnSummary,
  card?: PublicCard | null,
  bioHiddenByModeration = false,
): Candidate {
  return {
    // M9-B: o card público vem do servidor (get_profile_card), com as mesmas regras de
    // visibilidade de quem vê: campo oculto e conteúdo em análise não aparecem
    intent: card?.intent ?? null,
    details: card?.details ?? null,
    prompts: card?.prompts ?? null,
    photos: card?.photos ?? null,
    // M11-C2: bloco food do próprio card (sem "em comum", sem horários e sem favoritos)
    food: card?.food ?? null,
    profile_id: s.profileId,
    display_name: s.displayName,
    age: s.age ?? 0,
    // M11-B: a bio vem do card do servidor (já moderada: em análise ou oculta = null), igual ao
    // que os outros recebem; servidor sem a chave `bio` cai na gravada. Marcada em análise, não
    // aparece em nenhum caso (D-34). Sem bio, o bloco "Sobre mim" some.
    bio: bioHiddenByModeration ? null : card && 'bio' in card ? bioText(card.bio) : bioText(s.bio),
    distance_km: null,
    score: 0,
    reasons: [],
    has_common_slot: false,
    photo_paths: s.photoPaths,
  };
}

export interface ConsentRecord {
  type: ConsentType;
  version: string;
  grantedAt: string;
}

/** Consentimentos ativos (o mais recente de cada tipo). */
export async function loadActiveConsentRecords(): Promise<ConsentRecord[]> {
  const rows =
    (check(
      await supabase
        .from('consents')
        .select('type, version, granted_at')
        .is('revoked_at', null)
        .order('granted_at', { ascending: false }),
    ) as { type: ConsentType; version: string; granted_at: string }[] | null) ?? [];
  const seen = new Set<ConsentType>();
  const out: ConsentRecord[] = [];
  for (const r of rows) {
    if (seen.has(r.type)) continue;
    seen.add(r.type);
    out.push({ type: r.type, version: r.version, grantedAt: r.granted_at });
  }
  return out;
}

/** Quantas pessoas o usuário bloqueou (RLS: só as próprias linhas). Nomes não são legíveis. */
export async function countBlocked(): Promise<number> {
  const { count, error } = await supabase
    .from('blocks')
    .select('blocked_id', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

/** Só a descrição pessoal (D-34), para a tela "Sobre você" e o passo do cadastro. */
export async function loadMyBio(): Promise<string> {
  const profileId = await uid();
  const row = check(
    await supabase.from('profiles').select('bio').eq('id', profileId).maybeSingle(),
  ) as { bio: string | null } | null;
  return row?.bio ?? '';
}

/**
 * Grava a descrição pessoal (D-34) pelo grant de coluna `bio` (sem migração). O gatilho
 * `profiles_moderate_bio` normaliza os espaços, recusa contatos (`answer_not_allowed`) e manda
 * para revisão quando preciso (só o autor vê "Em análise"). Vazia = sem descrição.
 */
export async function saveBio(bio: string): Promise<void> {
  const profileId = await uid();
  check(
    await supabase
      .from('profiles')
      .update({ bio: bioText(bio) })
      .eq('id', profileId),
  );
}

/**
 * Nome, bairro e (com consentimento ativo) gênero e "quero conhecer".
 * Sem consentimento, gênero/quero conhecer não entram no UPDATE — o gatilho do servidor
 * recusaria (consent required: genero_preferencia).
 */
export async function saveAbout(input: {
  displayName: string;
  neighborhood: string;
  gender: { gender: Gender; seeking: Gender[] } | null;
}): Promise<void> {
  const profileId = await uid();
  check(
    await supabase
      .from('profiles')
      .update({ display_name: input.displayName.trim() })
      .eq('id', profileId),
  );
  const values: Record<string, unknown> = { neighborhood: input.neighborhood.trim() || null };
  if (input.gender) {
    values.gender = input.gender.gender;
    values.seeking = input.gender.seeking;
  }
  check(await supabase.from('profile_private').update(values).eq('profile_id', profileId));
}

/** Data curta pt-BR (dd/mm/aaaa) a partir de um timestamp ISO. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

// Movida para onboarding-rules (UX-4): o envio calcula a posição a partir da lista do servidor.
export { firstFreePosition } from './onboarding-rules';
