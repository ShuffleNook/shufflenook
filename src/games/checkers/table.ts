// The checkers table: turns taps, drags and keys into moves. It draws the board in 3D when it can,
// and always keeps a button on every dark square, for keyboards, screen readers and the plain board.
import type { Controls, Surface } from '../shared/page.ts';
import { setting } from '../shared/storage.ts';
import { columnOf, isJump, legalMoves, opposite, result, rowOf, squareAt, type Board, type Move, type Piece, type Side } from './engine.ts';
import { isHere, type Game } from './game.ts';
import { movesAlong, step } from './path.ts';
import type { CheckersScene, Marks } from './scene.ts';

const CROWN = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 25h18l2.500-15-7 6L16 6l-4.500 10-7-6z" fill="#efb52c" stroke="#7a4d05" stroke-width="1.500"/></svg>';
const nameOf = (piece: Piece) => (piece ? `${piece > 0 ? 'red' : 'white'}${Math.abs(piece) === 2 ? ' king' : ''}` : 'empty');
const COLORS = { 1: 'Red', [-1]: 'White' } as Record<Side, string>;

export class CheckersTable implements Surface<Game, Move> {
  locked = false;
  private squares: HTMLButtonElement[] = [];
  private scene: CheckersScene | null = null;
  private view = 'angle';
  private loading = false;
  private log: Move[] = [];
  private boardBefore: Board = [];
  /** The side whose pieces are nearest. The board turns around for white. */
  private side: Side = 1;
  /** With a friend, turn the board to face whoever plays next */
  private turning = true;
  /** The board is about to turn or turning, so nobody can move */
  private busy = false;
  /** Goes up with each draw, which stops any turn still waiting */
  private drawn = 0;
  private spot = (s: number) => (this.side === 1 ? s : opposite(s));
  private placeOf = (s: number) => `row ${rowOf(this.spot(s)) + 1}, column ${columnOf(this.spot(s)) + 1}`;
  private picked: number | null = null;
  /** The squares tapped so far, starting with the piece's own, when there's more than one way to jump */
  private path: number[] = [];
  private status = document.createElement('div');
  private hinted: number[] = [];
  private hintTimer = 0;
  private cursor = 21;
  private drag: { id: number; square: number; x: number; y: number; moved: boolean } | null = null;
  private board: HTMLElement;
  private controls: Controls<Game, Move>;

  constructor(board: HTMLElement, controls: Controls<Game, Move>) {
    this.board = board;
    this.controls = controls;
    for (let s = 0; s < 32; s++) {
      const el = document.createElement('button');
      el.type = 'button';
      el.tabIndex = -1;
      this.squares.push(el);
      board.append(el);
    }
    // Screen readers hear about each move instead
    this.status.className = 'turn';
    this.status.setAttribute('aria-hidden', 'true');
    board.append(this.status);
    board.addEventListener('pointerdown', this.onDown);
    board.addEventListener('pointermove', this.onMove);
    board.addEventListener('pointerup', this.onUp);
    board.addEventListener('pointercancel', () => this.drop());
    board.addEventListener('keydown', this.onKey);
    // Screen readers send a click with no pointer behind it
    board.addEventListener('click', (ev) => { if (ev.detail === 0) this.tap(this.squares.indexOf((ev.target as Element).closest('button')!)); });
    new ResizeObserver(() => { this.solid?.stage.resize(); this.line(); }).observe(board);
    setting(document.getElementById('view') as HTMLSelectElement, 'board', (value) => { this.view = value; void this.useView(); });
    setting(document.getElementById('turning') as HTMLSelectElement, 'checkersTurn', (value) => {
      this.turning = value === 'turn';
      const game = controls.game();
      if (game) this.draw(game, false);
    });
  }

