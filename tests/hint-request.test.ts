import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HintRequest } from '../src/games/shared/hint-request.ts';
import type { Hint } from '../src/games/shared/page.ts';
import { deal } from '../src/games/freecell/engine.ts';
import { hint, type SolverWorker } from '../src/games/freecell/hints.ts';
import { solve } from '../src/games/freecell/solver.ts';

/** Stands in for the browser's Worker, and answers only when told to */
class FakeWorker implements SolverWorker {
  onmessage: SolverWorker['onmessage'] = null;
  onerror: SolverWorker['onerror'] = null;
  asked: unknown;
  stopped = false;
  postMessage(data: unknown) { this.asked = data; }
  terminate() { this.stopped = true; }
  answer(data: unknown) { this.onmessage?.call(this as never, { data } as MessageEvent); }
}
const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

/** The page's side of things: what it said about thinking, and the workers it started */
function setUp() {
  const said: boolean[] = [], workers: FakeWorker[] = [];
  const requests = new HintRequest<Hint>((on) => said.push(on), 20);
  const ask = (n: number) => requests.ask((signal) =>
    hint(deal(n), signal, () => { const w = new FakeWorker(); workers.push(w); return w; }));
  return { said, workers, requests, ask };
}

test('asking twice keeps the first search and shows one hint', async () => {
  const { said, workers, ask } = setUp();
  const first = ask(101), second = ask(101);
  assert.equal(await second, null);
  assert.equal(workers.length, 1);
  workers[0].answer(solve(deal(101)));
  assert.ok((await first)?.spot);
  assert.ok(workers[0].stopped);
  await pause(50);
  assert.deepEqual(said, [], 'a quick answer never says it is thinking, even later');
});

test('changing the board stops the search before it says anything', async () => {
  const { said, workers, requests, ask } = setUp();
  const old = ask(102);
  requests.cancel();
  assert.equal(await old, null, 'the promise settles');
  assert.ok(workers[0].stopped);
  await pause(50);
  assert.deepEqual(said, []);
});

test('changing the board clears the thinking message', async () => {
  const { said, requests, ask } = setUp();
  const old = ask(103);
  await pause(50);
  assert.deepEqual(said, [true]);
  requests.cancel();
  assert.deepEqual(said, [true, false], 'right away, not when the search ends');
  assert.equal(await old, null);
  assert.deepEqual(said, [true, false]);
});

test('a new hint after a change is not affected by the old one', async () => {
  const { said, workers, requests, ask } = setUp();
  const old = ask(104);
  requests.cancel();
  const fresh = ask(105);
  workers[0].answer(solve(deal(104))); // too late
  assert.equal(await old, null);
  await pause(50);
  assert.deepEqual(said, [true], 'only the new search is thinking');
  const answer = solve(deal(105));
  workers[1].answer(answer);
  assert.deepEqual((await fresh)?.spot, answer.result === 'win' && answer.moves[0]);
  assert.deepEqual(said, [true, false]);
});

test('a broken worker still gives a hint', async () => {
  const { workers, ask } = setUp();
  const found = ask(1);
  workers[0].onerror?.call(workers[0] as never, {} as ErrorEvent);
  assert.ok((await found)?.spot);
});

test('a search that fails does not block the next one', async () => {
  const requests = new HintRequest<Hint>(() => {}, 20);
  await assert.rejects(requests.ask(() => { throw new Error('oops'); }));
  assert.ok(await requests.ask(() => ({ message: 'fine' })));
});
