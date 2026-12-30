// Keeps track of the hint being worked out, so a late or outdated one can never reach the table.

export class HintRequest<T> {
  private pending: AbortController | null = null;
  private thinking: (on: boolean) => void;
  private wait: number;

  /**
   * thinking is told when a search has gone on long enough to say so, and again when it ends.
   * The wait is in ms.
   */
  constructor(thinking: (on: boolean) => void, wait = 400) {
    this.thinking = thinking;
    this.wait = wait;
  }

  /**
   * Resolves with the hint, or null if the board changed first. Asking again during a search also
   * gives null and lets the search carry on, so tapping Hint twice doesn't start it over.
   */
  async ask(find: (signal: AbortSignal) => T | null | Promise<T | null>): Promise<T | null> {
    if (this.pending) return null;
    const request = this.pending = new AbortController();
    let shown = false;
    const timer = setTimeout(() => { shown = true; this.thinking(true); }, this.wait);
    const stop = () => {
      clearTimeout(timer);
      if (shown) { shown = false; this.thinking(false); }
    };
    request.signal.addEventListener('abort', stop);
    try {
      const hint = await find(request.signal);
      return request.signal.aborted ? null : hint;
    } finally {
      stop();
      if (this.pending === request) this.pending = null;
    }
  }

  /** Call whenever the board changes */
  cancel() {
    this.pending?.abort();
    this.pending = null;
  }
}
