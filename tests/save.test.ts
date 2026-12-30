import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStats, withBest } from '../src/games/shared/stats.ts';
import { legalMoves } from '../src/games/solitaire/engine.ts';
import { arePilesValid, dealHash, fromOldSave, fromSave, makeMove, newGame, parseDealHash, restart, toSave, undo, type Game } from '../src/games/solitaire/game.ts';

const store = (x: unknown) => JSON.parse(JSON.stringify(x));
function played(n: number, count = 120): Game {
  let g = newGame(n, 3);
  for (let i = 0; i < count; i++) { const m = legalMoves(g.pos); g = makeMove(g, m[(i * 5) % m.length])!; }
  return g;
}

test('a game comes back exactly as it was saved', () => {
  const g = { ...played(42), seconds: 90, counted: true };
  assert.deepEqual(fromSave(store(toSave(g))), g);
});

test('undo goes all the way back, even after a reload', () => {
  let g = fromSave(store(toSave(played(9, 500))))!;
  for (let u; (u = undo(g)); ) g = u;
  assert.deepEqual(g.pos, newGame(9, 3).pos);
});

test('a damaged save is refused', () => {
  const good = store(toSave(played(42)));
  assert.ok(fromSave(good));
  const bad: unknown[] = [null, 5, 'x', [], {}, { ...good, v: 9 }, { ...good, number: 0 }, { ...good, number: '42' }, { ...good, number: 43 },
    { ...good, draw: 2 }, { ...good, log: null }, { ...good, log: [[6, 0, 6]] }, { ...good, log: [...good.log, [1, 2]] },
    { ...good, seconds: -1 }, { ...good, moves: null }, { ...good, number: null }];
  for (const b of bad) assert.equal(fromSave(b), null, JSON.stringify(b)?.slice(0, 60));
});

test('a game from the first version of the site carries over', () => {
  const g = played(42);
  const S = store({ p: g.pos.piles, order: g.deck, draw: 3, score: g.pos.score, moves: 120, t: 77, on: true, done: false });
  const back = fromOldSave({ S, hist: [] })!;
  assert.deepEqual(back.pos, g.pos);
  assert.equal(back.seconds, 77);
  assert.ok(back.counted);
  assert.deepEqual(fromSave(store(toSave(back))), back);
  assert.deepEqual(restart(back).pos, newGame(42, 3).pos);

  const double = store(S); double.p[0][0] = double.p[12][0];
  const missing = store(S); missing.p[0].pop();
  for (const b of [double, missing, { ...S, p: S.p.slice(1) }, { ...S, p: Array(13).fill(null) }, { ...S, order: [] }])
    assert.equal(fromOldSave({ S: b }), null);
});

test('board check catches cards in impossible places', () => {
  const { piles } = newGame(1, 1).pos;
  const p = store(piles); [p[0][0], p[12][6]] = [p[12][6], p[0][0]];
  assert.ok(arePilesValid(piles));
  assert.equal(arePilesValid(p), false);
});

test('restarting keeps the deal from counting twice', () => {
  const again = restart({ ...played(5), counted: true });
  assert.ok(again.counted);
  assert.equal(again.log.length, 0);
  assert.deepEqual(again.pos, newGame(5, 3).pos);
});

test('stats survive bad data', () => {
  assert.deepEqual(parseStats('no'), { played: 0, won: 0, lost: 0, drawn: 0, best: 0 });
  assert.deepEqual(parseStats({ played: 1, won: 3, best: -4 }), { played: 3, won: 3, lost: 0, drawn: 0, best: 0 });
  assert.deepEqual(parseStats({ played: 2, won: 1, lost: 3, drawn: 1.5, best: 9 }), { played: 5, won: 1, lost: 3, drawn: 1, best: 9 });
  assert.equal(withBest(parseStats({ best: 90 }), 60).best, 60);
  assert.equal(withBest(parseStats({ best: 90 }), 0).best, 1, 'an instant win does not erase the best time');
});

test('deal links keep the number and the draw', () => {
  for (const draw of [1, 3] as const) assert.deepEqual(parseDealHash(dealHash(10, draw)), { number: 10, draw });
  assert.deepEqual(parseDealHash('#deal-10'), { number: 10 });
  for (const bad of ['', '#deal-0', '#deal-10-draw-2', '#deal-1000000', '#deal-x', '#other']) assert.equal(parseDealHash(bad), null);
});
