import { test, expect, driverFor, type GameDriver } from '@artubeplate/core/testing/playwright';
import type { Page } from '@playwright/test';
import { GAME, SHOWCASE, boot, force, forceLosses, notices, row, spins as spinsSince, waitingCard } from './helpers';

test.use({ artube: { url: SHOWCASE } });

// Runs of rounds and whole bonuses: longer than the suite's default per test.
test.describe.configure({ timeout: 300_000 });

// Autoplay as a player drives it, through the real panel of the showcase's HUD on the mock RGS:
// every setting (the number of rounds, the loss and single-win limits with their chips, NO LIMIT,
// MAX WIN and CUSTOM, stop on special feature win), every way to interrupt a run (the autoplay
// button, the round button, Space, a tap outside the panel, a lost connection) and every way a
// run ends (its count, a limit, a bonus, a balance that cannot pay). The outcomes are forced row
// by row. The panel is the kit's own, so its chips are found in its DOM; everything else (the
// rounds, the spins sent, the run's state, the bonus screens) is read through the test bridge.

/** Count the spins the transport is asked for, from now on. */
const from = new WeakMap<GameDriver, number>();
async function countSpins(game: GameDriver): Promise<void> {
  from.set(game, (await game.state()).seq);
}
const spins = (game: GameDriver): Promise<number> => spinsSince(game, from.get(game) ?? 0);

/** The run as the HUD holds it. */
const run = async (game: GameDriver) => {
  const limits = await game.page.evaluate(() => {
    const ui = (window as any).__GAME__.hud.ui;
    return { lossLimit: ui.autoplay.lossLimit as number, singleWinLimit: ui.autoplay.singleWinLimit as number, stopOnFeature: ui.stopOnFeature.isOn as boolean };
  });
  const { autoplay } = await game.state();
  return { active: autoplay.active, count: autoplay.remaining, ...limits };
};

/** A card (the free spins card, the total) is up and waits for the player: tap it away. */
async function continueScreen(game: GameDriver): Promise<void> {
  for (let i = 0; i < 5 && (await game.state()).waiting === 'player'; i++) {
    await game.continue();
    await game.page.waitForTimeout(700);
  }
  expect((await game.state()).waiting).not.toBe('player');
}

async function openPanel(page: Page): Promise<void> {
  await page.locator('#AutoplayBtn').click();
  await expect(page.locator('#AutoplayNav')).toBeVisible();
}
async function openAdvanced(page: Page): Promise<void> {
  await page.locator('#AutoplayAdvancedToggle').click();
  await expect(page.locator('#AdvancedAutoplaySections')).toBeVisible();
}
/** Tap a number of rounds: with Artube's settings that starts the run. */
async function tapRounds(page: Page, n: number): Promise<void> {
  await page.locator('#AutoplayNavList li', { hasText: new RegExp(`^${n}$`) }).click();
}
async function runEnds(game: GameDriver, timeout = 120_000): Promise<void> {
  await game.waitForState((s) => !s.autoplay.active, { timeout, what: 'the run to end' });
  await game.waitIdle();
}

