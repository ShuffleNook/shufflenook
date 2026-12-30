// FreeCell rules. Nothing here touches the page.
import { rankOf, stacks, suitOf, type Card } from '../shared/cards.ts';

/** Every card is face up, so a position is just the cards in each pile. */
export type Position = Card[][];
export type Move = [from: number, index: number, to: number];

export const CELLS = [0, 1, 2, 3];
export const FOUNDATIONS = [4, 5, 6, 7]; // spades, hearts, clubs, diamonds
export const COLUMNS = [8, 9, 10, 11, 12, 13, 14, 15];
export const isCell = (i: number) => i >= 0 && i <= 3;
export const isFoundation = (i: number) => i >= 4 && i <= 7;
export const isColumn = (i: number) => i >= 8 && i <= 15;
export const foundationFor = (c: Card) => 4 + suitOf(c);

/**
 * Deals by the numbers FreeCell players already know from the classic Windows game,
 * so deal 617 here is deal 617 everywhere.
 */
export function deal(number: number): Position {
  // That game lists cards by rank, then clubs, diamonds, hearts, spades
  const deck = Array.from({ length: 52 }, (_, i) => [2, 3, 1, 0][i % 4] * 13 + Math.floor(i / 4));
  const piles: Position = Array.from({ length: 16 }, () => []);
  let seed = number;
  for (let n = 0; n < 52; n++) {
    seed = (seed * 214013 + 2531011) % 2 ** 31;
    const pick = Math.floor(seed / 65536) % deck.length;
    piles[8 + (n % 8)].push(deck[pick]);
    const last = deck.pop()!;
    if (pick < deck.length) deck[pick] = last;
  }
  return piles;
}

/** The only one of the first 32,000 deals that can't be won. */
const UNWINNABLE = 11982;
/** Picks from the deals known to be winnable. */
export function randomDeal(): number {
  const n = 1 + Math.floor(Math.random() * 32000);
  return n === UNWINNABLE ? randomDeal() : n;
}

/** How many cards can move together, given the free cells and empty columns to work with. */
export function roomFor(piles: Position, to: number) {
  const cells = CELLS.filter((i) => !piles[i].length).length;
  const empty = COLUMNS.filter((i) => i !== to && !piles[i].length).length;
  return (cells + 1) * 2 ** empty;
}

export function canLift(piles: Position, from: number, index: number) {
  const pile = piles[from];
  if (!pile || !Number.isInteger(index) || index < 0 || index >= pile.length) return false;
  if (isCell(from)) return true;
  if (!isColumn(from)) return false; // cards stay on the foundations
  for (let k = index + 1; k < pile.length; k++) if (!stacks(pile[k], pile[k - 1])) return false;
  return true;
}

/** Whether a move follows the rules, setting aside how many cards can go at once. */
function fits(piles: Position, [from, index, to]: Move) {
  if (from === to || !canLift(piles, from, index) || !piles[to]) return false;
  const card = piles[from][index], count = piles[from].length - index, target = piles[to];
  if (isCell(to)) return count === 1 && !target.length && !isCell(from);
  if (isFoundation(to)) return count === 1 && to === foundationFor(card) && rankOf(card) === target.length;
  return !target.length || stacks(card, target[target.length - 1]);
}

export const isLegal = (piles: Position, move: Move) =>
  fits(piles, move) && (!isColumn(move[2]) || piles[move[0]].length - move[1] <= roomFor(piles, move[2]));

const everywhere = [...FOUNDATIONS, ...COLUMNS, ...CELLS];
export const targets = (piles: Position, from: number, index: number) =>
  everywhere.filter((to) => isLegal(piles, [from, index, to]));

/** The most cards that can move, if a group has somewhere to go but is too big. Otherwise null. */
export function tooMany(piles: Position, from: number, index: number): number | null {
  const over = COLUMNS.filter((to) => fits(piles, [from, index, to]));
  if (!over.length || over.some((to) => isLegal(piles, [from, index, to]))) return null;
  return Math.max(...over.map((to) => roomFor(piles, to)));
}

export function legalMoves(piles: Position): Move[] {
  return piles.flatMap((pile, from) => pile.flatMap((_, index) =>
    canLift(piles, from, index) ? targets(piles, from, index).map((to): Move => [from, index, to]) : []));
}

export const copy = (piles: Position): Position => piles.map((p) => p.slice());

/** Changes piles. The move must be legal. */
const apply = (piles: Position, [from, index, to]: Move) => { piles[to].push(...piles[from].splice(index)); };

export function play(piles: Position, move: Move): Position | null {
  if (!isLegal(piles, move)) return null;
  const next = copy(piles);
  apply(next, move);
  return next;
}

export function replay(start: Position, moves: Move[]): Position | null {
  const piles = copy(start);
  for (const move of moves) {
    if (!isLegal(piles, move)) return null;
    apply(piles, move);
  }
  return piles;
}

export const isWon = (piles: Position) => FOUNDATIONS.every((i) => piles[i].length === 13);

export function finishingMove(piles: Position): Move | null {
  for (const from of [...CELLS, ...COLUMNS]) {
    if (!piles[from].length) continue;
    const index = piles[from].length - 1;
    const move: Move = [from, index, foundationFor(piles[from][index])];
    if (isLegal(piles, move)) return move;
  }
  return null;
}

/** Every card left can go straight to the foundations. */
export function canFinish(start: Position) {
  if (isWon(start)) return false;
  const piles = copy(start);
  for (let move; (move = finishingMove(piles)); ) apply(piles, move);
  return isWon(piles);
}

/** Where a tapped card goes: a foundation, a column it builds on, a free cell, then an empty column. */
export function bestTarget(piles: Position, from: number, index: number): number | null {
  const options = targets(piles, from, index);
  const pick = (test: (to: number) => boolean) => options.find(test);
  return pick(isFoundation) ?? pick((to) => isColumn(to) && piles[to].length > 0) ?? pick(isCell) ??
    (isCell(from) || index > 0 ? pick(isColumn) : undefined) ?? null;
}
