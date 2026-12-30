// Runs the solver away from the page, so the table stays smooth while it thinks
import { solve } from './solver.ts';

addEventListener('message', ({ data }) => postMessage(solve(data)));
