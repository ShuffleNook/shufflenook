import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardAfter, columnOf, count, isJump, legalMoves, movesFor, opposite, play, replay, result, rowOf, squareAt, start, type Board, type Move, type Piece, type Position, type Side } from '../src/games/checkers/engine.ts';
import { canUndo, fromSave, isHere, makeMove, newGame, toSave, undo, type Game } from '../src/games/checkers/game.ts';
import { step } from '../src/games/checkers/path.ts';
import { choose, SKILLS, type Skill } from '../src/games/checkers/player.ts';

const store = (x: unknown) => JSON.parse(JSON.stringify(x));
/** Always the same "random" numbers */
const steady = (seed = 1) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const QUICK: Skill = { depth: 4, ms: 60_000, slip: 0 };

/** A position from pieces by row and column, counting from 1 at the top left */
function position(pieces: [row: number, column: number, piece: Piece][], turn: Side = 1): Position {
  const board: Board = Array(32).fill(0);
  for (const [r, c, p] of pieces) { assert.ok(squareAt(r - 1, c - 1) >= 0, 'a dark square'); board[squareAt(r - 1, c - 1)] = p; }
  return { board, turn, quiet: 0, seen: ['start'] };
}
const at = (row: number, column: number) => squareAt(row - 1, column - 1);

function played(moves: number, seed = 5): Game {
  let g = newGame(2);
  const next = steady(seed);
  while (g.log.length < moves && !result(g.pos)) { const list = legalMoves(g.pos); g = makeMove(g, list[Math.floor(next() * list.length)])!; }
  return g;
}

test('squares and their rows and columns agree', () => {
  for (let s = 0; s < 32; s++) assert.equal(squareAt(rowOf(s), columnOf(s)), s);
  assert.equal(at(8, 1), 28, 'the bottom left corner is a dark square');
  for (const [r, c] of [[0, 0], [-1, 0], [8, 1], [3, 9]]) assert.equal(squareAt(r, c), -1);
});

test('the number of ways to play matches the published counts', () => {
  const ways = (board: Board, turn: Side, depth: number): number => {
    const moves = movesFor(board, turn);
    return depth === 1 ? moves.length : moves.reduce((n, m) => n + ways(boardAfter(board, m), -turn as Side, depth - 1), 0);
  };
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((d) => ways(start().board, 1, d)), [7, 49, 302, 1469, 7361, 36768, 179740]);
});

test('a jump has to be taken, and goes as far as it can', () => {
  const pos = position([[6, 3, 1], [5, 4, -1], [3, 4, -1], [8, 7, 1]]);
  assert.deepEqual(legalMoves(pos), [[at(6, 3), at(4, 5), at(2, 3)]]);
  assert.equal(play(pos, [at(6, 3), at(4, 5)]), null, 'stopping halfway');
  assert.equal(play(pos, [at(8, 7), at(7, 6)]), null, 'a move without a jump');
  assert.equal(count(play(pos, legalMoves(pos)[0])!.board, -1), 0);
});

test('being crowned ends the turn', () => {
  const pos = position([[3, 2, 1], [2, 3, -1], [2, 5, -1]]);
  assert.deepEqual(legalMoves(pos), [[at(3, 2), at(1, 4)]]);
  const next = play(pos, legalMoves(pos)[0])!;
  assert.equal(next.board[at(1, 4)], 2);
  assert.equal(count(next.board, -1), 1);
});

test('kings go backward, men do not, and a king can jump in a circle', () => {
  assert.equal(legalMoves(position([[4, 3, 2]])).length, 4);
  assert.equal(legalMoves(position([[4, 3, 1]])).length, 2);
  const around = position([[6, 3, 2], [5, 4, -1], [3, 4, -1], [3, 2, -1], [5, 2, -1]]);
  const moves = legalMoves(around);
  assert.ok(moves.length === 2 && moves.every((m) => m.length === 5 && m[0] === m[4]));
  const next = play(around, moves[0])!;
  assert.equal(next.board[at(6, 3)], 2);
  assert.equal(count(next.board, -1), 0);
});

