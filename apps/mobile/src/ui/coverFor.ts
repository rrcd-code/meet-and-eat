import type { IconName } from './Button';
import { mix, palette } from './theme';

/**
 * Capas ilustradas (DS-03): os restaurantes não têm imagem nos dados atuais, então a capa é um
 * gradiente da paleta + ícone + inicial do nome. Nada de fotos de banco de imagens.
 * M12-A: tons do tema Noite — superficie-2 tingida de brasa, maré e dendê.
 */
const COVERS: readonly { colors: [string, string]; icon: IconName }[] = [
  {
    colors: [palette.superficie2, mix(palette.brasa, palette.superficie2, 0.35)],
    icon: 'restaurant',
  },
  { colors: [palette.superficie2, mix(palette.mare, palette.superficie2, 0.3)], icon: 'leaf' },
  { colors: [palette.superficie2, mix(palette.dende, palette.superficie2, 0.3)], icon: 'cafe' },
  { colors: [palette.superficie, palette.linha], icon: 'wine' },
];

export function coverFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length]!;
}
