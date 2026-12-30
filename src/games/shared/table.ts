// The card table: draws piles and turns taps, drags and keys into moves. It knows no game's rules.
import { cardSvg } from './card-art.ts';
import { cardName, isRed, type Card } from './cards.ts';

export interface Size { w: number; h: number; gap: number; width: number; height: number }
type Point = [x: number, y: number];
/** [card, face up] for each card in each pile. Each card on the table has its own number. */
export type Piles = [card: number, up: 0 | 1][][];

export interface TableOptions {
  /** One per pile, in pile order. A bare slot has no outline and can't be selected while empty. */
  slots: { label: string; art?: string; bare?: boolean }[];
  /** Pile numbers in each row, left to right, for the arrow keys */
  rows: number[][];
  /** How many piles fit across the table */
  across: number;
  /** Which space a pile sits in: across from the left, and row 0 or 1. Row 1 holds the columns. */
  place(pile: number): [across: number, row: 0 | 1];
  /** How far right a card in a top row pile sits, in card widths. 0 if left out. */
  shift?(pile: number, index: number, count: number): number;
  /** For games with more than one deck: how many cards there are, and which ordinary card each one shows */
  cards?: number;
  face?(card: number): Card;
  canLift(pile: number, index: number): boolean;
  targets(pile: number, index: number): number[];
  /** Piles that accept a drop meant for this one, such as any foundation */
  zones?(pile: number): number[];
  /** True for piles that act when tapped instead of being picked up, such as the stock */
  isButton?(pile: number): boolean;
  buttonLabel?(pile: number): string;
  /** Why cards that look movable can't go anywhere, if there's more to say than "no" */
  whyNot?(pile: number, index: number): string | null;
  tap(pile: number, index: number): void;
  move(from: number, index: number, to: number): void;
  /** Visible messages show on the table. The rest are only for screen readers. */
  say(message: string, visible?: boolean): void;
}

export class CardTable {
  /** Tapping picks a card up and waits for a destination, instead of calling tap() */
  choose = false;
  /** Ignores all input, for example while the game finishes itself */
  locked = false;

  private piles: Piles = [];
  private cards: HTMLElement[] = [];
  /** The face drawn on each card so far */
  private drawn: Card[] = [];
  private slots: HTMLButtonElement[] = [];
  private at: Point[] = [];
  private size: Size = { w: 0, h: 0, gap: 0, width: 0, height: 0 };
  private drag: { id: number; pile: number; index: number; x: number; y: number; dx: number; dy: number; run: number[]; moved: boolean } | null = null;
  private held: { pile: number; index: number; to: number[] } | null = null;
  private cursor: [pile: number, index: number] = [0, 0];
  private lastPointer = -1000;
  private hintTimer = 0;

  constructor(private board: HTMLElement, private game: TableOptions) {
    game.slots.forEach((slot) => {
      const el = document.createElement('button');
      el.className = slot.bare ? 'slot bare' : 'slot';
      el.type = 'button';
      el.innerHTML = slot.art ?? '';
      this.slots.push(el);
      board.append(el);
    });
    for (let c = 0; c < (game.cards ?? 52); c++) {
      const el = document.createElement('div');
      el.setAttribute('role', 'button');
      this.cards.push(el);
      board.append(el);
    }
    board.addEventListener('pointerdown', this.onDown);
    board.addEventListener('pointermove', this.onDrag);
    board.addEventListener('pointerup', this.onUp);
    board.addEventListener('pointercancel', () => { if (this.drag) { this.drag = null; this.draw(this.piles); } });
    board.addEventListener('keydown', this.onKey);
    // Screen readers send a click with no pointer behind it
    board.addEventListener('click', (ev) => {
      const spot = this.spotOf(ev.target);
      if (spot && ev.detail === 0 && performance.now() - this.lastPointer > 700) this.activate(...spot);
    });
    new ResizeObserver(() => { if (!this.drag) this.draw(this.piles, false); }).observe(board);
  }

