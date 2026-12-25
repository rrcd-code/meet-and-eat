import { readFileSync } from 'fs';
import { resolve } from 'path';
import { colors, mix, palette, themes, type BrandColors } from '@/ui/theme';

/** Luminância relativa e razão de contraste (WCAG 2.1). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_AA = 4.5;
const NON_TEXT = 3;

describe('Contraste dos pares usados no app — tema Noite (M12-A, D-35)', () => {
  it.each([
    ['texto principal no fundo', colors.text, colors.background],
    ['texto principal no cartão', colors.text, colors.surface],
    ['texto principal em bloco aninhado', colors.text, colors.surface2],
    ['texto secundário (tinta-suave) no fundo', colors.muted, colors.background],
    ['texto secundário (tinta-suave) no cartão', colors.muted, colors.surface],
    ['texto secundário em bloco aninhado / esqueleto', colors.muted, colors.surface2],
    ['rótulo do botão primário (sobre-brasa em brasa)', colors.primaryText, colors.primary],
    ['botão secundário/ghost em brasa no fundo', colors.primary, colors.background],
    ['brasa como texto no cartão', colors.primary, colors.surface],
    ['link (brasa-texto) no cartão', colors.link, colors.surface],
    ['destaque em brasa sobre brasa 18% (avisos)', colors.primary, colors.primarySoft],
    [
      'chip selecionado (sobre-brasa em brasa sólido, M14-A2)',
      colors.chipSelectedText,
      colors.chipSelectedBg,
    ],
    ['chip não selecionado (tinta em superficie-2, M14-A2)', colors.text, colors.chipBg],
    ['chip "em comum" (tinta sobre brasa 18%)', colors.text, colors.primarySoft],
    ['selo de afinidade (maré sobre maré 20%)', colors.success, colors.successSoft],
    ['texto sobre maré', colors.successText, colors.success],
    ['maré no cartão ("Por que combinam", motivo)', colors.success, colors.surface],
    ['texto sobre dendê', colors.accentText, colors.accent],
    ['erro em linha', colors.error, colors.errorSoft],
    ['erro no cartão (passo que não aconteceu)', colors.error, colors.surface],
    ['toast de erro', colors.surface, colors.error],
    ['toast informativo', colors.surface, colors.text],
    ['bolha minha no chat', colors.primaryText, colors.primary],
    // pior caso da película sobre foto: carvão a 72% sobre uma foto branca
    ['texto sobre a película da foto', colors.text, mix('#0E0C0B', '#FFFFFF', 0.72)],
  ])('%s atinge AA (≥4,5:1)', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it.each([
    ['contorno de campo/chip no fundo', colors.controlBorder, colors.background],
    ['contorno de campo/chip no cartão', colors.controlBorder, colors.surface],
    ['contorno de campo/chip em bloco aninhado', colors.controlBorder, colors.surface2],
    ['borda brasa do chip "em comum" no cartão', colors.brand, colors.surface],
    ['marca/ícones em brasa no fundo', colors.brand, colors.background],
    ['ícone de passo concluído (maré)', colors.success, colors.surface],
  ])('%s atinge 3:1 (elemento não textual)', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(NON_TEXT);
  });
});

describe.each(Object.entries(themes))('Pares da marca — tema %s', (_id, t: BrandColors) => {
  it.each([
    ['tinta/carvao', t.tinta, t.carvao],
    ['tinta/superficie', t.tinta, t.superficie],
    ['tinta/superficie-2', t.tinta, t.superficie2],
    ['tinta-suave/carvao', t.tintaSuave, t.carvao],
    ['tinta-suave/superficie', t.tintaSuave, t.superficie],
    ['sobre-brasa/brasa', t.sobreBrasa, t.brasa],
    ['brasa-texto/superficie', t.brasaTexto, t.superficie],
    ['mare/superficie', t.mare, t.superficie],
    ['dende/superficie', t.dende, t.superficie],
    ['erro/superficie', t.erro, t.superficie],
  ])('%s ≥ 4,5:1', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it.each([
    ['contorno/carvao', t.contorno, t.carvao],
    ['contorno/superficie', t.contorno, t.superficie],
    ['contorno/superficie-2', t.contorno, t.superficie2],
    ['contorno/superficie-controle', t.contorno, t.superficieControle],
  ])('%s ≥ 3:1 (elemento não textual)', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(NON_TEXT);
  });
});

// ---------------------------------------------------------------------------------------------
// M14-A2 (D-45 §6.2, D-46 M14-37): tokens de contraste lendo docs/BRAND/tokens.json nos temas
// Noite (dark) e Dia (light). Critérios M14-29 a M14-32 e M14-37. Alvos (QA68-9b): área/fundo
// ≥1,5 (distinção visual, não WCAG); borda de controle ≥3 (1.4.11); selecionado × não
// selecionado ≥3; texto ≥4,5 (1.4.3).
// ---------------------------------------------------------------------------------------------
type TokenFile = { color: { tokens: { name: string; value: { dark: string; light: string } }[] } };
const tokenFile = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../../docs/BRAND/tokens.json'), 'utf8'),
) as TokenFile;
const tok = (name: string, theme: 'dark' | 'light'): string => {
  const t = tokenFile.color.tokens.find((x) => x.name === name);
  if (!t) throw new Error(`token ${name} ausente em tokens.json`);
  return t.value[theme];
};
const AREA = 1.5;

const THEMES = [
  ['Noite', 'dark'],
  ['Dia', 'light'],
] as const;

describe('M14-29 — tokens da §6.2 (main 6c08fb6) e papéis do app', () => {
  it.each([
    ['superficie-controle', '#3A312C', '#D8C7B1'],
    ['contorno', '#A09286', '#6B5D52'],
    ['divisor-controle', '#8A7D73', '#786759'],
    ['selecionado', '#F26B4B', '#8E301B'],
    ['sobre-selecionado', '#0E0C0B', '#FFFFFF'],
    ['tinta-suave', '#B8ADA3', '#574B43'],
    ['erro', '#FF7A7A', '#8F1A12'],
    ['brasa-texto', '#F58A6F', '#8E301B'],
    ['mare', '#3CC2B3', '#135A54'],
    ['dende-texto', '#F5A524', '#6B4300'],
  ])('%s = %s (Noite) / %s (Dia)', (name, dark, light) => {
    expect(tok(name, 'dark')).toBe(dark);
    expect(tok(name, 'light')).toBe(light);
  });

  it('selecionado = brasa no Noite; dende-texto = dende no Noite', () => {
    expect(tok('selecionado', 'dark')).toBe(tok('brasa', 'dark'));
    expect(tok('dende-texto', 'dark')).toBe(tok('dende', 'dark'));
  });

  it.each([
    ['fundo da área (Section)', colors.areaBg, 'superficie-controle'],
    ['fundo do chip/campo/célula/opção', colors.chipBg, 'superficie-controle'],
    ['borda do chip/campo/célula', colors.controlBorder, 'contorno'],
    ['divisória/borda de opção e aviso na área', colors.controlDivider, 'divisor-controle'],
    ['fundo do selecionado', colors.chipSelectedBg, 'selecionado'],
    ['texto/check do selecionado', colors.chipSelectedText, 'sobre-selecionado'],
    ['dica da área', colors.muted, 'tinta-suave'],
    ['link e rótulo dos botões ghost/secundário', colors.link, 'brasa-texto'],
    ['erro', colors.error, 'erro'],
    ['sucesso/maré', colors.success, 'mare'],
    ['dendê em texto', colors.accentInk, 'dende-texto'],
    ['ícone da identidade (traço)', colors.text, 'tinta'],
    ['ícone da identidade (destaque)', colors.brand, 'brasa'],
  ])('%s usa %s (tema Noite)', (_n, value, name) => {
    expect(value).toBe(tok(name, 'dark'));
  });
});

describe.each(THEMES)('M14-30 — tabela de razões da §6.2 — tema %s', (_label, theme) => {
  const t = (name: string) => tok(name, theme);
  it.each([
    ['superficie-controle', 'carvao', AREA],
    ['tinta', 'superficie-controle', TEXT_AA],
    ['tinta-suave', 'superficie-controle', TEXT_AA],
    ['erro', 'superficie-controle', TEXT_AA],
    ['brasa-texto', 'superficie-controle', TEXT_AA],
    ['mare', 'superficie-controle', TEXT_AA],
    ['dende-texto', 'superficie-controle', TEXT_AA],
    ['contorno', 'superficie-controle', NON_TEXT],
    ['contorno', 'carvao', NON_TEXT],
    ['divisor-controle', 'superficie-controle', NON_TEXT],
    ['selecionado', 'superficie-controle', NON_TEXT],
    ['sobre-selecionado', 'selecionado', TEXT_AA],
    ['selecionado', 'carvao', NON_TEXT],
  ] as const)('%s / %s ≥ %s:1', (fg, bg, target) => {
    expect(ratio(t(fg), t(bg))).toBeGreaterThanOrEqual(target);
  });

  it('limite conhecido: área de controles dentro de cartão superficie fica < 1,5 (por isso é proibida)', () => {
    expect(ratio(t('superficie-controle'), t('superficie'))).toBeLessThan(AREA);
    expect(ratio(t('contorno'), t('superficie-controle'))).toBeGreaterThanOrEqual(NON_TEXT);
  });
});

/**
 * M14-32 / QA69-7 — varredura sistemática: todo token de texto × todo fundo, nos dois temas.
 * Texto semântico só é usado sobre estes fundos; um par novo entra aqui antes de ir para a tela.
 */
