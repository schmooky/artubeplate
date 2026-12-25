// Conformance suites: the checks a game on the kit must pass, ready to import.
//
//   // e2e/trc.spec.ts
//   import { conformance } from '@artubeplate/core/testing/playwright';
//   conformance({ root: 'packages/my-game' });
//
// Every check drives the game through the test bridge, so a game with its own bar, its own menu
// or no reels at all runs the same file. A check is tied to the rows of Artube's checklist it
// stands for (../trc); the last test builds the 68-row report from what the run found.
//
// A row that is known to fail for now is declared with its reason (`known: { 52: '…' }`): its
// check is then expected to fail, and the run tells you the day it starts passing. A row the game
// does not have to meet is waived the same way (`waive`).

import type { Browser, TestInfo } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { formatAudit, mergeAudits, type AuditReport } from '../audit';
import type { CaseTag, TestCase } from '../cases';
import type { BridgeMenuSection, BridgeResult } from '../kit';
import { staticChecks } from '../node/static';
import { roundsOf, type TimelineEvent } from '../timeline';
import { TRC, formatTrc, trcKey, trcReport, type TrcCheckResult, type TrcReport } from '../trc';
import { BRIDGE, GameDriver } from './driver';
import type { GameLoad } from './driver';
import { driverFor, expect, recordCheck, test, trcDir, type ArtubeTestOptions } from './fixtures';
import { isSoftwareRenderer } from './gpu';

export interface ConformanceOptions {
  /**
   * Rows of the checklist known to fail for now, by number, each with the reason. A check that
   * fails only such rows is an expected failure; a row listed here that no longer fails makes the
   * report test fail, so the entry is taken out.
   */
  known?: Record<number, string>;
  /** Rows the game does not have to meet, by number, each with the reason. Their checks are skipped. */
  waive?: Record<number, string>;
  /** The game's folder: the thumbnails and the math are checked there. Without it those rows are reported as not run. */
  root?: string;
  /** The math folder, when it is not `<root>/math`. */
  math?: string;
  /** The thumbnails folder, when it is not `<root>/thumbnails`. */
  thumbnails?: string;
  /** The languages the game claims, when not the kit's 27 (`GameConfig.languages`): the static language check reads the folder for these. */
  languages?: readonly string[];
  /** The folder of the game's own texts, when it is not `<root>/src/locales`. */
  locales?: string;
  /** A JSON file with the results of the headless checks (`{ "<ref>": { "status": "pass" } }`), written by the game's vitest run. */
  headless?: string;
  /** Rounds of the long session check. Default 40 (the headless soak plays 200). */
  soakRounds?: number;
  /**
   * The speed the TRC suite plays its rounds at: 0 normal, 1 turbo (the default: a bonus of dozens
   * of free spins takes minutes at normal speed, and the audit reads order, not pace), 2 super turbo.
   */
  roundsSpeed?: number;
  /** A phone, upright. Default 390 x 844. */
  phone?: { width: number; height: number };
  /** Which suites run. Default: all. */
  suites?: Array<'money' | 'session' | 'autoplay' | 'skips' | 'menu' | 'responsive' | 'trc'>;
}

interface Ctx {
  game: GameDriver;
  browser: Browser;
  baseURL: string | undefined;
  testInfo: TestInfo;
  artube: ArtubeTestOptions;
  options: ConformanceOptions;
}

/** A check that cannot run on this game says why, and its row is reported as not run. */
class Skip extends Error {}

const rowsOf = (ref: string): number[] => TRC.filter((r) => r.verify.some((v) => v.kind === 'browser' && v.ref === ref)).map((r) => r.n);

function check(options: ConformanceOptions, ref: string, title: string, run: (ctx: Ctx) => Promise<string | void>, opts: { timeout?: number } = {}): void {
  const rows = rowsOf(ref);
  const known = rows.filter((n) => options.known?.[n] !== undefined);
  const waived = rows.length > 0 && rows.every((n) => options.waive?.[n] !== undefined);
  test(rows.length ? `${title} [TRC ${rows.join(', ')}]` : title, async ({ game, browser, baseURL, artube }, testInfo) => {
    if (opts.timeout) test.setTimeout(opts.timeout);
    if (waived) {
      recordCheck(testInfo, 'browser', ref, { status: 'skipped', note: `waived: ${options.waive![rows[0]!]}` });
      test.skip(true, `waived: ${options.waive![rows[0]!]}`);
    }
    try {
      const note = await run({ game, browser, baseURL, testInfo, artube, options });
      recordCheck(testInfo, 'browser', ref, { status: 'pass', ...(note ? { note } : {}) });
    } catch (e) {
      if (e instanceof Skip) {
        recordCheck(testInfo, 'browser', ref, { status: 'skipped', note: e.message });
        test.fail(false);
        test.skip(true, e.message);
      }
      recordCheck(testInfo, 'browser', ref, { status: 'fail', note: (e instanceof Error ? e.message : String(e)).split('\n')[0]!.replace(/\u001b\[[0-9;]*m/g, '').slice(0, 300) });
      // A row can have several checks and only one of them fail, so a failure is expected only
      // once it has happened, and only when every row it fails is known.
      if (known.length > 0 && known.length === rows.length) test.fail(true, known.map((n) => `TRC ${n} is known to fail: ${options.known![n]}`).join('; '));
      throw e;
    }
  });
}

// ── helpers ─────────────────────────────────────────────────────────────────

const taken = (r: BridgeResult, what: string): void => {
  if (!r.ok) throw new Error(`${what}: ${r.reason ?? 'the game did not take it'}`);
};
const refused = (r: BridgeResult, what: string): void => {
  if (r.ok) throw new Error(`${what} was taken, and it must not be`);
};
const spinsIn = (events: readonly TimelineEvent[]): number => events.filter((e) => e.type === 'request' && e.method === 'spin').length;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The number a readout shows ("€1,000.00" is 1000). NaN when it shows none. */
export const amountIn = (text: string | undefined): number => {
  const digits = (text ?? '').replace(/[^0-9.,-]/g, '').replace(/,/g, '');
  return digits ? Number.parseFloat(digits) : Number.NaN;
};

async function mockOnly(game: GameDriver): Promise<void> {
  if ((await game.state()).transport !== 'mock') throw new Skip('this check scripts the mock RGS: run it on a dev or test build with the math folder');
}

/** A representative round of the math: a loss, a small win, a big win, a bonus… of a kind of mode. */
async function pick(game: GameDriver, tag: CaseTag, type: TestCase['modeType'] = 'None'): Promise<TestCase | null> {
  const cases = await game.cases();
  return cases.find((c) => c.modeType === type && c.tags.includes(tag)) ?? null;
}

async function forceRounds(game: GameDriver, tag: CaseTag, n: number): Promise<TestCase> {
  const c = await pick(game, tag);
  if (!c) throw new Skip(`the math has no "${tag}" round in its base mode`);
  for (let i = 0; i < n; i++) await game.mock('forceRow', c.mode, c.row);
  return c;
}

/** Answer whatever notice is up with its last button (Skip, Later, OK), until none is. */
async function dismiss(game: GameDriver, timeoutMs = 20_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const s = await game.state();
    const open = s.notices.filter((n) => !n.busy);
    if (!open.length && !s.dialog) return;
    if (open.length) await game.answer(open[open.length - 1]!.actions.length - 1);
    else await game.answer(0);
    await sleep(250);
  }
}

async function phone(ctx: Ctx, size?: { width: number; height: number }): Promise<{ game: GameDriver; close: () => Promise<void> }> {
  const viewport = size ?? ctx.options.phone ?? { width: 390, height: 844 };
  const context = await ctx.browser.newContext({
    viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    ...(ctx.baseURL ? { baseURL: ctx.baseURL } : {}),
  });
  const page = await context.newPage();
  return { game: driverFor(page, ctx.artube, ctx.testInfo), close: () => context.close() };
}

const sectionText = (menu: BridgeMenuSection[], ids: RegExp): string =>
  menu
    .filter((s) => ids.test(s.id))
    .flatMap((s) => s.blocks.flatMap((b) => b.text))
    .join('\n');

// ── money ───────────────────────────────────────────────────────────────────

