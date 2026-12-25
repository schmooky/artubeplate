import { test as base, expect, type Page } from '@playwright/test';
import { GAME } from './helpers';
import { interpretBook, type Board, type Cell, type SpinModel } from '../packages/create-artubeplate/template/src/game/model';

// Artube Rush, the showcase game, on the mock RGS: what this game adds to the kit's round. Cascades
// on a multiplier trail, framed symbols that turn Wild, free spins with a card, retriggers and a
// total, the bought feature, the top win, the scatter tease, skips at every moment, and the two
// layouts with a rotation between them.
//
// Rounds are asked for by name (the template's src/game/scenarios.ts) through `__GAME__.force`.
// The book of the forced row is folded here by the game's own `interpretBook`, so a test knows
// every board, win and free spin the player is about to see and can hold the screen to it.
// `__GAME__.inspect()` says what is on screen; a recorder in the page notes each change of it,
// frame by frame, so nothing that lasts a few frames is missed.
//
// Every round ends in `paid`: the win is the row's, the win box and the HUD show it, and the
// balance moved by the win less the stake. Every test fails on a console error.

/** The numbers of the game the tests hold the screen to (the math's `settings.config`). */
const FACTS = {
  trail: { base: [1, 2, 3, 5], free: [2, 4, 6, 10] },
  /** Scatters to free spins. */
  awards: { 4: 10, 5: 12, 6: 14 } as Record<number, number>,
  /** The top win, in bets. */
  cap: 5000,
} as const;

interface View {
  phase: string;
  balance: number;
  bet: number;
  lastWin: number;
  spinning: boolean;
  mode: 'base' | 'free';
  layout: 'upright' | 'wide';
  cascade: number;
  trailStep: number;
  freeSpins: { played: number; total: number; left: number };
  overlay: null | 'free-spins-card' | 'slab' | 'total' | 'big-win';
  overlayWaiting: boolean;
  rest: boolean;
  tease: boolean;
  slammed: boolean;
  moving: boolean;
  board: string[][];
  winBox: number;
}

/** One change of what is on screen, as the recorder in the page noted it. */
interface Frame {
  /** Milliseconds on the page's clock. */
  t: number;
  phase: string;
  mode: 'base' | 'free';
  layout: 'upright' | 'wide';
  cascade: number;
  trailStep: number;
  overlay: View['overlay'];
  waiting: boolean;
  tease: boolean;
  slammed: boolean;
  moving: boolean;
  played: number;
  total: number;
  winBox: number;
  balance: number;
  /** The board as text: rows joined by commas, reels by bars. */
  board: string;
}

interface Armed {
  /** Rows of the math that match the name, and the one armed. */
  count: number;
  row: number;
  /** What the row pays, in bets. */
  x: number;
  model: SpinModel;
}

const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('pageerror', (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, 'console errors and page errors').toEqual([]);
    },
    { auto: true },
  ],
});

