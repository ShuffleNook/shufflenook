// The solitaire page: connects the rules to the table, toolbar, dialogs and saved data.
import { isDealNumber, MAX_DEAL, randomDealNumber } from '../shared/cards.ts';
import { clock, parseStats, winRate, withBest } from '../shared/stats.ts';
import { read, write } from '../shared/storage.ts';
import { CardTable, type Size } from '../shared/table.ts';
import { setUpInstall } from '../shared/install.ts';
import * as rules from './engine.ts';
import { dealHash, fromOldSave, fromSave, makeMove, newGame, parseDealHash, restart, toSave, undo, type Game } from './game.ts';
import { hint } from './hints.ts';
import { OLD_SAVE_KEY, SAVE_KEY, STATS_KEY } from './keys.ts';

const SETTINGS_KEY = 'shufflenook-settings';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const newDialog = $<HTMLDialogElement>('new-game'), menu = $<HTMLDialogElement>('menu');

let game: Game;
let finishing = false;

const suitArt = (s: number) => `<svg viewBox="0 0 32 32"><use href="#s${s}"/></svg>`;
const REDEAL = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff90" stroke-width="2.5" stroke-linecap="round"><path d="M19 12a7 7 0 1 1-2-5M17.500 2.500V7H13"/></svg>';
const columnX = (n: number, { w, gap, width }: Size) => (width - 7 * w - 6 * gap) / 2 + n * (w + gap);

const table = new CardTable($('board'), {
  slots: [
    { label: 'stock', art: REDEAL }, { label: 'waste', bare: true },
    ...['spades', 'hearts', 'clubs', 'diamonds'].map((s, i) => ({ label: `${s} foundation`, art: suitArt(i) })),
    ...rules.COLUMNS.map((_, i) => ({ label: `column ${i + 1}` })),
  ],
  rows: [[0, 1, 2, 3, 4, 5], rules.COLUMNS],
  size(width, height) {
    const gap = Math.max(4, Math.min(16, width * 0.015));
    const w = Math.floor(Math.max(30, Math.min((width - 6 * gap) / 7, 118, height / 4.6)));
    return { w, h: Math.round(w * 1.42), gap };
  },
  slotAt: (i, size) => [columnX(i < 2 ? i : i < 6 ? i + 1 : i - 6, size), i < 6 ? 0 : size.h + size.gap + 10],
  spread(i, pile, size) {
    const [x, y0] = this.slotAt(i, size);
    if (!rules.isColumn(i)) {
      const fan = i === rules.WASTE && game.pos.draw === 3 ? size.w * 0.4 : 0;
      return pile.map((_, k) => [x + fan * Math.max(0, k - Math.max(0, pile.length - 3)), y0]);
    }
    // Long columns squeeze up to stay on the table
    const steps = pile.map(([, up]) => size.h * (up ? 0.31 : 0.13));
    const total = steps.slice(0, -1).reduce((a, b) => a + b, 0);
    const squeeze = Math.min(1, (size.height - y0 - size.h) / (total || 1));
    let y = y0;
    return pile.map((_, k) => { const at: [number, number] = [x, y]; y += steps[k] * squeeze; return at; });
  },
  canLift: (i, k) => rules.canLift(game.pos, i, k),
  targets: (i, k) => rules.targets(game.pos, i, k),
  zones: (i) => (rules.isFoundation(i) ? rules.FOUNDATIONS : [i]),
  isButton: (i) => i === rules.STOCK,
  buttonLabel: () => game.pos.piles[rules.STOCK].length ? 'Draw from the stock' : game.pos.piles[rules.WASTE].length ? 'Turn the waste back over' : 'Empty stock',
  tap(i, k) {
    if (i === rules.STOCK) return act('turn');
    const to = rules.bestTarget(game.pos, i, k);
    if (to !== null) act([i, k, to]);
    else if (!rules.isFoundation(i)) table.refuse(i, k);
  },
  move: (from, index, to) => act([from, index, to]),
  say: announce,
});

// ---- Messages ----

let sayTimer = 0;
/** For screen readers only */
function announce(message: string) { $('live').textContent = message; }
function say(message: string) {
  const el = $('say');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(sayTimer);
  sayTimer = window.setTimeout(() => { el.hidden = true; }, 2600);
}

// ---- Playing ----

const won = () => rules.isWon(game.pos);
const save = () => write(SAVE_KEY, toSave(game));
const stats = () => parseStats(read(STATS_KEY));

function show(next: Game, animate = true) {
  game = next;
  table.draw(game.pos.piles, animate);
  $('score').textContent = String(game.pos.score);
  $('moves').textContent = String(game.moves);
  $('time').textContent = clock(game.seconds);
  $<HTMLButtonElement>('undo').disabled = !game.log.length || won() || finishing;
  $('finish').hidden = finishing || !rules.canFinish(game.pos);
  save();
}

function act(move: rules.Move) {
  if (won()) return;
  let next = makeMove(game, move);
  if (!next) return;
  if (!next.counted) {
    const s = stats();
    write(STATS_KEY, { ...s, played: s.played + 1 });
    next = { ...next, counted: true };
  }
  show(next);
  if (won()) win();
}

function win() {
  let s = withBest(stats(), game.seconds);
  if (!game.wonCounted) s = { ...s, won: s.won + 1 };
  write(STATS_KEY, s);
  game = { ...game, wonCounted: true };
  finishing = false;
  save();
  const order = Array.from({ length: 52 }, (_, n) => (n % 4) * 13 + 12 - Math.floor(n / 4));
  const finished = game;
  setTimeout(() => { if (game === finished && !menu.open) openNew(); }, table.celebrate(order));
}

