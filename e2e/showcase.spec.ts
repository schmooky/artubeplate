import { test, expect, driverFor, type GameDriver } from '@artubeplate/core/testing/playwright';
import type { Page } from '@playwright/test';
import { SHOWCASE, boot, force, hudState, notices, row } from './helpers';

test.use({ artube: { url: SHOWCASE } });

// The showcase on the mock RGS, driven through the kit's test bridge (`game`): its state, its
// rounds and the mock's script come from there. What these tests say about the kit's own bar
// (its readouts, the buy sheet, the dialog) is read off its DOM.

/** A bonus screen (rules / total) is up and waits for the player: tap it away. */
async function continueScreen(game: GameDriver): Promise<void> {
  for (let i = 0; i < 5 && (await game.state()).waiting === 'player'; i++) {
    await game.continue();
    await game.page.waitForTimeout(700);
  }
  expect((await game.state()).waiting).not.toBe('player');
}


test('boots on the mock RGS: Artube loader gone, HUD built from the session', async ({ game, page }) => {
  await boot(game);
  await expect(page.locator('#loader')).toHaveCount(0);
  await expect(page.locator('#BalanceValue')).toHaveText('€1,000.00');
  await expect(page.locator('#BetAmountValue')).toHaveText('€1.00');
  await expect(page.locator('#FeatureBuyToggle')).toBeVisible();
  expect(await page.title()).toBe('Whisker Pharaoh');
  await page.screenshot({ path: 'test-results/shots/desktop-idle.png' });
});

test('a paid round: stake by index, the win lands at settle; no in-game history on Artube', async ({ game, page }) => {
  await boot(game);
  await force(game, [await row(game, { minX: 2, maxX: 9 })]);
  expect((await game.spin()).ok).toBe(true);
  const s = await game.waitIdle();
  expect(s.lastWin).toBeGreaterThan(0);
  expect(s.balance).toBeCloseTo(1000 - 1 + s.lastWin, 2);
  await expect(page.locator('#WinAmountValue')).not.toHaveText('€0.00');
  // Artube keeps the rounds on the platform: the ☰ menu has no HISTORY row.
  await expect(page.locator('#BetHistoryBtn')).toHaveCount(0);
});

test('bet ladder: ▲ raises the stake that the next spin pays', async ({ game, page }) => {
  await boot(game);
  await page.locator('#BetAmountIncrease').click();
  await expect(page.locator('#BetAmountValue')).toHaveText('€2.00');
  const before = (await game.state()).balance;
  await force(game, [await row(game, 'loss')]);
  expect((await game.spin()).ok).toBe(true);
  const s = await game.waitIdle();
  expect(s.balance).toBeCloseTo(before - 2, 2);
});

test('buy feature: 100× charged, the rules screen waits, the bonus plays by itself, the total screen waits, back to idle', async ({ game, page }) => {
  // A whole bonus: on a runner that draws in software it alone takes about two minutes.
  test.setTimeout(300_000);
  await boot(game);
  await page.locator('#FeatureBuyToggle').click();
  await expect(page.locator('#FeatureBuyWindow')).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/desktop-buy-sheet.png' });
  await page.locator('[data-feature-buy-id-cta="buyfs"]').click();
  await expect(page.locator('#FeatureBuyConfirmBody')).toBeVisible();
  await page.locator('#FeatureBuyConfirmButton').click();
  // The announcer, then the bonus's rules: the bar steps aside and the screen waits for the player.
  await expect.poll(() => hudState(page), { timeout: 30_000, intervals: [200] }).toBe('hidden');
  await page.waitForTimeout(2500);
  expect(await hudState(page)).toBe('hidden');
  await page.screenshot({ path: 'test-results/shots/desktop-bonus-rules.png' });
  await continueScreen(game);
  // The bonus plays by itself: a feature bar with no round button.
  await expect.poll(() => hudState(page), { timeout: 20_000 }).toMatch(/feature/);
  await expect(page.locator('#PlaceBetBtn')).toBeHidden();
  await page.screenshot({ path: 'test-results/shots/desktop-free-spins.png' });
  // The total waits too. A screen inside the bonus (a retrigger's) hides the bar for a moment as
  // well, and a slow machine can catch it: the total is the screen that is still up 3 s later.
  await expect
    .poll(
      async () => {
        if ((await hudState(page)) !== 'hidden') return false;
        await page.waitForTimeout(3000);
        return (await hudState(page)) === 'hidden';
      },
      { timeout: 150_000, intervals: [300] },
    )
    .toBe(true);
  await page.screenshot({ path: 'test-results/shots/desktop-total-win.png' });
  await continueScreen(game);
  const s = await game.waitIdle(30_000);
  expect(s.balance).toBeCloseTo(1000 - 100 + s.lastWin, 2);
  await expect(page.locator('.OpenSlotUiContainer')).toHaveAttribute('data-state', 'idle');
});

