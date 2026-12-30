// Works out which move the player means from the squares they tap.
import type { Move } from './engine.ts';

export type Step =
  /** The move is settled */
  | { move: Move }
  /** Part of the way along a jump. These are the squares so far, starting with the piece's own. */
  | { path: number[] }
  /** The piece can get there more than one way, so the player has to say which */
  | 'which way'
  | null;

/** The moves that start by going through exactly these squares */
export const movesAlong = (moves: Move[], path: number[]) => moves.filter((m) => path.every((s, i) => m[i] === s));

/**
 * One tap settles the move if only one goes through that square. Otherwise each tap has to be the
 * next square of the jump, so the move played is never a guess.
 */
export function step(moves: Move[], path: number[], square: number): Step {
  const at = path.length, open = movesAlong(moves, path), through = open.filter((m) => m.includes(square, at));
  if (!through.length) return null;
  if (through.length === 1) return { move: through[0] };
  const next = through.filter((m) => m[at] === square);
  if (!next.length) return 'which way';
  return next.find((m) => m.length === at + 1) ? { move: next.find((m) => m.length === at + 1)! } : { path: [...path, square] };
}
