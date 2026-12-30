// One game in progress: the level, the moves made, and how it is saved and restored.
import { play, replay, result, start, type Move, type Position, type Side } from './engine.ts';
import type { Level } from './player.ts';

export interface Game {
  /** Checkers has no numbered deals */
  number: null;
  level: Level;
  /** The player's color. Red always moves first. */
  side: Side;
  /** Moves by both sides */
  log: Move[];
  pos: Position;
  /** The player's own moves. Undo adds one too. */
  moves: number;
  seconds: number;
  counted: boolean;
  wonCounted: boolean;
}

export const newGame = (level: Level, side: Side = 1): Game =>
  ({ number: null, level, side, log: [], pos: start(), moves: 0, seconds: 0, counted: false, wonCounted: false });

export function makeMove(g: Game, move: Move): Game | null {
  const pos = play(g.pos, move);
  return pos && { ...g, pos, log: [...g.log, move], moves: g.moves + (g.pos.turn === g.side ? 1 : 0) };
}

/** Where the player's last move is in the log, or below 0 if there isn't one. Red has the even places. */
function lastOwnMove({ log, side }: Game) {
  const last = log.length - 1;
  return last % 2 === (side === 1 ? 0 : 1) ? last : last - 1;
}
export const canUndo = (g: Game) => lastOwnMove(g) >= 0;

/** Takes back the player's last move, and the computer's answer if it has made one. */
export function undo(g: Game): Game | null {
  const last = lastOwnMove(g);
  if (last < 0) return null;
  const log = g.log.slice(0, last);
  return { ...g, log, pos: replay(start(), log)!, moves: g.moves + 1 };
}

export const isLevel = (n: unknown): n is Level => n === 1 || n === 2 || n === 3;

/** Saves the moves, not the board, so a restored board always comes from legal play. */
export const toSave = (g: Game) => ({
  v: 1, level: g.level, side: g.side, log: g.log, moves: g.moves, seconds: g.seconds,
  counted: g.counted, wonCounted: g.wonCounted, inProgress: g.moves > 0 && !result(g.pos),
});

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const isMove = (m: unknown): m is Move => Array.isArray(m) && m.length > 1 && m.every(isCount);

/** The saved game, or null if there isn't one or anything about it is wrong. */
export function fromSave(raw: unknown): Game | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, level, side = 1, log, moves, seconds, counted, wonCounted } = raw as Record<string, unknown>;
  if (v !== 1 || !isLevel(level) || (side !== 1 && side !== -1) || !isCount(moves) || !isCount(seconds) || !Array.isArray(log) || !log.every(isMove)) return null;
  const pos = replay(start(), log);
  return pos && { number: null, level, side, log, pos, moves, seconds, counted: counted === true, wonCounted: wonCounted === true };
}
