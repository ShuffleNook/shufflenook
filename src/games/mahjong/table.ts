// The mahjong table: draws the tiles and turns taps and keys into moves.
import { setting } from '../shared/storage.ts';
import type { Controls, Surface } from '../shared/page.ts';
import { isFree, type Move } from './engine.ts';
import type { Game } from './game.ts';
import { LAYOUTS, type LayoutName } from './layouts.ts';
import { tileSvg } from './tile-art.ts';
import { matches, tileName, type Tile } from './tiles.ts';

type Pair = [a: number, b: number];

export class TileTable implements Surface<Game, Pair> {
  locked = false;
  private tiles: HTMLElement[] = [];
  /** The face drawn at each place so far */
  private drawn: (Tile | null)[] = [];
  private picked: number | null = null;
  private cursor = 0;
  private hintTimer = 0;
  private board: HTMLElement;
  private controls: Controls<Game, Move>;

  constructor(board: HTMLElement, controls: Controls<Game, Move>) {
    this.board = board;
    this.controls = controls;
    for (let i = 0; i < 144; i++) {
      const el = document.createElement('div');
      el.setAttribute('role', 'button');
      this.tiles.push(el);
      board.append(el);
    }
    board.addEventListener('click', (ev) => {
      const i = this.tiles.indexOf((ev.target as Element).closest<HTMLElement>('.tile')!);
      if (i >= 0) this.tap(i);
      else this.pick(null);
    });
    board.addEventListener('keydown', this.onKey);
    new ResizeObserver(() => this.layOut()).observe(board);
    setting(document.getElementById('dim') as HTMLSelectElement, 'dim', (value) => board.classList.toggle('dim', value === 'dim'));
  }

  draw({ pos }: Game, animate: boolean) {
    const focused = this.board.contains(document.activeElement);
    this.picked = null;
    this.board.classList.toggle('still', !animate);
    this.tiles.forEach((el, i) => {
      const tile = pos.tiles[i];
      if (tile !== null && this.drawn[i] !== tile) { el.innerHTML = tileSvg(tile); this.drawn[i] = tile; }
      const free = isFree(pos, i);
      el.className = `tile${tile === null ? ' gone' : free ? '' : ' blocked'}`;
      el.setAttribute('aria-hidden', String(!free));
      el.setAttribute('aria-pressed', 'false');
      el.setAttribute('aria-label', tile === null ? '' : tileName(tile));
      el.tabIndex = -1;
    });
    this.layOut();
    if (!isFree(pos, this.cursor)) this.cursor = this.nearest(() => true) ?? this.cursor;
    this.focus(this.cursor, focused);
  }

  hint([a, b]: Pair) {
    this.pick(null);
    clearTimeout(this.hintTimer);
    this.tiles.forEach((el, i) => el.classList.toggle('hint', i === a || i === b));
    this.hintTimer = window.setTimeout(() => this.tiles.forEach((el) => el.classList.remove('hint')), 1800);
    return `Try ${this.name(a)} with ${this.name(b)}.`;
  }

  /** The tiles rain down past the table */
  celebrate() {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return 300;
    const { clientWidth: width, clientHeight: height } = this.board;
    this.tiles.forEach((el, n) => {
      if (!el.innerHTML) { el.innerHTML = tileSvg(n); this.drawn[n] = n; } // taken before a reload, so never drawn
      const x = Math.random() * width * 0.9, spin = Math.random() * 500 - 250;
      el.animate([
        { transform: `translate(${x}px,-120px) rotate(0)`, opacity: 1, scale: 1 },
        { transform: `translate(${x + spin / 4}px,${height + 120}px) rotate(${spin}deg)`, opacity: 1, scale: 1 },
      ], { duration: 1500, delay: 200 + n * 11, easing: 'cubic-bezier(.4,.1,.8,.7)' });
    });
    return 3400;
  }

  // ---- Layout ----

