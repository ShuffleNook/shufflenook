// The solitaire page
import { randomDealNumber } from '../shared/cards.ts';
import { suitArt } from '../shared/card-art.ts';
import { runCardGame } from '../shared/card-game.ts';
import { clock } from '../shared/stats.ts';
import { read } from '../shared/storage.ts';
import * as rules from './engine.ts';
import { dealHash, fromOldSave, fromSave, makeMove, newGame, parseDealHash, restart, toSave, undo, type Game } from './game.ts';
import { hint } from './hints.ts';
import { OLD_SAVE_KEY, SAVE_KEY, STATS_KEY } from './keys.ts';

const REDEAL = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff90" stroke-width="2.5" stroke-linecap="round"><path d="M19 12a7 7 0 1 1-2-5M17.500 2.500V7H13"/></svg>';

runCardGame<Game, rules.Move>({
  saveKey: SAVE_KEY,
  statsKey: STATS_KEY,
  load() {
    const saved = fromSave(read(SAVE_KEY)) ?? fromOldSave(read(OLD_SAVE_KEY));
    try { localStorage.removeItem(OLD_SAVE_KEY); } catch { /* storage is blocked */ }
    return saved;
  },
  toSave,
  random: randomDealNumber,
  create: (number, draw) => newGame(number, draw === 3 ? 3 : 1),
  variant: (g) => g.pos.draw,
  restart,
  move: makeMove,
  undo,
  isWon: (g) => rules.isWon(g.pos),
  canFinish: (g) => rules.canFinish(g.pos),
  finishingMove: (g) => rules.finishingMove(g.pos),
  piles: (g) => g.pos.piles,
  score: (g) => g.pos.score,
  keys: { d: rules.STOCK },
  pileMove: (from, index, to) => [from, index, to],
  hash: (g) => dealHash(g.number!, g.pos.draw),
  parseHash(hash) {
    const link = parseDealHash(hash);
    return link && { number: link.number, variant: link.draw };
  },
  text: {
    newGame: 'Pick how many cards the stock turns.',
    won: (g) => `${g.pos.score} points in ${clock(g.seconds)} and ${g.moves} moves.`,
    link: ({ number, variant }) => `This link is for deal ${number}${variant ? `, draw ${variant === 1 ? 'one' : 'three'}` : ''}.`,
  },

  tap(g, i, k) {
    if (i === rules.STOCK) return 'turn';
    const to = rules.bestTarget(g.pos, i, k);
    if (to !== null) return [i, k, to];
    return rules.isFoundation(i) ? null : 'nowhere';
  },

  hint(g) {
    const move = hint(g.pos);
    if (!move) return { message: "I can't find a helpful move. Try undo or a new deal." };
    if (move !== 'turn') return { spot: move };
    const { length } = g.pos.piles[rules.STOCK];
    return { spot: [rules.STOCK, length - 1], message: length ? 'Draw from the stock.' : 'Turn the waste back over.' };
  },

  table: (game) => ({
    slots: [
      { label: 'stock', art: REDEAL }, { label: 'waste', bare: true },
      ...['spades', 'hearts', 'clubs', 'diamonds'].map((s, i) => ({ label: `${s} foundation`, art: suitArt(i) })),
      ...rules.COLUMNS.map((_, i) => ({ label: `column ${i + 1}` })),
    ],
    rows: [[0, 1, 2, 3, 4, 5], rules.COLUMNS],
    across: 7,
    place: (i) => (i < 2 ? [i, 0] : i < 6 ? [i + 1, 0] : [i - 6, 1]),
    // Draw three shows the last three cards side by side
    shift: (i, k, count) => (i === rules.WASTE && game().pos.draw === 3 ? 0.4 * Math.max(0, k - Math.max(0, count - 3)) : 0),
    canLift: (i, k) => rules.canLift(game().pos, i, k),
    targets: (i, k) => rules.targets(game().pos, i, k),
    zones: (i) => (rules.isFoundation(i) ? rules.FOUNDATIONS : [i]),
    isButton: (i) => i === rules.STOCK,
    buttonLabel() {
      const { piles } = game().pos;
      return piles[rules.STOCK].length ? 'Draw from the stock' : piles[rules.WASTE].length ? 'Turn the waste back over' : 'Empty stock';
    },
  }),
});
