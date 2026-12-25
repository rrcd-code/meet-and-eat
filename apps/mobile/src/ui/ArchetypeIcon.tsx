/**
 * Ícones da identidade gastronômica, um por arquétipo (M14-A2, D-46). Desenhos ORIGINAIS deste
 * repositório (PROPOSTA, PENDENTES DE APROVAÇÃO do dono, R-I3): traço + uma forma em destaque, no
 * estilo das ilustrações da marca (círculos, meias-luas e pílulas, D35-05). Nenhum pacote de ícones
 * novo e nada copiado de outro app.
 *
 * O ícone é decorativo (M14-35): fica fora da árvore de acessibilidade e o texto do rótulo não muda.
 * Viewbox 24×24; tamanho padrão 20dp.
 */
import type { ArchetypeKey } from '@meet-and-eat/shared';
import type { ReactNode } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors } from './theme';

interface Paint {
  /** Traço (contorno do desenho). */
  ink: string;
  /** Forma em destaque. */
  accent: string;
}

/**
 * Desenho por arquétipo. `Record` exaustivo: o `tsc` falha se aparecer um arquétipo sem ícone.
 * A1 bússola · A2 dois copos brindando · A3 cloche · A4 vela entre duas taças ·
 * A5 sol nascendo atrás da xícara · A6 alvo com garfo · A7 prato dividido em porções.
 */
export const ARCHETYPE_DRAWINGS: Record<ArchetypeKey, (p: Paint) => ReactNode> = {
  // A1 explorador — bússola; a metade norte da agulha em destaque
  A1: ({ ink, accent }) => (
    <G>
      <Circle cx="12" cy="12" r="9" fill="none" stroke={ink} />
      <Path d="M12 5.5 L14.4 12 L9.6 12 Z" fill={accent} stroke="none" />
      <Path d="M9.6 12 L12 18.5 L14.4 12" fill="none" stroke={ink} />
      <Circle cx="12" cy="12" r="1.2" fill={ink} stroke="none" />
    </G>
  ),
  // A2 boêmio — dois copos se tocando, com faíscas do brinde
  A2: ({ ink, accent }) => (
    <G>
      <Path
        d="M3.6 11.2 L10 10.3 L10.2 14.2 Q10.3 16.6 8 16.9 L7 17 Q4.6 17.2 4.3 14.8 Z"
        fill={accent}
        stroke="none"
      />
      <Path
        d="M3.2 7.8 L9.8 6.8 L10.2 14.2 Q10.3 16.6 8 16.9 L7 17 Q4.6 17.2 4.3 14.8 Z"
        fill="none"
        stroke={ink}
      />
      <Path
        d="M20.4 11.2 L14 10.3 L13.8 14.2 Q13.7 16.6 16 16.9 L17 17 Q19.4 17.2 19.7 14.8 Z"
        fill={accent}
        stroke="none"
      />
      <Path
        d="M20.8 7.8 L14.2 6.8 L13.8 14.2 Q13.7 16.6 16 16.9 L17 17 Q19.4 17.2 19.7 14.8 Z"
        fill="none"
        stroke={ink}
      />
      <Path d="M12 2.2 V4.2 M9.2 3 L10 4.4 M14.8 3 L14 4.4" fill="none" stroke={ink} />
      <Path d="M5 20.5 H19" fill="none" stroke={ink} />
    </G>
  ),
  // A3 apreciador — cloche (tampa de prato) com o puxador em destaque
  A3: ({ ink, accent }) => (
    <G>
      <Path d="M4 16.5 A8 8 0 0 1 20 16.5 Z" fill="none" stroke={ink} />
      <Circle cx="12" cy="6.6" r="1.9" fill={accent} stroke="none" />
      <Path d="M2.5 19.5 H21.5" fill="none" stroke={ink} />
      <Path d="M7.6 14 A4.8 4.8 0 0 1 10.6 11" fill="none" stroke={ink} />
    </G>
  ),
  // A4 romântico — vela acesa entre duas taças; a chama em destaque
  A4: ({ ink, accent }) => (
    <G>
      <Path
        d="M12 3.2 C13.8 5.2 13.8 7.4 12 8.6 C10.2 7.4 10.2 5.2 12 3.2 Z"
        fill={accent}
        stroke="none"
      />
      <Rect x="10.3" y="10.2" width="3.4" height="9.3" rx="1.2" fill="none" stroke={ink} />
      <Path
        d="M2.8 9 H7.8 Q7.8 13.2 5.3 13.2 Q2.8 13.2 2.8 9 Z M5.3 13.2 V18.6 M3.6 19.5 H7"
        fill="none"
        stroke={ink}
      />
      <Path
        d="M16.2 9 H21.2 Q21.2 13.2 18.7 13.2 Q16.2 13.2 16.2 9 Z M18.7 13.2 V18.6 M17 19.5 H20.4"
        fill="none"
        stroke={ink}
      />
    </G>
  ),
  // A5 diurno — sol nascendo atrás de uma xícara; o sol em destaque
  A5: ({ ink, accent }) => (
    <G>
      <Circle cx="16.6" cy="7.2" r="3.1" fill={accent} stroke="none" />
      <Path
        d="M16.6 1.6 V2.6 M21.2 3.4 L20.5 4.1 M22.6 7.2 H21.6 M12 3.4 L12.7 4.1"
        fill="none"
        stroke={ink}
      />
      <Path d="M3 11 H14 V14.6 Q14 18.6 10 18.6 H7 Q3 18.6 3 14.6 Z" fill="none" stroke={ink} />
      <Path
        d="M14 12.4 H15.4 Q17.6 12.4 17.6 14.6 Q17.6 16.8 15.4 16.8 H14"
        fill="none"
        stroke={ink}
      />
      <Path d="M2 21 H18.5" fill="none" stroke={ink} />
    </G>
  ),
  // A6 certeiro — alvo com o garfo cravado; o centro em destaque
  A6: ({ ink, accent }) => (
    <G>
      <Circle cx="11" cy="13" r="8.5" fill="none" stroke={ink} />
      <Circle cx="11" cy="13" r="4.8" fill="none" stroke={ink} />
      <Circle cx="11" cy="13" r="1.9" fill={accent} stroke="none" />
      <Path d="M12.4 11.6 L19.6 4.4" fill="none" stroke={ink} />
      <Path d="M18 2.2 L18.8 5.2 L21.8 6 M20 1.6 L20.4 3.6 L22.4 4" fill="none" stroke={ink} />
    </G>
  ),
  // A7 versátil — prato dividido em três porções; uma porção em destaque
  A7: ({ ink, accent }) => (
    <G>
      <Circle cx="12" cy="12" r="9.2" fill="none" stroke={ink} />
      <Path d="M12 12 V5.8 A6.2 6.2 0 0 1 17.37 15.1 Z" fill={accent} stroke="none" />
      <Circle cx="12" cy="12" r="6.2" fill="none" stroke={ink} />
      <Path d="M12 12 V5.8 M12 12 L17.37 15.1 M12 12 L6.63 15.1" fill="none" stroke={ink} />
    </G>
  ),
};

export function ArchetypeIcon({
  archetype,
  size = 20,
  color = colors.text,
  accent = colors.brand,
}: {
  archetype: ArchetypeKey;
  size?: number;
  /** Cor do traço (padrão `tinta`). */
  color?: string;
  /** Cor da forma em destaque (padrão `brasa`). No cartão sobre foto, use a mesma do texto. */
  accent?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      testID={`archetype-icon-${archetype}`}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <G strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        {ARCHETYPE_DRAWINGS[archetype]({ ink: color, accent })}
      </G>
    </Svg>
  );
}