function start(next: Game) {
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
    const move = rules.finishingMove(game.pos);
    if (move) act(move);
    if (move && !won()) setTimeout(step, 90);
    else { finishing = false; table.locked = false; }
  };
  step();
}

function takeBack() {
  if (finishing || won()) return;
  const back = undo(game);
  if (back) show(back);
}

function showHint() {
  if (finishing || won()) return;
  const move = hint(game.pos);
  if (!move) return say("I can't find a helpful move. Try undo or a new deal.");
  if (move === 'turn') {
    const { length } = game.pos.piles[rules.STOCK];
    table.hint(rules.STOCK, length - 1);
    return say(length ? 'Draw from the stock.' : 'Turn the waste back over.');
  }
  table.hint(...move);
  const [from, index, to] = move;
  announce(`Try moving ${table.describe(from, index)} to ${table.describe(to)}.`);
}

// ---- Dialogs ----

function fillStats(root: HTMLElement) {
  const s = stats();
  root.querySelector('[data-won]')!.textContent = String(s.won);
  root.querySelector('[data-rate]')!.textContent = winRate(s);
  root.querySelector('[data-best]')!.textContent = s.best ? clock(s.best) : '–';
}

const dealInput = $<HTMLInputElement>('deal-number');
/** The draw that Enter uses in the deal number box */
let enterDraw: rules.Draw = 1;
function openNew(link?: { number: number; draw?: rules.Draw }) {
  const over = won();
  $('new-title').textContent = over ? 'You won!' : 'New game';
  $('new-text').textContent = over ? `${game.pos.score} points in ${clock(game.seconds)} and ${game.moves} moves.`
    : game.moves ? 'Dealing again ends the game in progress.' : 'Pick how many cards the stock turns.';
  if (link?.draw) $('new-text').textContent = `This link is for deal ${link.number}, draw ${link.draw === 1 ? 'one' : 'three'}. ${$('new-text').textContent}`;
  enterDraw = link?.draw ?? game.pos.draw;
  $('again').textContent = over ? 'Replay this deal' : 'Restart this deal';
  $('keep').textContent = over ? 'Close' : 'Keep playing';
  dealInput.value = link ? String(link.number) : '';
  $('deal-error').hidden = true;
  $('new-stats').hidden = !over;
  fillStats($('new-stats'));
  if (!newDialog.open) newDialog.showModal();
}

function dealNew(draw: rules.Draw) {
  const typed = dealInput.value.trim();
  const number = typed ? Number(typed) : randomDealNumber();
  if (!isDealNumber(number)) {
    $('deal-error').hidden = false;
    dealInput.focus();
    return;
  }
  start(newGame(number, draw));
}

function openMenu() {
  fillStats($('menu-stats'));
  $('this-deal').hidden = game.number === null;
  $('this-number').textContent = String(game.number);
  $('copy').textContent = 'Copy a link to this deal';
  menu.showModal();
}

$('copy').onclick = async () => {
  const link = `${location.origin}${location.pathname}${dealHash(game.number!, game.pos.draw)}`;
  try {
    await navigator.clipboard.writeText(link);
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
$('d1').onclick = () => dealNew(1);
$('d3').onclick = () => dealNew(3);
$('again').onclick = () => start(restart(game));
$('keep').onclick = () => newDialog.close();
$('close-menu').onclick = () => menu.close();
dealInput.onkeydown = (ev) => { if (ev.key === 'Enter') dealNew(enterDraw); };
setUpInstall($('install'));

addEventListener('keydown', (ev) => {
  if (newDialog.open || menu.open || ev.altKey) return;
  const key = ev.key.toLowerCase();
  if (ev.ctrlKey || ev.metaKey) {
    if (key === 'z') { ev.preventDefault(); takeBack(); }
  } else if (key === 'u') takeBack();
  else if (key === 'h') showHint();
  else if (key === 'd') { if (!finishing) act('turn'); }
  else if (key === 'n') { ev.preventDefault(); openNew(); }
  else if (key === 'm' || key === '?') openMenu();
});

setInterval(() => {
  if (!game.moves || won() || document.hidden || newDialog.open || menu.open) return;
  game = { ...game, seconds: game.seconds + 1 };
  $('time').textContent = clock(game.seconds);
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// ---- Starting up ----

function takeLink() {
  const link = parseDealHash(location.hash);
  if (location.hash) history.replaceState(null, '', location.pathname);
  return link;
}

const saved = fromSave(read(SAVE_KEY)) ?? fromOldSave(read(OLD_SAVE_KEY));
const link = takeLink();
const playable = saved && !rules.isWon(saved.pos) ? saved : null;
if (playable && (playable.moves > 0 || !link)) {
  show(playable, false);
  // Don't throw away a game in progress because someone followed a link
  if (link && !(link.number === playable.number && (link.draw ?? playable.pos.draw) === playable.pos.draw)) openNew(link);
} else {
  show(newGame(link?.number ?? randomDealNumber(), link?.draw ?? saved?.pos.draw ?? 1), false);
}
try { localStorage.removeItem(OLD_SAVE_KEY); } catch { /* storage is blocked */ }
addEventListener('hashchange', () => { const l = takeLink(); if (l) openNew(l); });
dealInput.max = String(MAX_DEAL);