  draw(piles: Piles, animate = true) {
    const { board } = this;
    const hadFocus = board.contains(document.activeElement);
    this.piles = piles;
    this.held = null;
    const width = board.clientWidth, height = board.clientHeight;
    const size = (this.size = { width, height, ...this.measure(width, height) });
    board.style.setProperty('--w', `${size.w}px`);
    board.style.setProperty('--h', `${size.h}px`);
    board.classList.toggle('wide', size.w >= 76);
    this.slots.forEach((el, i) => {
      const [x, y] = this.slotAt(i);
      el.style.transform = `translate(${x}px,${y}px)`;
      el.classList.remove('hint', 'target');
    });
    const old = this.at;
    this.at = [];
    piles.forEach((pile, i) => {
      const points = this.spread(i);
      const stacked = !this.isSpread(i);
      pile.forEach(([c, up], k) => {
        const el = this.cards[c], point = points[k], [x, y] = point, face = this.face(c);
        if (this.drawn[c] !== face) { el.innerHTML = cardSvg(face); this.drawn[c] = face; }
        const moving = animate && old[c] && (old[c][0] !== x || old[c][1] !== y);
        this.at[c] = point;
        el.className = `card${isRed(face) ? ' red' : ''}${up ? '' : ' down'}${stacked && k < pile.length - 3 ? ' flat' : ''}`;
        el.style.transform = `translate(${x}px,${y}px)`;
        el.style.zIndex = String(k + (moving ? 200 : 1));
        if (moving) setTimeout(() => { if (!this.drag && this.at[c] === point) el.style.zIndex = String(k + 1); }, 230);
      });
    });
    this.setCursor(...this.cursor, hadFocus);
  }

  /** Shows a card that has nowhere to go */
  refuse(pile: number, index: number) {
    const el = this.element(pile, index);
    el.classList.remove('no');
    void el.offsetWidth; // restarts the animation
    el.classList.add('no');
    if (!this.explain(pile, index)) this.game.say(`${this.name(pile, index)} has nowhere to go right now.`);
  }

  private explain(pile: number, index: number) {
    const why = this.game.whyNot?.(pile, index);
    if (why) this.game.say(why, true);
    return !!why;
  }

  // ---- Layout ----

  private measure(width: number, height: number) {
    const n = this.game.across;
    const gap = Math.max(n > 7 ? 3 : 4, Math.min(16, width * (n > 8 ? 0.009 : 0.015)));
    const w = Math.floor(Math.max(28, Math.min((width - (n - 1) * gap) / n, 118, height / 4.6)));
    return { w, h: Math.round(w * 1.42), gap };
  }

  private slotAt(pile: number): Point {
    const { w, h, gap, width } = this.size, n = this.game.across, [across, row] = this.game.place(pile);
    return [(width - n * w - (n - 1) * gap) / 2 + across * (w + gap), row ? h + gap + 10 : 0];
  }

  /** Where each card in a pile sits */
  private spread(pile: number): Point[] {
    const { w, h, height } = this.size, cards = this.piles[pile], [x, y0] = this.slotAt(pile);
    if (!this.isSpread(pile)) {
      return cards.map((_, k) => [x + w * (this.game.shift?.(pile, k, cards.length) ?? 0), y0]);
    }
    // Long columns squeeze up to stay on the table. Small cards spread out, so they're easier to tap.
    const steps = cards.map(([, up]) => h * (up ? 0.31 : 0.13));
    const total = steps.slice(0, -1).reduce((a, b) => a + b, 0);
    const squeeze = Math.min(w < 40 ? 1.6 : w < 60 ? 1.3 : 1, (height - y0 - h) / (total || 1));
    let y = y0;
    return cards.map((_, k) => { const at: Point = [x, y]; y += steps[k] * squeeze; return at; });
  }

  /** Lights up some cards, and a pile they could go to */
  hint(pile: number, index: number, to?: number) {
    clearTimeout(this.hintTimer);
    this.board.querySelectorAll('.hint').forEach((el) => el.classList.remove('hint'));
    const lit = this.piles[pile].length ? this.piles[pile].slice(index).map(([c]) => this.cards[c]) : [this.slots[pile]];
    if (to !== undefined) lit.push(this.element(to, this.piles[to].length - 1));
    lit.forEach((el) => el.classList.add('hint'));
    this.hintTimer = window.setTimeout(() => lit.forEach((el) => el.classList.remove('hint')), 1800);
  }

  /** A card or an empty pile in words. Leave out the index for the top card. */
  describe = (pile: number, index = this.piles[pile].length - 1) => this.name(pile, index).replace(/^Empty/, 'the empty');

