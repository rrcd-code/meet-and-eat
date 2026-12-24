#!/usr/bin/env node
/**
 * Gera TODOS os ativos da marca a partir de UMA fonte: o SVG do símbolo (M12-A, D-35; QA60-1).
 *
 *   node scripts/brand-assets.mjs [--symbol <svg>] [--out <pasta>] [--check]
 *
 * Fonte: docs/BRAND/meet-and-eat-simbolo.svg (padrão). Nada mais é desenhado à mão: o ícone do app
 * é composto aqui (fundo em degradê de carvão + o símbolo), e as variantes em SVG de docs/BRAND
 * também saem daqui. Saídas (caminhos relativos à raiz do repositório, ou a `--out`):
 *
 *   apps/mobile/assets/icon.png                     ícone legado/loja (degradê + símbolo, 1024)
 *   apps/mobile/assets/favicon.png                  a mesma composição em 48 px
 *   apps/mobile/assets/android-icon-foreground.png  adaptive icon: símbolo na zona segura
 *   apps/mobile/assets/android-icon-background.png  adaptive icon: só o degradê (camada de fundo)
 *   apps/mobile/assets/android-icon-monochrome.png  ícone temático (símbolo em branco)
 *   apps/mobile/assets/splash-icon.png              símbolo para a splash (fundo vem do app.json)
 *   apps/mobile/src/ui/brand-symbol.generated.ts    o SVG do símbolo para o <BrandSymbol />
 *   docs/BRAND/meet-and-eat-icone-app.svg           composição do ícone em SVG (derivada)
 *   docs/BRAND/meet-and-eat-simbolo-claro.svg       símbolo para fundo claro (cores do tema Dia)
 *
 * `--check` gera tudo numa pasta temporária e falha (código 1) se algum arquivo do repositório
 * for diferente — usado no teste `brand.test.tsx`. Trocar o símbolo = trocar o SVG e rodar o script.
 *
 * Usa @resvg/resvg-js e o Prettier do repositório (devDependencies da raiz; sem rede).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import * as prettier from 'prettier';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const check = args.includes('--check');

const SYMBOL_REL = opt('symbol', 'docs/BRAND/meet-and-eat-simbolo.svg');
const symbolSvg = readFileSync(resolve(root, SYMBOL_REL), 'utf8');

// Tokens (docs/BRAND/tokens.json): o degradê e as cores do tema Dia vêm de lá.
const tokens = JSON.parse(readFileSync(resolve(root, 'docs/BRAND/tokens.json'), 'utf8'));
const tok = (name) => tokens.color.tokens.find((t) => t.name === name).value;
const CARVAO = tok('carvao').dark;
const TOPO = tok('superficie-2').dark;

/** viewBox "minX minY w h" do SVG. */
function viewBox(svg) {
  const m = svg.match(/viewBox="([^"]+)"/);
  if (!m) throw new Error('SVG sem viewBox');
  const [x, y, w, h] = m[1].split(/[\s,]+/).map(Number);
  return { x, y, w, h };
}