  /** Starts, changes or stops the 3D board. The plain one takes over if 3D won't run. */
  private async useView() {
    const plain = this.view === 'plain';
    if (!plain && !this.scene && !this.loading) {
      this.loading = true;
      try {
        const { CheckersScene } = await import('./scene.ts');
        this.scene = new CheckersScene(this.board);
        this.scene.stage.onCamera = () => this.line();
      } catch {
        this.scene = null; // too old, or 3D is turned off
      }
      this.loading = false;
    }
    if (this.loading) return;
    this.board.classList.toggle('plain', this.view === 'plain' || !this.scene);
    const { solid } = this, game = this.controls.game();
    if (solid) {
      // It's left alone while the plain board is showing, so catch it up
      solid.stage.resize();
      solid.face(this.side === -1);
      if (game) solid.set(game.pos.board);
      solid.look(this.view === 'above' ? 'above' : 'angle');
    }
    this.line();
    if (game) this.mark();
  }
  /** The 3D board, if it's the one showing. The hidden one does no work, to go easy on older phones. */
  private get solid() { return this.board.classList.contains('plain') ? null : this.scene; }

  draw(game: Game, animate: boolean) {
    const { pos, log, side, opponent } = game, before = this.log, over = !!result(pos);
    const drawn = ++this.drawn, friend = opponent === 'friend';
    this.busy = false;
    this.drag = null;
    this.picked = null;
    this.path = [];
    this.hinted = [];
    const isNext = log.length === before.length + 1 && before.every((m, i) => m === log[i]);
    const facing: Side = !friend ? side : this.turning && !over ? pos.turn : log.length ? this.side : 1;
    // A friend's turn starts after the move has been shown, so the board turns then
    const later = friend && animate && isNext && facing !== this.side;
    if (!later) this.face(facing);
    const shown = animate && isNext && this.solid ? this.solid.move(this.boardBefore, log[log.length - 1]) : this.solid?.set(pos.board);
    if (later) void this.turn(facing, drawn, shown);
    if (isNext && (friend || pos.turn === side)) {
      const move = log[log.length - 1], taken = isJump(move) ? move.length - 1 : 0;
      this.controls.say(`${COLORS[-pos.turn as Side]} moves from ${this.placeOf(move[0])} to ${this.placeOf(move[move.length - 1])}${taken ? ` and takes ${taken}` : ''}.`);
    }
    const how = result(pos), turn: Side = how === 'red' ? 1 : how === 'white' ? -1 : pos.turn;
    this.status.textContent = how === 'draw' ? "It's a draw" : how ? (!friend && turn === side ? 'You won!' : `${COLORS[turn]} wins`)
      : friend ? `${COLORS[turn]}'s turn` : turn === side ? 'Your turn' : `${COLORS[turn]} is thinking…`;
    this.status.classList.toggle('white', turn === -1);
    this.log = log;
    this.boardBefore = pos.board;
    this.squares.forEach((el, s) => {
      const piece = pos.board[s];
      el.innerHTML = piece ? `<i class="${piece > 0 ? 'red' : 'white'}">${Math.abs(piece) === 2 ? CROWN : ''}</i>` : '';
    });
    this.mark();
  }

  /** Puts a side's pieces nearest */
  private face(side: Side) {
    if (side === this.side) return;
    this.side = side;
    this.cursor = opposite(this.cursor); // stays in the same place on the screen
    this.solid?.face(side === -1);
    this.line();
  }

  /** Turns the board to face the next player, once the last move has been shown */
  private async turn(side: Side, drawn: number, shown: Promise<void> | void) {
    this.busy = true;
    await shown;
    await new Promise((done) => setTimeout(done, 350));
    if (this.drawn === drawn) await this.solid?.spin();
    if (this.drawn !== drawn) return; // undo, or a new game
    const focused = this.board.contains(document.activeElement);
    this.busy = false;
    this.face(side);
    this.solid?.set(this.boardBefore);
    this.mark();
    this.focus(this.cursor, focused);
  }

