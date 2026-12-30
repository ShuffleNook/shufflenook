// The checkers page
import { runPage } from '../shared/page.ts';
import { clock } from '../shared/stats.ts';
import { read } from '../shared/storage.ts';
import { result, type Move } from './engine.ts';
import { fromSave, isLevel, makeMove, newGame, toSave, undo, type Game } from './game.ts';
import { SAVE_KEY, STATS_KEYS } from './keys.ts';
import { BEST, SKILLS } from './player.ts';
import { CheckersTable } from './table.ts';
import { think } from './think.ts';

const LEVELS = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

runPage<Game, Move, Move>({
  surface: (board, controls) => new CheckersTable(board, controls),
  saveKey: SAVE_KEY,
  statsKey: (g) => STATS_KEYS[g.level],
  load: () => fromSave(read(SAVE_KEY)),
  toSave,
  random: () => 1, // there are no deals to pick from
  create: (_, level) => newGame(isLevel(level) ? level : 1),
  variant: (g) => g.level,
  restart: (g) => newGame(g.level),
  move: makeMove,
  undo,
  isWon: (g) => result(g.pos) === 'red',
  isOver: (g) => result(g.pos) !== null,
  canFinish: () => false,
  finishingMove: () => null,
  hash: () => '',
  parseHash: () => null,

  async reply(g, signal) {
    if (g.pos.turn === 1) return null;
    // Think while the player's move is still being shown, then take a moment so it's easy to follow
    const last = g.log[g.log.length - 1];
    const [move] = await Promise.all([think(g.pos, SKILLS[g.level], signal), pause(350 + 330 * (last.length - 1))]);
    return move;
  },
  async hint(g, signal) {
    if (g.pos.turn !== 1) return {};
    const move = await think(g.pos, BEST, signal);
    return move && { spot: move };
  },
  text: {
    newGame: 'You play red and move first. Pick how well the computer plays.',
    stats: (g) => `On ${LEVELS[g.level]}`,
    over: (g) => ({ red: 'You won!', white: 'White wins', draw: "It's a draw" })[result(g.pos)!],
    won: (g) => (result(g.pos) === 'draw' ? 'Nobody was getting anywhere. ' : '') + `That was ${LEVELS[g.level]}, in ${clock(g.seconds)} and ${g.moves} ${g.moves === 1 ? 'move' : 'moves'}.`,
    link: () => '',
  },
});
