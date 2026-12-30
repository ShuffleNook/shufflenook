import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATTEMPTS, deal, dealWithAnswer, hint, isFree, isStuck, isWon, openPairs, play, replay, tilesLeft, type Position } from '../src/games/mahjong/engine.ts';
import { dealHash, fromSave, makeMove, newGame, parseDealHash, restart, toSave, undo, type Game } from '../src/games/mahjong/game.ts';
import { LAYOUTS, NEIGHBORS, type LayoutName } from '../src/games/mahjong/layouts.ts';
import { kindOf, matches, tileName } from '../src/games/mahjong/tiles.ts';

const NAMES = ['turtle', 'tower'] as LayoutName[];
const store = (x: unknown) => JSON.parse(JSON.stringify(x));

/** Takes the first open pair each time, which soon gets stuck, and shuffles when it does */
function played(number: number, layout: LayoutName, count = 200, shuffling = true): Game {
  let g = newGame(number, layout);
  for (let i = 0; i < count; i++) {
    const next = makeMove(g, openPairs(g.pos)[0] ?? (shuffling ? 'shuffle' : [0, 0]));
    if (!next) break;
    g = next;
  }
  return g;
}

test('each layout has 144 places, and nothing overlaps or floats', () => {
  for (const name of NAMES) {
    const places = LAYOUTS[name];
    assert.equal(places.length, 144);
    places.forEach((a, i) => {
      const over = places.filter((b, k) => k !== i && Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2);
      assert.ok(over.every((b) => b.z !== a.z), `${name} ${i} overlaps`);
      if (a.z) assert.ok(over.some((b) => b.z === a.z - 1), `${name} ${i} floats`);
    });
  }
});

test('a deal has the right tiles and never changes', () => {
  for (const name of NAMES) {
    const { tiles } = deal(1, name);
    assert.equal(new Set(tiles).size, 144);
    const kinds = tiles.map((t) => kindOf(t!));
    for (let k = 0; k < 36; k++) assert.equal(kinds.filter((x) => x === k).length, 4);
  }
  // If these fail, shared deals and saved games have broken
  assert.deepEqual(deal(1, 'turtle').tiles.slice(0, 12), [109, 140, 106, 73, 132, 33, 8, 5, 50, 39, 143, 1]);
  assert.deepEqual(deal(999999, 'tower').tiles.slice(0, 12), [103, 67, 72, 1, 92, 64, 47, 21, 141, 80, 36, 6]);
});

test('every deal can be won', () => {
  for (const name of NAMES) for (let n = 1; n <= 300; n++) {
    const { pos, answer, attempt } = dealWithAnswer(n, name);
    assert.ok(attempt <= ATTEMPTS / 4, 'a layout this hard to fill could run out of tries on some deals');
    assert.ok(isWon(replay(pos, answer)!), `${name} ${n}`);
  }
});

test('flowers match flowers and seasons match seasons', () => {
  assert.ok(matches(0, 3) && matches(136, 139) && matches(140, 143));
  assert.ok(!matches(3, 4) && !matches(139, 140) && !matches(5, 5));
  assert.deepEqual([0, 71, 100, 108, 135, 136, 143].map(tileName),
    ['1 of dots', '9 of bamboo', '8 of characters', 'East wind', 'White dragon', 'Plum, a flower', 'Winter, a season']);
});

test('a tile is free with its top and one side clear', () => {
  const pos = deal(1, 'turtle');
  assert.ok(isFree(pos, 0) && isFree(pos, 11), 'the ends of the top row');
  assert.ok(!isFree(pos, 1), 'between two others');
  assert.ok(isFree(pos, 143), 'the very top');
  const under = NEIGHBORS.turtle.flatMap(({ above }, i) => (above.includes(143) && LAYOUTS.turtle[i].z === 3 ? [i] : []));
  assert.equal(under.length, 4);
  assert.ok(under.every((i) => !isFree(pos, i)), 'partly covered');
  for (const bad of [-1, 144, 0.5]) assert.ok(!isFree(pos, bad));
});

