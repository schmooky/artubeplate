import { expect, type GameDriver } from '@artubeplate/core/testing/playwright';
import type { Page } from '@playwright/test';

// Shared by the e2e specs: the showcase on the mock RGS, driven through the kit's test bridge
// (`game`, the fixture of `@artubeplate/core/testing/playwright`). What is specific to the kit's
// own bar (the autoplay panel, the buy sheet, the dialog's look) is still read off its DOM here.

/** How every spec opens the showcase: a fixed seed, a short latency, no intro. */
export const SHOWCASE = '/?seed=7&latency=40&intro=0';

/**
 * WHAT THESE SPECS KNOW ABOUT THE GAME, in one place. Everything else they do goes through the
 * `game` fixture, which reads the modes, the prices and the cases from the session and the math.
 * A port to another game changes this block and e2e/showcase.spec.ts (the showcase's own features).
 */
export const GAME = {
  title: 'Artube Press',
  /** The mode a plain spin plays. */
  mode: 'base',
  /** The book event that starts the bonus. */
  featureEvent: 'featureStart',
  /** The bought feature: its mode and its price in bets. */
  buy: { mode: 'buyfs', price: 75 },
  /** The cards that wait for the player, as `__GAME__.inspect().overlay` names them. */
  cards: { freeSpins: 'free-spins-card', total: 'total' },
} as const;

/** Open the game and put turbo on: the rounds run at the turbo pace. */
export async function boot(game: GameDriver, query: Record<string, string | number> = {}): Promise<void> {
  await game.open(query);
  await expect(game.page.locator('#PlaceBetBtn')).toBeVisible();
  await game.setTurbo(1);
}

/** A row of the base mode: a loss, a win in a range of bets, a bonus trigger. */
export async function row(game: GameDriver, what: 'loss' | 'bonus' | { minX: number; maxX?: number }): Promise<number> {
  const filter = what === 'loss' ? { maxX: 0, lacks: [GAME.featureEvent] } : what === 'bonus' ? { has: [GAME.featureEvent] } : { ...what, lacks: [GAME.featureEvent] };
  const [first] = await game.rows(GAME.mode, { ...filter, limit: 1 });
  expect(first, `a base row for ${JSON.stringify(what)}`).toBeDefined();
  return first!;
}

/** Force the next base rounds, row by row. */
export async function force(game: GameDriver, rows: number[], mode = GAME.mode): Promise<void> {
  for (const r of rows) await game.mock('forceRow', mode, r);
}
export async function forceLosses(game: GameDriver, n: number): Promise<void> {
  await force(game, Array<number>(n).fill(await row(game, 'loss')));
}

/** Spins the transport was asked for since `seq` (a `state().seq`). */
export async function spins(game: GameDriver, since = 0): Promise<number> {
  return (await game.timeline({ since })).events.filter((e) => e.type === 'request' && e.method === 'spin').length;
}

/** Every notice the game has shown since `seq`, in order: `busy:…` for a spinner, `card:…` for a card with its title. */
export async function notices(game: GameDriver, since = 0): Promise<string[]> {
  const out: string[] = [];
  for (const e of (await game.timeline({ since })).events) if (e.type === 'notice') out.push(e.busy ? `busy:${e.message}` : `card:${e.title ?? ''}`);
  return out;
}

export const hudState = (page: Page): Promise<string | null> => page.locator('.OpenSlotUiContainer').getAttribute('data-state');

/**
 * Which of the game's cards is up and waits for the player (`GAME.cards`), or null. The bridge
 * says that a screen waits (`state().waiting`); which one it is comes from the game's own dev handle.
 */
export const waitingCard = (game: GameDriver): Promise<string | null> =>
  game.page.evaluate(() => {
    const s = (window as any).__GAME__.inspect();
    return s.overlayWaiting ? (s.overlay as string) : null;
  });
