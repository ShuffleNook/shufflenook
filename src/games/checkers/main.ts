// The checkers page
import { runPage } from '../shared/page.ts';
import { clock } from '../shared/stats.ts';
import { read } from '../shared/storage.ts';
import { result, type Move, type Side } from './engine.ts';
import { canUndo, fromSave, isHere, isLevel, makeMove, newGame, toSave, undo, type Game } from './game.ts';
import { SAVE_KEY, STATS_KEYS } from './keys.ts';
import { BEST, SKILLS } from './player.ts';
import { CheckersTable } from './table.ts';
import { think } from './think.ts';

/** The Two players button. The computer's levels are 1 to 3. */
const FRIEND = 4;
const LEVELS = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
const WINNER = { red: 1, white: -1, draw: 0 };
const outcome = (g: Game) => { const how = result(g.pos); return how && WINNER[how] * g.side; };

// The color picker in the New game box
const colors = [...document.querySelectorAll<HTMLInputElement>('input[name=color]')];
const chosen = (): Side => (colors.find((c) => c.checked)?.value === 'white' ? -1 : 1);
const choose = (side: Side) => { for (const c of colors) c.checked = (c.value === 'white') === (side === -1); };

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

runPage<Game, Move, Move>({
  surface(board, controls) {
    // If the box is closed without starting a game, go back to the color being played
    document.getElementById('new-game')!.addEventListener('close', () => choose(controls.game().side));
    return new CheckersTable(board, controls);
  },
  saveKey: SAVE_KEY,
  statsKey: (g) => (g.opponent === 'friend' ? null : STATS_KEYS[g.level]),
  load() {
    const saved = fromSave(read(SAVE_KEY));
    if (saved) choose(saved.side);
    return saved;
  },
  toSave,
  random: () => 1, // there are no deals to pick from
  create: (_, level) => (level === FRIEND ? newGame(1, chosen(), 'friend') : newGame(isLevel(level) ? level : 1, chosen())),
  variant: (g) => (g.opponent === 'friend' ? FRIEND : g.level),
  restart: (g) => newGame(g.level, g.side, g.opponent),
  move: makeMove,
  undo,
  canUndo,
  canHint: (g) => g.opponent === 'computer', // hints would be unfair between two people
  askFirst: true,
  isWon: (g) => g.opponent === 'computer' && outcome(g) === 1,
  isOver: (g) => outcome(g) !== null,
  isDraw: (g) => outcome(g) === 0,
  canFinish: () => false,
  finishingMove: () => null,
  hash: () => '',
  parseHash: () => null,

  async reply(g, signal) {
    if (isHere(g)) return null;
    // Think while the player's move is still being shown, then take a moment so it's easy to follow
    const last = g.log.at(-1);
    const [move] = await Promise.all([think(g.pos, SKILLS[g.level], signal), pause(last ? 350 + 330 * (last.length - 1) : 900)]);
    return move;
  },
  async hint(g, signal) {
    if (!isHere(g)) return {};
    const move = await think(g.pos, BEST, signal);
    return move && { spot: move };
  },
  text: {
    newGame: 'Play the computer or a friend. Red goes first.',
    stats: (g) => `On ${LEVELS[g.level]}`,
    over: (g) => (g.opponent === 'computer' && outcome(g) === 1 ? 'You won!' : { red: 'Red wins', white: 'White wins', draw: "It's a draw" }[result(g.pos)!]),
    won: (g) => (result(g.pos) === 'draw' ? 'Nobody was getting anywhere. ' : '') + (g.opponent === 'friend' ? 'That took ' : `That was ${LEVELS[g.level]}, in `) + `${clock(g.seconds)} and ${g.moves} ${g.moves === 1 ? 'move' : 'moves'}.`,
    link: () => '',
  },
});
