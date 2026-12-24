#!/usr/bin/env node
/**
 * Gera os ativos da marca no app a partir de UMA fonte SVG por peça (M12-A, D-35).
 *
 *   node scripts/brand-assets.mjs [--icon <svg>] [--symbol <svg>] [--background <#hex>]
 *
 * Padrões: docs/BRAND/meet-and-eat-icone-app.svg (ícone) e docs/BRAND/meet-and-eat-simbolo.svg
 * (símbolo), fundo `carvao` (#0E0C0B). Para trocar o símbolo, substitua o SVG (ou passe outro
 * caminho) e rode de novo: saem os PNGs em apps/mobile/assets/ e o módulo
 * apps/mobile/src/ui/brand-symbol.generated.ts, que o componente <BrandSymbol /> desenha.
 *
 * Usa @resvg/resvg-js (devDependency da raiz; sem binários do sistema, sem rede).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const iconPath = resolve(root, opt('icon', 'docs/BRAND/meet-and-eat-icone-app.svg'));
const symbolPath = resolve(root, opt('symbol', 'docs/BRAND/meet-and-eat-simbolo.svg'));
const background = opt('background', '#0E0C0B');
const assets = resolve(root, 'apps/mobile/assets');

const iconSvg = readFileSync(iconPath, 'utf8');
const symbolSvg = readFileSync(symbolPath, 'utf8');

/** viewBox "minX minY w h" do SVG. */
function viewBox(svg) {
  const m = svg.match(/viewBox="([^"]+)"/);
  if (!m) throw new Error('SVG sem viewBox');
  const [x, y, w, h] = m[1].split(/[\s,]+/).map(Number);
  return { x, y, w, h };
}

/** Conteúdo interno do <svg> (sem a tag externa). */
function inner(svg) {
  return svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
}

/**
 * Põe o símbolo centralizado num quadro `size`×`size`, ocupando `fraction` da largura,
 * sobre `bg` (ou transparente).
 */
function framed(svg, { size, fraction, bg = null, mono = false }) {
  const vb = viewBox(svg);
  const scale = (size * fraction) / Math.max(vb.w, vb.h);
  const tx = (size - vb.w * scale) / 2 - vb.x * scale;
  const ty = (size - vb.h * scale) / 2 - vb.y * scale;
  let body = inner(svg);
  // monocromático (ícone temático do Android 13+): toda cor vira branco; o sistema tinge
  if (mono) body = body.replace(/(fill|stroke)="#[0-9A-Fa-f]{3,8}"/g, '$1="#FFFFFF"');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${
    bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''
  }<g transform="translate(${tx} ${ty}) scale(${scale})">${body}</g></svg>`;
}

function png(svg, width) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' })
    .render()
    .asPng();
}

const out = {
  // ícone "legado" (launcher sem adaptive icon e loja): o SVG do ícone inteiro, sem cantos
  // transparentes — o Android/Play aplicam a própria máscara
  'icon.png': png(iconSvg.replace(/<rect([^>]*?)rx="[^"]*"/, '<rect$1'), 1024),
  // adaptive icon: o símbolo dentro da zona segura (66% do quadro de 108dp ≈ 61% aqui)
  'android-icon-foreground.png': png(framed(symbolSvg, { size: 1024, fraction: 0.58 }), 1024),
  'android-icon-background.png': png(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${background}"/></svg>`,
    1024,
  ),
  'android-icon-monochrome.png': png(
    framed(symbolSvg, { size: 1024, fraction: 0.58, mono: true }),
    1024,
  ),
  // splash: símbolo transparente; o fundo carvao vem do app.json (imageWidth controla o tamanho)
  'splash-icon.png': png(framed(symbolSvg, { size: 1024, fraction: 0.9 }), 1024),
  'favicon.png': png(iconSvg, 48),
};

for (const [name, buf] of Object.entries(out)) {
  writeFileSync(resolve(assets, name), buf);
  console.log(`apps/mobile/assets/${name} (${buf.length} bytes)`);
}

// módulo do app: o mesmo SVG do símbolo, sem atributos de tamanho (o componente define)
const xml = symbolSvg
  .replace(/\s(width|height)="[^"]*"/g, '')
  .replace(/\s+/g, ' ')
  .trim();
const vb = viewBox(symbolSvg);
const mod = `/**
 * GERADO por scripts/brand-assets.mjs a partir de ${opt('symbol', 'docs/BRAND/meet-and-eat-simbolo.svg')}.
 * Não edite à mão: troque o SVG e rode \`node scripts/brand-assets.mjs\`.
 */
export const BRAND_SYMBOL_XML = ${JSON.stringify(xml)};
export const BRAND_SYMBOL_ASPECT = ${vb.w / vb.h};
`;
const modPath = resolve(root, 'apps/mobile/src/ui/brand-symbol.generated.ts');
writeFileSync(modPath, mod);
// formata com o Prettier do repositório (o CI roda format:check)
execFileSync(resolve(root, 'node_modules/.bin/prettier'), ['--write', modPath], {
  stdio: 'ignore',
});
console.log('apps/mobile/src/ui/brand-symbol.generated.ts');
