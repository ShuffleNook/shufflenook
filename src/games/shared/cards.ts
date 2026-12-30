/** A card is a number from 0 to 51: suit * 13 + rank, ace low. */
export type Card = number;

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_NAMES = ['Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
export const SUIT_NAMES = ['spades', 'hearts', 'clubs', 'diamonds'];

export const suitOf = (c: Card) => Math.floor(c / 13);
export const rankOf = (c: Card) => c % 13;
export const isRed = (c: Card) => suitOf(c) % 2 === 1;
/** Can this card sit on that one, one rank down and the other color? */
export const stacks = (card: Card, on: Card) => isRed(card) !== isRed(on) && rankOf(on) === rankOf(card) + 1;
export const cardName = (c: Card) => `${RANK_NAMES[rankOf(c)]} of ${SUIT_NAMES[suitOf(c)]}`;

export const MAX_DEAL = 999_999;
export const isDealNumber = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_DEAL;
export const randomDealNumber = () => 1 + Math.floor(Math.random() * MAX_DEAL);

// mulberry32: small, seeded, and the same in every browser
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The deck for a deal number. Changing this breaks shared deals, saved games and any score checks. */
export function shuffledDeck(deal: number, size = 52): Card[] {
  const next = random(deal);
  const deck = Array.from({ length: size }, (_, i) => i);
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export const isFullDeck = (cards: unknown): cards is Card[] =>
  Array.isArray(cards) && cards.length === 52 && new Set(cards).size === 52 &&
  cards.every((c) => Number.isInteger(c) && c >= 0 && c < 52);
