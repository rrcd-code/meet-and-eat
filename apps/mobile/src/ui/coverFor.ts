import type { IconName } from './Button';
import { palette } from './theme';

/**
 * Capas ilustradas (DS-03): os restaurantes não têm imagem nos dados atuais, então a capa é um
 * gradiente da paleta + ícone + inicial do nome. Nada de fotos de banco de imagens.
 */
const COVERS: readonly { colors: [string, string]; icon: IconName }[] = [
  { colors: [palette.tomatoSoft, '#F8C9B5'], icon: 'restaurant' },
  { colors: [palette.basilSoft, '#BFDCC8'], icon: 'leaf' },
  { colors: ['#FCEFD2', '#F6D88E'], icon: 'cafe' },
  { colors: ['#F3E6DB', '#E2CDBB'], icon: 'wine' },
];

export function coverFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length]!;
}
