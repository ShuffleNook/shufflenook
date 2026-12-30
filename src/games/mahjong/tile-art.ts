// Draws the tile faces. The Chinese characters come from TileSymbols.astro.
import { kindOf, type Tile } from './tiles.ts';

const RED = '#c4202f', GREEN = '#1c7a4b', BLUE = '#23408e', INK = '#1b1b22';
type Spot = [x: number, y: number];

const corner = (text: string, color: string) => `<text x="5" y="16" font-size="17" style="fill:${color}">${text}</text>`;
const glyph = (id: string, x: number, y: number, size: number, color: string) =>
  `<use href="#g-${id}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" color="${color}"/>`;
const grid = (xs: number[], ys: number[]): Spot[] => ys.flatMap((y) => xs.map((x): Spot => [x, y]));

const DOTS: Spot[][] = [
  [[32, 44]], [[32, 28], [32, 60]], [[17, 28], [32, 45], [47, 62]], grid([20, 45], [30, 60]), [...grid([18, 47], [29, 62]), [32.5, 45.5]],
  grid([22, 44], [26, 45, 64]), [[18, 25], [32, 30], [46, 35], ...grid([22, 43], [50, 66])], grid([23, 44], [22, 37, 52, 67]), grid([16, 32, 48], [27, 46, 65]),
];
const DOT_SIZE = [19, 12, 10, 11, 9.5, 9, 7.5, 7, 7.5];
function dots(n: number) {
  const r = DOT_SIZE[n - 1];
  return DOTS[n - 1].map(([x, y], i) => {
    const color = n === 1 ? RED : [BLUE, GREEN, RED][n === 7 ? (i < 3 ? 1 : 2) : n === 9 ? Math.floor(i / 3) : n === 5 && i === 4 ? 2 : i % 2];
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="none" stroke="#fff" stroke-width="${r * 0.2}"/><circle cx="${x}" cy="${y}" r="${r * 0.22}" fill="#fff"/>`;
  }).join('');
}

const STICKS: Spot[][] = [
  [[32, 44]], [[32, 29], [32, 60]], [[32, 29], ...grid([20, 44], [60])], grid([21, 43], [29, 60]), [...grid([16, 48], [29, 60]), [32, 44.5]],
  grid([17, 32, 47], [29, 60]), [[32, 24], ...grid([17, 32, 47], [45, 66])], [...grid([17, 32, 47], [24, 66]), ...grid([24.5, 39.5], [45])], grid([17, 32, 47], [24, 45, 66]),
];
function bamboo(n: number) {
  const tall = n === 1 ? 50 : n < 7 ? 26 : 18, wide = n === 1 ? 13 : n < 7 ? 9 : 8;
  const red = n === 5 ? [4] : n === 7 ? [0] : n === 9 ? [1, 4, 7] : [];
  const leaves = n === 1 ? `<path d="M38 34q12-3 15-15-14 1-15 15zM26 52q-12-3-15-15 14 1 15 15z" fill="${GREEN}"/>` : '';
  return leaves + STICKS[n - 1].map(([x, y], i) => {
    const color = red.includes(i) ? RED : GREEN;
    return `<rect x="${x - wide / 2}" y="${y - tall / 2}" width="${wide}" height="${tall}" rx="${wide / 2.4}" fill="${color}"/>` +
      `<path d="M${x - wide / 2 - 1} ${y}h${wide + 2}" stroke="${color}" stroke-width="3.5"/><path d="M${x} ${y - tall / 2 + 3}v${tall / 2 - 5.5}M${x} ${y + 2.5}v${tall / 2 - 5.5}" stroke="#fff9" stroke-width="1.8"/>`;
  }).join('');
}

const petals = (n: number, d: string, color: string) =>
  Array.from({ length: n }, (_, i) => `<path d="${d}" fill="${color}" transform="rotate(${(i * 360) / n} 30 36)"/>`).join('');
const stem = `<path d="M30 40q-1 18 2 30M31 60q9-1 13-9-12 0-13 9zM31 65q-10 0-14-8 12-1 14 8z" stroke="${GREEN}" stroke-width="2.5" fill="${GREEN}"/>`;
const FLOWERS = [
  stem + petals(5, 'M30 36q-11-8-6-17 6-6 12 0 5 9-6 17z', '#e0507a') + '<circle cx="30" cy="36" r="5" fill="#f3c64c"/>',
  stem + petals(3, 'M30 36q-13-9 0-26 13 17 0 26z', '#8b4fb5') + petals(3, 'M30 36q-6 10 0 19 6-9 0-19z', '#b98ad6') + '<circle cx="30" cy="36" r="4" fill="#f3c64c"/>',
  stem + petals(12, 'M30 36q-5-10 0-23 5 13 0 23z', '#e89a1c') + '<circle cx="30" cy="36" r="6" fill="#a65a12"/>',
  `<path d="M22 72V12M37 72V18" stroke="${GREEN}" stroke-width="5"/><path d="M18 32h8M18 52h8M33 38h8M33 56h8" stroke="#0f5637" stroke-width="3"/><path d="M39 36q14-2 16-15-15 1-16 15zM24 30Q12 28 9 15q14 1 15 15zM39 55q13-1 16-12-15 0-16 12z" fill="#3aa56d"/>`,
];
const SEASONS = [
  `<path d="M30 70V34" stroke="${GREEN}" stroke-width="4"/><path d="M30 42Q8 42 8 20q22 0 22 22zM30 34q0-20 22-22 0 22-22 22z" fill="#3aa56d"/>`,
  `<circle cx="30" cy="40" r="13" fill="#f0a41e"/>` + Array.from({ length: 8 }, (_, i) => `<path d="M30 21v-8" stroke="#f0a41e" stroke-width="4.5" stroke-linecap="round" transform="rotate(${i * 45} 30 40)"/>`).join(''),
  `<path d="M30 70V34" stroke="#8a4b20" stroke-width="3.5"/><path d="M30 10l6 11 9-4-2 12 11 1-8 9 5 9-13 1-8 9-8-9-13-1 5-9-8-9 11-1-2-12 9 4z" fill="#d2561f"/><path d="M30 56V24M30 44l-9-8M30 44l9-8" stroke="#8a3410" stroke-width="2" fill="none"/>`,
  Array.from({ length: 6 }, (_, i) => `<path d="M30 40V14M30 23l-6-6M30 23l6-6" stroke="#2f7fc4" stroke-width="3.5" stroke-linecap="round" fill="none" transform="rotate(${i * 60} 30 40)"/>`).join(''),
];

function face(t: Tile) {
  if (t >= 136) return (t < 140 ? '<rect width="60" height="78" rx="6" fill="#fde4ea"/>' : '<rect width="60" height="78" rx="6" fill="#dcecf8"/>') + (t < 140 ? FLOWERS[t - 136] : SEASONS[t - 140]);
  const kind = kindOf(t), n = (kind % 9) + 1;
  if (kind < 9) return corner(String(n), BLUE) + dots(n);
  if (kind < 18) return corner(String(n), GREEN) + bamboo(n);
  if (kind < 27) return corner(String(n), INK) + glyph(String(n), 33, 27, 31, INK) + glyph('wan', 32, 57, 34, RED);
  if (kind < 31) return corner('ESWN'[kind - 27], BLUE) + glyph('ESWN'[kind - 27], 31, 46, 48, INK);
  if (kind === 31) return glyph('red', 30, 39, 54, RED);
  if (kind === 32) return glyph('green', 30, 39, 54, GREEN);
  return `<path d="M11 13h38v52H11zM18 20h24v38H18z" fill="none" stroke="${BLUE}" stroke-width="3.5"/>`;
}

export const tileSvg = (t: Tile) => `<svg viewBox="0 0 60 78" aria-hidden="true">${face(t)}</svg>`;