  hint(move: Move) {
    this.pick(null);
    this.hinted = [move[0], move[move.length - 1]];
    this.mark();
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => { this.hinted = []; this.mark(); }, 2600);
    return `Try ${this.placeOf(move[0])} to ${this.placeOf(move[move.length - 1])}.`;
  }

  celebrate({ pos, log, side, opponent }: Game) {
    const last = log[log.length - 1], wait = 350 * (last.length - 1);
    const how = result(pos), winner = how === 'red' ? 1 : -1;
    if (how !== 'draw') setTimeout(() => this.solid?.celebrate(winner), wait);
    return wait + (how !== 'draw' && (winner === side || opponent === 'friend') ? 2300 : 1500);
  }

  // ---- What can move ----

  private moves() {
    const game = this.controls.game(), { pos } = game;
    return !this.busy && isHere(game) && !result(pos) ? legalMoves(pos) : [];
  }
  /** Moves for the piece picked up that go through every square tapped so far */
  private open() {
    return this.picked === null ? [] : movesAlong(this.moves(), this.path);
  }

  private mark() {
    const game = this.controls.game(), { pos, log } = game, moves = this.moves(), open = this.open();
    const ends = open.map((m) => m[m.length - 1]);
    const last = log[log.length - 1];
    const marks: Marks = {
      last: last && isHere(game) ? [last[0], last[last.length - 1]] : [],
      ringed: this.picked === null && moves.length && isJump(moves[0]) ? [...new Set(moves.map((m) => m[0]))] : [],
      targets: [...new Set(ends)],
      // Only worth showing when there's a choice of path
      through: open.length > 1 ? [...new Set(open.map((m) => m[this.path.length]))].filter((s) => !ends.includes(s)) : [],
      path: this.path.slice(1),
      hint: this.hinted, picked: this.picked,
    };
    this.solid?.mark(marks);
    this.squares.forEach((el, s) => {
      const state = [marks.last.includes(s) && 'last', marks.ringed.includes(s) && 'ringed', marks.targets.includes(s) && 'target',
        marks.through.includes(s) && 'through', marks.hint.includes(s) && 'hint', (marks.picked === s || marks.path.includes(s)) && 'picked'].filter(Boolean);
      el.className = state.join(' ');
      el.setAttribute('aria-label', `${marks.targets.includes(s) ? 'Move to ' : ''}${this.placeOf(s)}, ${nameOf(pos.board[s])}${marks.ringed.includes(s) ? ', has to jump' : ''}`);
      el.setAttribute('aria-pressed', String(marks.picked === s));
      el.tabIndex = s === this.cursor ? 0 : -1;
    });
  }

  private pick(square: number | null) {
    this.picked = square;
    this.path = square === null ? [] : [square];
    this.hinted = [];
    this.mark();
  }

  private tap(square: number) {
    if (square < 0 || this.locked) return;
    const { game, say } = this.controls, { pos } = game(), moves = this.moves();
    this.focus(square, this.board.contains(document.activeElement));
    if (!moves.length) return;
    if (this.picked !== null && this.go(square)) return;
    if (pos.board[square] * pos.turn <= 0) return this.pick(null);
    if (square === this.picked) return this.pick(null);
    if (!moves.some((m) => m[0] === square)) {
      this.pick(null);
      return say(isJump(moves[0]) ? 'You have to jump when you can. The pieces that can are ringed.' : "That piece can't move right now.", true);
    }
    this.pick(square);
    say(`${nameOf(pos.board[square])} picked up.`);
  }

  /** Moves the piece picked up to a square, or part of the way. False if it can't go there. */
  private go(square: number) {
    const next = step(this.moves(), this.path, square);
    if (!next) return false;
    if (next === 'which way') this.controls.say('There are two or more ways to get there. Tap the next square of the jump.', true);
    else if ('move' in next) this.controls.act(next.move);
    else {
      this.path = next.path;
      this.mark();
      this.controls.say(`Going through ${this.placeOf(square)}.`);
    }
    return true;
  }

  // ---- Pointer ----

  /** The square meant by a point on the screen */
  private find(x: number, y: number) {
    const { solid } = this;
    if (!solid) {
      const s = this.squares.findIndex((el) => { const b = el.getBoundingClientRect(); return x >= b.left && x < b.right && y >= b.top && y < b.bottom; });
      return { piece: s, square: s };
    }
    return solid.at(x, y);
  }

  private onDown = (ev: PointerEvent) => {
    if (this.drag || this.locked || ev.button) return;
    const { piece, square } = this.find(ev.clientX, ev.clientY);
    // From an angle, a piece can stand in front of the square someone wants to move to
    const wanted = this.picked !== null && this.open().some((m) => m.includes(square, 1)) ? square : piece >= 0 ? piece : square;
    this.drag = { id: ev.pointerId, square: wanted, x: ev.clientX, y: ev.clientY, moved: false };
    try { this.board.setPointerCapture(ev.pointerId); } catch { /* the pointer has already gone */ }
  };

  private onMove = (ev: PointerEvent) => {
    const { drag } = this;
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 7 || !this.moves().some((m) => m[0] === drag.square)) return;
      drag.moved = true;
      this.pick(drag.square);
    }
    if (this.solid) this.solid.carry(drag.square, ev.clientX, ev.clientY);
    else (this.squares[drag.square].firstElementChild as HTMLElement).style.translate = `${ev.clientX - drag.x}px ${ev.clientY - drag.y}px`;
  };

  private onUp = (ev: PointerEvent) => {
    const { drag } = this;
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.moved) {
      this.drag = null;
      return this.tap(drag.square);
    }
    const to = this.solid ? this.solid.under(drag.square) : this.find(ev.clientX, ev.clientY).square;
    this.drop();
    if (to !== drag.square) this.go(to);
  };

  /** Puts a dragged piece back where it was */
  private drop() {
    const { drag } = this;
    this.drag = null;
    if (!drag?.moved) return;
    this.solid?.putBack(drag.square);
    (this.squares[drag.square].firstElementChild as HTMLElement | null)?.style.removeProperty('translate');
  }

  // ---- Keyboard ----

  private focus(square: number, move: boolean) {
    this.squares[this.cursor].tabIndex = -1;
    this.cursor = square;
    this.squares[square].tabIndex = 0;
    if (move) this.squares[square].focus({ preventScroll: true });
  }

  private onKey = (ev: KeyboardEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const at = this.spot(this.cursor), row = rowOf(at), column = columnOf(at);
    // Dark squares are every other one, so up and down lean to the side they can
    const next = { ArrowLeft: squareAt(row, column - 2), ArrowRight: squareAt(row, column + 2),
      ArrowUp: Math.max(squareAt(row - 1, column - 1), row % 2 ? squareAt(row - 1, column + 1) : -1),
      ArrowDown: Math.max(squareAt(row + 1, column - 1), row % 2 ? squareAt(row + 1, column + 1) : -1) }[ev.key];
    if (next !== undefined) { if (next >= 0) this.focus(this.spot(next), true); }
    else if (ev.key === 'Enter' || ev.key === ' ') this.tap(this.cursor);
    else if (ev.key === 'Escape' && this.picked !== null) this.pick(null);
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };

  // ---- Layout ----

  /** Lines the buttons up with the board, whichever kind is showing */
  private line() {
    const { solid } = this, { clientWidth: width, clientHeight: height } = this.board;
    const side = Math.floor(Math.min(width, height, 720) / 8.4);
    const left = (width - side * 8) / 2, top = (height - side * 8) / 2;
    this.board.style.setProperty('--side', `${side}px`);
    this.squares.forEach((el, s) => {
      const [x, y, w, h] = solid ? solid.box(s) : [left + columnOf(this.spot(s)) * side, top + rowOf(this.spot(s)) * side, side, side];
      Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    });
  }
}
