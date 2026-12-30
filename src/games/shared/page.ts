// Runs a card game's page: toolbar, dialogs, timer, stats, saving, links and hints.
// Each game describes itself with a GameSpec. See solitaire/main.ts, freecell/main.ts and spider/main.ts.
import { isDealNumber, MAX_DEAL } from './cards.ts';
import { HintRequest } from './hint-request.ts';
import { setUpInstall } from './install.ts';
import { clock, parseStats, winRate, withBest } from './stats.ts';
import { LAST_GAME_KEY, read, write } from './storage.ts';
import { CardTable, type Piles, type TableOptions } from './table.ts';

const SETTINGS_KEY = 'shufflenook-settings';

export interface GameState {
  /** null only for old games saved before deals had numbers */
  number: number | null;
  log: unknown[];
  moves: number;
  seconds: number;
  /** Already in the played and won totals, so a restart doesn't count again */
  counted: boolean;
  wonCounted: boolean;
}

/** variant is a choice made when dealing, such as how many cards solitaire draws */
export interface DealLink { number: number; variant?: number }
export interface Hint { spot?: [pile: number, index: number, to?: number]; message?: string }

export interface GameSpec<G extends GameState, M> {
  saveKey: string;
  /** Games that vary a lot in difficulty can keep separate stats */
  statsKey: string | ((game: G) => string);
  load(): G | null;
  toSave(game: G): unknown;
  /** A deal number to use when the player doesn't ask for one */
  random(): number;
  create(number: number, variant?: number): G;
  variant?(game: G): number;
  restart(game: G): G;
  move(game: G, move: M): G | null;
  undo(game: G): G | null;
  isWon(game: G): boolean;
  canFinish(game: G): boolean;
  finishingMove(game: G): M | null;
  /** A slow search should stop when the signal says the board has changed, and give null */
  hint(game: G, signal: AbortSignal): Hint | Promise<Hint | null>;
  piles(game: G): Piles;
  table(game: () => G): Omit<TableOptions, 'tap' | 'move' | 'say'>;
  /** What tapping a card does: a move, 'nowhere' to shake it, or null for nothing */
  tap(game: G, pile: number, index: number): M | 'nowhere' | null;
  pileMove(from: number, index: number, to: number): M;
  score?(game: G): number;
  /** Keys that tap a pile, such as D for the stock */
  keys?: Record<string, number>;
  /** Something to tell the player after a move */
  news?(before: G, after: G): string | null;
  hash(game: G): string;
  parseHash(hash: string): DealLink | null;
  text: { /** Shown if a hint takes a while */ thinking?: string; newGame: string; won(game: G): string; /** What the stats cover, if not the whole game */ stats?(game: G): string; link(link: DealLink): string };
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function runPage<G extends GameState, M>(spec: GameSpec<G, M>) {
  const newDialog = $<HTMLDialogElement>('new-game'), menu = $<HTMLDialogElement>('menu');
  let game: G;
  let finishing = false;

  // ---- Messages ----

  let sayTimer = 0;
  /** For screen readers only */
  const announce = (message: string) => { $('live').textContent = message; };
  function say(message: string) {
    const el = $('say');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(sayTimer);
    sayTimer = window.setTimeout(() => { el.hidden = true; }, 1800 + message.length * 35);
  }

  const hints = new HintRequest<Hint>((on) => {
    clearTimeout(sayTimer);
    $('say').textContent = spec.text.thinking ?? 'Thinking…';
    $('say').hidden = !on;
  });

  const table = new CardTable($('board'), {
    ...spec.table(() => game),
    tap: tapPile,
    move: (from, index, to) => act(spec.pileMove(from, index, to)),
    say: (message, visible) => (visible ? say(message) : announce(message)),
  });

  // ---- Playing ----

  function tapPile(pile: number, index: number) {
    const move = spec.tap(game, pile, index);
    if (move === 'nowhere') table.refuse(pile, index);
    else if (move !== null) act(move);
  }

  const won = () => spec.isWon(game);
  const save = () => write(spec.saveKey, spec.toSave(game));
  const statsKey = () => (typeof spec.statsKey === 'string' ? spec.statsKey : spec.statsKey(game));
  const stats = () => parseStats(read(statsKey()));

  function show(next: G, animate = true) {
    hints.cancel(); // whatever it was looking at has changed
    game = next;
    table.draw(spec.piles(game), animate);
    if (spec.score) $('score').textContent = String(spec.score(game));
    $('moves').textContent = String(game.moves);
    $('time').textContent = clock(game.seconds);
    $<HTMLButtonElement>('undo').disabled = !game.log.length || won() || finishing;
    $('finish').hidden = finishing || !spec.canFinish(game);
    save();
  }

  function act(move: M) {
    if (won()) return;
    let next = spec.move(game, move);
    if (!next) return;
    if (!next.counted) {
      const s = stats();
      write(statsKey(), { ...s, played: s.played + 1 });
      next = { ...next, counted: true };
    }
    write(LAST_GAME_KEY, location.pathname.replace(/^\/|\.html$/g, '')); // for the home page's Play button
    const news = spec.news?.(game, next);
    show(next);
    if (won()) win();
    else if (news) say(news);
  }

  function win() {
    $('say').hidden = true;
    let s = withBest(stats(), game.seconds);
    if (!game.wonCounted) s = { ...s, won: s.won + 1 };
    write(statsKey(), s);
    game = { ...game, wonCounted: true };
    finishing = false;
    save();
    // The top card of each full pile, then the next one down, and so on
    const full = spec.piles(game).filter((pile) => pile.length);
    const order = Array.from({ length: 13 }, (_, n) => full.map((pile) => pile[12 - n][0])).flat();
    const finished = game;
    setTimeout(() => { if (game === finished && !menu.open) openNew(); }, table.celebrate(order));
  }

  function start(next: G) {
    finishing = false;
    table.locked = false;
    newDialog.close();
    menu.close();
    show(next);
  }

  function finish() {
    finishing = true;
    table.locked = true;
    const step = () => {
      if (!finishing) return;
      const move = spec.finishingMove(game);
      if (move) act(move);
      if (move && !won()) setTimeout(step, 90);
      else { finishing = false; table.locked = false; }
    };
    step();
  }

  function takeBack() {
    if (finishing || won()) return;
    const back = spec.undo(game);
    if (back) show(back);
  }

  async function showHint() {
    if (finishing || won()) return;
    const found = await hints.ask((signal) => spec.hint(game, signal));
    if (!found) return;
    const { spot, message } = found;
    if (message) say(message);
    else $('say').hidden = true; // an older message no longer applies
    if (!spot) return;
    table.hint(...spot);
    const [from, index, to] = spot;
    if (to !== undefined) announce(`Try moving ${table.describe(from, index)} to ${table.describe(to)}.`);
  }

  // ---- Dialogs ----

  function fillStats(root: HTMLElement) {
    const s = stats();
    const label = root.querySelector<HTMLElement>('.stats-for')!;
    label.textContent = spec.text.stats?.(game) ?? '';
    label.hidden = !label.textContent;
    root.querySelector('[data-won]')!.textContent = String(s.won);
    root.querySelector('[data-rate]')!.textContent = winRate(s);
    root.querySelector('[data-best]')!.textContent = s.best ? clock(s.best) : '–';
  }

  const dealInput = $<HTMLInputElement>('deal-number');
  /** The variant that Enter uses in the deal number box */
  let enterVariant: number | undefined;
  function openNew(link?: DealLink) {
    const over = won();
    $('new-title').textContent = over ? 'You won!' : 'New game';
    $('new-text').textContent = (link ? `${spec.text.link(link)} ` : '') +
      (over ? spec.text.won(game) : game.moves ? 'Dealing again ends the game in progress.' : spec.text.newGame);
    enterVariant = link?.variant ?? spec.variant?.(game);
    $('again').textContent = over ? 'Replay this deal' : 'Restart this deal';
    $('keep').textContent = over ? 'Close' : 'Keep playing';
    dealInput.value = link ? String(link.number) : '';
    $('deal-error').hidden = true;
    $('new-stats').hidden = !over;
    fillStats($('new-stats'));
    if (!newDialog.open) newDialog.showModal();
  }

  function dealNew(variant?: number) {
    const typed = dealInput.value.trim();
    const number = typed ? Number(typed) : spec.random();
    if (!isDealNumber(number)) {
      $('deal-error').hidden = false;
      dealInput.focus();
      return;
    }
    start(spec.create(number, variant));
  }

  function openMenu() {
    fillStats($('menu-stats'));
    $('this-deal').hidden = game.number === null;
    $('this-number').textContent = String(game.number);
    $('copy').textContent = 'Copy a link to this deal';
    menu.showModal();
  }

  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}${spec.hash(game)}`);
      $('copy').textContent = 'Link copied';
    } catch {
      $('copy').textContent = `Couldn't copy. Share deal number ${game.number} instead.`;
    }
  };

  const tapSetting = $<HTMLSelectElement>('tap');
  const savedSettings = read(SETTINGS_KEY) as { tap?: unknown } | null;
  tapSetting.value = savedSettings?.tap === 'choose' ? 'choose' : 'auto';
  table.choose = tapSetting.value === 'choose';
  tapSetting.onchange = () => {
    table.choose = tapSetting.value === 'choose';
    write(SETTINGS_KEY, { tap: tapSetting.value });
  };

  $('new').onclick = () => openNew();
  $('undo').onclick = takeBack;
  $('hint').onclick = showHint;
  $('open-menu').onclick = openMenu;
  $('finish').onclick = finish;
  newDialog.querySelectorAll<HTMLButtonElement>('[data-deal]').forEach((button) => {
    button.onclick = () => dealNew(button.dataset.deal ? Number(button.dataset.deal) : undefined);
  });
  $('again').onclick = () => start(spec.restart(game));
  $('keep').onclick = () => newDialog.close();
  $('close-menu').onclick = () => menu.close();
  dealInput.max = String(MAX_DEAL);
  dealInput.onkeydown = (ev) => { if (ev.key === 'Enter') dealNew(enterVariant); };
  setUpInstall($('install'));

  addEventListener('keydown', (ev) => {
    if (newDialog.open || menu.open || ev.altKey) return;
    const key = ev.key.toLowerCase();
    if (ev.ctrlKey || ev.metaKey) {
      if (key === 'z') { ev.preventDefault(); takeBack(); }
    } else if (key === 'u') takeBack();
    else if (key === 'h') void showHint();
    else if (key === 'n') { ev.preventDefault(); openNew(); }
    else if (key === 'm' || key === '?') openMenu();
    else if (spec.keys && key in spec.keys && !finishing && !won()) {
      const pile = spec.keys[key];
      tapPile(pile, spec.piles(game)[pile].length - 1);
    }
  });

  setInterval(() => {
    if (!game.moves || won() || document.hidden || newDialog.open || menu.open) return;
    game = { ...game, seconds: game.seconds + 1 };
    $('time').textContent = clock(game.seconds);
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  // ---- Starting up ----

  function takeLink() {
    const link = spec.parseHash(location.hash);
    if (location.hash) history.replaceState(null, '', location.pathname);
    return link;
  }

  const saved = spec.load();
  const link = takeLink();
  const playable = saved && !spec.isWon(saved) ? saved : null;
  if (playable && (playable.moves > 0 || !link)) {
    show(playable, false);
    // Don't throw away a game in progress because someone followed a link
    const now = spec.variant?.(playable);
    if (link && !(link.number === playable.number && (link.variant ?? now) === now)) openNew(link);
  } else {
    show(spec.create(link?.number ?? spec.random(), link?.variant ?? (saved ? spec.variant?.(saved) : undefined)), false);
  }
  addEventListener('hashchange', () => { const next = takeLink(); if (next) openNew(next); });
}
