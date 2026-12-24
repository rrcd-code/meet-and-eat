import { colors, mix, themes, type BrandColors } from '@/ui/theme';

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
    ['chip selecionado (brasa sobre brasa 18%)', colors.primary, colors.primarySoft],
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
  ])('%s ≥ 3:1 (elemento não textual)', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(NON_TEXT);
  });
});