test('lucky bet: the ante makes every spin cost 1.25× until switched off', async ({ game, page }) => {
  await boot(game);
  await page.locator('#FeatureBuyToggle').click();
  await page.locator('[data-feature-buy-id-cta="luckybet"]').click();
  await page.locator('#FeatureBuyConfirmButton').click();
  await expect(page.locator('#BetAmountValue')).toHaveText('€1.25');
  await expect(page.locator('#FeatureBuyActiveModifierNotice')).toBeVisible();
  const [loss] = await game.rows('luckybet', { maxX: 0, limit: 1 });
  await force(game, [loss!], 'luckybet');
  expect((await game.spin()).ok).toBe(true);
  const s = await game.waitIdle();
  expect(s.balance).toBeCloseTo(1000 - 1.25, 2);
  await page.locator('#FeatureBuyToggle').click(); // reads DISABLE while the ante is on
  await expect(page.locator('#BetAmountValue')).toHaveText('€1.00');
});

test('free rounds campaign: offer → the rounds play themselves → betIndex null, no charge → summary → normal play', async ({ game, page }) => {
  await boot(game, { frc: 3, frcBet: 0.5 });
  await expect(page.locator('#DialogWindow')).toBeVisible();
  await expect(page.locator('.Dialog__body')).toContainText('3 free rounds');
  await page.screenshot({ path: 'test-results/shots/desktop-frc-offer.png' });
  const start = (await game.state()).balance;
  expect((await game.answer('Play now')).ok).toBe(true);
  await expect(page.locator('#BetAmountValue')).toHaveText('€0.50');
  // No presses from here: each free round starts by itself and the counter counts them down.
  await expect(page.locator('#FreeRoundsCounterValue')).toHaveText('1', { timeout: 120_000 });
  // The last one settles into the campaign summary (Settle waits for the player to read it).
  await expect(page.locator('.Dialog__title')).toHaveText('Free rounds complete', { timeout: 120_000 });
  await page.screenshot({ path: 'test-results/shots/desktop-frc-summary.png' });
  const totalWin = Number((await page.locator('.Dialog__body').innerText()).match(/€([\d.,]+)/)?.[1]?.replace(/,/g, '') ?? '0');
  await page.locator('.Dialog__action').click();
  const end = await game.waitIdle();
  expect(end.freeRounds.active).toBe(false);
  expect(end.balance).toBeCloseTo(start + totalWin, 2); // nothing was charged: only the wins landed
  await expect(page.locator('#BetAmountValue')).toHaveText('€1.00'); // the player's own bet is back
});