/** The bet, the balance and what a round does to them (TRC: Bet, Spin, Errors). */
export function moneySuite(options: ConformanceOptions = {}): void {
  test.describe('conformance: money', () => {
    check(options, 'spin.round', 'the spin button starts a round; the bet leaves the balance at once and the win joins it at the end', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      const start = await game.state();
      const loss = await forceRounds(game, 'no-win', 1);
      taken(await game.spin(), 'spin');
      // while the round plays the balance is already short of the bet
      const during = await game.waitForEvent({ type: 'balance' }, { since: start.seq, what: 'the balance to move after the press' });
      expect((during as { value: number }).value).toBeCloseTo(start.balance - start.bet * loss.cost, 6);
      const { round } = await game.finishRound();
      expect(round.totalWin).toBe(0);
      expect(await game.balance()).toBeCloseTo(start.balance - start.bet * loss.cost, 6);
      const small = await pick(game, 'small');
      const win = small ? await game.playRound(small.id).catch(() => null) : null;
      if (win) {
        const s = await game.state();
        expect(s.lastWin).toBeCloseTo(win.round.totalWin!, 6);
        expect(s.balance).toBeCloseTo(start.balance - 2 * start.bet + win.round.totalWin!, 6);
        const shown = amountIn((await game.control('balance'))?.text);
        if (!Number.isNaN(shown)) expect(Math.abs(shown - s.balance)).toBeLessThan(0.01);
      }
    });

    check(options, 'bet.display', 'the bet field shows the bet that is selected', async ({ game }) => {
      await game.open();
      const readout = await game.control('bet');
      if (!readout?.text) throw new Skip('the game registers no "bet" readout: register one (docs/TESTING.md) or check the bet field by hand');
      expect(amountIn(readout.text)).toBeCloseTo((await game.state()).bet, 6);
      taken(await game.setBet({ step: 1 }), 'one bet up');
      await expect.poll(async () => amountIn((await game.control('bet'))?.text)).toBeCloseTo((await game.state()).bet, 6);
    });

    check(options, 'bet.change', 'the bet goes up and down through the session\'s bets', async ({ game }) => {
      await game.open();
      const s = await game.state();
      expect(s.bets.length).toBeGreaterThan(1);
      taken(await game.setBet({ step: 1 }), 'one bet up');
      await expect.poll(async () => (await game.state()).bet).toBe(s.bets[s.betIndex + 1]);
      taken(await game.setBet({ step: -1 }), 'one bet down');
      await expect.poll(async () => (await game.state()).bet).toBe(s.bet);
      // and with the real button, where the game shows one
      if (await game.click('bet+', 'bet up')) await expect.poll(async () => (await game.state()).bet).toBe(s.bets[s.betIndex + 1]);
      // the next round pays the new bet
      await mockOnly(game);
      await forceRounds(game, 'no-win', 1);
      const before = await game.state();
      taken(await game.spin(), 'spin');
      await game.finishRound();
      expect(await game.balance()).toBeCloseTo(before.balance - before.bet, 6);
    });

    check(options, 'bet.limits', 'at the smallest and the largest bet the bet goes no further', async ({ game }) => {
      await game.open();
      const { bets } = await game.state();
      taken(await game.setBet({ index: 0 }), 'the smallest bet');
      refused(await game.setBet({ step: -1 }), 'a bet below the smallest');
      expect((await game.state()).bet).toBe(bets[0]);
      const minus = await game.control('bet-');
      if (minus) expect(minus.enabled, 'the minus button at the smallest bet').toBe(false);
      taken(await game.setBet({ index: bets.length - 1 }), 'the largest bet');
      refused(await game.setBet({ step: 1 }), 'a bet above the largest');
      await expect.poll(async () => (await game.state()).bet).toBe(bets[bets.length - 1]);
      const plus = await game.control('bet+');
      if (plus) expect(plus.enabled, 'the plus button at the largest bet').toBe(false);
    });

    check(options, 'money.currency', 'the balance shows the currency', async ({ game }) => {
      await game.open();
      const readout = await game.control('balance');
      if (!readout?.text) throw new Skip('the game registers no "balance" readout: register one (docs/TESTING.md) or check the balance field by hand');
      const { currency } = await game.state();
      const words = readout.text.replace(/[0-9.,\s-]/g, '');
      expect(words.length, `the balance reads "${readout.text}": no currency code or symbol in it`).toBeGreaterThan(0);
      if (currency && /^[A-Z]{3}$/.test(words)) expect(words).toBe(currency);
    });

    check(options, 'money.rounding', 'a balance with more decimals than the currency shows is rounded down, and so is a win', async ({ game }) => {
      await game.open({ currency: 'KWD', balance: 99999.6295 });
      await mockOnly(game);
      const readout = await game.control('balance');
      if (!readout?.text) throw new Skip('the game registers no "balance" readout');
      const s = await game.state();
      const shown = amountIn(readout.text);
      expect(shown, `the wallet holds ${s.balance}, the bar shows ${readout.text}`).toBeLessThanOrEqual(s.balance);
      expect(s.balance - shown).toBeLessThan(0.001);
      // every text the readout shows through a losing round: never above the wallet, and it ends a bet lower
      await forceRounds(game, 'no-win', 1);
      const seen: number[] = [];
      taken(await game.spin(), 'spin');
      for (let i = 0; i < 400; i++) {
        const now = await game.state();
        seen.push(amountIn((await game.control('balance'))?.text));
        if (now.idle && i > 3) break;
        await sleep(40);
      }
      for (const value of seen) expect(value).toBeLessThanOrEqual(s.balance);
      expect(seen[seen.length - 1]).toBeCloseTo(shown - s.bet, 3);
      return `shown ${readout.text} for a wallet of ${s.balance}`;
    });

    check(options, 'errors.insufficient-funds', 'a balance below the bet: no round, nothing deducted, nothing sent, and the game says so', async ({ game }) => {
      await game.open({ balance: 0.5 });
      await mockOnly(game);
      const before = await game.state();
      if (before.bet <= before.balance) taken(await game.setBet({ index: before.bets.length - 1 }), 'a bet above the balance');
      const at = await game.state();
      if (!(await game.click('spin'))) await game.act('spin');
      await sleep(1200);
      const t = await game.timeline({ since: at.seq });
      expect(spinsIn(t.events), 'spins sent').toBe(0);
      const after = await game.state();
      expect(after.balance).toBe(at.balance);
      expect(t.events.some((e) => e.type === 'error' || e.type === 'notice') || !!after.dialog, 'a message about the balance').toBe(true);
      await dismiss(game);
      expect((await game.state()).idle).toBe(true);
    });

    check(options, 'errors.server-500', 'a server error: the game stays up, says so, and takes nothing', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      const before = await game.state();
      await game.mock('failNext', 500);
      if (!(await game.click('spin'))) await game.act('spin');
      await game.waitForState((s) => s.notices.length > 0 || !!s.dialog, { what: 'a message about the error', timeout: 20_000 });
      await dismiss(game);
      const after = await game.waitIdle(30_000);
      expect(after.balance).toBe(before.balance);
      expect(game.errors().filter((p) => p.kind === 'pageerror')).toEqual([]);
      // and it plays on
      await forceRounds(game, 'no-win', 1);
      taken(await game.spin(), 'the next spin');
      await game.finishRound();
    });

    check(options, 'environment.demo', 'a demo session starts and plays', async ({ game }) => {
      await game.open({ currency: 'demo' });
      const s = await game.state();
      expect(s.currency).toBeNull();
      const readout = await game.control('balance');
      if (readout?.text) expect(readout.text).toMatch(/demo|fun|play/i);
      taken(await game.spin(), 'spin');
      await game.finishRound();
    });

    check(options, 'buy.button', 'the buy button is active when a purchase is possible, inactive during a round, and opens the list', async ({ game }) => {
      await game.open();
      const s = await game.state();
      if (!s.modes.some((m) => m.type !== 'None')) throw new Skip('the session has nothing to buy');
      const button = await game.control('buy');
      if (!button) throw new Skip('the game registers no "buy" control: register one (docs/TESTING.md) or check the button by hand');
      expect(button.visible).toBe(true);
      expect(button.enabled, 'the buy button at idle').toBe(true);
      await game.click('buy', 'buy');
      await game.waitForState((x) => x.panels.length > 0, { what: 'the list of bonuses to open', timeout: 5000 });
      await game.page.keyboard.press('Escape');
      await game.page.reload();
      await game.waitReady();
      await mockOnly(game);
      await forceRounds(game, 'small', 1);
      taken(await game.spin(), 'spin');
      expect((await game.control('buy'))?.enabled, 'the buy button during a round').toBe(false);
      refused(await game.buy(s.modes.find((m) => m.type !== 'None')!.id), 'a buy during a round');
      await game.finishRound();
      expect((await game.control('buy'))?.enabled).toBe(true);
    });
  });
}

