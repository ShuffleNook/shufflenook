// One game in progress: the deal, the moves made, and how it is saved and restored.
import { isDealNumber, isFullDeck, isRed, rankOf, shuffledDeck, type Card } from '../shared/cards.ts';
import { deal, isColumn, isFoundation, foundationFor, isWon, play, replay, STOCK, WASTE, type Draw, type Move, type Position, type Slot } from './engine.ts';

export interface Game {
  /** null for games saved before deals had numbers */
  number: number | null;
  deck: Card[];
  /** Where the move list starts. This is the fresh deal, except in games carried over from the old format. */
  start: Position;
  log: Move[];
  pos: Position;
  /** Moves shown to the player. Undo adds one too. */
  moves: number;
  seconds: number;
  /** This deal is already in the played and won totals, so a restart doesn't count again. */
  counted: boolean;
  wonCounted: boolean;
}

function begin(number: number | null, deck: Card[], draw: Draw): Game {
  const start = deal(deck, draw);
  return { number, deck, start, log: [], pos: start, moves: 0, seconds: 0, counted: false, wonCounted: false };
}

export const newGame = (number: number, draw: Draw) => begin(number, shuffledDeck(number), draw);

export const restart = (g: Game): Game =>
  ({ ...begin(g.number, g.deck, g.pos.draw), counted: g.counted, wonCounted: g.wonCounted });

export function makeMove(g: Game, move: Move): Game | null {
  const pos = play(g.pos, move);
  return pos && { ...g, pos, log: [...g.log, move], moves: g.moves + 1 };
}

export function undo(g: Game): Game | null {
  if (!g.log.length) return null;
  const log = g.log.slice(0, -1);
  return { ...g, log, pos: replay(g.start, log)!, moves: g.moves + 1 };
}

/** The end of a link to this deal, such as #deal-10-draw-3 */
export const dealHash = (number: number, draw: Draw) => `#deal-${number}-draw-${draw}`;

/** Reads a deal link. The draw is missing from links made before it was added. */
export function parseDealHash(hash: string): { number: number; draw?: Draw } | null {
  const found = /^#deal-(\d+)(?:-draw-([13]))?$/.exec(hash);
  const number = Number(found?.[1]);
  if (!isDealNumber(number)) return null;
  return found![2] ? { number, draw: Number(found![2]) as Draw } : { number };
}

/** Saves the deal and the moves, not the board, so a restored board always comes from legal play. */
export function toSave(g: Game) {
  const old = g.number === null;
  return {
    v: 2, number: g.number, draw: g.pos.draw, log: g.log, moves: g.moves, seconds: g.seconds,
    counted: g.counted, wonCounted: g.wonCounted, inProgress: g.moves > 0 && !isWon(g.pos),
    ...(old && { deck: g.deck, piles: g.start.piles, score: g.start.score }),
  };
}

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isMove = (m: unknown): m is Move => m === 'turn' || (Array.isArray(m) && m.length === 3 && m.every(isCount));

/** Could these piles come up in a real game? Needs all 52 cards once, each pile in a legal order. */
export function arePilesValid(piles: unknown): piles is Slot[][] {
  if (!Array.isArray(piles) || piles.length !== 13 || !piles.every(Array.isArray)) return false;
  const slots: unknown[] = piles.flat();
  if (!slots.every((s) => Array.isArray(s) && s.length === 2 && (s[1] === 0 || s[1] === 1))) return false;
  if (!isFullDeck((slots as Slot[]).map(([c]) => c))) return false;
  return (piles as Slot[][]).every((pile, i) => pile.every(([card, up], k) => {
    if (i === STOCK) return !up;
    if (i === WASTE) return up;
    if (isFoundation(i)) return up && foundationFor(card) === i && rankOf(card) === k;
    if (!isColumn(i)) return false;
    if (!up) return k < pile.length - 1 && (k === 0 || !pile[k - 1][1]);
    if (k === 0 || !pile[k - 1][1]) return true;
    const above = pile[k - 1][0];
    return isRed(above) !== isRed(card) && rankOf(above) === rankOf(card) + 1;
  }));
}

/** The saved game, or null if there isn't one or anything about it is wrong. */
export function fromSave(raw: unknown): Game | null {
  if (!isObject(raw) || raw.v !== 2) return null;
  const { number, draw, log, moves, seconds, deck, piles, score } = raw;
  if ((draw !== 1 && draw !== 3) || !Array.isArray(log) || !log.every(isMove) || !isCount(moves) || !isCount(seconds)) return null;
  let game: Game;
  if (number === null) {
    if (!isFullDeck(deck) || !arePilesValid(piles) || !isCount(score)) return null;
    game = { ...begin(null, deck, draw), start: { piles, score, draw } };
  } else {
    if (!isDealNumber(number)) return null;
    game = newGame(number, draw);
  }
  const pos = replay(game.start, log);
  return pos && { ...game, log, pos, moves, seconds, counted: raw.counted === true, wonCounted: raw.wonCounted === true };
}

/** Picks up a game from the first version of the site. The board carries over, its undo list doesn't. */
export function fromOldSave(raw: unknown): Game | null {
  const s = isObject(raw) ? raw.S : null;
  if (!isObject(s) || s.done) return null;
  return fromSave({ v: 2, number: null, draw: s.draw, log: [], moves: s.moves, seconds: s.t, deck: s.order, piles: s.p, score: s.score, counted: s.on === true });
}
