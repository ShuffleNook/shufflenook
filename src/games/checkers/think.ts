import type { Move, Position } from './engine.ts';
import { choose, type Skill } from './player.ts';

/** Finds a move in a worker. Gives null if the signal stops it first. */
export function think(pos: Position, skill: Skill, signal: AbortSignal): Promise<Move | null> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(null);
    const here = () => choose(pos, { ...skill, ms: Math.min(skill.ms, 250) }); // no worker, so keep it short
    let worker: Worker;
    try {
      worker = new Worker(new URL('./player.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      return resolve(here());
    }
    const stop = () => finish(null);
    const finish = (move: Move | null) => {
      signal.removeEventListener('abort', stop);
      worker.terminate();
      resolve(move);
    };
    signal.addEventListener('abort', stop);
    worker.onmessage = ({ data }: MessageEvent<Move | null>) => finish(data);
    worker.onerror = () => finish(signal.aborted ? null : here());
    worker.postMessage({ pos, skill });
  });
}