// ── session, connection, free rounds ────────────────────────────────────────

/** Loading, the connection, a session that is read again, free round campaigns (TRC: Errors, FRC, State Recovery, Environment). */
export function sessionSuite(options: ConformanceOptions = {}): void {
  test.describe('conformance: session and reconnect', () => {
    check(options, 'load.clean', 'the game loads on the first attempt: no reload, no console error', async ({ game }) => {
      await game.open(); // fails on a console error or an uncaught error during the load
      const navigations = await game.page.evaluate(() => performance.getEntriesByType('navigation').map((n) => (n as PerformanceNavigationTiming).type));
      expect(navigations).toEqual(['navigate']);
      const t = await game.timeline();
      const ready = t.events.find((e) => e.type === 'boot' && e.stage === 'ready');
      expect(ready, 'the game got to its first idle').toBeTruthy();
      const retries = t.events.filter((e) => e.type === 'net' && e.event === 'connecting' && e.seq < ready!.seq).length;
      const load = game.loads[game.loads.length - 1];
      const timing = load?.sinceLoadMs != null ? `; playable ${load.sinceLoadMs} ms after the page opened, longest frame gap ${load.longestFrameMs ?? '?'} ms` : '';
      return `${retries ? `warning: the first connection took ${retries + 1} attempts` : 'connected at the first attempt'}${timing}`;
    });

    check(options, 'session.outage-in-spin', 'no answer to a spin: a message, a reconnect, and the balance is the server\'s; the spin is never sent twice', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      const before = await game.state();
      const loss = await forceRounds(game, 'no-win', 1);
      await game.mock('simulateNoAnswer', { played: true, slowMs: 1000, timeoutMs: 3000 });
      if (!(await game.click('spin'))) await game.act('spin');
      await game.waitForEvent({ type: 'notice', busy: true }, { since: before.seq, what: 'a message while the server does not answer', timeout: 20_000 });
      await game.waitForEvent((e) => e.type === 'response' && e.method === 'session' && e.ok, { since: before.seq, what: 'the session to be read again', timeout: 40_000 });
      await dismiss(game);
      const after = await game.waitIdle(30_000);
      expect(after.balance).toBeCloseTo(before.balance - before.bet * loss.cost, 6);
      expect(spinsIn((await game.timeline({ since: before.seq })).events)).toBe(1);
      // The game offers the round it missed once it is idle: answer that too, then play on.
      await dismiss(game);
      taken(await game.spin(), 'the next spin');
      await game.finishRound();
    });

    check(options, 'session.outage-in-autoplay', 'a connection lost during autoplay cancels the run: nothing plays on after the reconnect', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      await game.setTurbo(1);
      await forceRounds(game, 'no-win', 30);
      const { seq } = await game.state();
      taken(await game.autoplay(100), 'autoplay');
      await game.waitForEvent((e) => e.type === 'round:end' && e.round >= 2, { since: seq, what: 'two rounds of the run' });
      await game.mock('simulateOutage', 3000, { at: 'next-spin' });
      await game.waitForEvent({ type: 'net', event: 'reconnecting' }, { since: seq, what: 'the connection to drop', timeout: 30_000 });
      await game.waitForState((s) => !s.autoplay.active, { what: 'the run to be cancelled', timeout: 5000 });
      await game.waitForEvent({ type: 'net', event: 'reconnected' }, { since: seq, what: 'the connection to come back', timeout: 30_000 });
      await dismiss(game, 30_000);
      await game.waitIdle(30_000);
      const sent = spinsIn((await game.timeline({ since: seq })).events);
      await sleep(2500);
      const s = await game.state();
      expect(s.autoplay.active, 'autoplay after the reconnect').toBe(false);
      expect(spinsIn((await game.timeline({ since: seq })).events), 'spins sent after the reconnect').toBe(sent);
    });

    check(options, 'session.reconnect', 'after a reconnect the game reads its session again: the balance is the server\'s', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      const { seq } = await game.state();
      await game.mock('setBalance', 432.1);
      await game.mock('simulateReconnect', 1500);
      await game.waitForEvent((e) => e.type === 'notice' && e.busy, { since: seq, what: 'a blocking message while the connection is down', timeout: 15_000 });
      await game.waitForEvent((e) => e.type === 'response' && e.method === 'session' && e.ok, { since: seq, what: 'the session to be read again', timeout: 30_000 });
      const s = await game.waitIdle(30_000);
      expect(s.balance).toBe(432.1);
      expect(s.notices).toEqual([]);
    });

    check(
      options,
      'frc.accept',
      'a free round campaign: the offer, the rounds play by themselves, the counter counts down, the total at the end',
      async ({ game }) => {
        await game.open({ frc: 3, frcBet: 0.5 });
        await mockOnly(game);
        const offer = await game.waitForState((s) => s.notices.length > 0, { what: 'the campaign offer' });
        expect(offer.notices[0]!.actions.length, 'the offer can be accepted or declined').toBeGreaterThanOrEqual(2);
        const small = await forceRounds(game, 'small', 3);
        const start = offer.balance;
        taken(await game.answer(0), 'accept');
        await game.waitForState((s) => s.freeRounds.active, { what: 'the campaign to start', timeout: 15_000 });
        // turbo may be used during a campaign
        taken(await game.setTurbo(1), 'turbo during the campaign');
        const done = await game.waitForState((s) => s.freeRounds.remaining === 0 && s.notices.some((n) => !n.busy), { what: 'the campaign total', timeout: 180_000 });
        const t = await game.timeline({ since: offer.seq });
        const rounds = roundsOf(t);
        expect(rounds.map((r) => r.freeRound)).toEqual([true, true, true]);
        expect(t.events.filter((e) => e.type === 'input' && e.action === 'spin'), 'presses of the spin button').toEqual([]);
        expect(t.events.filter((e) => e.type === 'counter' && e.target === 'freeRounds').map((e) => (e as { value: number }).value)).toEqual([3, 2, 1, 0]);
        const total = 3 * small.payout * 0.5;
        expect(amountIn(done.notices[done.notices.length - 1]!.message), 'the total the window shows').toBeCloseTo(total, 2);
        taken(await game.answer(0), 'close the total');
        const end = await game.waitIdle(30_000);
        expect(end.freeRounds.active).toBe(false);
        expect(end.balance, 'nothing was charged: only the wins landed').toBeCloseTo(start + total, 6);
      },
      { timeout: 300_000 },
    );

    check(options, 'frc.decline', 'a declined campaign: normal spins work and the offer does not come back', async ({ game }) => {
      await game.open({ frc: 3, frcBet: 0.5 });
      await mockOnly(game);
      const offer = await game.waitForState((s) => s.notices.length > 0, { what: 'the campaign offer' });
      taken(await game.answer(offer.notices[0]!.actions.length - 1), 'decline');
      await forceRounds(game, 'no-win', 1);
      taken(await game.spin(), 'spin');
      const { round } = await game.finishRound();
      expect(round.freeRound).toBe(false);
      expect(await game.balance()).toBeCloseTo(offer.balance - offer.bet, 6);
      await sleep(2000);
      const s = await game.state();
      expect(s.notices).toEqual([]);
      expect(s.freeRounds.active).toBe(false);
    });

    check(options, 'environment.iframe', 'the game opens and plays inside an iframe', async ({ game }) => {
      const page = game.page;
      const src = game.url();
      await page.route('**/__artubeplate_iframe__', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>host</title><style>html,body{margin:0;height:100%;background:#111}iframe{border:0;width:100%;height:100%}</style><iframe src="${src.replace(/"/g, '&quot;')}" allow="autoplay; fullscreen"></iframe>` }));
      await page.goto('/__artubeplate_iframe__');
      const frame = (): ReturnType<typeof page.frames>[number] => page.frames().find((f) => f !== page.mainFrame())!;
      const call = (method: string, ...args: unknown[]): Promise<unknown> => frame().evaluate(([name, m, a]) => (window as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>)[name]![m]!(...a), [BRIDGE, method, args] as const);
      await expect.poll(() => call('state').then((s) => (s as { ready: boolean }).ready).catch(() => false), { timeout: 60_000 }).toBe(true);
      const before = (await call('state')) as { balance: number; round: number };
      expect(((await call('act', 'spin')) as BridgeResult).ok).toBe(true);
      await expect.poll(() => call('state').then((s) => (s as { idle: boolean; round: number }).idle && (s as { round: number }).round > before.round), { timeout: 90_000 }).toBe(true);
    });

    check(options, 'language.fallback', 'a language the game does not carry falls back to English, and nothing breaks', async ({ game }) => {
      await game.open({ lang: 'en' });
      const english = await game.menu();
      const title = (await game.state()).notices;
      await game.open({ lang: 'xx' }); // fails on a console error during the load
      const s = await game.state();
      expect(s.locales).toContain('en');
      const fallback = await game.menu();
      if (english && fallback) expect(fallback.map((x) => x.title)).toEqual(english.map((x) => x.title));
      expect(s.notices).toEqual(title);
      taken(await game.spin(), 'spin');
      await game.finishRound();
      return english ? 'the menu reads the same as in English' : 'the game has a menu of its own: its texts were not compared';
    });
  });
}

