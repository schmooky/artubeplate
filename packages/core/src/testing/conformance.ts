// The headless conformance pack: the rows of Artube's checklist that a whole game can be checked
// against without a browser, as a list of checks any test runner can run.
//
//   import { afterAll, it } from 'vitest';
//   import { createScenario, headlessConformance } from '@artubeplate/core/testing';
//
//   const pack = headlessConformance({ scenario: (mock) => createScenario({ game, math, mock }) });
//   for (const check of pack.checks) it(check.title, check.run, check.timeout);
//   afterAll(() => writeFileSync('test-results/trc-headless.json', JSON.stringify(pack.results())));
//
// Each check boots the game on the mock RGS with a virtual clock, plays rounds picked from the
// game's own math (a round with no win, a small win, a bonus: whatever the math calls them), and
// throws with a sentence when the game does not do what the row asks. Nothing here names a mode,
// a row, a symbol or a payout. A check the game cannot have (it has no bonus, no bet ladder)
// reports itself as skipped with the reason; one the game leaves out on purpose is listed in
// `skip` with its reason. The results go to the TRC report as its headless rows.

import type { MockRgsOptions } from '../rgs/MockRgs';
import { formatAudit } from './audit';
import type { TestCase } from './cases';
import type { BridgeNotice } from './kit';
import { formatMatrix, resizeMatrix } from './matrix';
import { soak, type Moment, type Scenario } from './scenario';
import { roundsOf, type Timeline, type TimelineEvent } from './timeline';
import { TRC, type TrcCheckResult } from './trc';

export interface HeadlessCheck {
  /** The name the checklist manifest knows it by (src/testing/trc.ts). */
  ref: string;
  /** The rows of the checklist it stands for. */
  rows: number[];
  title: string;
  /** How long a test runner should give it, ms. */
  timeout: number;
  run(): Promise<void>;
}

export interface HeadlessConformanceOptions {
  /**
   * A new game on the mock RGS, for one check: `(mock) => createScenario({ game, math, mock })`.
   * `mock` is what the check needs of the server (a balance, a currency, a free rounds campaign).
   */
  scenario: (mock?: Omit<MockRgsOptions, 'math'>) => Promise<Scenario>;
  /** Checks this game leaves out, each with the reason. They show as skipped in the report. */
  skip?: Record<string, string>;
  /** Rounds of the long session check. Default 200, what the checklist asks for. */
  soakRounds?: number;
}

export interface HeadlessConformance {
  checks: HeadlessCheck[];
  /** What has run so far, by ref: what the TRC report takes as its headless results. */
  results(): Record<string, TrcCheckResult>;
  /** Every check has a result. */
  complete(): boolean;
}

/** The game cannot have this check: it is skipped, with the sentence as the reason. */
class NotApplicable extends Error {}

function need(ok: unknown, message: string | (() => string)): asserts ok {
  if (!ok) throw new Error(typeof message === 'function' ? message() : message);
}
const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) <= eps;
const amount = (n: number): string => String(Math.round(n * 1e6) / 1e6);
const spinsSent = (t: Timeline): number => t.events.filter((e) => e.type === 'request' && e.method === 'spin').length;
/** The amount a readout shows, as a number. */
const amountIn = (text: string | undefined): number => {
  const digits = (text ?? '').replace(/[^0-9.,-]/g, '').replace(/,/g, '');
  return digits ? Number.parseFloat(digits) : Number.NaN;
};
/** The reels spin and the answer is in: the round button would stop them. */
const SPINNING: Moment = { event: 'hud:spin', where: (e) => e.type === 'hud:spin' && e.face === 'stoppable' };
/** A free spin starts (`ctx.turbo.spin()`). */
const FREE_SPIN: Moment = { event: 'turbo', where: (e) => e.type === 'turbo' && e.what === 'spin' };

interface Picked {
  /** A round of a spin mode with no feature: a loss where the math has one, else a small win. */
  plain: TestCase;
  /** A loss. Null when every round of the math pays. */
  dead: TestCase | null;
  /** A small win with no feature. */
  small: TestCase;
  /** A round of a spin mode with free spins. Null when the game has none. */
  bonus: TestCase | null;
  /** The modes that are bought. */
  buys: string[];
}

