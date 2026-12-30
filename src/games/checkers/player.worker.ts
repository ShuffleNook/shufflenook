// Runs the computer player away from the page, so the board stays smooth while it thinks
import { choose } from './player.ts';

addEventListener('message', ({ data: { pos, skill } }) => postMessage(choose(pos, skill)));
