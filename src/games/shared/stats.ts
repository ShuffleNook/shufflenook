/** lost and drawn are only counted in games against an opponent */
export interface Stats { played: number; won: number; lost: number; drawn: number; best: number }

const count = (n: unknown) => (Number.isFinite(n) && (n as number) > 0 ? Math.floor(n as number) : 0);

export function parseStats(raw: unknown): Stats {
  const s = (raw ?? {}) as Partial<Stats>;
  const won = count(s.won), lost = count(s.lost), drawn = count(s.drawn);
  return { won, lost, drawn, played: Math.max(count(s.played), won + lost + drawn), best: count(s.best) };
}

/** best is the fastest win in seconds, or 0 before the first win */
export function withBest(s: Stats, seconds: number): Stats {
  const time = Math.max(1, seconds); // 0 means no win yet
  return { ...s, best: s.best ? Math.min(s.best, time) : time };
}
export const winRate = (s: Stats) => (s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–');
export const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
