// Where the 144 tiles sit. Changing a layout breaks shared deals and saved games.

/** x and y are in half tiles, so a tile can sit across two others. z is the layer, from the table up. */
export interface Place { x: number; y: number; z: number }
export type LayoutName = 'turtle' | 'tower';

/** A block of tiles. x and y are in whole tiles here. */
function block(z: number, x: number, y: number, across: number, down: number): Place[] {
  return Array.from({ length: across * down }, (_, n) =>
    ({ x: (x + (n % across)) * 2, y: (y + Math.floor(n / across)) * 2, z }));
}

export const LAYOUTS: Record<LayoutName, Place[]> = {
  // The classic, 15 tiles wide and 8 high
  turtle: [
    ...block(0, 1, 0, 12, 1), ...block(0, 3, 1, 8, 1), ...block(0, 2, 2, 10, 1), ...block(0, 1, 3, 12, 2),
    ...block(0, 2, 5, 10, 1), ...block(0, 3, 6, 8, 1), ...block(0, 1, 7, 12, 1),
    ...block(0, 0, 3.5, 1, 1), ...block(0, 13, 3.5, 2, 1),
    ...block(1, 4, 1, 6, 6), ...block(2, 5, 2, 4, 4), ...block(3, 6, 3, 2, 2), ...block(4, 6.5, 3.5, 1, 1),
  ],
  // For phones held upright: 8 tiles wide and 9 high, so the tiles are nearly twice as big
  tower: [
    ...block(0, 0, 0, 8, 1), ...block(0, 1, 1, 6, 1), ...block(0, 0, 2, 8, 5), ...block(0, 1, 7, 6, 1), ...block(0, 0, 8, 8, 1),
    ...block(1, 1, 1, 6, 7), ...block(2, 2, 1.5, 4, 6), ...block(3, 3, 2.5, 2, 4), ...block(4, 3.5, 3.5, 1, 2),
  ],
};

/** For each place in a layout, the places on top of it and those touching its left and right sides */
export interface Neighbors { above: number[]; left: number[]; right: number[] }

function neighbors(places: Place[]): Neighbors[] {
  return places.map((a) => {
    const find = (test: (b: Place) => boolean) => places.flatMap((b, i) => (test(b) ? [i] : []));
    const beside = (b: Place, side: number) => b.z === a.z && b.x === a.x + side && Math.abs(b.y - a.y) < 2;
    return {
      above: find((b) => b.z > a.z && Math.abs(b.x - a.x) < 2 && Math.abs(b.y - a.y) < 2),
      left: find((b) => beside(b, -2)), right: find((b) => beside(b, 2)),
    };
  });
}

export const NEIGHBORS: Record<LayoutName, Neighbors[]> = { turtle: neighbors(LAYOUTS.turtle), tower: neighbors(LAYOUTS.tower) };