test('only free, matching pairs can be taken', () => {
  const pos = deal(3, 'tower'), [a, b] = openPairs(pos)[0];
  assert.equal(tilesLeft(play(pos, [a, b])!), 142);
  assert.equal(play(pos, [a, a]), null);
  const other = pos.tiles.findIndex((t, i) => isFree(pos, i) && !matches(t!, pos.tiles[a]!) && i !== a);
  assert.equal(play(pos, [a, other]), null);
  const blocked = pos.tiles.findIndex((t, i) => !isFree(pos, i) && matches(t!, pos.tiles[a]!));
  if (blocked >= 0) assert.equal(play(pos, [a, blocked]), null);
  assert.equal(play(pos, 'shuffle'), null, 'no shuffling while there are pairs');
});

test('a shuffle keeps the same tiles in the same places, and opens a pair', () => {
  let tried = 0;
  for (let n = 1; n <= 40; n++) {
    const { pos } = played(n, 'turtle', 200, false);
    if (!isStuck(pos)) continue;
    const next = play(pos, 'shuffle');
    if (!next) continue;
    tried++;
    const list = (p: Position) => p.tiles.filter((t) => t !== null).sort((a, b) => a! - b!);
    assert.deepEqual(list(next), list(pos));
    assert.deepEqual(next.tiles.map((t) => t === null), pos.tiles.map((t) => t === null));
    assert.ok(openPairs(next).length);
    assert.deepEqual(play(pos, 'shuffle'), next, 'the same every time');
  }
  assert.ok(tried > 10);
});

test('two tiles stacked on each other cannot be shuffled free', () => {
  const pos = deal(1, 'turtle');
  const top = 143, below = NEIGHBORS.turtle.findIndex(({ above }) => above.includes(top));
  const tiles = pos.tiles.map((_, i) => (i === top ? 0 : i === below ? 1 : null));
  assert.ok(isStuck({ ...pos, tiles }));
  assert.equal(play({ ...pos, tiles }, 'shuffle'), null);
});

test("hints only offer pairs that can be taken, and don't depend on blocked tiles", () => {
  for (const name of NAMES) for (let n = 1; n <= 5; n++) {
    const pos = deal(n, name), pair = hint(pos)!;
    assert.ok(play(pos, pair));
    const hidden = pos.tiles.flatMap((t, i) => (isFree(pos, i) ? [] : [t]));
    hidden.push(hidden.shift()!);
    assert.deepEqual(hint({ ...pos, tiles: pos.tiles.map((t, i) => (isFree(pos, i) ? t : hidden.shift()!)) }), pair);
  }
});

test('a saved game comes back exactly, with shuffles, and undo goes all the way', () => {
  const g = { ...[...Array(20).keys()].map((n) => played(n + 1, 'turtle')).find((x) => x.log.includes('shuffle'))!, seconds: 60, counted: true };
  let back = fromSave(store(toSave(g)))!;
  assert.deepEqual(back, g);
  for (let u; (u = undo(back)); ) back = u;
  assert.deepEqual(back.pos, newGame(g.number, 'turtle').pos);
  assert.ok(restart(g).counted);
});

test('a damaged save is refused', () => {
  const good = store(toSave(played(42, 'tower', 10)));
  assert.ok(fromSave(good));
  for (const b of [null, 5, [], {}, { ...good, v: 2 }, { ...good, number: 0 }, { ...good, number: 43 }, { ...good, layout: 'turtle' }, { ...good, layout: 'constructor' },
    { ...good, log: 'x' }, { ...good, log: [[0, 0]] }, { ...good, log: [...good.log, 'shuffle'] }, { ...good, log: [[0, 1, 2]] }, { ...good, seconds: -1 }, { ...good, moves: 1.5 }])
    assert.equal(fromSave(b), null, JSON.stringify(b)?.slice(0, 60));
});

test('links keep the layout', () => {
  assert.deepEqual(parseDealHash(dealHash(newGame(10, 'tower'))), { number: 10, layout: 'tower' });
  assert.deepEqual(parseDealHash('#deal-10'), { number: 10 });
  for (const bad of ['', '#deal-0-tower', '#deal-10-wide', '#deal-10-constructor', '#deal-1000000']) assert.equal(parseDealHash(bad), null);
});
