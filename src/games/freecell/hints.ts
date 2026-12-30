import type { Hint } from '../shared/page.ts';
import { play, type Move, type Position } from './engine.ts';
import { solve, type Answer } from './solver.ts';

/** The winning line found last, by position, so following hints is instant and stays on course */
let plan = new Map<string, Move>();
const key = (piles: Position) => JSON.stringify(piles);

export type SolverWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;
const startWorker = (): SolverWorker => new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });

/** Resolves with null if the signal stops it first */
function ask(piles: Position, signal: AbortSignal, start: () => SolverWorker): Promise<Answer | null> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(null);
    const here = () => solve(piles, 8000); // no worker, so keep it short
    let worker: SolverWorker;
    try {
      worker = start();
    } catch {
      return resolve(here());
    }
    const stop = () => finish(null);
    const finish = (answer: Answer | null) => {
      signal.removeEventListener('abort', stop);
      worker.terminate();
      resolve(answer);
    };
    signal.addEventListener('abort', stop);
    worker.onmessage = ({ data }: MessageEvent<Answer>) => finish(data);
    worker.onerror = () => finish(signal.aborted ? null : here());
    worker.postMessage(piles);
  });
}

export async function hint(piles: Position, signal: AbortSignal, start = startWorker): Promise<Hint | null> {
  const known = plan.get(key(piles));
  if (known) return { spot: known };
  const answer = await ask(piles, signal, start);
  if (!answer) return null;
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
