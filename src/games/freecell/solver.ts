// Looks for a way to win from any position, for hints. Best-first search over compact strings.
import { isRed, rankOf, stacks, suitOf } from '../shared/cards.ts';
import type { Move, Position } from './engine.ts';

export type Answer =
  | { result: 'win'; moves: Move[] }
  /** Every position that can be reached was checked, and none leads to a win */
  | { result: 'lost' }
  | { result: 'unknown' };

/** Cards are single characters and columns are strings, which makes copies and lookups quick. */
interface Node { cells: string[]; home: number[]; cols: string[]; parent: Node | null; move: Move | null; cost: number; steps: number }

const SHIFT = 48;
const code = (c: number) => String.fromCharCode(c + SHIFT);
const at = (s: string, i: number) => s.charCodeAt(i) - SHIFT;

/** A card nothing left in play could need to sit on */
function isSafe(card: number, home: number[]) {
  const r = rankOf(card);
  return isRed(card) ? home[0] >= r && home[2] >= r : home[1] >= r && home[3] >= r;
}

interface Style { home: number; buried: number; order: number; next: number; cell: number; empty: number; steps: number }
/** Different ideas of what a good position looks like. A deal that stumps one usually falls to another. */
const STYLES: Style[] = [
  { home: 4, buried: 3, order: 1, next: 2, cell: 2, empty: 4, steps: 0.3 },
  { home: 2, buried: 4, order: 2, next: 1, cell: 4, empty: 6, steps: 0.1 },
  { home: 6, buried: 1, order: 1, next: 4, cell: 1, empty: 2, steps: 0.5 },
  { home: 1, buried: 5, order: 1, next: 1, cell: 1, empty: 8, steps: 0 },
];

/** Lower is closer to a win */
function estimate(cells: string[], home: number[], cols: string[], by: Style) {
  let cost = 0, used = 0, empty = 0;
  for (const c of cells) if (c) used++;
  for (const n of home) cost += (13 - n) * by.home;
  for (const col of cols) {
    if (!col) { empty++; continue; }
    let lowest = 99;
    for (let k = 0; k < col.length; k++) {
      const card = at(col, k), r = rankOf(card);
      if (r > lowest) cost += by.buried; // it buries a card that has to leave first
      else lowest = r;
      if (k && !stacks(card, at(col, k - 1))) cost += by.order;
      if (r === home[suitOf(card)]) cost += (col.length - 1 - k) * by.next;
    }
  }
  return cost + used * by.cell - empty * by.empty;
}

class Heap {
  private a: Node[] = [];
  get size() { return this.a.length; }
  push(n: Node) {
    const { a } = this;
    let i = a.push(n) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (a[p].cost <= n.cost) break;
      a[i] = a[p]; i = p;
    }
    a[i] = n;
  }
  pop() {
    const { a } = this, top = a[0], n = a.pop()!;
    if (a.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1].cost < a[c].cost) c++;
        if (a[c].cost >= n.cost) break;
        a[i] = a[c]; i = c;
      }
      a[i] = n;
    }
    return top;
  }
}

/** limit is how many positions to look at with each style before trying the next */
export function solve(start: Position, limit = 40_000): Answer {
  for (const style of STYLES) {
    const answer = search(start, limit, style);
    if (answer.result !== 'unknown') return answer;
  }
  return { result: 'unknown' };
}

function search(start: Position, limit: number, style: Style): Answer {
  const seen = new Set<string>();
  const heap = new Heap();
  let won = null as Node | null;

  /** Adds a position unless it, or the same one with cells or columns in another order, has come up. */
  function add(cells: string[], home: number[], cols: string[], parent: Node | null, move: Move | null) {
    const key = cells.slice().sort().join('') + '|' + cols.slice().sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const steps = parent ? parent.steps + 1 : 0;
    const node: Node = { cells, home, cols, parent, move, steps, cost: estimate(cells, home, cols, style) + steps * style.steps };
    if (home[0] + home[1] + home[2] + home[3] === 52) won = node;
    heap.push(node);
  }

  add(start.slice(0, 4).map((p) => (p.length ? code(p[0]) : '')), start.slice(4, 8).map((p) => p.length),
    start.slice(8).map((p) => p.map(code).join('')), null, null);

  while (heap.size && !won && seen.size < limit) {
    const node = heap.pop(), { cells, home, cols } = node;
    const next = (from: number, index: number, to: number) => {
      const c = cells.slice(), h = home.slice(), t = cols.slice();
      const moved = from < 4 ? cells[from] : cols[from - 8].slice(index);
      if (from < 4) c[from] = ''; else t[from - 8] = cols[from - 8].slice(0, index);
      if (to < 4) c[to] = moved; else if (to < 8) h[to - 4]++; else t[to - 8] += moved;
      add(c, h, t, node, [from, index, to]);
    };

    // The card at the end of each cell and column
    const ends: [from: number, index: number, card: number][] = [];
    cells.forEach((c, i) => { if (c) ends.push([i, 0, at(c, 0)]); });
    cols.forEach((c, i) => { if (c) ends.push([i + 8, c.length - 1, at(c, c.length - 1)]); });

    const up = ends.filter(([, , card]) => rankOf(card) === home[suitOf(card)]);
    const safe = up.find(([, , card]) => isSafe(card, home));
    if (safe) { next(safe[0], safe[1], 4 + suitOf(safe[2])); continue; }
    for (const [from, index, card] of up) next(from, index, 4 + suitOf(card));

    const freeCell = cells.indexOf('');
    const freeCells = cells.filter((c) => !c).length;
    const empties = cols.filter((c) => !c).length;
    const emptyCol = cols.indexOf('');

    for (const [from, last, card] of ends) {
      if (from < 4) {
        cols.forEach((col, i) => { if (col && stacks(card, at(col, col.length - 1))) next(from, 0, i + 8); });
        if (emptyCol >= 0) next(from, 0, emptyCol + 8);
        continue;
      }
      const col = cols[from - 8];
      let top = last;
      while (top > 0 && stacks(at(col, top), at(col, top - 1))) top--;
      cols.forEach((other, i) => {
        if (!other || i === from - 8) return;
        const on = at(other, other.length - 1);
        for (let k = top; k <= last; k++)
          if (stacks(at(col, k), on) && last - k + 1 <= (freeCells + 1) * 2 ** empties) next(from, k, i + 8);
      });
      if (emptyCol >= 0) {
        const room = (freeCells + 1) * 2 ** (empties - 1);
        for (let k = Math.max(top, last - room + 1, 1); k <= last; k++) next(from, k, emptyCol + 8);
      }
      if (freeCell >= 0) next(from, last, freeCell);
    }
  }

  if (won) {
    const moves: Move[] = [];
    for (let n: Node | null = won; n?.move; n = n.parent) moves.push(n.move);
    return { result: 'win', moves: moves.reverse() };
  }
  return { result: heap.size ? 'unknown' : 'lost' };
}
