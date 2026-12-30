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

const SETTINGS_KEY = 'shufflenook-settings';
/** Keeps a setting's select box in step with what's saved, and tells the game its value now and on each change */
export function setting(select: HTMLSelectElement, name: string, use: (value: string) => void) {
  const all = () => { const s = read(SETTINGS_KEY); return typeof s === 'object' && s !== null ? s as Record<string, unknown> : {}; };
  const saved = all()[name];
  if ([...select.options].some((o) => o.value === saved)) select.value = saved as string;
  use(select.value);
  select.onchange = () => {
    use(select.value);
    write(SETTINGS_KEY, { ...all(), [name]: select.value });
  };
}
