import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shuffledDeck } from '../src/games/shared/cards.ts';
import { canFinish, deal, isWon, play } from '../src/games/solitaire/engine.ts';
import { hint } from '../src/games/solitaire/hints.ts';
import { position } from './helpers.ts';

test('moves part of a group to free the card under it', () => {
  // Moving only the 6 of spades lets the 7 of hearts go up
  const p = position({ 3: ['AH', '2H', '3H', '4H', '5H', '6H'], 6: ['-2C', '7H', '6S'], 7: ['7D'] });
  assert.deepEqual(hint(p), [6, 2, 7]);
});

test('turns over a hidden card when it can', () => {
  assert.deepEqual(hint(position({ 6: ['-2C', '7S'], 7: ['8D'] })), [6, 1, 7]);
});

test('draw three: does not suggest the stock for a card that never reaches the top', () => {
  // The three cards land as 9H, 5S, 2D with 2D on top. Only the buried 5S could be played.
  const p = position({ 0: ['2D', '5S', '9H'], 6: ['6H'] }, 3);
  assert.equal(hint(p), null);
  assert.equal(hint({ ...p, draw: 1 }), 'turn');
});

test('finds a card that comes up only after the waste is turned over', () => {
  assert.equal(hint(position({ 1: ['5S', '9H'], 6: ['6H'] })), 'turn');
});

test('does not shuffle a king between empty columns', () => {
  assert.equal(hint(position({ 6: ['KS'] })), null);
});

test('hints are always legal, always end, and win some games', () => {
  let wins = 0;
  for (let n = 1; n <= 150; n++) {
    let p = deal(shuffledDeck(n), n % 2 ? 1 : 3);
    let steps = 0;
    for (let m; !isWon(p) && !canFinish(p) && (m = hint(p)); steps++) {
      const next = play(p, m);
      assert.ok(next, `deal ${n}`);
      p = next;
      assert.ok(steps < 1000, `deal ${n} goes in circles`);
    }
    if (isWon(p) || canFinish(p)) wins++;
  }
  assert.ok(wins > 10, `won ${wins}`);
});
