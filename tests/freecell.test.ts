import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFullDeck } from '../src/games/shared/cards.ts';
import { bestTarget, canFinish, canLift, deal, finishingMove, isWon, legalMoves, play, randomDeal, replay, roomFor, targets, tooMany, type Move, type Position } from '../src/games/freecell/engine.ts';
import { dealHash, fromSave, makeMove, newGame, parseDealHash, restart, toSave, undo, type Game } from '../src/games/freecell/game.ts';
import { solve } from '../src/games/freecell/solver.ts';
import { card } from './helpers.ts';

const name = (c: number) => 'A23456789TJQK'[c % 13] + 'SHCD'[Math.floor(c / 13)];
/** Cells are piles 0 to 3, foundations 4 to 7 and columns 8 to 15 */
const position = (piles: Record<number, string[]>): Position =>
  Array.from({ length: 16 }, (_, i) => (piles[i] ?? []).map(card));
const suit = (s: string, to: number) => 'A23456789TJQK'.slice(0, to).split('').map((r) => r + s);

test('deal numbers match the classic Windows game', () => {
  // If this fails, shared deals and saved games will break. Don't just update the cards.
  const row = (n: number, k: number) => deal(n).slice(8).map((p) => p[k] === undefined ? '' : name(p[k])).join(' ').trim();
  assert.equal(row(1, 0), 'JD 2D 9H JC 5D 7H 7C 5H');
  assert.equal(row(1, 6), '6S 9C 2H 6H');
  assert.equal(row(617, 0), '7D AD 5C 3S 5S 8C 2D AH');
  for (const n of [1, 617, 11982, 32000, 999_999]) assert.ok(isFullDeck(deal(n).flat()));
});

test('random deals leave out the one that cannot be won', () => {
  const real = Math.random;
  const rolls = [11981 / 32000, 0.5];
  Math.random = () => rolls.shift()!;
  try { assert.equal(randomDeal(), 16001); } finally { Math.random = real; }
});

test('a free cell takes one card, and only if it is empty', () => {
  const p = position({ 0: ['KS'], 8: ['9H', '8S'] });
  assert.equal(play(p, [8, 1, 0]), null);
  assert.ok(play(p, [8, 1, 1]));
  assert.equal(play(p, [8, 0, 1]), null, 'a group cannot go in a cell');
});

test('any card can go in an empty column', () => {
  assert.ok(play(position({ 8: ['9H', '4C'] }), [8, 1, 9]));
});

test('only ordered groups can be picked up, and foundations keep their cards', () => {
  const p = position({ 4: ['AS'], 8: ['9H', '8S', '7D'], 9: ['9H', '8S', '7C'] });
  assert.ok(canLift(p, 8, 0));
  assert.equal(canLift(p, 9, 1), false);
  assert.equal(canLift(p, 4, 0), false);
});

test('group size depends on free cells and empty columns', () => {
  const fill = { 10: ['2S'], 11: ['2H'], 12: ['2C'], 13: ['2D'], 14: ['3S'], 15: ['3H'] };
  const run = ['9H', '8S', '7D', '6C'];
  const full = position({ ...fill, 0: ['KS'], 1: ['KH'], 8: run, 9: ['TS'] });
  assert.equal(roomFor(full, 9), 3);
  assert.equal(play(full, [8, 0, 9]), null);
  assert.equal(tooMany(full, 8, 0), 3);
  const open = position({ ...fill, 0: ['KS'], 8: run, 9: ['TS'] });
  assert.ok(play(open, [8, 0, 9]));
  assert.equal(tooMany(open, 8, 0), null);
  const { 15: _, ...oneEmpty } = fill;
  const p = position({ ...oneEmpty, 0: ['KS'], 1: ['KH'], 8: run, 9: ['TS'] });
  assert.equal(roomFor(p, 9), 6);
  assert.equal(roomFor(p, 15), 3, 'the empty column being filled does not count');
});

test('a tapped card goes home first, then to a column, then to a cell', () => {
  assert.equal(bestTarget(position({ 5: ['AH'], 8: ['2H'], 9: ['3S'] }), 8, 0), 5);
  assert.equal(bestTarget(position({ 8: ['KD', '2H'], 9: ['3S'] }), 8, 1), 9);
  assert.equal(bestTarget(position({ 8: ['KD', '2H'], 9: ['5S'] }), 8, 1), 0);
});

