// Klondike rules. Nothing here touches the page, so it runs in tests and could run on a server.
import { isRed, rankOf, suitOf, type Card } from '../shared/cards.ts';

/** [card, face up]. Kept as a small tuple so positions copy and compare cheaply. */
export type Slot = [Card, 0 | 1];
export type Draw = 1 | 3;
/** Turn the stock (or turn the waste back over), or move the cards from an index down to another pile. */
export type Move = 'turn' | [from: number, index: number, to: number];
export interface Position { piles: Slot[][]; score: number; draw: Draw }

export const STOCK = 0, WASTE = 1;
export const FOUNDATIONS = [2, 3, 4, 5]; // spades, hearts, clubs, diamonds
export const COLUMNS = [6, 7, 8, 9, 10, 11, 12];
export const isFoundation = (i: number) => i >= 2 && i <= 5;
export const isColumn = (i: number) => i >= 6 && i <= 12;
export const foundationFor = (c: Card) => 2 + suitOf(c);

export function deal(deck: Card[], draw: Draw): Position {
  const left = deck.slice();
  const piles: Slot[][] = Array.from({ length: 13 }, () => []);
  for (let row = 0; row < 7; row++)
    for (let col = row; col < 7; col++) piles[6 + col].push([left.pop()!, col === row ? 1 : 0]);
  piles[STOCK] = left.map((c) => [c, 0]);
  return { piles, score: 0, draw };
}

export function canLift({ piles }: Position, from: number, index: number) {
  const pile = piles[from];
  if (!pile || !Number.isInteger(index) || index < 0 || index >= pile.length) return false;
  if (isColumn(from)) return pile[index][1] === 1;
  return from !== STOCK && index === pile.length - 1;
}

function fits({ piles }: Position, card: Card, count: number, to: number) {
  const pile = piles[to];
  if (!pile) return false; // not a real pile, such as 6.5
  if (isFoundation(to)) return count === 1 && to === foundationFor(card) && rankOf(card) === pile.length;
  if (!isColumn(to)) return false;
  if (!pile.length) return rankOf(card) === 12;
  const [top, up] = pile[pile.length - 1];
  return up === 1 && isRed(top) !== isRed(card) && rankOf(top) === rankOf(card) + 1;
}

export function isLegal(pos: Position, move: Move): boolean {
  if (move === 'turn') return pos.piles[STOCK].length + pos.piles[WASTE].length > 0;
  const [from, index, to] = move;
  return from !== to && canLift(pos, from, index) &&
    fits(pos, pos.piles[from][index][0], pos.piles[from].length - index, to);
}

/** Every pile the cards from this index can go to. */
export const targets = (pos: Position, from: number, index: number) =>
  [...FOUNDATIONS, ...COLUMNS].filter((to) => isLegal(pos, [from, index, to]));

export function legalMoves(pos: Position): Move[] {
  const moves: Move[] = [];
  pos.piles.forEach((pile, from) => pile.forEach((_, index) => {
    if (canLift(pos, from, index)) for (const to of targets(pos, from, index)) moves.push([from, index, to]);
  }));
  if (isLegal(pos, 'turn')) moves.push('turn');
  return moves;
}

/** Changes pos. The move must be legal. */
function apply(pos: Position, move: Move) {
  const { piles } = pos;
  const add = (n: number) => { pos.score = Math.max(0, pos.score + n); };
  if (move === 'turn') {
    const stock = piles[STOCK], waste = piles[WASTE];
    if (stock.length) {
      for (let n = pos.draw; n > 0 && stock.length; n--) waste.push([stock.pop()![0], 1]);
    } else {
      while (waste.length) stock.push([waste.pop()![0], 0]);
      if (pos.draw === 1) add(-100);
    }
    return;
  }
  const [from, index, to] = move;
  piles[to].push(...piles[from].splice(index));
  if (isFoundation(to)) add(10);
  else if (from === WASTE) add(5);
  else if (isFoundation(from)) add(-15);
  const top = piles[from].at(-1);
  if (isColumn(from) && top && !top[1]) { top[1] = 1; add(5); }
}

export const copy = (pos: Position): Position =>
  ({ ...pos, piles: pos.piles.map((p) => p.map(([c, up]): Slot => [c, up])) });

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

export const isWon = ({ piles }: Position) => FOUNDATIONS.every((i) => piles[i].length === 13);

/** Nothing is hidden and the stock is used up, so the rest plays itself. */
export const canFinish = (pos: Position) => !isWon(pos) && !pos.piles[STOCK].length &&
  !pos.piles[WASTE].length && COLUMNS.every((i) => pos.piles[i].every(([, up]) => up));

export function finishingMove(pos: Position): Move | null {
  for (const i of COLUMNS) {
    const pile = pos.piles[i];
    if (!pile.length) continue;
    const move: Move = [i, pile.length - 1, foundationFor(pile.at(-1)![0])];
    if (isLegal(pos, move)) return move;
  }
  return null;
}

/** Where a tapped card goes: its foundation, else the longest column that takes it. */
export function bestTarget(pos: Position, from: number, index: number): number | null {
  if (isFoundation(from)) return null; // these come back down only when the player says where
  const options = targets(pos, from, index);
  const home = options.find(isFoundation);
  if (home !== undefined) return home;
  const useful = options.filter((to) => pos.piles[to].length || !(isColumn(from) && index === 0));
  useful.sort((a, b) => pos.piles[b].length - pos.piles[a].length);
  return useful[0] ?? null;
}
