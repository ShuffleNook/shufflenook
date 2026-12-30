// The Spider page
import { randomDealNumber } from '../shared/cards.ts';
import { runCardGame } from '../shared/card-game.ts';
import { clock } from '../shared/stats.ts';
import { read } from '../shared/storage.ts';
import * as rules from './engine.ts';
import { dealHash, fromSave, isSuits, makeMove, newGame, parseDealHash, restart, score, toSave, undo, type Game } from './game.ts';
import { hint } from './hints.ts';
import { SAVE_KEY, STATS_KEYS } from './keys.ts';

const SUITS = { 1: 'one suit', 2: 'two suits', 4: 'four suits' };
const dealsLeft = (g: Game) => g.pos.piles[rules.STOCK].length / 10;

runCardGame<Game, rules.Move>({
  saveKey: SAVE_KEY,
  statsKey: (g) => STATS_KEYS[g.pos.suits],
  load: () => fromSave(read(SAVE_KEY)),
  toSave,
  random: randomDealNumber,
  create: (number, suits) => newGame(number, isSuits(suits) ? suits : 1),
  variant: (g) => g.pos.suits,
  restart,
  move: makeMove,
  undo,
  isWon: (g) => rules.isWon(g.pos),
  // Runs leave the table by themselves, so there's nothing to finish
  canFinish: () => false,
  finishingMove: () => null,
  piles: (g) => g.pos.piles,
  score,
  keys: { d: rules.STOCK },
  pileMove: (from, index, to) => [from, index, to],
  hash: dealHash,
  parseHash(hash) {
    const link = parseDealHash(hash);
    return link && { number: link.number, variant: link.suits };
  },
  text: {
    newGame: 'Pick how many suits to play with. Fewer is easier.',
    won: (g) => `${score(g)} points in ${clock(g.seconds)} and ${g.moves} moves.`,
    stats: (g) => `With ${SUITS[g.pos.suits]}`,
    link: ({ number, variant }) => `This link is for deal ${number}${isSuits(variant) ? ` with ${SUITS[variant]}` : ''}.`,
  },

  news(before, after) {
    const done = rules.runsDone(after.pos);
    return done > rules.runsDone(before.pos) ? `That's a full run! ${8 - done} to go.` : null;
  },

  tap(g, i, k) {
    if (i === rules.STOCK) return rules.dealProblem(g.pos) ? 'nowhere' : 'deal';
    const to = rules.bestTarget(g.pos, i, k);
    return to === null ? 'nowhere' : [i, k, to];
  },

  hint(g) {
    const move = hint(g);
    if (!move) return { message: "I can't find a helpful move. Try undo or a new deal." };
    if (move === 'deal') return { spot: [rules.STOCK, g.pos.piles[rules.STOCK].length - 1], message: 'Deal from the stock.' };
    return { spot: move };
  },

  table: (game) => ({
    cards: 104,
    face: (c) => rules.face(c, game().pos.suits),
    slots: [
      { label: 'stock' },
      ...rules.RUNS.map(() => ({ label: 'space for a finished run' })),
      ...rules.COLUMNS.map((_, i) => ({ label: `column ${i + 1}` })),
    ],
    rows: [[0, ...rules.RUNS], rules.COLUMNS],
    across: 10,
    place: (i) => (i === 0 ? [0, 0] : i < 9 ? [i + 1, 0] : [i - 9, 1]),
    // The stock shows one card back for each deal that's left
    shift: (i, k) => (i === rules.STOCK ? Math.floor(k / 10) * 0.2 : 0),
    canLift: (i, k) => rules.canLift(game().pos, i, k),
    targets: (i, k) => rules.targets(game().pos, i, k),
    isButton: (i) => i === rules.STOCK,
    buttonLabel() {
      const left = dealsLeft(game());
      return left ? `Deal a card to each column, ${left} ${left === 1 ? 'deal' : 'deals'} left` : 'Empty stock';
    },
    whyNot(i) {
      if (i !== rules.STOCK) return null;
      return rules.dealProblem(game().pos) === 'empty column'
        ? 'Put a card in every empty column before you deal.' : 'The stock is empty.';
    },
  }),
});