async function pick(s: Scenario): Promise<Picked> {
  const cases = await s.bridge.cases();
  const spins = cases.filter((c) => c.modeType === 'None');
  const tagged = (tag: string): TestCase | null => spins.find((c) => c.tags.includes(tag as never) && !c.feature) ?? null;
  const dead = tagged('no-win');
  const small = tagged('small') ?? spins.find((c) => !c.feature && c.payout > 0) ?? null;
  const plain = dead ?? small;
  if (!plain || !small) throw new NotApplicable('the math has no round without a feature in a mode played by a spin');
  return { plain, dead, small, bonus: spins.find((c) => c.feature) ?? null, buys: [...new Set(cases.filter((c) => c.modeType === 'Purchase').map((c) => c.mode))] };
}

const force = (s: Scenario, c: TestCase, times = 1): void => {
  for (let i = 0; i < times; i++) s.rgs.forceRow(c.mode, c.row);
};
/** A notice that asks something (it has buttons and is not busy). */
const asking = (s: Scenario, not?: number): BridgeNotice | undefined => s.state().notices.find((n) => !n.busy && n.actions.length > 0 && n.id !== not);
const counterValues = (events: readonly TimelineEvent[], target: string): number[] => events.flatMap((e) => (e.type === 'counter' && e.target === target ? [e.value] : []));
const auditOf = (s: Scenario): void => {
  const audit = s.audit();
  need(audit.ok, () => formatAudit(audit));
};
const rulePassed = (s: Scenario, id: string): void => {
  const r = s.audit().results.find((x) => x.id === id);
  need(r && r.status !== 'fail', () => `the audit rule ${id} failed: ${r?.findings[0]?.message ?? 'no such rule'}`);
};
/** The money a round of this case moves at this bet: what it costs and what it pays. */
const moneyOf = (c: TestCase, bet: number): { stake: number; win: number } => ({ stake: c.cost * bet, win: c.payout * bet });

type Boot = (mock?: Omit<MockRgsOptions, 'math'>) => Promise<Scenario>;

/** Accept the free rounds offer and play the campaign to its closing notice. */
async function campaign(s: Scenario, maxMs = 600_000): Promise<void> {
  await s.advance(100);
  const offer = asking(s);
  need(offer && offer.actions.length >= 2, 'a session with a free rounds campaign did not offer it (a notice with two answers)');
  s.act('answer', { id: offer.id, index: 0 });
  // the closing notice comes up inside the last round: that round ends when it is answered
  const done = await s.until(() => !!asking(s, offer.id), maxMs);
  need(done, 'the campaign did not get to its closing notice');
}

