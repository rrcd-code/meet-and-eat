/**
 * Tokens do design system do Meet & Eat — marca "Meet & Eat." (M12-A, D-35, PROPOSTA).
 * Fonte de verdade: docs/BRAND/tokens.json (o teste `src/__tests__/ui/brand.test.tsx` garante que
 * os valores abaixo são os mesmos de lá). Nomes iguais aos da marca, em camelCase: `superficie-2` → `superficie2`.
 *
 * O app abre no tema **Noite** (escuro, padrão). O tema **Dia** fica exportado para o painel web,
 * documentos e loja; o app ainda não troca de tema em tempo de execução.
 *
 * Contraste (WCAG 2.1): todo par texto/fundo usado no app é verificado em `ui/contrast.test.ts`.
 */
import type { TextStyle, ViewStyle } from 'react-native';

export interface BrandColors {
  /** Fundo da tela ("carvão da brasa" no escuro; papel de cardápio no claro). */
  carvao: string;
  /** Cartões, folhas e blocos do perfil sobre `carvao`. */
  superficie: string;
  /** Campos e blocos aninhados dentro de `superficie`. */
  superficie2: string;
  /**
   * Fundo das áreas com controles (`Section`) e do chip não selecionado: ≥1,5:1 contra `carvao`
   * (M14-A2, D-45). Nunca dentro de um cartão `superficie` (1,42:1).
   */
  superficieControle: string;
  /** Divisórias e bordas finas (nunca a única pista de estado). */
  linha: string;
  /** Contorno de controles (campos, chips): ≥3:1 sobre carvao, superficies e superficie-controle. */
  contorno: string;
  /** Divisórias e bordas de opções/avisos dentro das áreas de controles (≥3:1 contra superficie-controle). */
  divisorControle: string;
  /** Texto principal e o símbolo. */
  tinta: string;
  /** Texto secundário (legendas, metadados). */
  tintaSuave: string;
  /** Cor da marca: ação principal, o ponto do "Meet & Eat.", o que é "em comum". */
  brasa: string;
  /** Links e textos curtos em brasa sobre `superficie`. */
  brasaTexto: string;
  /** Acento quente: surpresa, destaques, selos (preenchimento). Nunca para erro. */
  dende: string;
  /** Dendê em texto (≥4,5:1 sobre as superfícies e superficie-controle). */
  dendeTexto: string;
  /** Acento frio: compatibilidade, confirmações. */
  mare: string;
  /** Somente erro e ação destrutiva, sempre com ícone e texto. */
  erro: string;
  /** Texto e ícones sobre fundo `brasa`. */
  sobreBrasa: string;
  /** Fundo do chip/célula selecionado (brasa no Noite, brasa-texto no Dia; M14-A2). */
  selecionado: string;
  /** Texto e check sobre `selecionado`. */
  sobreSelecionado: string;
}

export const themes: { noite: BrandColors; dia: BrandColors } = {
  noite: {
    carvao: '#0E0C0B',
    superficie: '#1A1614',
    superficie2: '#241E1B',
    superficieControle: '#3A312C',
    linha: '#3A312C',
    contorno: '#A09286',
    divisorControle: '#8A7D73',
    tinta: '#F6EFE6',
    tintaSuave: '#B8ADA3',
    brasa: '#F26B4B',
    brasaTexto: '#F58A6F',
    dende: '#F5A524',
    dendeTexto: '#F5A524',
    mare: '#3CC2B3',
    erro: '#FF7A7A',
    sobreBrasa: '#0E0C0B',
    selecionado: '#F26B4B',
    sobreSelecionado: '#0E0C0B',
  },
  dia: {
    carvao: '#FBF6EF',
    superficie: '#F4ECE1',
    superficie2: '#EADFD1',
    superficieControle: '#D8C7B1',
    linha: '#D6C8B8',
    contorno: '#6B5D52',
    divisorControle: '#786759',
    tinta: '#1E1714',
    tintaSuave: '#574B43',
    brasa: '#C4472A',
    brasaTexto: '#8E301B',
    dende: '#8A5700',
    dendeTexto: '#6B4300',
    mare: '#135A54',
    erro: '#8F1A12',
    sobreBrasa: '#FFFFFF',
    selecionado: '#8E301B',
    sobreSelecionado: '#FFFFFF',
  },
};

/** Paleta do tema ativo (Noite). */
export const palette = themes.noite;

/** Mistura `fg` sobre `bg` com opacidade `alpha` e devolve a cor sólida (#RRGGBB). */
export function mix(fg: string, bg: string, alpha: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(ch(fg, i) * alpha + ch(bg, i) * (1 - alpha))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  );
}

/** `#RRGGBB` + opacidade → `rgba(...)` (películas sobre foto). */
export function withAlpha(hex: string, alpha: number): string {
  const ch = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `rgba(${ch(1)}, ${ch(3)}, ${ch(5)}, ${alpha})`;
}

/**
 * Cores semânticas usadas pelas telas. As chaves são as do design system anterior (D-17), agora
 * apontando para os tokens da marca, para que nenhuma tela precise saber o hexadecimal.
 */
