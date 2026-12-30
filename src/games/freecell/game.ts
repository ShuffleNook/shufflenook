// One game in progress: the deal, the moves made, and how it is saved and restored.
import { isDealNumber } from '../shared/cards.ts';
import { deal, isWon, play, replay, type Move, type Position } from './engine.ts';

export interface Game {
  number: number;
  log: Move[];
  pos: Position;
  /** Moves shown to the player. Undo adds one too. */
  moves: number;
  seconds: number;
  counted: boolean;
  wonCounted: boolean;
}

export const newGame = (number: number): Game =>
  ({ number, log: [], pos: deal(number), moves: 0, seconds: 0, counted: false, wonCounted: false });

export const restart = (g: Game): Game => ({ ...newGame(g.number), counted: g.counted, wonCounted: g.wonCounted });

export function makeMove(g: Game, move: Move): Game | null {
  const pos = play(g.pos, move);
  return pos && { ...g, pos, log: [...g.log, move], moves: g.moves + 1 };
}

export function undo(g: Game): Game | null {
  if (!g.log.length) return null;
  const log = g.log.slice(0, -1);
  return { ...g, log, pos: replay(deal(g.number), log)!, moves: g.moves + 1 };
}

export const dealHash = (number: number) => `#deal-${number}`;
export function parseDealHash(hash: string): { number: number } | null {
  const number = Number(/^#deal-(\d+)$/.exec(hash)?.[1]);
  return isDealNumber(number) ? { number } : null;
}

/** Saves the deal and the moves, not the board, so a restored board always comes from legal play. */
export const toSave = ({ pos, ...g }: Game) => ({ v: 1, ...g, inProgress: g.moves > 0 && !isWon(pos) });

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const isMove = (m: unknown): m is Move => Array.isArray(m) && m.length === 3 && m.every(isCount);

/** The saved game, or null if there isn't one or anything about it is wrong. */
export function fromSave(raw: unknown): Game | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, number, log, moves, seconds, counted, wonCounted } = raw as Record<string, unknown>;
  if (v !== 1 || !isDealNumber(number) || !Array.isArray(log) || !log.every(isMove) || !isCount(moves) || !isCount(seconds)) return null;
  const pos = replay(deal(number), log);
  return pos && { number, log, pos, moves, seconds, counted: counted === true, wonCounted: wonCounted === true };
}
