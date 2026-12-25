import { conformance, expect, test } from '@artubeplate/core/testing/playwright';

// The lines game (create-artubeplate/template-lines) in a browser, on the mock RGS and its sample
// math: it boots on the board the math names, pays a line win, plays free spins to their total,
// gives one step to one press, and meets Artube's checklist. It runs on its own dev server and
// keeps its results in test-results/lines (playwright.config.ts, the project `lines`).
//
// Rounds are asked for by the names the game found in the math (src/game/scenarios.ts).
// The headless rows of the report come from the game played without a browser: run
// `pnpm --filter @artubeplate/core exec vitest run tests/showcase/lines-game.test.ts` first.

const GAME = '/?seed=7&latency=40';
const ROOT = 'packages/create-artubeplate/template-lines';
const KNOWN = 'the texts of the sample math are in English only: translating a math is the work of the studio that brings it';

test.use({ artube: { url: GAME } });

interface View {
  board: string[][];
  winBox: number;
  lines: number;
  overlay: string | null;
  slammed: boolean;
  rest: boolean;
  freeSpins: { played: number; total: number };
}
const view = (page: import('@playwright/test').Page): Promise<View> => page.evaluate(() => (window as any).__GAME__.inspect());

test.describe('the lines game', () => {
  test.afterEach(({ game }) => {
    expect(game.errors().map((e) => e.text)).toEqual([]);
  });

  test('boots on the board of the math, and names the rounds it found in it', async ({ game }) => {
    await game.open();
    const state = await game.state();
    expect(state.idle).toBe(true);
    expect(state.untranslated).toEqual([]);
    const seen = await view(game.page);
    expect([seen.board.length, seen.board[0]!.length]).toEqual([5, 4]);
    expect(seen.rest).toBe(true);
    expect(seen.winBox).toBe(0);
    const names = (await game.scenarios()).filter((s) => s.mode === 'base').map((s) => s.name);
    for (const name of ['dead', 'lineWin', 'wildWin', 'scatterPay', 'trigger']) expect(names).toContain(name);
  });

  test('a line win: the reels stop on the book\'s board, the lines show, the win is paid', async ({ game }) => {
    await game.open();
    const before = await game.balance();
    let lines = 0;
    const played = await game.playRound('lineWin', {
      onEvent: async (e) => {
        if (e.type === 'step' && e.kind === 'wins' && e.edge === 'end') lines = Math.max(lines, (await view(game.page)).lines);
      },
    });
    expect(played.round.steps.map((s) => s.kind)).toEqual(['reels', 'wins']);
    const win = played.round.totalWin!;
    expect(win).toBeGreaterThan(0);
    const seen = await view(game.page);
    expect(seen.winBox).toBeCloseTo(win, 6);
    expect(await game.balance()).toBeCloseTo(before - played.round.stake! + win, 6);
    expect((await game.state()).lastWin).toBeCloseTo(win, 6);
    expect(played.audit.ok).toBe(true);
  });

  test('free spins: the card waits, every spin is counted, the total waits and is paid', async ({ game }) => {
    await game.open();
    await game.setTurbo(1);
    const before = await game.balance();
    await game.startRound('trigger');
    await game.waitForState((s) => s.waiting === 'player', { what: 'the free spins card' });
    expect((await view(game.page)).overlay).toBe('free-spins-card');
    // It waits: nothing moves on until the player presses.
    await game.page.waitForTimeout(1500);
    expect((await game.state()).waiting).toBe('player');
    await game.continue();
    await game.waitForState((s) => s.waiting !== 'player', { what: 'the card closing' });
    await game.waitForState((s) => s.waiting === 'player', { what: 'the total', timeout: 120_000 });
    const total = await view(game.page);
    expect(total.overlay).toBe('total');
    expect(total.freeSpins.played).toBe(total.freeSpins.total);
    expect(total.freeSpins.total).toBeGreaterThan(0);
    await game.continue();
    const { round } = await game.finishRound();
    expect(round.steps.filter((s) => s.kind === 'spin').length).toBe(total.freeSpins.total);
    expect(round.steps.find((s) => s.data?.about === 'total-win')?.data?.amount).toBeCloseTo(round.totalWin!, 6);
    expect(await game.balance()).toBeCloseTo(before - round.stake! + round.totalWin!, 6);
    expect((await view(game.page)).overlay).toBeNull();
  });

  test('one press skips one step: the reels slam, the wins still play', async ({ game }) => {
    await game.open();
    const calm = await game.playRound('lineWin');
    let pressed = false;
    const hurried = await game.playRound('lineWin', {
      onEvent: async (e) => {
        if (pressed || e.type !== 'step' || e.kind !== 'reels' || e.edge !== 'start') return;
        pressed = true;
        await game.skip();
      },
    });
    const span = (round: typeof calm.round, kind: string): number => {
      const step = round.steps.find((s) => s.kind === kind)!;
      return step.end! - step.start;
    };
    expect(pressed).toBe(true);
    expect(hurried.round.skips.length).toBe(1);
    expect(span(hurried.round, 'reels')).toBeLessThan(span(calm.round, 'reels') * 0.7);
    // The press took the reels only: the wins ran their own length.
    expect(span(hurried.round, 'wins')).toBeGreaterThan(span(calm.round, 'wins') * 0.7);
    expect((await view(game.page)).winBox).toBeCloseTo(hurried.round.totalWin!, 6);
    expect(hurried.audit.ok).toBe(true);
  });
});

// The kit's conformance suites, and at the end the 68 rows of Artube's checklist with what this
// run found for each (test-results/lines/trc/report.txt).
conformance({
  root: ROOT,
  headless: 'packages/core/node_modules/.artubeplate/trc-headless-lines.json',
  // The sample math writes its symbol names and its rules in English, and the game claims the
  // kit's 27 languages. A studio translates its math's texts under their `math.*` keys in
  // src/locales, or cuts LANGUAGES in src/words.ts (docs/LANGUAGES.md). Until then these two fail.
  known: { 48: KNOWN, 67: KNOWN },
  soakRounds: 20,
});
