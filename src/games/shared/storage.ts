/** Browser storage that never throws: it can be blocked, full or hold something damaged. */
export function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Play on without saving
  }
}

/** Which game the player made a move in last, such as 'spider' */
export const LAST_GAME_KEY = 'shufflenook-last-game';