/** Conteúdo interno do <svg> (sem a tag externa), com ids prefixados para não colidirem. */
function inner(svg, prefix) {
  return svg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/id="([^"]+)"/g, `id="${prefix}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`)
    .trim();
}

const gradient = (size) =>
  `<defs><linearGradient id="fundo" x1="0" y1="0" x2="0" y2="1">` +
  `<stop offset="0" stop-color="${TOPO}"/><stop offset="1" stop-color="${CARVAO}"/></linearGradient></defs>` +
  `<rect width="${size}" height="${size}" fill="url(#fundo)"/>`;

/** O símbolo centralizado num quadro `size`², ocupando `fraction` da largura. */
function framed(svg, { size, fraction, background = false, mono = false }) {
  const vb = viewBox(svg);
  const scale = (size * fraction) / Math.max(vb.w, vb.h);
  const tx = (size - vb.w * scale) / 2 - vb.x * scale;
  const ty = (size - vb.h * scale) / 2 - vb.y * scale;
  let body = inner(svg, 'simbolo');
  // monocromático (ícone temático do Android 13+): toda cor vira branco; o sistema tinge
  if (mono) body = body.replace(/(fill|stroke)="#[0-9A-Fa-f]{3,8}"/g, '$1="#FFFFFF"');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    (background ? gradient(size) : '') +
    `<g transform="translate(${+tx.toFixed(3)} ${+ty.toFixed(3)}) scale(${+scale.toFixed(5)})">${body}</g></svg>`
  );
}

const png = (svg, width) =>
  new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' })
    .render()
    .asPng();

const HEADER = `GERADO por scripts/brand-assets.mjs a partir de ${SYMBOL_REL}. Não edite à mão.`;

/** Símbolo para fundo claro: troca tinta e brasa do tema Noite pelas do tema Dia. */
function lightVariant(svg) {
  const swap = [
    [tok('tinta').dark, tok('tinta').light],
    [tok('brasa').dark, tok('brasa').light],
  ];
  let out = svg;
  for (const [from, to] of swap) out = out.replace(new RegExp(from, 'gi'), to);
  return out.replace(/aria-label="([^"]*)"/, 'aria-label="$1 (fundo claro)"');
}

const ICON_FRACTION = 0.62; // símbolo no ícone legado: respiro de ~19% de cada lado
const iconComposition = framed(symbolSvg, {
  size: 1024,
  fraction: ICON_FRACTION,
  background: true,
});
const backgroundOnly =
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">` +
  `${gradient(1024)}</svg>`;

const xml = symbolSvg
  .replace(/\s(width|height)="[^"]*"/g, '')
  .replace(/\s+/g, ' ')
  .trim();
const vb = viewBox(symbolSvg);
const prettierConfig = JSON.parse(readFileSync(resolve(root, '.prettierrc.json'), 'utf8'));
const mod = await prettier.format(
  `/**\n * ${HEADER}\n * Trocar o símbolo: substitua o SVG e rode \`node scripts/brand-assets.mjs\`.\n */\n` +
    `export const BRAND_SYMBOL_XML = ${JSON.stringify(xml)};\n` +
    `export const BRAND_SYMBOL_ASPECT = ${vb.w / vb.h};\n`,
  { ...prettierConfig, parser: 'typescript' },
);

/** Todas as saídas: caminho relativo → conteúdo. */
const outputs = {
  'apps/mobile/assets/icon.png': png(iconComposition, 1024),
  'apps/mobile/assets/favicon.png': png(iconComposition, 48),
  'apps/mobile/assets/android-icon-foreground.png': png(
    framed(symbolSvg, { size: 1024, fraction: 0.58 }),
    1024,
  ),
  'apps/mobile/assets/android-icon-background.png': png(backgroundOnly, 1024),
  'apps/mobile/assets/android-icon-monochrome.png': png(
    framed(symbolSvg, { size: 1024, fraction: 0.58, mono: true }),
    1024,
  ),
  'apps/mobile/assets/splash-icon.png': png(framed(symbolSvg, { size: 1024, fraction: 0.9 }), 1024),
  'apps/mobile/src/ui/brand-symbol.generated.ts': mod,
  'docs/BRAND/meet-and-eat-icone-app.svg': `<!-- ${HEADER} -->\n${framed(symbolSvg, {
    size: 512,
    fraction: ICON_FRACTION,
    background: true,
  })}\n`,
  'docs/BRAND/meet-and-eat-simbolo-claro.svg': `<!-- ${HEADER} -->\n${lightVariant(symbolSvg).trim()}\n`,
};

const outDir = check
  ? mkdtempSync(join(tmpdir(), 'brand-assets-'))
  : resolve(root, opt('out', '.'));
for (const [rel, content] of Object.entries(outputs)) {
  const path = resolve(outDir, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

if (check) {
  const stale = Object.keys(outputs).filter((rel) => {
    try {
      return !readFileSync(resolve(root, rel)).equals(readFileSync(resolve(outDir, rel)));
    } catch {
      return true;
    }
  });
  rmSync(outDir, { recursive: true, force: true });
  if (stale.length) {
    console.error(
      `Ativos desatualizados (rode node scripts/brand-assets.mjs):\n  ${stale.join('\n  ')}`,
    );
    process.exit(1);
  }
  console.log(`ok: ${Object.keys(outputs).length} ativos batem com ${SYMBOL_REL}`);
} else {
  for (const rel of Object.keys(outputs)) console.log(relative(root, resolve(outDir, rel)));
}
