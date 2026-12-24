// How far the player has watched the free spins of a round, kept across a reload. A round is
// settled on the server the moment it is played, so after a reload the core offers to show it
// again; with this the show picks up at the free spin the player was on, counter and total
// included, instead of starting over.

const KEY = 'artubeplate.progress.{{name}}';

interface Saved {
  roundId: string;
  /** The free spin about to be played, 1-based. */
  spin: number;
}

/** The player is about to watch free spin `spin` of round `roundId`. */
export function saveProgress(roundId: string, spin: number): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ roundId, spin } satisfies Saved));
  } catch {
    /* storage blocked: a reload shows the round from its start */
  }
}

/** The free spin to pick the round up at, or 0 when it was not left in its free spins. */
export function loadProgress(roundId: string): number {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return saved && saved.roundId === roundId && Number.isInteger(saved.spin) && saved.spin > 0 ? saved.spin : 0;
  } catch {
    return 0;
  }
}

export function clearProgress(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
