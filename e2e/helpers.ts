import { expect, type Page } from '@playwright/test';

// Shared by the e2e specs: the showcase on the mock RGS. `window.__GAME__` is the ArtubeGame handle
// (inspect / requestSpin / requestBuy / hud / network = the MockRgs, scriptable: forceRow,
// failNext, rowsWhere, simulateReconnect…).

/** The showcase game the specs play: what they have to know about it, in one place. */
export const GAME = {
  title: 'Press Run',
  /** The bought feature: its mode and its price in bets. */
  buy: { mode: 'buyfs', price: 75 },
  /** The cards that wait for the player, as `__GAME__.inspect().overlay` names them. */
  cards: { freeSpins: 'free-spins-card', total: 'total' },
} as const;

export type Snap = { phase: string; balance: number; bet: number; lastWin: number; freeRoundsActive: boolean; currency: string | null };

export const snap = (page: Page): Promise<Snap> => page.evaluate(() => (window as any).__GAME__.inspect());

export async function boot(page: Page, query = ''): Promise<void> {
  // `intro=0`: straight to the game (the intro has its own tests below).
  await page.goto(`/?seed=7&latency=40&intro=0${query}`);
  await expect(page.locator('#PlaceBetBtn')).toBeVisible();
  await expect.poll(async () => (await snap(page)).phase).toBe('idle');
  // Turbo on: the rounds run at the turbo pace.
  await page.evaluate(() => (window as any).__GAME__.hud.ui.speeds[0].set(true));
}

export async function waitIdle(page: Page, timeout = 90_000): Promise<Snap> {
  await expect.poll(async () => (await snap(page)).phase, { timeout, intervals: [200] }).toBe('idle');
  return snap(page);
}

export const hudState = (page: Page): Promise<string | null> => page.locator('.OpenSlotUiContainer').getAttribute('data-state');

/** The card that is up and waits for the player (`GAME.cards`), or null. */
export const waitingCard = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const s = (window as any).__GAME__.inspect();
    return s.overlayWaiting ? (s.overlay as string) : null;
  });

/** A card (the free spins card, the total) is up and waits: click it away (the first click may
 *  only finish its entrance). */
export async function continueScreen(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  const up = (): Promise<boolean> => page.evaluate(() => (window as any).__GAME__.inspect().overlay !== null);
  for (let i = 0; i < 5 && (await up()); i++) {
    await page.mouse.click(width / 2, height / 2);
    await page.waitForTimeout(700);
  }
  expect(await up()).toBe(false);
}

/** Book rows of a mode matching a predicate, straight from the mock's loaded math. */
export function rows(page: Page, mode: string, pred: string): Promise<number[]> {
  return page.evaluate(([m, p]) => (window as any).__GAME__.network.rowsWhere(m, new Function('mult', 'book', `return ${p}`)), [mode, pred] as const);
}

/**
 * Note every face the dialog shows from now on, in order: a busy notice's caption (`busy:…`) or a
 * card's title (`card:…`). A spinner may be up for a fraction of a second, too short for a check
 * that polls on a slow machine (CI renders at a few frames a second); the log keeps it.
 */
export async function recordDialogs(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as any;
    w.__dialogs = [];
    const note = (): void => {
      const d = document.querySelector('#DialogWindow.is-visible');
      if (!d) return;
      const face = d.classList.contains('is-busy')
        ? `busy:${d.querySelector('.Dialog__body-inner p')?.textContent ?? ''}`
        : `card:${d.querySelector('.Dialog__title')?.textContent ?? ''}`;
      if (w.__dialogs[w.__dialogs.length - 1] !== face) w.__dialogs.push(face);
    };
    new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  });
}
export const dialogLog = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__dialogs as string[]);