export const colors = {
  /** Ação principal (fundo do botão primário) e destaque em brasa. */
  primary: palette.brasa,
  /** Texto/ícone sobre `primary`. */
  primaryText: palette.sobreBrasa,
  /**
   * Brasa a 18% sobre `superficie`: avisos e destaques suaves ("em comum", banners). Não serve mais
   * para chip selecionado (1,29:1 contra o não selecionado, M14-30); o chip usa `chipSelectedBg`.
   */
  primarySoft: mix(palette.brasa, palette.superficie, 0.18),
  /** Links e textos curtos em brasa. */
  link: palette.brasaTexto,
  brand: palette.brasa,
  /** Acento dendê; texto por cima sempre `accentText`. */
  accent: palette.dende,
  accentText: palette.carvao,
  /** Dendê em texto (M14-A2). */
  accentInk: palette.dendeTexto,
  /** Maré: compatibilidade e confirmação. */
  success: palette.mare,
  successText: palette.carvao,
  /** Fundo do selo de afinidade: maré a 20% sobre `superficie`. */
  successSoft: mix(palette.mare, palette.superficie, 0.2),
  background: palette.carvao,
  surface: palette.superficie,
  /** Blocos aninhados dentro de um cartão. */
  surface2: palette.superficie2,
  text: palette.tinta,
  /** Texto secundário — `tinta-suave` (≥7:1 no tema Noite). */
  muted: palette.tintaSuave,
  error: palette.erro,
  errorSoft: mix(palette.erro, palette.superficie, 0.16),
  border: palette.linha,
  /** Contorno de controles (campos, chips): ≥3:1 contra `carvao`, `superficie` e `superficie-2`. */
  controlBorder: palette.contorno,
  /** Divisórias/bordas de opções e avisos dentro das áreas de controles (M14-A2). */
  controlDivider: palette.divisorControle,
  skeleton: palette.superficie2,
  /** M14-A2 (D-45): fundo das áreas com controles (`Section`): `superficie-controle`, ≥1,5:1 contra `background`. */
  areaBg: palette.superficieControle,
  /** Chip/célula/campo não selecionado: `superficie-controle`; sobre a área, distingue-se pela borda `controlBorder`. */
  chipBg: palette.superficieControle,
  /** Chip/célula selecionado: `selecionado` sólido (≥3:1 contra `chipBg`, M14-30). */
  chipSelectedBg: palette.selecionado,
  /** Texto e check do chip selecionado: `sobre-selecionado` (6,49:1 no tema Noite). */
  chipSelectedText: palette.sobreSelecionado,
  /** Película sobre foto e fundo de folhas modais. */
  overlay: withAlpha(palette.carvao, 0.72),
} as const;

/** Espaçamentos da marca (grade de 4px): `espaco-1` … `espaco-8`. */
export const espaco = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24, 8: 32 } as const;

/**
 * Escala legada usada pelas telas, sobre os tokens da marca
 * (xs=espaco-1, sm=espaco-2, md=espaco-4, lg=espaco-6, xl=espaco-8).
 */
export const spacing = {
  xxs: 2,
  xs: espaco[1],
  sm: espaco[2],
  smd: espaco[3],
  md: espaco[4],
  lg: espaco[6],
  xl: espaco[8],
  xxl: 48,
} as const;

/** Raios da marca. */
export const raio = { chip: 999, campo: 12, cartao: 20, foto: 28 } as const;

/** Raios legados (md=raio-campo, lg=raio-cartao, xl=raio-foto, pill=raio-chip). */
export const radii = {
  sm: 8,
  md: raio.campo,
  lg: raio.cartao,
  xl: raio.foto,
  pill: raio.chip,
} as const;

/** Alvo mínimo de toque (Android: 48dp). */
export const touch = { min: 48, iconCircle: 56, iconCircleLg: 64 } as const;

/** Famílias carregadas em `app/_layout.tsx` (Bricolage Grotesque + Plus Jakarta Sans, OFL). */
export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
} as const;

/**
 * Estilos tipográficos da marca (docs/BRAND/tokens.json → type.groups).
 * Com fontes customizadas no Android, o peso vem da família — não use `fontWeight` junto.
 */
export const marcaType = {
  marca: { fontFamily: fonts.display, fontSize: 40, lineHeight: 40, letterSpacing: -0.8 },
  tituloTela: { fontFamily: fonts.displayBold, fontSize: 28, lineHeight: 32, letterSpacing: -0.3 },
  nomePerfil: { fontFamily: fonts.displayBold, fontSize: 26, lineHeight: 30, letterSpacing: -0.2 },
  tituloBloco: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22 },
  corpo: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  corpoForte: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  legenda: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  selo: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 16 },
} satisfies Record<string, TextStyle>;

/**
 * Escala usada pelas telas (nomes legados sobre os estilos da marca).
 * Corpo nunca abaixo de 16; legendas e metadados em 14.
 */
export const type = {
  ...marcaType,
  display: { ...marcaType.nomePerfil, fontFamily: fonts.display, fontSize: 30, lineHeight: 34 },
  title: marcaType.tituloTela,
  heading: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 28 },
  subheading: marcaType.tituloBloco,
  body: marcaType.corpo,
  bodyStrong: marcaType.corpoForte,
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  caption: marcaType.legenda,
  button: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20 },
} satisfies Record<string, TextStyle>;

/**
 * Sem sombras na marca: a profundidade vem da troca carvao → superficie → superficie-2.
 * As chaves ficam (vazias) para as telas que ainda espalham `...shadows.card`.
 */
export const shadows: Record<'none' | 'card' | 'raised' | 'modal', ViewStyle> = {
  none: {},
  card: {},
  raised: {},
  modal: {},
};

/** Durações de animação (ms). Com "reduzir movimento" ativo, use `motion.reduced`. */
export const motion = { fast: 120, base: 200, slow: 320, reduced: 0 } as const;
