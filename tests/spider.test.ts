import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestTarget, canLift, COLUMNS, deal, dealProblem, face, isLegal, isWon, legalMoves, play, RUNS, runsDone, STOCK, type Position, type Slot, type Suits } from '../src/games/spider/engine.ts';
import { boardAt, dealHash, fromSave, makeMove, newGame, parseDealHash, restart, score, toSave, undo, type Game } from '../src/games/spider/game.ts';
import { hint } from '../src/games/spider/hints.ts';

const store = (x: unknown) => JSON.parse(JSON.stringify(x));

/** Columns from names such as '7S', or '-7S' face down. Odd sets of cards are hearts with 2 or 4 suits. */
function table(columns: string[][], suits: Suits = 2, stock = 0): Position {
  const used = new Set<number>();
  const take = (name: string) => {
    const rank = 'A23456789TJQK'.indexOf(name[0]), suit = 'SHCD'.indexOf(name[1]);
    for (let c = suit * 13 + rank; c < 104; c += suits * 13) if (!used.has(c)) { used.add(c); return c; }
    throw new Error(`no more ${name}`);
  };
  const piles: Slot[][] = Array.from({ length: 19 }, () => []);
  columns.forEach((names, i) => {
    piles[COLUMNS[i]] = names.map((n): Slot => (n[0] === '-' ? [take(n.slice(1)), 0] : [take(n), 1]));
  });
  for (let c = 0; piles[STOCK].length < stock; c++) if (!used.has(c)) { used.add(c); piles[STOCK].push([c, 0]); }
  return { piles, suits };
}
const RUN = ['KS', 'QS', 'JS', 'TS', '9S', '8S', '7S', '6S', '5S', '4S', '3S', '2S', 'AS'];
const [A, B, C] = COLUMNS;

function played(number: number, suits: Suits, count: number): Game {
  let g = newGame(number, suits);
  for (let i = 0; i < count; i++) { const m = legalMoves(g.pos); if (!m.length) break; g = makeMove(g, m[(i * 7) % m.length])!; }
  return g;
}

