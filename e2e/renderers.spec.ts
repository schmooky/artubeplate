import { mkdirSync } from 'node:fs';
import { expect, test } from '@artubeplate/core/testing/playwright';

// Both example games in browsers with less than WebGL2 (docs/RENDERERS.md). The projects `webgl1`
// and `canvas` of playwright.config.ts launch Chromium with `--disable-webgl2` and with
// `--disable-webgl`: the first test proves the browser is what its project says. Then each game
// boots on that rung of the kit's renderer ladder, plays a winning round and a free spins round
// to its total, and opens its menu. Any console error or page error fails the test.
//
// Canvas 2D draws in software at 30 fps, so the round timings there are the renderer's, not the
// game's: the timeline audit is off on that project and the waits are longer.
//
//   pnpm exec playwright test e2e/renderers.spec.ts
//
// A picture of each moment is kept in out/renderers/ (git ignores it).

const PORT = Number(process.env.E2E_PORT) || 5311;
const SHOTS = 'out/renderers';
const GAMES = [
  { name: 'rush', title: 'Artube Rush', url: `http://localhost:${PORT}/?seed=7&latency=40&intro=0`, win: 'oneWin', free: 'trigger' },
  { name: 'lines', title: 'the lines game', url: `http://localhost:${PORT + 1}/?seed=7&latency=40`, win: 'lineWin', free: 'trigger' },
] as const;

type Rung = 'webgl1' | 'canvas';
const rungOf = (project: string): Rung => (project === 'canvas' ? 'canvas' : 'webgl1');

/** What the browser itself can make, asked on a blank canvas. */
const contexts = (page: import('@playwright/test').Page): Promise<{ webgl2: boolean; webgl: boolean; canvas2d: boolean }> =>
  page.evaluate(() => {
    const has = (kind: string): boolean => {
      try {
        return !!document.createElement('canvas').getContext(kind);
      } catch {
        return false;
      }
    };
    return { webgl2: has('webgl2'), webgl: has('webgl'), canvas2d: has('2d') };
  });

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

for (const g of GAMES) {
  test.describe(g.title, () => {
    // The timeline audit holds a round to times: not on Canvas, where the renderer sets them.
    test.use({ artube: async ({}, use, testInfo) => use({ url: g.url, audit: testInfo.project.name === 'canvas' ? 'off' : 'fail' }) });

    test('boots on the rung the browser has, plays a win and free spins to the total, opens the menu', async ({ game }, testInfo) => {
      const rung = rungOf(testInfo.project.name);
      const slow = rung === 'canvas';
      const shot = (what: string): Promise<unknown> => game.page.screenshot({ path: `${SHOTS}/${rung}-${g.name}-${what}.png` });
      // Warnings do not fail the test: they are counted and said, so a new one is seen.
      const warnings = new Set<string>();
      game.page.on('console', (m) => {
        if (m.type() === 'warning' && !m.text().includes('[vite]')) warnings.add(m.text().slice(0, 160));
      });
      await game.open();

      // The browser is the limited one, and the kit says which rung it took.
      const has = await contexts(game.page);
      expect(has).toEqual({ webgl2: false, webgl: rung === 'webgl1', canvas2d: true });
      const state = await game.state();
      expect(state.idle).toBe(true);
      expect(state.renderer).toEqual({ kind: rung, lowEnd: slow, maxFps: slow ? 30 : null });
      await shot('1-idle');

      // A winning round, with the frames it took.
      await game.setTurbo(1);
      const before = await game.balance();
      await game.page.evaluate(() => {
        const w = window as any;
        w.__ticks = [];
        w.__GAME__.stage.app.ticker.add((t: { elapsedMS: number }) => w.__ticks.push(t.elapsedMS));
      });
      const won = await game.playRound(g.win, { timeout: slow ? 240_000 : 120_000 });
      const ticks = await game.page.evaluate(() => {
        const all: number[] = [...(window as any).__ticks].sort((a, b) => a - b);
        return { count: all.length, avgMs: all.reduce((s, v) => s + v, 0) / Math.max(1, all.length), p95Ms: all[Math.floor(all.length * 0.95)] ?? 0, maxMs: all[all.length - 1] ?? 0 };
      });
      const win = won.round.totalWin!;
      expect(win).toBeGreaterThan(0);
      expect(await game.balance()).toBeCloseTo(before - won.round.stake! + win, 6);
      // The frames the game's ticker drew in that round: about 33 ms apart on Canvas (30 fps), 16.7 elsewhere.
      const line = `${rung} ${g.name}: ${ticks.count} frames in the round, ${ticks.avgMs.toFixed(1)} ms apart on average, p95 ${ticks.p95Ms.toFixed(1)} ms, longest ${ticks.maxMs.toFixed(1)} ms`;
      testInfo.annotations.push({ type: 'frames', description: line });
      console.log(line);
      expect(ticks.count).toBeGreaterThan(10);
      if (slow) expect(ticks.avgMs, 'Canvas is held to 30 fps').toBeGreaterThan(30);
      await shot('2-win');

      // Free spins: the card waits, the spins play, the total waits and is paid.
      const start = await game.balance();
      await game.startRound(g.free);
      await game.waitForState((s) => s.waiting === 'player', { what: 'the free spins card', timeout: slow ? 180_000 : 90_000 });
      // The card takes no press while it comes up.
      await game.page.waitForTimeout(1500);
      await shot('3-card');
      await game.continue();
      await game.waitForState((s) => s.waiting !== 'player', { what: 'the card closing', timeout: slow ? 60_000 : 30_000 });
      await game.waitForState((s) => s.waiting === 'player', { what: 'the total', timeout: 240_000 });
      await game.page.waitForTimeout(1500);
      await shot('4-total');
      const { round } = await game.finishRound({ timeout: 240_000 });
      expect(round.totalWin!).toBeGreaterThan(0);
      expect(await game.balance()).toBeCloseTo(start - round.stake! + round.totalWin!, 6);
      await shot('5-after');

      // The menu opens over the game and closes.
      expect((await game.openMenu()).ok).toBe(true);
      await game.waitForState((s) => s.menuOpen === true, { what: 'the menu', timeout: 30_000 });
      await game.page.waitForTimeout(slow ? 1200 : 700);
      await shot('6-menu');
      expect((await game.menu())?.length ?? 0).toBeGreaterThan(0);
      await game.closeMenu();
      await game.waitForState((s) => s.menuOpen === false && s.idle === true, { what: 'the menu closing', timeout: 30_000 });

      expect(game.errors().map((e) => e.text)).toEqual([]);
      if (warnings.size) console.log(`${rung} ${g.name}: ${warnings.size} console warning(s): ${[...warnings].join(' | ')}`);
    });
  });
}

test.describe('no renderer at all', () => {
  test.use({ artube: { url: GAMES[0].url, audit: 'off' } });

  test('the game says so in its own notice, with no page error', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'canvas', 'one browser is enough: the page takes every context away itself');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    // No canvas of this page gets a context: not WebGL, not 2D.
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto(GAMES[0].url);
    const notice = page.locator('.artubeplate-boot');
    await expect(notice).toBeVisible({ timeout: 60_000 });
    await expect(notice).toContainText('This device cannot draw the game');
    await expect(notice.getByText('RELOAD', { exact: false })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/none-rush-notice.png` });
    expect(errors).toEqual([]);
  });
});
