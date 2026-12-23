// Capa do restaurante (Marco 10-C, D-24). Sem dependência do Supabase.
// Fonte da verdade: supabase/migrations/20261223020000_m10a_reads_signals_cover.sql — bucket PRIVADO
// `restaurant-covers` (5 MB, JPEG/PNG/WebP), caminho `<restaurant_id>/<uuid>.<ext>`, RPCs auditadas
// `restaurant_set_cover` (dono/gerente/admin) e `admin_moderate_restaurant_cover` (admin).
import { PHOTO_MAX_BYTES, PHOTO_MIN_BYTES, PHOTO_TYPES, type PanelRole } from './menu-view';

export const COVER_BUCKET = 'restaurant-covers';

/** Limites do bucket (file_size_limit 5242880, allowed_mime_types) e do servidor (mínimo 1 KB). */
export const COVER_MAX_BYTES = PHOTO_MAX_BYTES;
export const COVER_MIN_BYTES = PHOTO_MIN_BYTES;
export const COVER_TYPES = PHOTO_TYPES;
export const COVER_ACCEPT = Object.keys(COVER_TYPES).join(',');

/**
 * URL assinada curta: no máximo 60 s (critério M10A-03 no DECISION-LOG; QA #48 P2-1). A URL vale até expirar,
 * então capa trocada, removida ou oculta deixa de abrir em até 60 s. Renovada a cada 45 s, antes de vencer.
 */
export const COVER_URL_TTL_S = 60;
export const COVER_URL_REFRESH_MS = 45 * 1000;

/** Motivo da ocultação pelo admin (check do banco: 1 a 200 caracteres). */
export const COVER_REASON_MAX = 200;

export function validateCoverFile(file: { type: string; size: number }): string | null {
  if (!(file.type in COVER_TYPES)) return 'Use uma imagem JPEG, PNG ou WebP.';
  if (file.size < COVER_MIN_BYTES) return 'A imagem é pequena demais (mínimo de 1 KB).';
  if (file.size > COVER_MAX_BYTES) return 'A imagem pode ter no máximo 5 MB.';
  return null;
}

export function coverPath(restaurantId: string, uuid: string, type: string): string {
  const ext = COVER_TYPES[type];
  if (!ext) throw new Error('tipo de imagem inválido');
  return `${restaurantId}/${uuid.toLowerCase()}.${ext}`;
}

/** Dono, gerente e admin trocam/removem a capa; funcionário só vê (o servidor decide de qualquer forma). */
export function canEditCover(role: PanelRole | null | undefined): boolean {
  return role === 'dono' || role === 'gerente' || role === 'admin';
}

export const COVER_ERROR_TEXT: Record<string, string> = {
  not_allowed:
    'Seu papel neste restaurante não permite esta ação (ou o restaurante está inativo). Atualize a página.',
  'not authenticated': 'Sua sessão expirou. Entre novamente.',
  restaurant_not_found: 'Restaurante não encontrado.',
  cover_hidden:
    'A capa deste restaurante foi ocultada pela moderação. Uma nova capa só pode ser enviada depois que a administração liberar.',
  invalid_photo_path: 'Não foi possível salvar a capa. Tente de novo.',
  photo_not_uploaded: 'A imagem não chegou ao servidor. Tente de novo.',
  photo_too_small: 'A imagem é pequena demais (mínimo de 1 KB).',
  photo_upload_failed:
    'Não foi possível enviar a imagem. Confira o tipo (JPEG, PNG ou WebP) e o tamanho (até 5 MB).',
  photo_decode_failed: 'Não foi possível ler esta imagem. Tente outra.',
  photo_too_large: 'Mesmo reduzida, a imagem passou de 5 MB. Use uma imagem menor ou em JPEG.',
  invalid_photo: 'Imagem inválida. Use JPEG, PNG ou WebP de 1 KB a 5 MB.',
  invalid_reason: 'Escreva um motivo de até 200 caracteres.',
  invalid_value: 'Valor inválido.',
  cover_url_failed: 'Não foi possível carregar a capa agora.',
};

export const COVER_GENERIC_ERROR =
  'Não foi possível concluir. Verifique a conexão e tente novamente.';

export class CoverError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(COVER_ERROR_TEXT[code] ?? COVER_GENERIC_ERROR);
    this.name = 'CoverError';
    this.code = code;
  }
}

/** Texto neutro: nunca repassa a mensagem crua do servidor/Storage. */
export function coverErrorMessage(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
      ? error.code
      : error && typeof error === 'object' && 'message' in error
        ? String(error.message)
        : '';
  return COVER_ERROR_TEXT[code] ?? COVER_GENERIC_ERROR;
}
