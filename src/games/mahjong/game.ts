// One game in progress: the deal, the moves made, and how it is saved and restored.
import { isDealNumber } from '../shared/cards.ts';
import { deal, isWon, play, replay, type Move, type Position } from './engine.ts';
import { LAYOUTS, type LayoutName } from './layouts.ts';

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

export const newGame = (number: number, layout: LayoutName): Game =>
  ({ number, log: [], pos: deal(number, layout), moves: 0, seconds: 0, counted: false, wonCounted: false });

export const restart = (g: Game): Game =>
  ({ ...newGame(g.number, g.pos.layout), counted: g.counted, wonCounted: g.wonCounted });

export function makeMove(g: Game, move: Move): Game | null {
  const pos = play(g.pos, move);
  return pos && { ...g, pos, log: [...g.log, move], moves: g.moves + 1 };
}

export function undo(g: Game): Game | null {
  if (!g.log.length) return null;
  const log = g.log.slice(0, -1);
  return { ...g, log, pos: replay(deal(g.number, g.pos.layout), log)!, moves: g.moves + 1 };
}

const isLayout = (x: unknown): x is LayoutName => typeof x === 'string' && Object.hasOwn(LAYOUTS, x);

/** The end of a link to this deal, such as #deal-10-turtle */
export const dealHash = (g: Game) => `#deal-${g.number}-${g.pos.layout}`;

export function parseDealHash(hash: string): { number: number; layout?: LayoutName } | null {
  const found = /^#deal-(\d+)(?:-([a-z]+))?$/.exec(hash);
  const number = Number(found?.[1]), layout = found?.[2];
  if (!isDealNumber(number)) return null;
  if (layout === undefined) return { number };
  return isLayout(layout) ? { number, layout } : null;
}

/** Saves the deal and the moves, not the board, so a restored board always comes from legal play. */
export const toSave = (g: Game) => ({
  v: 1, number: g.number, layout: g.pos.layout, log: g.log, moves: g.moves, seconds: g.seconds,
  counted: g.counted, wonCounted: g.wonCounted, inProgress: g.moves > 0 && !isWon(g.pos),
});

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const isMove = (m: unknown): m is Move => m === 'shuffle' || (Array.isArray(m) && m.length === 2 && m.every(isCount));

/** The saved game, or null if there isn't one or anything about it is wrong. */
export function fromSave(raw: unknown): Game | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, number, layout, log, moves, seconds, counted, wonCounted } = raw as Record<string, unknown>;
  if (v !== 1 || !isDealNumber(number) || !isLayout(layout) || !isCount(moves) || !isCount(seconds)) return null;
  if (!Array.isArray(log) || !log.every(isMove)) return null;
  const pos = replay(deal(number, layout), log);
  return pos && { number, log, pos, moves, seconds, counted: counted === true, wonCounted: wonCounted === true };
}
