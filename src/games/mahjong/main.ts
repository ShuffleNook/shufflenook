// The Mahjong Solitaire page
import { randomDealNumber } from '../shared/cards.ts';
import { runPage } from '../shared/page.ts';
import { clock } from '../shared/stats.ts';
import { read } from '../shared/storage.ts';
import * as rules from './engine.ts';
import { dealHash, fromSave, makeMove, newGame, parseDealHash, restart, toSave, undo, type Game } from './game.ts';
import { SAVE_KEY, STATS_KEYS } from './keys.ts';
import type { LayoutName } from './layouts.ts';
import { TileTable } from './table.ts';

/** The numbers on the deal buttons */
const VARIANTS: Record<number, LayoutName> = { 1: 'turtle', 2: 'tower' };
const NUMBERS = { turtle: 1, tower: 2 };
const NAMES = { turtle: 'the Turtle layout', tower: 'the Tower layout' };
const bestLayout = (): LayoutName => (matchMedia('(max-aspect-ratio: 1/1)').matches ? 'tower' : 'turtle');
const canShuffle = (g: Game) => rules.play(g.pos, 'shuffle') !== null;

runPage<Game, rules.Move, [number, number]>({
  surface: (board, controls) => new TileTable(board, controls),
  saveKey: SAVE_KEY,
  statsKey: (g) => STATS_KEYS[g.pos.layout],
  load: () => fromSave(read(SAVE_KEY)),
  toSave,
  random: randomDealNumber,
  create: (number, variant) => newGame(number, VARIANTS[variant ?? 0] ?? bestLayout()),
  variant: (g) => NUMBERS[g.pos.layout],
  restart,
  move: makeMove,
  undo,
  isWon: (g) => rules.isWon(g.pos),
  // The button over the table shuffles here, instead of finishing the game
  canFinish: canShuffle,
  finishingMove: (g) => (rules.isStuck(g.pos) ? 'shuffle' : null),
  score: (g) => rules.tilesLeft(g.pos),
  hash: dealHash,
  parseHash(hash) {
    const link = parseDealHash(hash);
    return link && { number: link.number, variant: link.layout && NUMBERS[link.layout] };
  },
  text: {
    newGame: 'Pick a layout. Every deal can be won.',
    won: ({ seconds, moves, pos: { shuffles } }) =>
      `Table cleared in ${clock(seconds)} and ${moves} moves${shuffles ? `, with ${shuffles} ${shuffles === 1 ? 'shuffle' : 'shuffles'}` : ''}.`,
    stats: (g) => `In ${NAMES[g.pos.layout]}`,
    link: ({ number, variant }) => `This link is for deal ${number}${variant ? ` in ${NAMES[VARIANTS[variant]]}` : ''}.`,
  },
  news(before, after) {
    if (after.pos.shuffles > before.pos.shuffles) return 'Shuffled. Every tile left can be cleared.';
    return rules.isStuck(after.pos) ? stuck(after) : null;
  },
  hint(g) {
    const pair = rules.hint(g.pos);
    return pair ? { spot: pair } : { message: stuck(g) };
  },
});

function stuck(g: Game) {
  return canShuffle(g) ? 'No matching pairs left. Shuffle the tiles, or undo.' : "No matching pairs left, and shuffling can't help here. Try undo.";
}