const view = (page: Page): Promise<View> => page.evaluate(() => (window as any).__GAME__.inspect());
const euro = (n: number): string => `€${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const text = (b: Board): string => b.map((col) => col.join(',')).join('|');
const SPEEDS = ['normal', 'turbo', 'super'] as const;
type Speed = (typeof SPEEDS)[number];

/** The speed of the rounds from the next spin on. */
const setSpeed = (page: Page, speed: Speed): Promise<void> =>
  page.evaluate((level) => (window as any).__GAME__.hud.ui.speeds.forEach((s: any, i: number) => s.set(i === level - 1)), SPEEDS.indexOf(speed));

async function open(page: Page, o: { query?: string; speed?: Speed } = {}): Promise<void> {
  await page.goto(`/?seed=7&latency=40&intro=0${o.query ?? ''}`);
  await expect.poll(async () => page.evaluate(() => (window as any).__GAME__?.inspect().phase), { timeout: 30_000 }).toBe('idle');
  await setSpeed(page, o.speed ?? 'turbo');
}

/** Wait, frame by frame, until what is on screen satisfies `pred` (a function with no closure). */
function until<A = undefined>(page: Page, pred: (i: View, arg: A) => boolean, arg?: A, timeout = 60_000): Promise<unknown> {
  return page.waitForFunction(([src, a]) => new Function('a', `return (${src})(window.__GAME__.inspect(), a)`)(a), [pred.toString(), arg] as const, { timeout, polling: 'raf' });
}

/** Arm the named round, and fold its book as the game will. */
async function arm(page: Page, name: string, mode: 'base' | 'buyfs' = 'base'): Promise<Armed> {
  const armed = await page.evaluate(
    async ([name, mode]) => {
      const game = (window as any).__GAME__;
      const count: number = await game.force(name, mode);
      const { row } = game.network.forced[game.network.forced.length - 1];
      let at = 0;
      let mult = 0;
      let book = '';
      await game.network.rowsWhere(mode, (m: number, b: string) => {
        if (at++ === row) [mult, book] = [m, b];
        return false;
      });
      return { count, row, mult, book };
    },
    [name, mode] as const,
  );
  expect(armed.count, `rows of the math named ${mode}/${name}`).toBeGreaterThan(0);
  const x = armed.mult / 100;
  return { count: armed.count, row: armed.row, x, model: interpretBook(JSON.parse(armed.book), { totalWin: x, multiplier: x } as never) };
}

/** Note every change of what is on screen from now on. */
async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as any;
    cancelAnimationFrame(w.__recorder);
    w.__frames = [];
    w.__peak = 0;
    w.__seq = w.__GAME__.testing.timeline().events.at(-1)?.seq ?? 0;
    let last = '';
    const tick = (): void => {
      const i = w.__GAME__.inspect();
      const now = { phase: i.phase, mode: i.mode, layout: i.layout, cascade: i.cascade, trailStep: i.trailStep, overlay: i.overlay, waiting: i.overlayWaiting, tease: i.tease, slammed: i.slammed, moving: i.moving, played: i.freeSpins.played, total: i.freeSpins.total };
      const key = JSON.stringify(now);
      w.__peak = Math.max(w.__peak, i.winBox);
      if (key !== last) {
        last = key;
        w.__frames.push({ t: performance.now(), ...now, winBox: i.winBox, balance: i.balance, board: i.board.map((col: string[]) => col.join(',')).join('|') });
      }
      w.__recorder = requestAnimationFrame(tick);
    };
    tick();
  });
}
const frames = (page: Page): Promise<Frame[]> => page.evaluate(() => (window as any).__frames);
/** The highest amount the win box showed since `record`. */
const peak = (page: Page): Promise<number> => page.evaluate(() => (window as any).__peak);

/** Press the spin button and wait for the round to be under way. */
async function spin(page: Page): Promise<void> {
  await page.locator('#PlaceBetBtn').click();
  await until(page, (i) => i.phase !== 'idle');
}
async function buy(page: Page): Promise<void> {
  expect(await page.evaluate((mode) => (window as any).__GAME__.requestBuy(mode), GAME.buy.mode)).toBe(true);
  await until(page, (i) => i.phase !== 'idle');
}

/** A click on the game, over the board. */
async function tapGame(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  await page.mouse.click(width / 2, height * 0.35);
}

/** Click away the card that waits, and wait until it has left. */
async function dismiss(page: Page): Promise<void> {
  await tapGame(page);
  await until(page, (i) => !i.overlayWaiting, undefined, 10_000);
}

/** Let the round in play run to its end; a card that waits for the player is clicked away. */
async function playOut(page: Page, timeout = 100_000): Promise<View> {
  const end = Date.now() + timeout;
  for (;;) {
    const i = await view(page);
    if (i.phase === 'idle' && i.rest && !i.spinning) return i;
    if (Date.now() > end) throw new Error(`the round did not end: ${JSON.stringify({ ...i, board: undefined })}`);
    if (i.overlayWaiting) await dismiss(page);
    else await page.waitForTimeout(80);
  }
}

/**
 * The money of a finished round: the win is what the row pays, the win box and the HUD show it,
 * and the balance moved by the win less the stake.
 */
async function paid(page: Page, round: Armed, before: View, stake = before.bet): Promise<View> {
  const end = await view(page);
  expect(end.phase).toBe('idle');
  expect(end.rest, 'every symbol is a still block').toBe(true);
  expect(end.lastWin, 'the win is the row of the math').toBeCloseTo(round.x * before.bet, 2);
  expect(end.winBox, 'the win box shows the win').toBeCloseTo(end.lastWin, 2);
  await expect(page.locator('#WinAmountValue'), 'the HUD shows the win').toHaveText(euro(end.lastWin));
  expect(end.balance, 'the balance moved by the win less the stake').toBeCloseTo(before.balance - stake + end.lastWin, 2);
  return end;
}

/** The first frame of each cascade of a round with no free spins: the wins have just come up. */
const cascadesShown = (all: Frame[]): Frame[] => all.filter((f, n) => f.cascade > 0 && f.cascade !== all[n - 1]?.cascade);

/** The stretches the cards were up, in order: name, and how long on the page's clock. */
function cards(all: Frame[]): Array<{ name: string; ms: number }> {
  const out: Array<{ name: string; ms: number; from: number }> = [];
  all.forEach((f, n) => {
    const prev = all[n - 1]?.overlay ?? null;
    if (f.overlay && f.overlay !== prev) out.push({ name: f.overlay, ms: 0, from: f.t });
    if (prev && f.overlay !== prev) out[out.length - 1]!.ms = f.t - out[out.length - 1]!.from;
  });
  return out.map(({ name, ms }) => ({ name, ms }));
}

test.describe('cascades', () => {
  test('a cascade chain climbs the multiplier trail to its last step', async ({ page }) => {
    await open(page);
    const round = await arm(page, 'trailTop');
    const book = round.model.base.cascades;
    // The book: four cascades or more, paid at x1, x2, x3, then x5.
    expect(book.length).toBeGreaterThanOrEqual(4);
    expect(book.map((c) => c.multiplier)).toEqual(book.map((c) => FACTS.trail.base[Math.min(c.index, 4) - 1]));
    const before = await view(page);
    expect(before.trailStep).toBe(1);
    await record(page);
    await spin(page);
    await playOut(page);
    // The screen: every cascade once and in order, each on the board the book says, with the
    // trail on the step it is paid at.
    const shown = cascadesShown(await frames(page));
    expect(shown.map((f) => f.cascade)).toEqual(book.map((c) => c.index));
    expect(shown.map((f) => f.trailStep)).toEqual(book.map((c) => c.step));
    expect(shown.map((f) => f.board)).toEqual(book.map((c) => text(c.board)));
    expect(Math.max(...shown.map((f) => f.trailStep))).toBe(4);
    // The win box counts the round up and never past what it pays.
    expect(await peak(page)).toBeCloseTo(round.x * before.bet, 2);
    const end = await paid(page, round, before);
    expect(text(end.board)).toBe(text(round.model.base.finalBoard));
  });

  test('a framed symbol in a win turns Wild where it stands, and that Wild wins in a later cascade', async ({ page }) => {
    await open(page);
    const round = await arm(page, 'framedToWild');
    const book = round.model.base.cascades;
    // The book: the first cascade with a framed winner, and the cascade its Wild wins in.
    const from = book.findIndex((c) => c.toWild.length > 0);
    expect(from).toBeGreaterThanOrEqual(0);
    let wilds: Cell[] = [];
    let wonAt = -1;
    for (let n = from; n < book.length && wonAt < 0; n++) {
      const c = book[n]!;
      if (wilds.some((w) => c.wins.some((win) => win.cells.some((p) => p.reel === w.reel && p.row === w.row)))) wonAt = n;
      // The Wilds so far, where the fall leaves them: turned here, then down with their column.
      wilds = [...wilds, ...c.toWild].map((w) => ({ reel: w.reel, row: c.falls.find((f) => f.reel === w.reel && f.from === w.row)?.to ?? w.row }));
      if (wonAt < 0) for (const w of wilds) expect(c.after[w.reel]![w.row], 'the book keeps the Wild on the board').toBe('W');
    }
    expect(wonAt, 'a later cascade pays with the turned Wild').toBeGreaterThan(from);
    const turned = book[from]!.toWild[0]!;
    expect(book[from]!.board[turned.reel]![turned.row]).not.toBe('W');

    const before = await view(page);
    await record(page);
    await spin(page);
    await playOut(page);
    // The screen shows the book's board at every cascade: the framed symbol first, then the Wild
    // where the fall put it, then the win it takes part in.
    const shown = cascadesShown(await frames(page));
    expect(shown.map((f) => f.board)).toEqual(book.map((c) => text(c.board)));
    const cell = (f: Frame, c: Cell): string => f.board.split('|')[c.reel]!.split(',')[c.row]!;
    expect(cell(shown[from]!, turned)).not.toBe('W');
    const landed = { reel: turned.reel, row: book[from]!.falls.find((f) => f.reel === turned.reel && f.from === turned.row)?.to ?? turned.row };
    expect(cell(shown[from + 1]!, landed)).toBe('W');
    await paid(page, round, before);
  });
});

test.describe('free spins', () => {
  test('four scatters start the free spins: the card states the award and waits, every spin is played', async ({ page }) => {
    await open(page);
    const round = await arm(page, 'trigger');
    const free = round.model.free!;
    expect(free.count).toBeGreaterThanOrEqual(4);
    expect(free.totalSpins).toBe(FACTS.awards[free.count]);
    expect(free.spins.length).toBe(free.totalSpins); // no retrigger in this round
    const before = await view(page);
    await record(page);
    await spin(page);
    // The card is up with the award on the counter, and it waits for the player.
    await until(page, (i) => i.overlay === 'free-spins-card' && i.overlayWaiting);
    await page.waitForTimeout(1500);
    const card = await view(page);
    expect(card).toMatchObject({ overlay: GAME.cards.freeSpins, overlayWaiting: true, mode: 'free', phase: 'present-free' });
    expect(card.freeSpins).toEqual({ played: 0, total: free.totalSpins, left: free.totalSpins });
    expect(card.board.flat().filter((s) => s === 'S').length, 'the scatters that started it are on the board').toBe(free.count);
    expect(card.balance, 'only the stake has moved').toBeCloseTo(before.balance - before.bet, 2);
    // The bar is the feature's: no spin button, the spins left on the counter.
    await expect(page.locator('.OpenSlotUiContainer')).toHaveAttribute('data-state', /^featurePlay/);
    await expect(page.locator('#PlaceBetBtn')).toBeHidden();
    await dismiss(page);
    await playOut(page);
    const all = await frames(page);
    // Every free spin, once and in order, against a total that never moved.
    const played = all.filter((f, n) => f.played !== all[n - 1]?.played && f.played > 0).map((f) => f.played);
    expect(played).toEqual(free.spins.map((s) => s.index));
    expect(new Set(all.filter((f) => f.total > 0).map((f) => f.total))).toEqual(new Set([free.totalSpins]));
    expect(cards(all).map((c) => c.name)).toEqual([GAME.cards.freeSpins, GAME.cards.total]);
    // In the free spins the trail is the second one: it starts again at every spin.
    expect(free.spins.flatMap((s) => s.cascades).map((c) => c.multiplier)).toEqual(free.spins.flatMap((s) => s.cascades).map((c) => FACTS.trail.free[c.step - 1]));
    const end = await paid(page, round, before);
    expect(end).toMatchObject({ mode: 'base', overlay: null });
    expect(end.freeSpins.total).toBe(0);
    await expect(page.locator('.OpenSlotUiContainer')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('#PlaceBetBtn')).toBeVisible();
  });

  test('a retrigger adds its spins to the counter and says so', async ({ page }) => {
    await open(page, { speed: 'super' });
    const round = await arm(page, 'retrigger', 'buyfs');
    const free = round.model.free!;
    const again = free.spins.filter((s) => s.retrigger);
    expect(again.length).toBeGreaterThan(0);
    const before = await view(page);
    await record(page);
    await buy(page);
    await playOut(page, 150_000);
    const all = await frames(page);
    // The total on the counter steps up by each retrigger, at the spin it landed on.
    const totals = all.filter((f, n) => f.total > 0 && f.total !== all[n - 1]?.total);
    expect(totals.map((f) => f.total)).toEqual([free.totalSpins, ...again.map((s) => s.spinsTotal)]);
    expect(totals.slice(1).map((f) => f.played)).toEqual(again.map((s) => s.index));
    // Each retrigger has its card, between the free spins card and the total.
    expect(cards(all).map((c) => c.name)).toEqual([GAME.cards.freeSpins, ...again.map(() => 'slab'), GAME.cards.total]);
    // Every spin the book holds was played, the added ones too.
    expect(Math.max(...all.map((f) => f.played))).toBe(free.spins.length);
    expect(free.spins.length).toBe(free.spins[free.spins.length - 1]!.spinsTotal);
    await paid(page, round, before, before.bet * GAME.buy.price);
  });

  test('the total screen waits with the round unpaid, and a click pays it', async ({ page }) => {
    await open(page, { speed: 'super' });
    const round = await arm(page, 'fsSmall', 'buyfs');
    const before = await view(page);
    const stake = before.bet * GAME.buy.price;
    await buy(page);
    await until(page, (i) => i.overlay === 'free-spins-card' && i.overlayWaiting);
    await dismiss(page);
    await until(page, (i) => i.overlay === 'total' && i.overlayWaiting, undefined, 150_000);
    await page.waitForTimeout(2000);
    const total = await view(page);
    // It is still there, the round is not over, and the win is not in the balance yet.
    expect(total).toMatchObject({ overlay: GAME.cards.total, overlayWaiting: true, phase: 'present-free', mode: 'free' });
    expect(total.freeSpins.played).toBe(round.model.free!.spins.length);
    expect(total.winBox, 'the win box holds what the round paid').toBeCloseTo(round.x * before.bet, 2);
    expect(total.balance).toBeCloseTo(before.balance - stake, 2);
    await dismiss(page);
    await playOut(page);
    await paid(page, round, before, stake);
  });

  test('the bought feature through the HUD: the sheet, the confirm, and the price charged at once', async ({ page }) => {
    await open(page);
    const round = await arm(page, 'trigger', 'buyfs');
    const before = await view(page);
    const price = before.bet * GAME.buy.price;
    await page.locator('#FeatureBuyToggle').click();
    const offer = page.locator(`[data-feature-buy-id-cta="${GAME.buy.mode}"]`);
    await expect(offer).toBeVisible();
    await expect(page.locator('#FeatureBuyWindow')).toContainText(euro(price));
    await offer.click();
    await expect(page.locator('#FeatureBuyConfirmBody')).toBeVisible();
    await expect(page.locator('#FeatureBuyConfirmBody')).toContainText(euro(price));
    expect((await view(page)).balance, 'nothing is charged before the confirm').toBe(before.balance);
    await page.locator('#FeatureBuyConfirmButton').click();
    // The round opens on the scatters and goes straight to the free spins card.
    await until(page, (i) => i.overlay === 'free-spins-card' && i.overlayWaiting);
    const card = await view(page);
    expect(card.balance, 'the price is charged as the round starts').toBeCloseTo(before.balance - price, 2);
    expect(card.board.flat().filter((s) => s === 'S').length).toBe(round.model.free!.count);
    await playOut(page);
    await paid(page, round, before, price);
  });

  test('a round that reaches the top win stops there, with free spins left unplayed', async ({ page }) => {
    await open(page);
    const round = await arm(page, 'cap');
    expect(round.x).toBe(FACTS.cap);
    expect(round.model).toMatchObject({ capped: true, capAmount: FACTS.cap });
    const free = round.model.free!;
    const last = free.spins[free.spins.length - 1]!;
    expect(last.spinsLeft, 'the book ends with spins still on the counter').toBeGreaterThan(0);
    expect(last.cascades[last.cascades.length - 1]!.refilled, 'nothing falls after the win that reached the cap').toBe(false);
    const before = await view(page);
    await record(page);
    await spin(page);
    await playOut(page, 150_000);
    const all = await frames(page);
    // The top win card, then the total; the counter stopped short of its total.
    expect(cards(all).map((c) => c.name).slice(-2)).toEqual(['slab', GAME.cards.total]);
    const top = all.find((f) => f.overlay === 'slab' && f.played === last.index)!;
    expect(top, 'the top win card comes up on the spin that reached the cap').toBeTruthy();
    expect(top.played).toBeLessThan(top.total);
    expect(Math.max(...all.map((f) => f.played))).toBe(last.index);
    // No counter ever read more than the round pays.
    expect(await peak(page)).toBeCloseTo(FACTS.cap * before.bet, 2);
    const end = await paid(page, round, before);
    expect(end.lastWin).toBe(FACTS.cap * before.bet);
  });
});

test.describe('the scatter tease', () => {
  test('three scatters by reel 4: the last reels tease at normal speed, and no free spins start', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'tease');
    expect(round.model.free).toBeNull();
    const scatters = round.model.base.board.map((col, reel) => (col.includes('S') ? reel : -1)).filter((reel) => reel >= 0);
    expect(scatters.length).toBe(3);
    expect(scatters[2]).toBeLessThanOrEqual(3);
    const before = await view(page);
    await record(page);
    await spin(page);
    await playOut(page);
    const all = await frames(page);
    const teased = all.filter((f) => f.tease);
    expect(teased.length, 'the reels teased').toBeGreaterThan(0);
    expect(teased.every((f) => f.moving && f.phase === 'present' && f.cascade === 0), 'only while the reels were still turning').toBe(true);
    expect(all.some((f) => f.overlay !== null || f.mode === 'free')).toBe(false);
    await paid(page, round, before);
  });

  test('the same round in turbo: no tease', async ({ page }) => {
    await open(page, { speed: 'turbo' });
    const round = await arm(page, 'tease');
    const before = await view(page);
    await record(page);
    await spin(page);
    await playOut(page);
    expect((await frames(page)).some((f) => f.tease)).toBe(false);
    await paid(page, round, before);
  });
});

/** The steps played since `record()`, in order: how long each took, and whether a press landed in it. */
async function stepsPlayed(page: Page): Promise<Array<{ kind: string; ms: number; pressed: boolean }>> {
  return page.evaluate(() => {
    const w = window as any;
    const open = new Map<number, { kind: string; t: number; pressed: boolean }>();
    const out: Array<{ kind: string; ms: number; pressed: boolean }> = [];
    for (const e of w.__GAME__.testing.timeline().events) {
      if (e.seq <= w.__seq) continue;
      if (e.type === 'turbo' && e.what === 'skip') for (const s of open.values()) s.pressed = true;
      if (e.type !== 'step') continue;
      if (e.edge === 'start') open.set(e.id, { kind: e.kind, t: e.t, pressed: false });
      else if (open.has(e.id)) {
        const s = open.get(e.id)!;
        open.delete(e.id);
        out.push({ kind: s.kind, ms: e.t - s.t, pressed: s.pressed });
      }
    }
    return out;
  });
}

// A win show at normal speed takes about 1.6 s; hurried it is over in about 0.1 s.
const OWN_PACE_MS = 1000;

test.describe('skips', () => {
  // Normal speed: there is time to press in the middle of each part.
  test('one press ends one step: the reels land at once, and every win after them takes its time', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'chain3');
    const before = await view(page);
    await record(page);
    await spin(page);
    await until(page, (i) => i.phase === 'present' && i.moving);
    await page.locator('#StopBtn').click();
    await playOut(page);
    const steps = await stepsPlayed(page);
    expect(steps.find((s) => s.kind === 'reels'), 'the press landed in the reels').toMatchObject({ pressed: true });
    const wins = steps.filter((s) => s.kind === 'wins');
    expect(wins.length).toBeGreaterThanOrEqual(3);
    for (const win of wins) {
      expect(win.pressed).toBe(false);
      expect(win.ms, 'a win after the press plays at its own pace').toBeGreaterThan(OWN_PACE_MS);
    }
    const end = await paid(page, round, before);
    expect(text(end.board)).toBe(text(round.model.base.finalBoard));
  });

  test('the spin button during the first spin: the reels land at once, on the same board', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'tease'); // the longest spin there is: its last reels would tease
    const before = await view(page);
    await record(page);
    await spin(page);
    await until(page, (i) => i.phase === 'present' && i.moving);
    await page.locator('#StopBtn').click();
    await playOut(page);
    const all = await frames(page);
    expect(all.some((f) => f.slammed)).toBe(true);
    expect(all.some((f) => f.tease), 'a slammed spin does not tease').toBe(false);
    const end = await paid(page, round, before);
    expect(text(end.board)).toBe(text(round.model.base.finalBoard));
  });

  test('Space during a fall: the refill lands, the cascades left play out, same win', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'trailTop');
    const book = round.model.base.cascades;
    const before = await view(page);
    await record(page);
    await spin(page);
    await until(page, (i) => i.cascade === 1 && i.moving);
    await page.keyboard.press('Space');
    await playOut(page);
    const all = await frames(page);
    // The fall lands in the frame of the slam, and the next cascade is up by the frame after.
    expect(all.find((f) => f.slammed)!.cascade).toBeLessThanOrEqual(2);
    // Skipped or not, every cascade still shows, on the book's board.
    const shown = cascadesShown(all);
    expect(shown.map((f) => f.cascade)).toEqual(book.map((c) => c.index));
    expect(shown.map((f) => f.board)).toEqual(book.map((c) => text(c.board)));
    const end = await paid(page, round, before);
    expect(text(end.board)).toBe(text(round.model.base.finalBoard));
  });

  test('a press on the spin button during the win count: the count lands, same win', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'chain3');
    const before = await view(page);
    await record(page);
    await spin(page);
    // The first cascade's wins are up and the bar is counting.
    await until(page, (i) => i.cascade === 1 && !i.moving && i.winBox > 0);
    const box = (await page.locator('#StopBtn').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await playOut(page);
    const all = await frames(page);
    expect(all.find((f) => f.slammed)).toMatchObject({ cascade: 1, moving: false });
    expect(cascadesShown(all).map((f) => f.cascade)).toEqual(round.model.base.cascades.map((c) => c.index));
    // The press ended the first win's show and nothing after it.
    const wins = (await stepsPlayed(page)).filter((s) => s.kind === 'wins');
    expect(wins[0]).toMatchObject({ pressed: true });
    for (const win of wins.slice(1)) expect(win.ms, 'the next win plays at its own pace').toBeGreaterThan(OWN_PACE_MS);
    const end = await paid(page, round, before);
    expect(text(end.board)).toBe(text(round.model.base.finalBoard));
  });

  test('a click on the free spins card as it arrives only lands it; the next click starts the spins', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'fsSmall', 'buyfs');
    const before = await view(page);
    await buy(page);
    await until(page, (i) => i.overlay === 'free-spins-card');
    expect((await view(page)).overlayWaiting, 'the card is still arriving').toBe(false);
    await tapGame(page);
    await until(page, (i) => i.overlayWaiting, undefined, 5_000);
    await page.waitForTimeout(800);
    expect(await view(page)).toMatchObject({ overlay: GAME.cards.freeSpins, overlayWaiting: true });
    expect((await view(page)).freeSpins.played, 'no spin has started').toBe(0);
    await dismiss(page);
    await until(page, (i) => i.freeSpins.played === 1);
    await setSpeed(page, 'super'); // from the next free spin on
    await playOut(page, 150_000);
    await paid(page, round, before, before.bet * GAME.buy.price);
  });

  test('a tap on the game in the free spins ends the step in play, and the next spin starts clean', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'fsSmall', 'buyfs');
    const free = round.model.free!;
    const before = await view(page);
    await record(page);
    await buy(page);
    await until(page, (i) => i.overlay === 'free-spins-card' && i.overlayWaiting);
    await dismiss(page);
    await until(page, (i) => i.overlay === null && i.freeSpins.played === 1 && i.moving);
    await tapGame(page);
    await until(page, (i) => i.freeSpins.played === 2);
    await setSpeed(page, 'super');
    await playOut(page, 150_000);
    const all = await frames(page);
    expect(all.some((f) => f.played === 1 && f.slammed)).toBe(true);
    expect(all.some((f) => f.played === 2 && f.slammed), 'the next spin starts clean').toBe(false);
    expect(Math.max(...all.map((f) => f.played))).toBe(free.spins.length);
    await paid(page, round, before, before.bet * GAME.buy.price);
  });

  test('clicks on the retrigger card send it away early', async ({ page }) => {
    await open(page, { speed: 'normal' });
    const round = await arm(page, 'retrigger', 'buyfs');
    const before = await view(page);
    await record(page);
    await buy(page);
    await until(page, (i) => i.overlay === 'free-spins-card' && i.overlayWaiting);
    await dismiss(page);
    await until(page, (i) => i.overlay === 'slab', undefined, 120_000);
    // A click as the card comes up only lands it; the next one, a gesture later, sends it away.
    await tapGame(page);
    await page.waitForTimeout(350);
    if ((await view(page)).overlay === 'slab') await tapGame(page);
    await until(page, (i) => i.overlay !== 'slab', undefined, 10_000);
    await setSpeed(page, 'super');
    await playOut(page, 150_000);
    // Left alone the card holds for 1.1 s between its way in and its way out.
    const slab = cards(await frames(page)).find((c) => c.name === 'slab')!;
    expect(slab.ms).toBeLessThan(1100);
    await paid(page, round, before, before.bet * GAME.buy.price);
  });

  test('a click on the total while it counts only lands the count; the next click pays the round', async ({ page }) => {
    await open(page, { speed: 'super' });
    const round = await arm(page, 'fsSmall', 'buyfs');
    const before = await view(page);
    const stake = before.bet * GAME.buy.price;
    await buy(page);
    await until(page, (i) => i.overlay === 'free-spins-card' && i.overlayWaiting);
    await dismiss(page);
    // The last free spin at normal speed, so the total counts at normal speed too.
    await until(page, (i, last) => i.freeSpins.played === last - 1, round.model.free!.spins.length, 150_000);
    await setSpeed(page, 'normal');
    await until(page, (i) => i.overlay === 'total', undefined, 60_000);
    expect((await view(page)).overlayWaiting, 'the total is still counting').toBe(false);
    await tapGame(page);
    await until(page, (i) => i.overlayWaiting, undefined, 5_000);
    await page.waitForTimeout(800);
    const total = await view(page);
    expect(total).toMatchObject({ overlay: GAME.cards.total, overlayWaiting: true, phase: 'present-free' });
    expect(total.balance, 'not paid yet').toBeCloseTo(before.balance - stake, 2);
    await dismiss(page);
    await playOut(page);
    await paid(page, round, before, stake);
  });

  test('clicks on the big win card end it early, and the win is the same', async ({ page }) => {
    await open(page, { speed: 'turbo' });
    const round = await arm(page, 'bigWin');
    const before = await view(page);
    await record(page);
    await spin(page);
    // The card at normal speed (a speed counts from the next spin, and the card reads it live).
    await until(page, (i) => i.overlay === 'big-win', undefined, 90_000);
    await tapGame(page); // the count jumps to its end
    await page.waitForTimeout(350);
    await tapGame(page); // and the card leaves
    await playOut(page);
    const card = cards(await frames(page)).find((c) => c.name === 'big-win')!;
    expect(card.ms).toBeLessThan(1500);
    await paid(page, round, before);
  });
});

test.describe('the two layouts', () => {
  test('a desktop window shows the upright column in the middle, and a round plays in it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    expect((await view(page)).layout).toBe('upright');
    await expect(page.locator('.ap-portrait')).toHaveAttribute('data-mode', 'column');
    await expect(page.locator('.ap-portrait__turn')).toBeHidden();
    const boxes = await page.evaluate(() => {
      const rect = (sel: string): { left: number; right: number; width: number; height: number } => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return { left: r.left, right: r.right, width: r.width, height: r.height };
      };
      return { column: rect('.ap-portrait__column'), canvas: rect('#scene canvas'), button: rect('#PlaceBetBtn') };
    });
    // 9:16 at the window's full height, centred; the canvas and the bar are inside it.
    expect(boxes.column.height).toBe(900);
    expect(boxes.column.width).toBeCloseTo((900 * 9) / 16, 0);
    expect(boxes.column.left + boxes.column.width / 2).toBeCloseTo(720, 0);
    expect(boxes.canvas.width).toBeCloseTo(boxes.column.width, 0);
    expect(boxes.button.left).toBeGreaterThanOrEqual(boxes.column.left);
    expect(boxes.button.right).toBeLessThanOrEqual(boxes.column.right);
    const round = await arm(page, 'oneWin');
    const before = await view(page);
    await spin(page);
    await playOut(page);
    await paid(page, round, before);
  });

  test('with ?orientation=any a wide window gets the wide layout, and an upright one the column', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { query: '&orientation=any' });
    expect((await view(page)).layout).toBe('wide');
    await expect(page.locator('.ap-portrait')).toHaveCount(0);
    expect(await page.locator('#scene canvas').evaluate((c) => c.getBoundingClientRect().width)).toBe(1440);
    const round = await arm(page, 'chain3');
    const before = await view(page);
    await record(page);
    await spin(page);
    await playOut(page);
    expect(cascadesShown(await frames(page)).map((f) => f.board)).toEqual(round.model.base.cascades.map((c) => text(c.board)));
    await paid(page, round, before);
    await page.setViewportSize({ width: 600, height: 900 });
    await until(page, (i) => i.layout === 'upright', undefined, 5_000);
  });

  test('a rotation in the middle of a round: wide to upright and back, the round goes on and pays the same', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await open(page, { query: '&orientation=any', speed: 'normal' });
    expect((await view(page)).layout).toBe('wide');
    const round = await arm(page, 'trailTop');
    const book = round.model.base.cascades;
    const before = await view(page);
    await record(page);
    await spin(page);
    // Turned upright while the first win shows.
    await until(page, (i) => i.cascade === 1 && !i.moving);
    await page.setViewportSize({ width: 390, height: 844 });
    await until(page, (i) => i.layout === 'upright', undefined, 5_000);
    expect((await view(page)).phase, 'still in the round').toBe('present');
    // Turned back while a refill falls.
    await until(page, (i) => i.cascade === 3 && i.moving);
    await page.setViewportSize({ width: 844, height: 390 });
    await until(page, (i) => i.layout === 'wide', undefined, 5_000);
    await playOut(page);
    const all = await frames(page);
    expect(new Set(all.filter((f) => f.phase === 'present').map((f) => f.layout))).toEqual(new Set(['wide', 'upright']));
    const shown = cascadesShown(all);
    expect(shown.map((f) => f.cascade)).toEqual(book.map((c) => c.index));
    expect(shown.map((f) => f.board)).toEqual(book.map((c) => text(c.board)));
    const end = await paid(page, round, before);
    expect(text(end.board)).toBe(text(round.model.base.finalBoard));
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

    test('turned sideways in the middle of a round: the game asks to be turned back, and the round is paid as the book says', async ({ page }) => {
      await open(page, { speed: 'normal' });
      await expect(page.locator('.ap-portrait')).toHaveAttribute('data-mode', 'fill');
      const round = await arm(page, 'chain3');
      const before = await view(page);
      await record(page);
      await spin(page);
      await until(page, (i) => i.cascade === 1 && !i.moving);
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(page.locator('.ap-portrait__turn')).toBeVisible();
      await expect(page.locator('.ap-portrait')).toHaveAttribute('data-turn', 'true');
      await page.waitForTimeout(1200);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator('.ap-portrait__turn')).toBeHidden();
      await playOut(page);
      expect((await view(page)).layout).toBe('upright');
      expect(cascadesShown(await frames(page)).map((f) => f.cascade)).toEqual(round.model.base.cascades.map((c) => c.index));
      const end = await paid(page, round, before);
      expect(text(end.board)).toBe(text(round.model.base.finalBoard));
      // And the game plays on.
      const next = await arm(page, 'oneWin');
      const again = await view(page);
      await spin(page);
      await playOut(page);
      await paid(page, next, again);
    });
  });
});
