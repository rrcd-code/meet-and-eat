// Cardápio do painel (Marco 8-A, painel, D-18 US-38..41): tipos, textos, validação e formatação. Sem Supabase.
// Fonte da verdade: supabase/migrations/20261222000000_m8a_roles_menu.sql (RPCs, limites e códigos de erro).

export type PanelRole = 'dono' | 'gerente' | 'funcionario' | 'admin';

/** Linha de `restaurant_get_menu`: categoria vazia vem com item nulo. */
export interface MenuRow {
  category_id: string;
  category_name: string;
  category_position: number;
  item_id: string | null;
  item_name: string | null;
  description: string | null;
  price_cents: number | null;
  tags: string[] | null;
  photo_path: string | null;
  item_position: number | null;
  is_available: boolean | null;
  hidden_by_admin: boolean | null;
  hidden_reason: string | null;
  updated_at: string | null;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  priceCents: number;
  tags: string[];
  photoPath: string | null;
  isAvailable: boolean;
  hiddenByAdmin: boolean;
  hiddenReason: string | null;
}

export interface MenuCategory {
  id: string;
  name: string;
  position: number;
  items: MenuItem[];
}

export interface MenuTag {
  key: string;
  label: string;
}

/** Agrupa as linhas por categoria, mantendo a ordem do servidor (posição da categoria e do item). */
export function groupMenu(rows: MenuRow[]): MenuCategory[] {
  const out: MenuCategory[] = [];
  const byId = new Map<string, MenuCategory>();
  for (const r of rows) {
    let cat = byId.get(r.category_id);
    if (!cat) {
      cat = { id: r.category_id, name: r.category_name, position: r.category_position, items: [] };
      byId.set(r.category_id, cat);
      out.push(cat);
    }
    if (r.item_id) {
      cat.items.push({
        id: r.item_id,
        categoryId: r.category_id,
        name: r.item_name ?? '',
        description: r.description ?? '',
        priceCents: r.price_cents ?? 0,
        tags: r.tags ?? [],
        photoPath: r.photo_path,
        isAvailable: r.is_available !== false,
        hiddenByAdmin: r.hidden_by_admin === true,
        hiddenReason: r.hidden_reason,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Papéis (CONFIRMADO C-6 / D19-03; matriz M8A-10). A autorização real é do servidor; aqui só a interface.
// ---------------------------------------------------------------------------
export function roleLabel(role: string | null | undefined): string {
  if (role === 'dono') return 'Dono';
  if (role === 'gerente') return 'Gerente';
  if (role === 'funcionario') return 'Funcionário';
  if (role === 'admin') return 'Admin da plataforma';
  return '—';
}

/** Criar, editar, excluir itens/categorias e fotos: dono, gerente e admin. */
export function canEditMenu(role: PanelRole | null | undefined): boolean {
  return role === 'dono' || role === 'gerente' || role === 'admin';
}

/** Ligar/desligar "Disponível": todos os papéis (o funcionário não mexe em item oculto pela moderação). */
export function canToggleAvailability(role: PanelRole | null | undefined, item: MenuItem): boolean {
  if (!role) return false;
  if (role === 'funcionario') return !item.hiddenByAdmin;
  return true;
}

/** Confirmar/recusar pedidos de reserva: dono, gerente e admin (D19-03). */
export function canDecideReservations(role: PanelRole | null | undefined): boolean {
  return role === 'dono' || role === 'gerente' || role === 'admin';
}

// ---------------------------------------------------------------------------
// Preço (R$ 0,01–9.999,99, em centavos — PROPOSTA OQ-D18-03 / M8A-05)
// ---------------------------------------------------------------------------
export const PRICE_MIN_CENTS = 1;
export const PRICE_MAX_CENTS = 999_999;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatBRL(cents: number): string {
  // Intl usa espaço não separável entre "R$" e o valor; normaliza para espaço comum (leitura e testes)
  return brl.format(cents / 100).replace(/\u00a0/g, ' ');
}

/** Valor sem símbolo para preencher o campo de edição: 1250 → "12,50". */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

/**
 * Lê o preço digitado ("12,50", "12.50", "R$ 1.234,56", "1234") e devolve centavos, ou null se inválido.
 * Aceita no máximo 2 casas decimais; não arredonda.
 */
export function parsePrice(input: string): number | null {
  let s = input.replace(/R\$/i, '').replace(/\s/g, '');
  if (s === '') return null;
  if (s.includes(',')) {
    // formato brasileiro: ponto é milhar, vírgula é decimal
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(s)) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    return null;
  }
  const [int, dec = ''] = s.split('.');
  const cents = Number(int) * 100 + Number(dec.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

// ---------------------------------------------------------------------------
// Formulários (limites iguais aos do servidor)
// ---------------------------------------------------------------------------
export const ITEM_NAME_MAX = 80;
export const ITEM_DESCRIPTION_MAX = 300;
export const CATEGORY_NAME_MAX = 40;

export interface ItemForm {
  name: string;
  description: string;
  price: string;
  categoryId: string;
  tags: string[];
  isAvailable: boolean;
}

export type ItemFormErrors = Partial<
  Record<'name' | 'description' | 'price' | 'categoryId', string>
>;

export function validateItem(form: ItemForm): ItemFormErrors {
  const errors: ItemFormErrors = {};
  const name = form.name.trim();
  if (name.length === 0) errors.name = 'Informe o nome do item.';
  else if (name.length > ITEM_NAME_MAX)
    errors.name = `O nome pode ter no máximo ${ITEM_NAME_MAX} caracteres.`;
  if (form.description.trim().length > ITEM_DESCRIPTION_MAX)
    errors.description = `A descrição pode ter no máximo ${ITEM_DESCRIPTION_MAX} caracteres.`;
  const cents = parsePrice(form.price);
  if (form.price.trim() === '') errors.price = 'Informe o preço.';
  else if (cents === null) errors.price = 'Preço inválido. Use o formato 12,50.';
  else if (cents < PRICE_MIN_CENTS || cents > PRICE_MAX_CENTS)
    errors.price = 'O preço deve ficar entre R$ 0,01 e R$ 9.999,99.';
  if (!form.categoryId) errors.categoryId = 'Escolha a categoria.';
  return errors;
}

export function validateCategoryName(value: string): string | null {
  const name = value.trim();
  if (name.length === 0) return 'Informe o nome da categoria.';
  if (name.length > CATEGORY_NAME_MAX)
    return `O nome pode ter no máximo ${CATEGORY_NAME_MAX} caracteres.`;
  return null;
}

// ---------------------------------------------------------------------------
// Foto (US-39 / M8A-06): JPEG/PNG/WebP, 1 KB–5 MB, sem EXIF (reencode no painel)
// ---------------------------------------------------------------------------
export const MENU_PHOTO_BUCKET = 'menu-photos';
export const PHOTO_MIN_BYTES = 1024;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES: Record<string, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Checagem antes de abrir o arquivo (o servidor repete tipo e tamanho no bucket). */
export function validatePhotoFile(file: { type: string; size: number }): string | null {
  if (!(file.type in PHOTO_TYPES)) return 'Use uma foto JPEG, PNG ou WebP.';
  if (file.size < PHOTO_MIN_BYTES) return 'A foto é pequena demais (mínimo de 1 KB).';
  if (file.size > PHOTO_MAX_BYTES) return 'A foto pode ter no máximo 5 MB.';
  return null;
}

/** Caminho no bucket: <restaurant_id>/<item_id>/<uuid>.<ext> (o servidor confere o formato). */
export function photoPath(
  restaurantId: string,
  itemId: string,
  uuid: string,
  type: string,
): string {
  const ext = PHOTO_TYPES[type];
  if (!ext) throw new Error('tipo de foto inválido');
  return `${restaurantId}/${itemId}/${uuid.toLowerCase()}.${ext}`;
}

// ---------------------------------------------------------------------------
// Erros do servidor (P0001: a mensagem é o código)
// ---------------------------------------------------------------------------
export const MENU_ERROR_TEXT: Record<string, string> = {
  not_allowed:
    'Seu papel neste restaurante não permite esta ação (ou o restaurante está inativo). A lista foi atualizada.',
  'not authenticated': 'Sua sessão expirou. Entre novamente.',
  invalid_name: 'Nome inválido. Confira o tamanho do texto.',
  invalid_description: 'A descrição pode ter no máximo 300 caracteres.',
  invalid_price: 'O preço deve ficar entre R$ 0,01 e R$ 9.999,99.',
  invalid_position: 'Posição inválida.',
  invalid_tag: 'Uma das etiquetas não existe mais. Recarregue a página.',
  invalid_value: 'Valor inválido.',
  restaurant_unavailable: 'Restaurante não encontrado.',
  category_not_found: 'A categoria não existe mais. A lista foi atualizada.',
  category_exists: 'Já existe uma categoria com esse nome.',
  category_not_empty: 'Mova ou exclua os itens desta categoria antes de excluí-la.',
  menu_limit_reached: 'Limite do cardápio atingido (30 categorias ou 300 itens).',
  item_not_found: 'O item não existe mais. A lista foi atualizada.',
  item_hidden: 'Este item foi ocultado pela moderação e não pode ser alterado por aqui.',
  photo_not_uploaded: 'A foto não chegou ao servidor. Tente de novo.',
  photo_too_small: 'A foto é pequena demais (mínimo de 1 KB).',
  invalid_photo_path: 'Não foi possível salvar a foto. Tente de novo.',
  photo_upload_failed:
    'Não foi possível enviar a foto. Confira o tipo (JPEG, PNG ou WebP) e o tamanho (até 5 MB).',
  photo_decode_failed: 'Não foi possível ler esta imagem. Tente outra foto.',
  photo_too_large: 'Mesmo reduzida, a foto passou de 5 MB. Use uma foto menor ou em JPEG.',
  invalid_photo: 'Foto inválida. Use JPEG, PNG ou WebP de 1 KB a 5 MB.',
};

export const MENU_GENERIC_ERROR =
  'Não foi possível concluir. Verifique a conexão e tente novamente.';

export class MenuError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? MENU_ERROR_TEXT[code] ?? MENU_GENERIC_ERROR);
    this.name = 'MenuError';
    this.code = code;
  }
}

export function menuErrorMessage(error: unknown): string {
  if (error instanceof MenuError) return error.message;
  const code =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  return MENU_ERROR_TEXT[code] ?? MENU_GENERIC_ERROR;
}

export function menuErrorCode(error: unknown): string {
  if (error instanceof MenuError) return error.code;
  return error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
}
