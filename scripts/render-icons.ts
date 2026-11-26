import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const root = path.resolve(import.meta.dir, '..');
const output = path.join(root, 'assets');
const iconRoot = path.join(root, 'node_modules', 'remixicon', 'icons');
const SIZE = 512;

/** Status badges: a filled circle with a white Remix Icon glyph at about 56% of the diameter. */
const BADGES: Array<{ file: string; icon: string; color: string; glyph?: number }> = [
  { file: 'working.png', icon: 'Weather/flashlight-fill.svg', color: '#3B82F6' },
  { file: 'waiting.png', icon: 'Editor/question-mark.svg', color: '#F59E0B', glyph: 17 },
  { file: 'idle.png', icon: 'Weather/moon-fill.svg', color: '#6B7280' },
  { file: 'failed.png', icon: 'System/close-large-fill.svg', color: '#EF4444' },
];

const glyphPaths = (file: string): string => {
  const source = fs.readFileSync(path.join(iconRoot, file), 'utf8');
  return [...source.matchAll(/<path\b[^>]*\/>/g)].map((match) => match[0]).join('');
};

const render = (svg: string, target: string) => {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: SIZE } }).render().asPng();
  fs.writeFileSync(path.join(output, target), png);
};

fs.mkdirSync(output, { recursive: true });

for (const badge of BADGES) {
  const glyph = badge.glyph ?? 13.5;
  const offset = (24 - glyph) / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 24 24">`
    + `<circle cx="12" cy="12" r="12" fill="${badge.color}"/>`
    + `<g fill="#FFFFFF" transform="translate(${offset} ${offset}) scale(${glyph / 24})">${glyphPaths(badge.icon)}</g>`
    + '</svg>';
  render(svg, badge.file);
}

const logoSource = process.argv[2];
if (logoSource) {
  const logo = fs.readFileSync(logoSource, 'utf8');
  const inner = logo.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const viewBox = logo.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 512 512';
  const [x = 0, y = 0, width = 512, height = 512] = viewBox.split(/\s+/).map(Number);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="${viewBox}">`
    + `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#151313"/>`
    + inner
    + '</svg>';
  render(svg, 'logo.png');
}

console.log(`Rendered icons into ${output}`);