test('moves that make no sense are refused', () => {
  for (const m of [[8, 6, 8], [8, 0, 9], [8, -1, 0], [8, 6.5, 0], [8, 6, 0.5], [8, 6, 99], [99, 0, 0], [0, 0, 8], [8, NaN, 0]] as Move[])
    assert.equal(play(deal(1), m), null, JSON.stringify(m));
});

test('Finish shows only when every card can go straight home', () => {
  let p = position({ 0: ['KS'], 4: suit('S', 12), 5: suit('H', 11), 6: suit('C', 13), 7: suit('D', 13), 8: ['KH', 'QH'] });
  assert.ok(canFinish(p));
  for (let m; (m = finishingMove(p)); ) p = play(p, m)!;
  assert.ok(isWon(p));
  assert.equal(canFinish(p), false);
  assert.equal(canFinish(position({ 4: suit('S', 13), 5: suit('H', 11), 6: suit('C', 13), 7: suit('D', 13), 8: ['QH', 'KH'] })), false);
});

test('random legal play never loses a card, and replays exactly', () => {
  for (let n = 1; n <= 40; n++) {
    let p = deal(n);
    const log: Move[] = [];
    for (let i = 0; i < 120; i++) {
      const moves = legalMoves(p);
      if (!moves.length) break;
      const m = moves[(i * 7 + n) % moves.length];
      p = play(p, m)!;
      log.push(m);
      assert.ok(isFullDeck(p.flat()));
      assert.ok(p.slice(0, 4).every((c) => c.length <= 1));
    }
    assert.deepEqual(replay(deal(n), log), p);
  }
});

test('the solver wins with legal moves', () => {
  for (let n = 1; n <= 60; n++) {
    const answer = solve(deal(n));
    assert.equal(answer.result, 'win', `deal ${n}`);
    if (answer.result === 'win') assert.ok(isWon(replay(deal(n), answer.moves)!), `deal ${n}`);
  }
});

test('the solver says when a position is lost', () => {
  // Full cells, no empty column, and nothing fits anywhere
  const p = position({ 0: ['KS'], 1: ['KC'], 2: ['QS'], 3: ['QC'], 8: ['AS', 'JS'], 9: ['AC', 'JC'], 10: ['AH', '9S'], 11: ['AD', '9C'], 12: ['2S', '7S'], 13: ['2C', '7C'], 14: ['2H', '5S'], 15: ['2D', '5C'] });
  assert.equal(legalMoves(p).length, 0);
  assert.deepEqual(solve(p), { result: 'lost' });
});

const store = (x: unknown) => JSON.parse(JSON.stringify(x));
function played(n: number, count = 60): Game {
  let g = newGame(n);
  for (let i = 0; i < count; i++) { const m = legalMoves(g.pos); if (!m.length) break; g = makeMove(g, m[(i * 5) % m.length])!; }
  return g;
}

test('a game comes back as it was saved, and undo reaches the deal', () => {
  const g = { ...played(42), seconds: 90, counted: true };
  let back = fromSave(store(toSave(g)))!;
  assert.deepEqual(back, g);
  for (let u; (u = undo(back)); ) back = u;
  assert.deepEqual(back.pos, deal(42));
  assert.ok(restart(g).counted);
});

test('a damaged save is refused', () => {
  const good = store(toSave(played(42)));
  assert.ok(fromSave(good));
  for (const bad of [null, 5, [], {}, { ...good, v: 2 }, { ...good, number: 43 }, { ...good, number: 0 }, { ...good, log: 'x' },
    { ...good, log: [[8, 0, 9]] }, { ...good, log: [[8, 6]] }, { ...good, seconds: -1 }, { ...good, moves: 'x' }])
    assert.equal(fromSave(bad), null, JSON.stringify(bad)?.slice(0, 60));
});

test('deal links work', () => {
  assert.deepEqual(parseDealHash(dealHash(617)), { number: 617 });
  for (const bad of ['', '#deal-0', '#deal-1000000', '#deal-1-draw-3']) assert.equal(parseDealHash(bad), null);
});

test('every pile a card can go to is offered', () => {
  const p = position({ 0: ['KS'], 4: ['AS'], 8: ['9H', '2S'], 9: ['3H'], 10: ['3D'] });
  assert.deepEqual(targets(p, 8, 1), [4, 9, 10, 11, 12, 13, 14, 15, 1, 2, 3]);
});