const CHECKS: Array<{ ref: string; title: string; timeout?: number; run: (boot: Boot, options: HeadlessConformanceOptions) => Promise<void> }> = [
  {
    ref: 'resize-matrix',
    title: 'a resize during a spin, a win show, a big win and a bonus leaves the round right',
    timeout: 120_000,
    async run(boot) {
      const s = await boot({ balance: 1_000_000 });
      const rows = await resizeMatrix(s);
      const bad = rows.filter((r) => !r.ok);
      need(!bad.length, () => formatMatrix(bad));
      need(rows.some((r) => r.reached), 'no moment of the resize matrix was reached: the round never got to a stoppable spin');
    },
  },
  {
    ref: 'spin.rapid-presses',
    title: 'five presses in one tick send one request and take the bet once; a press mid-round starts nothing',
    async run(boot) {
      const s = await boot();
      const { plain } = await pick(s);
      force(s, plain, 2);
      const before = s.state();
      const taken = Array.from({ length: 5 }, () => s.act('spin').ok).filter(Boolean).length;
      need(taken === 1, `of five presses of spin in one tick, ${taken} were taken`);
      await s.advance(100);
      need(!s.act('spin').ok, 'a press of spin while the round played was taken as a spin');
      await s.idle();
      const t = s.timeline();
      need(spinsSent(t) === 1, `${spinsSent(t)} spin requests were sent`);
      need(roundsOf(t).length === 1, `${roundsOf(t).length} rounds played`);
      const { stake, win } = moneyOf(plain, before.bet);
      need(near(s.state().balance, before.balance - stake + win), `the balance is ${amount(s.state().balance)}; one round from ${amount(before.balance)} leaves ${amount(before.balance - stake + win)}`);
      need(s.rgs.forced.length === 1, 'the second round that was lined up was drawn too');
      rulePassed(s, 'spin.never-twice');
    },
  },
  {
    ref: 'lock',
    title: 'during a spin: no bet change, no buy, no autoplay, no second spin; stop fast forwards; the menu may open',
    async run(boot) {
      const s = await boot();
      const { small, buys } = await pick(s);
      await s.start(small.id);
      need(await s.when(SPINNING), 'the round never got to a spin that can be stopped');
      const before = s.state();
      const step = before.betIndex + 1 < before.bets.length ? 1 : -1;
      if (before.bets.length > 1) need(!s.act('setBet', { step }).ok, 'the bet could be changed during a spin');
      for (const id of buys) need(!s.act('buy', { id }).ok, `"${id}" could be bought during a spin`);
      need(!s.act('autoplay', { count: 10 }).ok, 'autoplay could be started during a spin');
      need(!s.act('spin').ok, 'a second spin was taken during a spin');
      need(s.state().bet === before.bet, 'the bet moved during a spin');
      if (s.act('openMenu').ok) s.act('closeMenu');
      need(s.act('stop').ok, 'stop was not taken while the reels spun');
      const r = await s.play(null);
      need(!r.problems.length, () => r.problems.join('; '));
      need(spinsSent(r.timeline) <= 1, 'more than one spin request was sent');
      if (before.bets.length > 1) {
        need(s.act('setBet', { step }).ok, 'the bet stayed locked after the round');
        await s.advance(0);
        need(s.state().betIndex === before.betIndex + step, 'the bet did not move after the round');
      }
    },
  },
  {
    ref: 'lock.in-feature',
    title: 'during free spins: no bet change, no buy, no autoplay, no spin; a skip only where the game allows it',
    timeout: 60_000,
    async run(boot) {
      const s = await boot({ balance: 1_000_000 });
      const { bonus, buys } = await pick(s);
      if (!bonus) throw new NotApplicable('the math has no free spins in a mode played by a spin');
      await s.start(bonus.id);
      need(await s.when(FREE_SPIN), 'no free spin started (ctx.turbo.spin() is called at the start of each)');
      need(s.state().feature, 'a free spin plays and the game has not marked the bonus (ctx.turbo.feature(true))');
      const before = s.state();
      if (before.bets.length > 1) need(!s.act('setBet', { step: before.betIndex > 0 ? -1 : 1 }).ok, 'the bet could be changed during free spins');
      for (const id of buys) need(!s.act('buy', { id }).ok, `"${id}" could be bought during free spins`);
      need(!s.act('autoplay', { count: 10 }).ok, 'autoplay could be started during free spins');
      need(!s.act('spin').ok, 'a spin was taken during free spins');
      if (!s.timeline().meta.bonusSkip) {
        need(!s.act('stop').ok, 'stop was taken during free spins, and the game does not allow skipping its bonus');
        need(!s.act('skip').ok, 'a skip was taken during free spins, and the game does not allow skipping its bonus');
      }
      need(s.state().bet === before.bet, 'the bet moved during free spins');
      const r = await s.play(null, { maxMs: 1_800_000 });
      need(!r.problems.length, () => r.problems.join('; '));
    },
  },
  {
    ref: 'autoplay',
    title: 'a count starts a run, the count goes down, stop ends it',
    async run(boot) {
      const s = await boot();
      const { plain } = await pick(s);
      force(s, plain, 10);
      const before = s.state();
      need(s.act('autoplay', { count: 10 }).ok, 'autoplay with a count of 10 did not start');
      need(s.state().autoplay.active && s.state().autoplay.remaining === 10, 'the run did not show 10 rounds to play');
      await s.when({ event: 'round:end', nth: 3 });
      await s.when({ event: 'round:start' });
      await s.advance(0);
      const left = s.state().autoplay.remaining;
      need(left >= 6 && left <= 7, `with three rounds played and the fourth in play the run shows ${left} to come`);
      need(s.act('stopAutoplay').ok, 'stop was not taken during the run');
      await s.idle();
      await s.advance(3000);
      need(!s.state().autoplay.active, 'the run went on after stop');
      const rounds = roundsOf(s.timeline()).length;
      need(rounds === 4, `${rounds} rounds played; the run was stopped during the fourth`);
      const { stake, win } = moneyOf(plain, before.bet);
      need(near(s.state().balance, before.balance + 4 * (win - stake)), `the balance is ${amount(s.state().balance)} after four rounds from ${amount(before.balance)}`);
      auditOf(s);
    },
  },
  {
    ref: 'autoplay.low-balance',
    title: 'the next bet is more than the balance: the run stops and says insufficient funds, nothing more is sent',
    async run(boot) {
      const first = await boot();
      const { dead } = await pick(first);
      if (!dead) throw new NotApplicable('every round of the math pays: the balance cannot be run down');
      const stake = moneyOf(dead, first.state().bet).stake;
      first.dispose();
      const s = await boot({ balance: stake * 2.5 });
      force(s, dead, 5);
      need(s.act('autoplay', { count: 10 }).ok, 'autoplay did not start');
      need(await s.until(() => !s.state().autoplay.active && s.state().idle, 120_000), 'the run did not stop when the balance ran out');
      const t = s.timeline();
      need(spinsSent(t) === 2, `${spinsSent(t)} spins were sent with a balance of two and a half bets`);
      need(near(s.state().balance, stake * 0.5), `the balance is ${amount(s.state().balance)}, not the half bet that was left`);
      need(t.events.some((e) => e.type === 'error' && e.code === 'ERR_IPB'), 'the game did not say insufficient funds');
      need(s.state().dialog !== null || s.state().notices.length > 0, 'nothing on screen says why the run stopped');
    },
  },
  {
    ref: 'errors.insufficient-funds',
    title: 'a balance below the bet: no spin, nothing deducted, nothing sent, insufficient funds on screen',
    async run(boot) {
      const first = await boot();
      const half = first.state().bet * 0.5;
      first.dispose();
      const s = await boot({ balance: half });
      s.act('spin');
      await s.advance(500);
      const t = s.timeline();
      need(spinsSent(t) === 0, 'a spin was sent with a balance below the bet');
      need(near(s.state().balance, half) && s.state().idle, 'the balance moved, or the game is not back at idle');
      need(t.events.some((e) => e.type === 'error' && e.code === 'ERR_IPB'), 'the game did not say insufficient funds');
      need(s.state().dialog !== null || s.state().notices.length > 0, 'nothing on screen says insufficient funds');
    },
  },
  {
    ref: 'errors.server-500',
    title: 'a server error: no crash, a message, and the bet is back',
    async run(boot) {
      const s = await boot();
      const { plain } = await pick(s);
      const before = s.state().balance;
      s.rgs.failNext(500);
      s.act('spin');
      await s.advance(1500);
      const notice = asking(s);
      need(notice, 'a server error showed no message the player can answer');
      s.act('answer', { id: notice.id, index: 0 });
      await s.idle();
      need(near(s.state().balance, before), `the balance is ${amount(s.state().balance)} after a spin the server refused; it was ${amount(before)}`);
      const r = await s.play(plain.id);
      need(!r.problems.length, () => `the round after the error: ${r.problems.join('; ')}`);
    },
  },
  {
    ref: 'session.no-answer',
    title: 'no answer to a spin: a waiting message, a reconnect, the balance from the session; the spin is never sent again',
    async run(boot) {
      const s = await boot();
      const { plain, small } = await pick(s);
      const before = s.state();
      force(s, small);
      s.rgs.simulateNoAnswer({ played: true });
      s.act('spin');
      need(await s.until(() => !!asking(s), 120_000), 'after a spin with no answer the game never came back with the last round');
      const t = s.timeline();
      need(spinsSent(t) === 1, `the spin was sent ${spinsSent(t)} times`);
      need(t.events.filter((e) => e.type === 'notice').length >= 2, 'no waiting or reconnecting message was shown');
      const { stake, win } = moneyOf(small, before.bet);
      need(near(s.state().balance, before.balance - stake + win, 0.011), `the balance is ${amount(s.state().balance)}; the server has ${amount(before.balance - stake + win)}`);
      rulePassed(s, 'net.waiting-notice');
      rulePassed(s, 'spin.never-twice');
      const offer = asking(s)!;
      s.act('answer', { id: offer.id, index: offer.actions.length - 1 });
      await s.idle();
      const r = await s.play(plain.id);
      need(!r.problems.length, () => `the round after the reconnect: ${r.problems.join('; ')}`);
    },
  },
  {
    ref: 'session.outage-in-autoplay',
    title: 'a connection lost during autoplay cancels the run: nothing plays on after the reconnect',
    async run(boot) {
      const s = await boot();
      const { plain } = await pick(s);
      force(s, plain, 10);
      need(s.act('autoplay', { count: 10 }).ok, 'autoplay did not start');
      await s.when({ event: 'round:end', nth: 2 });
      s.rgs.simulateOutage(6000, { at: 'now' });
      await s.advance(500);
      need(!s.state().autoplay.active, 'the run was still on with the connection lost');
      need(s.state().notices.length > 0, 'nothing on screen says the connection is lost');
      const played = s.state().round;
      await s.advance(30_000);
      need(s.state().idle && s.state().round === played, 'a round played after the reconnect: the run was not cancelled');
      need(!s.state().autoplay.active && !s.state().notices.length, 'the run came back, or a message was left on screen');
      const r = await s.play(plain.id);
      need(!r.problems.length, () => `the round after the reconnect: ${r.problems.join('; ')}`);
    },
  },
  {
    ref: 'session.reconnect',
    title: 'a reconnect reads the session again: the balance is the server\'s',
    async run(boot) {
      const s = await boot();
      const wallet = Math.round(s.state().balance * 43.21) / 100;
      s.rgs.setBalance(wallet);
      void s.rgs.simulateReconnect(800);
      await s.advance(5000);
      need(near(s.state().balance, wallet) && s.state().idle, `after the reconnect the balance is ${amount(s.state().balance)}; the server has ${amount(wallet)}`);
      need(s.timeline().events.some((e) => e.type === 'response' && e.method === 'session' && e.ok), 'the session was not read again');
    },
  },
  {
    ref: 'frc',
    title: 'accepting the free rounds: they play by themselves, the counter counts them down, the total is shown at the end',
    async run(boot) {
      const s = await boot({ frc: { rounds: 3 } });
      const { plain, small } = await pick(s);
      const before = s.state().balance;
      force(s, small, 3);
      await campaign(s);
      const t = s.timeline();
      const rounds = roundsOf(t);
      need(rounds.length === 3 && rounds.every((r) => r.freeRound), `${rounds.length} rounds played, ${rounds.filter((r) => r.freeRound).length} of them free rounds; the campaign has 3`);
      need(!t.events.some((e) => e.type === 'input' && e.action === 'spin'), 'a press of spin started a campaign round: they play by themselves');
      const counter = counterValues(t.events, 'freeRounds');
      need(counter.join() === '3,2,1,0', `the free rounds counter read ${counter.join(', ') || 'nothing'}; it counts 3, 2, 1, 0`);
      const won = rounds.reduce((sum, r) => sum + (r.totalWin ?? 0), 0);
      need(near(s.state().balance, before + won, 0.011), `the balance is ${amount(s.state().balance)}; the campaign pays the bets, so it is ${amount(before + won)}`);
      const closing = asking(s)!;
      s.act('answer', { id: closing.id, index: 0 });
      await s.idle();
      auditOf(s);
      rulePassed(s, 'frc.counter');
      const r = await s.play(plain.id);
      need(r.round && !r.round.freeRound && !r.problems.length, 'the round after the campaign was not a normal round');
    },
  },
  {
    ref: 'frc.decline',
    title: 'declining the free rounds: normal spins work and the offer does not come back in this session',
    async run(boot) {
      const s = await boot({ frc: { rounds: 3 } });
      const { small } = await pick(s);
      await s.advance(100);
      const offer = asking(s);
      need(offer && offer.actions.length >= 2, 'the campaign was not offered with a way to decline it');
      s.act('answer', { id: offer.id, index: offer.actions.length - 1 });
      const r = await s.play(small.id);
      need(!r.problems.length, () => r.problems.join('; '));
      need(r.round && !r.round.freeRound, 'the round after declining was a free round');
      await s.advance(5000);
      need(!s.state().notices.length && !s.state().freeRounds.active, 'the offer came back, or the campaign started');
    },
  },
  {
    ref: 'frc.turbo',
    title: 'turbo can be switched on during a campaign, and the rounds after it are faster',
    async run(boot) {
      const s = await boot({ frc: { rounds: 4 } });
      const { small } = await pick(s);
      force(s, small, 4);
      await s.advance(100);
      const offer = asking(s);
      need(offer, 'the campaign was not offered');
      s.act('answer', { id: offer.id, index: 0 });
      await s.when({ event: 'round:end', nth: 2 });
      need(s.act('setTurbo', { level: 1 }).ok, 'turbo could not be switched on during the campaign');
      need(await s.until(() => !!asking(s, offer.id), 300_000), 'the campaign did not get to its closing notice');
      const rounds = roundsOf(s.timeline());
      need(rounds.length === 4, `${rounds.length} campaign rounds played of 4`);
      need(rounds[2]!.ms! < rounds[0]!.ms!, `the third round took ${rounds[2]!.ms} ms with turbo on; the first took ${rounds[0]!.ms} ms without`);
    },
  },
  {
    ref: 'frc.free-spins-first',
    title: 'free spins won inside a campaign play first, with no click, and then the campaign goes on',
    timeout: 60_000,
    async run(boot) {
      const s = await boot({ frc: { rounds: 3 } });
      const { plain, bonus } = await pick(s);
      if (!bonus) throw new NotApplicable('the math has no free spins in a mode played by a spin');
      force(s, bonus);
      force(s, plain, 2);
      await campaign(s, 1_800_000);
      const t = s.timeline();
      const rounds = roundsOf(t);
      need(rounds.length === 3, `${rounds.length} campaign rounds played of 3`);
      need(rounds[0]!.feature, 'the first campaign round won free spins and the game did not mark a bonus');
      need(rounds[0]!.end! <= rounds[1]!.start, 'the second campaign round started before the free spins were over');
      need(!t.events.some((e) => e.type === 'input' && (e.action === 'continue' || e.action === 'spin')), 'the free spins inside the campaign waited for a tap: give their screens autoContinueMs while ctx.turbo.autoplay is on');
      const waits = rounds[0]!.steps.filter((st) => st.data?.waits === 'player');
      need(!waits.length, () => `a screen waited for the player inside the campaign: ${waits.map((st) => st.label ?? st.kind).join(', ')}`);
      const counter = counterValues(t.events, 'freeRounds');
      need(counter.join() === '3,2,1,0', `the free rounds counter read ${counter.join(', ')}`);
      const closing = asking(s)!;
      s.act('answer', { id: closing.id, index: 0 });
      await s.idle();
      auditOf(s);
    },
  },
  {
    ref: 'refresh.spin',
    title: 'a reload during a spin: the balance afterwards is the spin\'s result, and the round is offered again',
    async run(boot) {
      const s = await boot();
      const { plain, small } = await pick(s);
      const before = s.state();
      const { stake, win } = moneyOf(small, before.bet);
      await s.start(small.id);
      need(await s.when(SPINNING), 'the round never got to a spin that can be stopped');
      need(near(s.state().balance, before.balance - stake), `while the reels spin the balance reads ${amount(s.state().balance)}; the bet is off and the win is not shown yet, so ${amount(before.balance - stake)}`);
      const after = await s.refresh();
      need(after.ready, 'the game did not load again');
      need(near(after.balance, before.balance - stake + win, 0.011), `after the reload the balance is ${amount(after.balance)}; the round's result is ${amount(before.balance - stake + win)}`);
      await s.advance(200);
      const offer = asking(s);
      need(offer, 'the round that was in play was not offered again');
      s.act('answer', { id: offer.id, index: 0 });
      const replay = await s.play(null);
      need(replay.round?.replay && near(replay.round.totalWin ?? 0, win, 0.011), 'the round shown again is not the one that was in play');
      need(near(s.state().balance, before.balance - stake + win, 0.011) && s.state().idle, 'showing the round again moved the balance');
      const r = await s.play(plain.id);
      need(!r.problems.length, () => `the round after it: ${r.problems.join('; ')}`);
    },
  },
  {
    ref: 'refresh.free-spins',
    title: 'a reload during free spins: the round is offered again from its start with the same result, and its counter is right',
    timeout: 60_000,
    async run(boot) {
      const s = await boot({ balance: 1_000_000 });
      const { bonus } = await pick(s);
      if (!bonus) throw new NotApplicable('the math has no free spins in a mode played by a spin');
      const before = s.state();
      const { stake, win } = moneyOf(bonus, before.bet);
      await s.start(bonus.id);
      need(await s.when(FREE_SPIN), 'no free spin started (ctx.turbo.spin() is called at the start of each)');
      await s.refresh();
      need(near(s.state().balance, before.balance - stake + win, 0.011), `after the reload the balance is ${amount(s.state().balance)}; the round's result is ${amount(before.balance - stake + win)}`);
      await s.advance(200);
      const offer = asking(s);
      need(offer, 'the round that was in play was not offered again');
      s.act('answer', { id: offer.id, index: 0 });
      const replay = await s.play(null, { maxMs: 1_800_000 });
      need(replay.round?.replay && replay.round.feature, 'the round shown again is not the bonus that was in play');
      need(near(replay.round.totalWin ?? 0, win, 0.011), `the round shown again won ${amount(replay.round.totalWin ?? 0)}; it won ${amount(win)}`);
      const counter = counterValues(replay.round.events, 'freeSpins');
      need(counter.length > 0 && counter[0]! > 0 && counter.at(-1) === 0, `the free spins counter of the round shown again read ${counter.join(', ') || 'nothing'}`);
      need(!replay.audit.failed.length, () => formatAudit(replay.audit));
      need(near(s.state().balance, before.balance - stake + win, 0.011), 'showing the round again moved the balance');
    },
  },
  {
    ref: 'refresh.campaign',
    title: 'a reload during a campaign: the rounds played stay played, the counter and the total go on from where they were',
    async run(boot) {
      const s = await boot({ frc: { rounds: 4 } });
      const { small } = await pick(s);
      const before = s.state().balance;
      force(s, small, 4);
      await s.advance(100);
      const offer = asking(s);
      need(offer, 'the campaign was not offered');
      s.act('answer', { id: offer.id, index: 0 });
      await s.when({ event: 'round:end', nth: 2 });
      need(await s.when(SPINNING), 'the third campaign round did not start');
      const bet = roundsOf(s.timeline())[0]!.totalWin! / (small.payout || 1);
      await s.refresh();
      await s.advance(300);
      need(s.state().freeRounds.remaining === 1, `after the reload ${s.state().freeRounds.remaining} free rounds are left; three of the four were played on the server`);
      const again = asking(s);
      if (again) s.act('answer', { id: again.id, index: 0 });
      need(await s.until(() => s.state().freeRounds.remaining === 0 && !!asking(s, again?.id), 300_000), 'the campaign did not get to its closing notice after the reload');
      need(near(s.state().balance, before + 4 * small.payout * bet, 0.011), `the balance is ${amount(s.state().balance)}; the four rounds won ${amount(4 * small.payout * bet)} on ${amount(before)}`);
    },
  },
  {
    ref: 'money.rounding',
    title: 'a wallet with more decimals than the currency shows is rounded down, at login, after a bet and after a win',
    async run(boot) {
      const wallet = 99999.6295; // a currency of three decimals, a wallet of four
      const s = await boot({ balance: wallet, currency: 'KWD' });
      const { plain, small } = await pick(s);
      const shown = (id: string): number => amountIn(s.bridge.controls().find((c) => c.id === id)?.text);
      if (Number.isNaN(shown('balance'))) throw new NotApplicable('the game registers no "balance" readout: the amount on screen cannot be read');
      const under = (what: string, real: number): void => {
        const on = shown('balance');
        need(on <= real + 1e-9 && real - on < 0.001 + 1e-9, `${what} the balance reads ${on}; the wallet has ${amount(real)}, and it is rounded down to the currency's unit`);
      };
      under('at login', wallet);
      const bet = s.state().bet;
      await s.start(plain.id);
      need(await s.when(SPINNING), 'the round never got to a spin that can be stopped');
      under('with the bet taken', wallet - moneyOf(plain, bet).stake);
      await s.play(null);
      const r = await s.play(small.id);
      need(!r.problems.length, () => r.problems.join('; '));
      under('after a win', s.state().balance);
      const real = wallet - moneyOf(plain, bet).stake + moneyOf(plain, bet).win - moneyOf(small, bet).stake + moneyOf(small, bet).win;
      need(s.state().balance <= real + 1e-9, `the balance is ${amount(s.state().balance)}, more than the wallet's ${amount(real)}`);
      const win = shown('win');
      if (!Number.isNaN(win)) need(win <= moneyOf(small, bet).win + 1e-9 && moneyOf(small, bet).win - win < 0.001 + 1e-9, `the win reads ${win}; the round won ${amount(moneyOf(small, bet).win)}`);
    },
  },
  {
    ref: 'soak',
    title: 'a long session leaves nothing behind: DOM nodes and pending timers are flat',
    timeout: 300_000,
    async run(boot, options) {
      const s = await boot({ balance: 10_000_000 });
      s.act('setTurbo', { level: 2 });
      const rounds = options.soakRounds ?? 200;
      const result = await soak(s, { rounds, script: { maxMs: 1_800_000 } });
      need(!result.problems.length, () => result.problems.join('; '));
      need(result.rounds === rounds, `${result.rounds} rounds played of ${rounds}`);
      const first = result.samples[0]!;
      const last = result.samples.at(-1)!;
      need(last.domNodes <= first.domNodes + 2, `the page had ${first.domNodes} DOM nodes after the first round and ${last.domNodes} after the last`);
      need(last.timers <= first.timers + 2, `${first.timers} timers were pending after the first round and ${last.timers} after the last`);
    },
  },
  {
    ref: 'speed.during-spin',
    title: 'a speed switched during a spin leaves that spin as it was; the next one is faster',
    async run(boot) {
      const s = await boot();
      const { small } = await pick(s);
      const normal = (await s.play(small.id)).round?.ms;
      need(normal, 'the round did not end');
      await s.start(small.id);
      need(await s.when(SPINNING), 'the round never got to a spin that can be stopped');
      need(s.act('setTurbo', { level: 1 }).ok, 'the speed could not be switched during a spin');
      const during = (await s.play(null)).round!.ms!;
      const after = (await s.play(small.id)).round!.ms!;
      need(Math.abs(during - normal) <= normal * 0.05 + 1, `the spin in play took ${during} ms after the switch; at the speed it started with it takes ${normal} ms`);
      need(after < normal, `the spin after the switch took ${after} ms; at normal speed it takes ${normal} ms`);
    },
  },
];

