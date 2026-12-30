import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFullDeck, shuffledDeck } from '../src/games/shared/cards.ts';
import { bestTarget, canFinish, deal, finishingMove, isWon, legalMoves, play, replay, targets, type Move, type Slot } from '../src/games/solitaire/engine.ts';
import { arePilesValid } from '../src/games/solitaire/game.ts';
import { position, card } from './helpers.ts';

test('a deal number always gives the same deck', () => {
  // If this fails, shared deals and saved games will break. Don't just update the numbers.
  assert.deepEqual(shuffledDeck(1).slice(0, 8), [24,44,23,10,43,31,50,41]);
  assert.notDeepEqual(shuffledDeck(1), shuffledDeck(2));
  for (const n of [1, 2, 500_000, 999_999]) assert.ok(isFullDeck(shuffledDeck(n)));
});

test('a new deal has the Klondike layout', () => {
  const { piles } = deal(shuffledDeck(7), 1);
  assert.equal(piles[0].length, 24);
  for (let i = 0; i < 7; i++) {
    assert.equal(piles[6 + i].length, i + 1);
    assert.deepEqual(piles[6 + i].map(([, up]) => up), [...Array(i).fill(0), 1]);
  }
  assert.ok(arePilesValid(piles));
});

test('columns build down in switching colors', () => {
  const p = position({ 6: ['7S'], 7: ['8H'], 8: ['8C'], 9: ['9D'] });
  assert.deepEqual(targets(p, 6, 0), [7]);
  assert.equal(play(p, [6, 0, 8]), null);
  assert.equal(play(p, [6, 0, 9]), null);
});

test('only a king goes in an empty column', () => {
  const p = position({ 6: ['QS'], 7: ['KH'] }, 1);
  assert.equal(play(p, [6, 0, 8]), null);
  assert.ok(play(p, [7, 0, 8]));
});

test('foundations go up in suit, one card at a time', () => {
  const p = position({ 3: ['AH'], 6: ['3S', '2H'], 7: ['2S'], 8: ['2H', 'AS'] });
  assert.ok(play(p, [6, 1, 3]));
  assert.equal(play(p, [7, 0, 3]), null);
  assert.equal(play(p, [8, 0, 3]), null, 'a group cannot go up');
});

test('moving a group turns over the hidden card and scores it', () => {
  const p = position({ 6: ['-4C', '7S', '6H'], 7: ['8D'] });
  const next = play(p, [6, 1, 7])!;
  assert.deepEqual(next.piles[6], [[card('4C'), 1]] satisfies Slot[]);
  assert.equal(next.piles[7].length, 3);
  assert.equal(next.score, 5);
  assert.equal(p.piles[6].length, 3, 'the old position is unchanged');
});

test('draw three turns three, and the waste goes back in the same order', () => {
  const start = deal(shuffledDeck(3), 3);
  let p = play(start, 'turn')!;
  assert.equal(p.piles[1].length, 3);
  for (let i = 0; i < 7; i++) p = play(p, 'turn')!;
  assert.equal(p.piles[0].length, 0);
  p = play(p, 'turn')!;
  assert.deepEqual(p.piles, start.piles);
});

test('moves that make no sense are refused', () => {
  const p = deal(shuffledDeck(5), 1);
  for (const m of [[0, 23, 6], [12, 0, 6], [6, 0, 6], [6, 5, 7], [6, -1, 7], [40, 0, 6], [6, 0, 40], [6, 0.5, 7], [6, 0, 6.5], [6, 0, 2.5], [6.5, 0, 7], [6, 0, NaN]] as Move[])
    assert.equal(play(p, m), null, JSON.stringify(m));
});

test('a tapped card prefers its foundation and never comes down from one', () => {
  const p = position({ 3: ['AH'], 6: ['2H'], 7: ['3S'] });
  assert.equal(bestTarget(p, 6, 0), 3);
  assert.equal(bestTarget(play(p, [6, 0, 3])!, 3, 1), null);
});

test('random legal play never breaks the board, and replays exactly', () => {
  for (let n = 1; n <= 60; n++) {
    const start = deal(shuffledDeck(n), n % 2 ? 1 : 3);
    const log: Move[] = [];
    let p = start;
    for (let i = 0; i < 150; i++) {
      const moves = legalMoves(p);
      const move = moves[(i * 7 + n) % moves.length];
      p = play(p, move)!;
      log.push(move);
      assert.ok(arePilesValid(p.piles), `deal ${n}, move ${i}`);
      assert.ok(p.score >= 0);
    }
    assert.deepEqual(replay(start, log), p);
  }
});

test('a cleared board finishes itself', () => {
  const run = (s: string, to: number) => 'A23456789TJQK'.slice(0, to).split('').map((r) => r + s);
  let p = position({ 2: run('S', 13), 3: run('H', 11), 4: run('C', 12), 5: run('D', 13), 6: ['KC', 'QH'], 7: ['KH'] });
  assert.ok(canFinish(p));
  for (let m; (m = finishingMove(p)); ) p = play(p, m)!;
  assert.ok(isWon(p));
  assert.equal(canFinish(p), false);
});