test('the game ends when a side has no pieces or no moves', () => {
  assert.equal(result(start()), null);
  assert.equal(result(position([[4, 3, 1]], -1)), 'red');
  assert.equal(result(position([[4, 3, -1]], 1)), 'white');
  assert.equal(result(position([[5, 8, 1], [4, 7, -1], [3, 6, -1]], 1)), 'white', 'blocked');
  assert.equal(play(position([[4, 3, 1]], -1), [0, 5]), null);
});

test('going nowhere is a draw', () => {
  let pos: Position = position([[8, 1, 2], [1, 8, -2]]);
  const there: Move[] = [[at(8, 1), at(7, 2)], [at(1, 8), at(2, 7)]], back = there.map(([a, b]) => [b, a]);
  pos = play(pos, there[0])!; // the first position made by a move
  const loop = [there[1], back[0], back[1], there[0]];
  pos = replay(pos, loop)!;
  assert.equal(result(pos), null, 'twice');
  pos = replay(pos, loop)!;
  assert.equal(result(pos), 'draw', 'three times');
  assert.equal(result({ ...position([[8, 1, 2], [1, 8, -2]]), quiet: 80 }), 'draw');
});

test('the computer always plays legal moves and never changes the board it is given', () => {
  const next = steady();
  for (let n = 0; n < 6; n++) {
    let pos = start();
    for (let k = 0; k < 40 && !result(pos); k++) {
      const before = store(pos), list = legalMoves(pos);
      const move = k % 2 ? choose(pos, { depth: 2, ms: 60_000, slip: 70 }, next)! : list[Math.floor(next() * list.length)];
      assert.deepEqual(store(pos), before);
      pos = play(pos, move)!;
      assert.ok(pos);
    }
  }
});

test('the computer takes two pieces over one', () => {
  const pick = position([[6, 3, 1], [6, 7, 1], [5, 4, -1], [3, 4, -1], [5, 6, -1]]);
  const taken = 3 - count(play(pick, choose(pick, QUICK, steady())!)!.board, -1);
  assert.equal(taken, 2);
});

test('the hard level beats the easy one', () => {
  const next = steady(3);
  let won = 0;
  for (let n = 0; n < 4; n++) {
    let pos = start();
    const hard = n % 2 ? 1 : -1;
    while (!result(pos)) pos = play(pos, choose(pos, pos.turn === hard ? QUICK : SKILLS[1], next)!)!;
    if (result(pos) === (hard === 1 ? 'red' : 'white')) won++;
  }
  assert.ok(won >= 3, `won ${won} of 4`);
});

test('a saved game comes back exactly', () => {
  const g = { ...played(31), seconds: 60, counted: true };
  assert.deepEqual(fromSave(store(toSave(g))), g);
});

test('undo takes back the computer\'s answer too', () => {
  const even = played(10), odd = makeMove(even, legalMoves(even.pos)[0])!;
  assert.deepEqual(undo(even)!.log, even.log.slice(0, 8));
  assert.deepEqual(undo(odd)!.log, even.log, 'while the computer is thinking');
  assert.equal(undo(even)!.pos.turn, 1);
  assert.equal(undo(even)!.moves, even.moves + 1);
  assert.equal(undo(newGame(1)), null);
});

test('a damaged save is refused', () => {
  const good = store(toSave(played(12)));
  assert.ok(fromSave(good));
  for (const b of [null, 5, [], {}, { ...good, v: 2 }, { ...good, level: 4 }, { ...good, log: 'x' }, { ...good, log: [[0, 99]] }, { ...good, log: [[20]] },
    { ...good, log: good.log.slice(1) }, { ...good, seconds: -1 }, { ...good, moves: 1.5 }]) assert.equal(fromSave(b), null, JSON.stringify(b)?.slice(0, 60));
  assert.ok(isJump([at(6, 3), at(4, 5)]) && !isJump([at(6, 3), at(5, 4)]));
});

/** What gets played when the player taps these squares in turn */
function tapped(moves: Move[], squares: number[]): Move | null {
  let path = [squares[0]];
  for (const s of squares.slice(1)) {
    const next = step(moves, path, s);
    if (next === null || next === 'which way') return null;
    if ('move' in next) return next.move;
    path = next.path;
  }
  return null;
}

