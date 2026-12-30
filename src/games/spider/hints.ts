// Hints look ahead through moves on the table, using only what the player can see. A card that
// would be turned over, or dealt from the stock, stays unknown.
import { suitOf } from '../shared/cards.ts';
import { COLUMNS, dealProblem, face, isLegal, STOCK, type Move, type Position } from './engine.ts';
import { boardAt, type Game } from './game.ts';

/** Positions to look at before settling for the best so far */
const LIMIT = 1200;

/** A column's cards that are face up, as numbers from 0 to 51, and how many are hidden under them */
interface Column { up: number[]; hidden: number; hash: number; worth: number }
/** hash is the sum of the columns' hashes, so the same columns in another order count as the same table */
interface Node {
  columns: Column[];
  /** What turning a card over is worth. Once the stock is gone, there's no other way to get one. */
  unseen: number;
  hash: number;
  runs: number;
  worth: number;
  first: Move | null;
  depth: number;
}

function hashOf(up: number[], hidden: number) {
  let a = hidden + 1, b = hidden + 77;
  for (const c of up) {
    a = Math.imul(a ^ (c + 1), 0x9e3779b1); a ^= a >>> 15;
    b = Math.imul(b ^ (c + 101), 0x85ebca6b); b ^= b >>> 13;
  }
  return (a >>> 0) * 0x10000 + ((b >>> 0) & 0xffff);
}

// What makes a table good. Chosen by playing hundreds of deals with different values.
const W = { empty: 42, unseen: 23, last: 130, suited: 11, longer: 1, mixed: 2, broken: -4, king: 15, hidden: -36, buried: -10, run: 250, move: 5 };

/** How good a column is. Same-suit order matters most, then uncovering hidden cards. */
function column(up: number[], hidden: number, unseen: number): Column {
  let worth = 0;
  if (!up.length) worth = hidden ? unseen : W.empty; // a new card to see, or an empty column
  let run = 1;
  for (let k = 1; k < up.length; k++) {
    const below = up[k - 1], card = up[k];
    if (below === card + 1 && suitOf(below) === suitOf(card)) { run++; worth += W.suited + W.longer * run; }
    else {
      run = 1;
      worth += below % 13 === card % 13 + 1 ? W.mixed : W.broken;
    }
  }
  if (up.length && !hidden && up[0] % 13 === 12) worth += W.king; // a king is at home at the bottom
  worth += hidden * W.hidden + (hidden ? W.buried : 0);
  return { up, hidden, worth, hash: hashOf(up, hidden) };
}

function read({ piles, suits }: Position): Node {
  const unseen = W.unseen + (piles[STOCK].length ? 0 : W.last);
  const columns = COLUMNS.map((i) => {
    const up = piles[i].filter(([, u]) => u).map(([c]) => face(c, suits));
    return column(up, piles[i].length - up.length, unseen);
  });
  const runs = piles.slice(1, 9).filter((p) => p.length).length;
  const sum = (part: 'worth' | 'hash') => columns.reduce((n, c) => n + c[part], 0);
  return { columns, unseen, hash: sum('hash'), runs, worth: sum('worth') + runs * W.run, first: null, depth: 0 };
}

/** Where the movable run at the end starts */
function tail(up: number[]) {
  let k = up.length - 1;
  while (k > 0 && up[k - 1] === up[k] + 1 && suitOf(up[k - 1]) === suitOf(up[k])) k--;
  return k;
}

function* next(node: Node): Generator<Node> {
  const { columns, unseen } = node;
  const empty = columns.findIndex((c) => !c.up.length && !c.hidden);
  for (let from = 0; from < 10; from++) {
    const { up, hidden } = columns[from];
    if (!up.length) continue;
    for (let k = tail(up); k < up.length; k++) {
      for (let to = 0; to < 10; to++) {
        const target = columns[to];
        if (to === from) continue;
        if (target.up.length ? target.up.at(-1)! % 13 !== up[k] % 13 + 1 : to !== empty || (k === 0 && !hidden)) continue;
        const after = columns.slice();
        let runs = node.runs, joined = target.up.concat(up.slice(k));
        const start = tail(joined);
        if (joined.length - start === 13) { joined = joined.slice(0, start); runs++; }
        const old = columns[from], a = after[from] = column(up.slice(0, k), hidden, unseen), b = after[to] = column(joined, target.hidden, unseen);
        yield {
          columns: after, unseen, runs, hash: node.hash - old.hash - target.hash + a.hash + b.hash,
          worth: node.worth - old.worth - target.worth + a.worth + b.worth + (runs - node.runs) * W.run, depth: node.depth + 1,
          first: node.first ?? [COLUMNS[from], hidden + k, COLUMNS[to]],
        };
      }
    }
  }
}

/** The best position it can find, trying the most promising ones first */
function search(start: Node): Node {
  const seen = new Set<number>();
  // Buckets by worth, less a little for each move, so taking the best next is quick
  const buckets = new Map<number, Node[]>();
  let top = -Infinity;
  const add = (n: Node) => {
    const at = Math.round(n.worth - n.depth * W.move);
    const bucket = buckets.get(at);
    if (bucket) bucket.push(n); else buckets.set(at, [n]);
    top = Math.max(top, at);
  };
  let best = start;
  seen.add(start.hash);
  add(start);
  for (let looked = 0; looked < LIMIT && buckets.size; looked++) {
    while (!buckets.has(top)) top--;
    const bucket = buckets.get(top)!, node = bucket.pop()!;
    if (!bucket.length) buckets.delete(top);
    for (const n of next(node)) {
      if (seen.has(n.hash)) continue;
      seen.add(n.hash);
      if (n.worth > best.worth || (n.worth === best.worth && n.depth < best.depth)) best = n;
      add(n);
    }
  }
  return best;
}

/**
 * The worth a hint has to beat. Filling empty columns so the stock can be dealt makes the table worse
 * for a moment, so this looks back past those moves. Otherwise the next hint would undo them.
 */
function mark(g: Game) {
  let best = read(g.pos).worth;
  for (let n = g.log.length - 1; n >= 0; n--) {
    const move = g.log[n];
    if (move === 'deal') break;
    const before = boardAt(g, n);
    if (before.piles[move[2]].length) break;
    best = Math.max(best, read(before).worth);
  }
  return best;
}

/** A helpful move, or null if none is found. Null doesn't prove that the game is lost. */
export function hint(g: Game): Move | null {
  const { pos } = g, start = read(pos);
  const best = search(start);
  if (best.first && best.worth > mark(g)) return best.first;
  const problem = dealProblem(pos);
  if (problem === null) return 'deal';
  if (!pos.piles[STOCK].length) return null;
  // Every column needs a card before the next deal, so fill one at the least cost
  let fill: Node | null = null;
  for (const n of next(start)) {
    const to = (n.first as number[])[2];
    if (!pos.piles[to].length && isLegal(pos, n.first!) && (!fill || n.worth > fill.worth)) fill = n;
  }
  return fill?.first ?? null;
}
