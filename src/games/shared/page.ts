// Runs a game's page: toolbar, dialogs, timer, stats, saving, links and hints.
// Each game describes itself with a GameSpec, and draws itself on a Surface. Card games share one, in card-game.ts.
import { isDealNumber, MAX_DEAL } from './cards.ts';
import { HintRequest } from './hint-request.ts';
import { setUpInstall } from './install.ts';
import { clock, parseStats, winRate, withBest, type Stats } from './stats.ts';
import { LAST_GAME_KEY, read, write } from './storage.ts';

export interface GameState {
  /** null for games without deals, and for old games saved before deals had numbers */
  number: number | null;
  log: unknown[];
  moves: number;
  seconds: number;
  /** Already in the played and won totals, so a restart doesn't count again */
  counted: boolean;
  /** The result is already in the totals too */
  wonCounted: boolean;
}

/** variant is a choice made when dealing, such as how many cards solitaire draws */
export interface DealLink { number: number; variant?: number }
/** What to point at, and something to say */
export interface Hint<S = [pile: number, index: number, to?: number]> { spot?: S; message?: string }

/** The part of the page where the game is drawn and played. S is what a hint points at. */
export interface Surface<G, S> {
  /** Ignores all input, for example while the game finishes itself */
  locked: boolean;
  draw(game: G, animate: boolean): void;
  /** Points something out, and describes it for screen readers if it needs words */
  hint(spot: S): string | null;
  /** Plays a win animation and returns how long it takes in ms */
  celebrate(game: G): number;
  /** Handles a key that nothing else has used */
  key?(key: string): void;
}
export interface Controls<G, M> {
  game(): G;
  act(move: M): void;
  /** Visible messages show on the table. The rest are only for screen readers. */
  say(message: string, visible?: boolean): void;
}

export interface GameSpec<G extends GameState, M, S> {
  surface(board: HTMLElement, controls: Controls<G, M>): Surface<G, S>;
  saveKey: string;
  /** Games that vary a lot in difficulty can keep separate stats */
  statsKey: string | ((game: G) => string | null); // null for games that don't count, such as two people taking turns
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
  /** For games that can also be lost or drawn */
  isOver?(game: G): boolean;
  isDraw?(game: G): boolean;
  /** Only needed if there can be moves that aren't the player's to take back */
  canUndo?(game: G): boolean;
  /** Leave out if hints are always allowed. The button goes away when they aren't. */
  canHint?(game: G): boolean;
  /** Open the New game box when there's no game in progress, for games with a choice that shouldn't be made for the player */
  askFirst?: boolean;
  /** The other side's move, or null if it's the player's turn or the signal stopped it */
  reply?(game: G, signal: AbortSignal): Promise<M | null>;
  canFinish(game: G): boolean;
  finishingMove(game: G): M | null;
  /** A slow search should stop when the signal says the board has changed, and give null */
  hint(game: G, signal: AbortSignal): Hint<S> | Promise<Hint<S> | null>;
  score?(game: G): number;
  /** Something to tell the player after a move */
  news?(before: G, after: G): string | null;
  hash(game: G): string;
  parseHash(hash: string): DealLink | null;
  text: { /** Shown if a hint takes a while */ thinking?: string; newGame: string; /** How the game went, once it's over */ won(game: G): string; /** 'You won!' if left out */ over?(game: G): string; /** What the stats cover, if not the whole game */ stats?(game: G): string; link(link: DealLink): string };
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function runPage<G extends GameState, M, S>(spec: GameSpec<G, M, S>) {
  const newDialog = $<HTMLDialogElement>('new-game'), menu = $<HTMLDialogElement>('menu');
  let game: G;
  let finishing = false;
  /** The player hasn't picked a first game yet, so the other side has to wait */
  let asking = false;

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

  const hints = new HintRequest<Hint<S>>((on) => {
    clearTimeout(sayTimer);
    $('say').textContent = spec.text.thinking ?? 'Thinking…';
    $('say').hidden = !on;
  });

  const table = spec.surface($('board'), {
    game: () => game,
    act,
    say: (message, visible) => (visible ? say(message) : announce(message)),
  });

  // ---- Playing ----

  const over = () => (spec.isOver ?? spec.isWon)(game);
  const canHint = () => spec.canHint?.(game) ?? true;
  let replying: AbortController | null = null;
  // Nothing is saved until the player has picked a game, so a saved game is always one they started
  const save = () => { if (!asking) write(spec.saveKey, spec.toSave(game)); };
  const statsKey = () => (typeof spec.statsKey === 'string' ? spec.statsKey : spec.statsKey(game));
  const stats = () => { const key = statsKey(); return parseStats(key === null ? null : read(key)); };
  const writeStats = (s: Stats) => { const key = statsKey(); if (key !== null) write(key, s); };

  function show(next: G, animate = true) {
    hints.cancel(); // whatever it was looking at has changed
    replying?.abort();
    game = next;
    table.draw(game, animate);
    if (spec.score) $('score').textContent = String(spec.score(game));
    $('moves').textContent = String(game.moves);
    $('time').textContent = clock(game.seconds);
    $<HTMLButtonElement>('undo').disabled = !(spec.canUndo?.(game) ?? game.log.length) || over() || finishing;
    $('hint').hidden = !canHint();
    for (const el of menu.querySelectorAll<HTMLElement>('[data-hint-key]')) el.hidden = !canHint();
    $('finish').hidden = finishing || !spec.canFinish(game);
    save();
    if (spec.reply && !over() && !asking) void waitForReply(spec.reply);
  }

  async function waitForReply(reply: NonNullable<typeof spec.reply>) {
    const request = replying = new AbortController();
    const move = await reply(game, request.signal);
    if (move !== null && !request.signal.aborted) act(move);
  }

  function act(move: M) {
    if (over()) return;
    let next = spec.move(game, move);
    if (!next) return;
    if (!next.counted) {
      const s = stats();
      writeStats({ ...s, played: s.played + 1 });
      next = { ...next, counted: true };
    }
    write(LAST_GAME_KEY, location.pathname.replace(/^\/|\.html$/g, '')); // for the home page's Play button
    const news = spec.news?.(game, next);
    show(next);
    if (over()) end();
    else if (news) say(news);
  }

  function end() {
    $('say').hidden = true;
    const how = spec.isWon(game) ? 'won' : spec.isDraw?.(game) ? 'drawn' : 'lost';
    let s = stats();
    if (how === 'won') s = withBest(s, game.seconds);
    if (!game.wonCounted) s = { ...s, [how]: s[how] + 1 };
    writeStats(s);
    game = { ...game, wonCounted: true };
    finishing = false;
    save();
    const finished = game;
    const showResult = () => {
      if (game !== finished) return;
      // Wait for the menu if it's open, so the result is never missed
      if (menu.open) menu.addEventListener('close', showResult, { once: true });
      else openNew();
    };
    setTimeout(showResult, table.celebrate(game));
  }

  function start(next: G) {
    asking = false;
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
      if (move && !over()) setTimeout(step, 90);
      else {
        finishing = false;
        table.locked = false;
        show(game, false);
      }
    };
    step();
  }