test('a jump goes the way the player taps, even when others end on the same square', () => {
  const board: Board = Array(32).fill(0);
  board[16] = 2;
  for (const s of [5, 6, 7, 13, 14, 15, 22]) board[s] = -1;
  const moves = movesFor(board, 1), short = [16, 9, 18, 25], long = [16, 9, 2, 11, 18, 25];
  assert.ok([short, long].every((m) => moves.some((x) => String(x) === String(m))));
  assert.deepEqual(tapped(moves, short), short);
  assert.deepEqual(tapped(moves, long), long);
  assert.equal(step(moves, [16], 25), 'which way', 'one tap on the end is not enough');
  assert.equal(step(moves, [16], 30), null);
});

test('tapping every square of any move plays exactly that move', () => {
  const next = steady(9);
  let shared = 0;
  for (let n = 0; n < 4000; n++) {
    // White pieces only on rows that the king jumps over, which gives plenty of branching jumps
    const from = Math.floor(next() * 32);
    const board = Array.from({ length: 32 }, (_, i): Piece => ((rowOf(i) + rowOf(from)) % 2 && next() < 0.6 ? -1 : 0));
    board[from] = 2;
    const moves = movesFor(board, 1);
    if (new Set(moves.map((m) => m[m.length - 1])).size < moves.length) shared++;
    for (const move of moves) assert.deepEqual(tapped(moves, move), move);
    if (moves.length === 1) assert.deepEqual(tapped(moves, [from, moves[0][moves[0].length - 1]]), moves[0], 'one tap is enough');
  }
  assert.ok(shared > 50, `only ${shared} boards had moves that end on the same square`);
});

test('playing white: the computer goes first, and undo leaves its opening move', () => {
  let g = newGame(1, -1);
  assert.ok(!canUndo(g));
  g = makeMove(g, legalMoves(g.pos)[0])!;
  assert.equal(g.moves, 0, "the computer's move isn't counted");
  assert.ok(!canUndo(g) && undo(g) === null);
  const opening = g.log.slice();
  g = makeMove(g, legalMoves(g.pos)[0])!;
  assert.equal(g.moves, 1);
  assert.deepEqual(undo(g)!.log, opening, 'while the computer is thinking');
  g = makeMove(g, legalMoves(g.pos)[0])!;
  assert.deepEqual(undo(g)!.log, opening);
  assert.equal(undo(g)!.pos.turn, -1);
  assert.deepEqual(fromSave(store(toSave(g))), g);
});

test('saves from before there was a choice of color are red', () => {
  const { side, ...old } = store(toSave(played(12)));
  assert.equal(side, 1);
  assert.equal(fromSave(old)!.side, 1);
  for (const bad of [0, 2, 'white', null]) assert.equal(fromSave({ ...old, side: bad }), null);
});

test('turning the board around swaps the two sides', () => {
  for (let s = 0; s < 32; s++) {
    assert.equal(opposite(opposite(s)), s);
    assert.deepEqual([rowOf(opposite(s)), columnOf(opposite(s))], [7 - rowOf(s), 7 - columnOf(s)]);
  }
});

test('two players: both sides move here, and undo takes back one move', () => {
  let g = newGame(1, -1, 'friend');
  for (let n = 1; n <= 7; n++) {
    assert.ok(isHere(g));
    g = makeMove(g, legalMoves(g.pos)[0])!;
    assert.equal(g.moves, n, 'both sides count');
  }
  assert.deepEqual(undo(g)!.log, g.log.slice(0, 6));
  assert.equal(undo(g)!.pos.turn, 1);
  let back = g;
  while (canUndo(back)) back = undo(back)!;
  assert.equal(back.log.length, 0);
  assert.deepEqual(fromSave(store(toSave(g))), g);
});

test('saves from before there were two players are against the computer', () => {
  const { opponent, ...old } = store(toSave(played(12)));
  assert.equal(opponent, 'computer');
  assert.equal(fromSave(old)!.opponent, 'computer');
  assert.equal(fromSave({ ...old, opponent: 'nobody' }), null);
  assert.ok(isHere(newGame(1, 1)) && !isHere(newGame(1, -1)), "red moves first, so white waits for the computer");
});
