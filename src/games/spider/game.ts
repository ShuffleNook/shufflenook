// One game in progress: the deal, the moves made, and how it is saved and restored.
import { isDealNumber } from '../shared/cards.ts';
import { deal, isWon, play, replay, runsDone, type Move, type Position, type Suits } from './engine.ts';

export interface Game {
  number: number;
  log: Move[];
  pos: Position;
  /** Moves shown to the player. Undo adds one too. */
  moves: number;
  seconds: number;
  /** This deal is already in the played and won totals, so a restart doesn't count again. */
  counted: boolean;
  wonCounted: boolean;
}

export const newGame = (number: number, suits: Suits): Game =>
  ({ number, log: [], pos: deal(number, suits), moves: 0, seconds: 0, counted: false, wonCounted: false });

export const restart = (g: Game): Game =>
  ({ ...newGame(g.number, g.pos.suits), counted: g.counted, wonCounted: g.wonCounted });

export function makeMove(g: Game, move: Move): Game | null {
  const pos = play(g.pos, move);
  return pos && { ...g, pos, log: [...g.log, move], moves: g.moves + 1 };
}

/** The board as it was after the first few moves */
export const boardAt = (g: Game, moves: number) => replay(deal(g.number, g.pos.suits), g.log.slice(0, moves))!;

export const undo = (g: Game): Game | null =>
  g.log.length ? { ...g, log: g.log.slice(0, -1), pos: boardAt(g, g.log.length - 1), moves: g.moves + 1 } : null;

/** The usual Spider score: start at 500, lose 1 for each move or undo, gain 100 for each run. */
export const score = (g: Game) => Math.max(0, 500 - g.moves + 100 * runsDone(g.pos));

export const isSuits = (n: unknown): n is Suits => n === 1 || n === 2 || n === 4;

/** The end of a link to this deal, such as #deal-10-suits-2 */
export const dealHash = (g: Game) => `#deal-${g.number}-suits-${g.pos.suits}`;

export function parseDealHash(hash: string): { number: number; suits?: Suits } | null {
  const found = /^#deal-(\d+)(?:-suits-([124]))?$/.exec(hash);
  const number = Number(found?.[1]);
  if (!isDealNumber(number)) return null;
  return found![2] ? { number, suits: Number(found![2]) as Suits } : { number };
}

/** Saves the deal and the moves, not the board, so a restored board always comes from legal play. */
export const toSave = (g: Game) => ({
  v: 1, number: g.number, suits: g.pos.suits, log: g.log, moves: g.moves, seconds: g.seconds,
  counted: g.counted, wonCounted: g.wonCounted, inProgress: g.moves > 0 && !isWon(g.pos),
});

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const isMove = (m: unknown): m is Move => m === 'deal' || (Array.isArray(m) && m.length === 3 && m.every(isCount));

/** The saved game, or null if there isn't one or anything about it is wrong. */
export function fromSave(raw: unknown): Game | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, number, suits, log, moves, seconds, counted, wonCounted } = raw as Record<string, unknown>;
  if (v !== 1 || !isDealNumber(number) || !isSuits(suits) || !isCount(moves) || !isCount(seconds)) return null;
  if (!Array.isArray(log) || !log.every(isMove)) return null;
  const pos = replay(deal(number, suits), log);
  return pos && { number, log, pos, moves, seconds, counted: counted === true, wonCounted: wonCounted === true };
}
