// American checkers rules. Nothing here touches the page, so it runs in tests and could run on a server.

/** 1 is a red man and 2 a red king, -1 and -2 are white, 0 is empty. Red starts at the bottom and moves first. */
export type Piece = -2 | -1 | 0 | 1 | 2;
export type Side = 1 | -1;
/** The 32 dark squares, left to right and top to bottom */
export type Board = Piece[];
/** The squares a piece goes through, from where it starts to where it ends up */
export type Move = number[];
export interface Position {
  board: Board;
  turn: Side;
  /** Moves by either side since a piece was taken or a man moved. A game where nothing happens is a draw. */
  quiet: number;
  /** Boards since then, to spot a position coming up for the third time */
  seen: string[];
}

export const rowOf = (square: number) => square >> 2;
export const columnOf = (square: number) => (square % 4) * 2 + (rowOf(square) % 2 ? 0 : 1);
export const squareAt = (row: number, column: number) =>
  row >= 0 && row < 8 && column >= 0 && column < 8 && (row + column) % 2 === 1 ? row * 4 + (column >> 1) : -1;

/** The square in the same place when the board is turned around */
export const opposite = (square: number) => 31 - square;

// Directions 0 and 1 go up the board, the way red men move. 2 and 3 go down.
const DIRECTIONS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const reach = (distance: number) => Array.from({ length: 32 }, (_, s) =>
  DIRECTIONS.map(([r, c]) => squareAt(rowOf(s) + r * distance, columnOf(s) + c * distance)));
const NEXT = reach(1), OVER = reach(2);

const directionsOf = (piece: Piece) => (piece === 1 ? [0, 1] : piece === -1 ? [2, 3] : [0, 1, 2, 3]);
const isKing = (piece: Piece) => piece === 2 || piece === -2;
/** Is this the far side of the board for a piece? */
const isLastRow = (square: number, piece: Piece) => (piece > 0 ? square < 4 : square > 27);

/** The square between the start and the end of a jump, or -1 for a plain step */
export const jumped = (from: number, to: number) => {
  const d = OVER[from].indexOf(to);
  return d < 0 ? -1 : NEXT[from][d];
};
export const isJump = (move: Move) => jumped(move[0], move[1]) >= 0;

function addJumps(board: Board, piece: Piece, path: Move, out: Move[]) {
  const from = path[path.length - 1];
  let more = false;
  for (const d of directionsOf(piece)) {
    const over = NEXT[from][d], to = OVER[from][d];
    if (to < 0 || board[to] !== 0 || board[over] * piece >= 0) continue;
    more = true;
    const taken = board[over];
    path.push(to);
    // A man that reaches the last row is crowned, which ends the turn
    if (!isKing(piece) && isLastRow(to, piece)) out.push(path.slice());
    else {
      board[over] = 0;
      addJumps(board, piece, path, out);
      board[over] = taken;
    }
    path.pop();
  }
  if (!more && path.length > 1) out.push(path.slice());
}

/** Every move for a side. If any piece can jump, only jumps are allowed, and a jump goes as far as it can. */
export function movesFor(board: Board, turn: Side): Move[] {
  const jumps: Move[] = [];
  for (let s = 0; s < 32; s++) {
    const piece = board[s];
    if (piece * turn <= 0) continue;
    board[s] = 0; // a king can come back around to where it started
    addJumps(board, piece, [s], jumps);
    board[s] = piece;
  }
  if (jumps.length) return jumps;
  const steps: Move[] = [];
  for (let s = 0; s < 32; s++) {
    if (board[s] * turn <= 0) continue;
    for (const d of directionsOf(board[s])) {
      const to = NEXT[s][d];
      if (to >= 0 && board[to] === 0) steps.push([s, to]);
    }
  }
  return steps;
}
export const legalMoves = (pos: Position) => movesFor(pos.board, pos.turn);

/** The board after a legal move */
export function boardAfter(board: Board, move: Move): Board {
  const next = board.slice(), piece = board[move[0]], end = move[move.length - 1];
  next[move[0]] = 0;
  for (let k = 1; k < move.length; k++) {
    const over = jumped(move[k - 1], move[k]);
    if (over >= 0) next[over] = 0;
  }
  next[end] = !isKing(piece) && isLastRow(end, piece) ? (piece * 2) as Piece : piece;
  return next;
}

const keyOf = (board: Board, turn: Side) => board.map((p) => p + 2).join('') + (turn > 0 ? 'r' : 'w');

export function start(): Position {
  const board = Array.from({ length: 32 }, (_, s): Piece => (s < 12 ? -1 : s > 19 ? 1 : 0));
  return { board, turn: 1, quiet: 0, seen: [keyOf(board, 1)] };
}

const same = (a: Move, b: Move) => a.length === b.length && a.every((s, i) => s === b[i]);

/** The position after a move, or null if it breaks the rules or the game is over. */
export function play(pos: Position, move: Move): Position | null {
  if (result(pos) || !legalMoves(pos).some((m) => same(m, move))) return null;
  const board = boardAfter(pos.board, move), turn = -pos.turn as Side;
  const quiet = isJump(move) || !isKing(pos.board[move[0]]) ? 0 : pos.quiet + 1;
  const key = keyOf(board, turn);
  return { board, turn, quiet, seen: quiet ? [...pos.seen, key] : [key] };
}

export function replay(from: Position, moves: Move[]): Position | null {
  let pos: Position | null = from;
  for (const move of moves) if (!(pos = play(pos, move))) return null;
  return pos;
}

export type Result = 'red' | 'white' | 'draw';
/** How the game ended, or null if it's still going. A side that can't move loses. */
export function result(pos: Position): Result | null {
  if (!legalMoves(pos).length) return pos.turn === 1 ? 'white' : 'red';
  const now = pos.seen[pos.seen.length - 1];
  return pos.quiet >= 80 || pos.seen.filter((k) => k === now).length >= 3 ? 'draw' : null;
}

export const count = (board: Board, side: Side) => board.reduce<number>((n, p) => n + (p * side > 0 ? 1 : 0), 0);
export const boardKey = keyOf;