/** The refs of the pack, in the order they run. */
export const HEADLESS_CHECKS: readonly string[] = CHECKS.map((c) => c.ref);

/**
 * The headless checks of Artube's checklist for one game. Run each with your test runner; give
 * `results()` to the TRC report (`conformance({ headless: '<file>' })`, `trcReport({ headless })`).
 */
export function headlessConformance(options: HeadlessConformanceOptions): HeadlessConformance {
  const results: Record<string, TrcCheckResult> = {};
  const checks = CHECKS.map((c): HeadlessCheck => {
    const rows = TRC.filter((r) => r.verify.some((v) => v.kind === 'headless' && v.ref === c.ref)).map((r) => r.n);
    return {
      ref: c.ref,
      rows,
      title: `${c.title} [TRC ${rows.join(', ')}: ${c.ref}]`,
      timeout: c.timeout ?? 30_000,
      async run() {
        const reason = options.skip?.[c.ref];
        if (reason) {
          results[c.ref] = { status: 'skipped', note: reason };
          return;
        }
        const open: Scenario[] = [];
        try {
          await c.run(async (mock) => {
            const s = await options.scenario(mock);
            open.push(s);
            return s;
          }, options);
          results[c.ref] = { status: 'pass' };
        } catch (e) {
          if (e instanceof NotApplicable) {
            results[c.ref] = { status: 'skipped', note: e.message };
            return;
          }
          results[c.ref] = { status: 'fail', note: (e instanceof Error ? e.message : String(e)).split('\n')[0]!.slice(0, 300) };
          throw e;
        } finally {
          for (const s of open) s.dispose();
          // what a game leaves on the page and in storage must not reach the next check
          if (typeof document !== 'undefined') document.body.replaceChildren();
          try {
            localStorage.clear();
            sessionStorage.clear();
          } catch {
            /* no storage here */
          }
        }
      },
    };
  });
  return { checks, results: () => ({ ...results }), complete: () => checks.every((c) => !!results[c.ref]) };
}
