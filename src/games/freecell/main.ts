// The FreeCell page
import { suitArt } from '../shared/card-art.ts';
import { runPage } from '../shared/page.ts';
import { clock } from '../shared/stats.ts';
import { read } from '../shared/storage.ts';
import * as rules from './engine.ts';
import { dealHash, fromSave, makeMove, newGame, parseDealHash, restart, toSave, undo, type Game } from './game.ts';
import { hint } from './hints.ts';
import { SAVE_KEY, STATS_KEY } from './keys.ts';

runPage<Game, rules.Move>({
  saveKey: SAVE_KEY,
  statsKey: STATS_KEY,
  load: () => fromSave(read(SAVE_KEY)),
  toSave,
  random: rules.randomDeal,
  create: newGame,
  restart,
  move: makeMove,
  undo,
  isWon: (g) => rules.isWon(g.pos),
  canFinish: (g) => rules.canFinish(g.pos),
  finishingMove: (g) => rules.finishingMove(g.pos),
  piles: (g) => g.pos.map((pile) => pile.map((c) => [c, 1])),
  pileMove: (from, index, to) => [from, index, to],
  hash: (g) => dealHash(g.number),
  parseHash: parseDealHash,
  text: {
    newGame: 'Every random deal can be won.',
    won: (g) => `Deal ${g.number} in ${clock(g.seconds)} and ${g.moves} moves.`,
    link: ({ number }) => `This link is for deal ${number}.`,
  },

  tap(g, i, k) {
    if (!rules.canLift(g.pos, i, k)) return null;
    const to = rules.bestTarget(g.pos, i, k);
    return to === null ? 'nowhere' : [i, k, to];
  },

  hint: (g) => hint(g.pos, () => {
    const el = document.getElementById('say')!;
    el.textContent = 'Looking for a way to win…';
    el.hidden = false;
  }),

  table: (game) => ({
    slots: [
      ...rules.CELLS.map((_, i) => ({ label: `free cell ${i + 1}` })),
      ...['spades', 'hearts', 'clubs', 'diamonds'].map((s, i) => ({ label: `${s} foundation`, art: suitArt(i) })),
      ...rules.COLUMNS.map((_, i) => ({ label: `column ${i + 1}` })),
    ],
    rows: [[...rules.CELLS, ...rules.FOUNDATIONS], rules.COLUMNS],
    across: 8,
    place: (i) => (i < 8 ? [i, 0] : [i - 8, 1]),
    canLift: (i, k) => rules.canLift(game().pos, i, k),
    targets: (i, k) => rules.targets(game().pos, i, k),
    zones: (i) => (rules.isFoundation(i) ? rules.FOUNDATIONS : [i]),
    whyNot(i, k) {
      const most = rules.tooMany(game().pos, i, k);
      return most === null ? null : `You can move ${most === 1 ? 'only 1 card' : `up to ${most} cards`} there right now. Clear a free cell or a column to move more.`;
    },
  }),
});
