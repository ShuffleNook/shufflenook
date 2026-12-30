// Runs a game played with cards in piles: the shared page, with a card table on it.
// See solitaire/main.ts, freecell/main.ts and spider/main.ts.
import { runPage, type GameSpec, type GameState } from './page.ts';
import { setting } from './storage.ts';
import { CardTable, type Piles, type TableOptions } from './table.ts';

/** Cards to light up, and a pile they could go to */
type Spot = [pile: number, index: number, to?: number];

export interface CardGameSpec<G extends GameState, M> extends Omit<GameSpec<G, M, Spot>, 'surface'> {
  piles(game: G): Piles;
  table(game: () => G): Omit<TableOptions, 'tap' | 'move' | 'say'>;
  /** What tapping a card does: a move, 'nowhere' to shake it, or null for nothing */
  tap(game: G, pile: number, index: number): M | 'nowhere' | null;
  pileMove(from: number, index: number, to: number): M;
  /** Keys that tap a pile, such as D for the stock */
  keys?: Record<string, number>;
}

export function runCardGame<G extends GameState, M>(spec: CardGameSpec<G, M>) {
  runPage<G, M, Spot>({
    ...spec,
    surface(board, { game, act, say }) {
      function tap(pile: number, index: number) {
        const move = spec.tap(game(), pile, index);
        if (move === 'nowhere') table.refuse(pile, index);
        else if (move !== null) act(move);
      }
      const table = new CardTable(board, {
        ...spec.table(game), tap, say,
        move: (from, index, to) => act(spec.pileMove(from, index, to)),
      });
      setting(document.getElementById('tap') as HTMLSelectElement, 'tap', (value) => { table.choose = value === 'choose'; });
      return {
        get locked() { return table.locked; },
        set locked(on) { table.locked = on; },
        draw: (g, animate) => table.draw(spec.piles(g), animate),
        hint(spot) {
          table.hint(...spot);
          const [from, index, to] = spot;
          return to === undefined ? null : `Try moving ${table.describe(from, index)} to ${table.describe(to)}.`;
        },
        celebrate(g) {
          // The top card of each full pile, then the next one down, and so on
          const full = spec.piles(g).filter((pile) => pile.length);
          return table.celebrate(Array.from({ length: 13 }, (_, n) => full.map((pile) => pile[12 - n][0])).flat());
        },
        key(key) {
          const pile = spec.keys?.[key];
          if (pile !== undefined) tap(pile, spec.piles(game())[pile].length - 1);
        },
      };
    },
  });
}