// ── autoplay ────────────────────────────────────────────────────────────────

/** Autoplay: the start, the counter, the stop, a balance that runs out (TRC: Auto Play). */
export function autoplaySuite(options: ConformanceOptions = {}): void {
  test.describe('conformance: autoplay', () => {
    check(options, 'autoplay.start', 'a number of spins starts a run, and the rounds start by themselves', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      await game.setTurbo(1);
      await forceRounds(game, 'no-win', 12);
      const { seq } = await game.state();
      taken(await game.autoplay(10), 'autoplay');
      expect((await game.state()).autoplay.active).toBe(true);
      await game.waitForEvent((e) => e.type === 'round:end' && e.round >= 3, { since: seq, what: 'three rounds of the run' });
      const t = await game.timeline({ since: seq });
      expect(t.events.filter((e) => e.type === 'input' && e.action === 'spin'), 'presses of the spin button').toEqual([]);
      expect(roundsOf(t).every((r) => r.autoplay)).toBe(true);
      await game.stopAutoplay();
      await game.waitIdle();
    });

    check(options, 'autoplay.counter', 'the control that stops the run shows how many spins are left', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      await game.setTurbo(1);
      await forceRounds(game, 'no-win', 12);
      taken(await game.autoplay(10), 'autoplay');
      const button = await game.control('autoplay');
      if (!button) throw new Skip('the game registers no "autoplay" control: register one with its text (docs/TESTING.md) or check the counter by hand');
      const seen = new Set<number>();
      for (let i = 0; i < 600; i++) {
        const s = await game.state();
        if (!s.autoplay.active) break;
        const shown = amountIn((await game.control('autoplay'))?.text);
        if (!Number.isNaN(shown)) {
          seen.add(shown);
          expect(Math.abs(shown - (await game.state()).autoplay.remaining), `the button shows ${shown}`).toBeLessThanOrEqual(1);
        }
        if (seen.size >= 4) break;
        await sleep(60);
      }
      expect(seen.size, `the counter on the button counted down (saw ${[...seen].join(', ') || 'no number'})`).toBeGreaterThanOrEqual(3);
      await game.stopAutoplay();
      await game.waitIdle();
    });

    check(options, 'autoplay.stop', 'stop ends the run: the round in play finishes and no other starts; the spin button only hurries the round', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      await forceRounds(game, 'no-win', 30);
      const { seq } = await game.state();
      taken(await game.autoplay(100), 'autoplay');
      await game.waitForEvent({ type: 'hud:spin', face: 'stoppable' }, { since: seq, what: 'a round of the run that can be stopped' });
      // the spin button during a run: the round is hurried, the run goes on
      await game.stop();
      expect((await game.state()).autoplay.active, 'the run after a press of the spin button').toBe(true);
      await game.waitForEvent((e) => e.type === 'round:start' && e.round >= 3, { since: seq, what: 'the run to go on' });
      taken(await game.stopAutoplay(), 'stop');
      await game.waitIdle();
      const sent = spinsIn((await game.timeline({ since: seq })).events);
      await sleep(2000);
      expect(spinsIn((await game.timeline({ since: seq })).events), 'spins sent after the stop').toBe(sent);
      expect((await game.state()).autoplay.active).toBe(false);
    });

    check(options, 'autoplay.low-balance', 'a run the balance cannot pay stops and says insufficient funds; nothing more is sent', async ({ game }) => {
      await game.open({ balance: 3.5 });
      await mockOnly(game);
      await game.setTurbo(1);
      const s = await game.state();
      const affordable = Math.floor(s.balance / s.bet);
      await forceRounds(game, 'no-win', affordable + 5);
      taken(await game.autoplay(10), 'autoplay');
      await game.waitForState((x) => !x.autoplay.active, { what: 'the run to stop', timeout: 90_000 });
      await sleep(800);
      const t = await game.timeline({ since: s.seq });
      expect(spinsIn(t.events)).toBe(affordable);
      const after = await game.state();
      expect(t.events.some((e) => e.type === 'error' || e.type === 'notice') || !!after.dialog, 'a message about the balance').toBe(true);
      expect(after.balance).toBeCloseTo(s.balance - affordable * s.bet, 6);
    });
  });
}

// ── skips ───────────────────────────────────────────────────────────────────

/** A press at every moment of a round, and many at once: the round still ends right (TRC: Spin, UI lock). */
export function skipsSuite(options: ConformanceOptions = {}): void {
  /** Play a case, press at the moments given, and check the round ends with the server's money. */
  const pressAt = async (game: GameDriver, tag: CaseTag, type: TestCase['modeType'], moments: Array<{ what: string; at: (e: TimelineEvent) => boolean; press: () => Promise<unknown> }>): Promise<string> => {
    await mockOnly(game);
    const c = await pick(game, tag, type);
    if (!c) throw new Skip(`the math has no "${tag}" round`);
    const before = await game.state();
    await game.startRound(c.id);
    const reached: string[] = [];
    let since = before.seq;
    for (const m of moments) {
      // on the way to the moment the screens that wait for a tap are tapped, as a player would
      const hit = await game.playUntil(m.at, { since, timeout: 240_000 });
      if (!hit) break;
      since = hit.seq;
      await m.press();
      reached.push(m.what);
    }
    const { round } = await game.finishRound({ timeout: 300_000 });
    const s = await game.state();
    expect(round.end, 'the round ended').not.toBeNull();
    expect(round.totalWin).toBeCloseTo(c.payout * before.bet, 6);
    expect(s.balance).toBeCloseTo(round.serverBalance!, 6);
    expect(spinsIn(round.events)).toBe(1);
    return reached.length ? `pressed at: ${reached.join(', ')}` : 'the game names none of these moments (ctx.timeline?.step): nothing was pressed';
  };
  const step = (kind: string, nth = 1) => {
    let n = 0;
    return (e: TimelineEvent): boolean => e.type === 'step' && e.kind === kind && e.edge === 'start' && ++n === nth;
  };

  test.describe('conformance: skips', () => {
    check(options, 'skips.reel-spin', 'a stop while the reels spin: the round ends right', ({ game }) =>
      game.open().then(() => pressAt(game, 'small', 'None', [{ what: 'the reels spin', at: (e) => e.type === 'hud:spin' && e.face === 'stoppable', press: () => game.stop() }])),
    );
    check(options, 'skips.wins', 'a skip during the win show: the round ends right', ({ game }) =>
      game.open().then(() => pressAt(game, 'small', 'None', [{ what: 'the wins show', at: step('wins'), press: () => game.skip() }])),
    );
    check(options, 'skips.bigwin', 'a skip during a big win count up: the round ends right', ({ game }) =>
      game.open().then(() => pressAt(game, 'big', 'None', [{ what: 'the big win counts up', at: step('bigwin'), press: () => game.skip() }])),
    );
    check(options, 'skips.double', 'two presses at once while the reels spin, then a press every 50 ms to the end: one round, the right money', async ({ game }) => {
      await game.open();
      return pressAt(game, 'small', 'None', [
        {
          what: 'the reels spin',
          at: (e) => e.type === 'hud:spin' && e.face === 'stoppable',
          press: async () => {
            await Promise.all([game.act('skip'), game.act('stop')]);
            for (let i = 0; i < 40 && !(await game.state()).idle; i++) {
              await game.act(i % 2 ? 'skip' : 'spin');
              await sleep(50);
            }
          },
        },
      ]);
    });
    check(
      options,
      'skips.bonus',
      'skips at the bonus entry, during a transition, during a free spin and at the bonus end: the bonus pays what the math says',
      async ({ game }) => {
        await game.open();
        await game.setTurbo(1);
        return pressAt(game, 'bonus', 'None', [
          { what: 'the bonus starts', at: step('bonus:enter'), press: () => game.skip() },
          { what: 'a transition', at: step('transition'), press: () => game.skip() },
          { what: 'a free spin', at: step('spin', 2), press: () => game.skip() },
          { what: 'the bonus ends', at: step('bonus:exit'), press: () => game.skip() },
        ]);
      },
      { timeout: 420_000 },
    );
    check(
      options,
      'skips.every-step',
      'a press at every step of the longest kind of round the math has (free spins, cascades, whatever the game names): it pays what the math says',
      async ({ game }) => {
        await game.open();
        await mockOnly(game);
        await game.setTurbo(1);
        // the round with the most in it: a retrigger, else a bonus, else a big win
        const c = (await pick(game, 'retrigger')) ?? (await pick(game, 'bonus')) ?? (await pick(game, 'big')) ?? (await pick(game, 'small'));
        if (!c) throw new Skip('the math has no winning round in its base mode');
        const before = await game.state();
        await game.startRound(c.id);
        let presses = 0;
        let steps = 0;
        const { round } = await game.finishRound({
          timeout: 540_000,
          onEvent: async (e) => {
            if (e.type === 'hud:spin' && e.face === 'stoppable') {
              presses++;
              await game.act('stop');
            } else if (e.type === 'step' && e.edge === 'start' && e.data?.waits !== 'player') {
              steps++;
              presses++;
              await game.act('skip');
            }
          },
        });
        expect(round.end, 'the round ended').not.toBeNull();
        expect(round.totalWin).toBeCloseTo(c.payout * before.bet, 6);
        expect((await game.state()).balance).toBeCloseTo(round.serverBalance!, 6);
        expect(spinsIn(round.events)).toBe(1);
        return `${presses} presses in ${c.label}, ${steps} steps, ${round.events.length} events`;
      },
      { timeout: 600_000 },
    );
  });
}