const TEXT_TOKENS = ['tinta', 'tinta-suave', 'erro', 'brasa-texto', 'mare', 'dende-texto'] as const;
const BACKGROUNDS = ['carvao', 'superficie', 'superficie-2', 'superficie-controle'] as const;
/** Bordas e ícones de estado de controle × fundos onde os controles ficam. */
const CONTROL_STROKES = ['contorno', 'selecionado'] as const;

describe.each(THEMES)('M14-32 — todo texto × todo fundo — tema %s', (_label, theme) => {
  const pairs = TEXT_TOKENS.flatMap((fg) => BACKGROUNDS.map((bg) => [fg, bg] as const));
  it.each(pairs)('%s / %s ≥ 4,5:1', (fg, bg) => {
    expect(ratio(tok(fg, theme), tok(bg, theme))).toBeGreaterThanOrEqual(TEXT_AA);
  });

  const strokes = CONTROL_STROKES.flatMap((fg) => BACKGROUNDS.map((bg) => [fg, bg] as const));
  it.each(strokes)('%s / %s ≥ 3:1 (borda ou estado de controle)', (fg, bg) => {
    expect(ratio(tok(fg, theme), tok(bg, theme))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it.each(BACKGROUNDS)('sobre-selecionado / selecionado vale em qualquer fundo (%s)', () => {
    expect(
      ratio(tok('sobre-selecionado', theme), tok('selecionado', theme)),
    ).toBeGreaterThanOrEqual(TEXT_AA);
  });

  // M14-37: ícone da identidade (decorativo, mesmo assim ≥3:1)
  it.each([
    ['tinta', 'superficie'],
    ['tinta', 'superficie-2'],
    ['brasa', 'superficie'],
    ['brasa', 'superficie-2'],
  ] as const)('ícone: %s / %s ≥ 3:1', (fg, bg) => {
    expect(ratio(tok(fg, theme), tok(bg, theme))).toBeGreaterThanOrEqual(NON_TEXT);
  });
});

describe('M14-A2 (QA69-6) — estados distintos também por luminância (tema Noite)', () => {
  it('tag "em comum" (selecionado sólido) × tag normal (superficie-2) ≥ 3:1', () => {
    expect(ratio(colors.chipSelectedBg, colors.surface2)).toBeGreaterThanOrEqual(NON_TEXT);
  });
  it('linha do tempo: passo pendente (divisor-controle) não tem a mesma luminância de brasa', () => {
    expect(ratio(colors.controlDivider, colors.primary)).toBeGreaterThan(1.2);
    expect(ratio(colors.controlDivider, colors.surface)).toBeGreaterThanOrEqual(NON_TEXT);
  });
});

describe('M14-A2 — valores medidos citados no PR (tema Noite)', () => {
  it('texto do chip selecionado ≈ 6,49:1', () => {
    expect(ratio(colors.chipSelectedText, colors.chipSelectedBg)).toBeCloseTo(6.49, 2);
  });
  it('selecionado contra não selecionado: era 1,29:1 (brasa 18% × superficie), agora ≈ 4,22:1', () => {
    expect(ratio(colors.primarySoft, colors.surface)).toBeLessThan(1.5);
    expect(ratio(colors.chipSelectedBg, colors.chipBg)).toBeCloseTo(4.22, 2);
  });
  it('área contra a tela: era ~1,09:1 (superficie), agora ≈ 1,54:1', () => {
    expect(ratio(colors.surface, colors.background)).toBeLessThan(1.1);
    expect(ratio(colors.areaBg, colors.background)).toBeCloseTo(1.54, 2);
  });
  it('ícone do cartão em tinta sobre o pior caso da película da foto ≥ 3:1', () => {
    expect(ratio(palette.tinta, mix('#0E0C0B', '#FFFFFF', 0.72))).toBeGreaterThanOrEqual(NON_TEXT);
  });
});
