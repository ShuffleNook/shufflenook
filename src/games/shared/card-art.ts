// Card faces as inline SVG. Suit shapes come from CardSymbols.astro.
import { RANKS, rankOf, suitOf, type Card } from './cards.ts';

const use = (s: number, x: number, y: number, z: number, flip = false) =>
 `<use href="#s${s}" x="${x-z/2}" y="${y-z/2}" width="${z}" height="${z}"${flip?` transform="rotate(180 ${x} ${y})"`:''}/>`;
type Pip = [number, number];
const PIPS: Pip[][] = (() => {
 const lr = (...y: number[]) => y.flatMap((v): Pip[] => [[34, v], [66, v]]), c = (...y: number[]) => y.map((v): Pip => [50, v]),
 a=lr(25,117),b=lr(25,71,117),d=lr(25,56,86,117);
 return[c(71),c(25,117),c(25,71,117),a,[...a,...c(71)],b,[...b,...c(48)],[...b,...c(48,94)],[...d,...c(71)],[...d,...c(40,102)]]})();
// Jack, queen or king as a half figure, r = 0 to 2
function court(r: number, s: number) {
 const m=s % 2?'#c4202f':'#23408e',g='#e9b93f',sk='#f6d3ae',hair=['#8a4b20','#b9702a','#6a5a4c'][r];
 const head=`<ellipse cx="50" cy="42" rx="8.500" ry="10" fill="${sk}"/><circle cx="46.500" cy="41" r="1.100" fill="#222"/><circle cx="53.500" cy="41" r="1.100" fill="#222"/>`;
 const body=`<path d="M26 71C27 58 38 53 50 53s23 5 24 18z" fill="${m}"/><path d="M43 53l7 18 7-18z" fill="${g}"/><path d="M50 57v14M33 60l5 11M67 60l-5 11" stroke="#fff8" stroke-width="1.500"/>`;
 if(r===0)return`<path d="M39 34h22v15q0 5-4 5H43q-4 0-4-5z" fill="${hair}"/>`+body+head+`<path d="M46.500 47q3.500 2 7 0" stroke="#7b2a1c" fill="none"/><path d="M37 35q0-10 14-10 12 0 13 10z" fill="${m}"/><path d="M37 34h27v3H37z" fill="${g}"/><path d="M60 32q12-3 10-11-9 1-10 11z" fill="${g}"/>`;
 if(r===1)return`<path d="M37 40q0-13 13-13t13 13l3 19H34z" fill="${hair}"/>`+body+head+`<path d="M47 47.500q3 2.500 6 0" stroke="#c4202f" stroke-width="1.800" fill="none"/><path d="M39 34l-1-9 6 5 6-8 6 8 6-5-1 9q-11-4-22 0z" fill="${g}"/><circle cx="50" cy="22.500" r="2" fill="${m}"/>`;
 return body+head+`<path d="M41 42q1 5 9 4 8 1 9-4 2 17-9 20-11-3-9-20z" fill="${hair}"/><path d="M47 49h6" stroke="${sk}" stroke-width="1.500"/><path d="M38 35V22l6 5 6-7 6 7 6-5v13z" fill="${g}"/><path d="M38 32h24v3H38z" fill="${m}"/>`;
}
export function cardSvg(c: Card) {
 const s=suitOf(c),r=rankOf(c),t=RANKS[r],corner=`<text x="14" y="22" font-size="${r===9?20:23}" text-anchor="middle"${r===9?' textLength="19"':''}>${t}</text>${use(s,14,33,14)}`;
 let big,mid;
 if(r>9){const f=court(r-10,s);big=`<g transform="translate(-45 21) scale(1.9)">${f}</g>`;
  mid=`<rect x="26" y="14" width="48" height="114" fill="#fbf0d2" stroke="currentColor"/>${f}<g transform="rotate(180 50 71)">${f}</g><path d="M26 71h48" stroke="#e9b93f" stroke-width="3"/>`}
 else{big=use(s,50,92,66);mid=PIPS[r].map(([x,y])=>use(s,x,y,r?17:46,y>71)).join('')}
 return`<svg viewBox="0 0 100 142"><g class="big">${big}<text x="6" y="36" font-size="42"${r===9?' textLength="42" lengthAdjust="spacingAndGlyphs"':''}>${t}</text>${use(s,80,22,28)}</g><g class="pip">${mid}${corner}<g transform="rotate(180 50 71)">${corner}</g></g></svg>`;
}

export const suitArt = (s: number) => `<svg viewBox="0 0 32 32"><use href="#s${s}"/></svg>`;