  function takeBack() {
    if (finishing || over()) return;
    const back = spec.undo(game);
    if (back) show(back);
  }

  async function showHint() {
    if (finishing || over()) return;
    const found = await hints.ask((signal) => spec.hint(game, signal));
    if (!found) return;
    const { spot, message } = found;
    if (message) say(message);
    else $('say').hidden = true; // an older message no longer applies
    if (!spot) return;
    const words = table.hint(spot);
    if (words) announce(words);
  }

  // ---- Dialogs ----

  function fillStats(root: HTMLElement) {
    const s = stats();
    const label = root.querySelector<HTMLElement>('.stats-for')!;
    label.textContent = spec.text.stats?.(game) ?? '';
    label.hidden = !label.textContent;
    const shown: Record<string, string> = {
      won: String(s.won), lost: String(s.lost), drawn: String(s.drawn), rate: winRate(s), best: s.best ? clock(s.best) : '–',
    };
    for (const el of root.querySelectorAll<HTMLElement>('[data-stat]')) el.textContent = shown[el.dataset.stat!];
  }

  const dealInput = $<HTMLInputElement>('deal-number');
  /** The variant that Enter uses in the deal number box */
  let enterVariant: number | undefined;
  function openNew(link?: DealLink) {
    const done = over();
    $('new-title').textContent = done ? spec.text.over?.(game) ?? 'You won!' : 'New game';
    $('new-text').textContent = (link ? `${spec.text.link(link)} ` : '') +
      (done ? spec.text.won(game) : game.moves ? 'A new game ends the one in progress.' : spec.text.newGame);
    enterVariant = link?.variant ?? spec.variant?.(game);
    $('again').textContent = done ? 'Replay this deal' : 'Restart this deal';
    $('keep').hidden = asking;
    $('keep').textContent = done ? 'Close' : 'Keep playing';
    dealInput.value = link ? String(link.number) : '';
    $('deal-error').hidden = true;
    $('new-stats').hidden = !done || statsKey() === null;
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
    $('menu-stats').hidden = statsKey() === null;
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
  newDialog.addEventListener('close', () => {
    if (!asking) return;
    asking = false; // closed with Esc, so play the game that's showing
    show(game, false);
  });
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
    else if (key === 'h') { if (canHint()) void showHint(); }
    else if (key === 'n') { ev.preventDefault(); openNew(); }
    else if (key === 'm' || key === '?') openMenu();
    else if (!finishing && !over()) table.key?.(key);
  });

  setInterval(() => {
    if (!game.moves || over() || document.hidden || newDialog.open || menu.open) return;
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
  const playable = saved && !(spec.isOver ?? spec.isWon)(saved) ? saved : null;
  asking = !!spec.askFirst && !playable;
  if (playable && (playable.moves > 0 || !link)) {
    show(playable, false);
    // Don't throw away a game in progress because someone followed a link
    const now = spec.variant?.(playable);
    if (link && !(link.number === playable.number && (link.variant ?? now) === now)) openNew(link);
  } else {
    show(spec.create(link?.number ?? spec.random(), link?.variant ?? (saved ? spec.variant?.(saved) : undefined)), false);
  }
  if (asking) openNew();
  addEventListener('hashchange', () => { const next = takeLink(); if (next) openNew(next); });
}
