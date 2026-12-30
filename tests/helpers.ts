import type { Draw, Position, Slot } from '../src/games/solitaire/engine.ts';

/** '7S' is the 7 of spades, 'TH' the 10 of hearts */
export const card = (s: string) => 'SHCD'.indexOf(s[1]) * 13 + 'A23456789TJQK'.indexOf(s[0]);

/** Builds a position from the piles named. '-7S' is face down. Stock cards are always face down. */
export function position(piles: Record<number, string[]>, draw: Draw = 1): Position {
  return {
    draw, score: 0,
    piles: Array.from({ length: 13 }, (_, i) => (piles[i] ?? []).map((s): Slot =>
      s[0] === '-' ? [card(s.slice(1)), 0] : [card(s), i === 0 ? 0 : 1])),
  };
}