test('free rounds per session: a reload after accepting carries on, a decline is not offered again', async ({ game, page }) => {
  // A real launch carries a sessionId, and a reload keeps it. `mock=1` plays it on the mock RGS.
  await boot(game, { frc: 3, frcBet: 0.5, mock: 1, sessionId: 'e2e-frc-accept' });
  await expect(page.locator('.Dialog__body')).toContainText('3 free rounds');
  expect((await game.answer('Play now')).ok).toBe(true);
  await game.waitForState((s) => s.freeRounds.active, { what: 'the campaign to start' });
  await game.reload();
  await expect(page.locator('.Dialog__title')).toHaveText('Free rounds');
  await expect(page.locator('.Dialog__action')).toHaveText(['Continue']); // no second offer
  await page.screenshot({ path: 'test-results/shots/desktop-frc-resume.png' });
  expect((await game.answer('Continue')).ok).toBe(true);
  await game.waitForState((s) => s.freeRounds.active, { what: 'the campaign to go on' });

  await boot(game, { frc: 3, frcBet: 0.5, mock: 1, sessionId: 'e2e-frc-decline' });
  expect((await game.answer('Later')).ok).toBe(true);
  await game.reload();
  await page.waitForTimeout(1500);
  await expect(page.locator('#DialogWindow')).toBeHidden();
  expect((await game.state()).freeRounds.active).toBe(false);
});

test('errors by errorId: 503 shows insufficient funds and refunds the optimistic debit', async ({ game, page }) => {
  await boot(game, { mockError: 503 });
  await game.click('spin');
  await expect(page.locator('#DialogWindow')).toBeVisible();
  const s = await game.waitIdle();
  expect(s.balance).toBe(1000);
});

test('session end: a 501 is terminal (blocking notice with RELOAD, nothing more is sent)', async ({ game, page }) => {
  await boot(game, { mockError: 501 });
  await game.click('spin');
  await expect(page.locator('.Dialog__title')).toHaveText('Session ended');
  await expect(page.locator('#DialogWindow .Dialog__action')).toHaveText('Reload');
});

test('reconnect: a blocking spinner while down, session re-read when back', async ({ game, page }) => {
  await boot(game);
  const { seq } = await game.state();
  await game.mock('simulateReconnect', 1500);
  await expect.poll(() => notices(game, seq), { timeout: 10_000 }).toEqual(['busy:Reconnecting…']);
  await expect(page.locator('#DialogWindow')).toBeHidden({ timeout: 10_000 });
  expect((await game.state()).phase).toBe('idle');
  // the session was read again when the connection came back
  expect((await game.timeline({ since: seq })).events.some((e) => e.type === 'response' && e.method === 'session' && e.ok)).toBe(true);
});

test('platform max win: the win is capped and a blocking modal names the capped amount', async ({ game, page }) => {
  await boot(game, { maxWin: 2 });
  await force(game, [await row(game, { minX: 5 })]);
  expect((await game.spin()).ok).toBe(true);
  await expect(page.locator('.Dialog__title')).toHaveText('Maximum win reached', { timeout: 60_000 });
  await expect(page.locator('.Dialog__body')).toContainText('€2.00');
  expect((await game.answer(0)).ok).toBe(true);
  const s = await game.waitIdle();
  expect(s.lastWin).toBe(2);
  // the audit saw the notice where the TRC wants it: after the presentation, before the round ends
  expect((await game.audit()).results.find((r) => r.id === 'maxwin.blocking-notice')).toMatchObject({ status: 'pass', checked: 1 });
});

test('demo session: currency null → play-money label', async ({ game, page }) => {
  await boot(game, { currency: 'demo' });
  await expect(page.locator('#BalanceValue')).toContainText('DEMO');
  await expect(page.locator('#BetAmountValue')).toContainText('DEMO');
  // At the top of the ladder the longest stake (with DEMO) still fits its box, clear of ▲▼.
  const spill = await page.evaluate(async () => {
    const stepper = (window as any).__GAME__.hud.ui.betStepper;
    stepper.setIndex(stepper.count - 1);
    await document.fonts.ready;
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    const value = document.getElementById('BetAmountValue')!;
    // the readout pops when it changes: measure it at rest
    await Promise.all(value.getAnimations().map((a) => a.finished.catch(() => undefined)));
    const range = document.createRange();
    range.selectNodeContents(value);
    return { text: value.textContent, spill: range.getBoundingClientRect().right - value.parentElement!.getBoundingClientRect().right };
  });
  expect(spill.text).toContain('DEMO');
  expect(spill.spill).toBeLessThanOrEqual(0.5);
  // The currency says it; no pill on the balance label as well.
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#BalanceLabel')!, '::after').content)).toMatch(/^(none|normal)$/);
});

