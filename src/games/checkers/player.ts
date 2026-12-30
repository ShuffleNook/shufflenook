// The computer player: looks ahead through the moves, assuming both sides play their best.
import { boardAfter, boardKey, columnOf, isJump, movesFor, result, rowOf, type Board, type Move, type Position, type Side } from './engine.ts';

export type Level = 1 | 2 | 3;
/** depth is how many moves to look ahead, ms is the most time to take, and slip is how far it can misjudge a move */
export interface Skill { depth: number; ms: number; slip: number }
export const SKILLS: Record<Level, Skill> = {
  1: { depth: 2, ms: 300, slip: 70 },
  2: { depth: 5, ms: 500, slip: 18 },
  3: { depth: 30, ms: 900, slip: 0 },
};
export const BEST = SKILLS[3];

const WIN = 100_000;

/** How good the board is for a side. A man is worth 100. */
function worth(board: Board, side: Side) {
  let sum = 0, mine = 0, theirs = 0;
  for (let s = 0; s < 32; s++) {
    const piece = board[s];
    if (!piece) continue;
    const owner = piece > 0 ? 1 : -1, row = rowOf(s), column = columnOf(s);
    if (owner === side) mine++; else theirs++;
    const center = column > 1 && column < 6 ? 1 : 0;
    let value: number;
    if (piece === 2 || piece === -2) value = 150 + (row > 1 && row < 6 ? 8 : 0) + center * 6;
    else {
      const along = owner > 0 ? 7 - row : row;
      // Men get better as they near the far side. Those at home stop the other side from getting kings.
      value = 100 + along * 3 + center * 3 + (along === 0 ? 9 : 0);
    }
    sum += value * owner * side;
  }
  // When ahead, trading pieces helps
  return sum + ((mine - theirs) * 120) / (mine + theirs);
}

class OutOfTime extends Error {}

function search(board: Board, side: Side, depth: number, low: number, high: number, ply: number, clock: { until: number; nodes: number }): number {
  if (!(++clock.nodes & 1023) && performance.now() > clock.until) throw new OutOfTime();
  const moves = movesFor(board, side);
  if (!moves.length) return ply - WIN;
  // Never stop in the middle of an exchange
  if (depth <= 0 && (!isJump(moves[0]) || ply > 40)) return worth(board, side);
  for (const move of moves) {
    const value = -search(boardAfter(board, move), -side as Side, depth - 1, -high, -low, ply + 1, clock);
    if (value > low) low = value;
    if (low >= high) break;
  }
  return low;
}

/** The computer's move for the side whose turn it is, or null if the game is over. */
export function choose(pos: Position, skill: Skill, random = Math.random): Move | null {
  const moves = result(pos) ? [] : movesFor(pos.board, pos.turn);
  if (moves.length < 2) return moves[0] ?? null;
  // In a random order, so equal moves don't always go the same way
  let list = moves.map((move) => ({ move, value: 0, order: random() })).sort((a, b) => a.order - b.order);
  const slips = new Map(list.map(({ move }) => [move, (random() - 0.5) * 2 * skill.slip]));
  const clock = { until: performance.now() + skill.ms, nodes: 0 };
  for (let depth = 1; depth <= skill.depth; depth++) {
    const scored: typeof list = [];
    let low = -Infinity;
    try {
      for (const item of list) {
        const board = boardAfter(pos.board, item.move), slip = slips.get(item.move)!;
        const again = pos.seen.includes(boardKey(board, -pos.turn as Side));
        // Going back to an earlier position leads to a draw, so it's worth nothing
        const value = again ? 0 : -search(board, -pos.turn as Side, depth - 1, -Infinity, skill.slip ? Infinity : -low, 1, clock) + slip;
        if (value > low) low = value;
        scored.push({ ...item, value });
      }
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e;
      break; // keep what the last full look found
    }
    // Best first, which makes the next, deeper look quicker
    list = scored.sort((a, b) => b.value - a.value);
    if (Math.abs(list[0].value) > WIN / 2) break;
  }
  return list[0].move;
}