// ── menu, rules, settings, speed, sound ─────────────────────────────────────

/** The menu and what is in it: settings that stay, the rules and the paytable, the speed and sound controls (TRC: Menu, Sound, Speed Mode). */
export function menuSuite(options: ConformanceOptions = {}): void {
  const menuOf = async (game: GameDriver): Promise<BridgeMenuSection[]> => {
    const menu = await game.menu();
    if (!menu) throw new Skip('the game has a menu of its own: the bridge cannot read it, check this row by hand');
    return menu;
  };

  test.describe('conformance: menu, rules, settings', () => {
    check(options, 'menu.button', 'the menu button is there and opens the menu', async ({ game }) => {
      await game.open();
      const button = await game.control('menu');
      if (!button) throw new Skip('the game registers no "menu" control: register one (docs/TESTING.md) or check the button by hand');
      expect(button.visible).toBe(true);
      expect(button.enabled).toBe(true);
      taken(await game.openMenu(), 'open the menu');
      await game.waitForState({ menuOpen: true }, { timeout: 5000 });
      taken(await game.closeMenu(), 'close the menu');
      await game.waitForState({ menuOpen: false }, { timeout: 5000 });
    });

    check(options, 'lock.in-round', 'during a round and during free spins nothing changes the bet or the round: spin only fast forwards, the menu may open', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      const idle = await game.state();
      const buyable = idle.modes.find((m) => m.type !== 'None');
      const locked = async (where: string): Promise<void> => {
        const s = await game.state();
        refused(await game.setBet({ step: s.betIndex < s.bets.length - 1 ? 1 : -1 }), `a bet change ${where}`);
        if (buyable) refused(await game.buy(buyable.id), `a buy ${where}`);
        refused(await game.act('autoplay', { count: 10 }), `an autoplay start ${where}`);
        refused(await game.act('spin'), `a second spin ${where}`);
        for (const id of ['bet+', 'bet-', 'buy']) {
          const c = await game.control(id);
          if (c?.visible) expect(c.enabled, `the "${id}" control ${where}`).toBe(false);
        }
        expect((await game.state()).bet).toBe(s.bet);
      };
      // a spin
      const small = await forceRounds(game, 'small', 1);
      taken(await game.spin(), 'spin');
      await locked('during a spin');
      // the menu may open (or wait for the round to end: both are right)
      taken(await game.openMenu(), 'the menu during a round');
      await game.closeMenu();
      const first = await game.finishRound();
      expect(spinsIn(first.round.events)).toBe(1);
      expect(first.round.totalWin).toBeCloseTo(small.payout * idle.bet, 6);
      if ((await game.state()).menuOpen) await game.closeMenu();
      // free spins
      const bonus = await pick(game, 'bonus');
      if (!bonus) return 'checked during a spin; the math has no bonus in its base mode';
      await game.setTurbo(1);
      const { seq } = await game.state();
      await game.startRound(bonus.id);
      const freeSpin = await game.playUntil((e) => e.type === 'turbo' && e.what === 'spin', { since: seq, timeout: 120_000 });
      if (!freeSpin) return 'checked during a spin; the bonus round marks no free spin (ctx.turbo.spin())';
      await locked('during free spins');
      const second = await game.finishRound({ timeout: 300_000 });
      expect(spinsIn(second.round.events)).toBe(1);
      expect(second.round.totalWin).toBeCloseTo(bonus.payout * idle.bet, 6);
      return 'checked during a spin and during free spins';
    }, { timeout: 420_000 });

    check(options, 'spin.rapid-presses', 'five fast presses send one request and take one bet; a press during the spin starts no second one', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      await forceRounds(game, 'no-win', 3);
      const before = await game.state();
      const button = await game.control('spin');
      if (button?.rect && button.visible) {
        const x = button.rect.x + button.rect.width / 2;
        const y = button.rect.y + button.rect.height / 2;
        await game.mark(x, y, 'spin x5');
        for (let i = 0; i < 5; i++) await game.page.mouse.click(x, y);
        await sleep(150);
        for (let i = 0; i < 2; i++) await game.page.mouse.click(x, y); // during the spin: a stop at most
      } else {
        await Promise.all([1, 2, 3, 4, 5].map(() => game.act('spin')));
        await game.act('spin');
      }
      const { round } = await game.finishRound();
      await sleep(600);
      const t = await game.timeline({ since: before.seq });
      expect(spinsIn(t.events), 'spins sent').toBe(1);
      expect(roundsOf(t), 'rounds started').toHaveLength(1);
      expect(round.stake).toBeCloseTo(before.bet, 6);
      expect(await game.balance()).toBeCloseTo(before.balance - before.bet, 6);
    });

    check(options, 'menu.spacebar', 'spacebar to spin: on, the spacebar starts a round; off, it does not', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      const menu = await menuOf(game);
      const row = menu.flatMap((s) => s.rows).find((r) => r.id === 'spacebar');
      expect(row, 'a "spacebar" row in the menu on a computer').toBeTruthy();
      await forceRounds(game, 'no-win', 3);
      taken(await game.act('menu', { id: 'spacebar', value: true }), 'spacebar to spin on');
      let at = await game.state();
      await game.press('Space', 'spacebar');
      await game.waitForEvent({ type: 'round:start' }, { since: at.seq, what: 'a round started by the spacebar', timeout: 5000 });
      await game.finishRound();
      taken(await game.act('menu', { id: 'spacebar', value: false }), 'spacebar to spin off');
      at = await game.state();
      await game.press('Space', 'spacebar');
      await sleep(1200);
      expect(roundsOf(await game.timeline({ since: at.seq })), 'rounds started by the spacebar with the setting off').toHaveLength(0);
      await game.act('menu', { id: 'spacebar', value: true });
    });

    check(options, 'settings.persist', 'sound, spacebar to spin and the speed are kept across a reload', async ({ game }) => {
      await game.open();
      const before = (await game.state()).settings;
      if (!before) throw new Skip('the game has a bar of its own: check its settings by hand');
      taken(await game.act('setSetting', { muted: !before.muted, spacebar: !(before.spacebar ?? true) }), 'change the settings');
      taken(await game.setTurbo(1), 'turbo on');
      const changed = (await game.state()).settings!;
      expect(changed.muted).toBe(!before.muted);
      await sleep(300);
      await game.reload();
      const after = (await game.state()).settings!;
      expect({ muted: after.muted, spacebar: after.spacebar, speeds: after.speeds }).toEqual({ muted: changed.muted, spacebar: changed.spacebar, speeds: changed.speeds });
      // leave the browser profile as it was
      await game.act('setSetting', { muted: !!before.muted, spacebar: before.spacebar ?? true });
      await game.setTurbo(0);
    });

    check(options, 'sound.toggle', 'sound can be switched on and off on the bar and in the settings', async ({ game }) => {
      await game.open();
      const menu = await game.menu();
      if (menu) expect(menu.flatMap((s) => s.rows).some((r) => /sound|sfx|mute/i.test(r.id)), 'a sound switch in the settings').toBe(true);
      const button = await game.control('sound');
      expect(button?.visible, 'a sound button on the bar (a control with the id "sound")').toBe(true);
      const before = (await game.state()).settings;
      await game.click('sound', 'sound');
      await expect.poll(async () => JSON.stringify((await game.state()).settings)).not.toBe(JSON.stringify(before));
      await game.click('sound', 'sound');
    });

    check(options, 'speed.toggle', 'a speed button on the bar, and the reels are faster with it on', async ({ game }) => {
      await game.open();
      await mockOnly(game);
      const button = await game.control('turbo');
      expect(button?.visible, 'a speed button on the bar (a control with the id "turbo")').toBe(true);
      await forceRounds(game, 'no-win', 2);
      taken(await game.spin(), 'spin');
      const normal = (await game.finishRound()).round.ms!;
      await game.click('turbo', 'turbo');
      taken(await game.spin(), 'spin');
      const fast = (await game.finishRound()).round.ms!;
      expect(fast, `a round took ${Math.round(normal)} ms, and ${Math.round(fast)} ms with the speed on`).toBeLessThan(normal * 0.8);
      await game.click('turbo', 'turbo');
    });

    check(options, 'speed.indication', 'the speed button looks different when it is on', async ({ game }) => {
      await game.open();
      const button = await game.control('turbo');
      expect(button?.visible, 'a speed button on the bar (a control with the id "turbo")').toBe(true);
      const off = await game.page.screenshot({ clip: button!.rect! });
      await game.click('turbo', 'turbo');
      await sleep(400);
      const on = await game.control('turbo');
      expect(on?.on, 'the button says it is on').toBe(true);
      expect((await game.page.screenshot({ clip: on!.rect! })).equals(off), 'the button looks the same on and off').toBe(false);
      await game.click('turbo', 'turbo');
    });

    check(options, 'rules.paytable', 'the paytable: payouts, examples of winning lines, and money in the session currency', async ({ game }) => {
      await game.open();
      const menu = await menuOf(game);
      const pages = menu.filter((s) => /paytable|rules|info/i.test(s.id));
      expect(pages.length, 'a paytable or rules tab in the menu').toBeGreaterThan(0);
      const tables = pages.flatMap((s) => s.blocks.filter((b) => b.type === 'table'));
      expect(tables.some((b) => b.text.some((x) => /\d/.test(x))), 'a table of payouts').toBe(true);
      const text = sectionText(menu, /paytable|rules|info/i);
      expect(text, 'how a win is formed (lines, ways, clusters or pays anywhere)').toMatch(/line|ways|cluster|anywhere/i);
      const symbol = ((await game.control('balance'))?.text ?? '').replace(/[0-9.,\s-]/g, '');
      if (symbol) expect(text.includes(symbol), `an example in money (${symbol}) in the paytable`).toBe(true);
    });

    check(options, 'rules.content', 'the rules: modes and their costs, the maximum multiplier, the RTP, how free spins start and retrigger', async ({ game }) => {
      await game.open();
      const menu = await menuOf(game);
      const text = sectionText(menu, /paytable|rules|info/i);
      const missing = menu.flatMap((s) => s.blocks).filter((b) => /^rules-audit/.test(b.id ?? '') && b.text.some((x) => /^Required/i.test(x)));
      expect(missing.flatMap((b) => b.text), 'what the rules audit finds missing').toEqual([]);
      expect(text, 'the RTP').toMatch(/RTP[\s\S]{0,80}\d{2}(\.\d+)?\s?%|\d{2}(\.\d+)?\s?%[\s\S]{0,40}RTP/i);
      expect(text, 'the maximum win as a multiple of the bet').toMatch(/max(imum)? (win|multiplier|payout)[\s\S]{0,60}\d[\d,.]*\s?[×x]/i);
      const s = await game.state();
      for (const m of s.modes.filter((x) => x.type !== 'None')) expect(text, `the price of "${m.id}" (${m.price}× the bet)`).toMatch(new RegExp(`${String(m.price).replace('.', '\\.')}\\s?[×x]`));
      if (s.transport === 'mock') {
        const cases = await game.cases();
        if (cases.some((c) => c.feature)) expect(text, 'how the bonus starts').toMatch(/free spins|bonus|feature/i);
        if (cases.some((c) => (c.retriggers ?? 0) > 0)) expect(text, 'how the bonus retriggers').toMatch(/retrigger|more free spins|extra free spins|additional free spins/i);
      }
    });

    check(options, 'rules.disclaimer', 'the malfunction disclaimer is in the rules, in every language the game carries', async ({ game }) => {
      await game.open({ lang: 'en' });
      const legal = (menu: BridgeMenuSection[]): string => menu.flatMap((s) => s.blocks).filter((b) => /legal|disclaimer/i.test(b.id ?? '')).flatMap((b) => b.text).join(' ') || sectionText(menu, /rules|info/i);
      const english = legal(await menuOf(game));
      expect(english, 'the malfunction disclaimer in English').toMatch(/malfunction/i);
      const { locales } = await game.state();
      const untranslated: string[] = [];
      const english_: string[] = [];
      for (const locale of locales.filter((l) => l !== 'en')) {
        await game.open({ lang: locale });
        const s = await game.state();
        const text = legal(await menuOf(game));
        if (!text || text === english || s.locale !== locale) untranslated.push(locale);
        // A language the game claims is one the whole game speaks: no text of the kit, of the
        // game or of the math's config may read in English there.
        if (s.untranslated?.length) english_.push(`${locale}: ${s.untranslated.slice(0, 6).join(', ')}${s.untranslated.length > 6 ? ` and ${s.untranslated.length - 6} more` : ''}`);
      }
      expect(untranslated, 'languages whose rules carry no disclaimer of their own').toEqual([]);
      expect(english_, 'texts that read in English in a language the game claims: translate the keys in GameConfig.messages, or take the language out of GameConfig.languages').toEqual([]);
      return `checked in ${locales.join(', ')}`;
    }, { timeout: 300_000 });
  });
}

