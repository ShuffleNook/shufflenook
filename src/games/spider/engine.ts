// Spider rules. Nothing here touches the page, so it runs in tests and could run on a server.
import { rankOf, shuffledDeck, suitOf, type Card } from '../shared/cards.ts';

/** How many suits are in play: 1 is easiest, 4 is hardest */
export type Suits = 1 | 2 | 4;
/** From 0 to 103: eight sets of ace to king. face() says which suit each set shows. */
export type SpiderCard = number;
/** [card, face up] */
export type Slot = [SpiderCard, 0 | 1];
/** Deal a card to every column, or move the cards from an index down to another column. */
export type Move = 'deal' | [from: number, index: number, to: number];
export interface Position { piles: Slot[][]; suits: Suits }

export const STOCK = 0;
export const RUNS = [1, 2, 3, 4, 5, 6, 7, 8]; // finished runs, in the order they were made
export const COLUMNS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
export const isColumn = (i: number) => COLUMNS.includes(i);

/** The ordinary card that a Spider card shows */
export const face = (c: SpiderCard, suits: Suits): Card => (Math.floor(c / 13) % suits) * 13 + (c % 13);

/** Deals four columns of six and six of five. Changing this breaks shared deals and saved games. */
export function deal(number: number, suits: Suits): Position {
  const left = shuffledDeck(number, 104);
  const piles: Slot[][] = Array.from({ length: 19 }, () => []);
  for (let n = 0; n < 54; n++) piles[COLUMNS[n % 10]].push([left.pop()!, n >= 44 ? 1 : 0]);
  piles[STOCK] = left.map((c) => [c, 0]);
  return { piles, suits };
}

/** Is the first card the same suit as the second and one rank below it? */
function follows(card: SpiderCard, on: SpiderCard, suits: Suits) {
  return rankOf(on) === rankOf(card) + 1 && suitOf(face(on, suits)) === suitOf(face(card, suits));
}

/** Where the movable cards at the end of a column start: face up, in order and all one suit */
export function runStart({ piles, suits }: Position, column: number) {
  const pile = piles[column];
  let k = pile.length - 1;
  while (k > 0 && pile[k - 1][1] && follows(pile[k][0], pile[k - 1][0], suits)) k--;
  return k;
}

export const canLift = (pos: Position, from: number, index: number) =>
  isColumn(from) && Number.isInteger(index) && index >= 0 && index < pos.piles[from].length && index >= runStart(pos, from);

export type DealProblem = 'none left' | 'empty column';
/** Why the stock can't be dealt, or null if it can */
export function dealProblem({ piles }: Position): DealProblem | null {
  if (!piles[STOCK].length) return 'none left';
  const columns = COLUMNS.map((i) => piles[i].length);
  // With fewer than ten cards there's no way to fill every column, so the rule can't apply
  return columns.includes(0) && columns.reduce((a, b) => a + b) >= 10 ? 'empty column' : null;
}

export function isLegal(pos: Position, move: Move): boolean {
  if (move === 'deal') return dealProblem(pos) === null;
  const [from, index, to] = move;
  if (from === to || !isColumn(to) || !canLift(pos, from, index)) return false;
  const top = pos.piles[to].at(-1);
  return !top || rankOf(top[0]) === rankOf(pos.piles[from][index][0]) + 1;
}

/** Every column the cards from this index can go to. */
export const targets = (pos: Position, from: number, index: number) => COLUMNS.filter((to) => isLegal(pos, [from, index, to]));

export function legalMoves(pos: Position): Move[] {
  const moves: Move[] = [];
  for (const from of COLUMNS)
    for (let k = Math.max(0, runStart(pos, from)); k < pos.piles[from].length; k++)
      for (const to of targets(pos, from, k)) moves.push([from, k, to]);
  if (isLegal(pos, 'deal')) moves.push('deal');
  return moves;
}

export const runsDone = ({ piles }: Position) => RUNS.filter((i) => piles[i].length).length;
export const isWon = (pos: Position) => runsDone(pos) === 8;

/** Takes a finished run off the end of a column, and turns up the card now on top. Changes pos. */
function tidy(pos: Position, column: number) {
  const pile = pos.piles[column];
  const start = runStart(pos, column);
  if (pile.length - start === 13) pos.piles[RUNS[runsDone(pos)]] = pile.splice(start);
  const top = pile.at(-1);
  if (top) top[1] = 1;
}

/** Changes pos. The move must be legal. */
function apply(pos: Position, move: Move) {
  const { piles } = pos;
  if (move === 'deal') {
    for (const i of COLUMNS) piles[i].push([piles[STOCK].pop()![0], 1]);
    for (const i of COLUMNS) tidy(pos, i);
    return;
  }
  const [from, index, to] = move;
  piles[to].push(...piles[from].splice(index));
  tidy(pos, from);
  tidy(pos, to);
}

const copy = (pos: Position): Position => ({ ...pos, piles: pos.piles.map((p) => p.map(([c, up]): Slot => [c, up])) });

/** The position after a move, or null if the move breaks the rules. */
export function play(pos: Position, move: Move): Position | null {
  if (!isLegal(pos, move)) return null;
  const next = copy(pos);
  apply(next, move);
  return next;
}

/** The position after a list of moves, or null if any of them breaks the rules. */
export function replay(start: Position, moves: Move[]): Position | null {
  const pos = copy(start);
  for (const move of moves) {
    if (!isLegal(pos, move)) return null;
    apply(pos, move);
  }
  return pos;
}

/** Where tapped cards go: a card of their own suit, else any card one higher, else an empty column. */
export function bestTarget(pos: Position, from: number, index: number): number | null {
  const { piles, suits } = pos, card = piles[from][index][0];
  const worth = (to: number) => {
    const top = piles[to].at(-1);
    if (!top) return index === 0 ? -1 : 0; // moving a whole column to an empty one gets nowhere
    return follows(card, top[0], suits) ? 100 + piles[to].length - runStart(pos, to) : 1;
  };
  const best = targets(pos, from, index).sort((a, b) => worth(b) - worth(a))[0];
  return best === undefined || worth(best) < 0 ? null : best;
}