  /** Bounces the cards off the table, in this order. Returns how long it takes in ms. */
  celebrate(order: number[]) {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return 300;
    const { width, height, h } = this.size, floor = height - h, wait = Math.min(45, 2340 / order.length);
    order.forEach((c, n) => {
      const [x, y] = this.at[c], drift = (Math.random() < 0.5 ? -1 : 1) * width * (0.5 + Math.random() * 0.6);
      const to = (t: number, top: number) => `translate(${x + drift * t}px,${top}px)`;
      this.cards[c].animate([
        { transform: to(0, y), easing: 'ease-in' }, { transform: to(0.35, floor), easing: 'ease-out', offset: 0.35 },
        { transform: to(0.55, floor * 0.45), easing: 'ease-in', offset: 0.55 }, { transform: to(0.75, floor), easing: 'ease-out', offset: 0.75 },
        { transform: to(0.87, floor * 0.75), easing: 'ease-in', offset: 0.87 }, { transform: to(1.5, height + h) },
      ], { duration: 1900, delay: 300 + n * wait });
    });
    return 3600;
  }

  private face = (card: number): Card => this.game.face?.(card) ?? card;
  private isSpread = (pile: number) => this.game.place(pile)[1] === 1;
  private element = (pile: number, index: number) =>
    this.piles[pile][index] ? this.cards[this.piles[pile][index][0]] : this.slots[pile];

  private name(pile: number, index: number) {
    const slot = this.piles[pile][index];
    if (this.game.isButton?.(pile)) return this.game.buttonLabel!(pile);
    return slot ? (slot[1] ? cardName(this.face(slot[0])) : 'Face-down card') : `Empty ${this.game.slots[pile].label}`;
  }

  private spotOf(target: EventTarget | null): [number, number] | null {
    const el = (target as Element | null)?.closest<HTMLElement>('.card,.slot');
    if (!el) return null;
    const slot = this.slots.indexOf(el as HTMLButtonElement);
    if (slot >= 0) return [slot, this.piles[slot].length - 1];
    const c = this.cards.indexOf(el);
    for (let i = 0; i < this.piles.length; i++) {
      const k = this.piles[i].findIndex(([card]) => card === c);
      if (k >= 0) return [i, k];
    }
    return null;
  }

  // ---- Selecting ----

  private canSelect(pile: number, index: number) {
    if (!this.piles[pile].length) return !this.game.slots[pile].bare;
    return index === this.piles[pile].length - 1 || this.game.canLift(pile, index);
  }

  /** One card or slot at a time can be reached with Tab. The arrow keys move between them. */
  private setCursor(pile: number, index: number, focus: boolean) {
    if (!this.canSelect(pile, index) || !this.piles[pile][index]) index = this.piles[pile].length - 1;
    if (!this.canSelect(pile, index)) { pile = 0; index = this.piles[0].length - 1; }
    this.cursor = [pile, index];
    this.slots.forEach((el, i) => {
      const hide = this.piles[i].length > 0 || !!this.game.slots[i].bare;
      el.tabIndex = -1;
      el.setAttribute('aria-hidden', String(hide));
      el.setAttribute('aria-label', this.held?.to.includes(i) ? `Move to ${this.name(i, -1)}` : this.name(i, -1));
    });
    this.piles.forEach((p, i) => p.forEach(([c], k) => {
      const el = this.cards[c], last = k === p.length - 1;
      el.tabIndex = -1;
      el.setAttribute('aria-hidden', String(!this.canSelect(i, k)));
      const where = this.game.isButton?.(i) ? '' : `, ${this.game.slots[i].label}`;
      el.setAttribute('aria-label', `${last && this.held?.to.includes(i) ? 'Move to ' : ''}${this.name(i, k)}${where}`);
    }));
    const el = this.element(pile, index);
    el.tabIndex = 0;
    if (focus) el.focus({ preventScroll: true });
  }

  private pickUp(pile: number, index: number, withKeys: boolean) {
    const to = this.game.targets(pile, index);
    if (!to.length) return this.refuse(pile, index);
    this.held = { pile, index, to };
    this.piles[pile].slice(index).forEach(([c]) => this.cards[c].classList.add('picked'));
    to.forEach((i) => this.element(i, this.piles[i].length - 1).classList.add('target'));
    this.game.say(`${this.name(pile, index)} picked up. ${to.length === 1 ? '1 place' : `${to.length} places`} to put it.`);
    if (withKeys) this.setCursor(to[0], this.piles[to[0]].length - 1, true);
    else this.setCursor(pile, index, false);
  }

  private putBack() {
    if (!this.held) return;
    const { pile, index } = this.held;
    this.cursor = [pile, index];
    this.draw(this.piles, false);
  }

  private send(from: number, index: number, to: number) {
    this.held = null;
    this.cursor = [to, 999]; // the last card there, once it has moved
    this.game.move(from, index, to);
  }