test('mobile portrait layout', async ({ browser, artube }, testInfo) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const game = driverFor(page, artube, testInfo);
  await game.open({ intro: 1 }, { ready: false });
  await introReady(page); // the portrait intro: one card at a time
  await page.screenshot({ path: 'test-results/shots/mobile-intro.png' });
  // A tap during the intro's entrance only finishes the entrance (a slow machine is still in it):
  // tap until the game is in.
  await expect
    .poll(
      async () => {
        const { ready } = await game.state();
        if (!ready) await page.touchscreen.tap(195, 420);
        return ready;
      },
      { timeout: 60_000, intervals: [1500] },
    )
    .toBe(true);
  await expect(page.locator('#PlaceBetBtn')).toBeVisible();
  // The strip's readouts: each label stands centred over its value, BET (wrapped once more) too.
  const offsets = await page.evaluate(() =>
    ['Balance', 'BetAmountStatic', 'WinAmount'].map((id) => {
      const mid = (el: Element | null): number => {
        const r = document.createRange();
        r.selectNodeContents(el!);
        const b = r.getBoundingClientRect();
        return b.left + b.width / 2;
      };
      return Math.abs(mid(document.getElementById(`${id}Label`)) - mid(document.getElementById(`${id}Value`)));
    }),
  );
  for (const off of offsets) expect(off).toBeLessThan(1);
  await page.screenshot({ path: 'test-results/shots/mobile-idle.png' });
  await page.locator('#MainMenuToggle').click();
  await page.screenshot({ path: 'test-results/shots/mobile-menu.png' });
  await ctx.close();
});

/** The intro starts once the Artube loader is gone; its prompt (and clicks) are up 1.5s later. */
async function introReady(page: Page): Promise<void> {
  await expect(page.locator('#loader')).toHaveCount(0, { timeout: 20_000 });
  // The entrance takes 0.7 to 2 s after the loader goes: a click before the prompt is up is ignored.
  await expect.poll(() => page.evaluate(() => (window as any).__SCENE__?.intro?.promptUp === true), { timeout: 10_000 }).toBe(true);
}

test('intro: the info screen comes first, the HUD stays inert, a click after the prompt reveals the game', async ({ game, page }) => {
  await game.open({ intro: 1 }, { ready: false });
  const hud = page.locator('.OpenSlotUiContainer');
  await expect(hud).toHaveJSProperty('inert', true);
  await expect(page.locator('#loader')).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(300);
  await page.mouse.click(640, 400); // before the prompt is up: ignored
  await page.waitForTimeout(600);
  expect((await game.state()).ready).toBe(false);
  // nothing can be played from behind the intro: the bridge refuses as the bar does
  expect((await game.act('spin')).ok).toBe(false);
  await expect.poll(() => page.evaluate(() => (window as any).__SCENE__?.intro?.promptUp === true), { timeout: 10_000 }).toBe(true);
  await page.screenshot({ path: 'test-results/shots/desktop-intro.png' });
  await page.mouse.click(640, 400);
  await game.waitForState((s) => s.ready, { timeout: 15_000, what: 'the game behind the intro' });
  await expect(hud).toHaveJSProperty('inert', false);
  await expect(page.locator('#PlaceBetBtn')).toBeVisible();
});

test("intro: \"Don't show this again\" is remembered", async ({ game, page }) => {
  await game.open({ intro: 1 }, { ready: false });
  await introReady(page);
  // The checkbox sits under the prompt: design (960, 1035) in the 1920×1080 frame → screen at 1280×800.
  const s = Math.min(1280 / 1920, 800 / 1080);
  await page.mouse.click(640, (800 - 1080 * s) / 2 + 1035 * s);
  await page.mouse.click(640, 400);
  await game.waitForState((s) => s.ready, { timeout: 15_000, what: 'the game behind the intro' });
  await page.goto('/?seed=7&latency=40');
  await game.waitReady({ intro: false, timeout: 15_000 }); // no intro, no click
});