test.describe('autoplay: the settings', () => {
  test('the panel offers the session\'s numbers of rounds and what they cost; a tap starts the run, the autoplay button counts it down, it ends at its count', async ({ game, page }) => {
    await boot(game);
    await openPanel(page);
    await expect(page.locator('#AutoplayNavList li')).toHaveText(['10', '25', '50', '100']);
    await expect(page.locator('#AutoplayCost')).toContainText('€');
    await forceLosses(game, 10);
    await countSpins(game);
    await tapRounds(page, 10);
    await expect(page.locator('#AutoplayNav')).toBeHidden();
    await expect(page.locator('#AutoplayBtn')).toHaveClass(/is-counting/);
    const counts = new Set<string>();
    await expect
      .poll(
        async () => {
          counts.add((await page.locator('#AutoplayBtnCounter').textContent()) ?? '');
          return (await run(game)).active;
        },
        { timeout: 120_000, intervals: [100] },
      )
      .toBe(false);
    await game.waitIdle();
    expect(await spins(game)).toBe(10);
    expect([...counts].filter((c) => /^\d+$/.test(c)).length).toBeGreaterThan(3); // it counted down
    await expect(page.locator('#AutoplayBtn')).not.toHaveClass(/is-counting/);
    expect((await run(game)).count).toBe(0);
    await expect(page.locator('#DialogWindow')).toBeHidden();
  });

  test('ADVANCED: a loss-limit chip, a CUSTOM single-win limit that takes digits only, and stop on feature reach the run', async ({ game, page }) => {
    await boot(game);
    await openPanel(page);
    await openAdvanced(page);
    await expect(page.locator('#LossLimitNavList li[data-openui-generated]')).toHaveText(['5×', '20×', '50×', '100×']);
    await expect(page.locator('#WinLimitNavList li[data-openui-generated]')).toHaveText(['10×', '50×', '100×']);
    await page.locator('#LossLimitNavList li[data-openui-generated]', { hasText: '20×' }).click();
    await expect(page.locator('#LossLimitNavList li.is-selected')).toHaveText(['20×']);
    await page.locator('#WinLimitCustomInput').click();
    await page.keyboard.type('a1b2!');
    await expect(page.locator('#WinLimitCustomInput')).toHaveValue('12');
    await page.locator('label[for="StopOnFeatureToggle"]').click();
    await expect(page.locator('#StopOnFeatureToggle')).toBeChecked();
    await forceLosses(game, 5);
    await tapRounds(page, 100);
    expect(await run(game)).toMatchObject({ active: true, lossLimit: 20, singleWinLimit: 12, stopOnFeature: true });
    await page.locator('#AutoplayBtn').click();
    await runEnds(game);
  });

  test('NO LIMIT takes a chosen limit back, and MAX WIN stops the run at the game\'s max win', async ({ game, page }) => {
    await boot(game);
    await openPanel(page);
    await openAdvanced(page);
    await page.locator('#LossLimitNavList li[data-openui-generated]', { hasText: '5×' }).click();
    await page.locator('#LossLimitNoLimit').click();
    await expect(page.locator('#LossLimitNoLimit')).toHaveClass(/is-selected/);
    await page.locator('#WinLimitJackpot').click();
    await expect(page.locator('#WinLimitJackpot')).toHaveClass(/is-selected/);
    await forceLosses(game, 5);
    await tapRounds(page, 10);
    const maxWin = await page.evaluate(() => (window as any).__GAME__.hud.ui.facts.get().maxWinCapX);
    expect(maxWin).toBeGreaterThan(0);
    expect(await run(game)).toMatchObject({ active: true, lossLimit: Infinity, singleWinLimit: maxWin });
    await page.locator('#AutoplayBtn').click();
    await runEnds(game);
  });
});