// ── responsive, long sessions ───────────────────────────────────────────────

/** A phone: the layout, turning it mid-round, pinch to zoom, a long run (TRC: Environment, Responsive, Performance). */
export function responsiveSuite(options: ConformanceOptions = {}): void {
  test.describe('conformance: phone and long sessions', () => {
    check(options, 'environment.mobile', 'on a phone the game loads, plays by touch, and offers no computer-only control', async (ctx) => {
      const { game, close } = await phone(ctx);
      try {
        await game.open();
        const spin = await game.control('spin');
        const size = game.page.viewportSize()!;
        if (spin?.rect && spin.visible) {
          expect(spin.rect.x >= 0 && spin.rect.y >= 0 && spin.rect.x + spin.rect.width <= size.width + 1 && spin.rect.y + spin.rect.height <= size.height + 1, 'the spin button is on the screen').toBe(true);
          const at = await game.state();
          await game.page.touchscreen.tap(spin.rect.x + spin.rect.width / 2, spin.rect.y + spin.rect.height / 2);
          await game.waitForEvent({ type: 'round:start' }, { since: at.seq, what: 'a round started by a tap', timeout: 5000 });
        } else taken(await game.act('spin'), 'spin');
        await game.finishRound();
        expect(await game.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the page is no wider than the screen').toBe(true);
        const menu = await game.menu();
        if (menu) expect(menu.flatMap((s) => s.rows).filter((r) => r.id === 'spacebar').map((r) => r.label), 'spacebar to spin in a phone\'s menu').toEqual([]);
        return menu ? 'played by touch; the menu has no spacebar row' : 'played by touch; the game has a menu of its own, look for computer-only rows by hand';
      } finally {
        await close();
      }
    });

    check(options, 'responsive.pinch', 'on a phone pinch to zoom is off', async (ctx) => {
      const { game, close } = await phone(ctx);
      try {
        await game.open();
        const found = await game.page.evaluate(() => {
          const meta = document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '';
          const surface = document.querySelector('canvas') ?? document.body;
          return { meta, touchAction: getComputedStyle(surface).touchAction, body: getComputedStyle(document.body).touchAction };
        });
        const byMeta = /user-scalable\s*=\s*(no|0)/i.test(found.meta) || /maximum-scale\s*=\s*1(\.0*)?(\s|,|$)/i.test(found.meta);
        const byCss = [found.touchAction, found.body].some((v) => v === 'none' || (v !== 'auto' && !/pinch-zoom/.test(v)));
        expect(byMeta || byCss, `the viewport says "${found.meta}", the game surface has touch-action "${found.touchAction}"`).toBe(true);
        return byMeta ? 'the viewport forbids scaling' : `touch-action: ${found.touchAction}`;
      } finally {
        await close();
      }
    });

    check(
      options,
      'responsive.rotate',
      'the phone is turned during a spin, a win show and a bonus: the round ends right and the bar is on the screen',
      async (ctx) => {
        const upright = ctx.options.phone ?? { width: 390, height: 844 };
        const sideways = { width: upright.height, height: upright.width };
        const { game, close } = await phone(ctx, upright);
        try {
          await game.open();
          await mockOnly(game);
          let turned = false;
          const turn = async (): Promise<void> => {
            turned = !turned;
            await game.page.setViewportSize(turned ? sideways : upright);
          };
          const fits = async (when: string): Promise<void> => {
            const size = game.page.viewportSize()!;
            for (const id of ['spin', 'game']) {
              const c = await game.control(id);
              if (!c?.rect || !c.visible) continue;
              expect(c.rect.width > 0 && c.rect.height > 0 && c.rect.x >= -1 && c.rect.y >= -1 && c.rect.x + c.rect.width <= size.width + 1 && c.rect.y + c.rect.height <= size.height + 1, `the "${id}" control is on the screen ${when} (${JSON.stringify(c.rect)} in ${size.width}x${size.height})`).toBe(true);
            }
          };
          const moments: Array<{ tag: CaseTag; what: string; at: (e: TimelineEvent) => boolean }> = [
            { tag: 'small', what: 'during a spin', at: (e) => e.type === 'hud:spin' && e.face === 'stoppable' },
            { tag: 'small', what: 'during the win show', at: (e) => e.type === 'step' && e.kind === 'wins' && e.edge === 'start' },
            { tag: 'big', what: 'during a big win', at: (e) => e.type === 'step' && e.kind === 'bigwin' && e.edge === 'start' },
            { tag: 'bonus', what: 'during free spins', at: (e) => e.type === 'turbo' && e.what === 'spin' },
          ];
          // A portrait only game does not lay out sideways: on a phone held sideways it shows its
          // turn prompt and waits under it (docs/PORTRAIT.md). There the prompt must come up, and
          // the round is played out once the phone is upright again.
          const hasPrompt = await game.page.evaluate(() => !!document.querySelector('.ap-portrait__turn'));
          const promptUp = (): Promise<boolean> => game.page.evaluate(() => !!document.querySelector('[data-turn="true"]'));
          let prompts = 0;
          const done: string[] = [];
          for (const m of moments) {
            const c = await pick(game, m.tag);
            if (!c) continue;
            if (m.tag === 'bonus') await game.setTurbo(1);
            const before = await game.state();
            await game.startRound(c.id);
            const hit = await game.playUntil(m.at, { since: before.seq, timeout: 240_000 });
            if (hit) {
              await turn();
              done.push(m.what);
              if (hasPrompt && turned) {
                await expect.poll(promptUp, { timeout: 5000, message: `the turn prompt of a portrait only game, after a turn ${m.what}` }).toBe(true);
                prompts++;
                await turn();
                await expect.poll(promptUp, { timeout: 5000, message: `the turn prompt is gone once the phone is upright again, after a turn ${m.what}` }).toBe(false);
              }
            }
            const { round } = await game.finishRound({ timeout: 300_000 });
            expect(round.totalWin, `the win of the round turned ${m.what}`).toBeCloseTo(c.payout * before.bet, 6);
            expect((await game.state()).balance).toBeCloseTo(round.serverBalance!, 6);
            await fits(`after a turn ${m.what}`);
          }
          expect(game.errors().filter((p) => p.kind === 'pageerror'), 'uncaught errors').toEqual([]);
          return `turned ${done.join(', ')}${prompts ? `; a portrait only game: its turn prompt came up ${prompts} time${prompts === 1 ? '' : 's'} and each round went on upright` : ''}`;
        } finally {
          await close();
        }
      },
      { timeout: 600_000 },
    );

    check(
      options,
      'soak',
      'a long autoplay run: frames do not get slower, and nothing piles up on the stage',
      async ({ game, options: o }) => {
        const rounds = Math.max(12, o.soakRounds ?? 40);
        await game.open();
        await mockOnly(game);
        await game.setTurbo(2);
        const win = (await pick(game, 'small')) ?? (await pick(game, 'no-win'));
        if (!win) throw new Skip('the math has no round to repeat');
        for (let i = 0; i < rounds + 4; i++) await game.mock('forceRow', win.mode, win.row);
        const { seq } = await game.state();
        await game.probe({ frames: true });
        taken(await game.autoplay(rounds), 'autoplay');
        const third = Math.floor(rounds / 3);
        await game.waitForEvent((e) => e.type === 'round:end' && e.round >= third, { since: seq, what: `${third} rounds`, timeout: 300_000 });
        const early = await game.probe();
        await game.waitForEvent((e) => e.type === 'round:end' && e.round >= rounds - third, { since: seq, what: `${rounds - third} rounds`, timeout: 600_000 });
        await game.probe(); // the middle of the run is not compared
        await game.waitForState((s) => !s.autoplay.active && s.idle, { what: 'the run to end', timeout: 600_000 });
        const late = await game.probe();
        expect(roundsOf(await game.timeline({ since: seq })).length).toBe(rounds);
        if (early.frames && late.frames && early.frames.count > 20 && late.frames.count > 20) expect(late.frames.avgMs, `a frame took ${early.frames.avgMs.toFixed(1)} ms early in the run and ${late.frames.avgMs.toFixed(1)} ms at its end`).toBeLessThan(early.frames.avgMs * 1.5 + 4);
        if (early.displayObjects !== null && late.displayObjects !== null) expect(late.displayObjects, `display objects: ${early.displayObjects} early, ${late.displayObjects} at the end`).toBeLessThanOrEqual(Math.ceil(early.displayObjects * 1.1) + 5);
        if (early.tickerListeners !== null && late.tickerListeners !== null) expect(late.tickerListeners, `ticker callbacks: ${early.tickerListeners} early, ${late.tickerListeners} at the end`).toBeLessThanOrEqual(early.tickerListeners + 2);
        expect(late.domNodes, `DOM nodes: ${early.domNodes} early, ${late.domNodes} at the end`).toBeLessThanOrEqual(early.domNodes + 20);
        return `${rounds} rounds; frame ${early.frames?.avgMs.toFixed(1) ?? '?'} ms then ${late.frames?.avgMs.toFixed(1) ?? '?'} ms; display objects ${early.displayObjects ?? '?'} then ${late.displayObjects ?? '?'}`;
      },
      { timeout: 900_000 },
    );
  });
}

// ── the TRC report ──────────────────────────────────────────────────────────

const readJson = <T>(file: string): T | null => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
};

