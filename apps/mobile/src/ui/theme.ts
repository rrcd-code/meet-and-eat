/**
 * Tokens do design system do Meet & Eat (Marco UX, D-17).
 * Fonte de verdade: docs/DESIGN/DESIGN-SYSTEM.md — qualquer valor novo entra lá primeiro.
 *
 * Contraste (WCAG 2.1) verificado em docs/DESIGN/DESIGN-SYSTEM.md §2.
 * Regra de uso: `tomato` (#E4572E) é cor de MARCA para formas, ícones e ilustração (≥3:1, não-texto);
 * texto e botões com texto branco usam `primary` (#B93A16, 5,71:1 com branco).
 */
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const palette = {
  /** Tomate maduro — marca (logo, ícones grandes, ilustrações). Não usar para texto pequeno. */
  tomato: '#E4572E',
  /** Tomate assado — ação primária e texto de destaque (AA com branco e com o fundo). */
  tomatoDeep: '#B93A16',
  /** Tomate claro — fundo de chip selecionado / realce suave. */
  tomatoSoft: '#FDE7DD',
  /** Manjericão — sucesso, compatibilidade, confirmação. */
  basil: '#2E6B45',
  basilDeep: '#1F5134',
  basilSoft: '#E3F1E7',
  /** Maracujá — acento pontual (selo, estrela, novidade). Só com texto carvão por cima. */
  passionfruit: '#F2B134',
  /** Farinha — fundo do app. */
  flour: '#FFF8F0',
  white: '#FFFFFF',
  /** Carvão — texto principal. */
  charcoal: '#2A1E1A',
  /** Canela — texto secundário. */
  cinnamon: '#6E5A50',
  /** Linha de borda e divisores (decorativo, não carrega informação sozinho). */
  crust: '#EADBD0',
  /** Contorno de controles (campos, chips): ≥3:1 contra fundo e superfície (WCAG 1.4.11). */
  clay: '#957B6E',
  /** Fundo de esqueleto de carregamento. */
  dough: '#F3E6DB',
  error: '#B3261E',
  errorSoft: '#FCE8E6',
} as const;

/**
 * Cores semânticas. As chaves antigas (primary, primaryText, background, surface, text, muted,
 * error, border) continuam existindo para não quebrar telas que ainda não migraram.
 */
export const colors = {
  primary: palette.tomatoDeep,
  primaryText: palette.white,
  primarySoft: palette.tomatoSoft,
  brand: palette.tomato,
  accent: palette.passionfruit,
  success: palette.basil,
  successText: palette.white,
  successSoft: palette.basilSoft,
  background: palette.flour,
  surface: palette.white,
  text: palette.charcoal,
  muted: palette.cinnamon,
  error: palette.error,
  errorSoft: palette.errorSoft,
  border: palette.crust,
  controlBorder: palette.clay,
  skeleton: palette.dough,
  overlay: 'rgba(42, 30, 26, 0.55)',
} as const;

/** Escala de 4 em 4 (com 8 como passo principal). */
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

/** Raios por hierarquia: quanto maior o objeto, maior o raio. */
export const radii = { sm: 8, md: 12, lg: 20, xl: 28, pill: 999 } as const;

/** Alvo mínimo de toque (Android: 48dp). */
export const touch = { min: 48, iconCircle: 56, iconCircleLg: 64 } as const;

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
} as const;

/**
 * Escala tipográfica (sp). Display em Bricolage Grotesque; texto em Figtree.
 * Com fontes customizadas no Android, o peso vem da família — não use `fontWeight` junto.
 */
export const type = {
  display: { fontFamily: fonts.display, fontSize: 34, lineHeight: 40, letterSpacing: -0.5 },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 28 },
  subheading: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  button: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20 },
} satisfies Record<string, TextStyle>;

function shadow(elevation: number, opacity: number, radius: number, y: number): ViewStyle {
  return Platform.select<ViewStyle>({
    android: { elevation },
    default: {
      shadowColor: palette.charcoal,
      shadowOpacity: opacity,
      shadowRadius: radius,
      shadowOffset: { width: 0, height: y },
    },
  });
}

/** Elevação: 3 níveis apenas (cartão, flutuante, modal). Sombra tingida de carvão, nunca cinza puro. */
export const shadows = {
  none: {} as ViewStyle,
  card: shadow(2, 0.08, 8, 2),
  raised: shadow(6, 0.12, 16, 6),
  modal: shadow(12, 0.18, 24, 12),
} as const;

/** Durações de animação (ms). Com "reduzir movimento" ativo, use `motion.reduced`. */
export const motion = { fast: 120, base: 200, slow: 320, reduced: 0 } as const;
