import { COLUMNS, FOUNDATIONS, STOCK, WASTE, isColumn, isFoundation, legalMoves, play, type Move, type Position } from './engine.ts';

const LOOK_AHEAD = 3;

const home = (p: Position) => FOUNDATIONS.reduce((n, i) => n + p.piles[i].length, 0);
const hidden = (p: Position) => COLUMNS.reduce((n, i) => n + p.piles[i].filter(([, up]) => !up).length, 0);

/**
 * Card moves worth looking at, foundations first. Leaves out moving a whole column to an empty one,
 * and taking cards back off a foundation, which could send hints in circles.
 */
function cardMoves(pos: Position) {
  const moves = legalMoves(pos).filter((m): m is Exclude<Move, 'turn'> => m !== 'turn' && !isFoundation(m[0]))
    .filter(([from, index, to]) => !(isColumn(from) && index === 0 && isColumn(to) && !pos.piles[to].length));
  return [...moves.filter((m) => isFoundation(m[2])), ...moves.filter((m) => !isFoundation(m[2]))];
}

/** First move of the shortest line, up to three moves, that fills a foundation or turns over a hidden card. */
function progress(start: Position): Move | null {
  const h = home(start), d = hidden(start);
  const seen = new Set([JSON.stringify(start.piles)]);
  let line: { pos: Position; first: Move | null }[] = [{ pos: start, first: null }];
  for (let depth = 0; depth < LOOK_AHEAD; depth++) {
    const next: typeof line = [];
    for (const { pos, first } of line) {
      for (const move of cardMoves(pos)) {
        const after = play(pos, move)!;
        if (home(after) > h || (hidden(after) < d && home(after) >= h)) return first ?? move;
        const key = JSON.stringify(after.piles);
        if (!seen.has(key)) { seen.add(key); next.push({ pos: after, first: first ?? move }); }
      }
    }
    line = next;
  }
  return null;
}

/** Can the top waste card be played now? */
const wasteMove = (pos: Position) => cardMoves(pos).find(([from]) => from === WASTE) ?? null;

/** Turns the stock through once, by the draw rule, to see whether any card that reaches the top can be played. */
function worthTurning(start: Position) {
  const cards = start.piles[STOCK].length + start.piles[WASTE].length;
  let pos = start;
  // Finish this pass, turn the waste over, then go through one whole pass
  for (let n = 0; n <= 2 * Math.ceil(cards / start.draw) + 1; n++) {
    const next = play(pos, 'turn');
    if (!next) return false;
    if (wasteMove(next)) return true;
    pos = next;
  }
  return false;
}

/** A helpful move, or null if none is found. Null doesn't prove that the game is lost. */
export function hint(pos: Position): Move | null {
  return progress(pos) ?? wasteMove(pos) ?? (worthTurning(pos) ? 'turn' : null);
}