test.describe('autoplay: how a run ends', () => {
  test('a loss limit ends the run once the rounds have lost that many bets', async ({ game, page }) => {
    await boot(game);
    await openPanel(page);
    await openAdvanced(page);
    await page.locator('#LossLimitNavList li[data-openui-generated]', { hasText: '5×' }).click();
    await forceLosses(game, 20);
    await countSpins(game);
    await tapRounds(page, 100);
    await runEnds(game);
    expect(await spins(game)).toBe(5);
  });

  test('a CUSTOM loss limit is the one enforced', async ({ game, page }) => {
    await boot(game);
    await openPanel(page);
    await openAdvanced(page);
    await page.locator('#LossLimitCustomInput').click();
    await page.keyboard.type('3');
    await forceLosses(game, 20);
    await countSpins(game);
    await tapRounds(page, 100);
    await runEnds(game);
    expect(await spins(game)).toBe(3);
  });

  test('a single-win limit ends the run on the first win that large', async ({ game, page }) => {
    await boot(game);
    const loss = await row(game, 'loss');
    const big = await row(game, { minX: 10, maxX: 30 });
    await force(game, [loss, loss, big, ...Array<number>(10).fill(loss)]);
    await openPanel(page);
    await openAdvanced(page);
    await page.locator('#WinLimitNavList li[data-openui-generated]', { hasText: '10×' }).click();
    await countSpins(game);
    await tapRounds(page, 100);
    await runEnds(game);
    expect(await spins(game)).toBe(3);
  });

  test('stop on special feature win: the run ends at the trigger, and the bonus waits for the player', async ({ game, page }) => {
    await boot(game);
    const loss = await row(game, 'loss');
    const bonus = await row(game, 'bonus');
    await force(game, [loss, bonus, ...Array<number>(10).fill(loss)]);
    await openPanel(page);
    await openAdvanced(page);
    await page.locator('label[for="StopOnFeatureToggle"]').click();
    await countSpins(game);
    await tapRounds(page, 10);
    // The free spins card: the run is over, and the card waits.
    await expect.poll(() => waitingCard(game), { timeout: 60_000, intervals: [200] }).toBe(GAME.cards.freeSpins);
    expect((await run(game)).active).toBe(false);
    await page.waitForTimeout(2500);
    expect(await waitingCard(game)).toBe(GAME.cards.freeSpins);
    expect((await game.state()).waiting).toBe('player');
    await continueScreen(game);
    // The free spins play; the total waits for the player too.
    await expect.poll(() => waitingCard(game), { timeout: 150_000, intervals: [300] }).toBe(GAME.cards.total);
    await page.waitForTimeout(2000);
    expect(await waitingCard(game)).toBe(GAME.cards.total);
    await continueScreen(game);
    await game.waitIdle(30_000);
    await page.waitForTimeout(1500);
    expect(await spins(game)).toBe(2); // nothing after the bonus
  });

  test('without stop on feature the bonus plays by itself and the run goes on', async ({ game, page }) => {
    await boot(game);
    const loss = await row(game, 'loss');
    const bonus = await row(game, 'bonus');
    await force(game, [bonus, ...Array<number>(10).fill(loss)]);
    await countSpins(game);
    await openPanel(page);
    await tapRounds(page, 10);
    // No click anywhere: the bonus's screens continue by themselves, and the run reaches its next rounds.
    await expect.poll(() => spins(game), { timeout: 200_000, intervals: [500] }).toBeGreaterThanOrEqual(3);
    expect((await run(game)).active).toBe(true);
    await page.locator('#AutoplayBtn').click();
    await runEnds(game);
  });

  test('a run the balance cannot pay ends with the insufficient-funds message, and nothing more is sent', async ({ game, page }) => {
    await boot(game, { balance: 3.5 });
    await forceLosses(game, 10);
    await countSpins(game);
    await openPanel(page);
    await tapRounds(page, 10);
    await expect(page.locator('.Dialog__title')).toHaveText('Insufficient funds', { timeout: 60_000 });
    await runEnds(game);
    expect(await spins(game)).toBe(3);
    expect((await game.state()).balance).toBeCloseTo(0.5, 2);
  });
});