  private layOut() {
    const game = this.controls.game();
    if (!game) return; // before the first game
    const places = LAYOUTS[game.pos.layout], { clientWidth: width, clientHeight: height } = this.board;
    // In tile widths: a tile is 1.3 high, and each layer sits a tenth up and to the right of the one below
    const spots = places.map(({ x, y, z }) => [x / 2 + z * 0.1, (y / 2) * 1.3 - z * 0.1]);
    const xs = spots.map(([x]) => x), ys = spots.map(([, y]) => y);
    const x0 = Math.min(...xs) - 0.1, across = Math.max(...xs) + 1 - x0;
    const y0 = Math.min(...ys), down = Math.max(...ys) + 1.4 - y0;
    const w = Math.max(14, Math.min(76, width / across, height / down));
    const left = (width - across * w) / 2, top = (height - down * w) / 2;
    const { style } = this.board;
    style.setProperty('--w', `${w}px`);
    style.setProperty('--h', `${w * 1.3}px`);
    style.setProperty('--step', `${w * 0.1}px`);
    places.forEach(({ x, y, z }, i) => {
      const el = this.tiles[i];
      el.style.transform = `translate(${left + (xs[i] - x0) * w}px,${top + (ys[i] - y0) * w}px)`;
      // Higher layers go on top. In a layer, a tile covers the edges of those to its right and above it.
      el.style.zIndex = String(1 + z * 1000 + y * 40 + (40 - x));
    });
  }

  // ---- Choosing ----

  private name = (i: number) => tileName(this.controls.game().pos.tiles[i]!);

  private pick(i: number | null) {
    this.picked = i;
    this.tiles.forEach((el, k) => {
      el.classList.toggle('picked', k === i);
      el.setAttribute('aria-pressed', String(k === i));
    });
  }

  private tap(i: number) {
    const { game, act, say } = this.controls, { pos } = game();
    if (this.locked || pos.tiles[i] === null) return;
    if (!isFree(pos, i)) {
      const el = this.tiles[i];
      el.classList.remove('no');
      void el.offsetWidth; // restarts the animation
      el.classList.add('no');
      return say('That tile is blocked. Its top and one long side need to be clear.', true);
    }
    this.cursor = i;
    this.focus(i, this.board.contains(document.activeElement));
    const first = this.picked;
    if (first === i) this.pick(null);
    else if (first !== null && matches(pos.tiles[first]!, pos.tiles[i]!)) {
      say(`Took ${this.name(first)} and ${this.name(i)}.`);
      act([first, i]);
    } else {
      this.pick(i);
      say(`${this.name(i)} picked.`);
    }
  }

  // ---- Keyboard ----

  /** One tile at a time can be reached with Tab. The arrow keys move between the free ones. */
  private focus(i: number, move: boolean) {
    this.tiles[this.cursor].tabIndex = -1;
    this.cursor = i;
    this.tiles[i].tabIndex = 0;
    if (move) this.tiles[i].focus({ preventScroll: true });
  }

  /** The free tile closest to the current one, out of those that pass a test on how far away they are */
  private nearest(test: (dx: number, dy: number) => boolean, far = (dx: number, dy: number) => Math.hypot(dx, dy)) {
    const { pos } = this.controls.game(), places = LAYOUTS[pos.layout as LayoutName], from = places[this.cursor];
    let best: number | undefined, least = Infinity;
    places.forEach((p, i) => {
      const dx = p.x - from.x, dy = p.y - from.y;
      if (i === this.cursor || !isFree(pos, i) || !test(dx, dy)) return;
      if (far(dx, dy) < least) { least = far(dx, dy); best = i; }
    });
    return best;
  }

  private onKey = (ev: KeyboardEvent) => {
    if (this.locked || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Pair>)[ev.key];
    if (way) {
      const [x, y] = way;
      const next = this.nearest((dx, dy) => dx * x + dy * y > 0, (dx, dy) => Math.abs(dx * x + dy * y) + 3 * Math.abs(dx * y + dy * x));
      if (next !== undefined) this.focus(next, true);
    } else if (ev.key === 'Enter' || ev.key === ' ') this.tap(this.cursor);
    else if (ev.key === 'Escape' && this.picked !== null) this.pick(null);
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
}