test('a deal has 104 cards in the usual layout and never changes', () => {
  const { piles } = deal(1, 4);
  assert.deepEqual(COLUMNS.map((i) => piles[i].length), [6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
  assert.ok(COLUMNS.every((i) => piles[i].every(([, up], k) => up === (k === piles[i].length - 1 ? 1 : 0))));
  assert.equal(piles[STOCK].length, 50);
  assert.equal(new Set(piles.flat().map(([c]) => c)).size, 104);
  // If this fails, shared deals and saved games have broken
  assert.deepEqual(COLUMNS.map((i) => piles[i].at(-1)![0]), [91, 52, 37, 20, 80, 7, 62, 2, 59, 79]);
});

test('each number of suits uses the right cards', () => {
  for (const suits of [1, 2, 4] as const) {
    const count = new Map<number, number>();
    for (let c = 0; c < 104; c++) count.set(face(c, suits), (count.get(face(c, suits)) ?? 0) + 1);
    assert.equal(count.size, suits * 13);
    assert.ok([...count.values()].every((n) => n === 8 / suits));
  }
});

test('any suit can go one below, but only one suit moves together', () => {
  const pos = table([['8S', '7S', '6S'], ['9H'], ['8H', '7S'], ['7H']]);
  assert.ok(isLegal(pos, [A, 0, B]));
  assert.ok(!canLift(pos, C, 0), 'mixed suits stay put');
  assert.ok(isLegal(pos, [A, 2, C]));
  assert.ok(!isLegal(pos, [A, 1, B]), 'not one below');
  assert.ok(isLegal(pos, [A, 1, COLUMNS[5]]), 'anything can go in an empty column');
  for (const to of [STOCK, RUNS[0], 9.5, 40, -1]) assert.ok(!isLegal(pos, [A, 2, to]));
  for (const k of [-1, 0.5, 3]) assert.ok(!isLegal(pos, [A, k, B]));
});

test('moving a card turns up the one under it', () => {
  const next = play(table([['-4S', '6S'], ['7H']]), [A, 1, B])!;
  assert.deepEqual(next.piles[A].map(([, up]) => up), [1]);
});

test('a finished run leaves, and turns up the card under it', () => {
  const next = play(table([['-4H', ...RUN.slice(0, 12)], ['AS']]), [B, 0, A])!;
  assert.equal(runsDone(next), 1);
  assert.equal(next.piles[RUNS[0]].length, 13);
  assert.deepEqual(next.piles[A].map(([, up]) => up), [1]);
  const mixed = play(table([[...RUN.slice(0, 12)], ['AH']]), [B, 0, A])!;
  assert.equal(runsDone(mixed), 0, 'one wrong suit is not a run');
});

test('a deal can finish a run too', () => {
  const pos = table([RUN.slice(0, 12), ...COLUMNS.slice(1).map((_, i) => [i < 4 ? 'KH' : i < 8 ? 'QH' : '2H'])]);
  const ace = 26; // spades again, from the third set of cards
  const rest = Array.from({ length: 104 }, (_, c) => c).filter((c) => c !== ace && !pos.piles.flat().some(([d]) => d === c)).slice(0, 9);
  pos.piles[STOCK] = [...rest, ace].map((c) => [c, 0]);
  const next = play(pos, 'deal')!;
  assert.equal(runsDone(next), 1);
  assert.equal(next.piles[A].length, 0);
  assert.equal(next.piles[STOCK].length, 0);
});

test('the stock needs a card in every column, unless there are too few', () => {
  const nine = COLUMNS.slice(1).map((_, i) => [i % 2 ? 'KS' : i < 7 ? 'KH' : 'QH']);
  assert.equal(dealProblem(table([...nine, ['2S']], 2, 10)), null);
  assert.equal(dealProblem(table([...nine.slice(0, 8), ['3H', '2S']], 2, 10)), 'empty column');
  assert.equal(dealProblem(table(nine, 2, 10)), null, 'nine cards can never fill ten columns');
  assert.equal(dealProblem(table([...nine, ['2S']])), 'none left');
});

test('a tap prefers its own suit, then any card, then an empty column', () => {
  assert.equal(bestTarget(table([['-2S', '6S'], ['7H'], ['7S'], []]), A, 1), C);
  assert.equal(bestTarget(table([['-2S', '6S'], ['7H']]), A, 1), B);
  assert.equal(bestTarget(table([['-2S', '6S'], ['9H']]), A, 1), C);
  assert.equal(bestTarget(table([['6S'], ['9H']]), A, 0), null, 'a whole column has no reason to move');
});

test('cards never go missing, however the game is played', () => {
  for (const suits of [1, 2, 4] as const) for (let n = 1; n <= 10; n++) {
    const { piles } = played(n, suits, 150).pos;
    assert.equal(new Set(piles.flat().map(([c]) => c)).size, 104);
    assert.ok(COLUMNS.every((i) => !piles[i].length || piles[i].at(-1)![1]));
  }
});

test('a saved game comes back exactly, and undo goes all the way', () => {
  const g = { ...played(42, 2, 120), seconds: 60, counted: true };
  let back = fromSave(store(toSave(g)))!;
  assert.deepEqual(back, g);
  for (let u; (u = undo(back)); ) back = u;
  assert.deepEqual(back.pos, newGame(42, 2).pos);
  assert.deepEqual(boardAt(g, 0), newGame(42, 2).pos);
  assert.ok(restart(g).counted);
});

test('a damaged save is refused', () => {
  const good = store(toSave(played(42, 2, 40)));
  assert.ok(fromSave(good));
  for (const b of [null, 5, [], {}, { ...good, v: 2 }, { ...good, number: 0 }, { ...good, number: 43 }, { ...good, suits: 3 },
    { ...good, suits: '2' }, { ...good, log: 'deal' }, { ...good, log: [[9, 0, 9]] }, { ...good, log: [...good.log, 'turn'] },
    { ...good, seconds: -1 }, { ...good, moves: 1.5 }]) assert.equal(fromSave(b), null, JSON.stringify(b)?.slice(0, 60));
});

test('score starts at 500 and links keep the suits', () => {
  const g = newGame(10, 4);
  assert.equal(score(g), 500);
  assert.equal(score(undo(makeMove(g, 'deal')!)!), 498);
  assert.deepEqual(parseDealHash(dealHash(g)), { number: 10, suits: 4 });
  assert.deepEqual(parseDealHash('#deal-10'), { number: 10 });
  for (const bad of ['', '#deal-0', '#deal-10-suits-3', '#deal-10-draw-1']) assert.equal(parseDealHash(bad), null);
});

test('hints win a one-suit deal without going in circles', () => {
  let g = newGame(1, 1);
  while (!isWon(g.pos)) {
    const move = hint(g);
    assert.ok(move && g.moves < 400, `stuck after ${g.moves} moves`);
    g = makeMove(g, move)!;
  }
});

test('hints fill an empty column when that is what a deal needs, and then deal', () => {
  const kings = ['KS', 'KH', 'KC', 'KD', 'KS', 'KH', 'KC', 'KD'].map((c) => [c]);
  const g = { ...newGame(1, 4), pos: table([...kings, ['5D', '2H'], []], 4, 10) };
  const move = hint(g);
  assert.deepEqual(move, [COLUMNS[8], 1, COLUMNS[9]]);
  assert.equal(hint({ ...g, pos: play(g.pos, move!)! }), 'deal');
});

test("hints don't depend on cards the player can't see", () => {
  for (let n = 1; n <= 6; n++) {
    const g = { ...newGame(n, 4), log: [] };
    // Swap every hidden card for a different one
    const hidden = g.pos.piles.flat().filter(([, up]) => !up).map(([c]) => c), turned = [...hidden.slice(1), hidden[0]];
    const piles = g.pos.piles.map((p) => p.map(([c, up]): Slot => (up ? [c, up] : [turned[hidden.indexOf(c)], up])));
    assert.deepEqual(hint({ ...g, pos: { ...g.pos, piles } }), hint(g));
  }
});