test.describe('autoplay: interrupting a run', () => {
  test('the autoplay button stops the run: the round in play finishes and no other starts', async ({ game, page }) => {
    await boot(game);
    await forceLosses(game, 20);
    await countSpins(game);
    await openPanel(page);
    await tapRounds(page, 100);
    await expect.poll(() => spins(game), { timeout: 30_000, intervals: [100] }).toBeGreaterThanOrEqual(2);
    await page.locator('#AutoplayBtn').click();
    const atStop = await spins(game);
    await runEnds(game);
    await page.waitForTimeout(1500);
    expect(await spins(game)).toBe(atStop);
    await expect(page.locator('#AutoplayBtn')).not.toHaveClass(/is-counting/);
  });

  test('the round button only hurries the round in play: the run goes on', async ({ game, page }) => {
    await boot(game);
    await forceLosses(game, 20);
    await countSpins(game);
    await openPanel(page);
    await tapRounds(page, 100);
    await expect.poll(() => spins(game), { timeout: 30_000, intervals: [50] }).toBeGreaterThanOrEqual(1);
    // Through a round the round button wears its STOP face (#StopBtn); between rounds of a run
    // SPIN is disabled. The press waits for a round in play (a slow machine spends longer between
    // rounds), never for the run to end: 100 rounds take minutes.
    await page.locator('#StopBtn').click({ timeout: 30_000 });
    const atPress = await spins(game);
    await expect.poll(() => spins(game), { timeout: 30_000, intervals: [100] }).toBeGreaterThanOrEqual(atPress + 2);
    expect((await run(game)).active).toBe(true);
    await page.locator('#AutoplayBtn').click();
    await runEnds(game);
  });

  test('Space only hurries the round in play: the run goes on', async ({ game, page }) => {
    await boot(game);
    await forceLosses(game, 20);
    await countSpins(game);
    await openPanel(page);
    await tapRounds(page, 100);
    await expect.poll(() => spins(game), { timeout: 30_000, intervals: [50] }).toBeGreaterThanOrEqual(1);
    await page.keyboard.press('Space');
    await expect.poll(() => spins(game), { timeout: 30_000, intervals: [100] }).toBeGreaterThanOrEqual(3);
    expect((await run(game)).active).toBe(true);
    await page.locator('#AutoplayBtn').click();
    await runEnds(game);
  });

  test('a lost connection ends the run: the notice blocks, and once the connection is back the game waits', async ({ game, page }) => {
    await boot(game);
    await forceLosses(game, 20);
    await countSpins(game);
    await openPanel(page);
    await tapRounds(page, 100);
    await expect.poll(() => spins(game), { timeout: 30_000, intervals: [100] }).toBeGreaterThanOrEqual(2);
    // The connection drops as the next round is sent; the core reconnects by itself.
    const { seq } = await game.state();
    await game.mock('simulateOutage', 3000, { at: 'next-spin' });
    // Artube's reconnect spec: a blocking spinner while the client tries.
    await expect.poll(() => notices(game, seq), { timeout: 15_000 }).toContain('busy:Reconnecting…');
    expect((await run(game)).active).toBe(false);
    // Back: the notice goes by itself. The round whose answer was lost finished on the server,
    // and the core offers to show it; the player skips it here.
    await expect(page.locator('.Dialog__title')).toHaveText('Your last round', { timeout: 30_000 });
    await page.locator('.Dialog__action', { hasText: 'Skip' }).click();
    await expect(page.locator('#DialogWindow')).toBeHidden({ timeout: 10_000 });
    await game.waitIdle();
    const after = await spins(game);
    await page.waitForTimeout(2000);
    expect(await spins(game)).toBe(after);
    expect((await run(game)).active).toBe(false);
    await expect(page.locator('#AutoplayBtn')).not.toHaveClass(/is-counting/);
  });

  test('a tap on the game closes the panel without starting a run', async ({ game, page }) => {
    await boot(game);
    await openPanel(page);
    const { width, height } = page.viewportSize()!;
    await page.mouse.click(width * 0.3, height * 0.3);
    await expect(page.locator('#AutoplayNav')).toBeHidden();
    expect((await run(game)).active).toBe(false);
    expect((await game.state()).phase).toBe('idle');
  });
});

for (const [name, viewport, query] of [
  ['a phone held upright', { width: 390, height: 844 }, {}],
  // The showcase is an upright game and asks a phone held sideways to turn: this one plays its wide layout.
  ['a phone held sideways', { width: 844, height: 390 }, { orientation: 'any' }],
] as const) {
  test(`autoplay on ${name}: the panel's settings, the start on a tap and the stop work by touch`, async ({ browser, artube }, testInfo) => {
    const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const game = driverFor(page, artube, testInfo);
    await boot(game, query);
    await page.locator('#AutoplayBtn').tap();
    await expect(page.locator('#AutoplayNav')).toBeVisible();
    await page.locator('#AutoplayAdvancedToggle').tap();
    await page.locator('#LossLimitNavList li[data-openui-generated]', { hasText: '5×' }).tap();
    await page.locator('label[for="StopOnFeatureToggle"]').tap();
    await forceLosses(game, 20);
    await countSpins(game);
    await page.locator('#AutoplayNavList li', { hasText: /^100$/ }).tap();
    expect(await run(game)).toMatchObject({ active: true, lossLimit: 5, stopOnFeature: true });
    await runEnds(game);
    expect(await spins(game)).toBe(5);
    await ctx.close();
  });
}
