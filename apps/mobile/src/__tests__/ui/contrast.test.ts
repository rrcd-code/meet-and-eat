import { colors, palette } from '@/ui/theme';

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

describe('Contraste da paleta (docs/DESIGN/DESIGN-SYSTEM.md §2)', () => {
  it.each([
    ['texto principal no fundo', colors.text, colors.background],
    ['texto principal no cartão', colors.text, colors.surface],
    ['texto secundário no fundo', colors.muted, colors.background],
    ['texto secundário no cartão', colors.muted, colors.surface],
    ['rótulo do botão primário', colors.primaryText, colors.primary],
    ['link/botão secundário no fundo', colors.primary, colors.background],
    ['chip selecionado', colors.primary, colors.primarySoft],
    ['número do selo de score', colors.successText, colors.success],
    ['título "Por que combinam"', colors.success, colors.successSoft],
    ['texto sobre maracujá', colors.text, colors.accent],
    ['erro em linha', colors.error, colors.errorSoft],
    ['toast de erro', colors.surface, colors.error],
    ['UX-4: separador de dia do chat', colors.muted, colors.skeleton],
    ['UX-4: bolha minha', colors.primaryText, colors.primary],
    ['UX-4: motivo no cartão de restaurante', colors.success, colors.surface],
    ['UX-4: passo que não aconteceu (linha do tempo)', colors.error, colors.surface],
  ])('%s atinge AA (≥4,5:1)', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it.each([
    ['gomo concluído da barra de progresso', colors.primary, colors.border],
    ['marca/ícones no fundo', colors.brand, colors.background],
    ['contorno de campo/chip no fundo', colors.controlBorder, colors.background],
    ['contorno de campo/chip na superfície', colors.controlBorder, colors.surface],
    ['contorno de campo em foco na superfície', colors.primary, colors.surface],
    ['UX-4: ícone de passo concluído', colors.success, colors.surface],
    ['UX-4: ícone de passo pendente (contorno)', colors.controlBorder, colors.surface],
    ['UX-4: ícone da capa sobre o círculo branco', colors.brand, colors.surface],
  ])('%s atinge 3:1 (elemento não textual)', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('tomate de marca NÃO serve para texto branco (por isso o primário é o tomate assado)', () => {
    expect(ratio(palette.white, palette.tomato)).toBeLessThan(TEXT_AA);
  });
});