  private activate(pile: number, index: number, pick = this.choose, withKeys = false) {
    if (this.locked) return;
    const held = this.held;
    if (held) {
      const to = held.to.find((t) => t === pile || this.game.zones?.(t).includes(pile));
      if (to !== undefined) return this.send(held.pile, held.index, to);
      this.putBack();
      if (held.pile === pile && held.index === index) return;
    }
    this.cursor = [pile, index];
    if (this.game.isButton?.(pile)) return this.game.tap(pile, index);
    if (!this.piles[pile].length || !this.game.canLift(pile, index)) return;
    if (pick) this.pickUp(pile, index, withKeys);
    else this.game.tap(pile, index);
  }

  private onKey = (ev: KeyboardEvent) => {
    if (this.locked || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[ev.key];
    const [pile, index] = this.cursor;
    if (ev.key === 'Escape' && this.held) this.putBack();
    else if (ev.key === 'Enter' || ev.key === ' ') this.activate(pile, index, this.choose || ev.key === ' ', true);
    else if (step && this.held) {
      const { to } = this.held, now = to.indexOf(pile);
      const next = to[(now + step + to.length) % to.length];
      this.setCursor(next, this.piles[next].length - 1, true);
    } else if (step) this.step(ev.key, step);
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };

  private step(key: string, step: number) {
    const [pile, index] = this.cursor, { rows } = this.game;
    const row = rows.findIndex((r) => r.includes(pile));
    const usable = (i: number) => this.canSelect(i, this.piles[i].length - 1);
    let next: number | undefined;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const line = rows[row].filter(usable);
      next = line[line.indexOf(pile) + step];
    } else {
      if (this.piles[pile][index + step] && this.canSelect(pile, index + step)) return this.setCursor(pile, index + step, true);
      const x = this.slotAt(pile)[0];
      const far = (i: number) => Math.abs(this.slotAt(i)[0] - x);
      next = rows[row + step]?.filter(usable).sort((a, b) => far(a) - far(b))[0];
    }
    if (next !== undefined) this.setCursor(next, this.piles[next].length - 1, true);
  }

  // ---- Pointer ----

  private onDown = (ev: PointerEvent) => {
    const spot = this.spotOf(ev.target);
    if (!spot || this.drag || this.locked || ev.button) return;
    const [pile, index] = spot;
    const run = this.game.canLift(pile, index) ? this.piles[pile].slice(index).map(([c]) => c) : [];
    this.drag = { id: ev.pointerId, pile, index, x: ev.clientX, y: ev.clientY, dx: 0, dy: 0, run, moved: false };
    try { this.board.setPointerCapture(ev.pointerId); } catch { /* the pointer has already gone */ }
  };

  private onDrag = (ev: PointerEvent) => {
    const d = this.drag;
    if (!d || ev.pointerId !== d.id) return;
    d.dx = ev.clientX - d.x;
    d.dy = ev.clientY - d.y;
    if (!d.moved && Math.hypot(d.dx, d.dy) < 7) return;
    if (!d.moved && this.held) this.putBack();
    d.moved = true;
    d.run.forEach((c, n) => {
      const el = this.cards[c], [x, y] = this.at[c];
      el.classList.add('drag');
      el.style.zIndex = String(500 + n);
      el.style.transform = `translate(${x + d.dx}px,${y + d.dy}px)`;
    });
  };

  private onUp = (ev: PointerEvent) => {
    const d = this.drag;
    if (!d || ev.pointerId !== d.id) return;
    this.drag = null;
    this.lastPointer = performance.now();
    if (!d.moved) return this.activate(d.pile, d.index);
    if (!d.run.length) return;
    const { w, h } = this.size;
    const x = this.at[d.run[0]][0] + d.dx, y = this.at[d.run[0]][1] + d.dy;
    let best: number | undefined, area = 0;
    const targets = this.game.targets(d.pile, d.index);
    for (const to of targets) {
      for (const zone of this.game.zones?.(to) ?? [to]) {
        if (zone === d.pile) continue;
        const top = this.isSpread(zone) ? this.piles[zone].at(-1) : undefined;
        const [zx, zy] = top ? this.at[top[0]] : this.slotAt(zone);
        const overlap = Math.max(0, w - Math.abs(x - zx)) * Math.max(0, h - Math.abs(y - zy));
        if (overlap > area) { area = overlap; best = to; }
      }
    }
    d.run.forEach((c) => { this.at[c] = [-1, -1]; }); // so they glide from where they were dropped
    if (best !== undefined) this.send(d.pile, d.index, best);
    else {
      this.draw(this.piles);
      if (!targets.length) this.explain(d.pile, d.index);
    }
  };
}
