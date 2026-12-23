/**
 * "Comentário da curtida" no topo do chat (US-65): o que foi curtido e por quem. Puro, sem rede.
 * O servidor (get_match_like_comments) só entrega aos dois do match; o alvo é resolvido no card
 * público de quem é dono do conteúdo (o meu, se a outra pessoa curtiu; o dela, se eu curti).
 */
import type { MatchLikeComment } from './game';
import type { PublicCard } from './profile-extras';

export interface LikeTargetInfo {
  /** Foto: posição 1..n e caminho (para a miniatura). */
  photoNumber?: number;
  photoPath?: string;
  /** Resposta: a pergunta. */
  prompt?: string;
}

export function resolveLikeTarget(
  c: Pick<MatchLikeComment, 'target_kind' | 'target_ref' | 'target_removed'>,
  ownerCard: Pick<PublicCard, 'photos' | 'prompts'> | null,
): LikeTargetInfo {
  if (c.target_removed || !ownerCard) return {};
  if (c.target_kind === 'foto') {
    const photos = [...ownerCard.photos].sort((a, b) => a.position - b.position);
    const i = photos.findIndex((p) => p.id === c.target_ref);
    return i >= 0 ? { photoNumber: i + 1, photoPath: photos[i]?.path } : {};
  }
  if (c.target_kind === 'resposta') {
    const p = ownerCard.prompts.find((x) => x.id === c.target_ref);
    return p ? { prompt: p.prompt } : {};
  }
  return {};
}

export function likeContextSummary(
  c: Pick<MatchLikeComment, 'from_me' | 'target_kind' | 'target_removed'>,
  name: string,
  t: LikeTargetInfo,
): string {
  if (c.from_me) {
    if (c.target_removed) return `Você curtiu algo que não está mais no perfil de ${name}`;
    if (c.target_kind === 'foto')
      return t.photoNumber
        ? `Você curtiu a foto ${t.photoNumber} de ${name}`
        : `Você curtiu uma foto de ${name}`;
    if (c.target_kind === 'resposta')
      return t.prompt
        ? `Você curtiu a resposta “${t.prompt}” de ${name}`
        : `Você curtiu uma resposta de ${name}`;
    return `Você curtiu o perfil de ${name}`;
  }
  if (c.target_removed) return `${name} curtiu algo que não está mais no seu perfil`;
  if (c.target_kind === 'foto')
    return t.photoNumber ? `${name} curtiu sua foto ${t.photoNumber}` : `${name} curtiu sua foto`;
  if (c.target_kind === 'resposta')
    return t.prompt
      ? `${name} curtiu sua resposta “${t.prompt}”`
      : `${name} curtiu uma resposta sua`;
  return `${name} curtiu seu perfil`;
}