/** What the run's browser rendered with and how its loads went: the frame every timing of the report is read in. */
export interface RunEnvironment {
  /** The WebGL renderer(s) of the run's browsers. */
  renderers: string[];
  /** A software renderer drew the game: loads and frame times are the renderer's, not the game's. */
  software: boolean;
  loads: number;
  slowestLoadMs: number | null;
  longestFrameMs: number | null;
  /** Loads that logged an error, each with the test it happened in. Row 23 fails on any. */
  loadErrors?: Array<{ test: string; error: string }>;
}

export function formatEnvironment(env: RunEnvironment): string {
  if (!env.loads) return 'no page of this run loaded the game';
  const lines = [`rendered with: ${env.renderers.join('; ') || 'no WebGL'} (${env.software ? 'SOFTWARE' : 'a real GPU'})`];
  if (env.slowestLoadMs !== null) lines.push(`${env.loads} loads; the slowest was playable ${env.slowestLoadMs} ms after the page opened, the longest gap between frames ${env.longestFrameMs ?? '?'} ms`);
  for (const e of env.loadErrors ?? []) lines.push(`a load logged an error: ${e.error} (in "${e.test}")`);
  if (env.software) lines.push('warning: a software renderer drew the game, so every load and frame time here is the renderer\'s. Launch the browser with gpuArgs() on a machine with a GPU.');
  return lines.join('\n');
}

