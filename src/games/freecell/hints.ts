import type { Hint } from '../shared/page.ts';
import type { Move, Position } from './engine.ts';
import { play } from './engine.ts';
import { solve, type Answer } from './solver.ts';

/** The winning line found last, by position, so following hints is instant and stays on course */
let plan = new Map<string, Move>();
const key = (piles: Position) => JSON.stringify(piles);

let worker: Worker | null = null;
function ask(piles: Position): Promise<Answer> {
  worker?.terminate(); // a newer question replaces the old one
  return new Promise((resolve) => {
    const here = () => resolve(solve(piles, 8000)); // no worker, so keep it short
    try {
      const w = worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => { w.terminate(); resolve(data); };
      w.onerror = () => { w.terminate(); here(); };
      w.postMessage(piles);
    } catch {
      here();
    }
  });
}

export async function hint(piles: Position, thinking: () => void): Promise<Hint> {
  const known = plan.get(key(piles));
  if (known) return { spot: known };
  const timer = setTimeout(thinking, 400);
  const answer = await ask(piles);
  clearTimeout(timer);
  if (answer.result === 'lost') return { message: "This can't be won from here. Undo a few moves, then try Hint again." };
  if (answer.result === 'unknown') return { message: "I can't find a way to win from here, though there may be one. Try undoing a few moves." };
  plan = new Map();
  let at = piles;
  for (const move of answer.moves) {
    plan.set(key(at), move);
    at = play(at, move)!;
  }
  return { spot: answer.moves[0] };
}