/** Build the 68-row report from what a run left in its output folder. */
export async function buildTrcReport(dir: string, options: ConformanceOptions = {}): Promise<{ report: TrcReport; audit: AuditReport | null; environment: RunEnvironment }> {
  const loads: Array<GameLoad & { test?: string }> = [];
  const loadsDir = join(dir, 'loads');
  if (existsSync(loadsDir)) {
    for (const name of readdirSync(loadsDir).sort()) {
      const load = readJson<GameLoad & { test?: string }>(join(loadsDir, name));
      if (load) loads.push(load);
    }
  }
  const renderers = [...new Set(loads.map((l) => l.renderer).filter((r): r is string => !!r))];
  const timed = loads.filter((l) => l.sinceLoadMs !== null);
  const environment: RunEnvironment = {
    renderers,
    software: loads.length > 0 && loads.some((l) => isSoftwareRenderer(l.renderer)),
    loads: loads.length,
    slowestLoadMs: timed.length ? Math.max(...timed.map((l) => l.sinceLoadMs!)) : null,
    longestFrameMs: timed.length ? Math.max(...timed.map((l) => l.longestFrameMs ?? 0)) : null,
  };
  const loadErrors = loads.filter((l) => l.errors?.length).map((l) => ({ test: l.test ?? '?', error: l.errors![0]! }));
  if (loadErrors.length) environment.loadErrors = loadErrors;
  const checks: Record<string, TrcCheckResult> = {};
  const checksDir = join(dir, 'checks');
  if (existsSync(checksDir)) {
    for (const name of readdirSync(checksDir)) {
      const c = readJson<{ kind: 'browser'; ref: string } & TrcCheckResult>(join(checksDir, name));
      if (c) checks[trcKey(c.kind, c.ref)] = { status: c.status, ...(c.note ? { note: c.note } : {}) };
    }
  }
  // Row 23 is every load of the run, not only the one its own check made: an error while any test's
  // page loaded fails it.
  if (loadErrors.length) {
    const first = loadErrors[0]!;
    checks[trcKey('browser', 'load.clean')] = { status: 'fail', note: `${loadErrors.length} of ${loads.length} loads logged an error: ${first.error} (in "${first.test}")` };
  }
  if (options.headless) {
    const headless = readJson<Record<string, TrcCheckResult>>(resolve(options.headless));
    for (const [ref, result] of Object.entries(headless ?? {})) checks[trcKey('headless', ref)] = result;
  }
  if (options.root) Object.assign(checks, await staticChecks({ root: resolve(options.root), ...(options.math ? { math: resolve(options.math) } : {}), ...(options.thumbnails ? { thumbnails: resolve(options.thumbnails) } : {}) , ...(options.languages ? { languages: options.languages } : {}), ...(options.locales ? { locales: resolve(options.locales) } : {}) }));
  const audits: AuditReport[] = [];
  const auditsDir = join(dir, 'audits');
  if (existsSync(auditsDir)) {
    for (const name of readdirSync(auditsDir)) {
      const a = readJson<AuditReport>(join(auditsDir, name));
      if (a) audits.push(a);
    }
  }
  const audit = audits.length ? mergeAudits(audits) : null;
  return { report: trcReport({ audit, checks, ...(options.waive ? { waive: options.waive } : {}), ...(options.known ? { known: options.known } : {}) }), audit, environment };
}

/** Real rounds of every kind the math has, audited on the timeline, and the 68-row report of the whole run. Put it last. */
export function trcSuite(options: ConformanceOptions = {}): void {
  test.describe('conformance: TRC', () => {
    test('the representative rounds of the math play in the browser and pass the timeline audit', async ({ game }) => {
      test.setTimeout(900_000);
      await game.open();
      if ((await game.state()).transport !== 'mock') test.skip(true, 'needs the mock RGS and the math folder');
      const speed = options.roundsSpeed ?? 1;
      if (speed) await game.setTurbo(speed);
      const cases = await game.cases();
      // By what a mode is in the math's own config (a spin, a boost, a purchase), never by its name.
      const want: Array<[TestCase['modeType'], CaseTag]> = [
        ['None', 'no-win'],
        ['None', 'small'],
        ['None', 'big'],
        ['None', 'bonus'],
        ['None', 'retrigger'],
        ['LuckyBet', 'small'],
        ['Purchase', 'dead-bonus'],
      ];
      const list: TestCase[] = [];
      for (const [type, tag] of want) {
        const c = cases.find((x) => x.modeType === type && x.tags.includes(tag)) ?? (type === 'Purchase' ? cases.find((x) => x.modeType === type) : undefined);
        if (c && !list.includes(c)) list.push(c);
      }
      // and every round the game names itself (`testing: { scenarios }`)
      for (const c of cases) if (c.tags.includes('scenario') && !list.includes(c)) list.push(c);
      // a round of many free spins and cascades takes its time: the budget grows with the list
      test.setTimeout(300_000 + list.length * 240_000);
      const played: string[] = [];
      for (const c of list) {
        const before = await game.state();
        const { round } = await game.playRound(c.id, { timeout: 420_000 });
        expect(round.totalWin, `${c.label}: the win`).toBeCloseTo(c.payout * before.bet, 6);
        expect(round.stake, `${c.label}: the stake`).toBeCloseTo(c.cost * before.bet, 6);
        expect((await game.state()).balance, `${c.label}: the balance`).toBeCloseTo(before.balance - c.cost * before.bet + c.payout * before.bet, 6);
        played.push(c.id);
      }
      const audit = await game.audit();
      await test.info().attach('rounds.txt', { body: `${played.join(', ')}\n${formatAudit(audit, { all: true })}`, contentType: 'text/plain' });
      expect(audit.ok, formatAudit(audit)).toBe(true);
    });

    test('the TRC report: 68 rows, none failing', async ({}, testInfo) => {
      const dir = trcDir(testInfo);
      const { report, audit, environment } = await buildTrcReport(dir, options);
      mkdirSync(dir, { recursive: true });
      const text = `${formatTrc(report)}\n\n${formatEnvironment(environment)}`;
      writeFileSync(join(dir, 'report.json'), JSON.stringify({ report, audit, environment }, null, 2));
      writeFileSync(join(dir, 'report.txt'), `${text}\n`);
      await testInfo.attach('trc-report.txt', { body: text, contentType: 'text/plain' });
      // eslint-disable-next-line no-console
      console.log(`\n${text}\n`);
      expect(report.rows).toHaveLength(68);
      expect(report.rows.filter((r) => r.status === 'fail').map((r) => `${r.n} ${r.check}: ${r.checks.find((c) => c.status === 'fail')?.note ?? ''}`), 'rows of the checklist that fail').toEqual([]);
      // a row marked known that passed with every check run is fixed: its entry goes
      const fixed = report.rows.filter((r) => options.known?.[r.n] !== undefined && r.status === 'pass' && r.checks.every((c) => c.kind === 'manual' || c.status === 'pass' || c.status === 'waived'));
      expect(fixed.map((r) => `${r.n} ${r.check}`), 'rows listed in `known` that pass now: take them out of the list').toEqual([]);
    });
  });
}

/** Every conformance suite, in an order that ends with the TRC report. */
export function conformance(options: ConformanceOptions = {}): void {
  const on = (name: NonNullable<ConformanceOptions['suites']>[number]): boolean => !options.suites || options.suites.includes(name);
  if (on('money')) moneySuite(options);
  if (on('session')) sessionSuite(options);
  if (on('autoplay')) autoplaySuite(options);
  if (on('skips')) skipsSuite(options);
  if (on('menu')) menuSuite(options);
  if (on('responsive')) responsiveSuite(options);
  if (on('trc')) trcSuite(options);
}
