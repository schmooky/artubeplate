// @vitest-environment jsdom
//
// Whole rounds of a lines game, headless (tests/fixtures/lines-game and lines-math): its phases and
// book reader on a stand-in scene, the real HUD logic and round machine, the mock RGS, a virtual clock.
// Every test names the rows of Artube's checklist #2 it stands for (src/testing/trc.ts).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Phase } from '../../src/engine/fsm';
import type { LoadedArtifact } from '../../src/math/artifact';
import { auditTimeline, formatAudit } from '../../src/testing/audit';
import { pickCases, type TestCase } from '../../src/testing/cases';
import { BRIDGE_GLOBAL } from '../../src/testing/kit';
import { formatMatrix, resizeMatrix, skipMatrix } from '../../src/testing/matrix';
import { createScenario, soak, type Scenario } from '../../src/testing/scenario';
import { roundsOf, type TimelineEvent } from '../../src/testing/timeline';
import { loadTemplateMath } from '../helpers';
import { showcase, type ShowcaseOptions } from './showcase-headless';

let math: LoadedArtifact;
let cases: TestCase[];
let s: Scenario;
const open: Scenario[] = [];

const NO_WIN = 'base:0';
const SMALL = 'base:5';
const BIG = 'base:119';
const BONUS = 'base:144';

async function boot(options: ShowcaseOptions & { mock?: Parameters<typeof createScenario>[0]['mock']; boot?: boolean } = {}): Promise<Scenario & { standIn: ReturnType<typeof showcase>['standIn'] }> {
  const { mock, boot: start, ...rest } = options;
  const made = showcase(rest);
  const scenario = await createScenario({ game: made.game, math, ...(mock ? { mock } : {}), ...(start === false ? { boot: false } : {}) });
  open.push(scenario);
  return Object.assign(scenario, { standIn: made.standIn });
}

/**
 * What the headless checks of the TRC manifest found on the lines game, by their ref. The showcase's
 * own TRC report takes its headless rows from artube-press.test.ts; this file is the lines game's.
 */
const trcResults: Record<string, { status: 'pass' | 'fail'; note?: string }> = {};
const trcDeclared = new Set<string>();
/** A test that stands for a headless check of the manifest (src/testing/trc.ts, `h('<ref>')`). */
function trc(ref: string, title: string, run: () => Promise<void>, timeout?: number): void {
  trcDeclared.add(ref);
  it(
    `${title} [TRC: ${ref}]`,
    async () => {
      try {
        await run();
        trcResults[ref] ??= { status: 'pass' };
      } catch (e) {
        trcResults[ref] = { status: 'fail', note: (e instanceof Error ? e.message : String(e)).split('\n')[0]!.slice(0, 300) };
        throw e;
      }
    },
    timeout,
  );
}
afterAll(() => {
  // A run of some of the cases (`-t`) says nothing about the others: it leaves the last whole run's results.
  if ([...trcDeclared].some((ref) => !trcResults[ref])) return;
  const dir = join(__dirname, '../../node_modules/.artubeplate');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'trc-headless-lines.json'), JSON.stringify(trcResults, null, 2));
});

const spins = (events: TimelineEvent[]): number => events.filter((e) => e.type === 'request' && e.method === 'spin').length;

beforeAll(async () => {
  math = await loadTemplateMath();
  cases = await pickCases(math);
});
afterEach(() => {
  for (const scenario of open.splice(0)) scenario.dispose();
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  localStorage.clear();
  sessionStorage.clear();
});

describe('cases from the math', () => {
  it('every representative round of every mode plays to its end, pays what the math says, and passes the audit', async () => {
    s = await boot();
    expect(cases.map((c) => c.id)).toEqual(['base:0', 'base:5', 'base:119', 'base:144', 'base:283', 'luckybet:0', 'luckybet:5', 'luckybet:116', 'luckybet:158', 'luckybet:294', 'buyfs:81', 'buyfs:0', 'buyfs:270']);
    for (const c of cases) {
      const r = await s.play(c.id);
      expect(r.problems, `${c.label}\n${formatAudit(r.audit)}`).toEqual([]);
      expect(r.round!.mode).toBe(c.mode);
      expect(r.round!.totalWin).toBeCloseTo(c.payout * 1, 6); // the bet is 1
      expect(r.round!.case?.id).toBe(c.id);
      expect(r.audit.ok).toBe(true);
      // a bought feature costs its price; a boost costs its share on top
      expect(r.round!.stake).toBeCloseTo(c.cost, 6);
      if (c.feature) {
        expect(r.round!.feature).toBe(true);
        expect(r.round!.steps.filter((st) => st.kind === 'spin')).toHaveLength(c.freeSpins!);
      }
    }
  });

  it('a round by its book id, by what it is, and by a test of its own', async () => {
    s = await boot();
    const byBook = await s.play({ mode: 'base', bookId: 5 });
    expect(byBook.case!.id).toBe('base:5');
    const max = await s.play('buyfs:max');
    expect(max.case!.id).toBe('buyfs:270');
    expect(max.problems).toEqual([]);
    const own = await s.play({ mode: 'base', feature: false, minX: 2, maxX: 3 });
    expect(own.round!.totalWin).toBeGreaterThanOrEqual(2);
    expect(own.round!.totalWin).toBeLessThanOrEqual(3);
    expect(own.problems).toEqual([]);
  });

  it('a timeline on the virtual clock is the same on every run', async () => {
    s = await boot();
    const a = await s.play(BIG);
    s.dispose(); // one virtual clock at a time
    const other = await boot();
    const b = await other.play(BIG);
    const shape = (r: typeof a): string[] => r.round!.events.map((e) => `${Math.round(e.t - r.round!.start)} ${e.type}`);
    expect(shape(b)).toEqual(shape(a));
    expect(a.timeline.clock).toBe('virtual');
    expect(a.round!.ms).toBe(7710);
  });
});

describe('skips at every moment (TRC 61: spin only fast forwards)', () => {
  it('the skip matrix: after a skip anywhere the round ends at idle with the server\'s money', async () => {
    s = await boot();
    const rows = await skipMatrix(s, { cases });
    expect(rows.filter((r) => !r.ok), formatMatrix(rows)).toEqual([]);
    const by = Object.fromEntries(rows.map((r) => [r.moment, r]));
    // every moment the showcase has was reached; it has no retrigger in its math
    expect(rows.filter((r) => !r.reached).map((r) => r.moment)).toEqual(['retrigger']);
    // a skip while the reels spin, during the win show and during a big win is taken, and shortens the round
    expect(by['reel-spin']!.taken).toBe(1);
    expect(by['wins']!.taken).toBe(1);
    expect(by['bigwin']!.taken).toBe(1);
    expect(by['bigwin']!.ms!).toBeLessThan(7710 - 3000);
    // both presses of a double land on one round; a spammed round still ends right
    expect(by['double']!.taken).toBe(2);
    // the presses of a spammed round stop with the round: the first is taken, the round is short
    expect(by['spam']!.presses).toBeGreaterThanOrEqual(5);
    expect(by['spam']!.taken).toBeGreaterThanOrEqual(1);
    expect(by['spam']!.ms!).toBeLessThan(by['settle']!.ms!);
    // inside the bonus nothing is taken: this game does not allow skipping it
    for (const moment of ['announce', 'bonus-enter', 'transition', 'free-spin', 'bonus-end']) expect(by[moment]!.taken, moment).toBe(0);
  });

  it('a game that allows skipping its bonus takes the skip there too', async () => {
    s = await boot({ config: { bonusSkip: true } });
    const rows = await skipMatrix(s, { cases });
    expect(rows.filter((r) => !r.ok), formatMatrix(rows)).toEqual([]);
    const by = Object.fromEntries(rows.map((r) => [r.moment, r]));
    expect(by['free-spin']!.taken).toBe(1);
    expect(by['bonus-end']!.taken).toBe(1);
  });

  it('skips during the intro land on nothing, and the first round plays at its own pace', async () => {
    const plain = await boot();
    const normal = (await plain.play(SMALL)).round!.ms;
    plain.dispose(); // one virtual clock at a time
    s = await boot({ intro: true });
    expect(s.state().ready).toBe(false);
    expect(s.state().step).toBe('intro');
    for (let i = 0; i < 5; i++) s.act('skip');
    expect(s.act('spin').ok).toBe(false); // no round before the game is in
    s.act('continue');
    await s.until(() => s.state().ready);
    const r = await s.play(SMALL);
    expect(r.problems).toEqual([]);
    expect(r.round!.ms).toBe(normal);
  });
});

describe('turning the screen (TRC 51)', () => {
  trc('resize-matrix', 'the resize matrix: a resize during a spin, a win show, a big win and a bonus leaves the round right', async () => {
    const made = await boot();
    s = made;
    const rows = await resizeMatrix(s, { cases });
    expect(rows.filter((r) => !r.ok || !r.reached), formatMatrix(rows)).toEqual([]);
    expect(made.standIn.resizes).toBe(rows.length);
  });
});

describe('one press, one round (TRC 62, 63)', () => {
  trc('spin.rapid-presses', 'five presses in one tick send one request and take the bet once; a press mid-round starts nothing', async () => {
    s = await boot();
    s.rgs.forceRow('base', 0).forceRow('base', 0);
    const ui = s.game.hud!.ui;
    for (let i = 0; i < 5; i++) ui.spin.activate();
    await s.advance(100);
    ui.spin.activate(); // again, while the reels spin: a slam, not a spin
    expect(s.act('spin')).toMatchObject({ ok: false });
    await s.idle();
    const t = s.timeline();
    expect(spins(t.events)).toBe(1);
    expect(roundsOf(t)).toHaveLength(1);
    expect(s.state().balance).toBe(999);
    expect(s.rgs.forced).toHaveLength(1); // the second forced row was never drawn
    expect(auditTimeline(t).results.find((r) => r.id === 'spin.never-twice')!.status).toBe('pass');
  });
});

describe('the controls are locked while a round plays (TRC 14, 36, 61)', () => {
  trc('lock', 'during a spin: no bet change, no buy, no autoplay, no second spin; stop fast forwards; the menu may open', async () => {
    s = await boot();
    await s.start(SMALL);
    await s.when({ step: 'reels' });
    const before = s.state();
    expect(s.act('setBet', { step: 1 })).toMatchObject({ ok: false, reason: 'the bet is locked' });
    expect(s.act('buy', { id: 'buyfs' }).ok).toBe(false);
    expect(s.act('autoplay', { count: 10 }).ok).toBe(false);
    expect(s.act('spin').ok).toBe(false);
    expect(s.state().bet).toBe(before.bet);
    expect(s.act('openMenu').ok).toBe(true);
    s.act('closeMenu');
    expect(s.act('stop').ok).toBe(true);
    const r = await s.play(null);
    expect(r.problems).toEqual([]);
    expect(spins(r.timeline.events)).toBe(1);
    // and they are free again
    expect(s.act('setBet', { step: 1 }).ok).toBe(true);
    await s.advance(0); // the bet follows the stepper a tick later
    expect(s.state().betIndex).toBe(before.betIndex + 1);
  });

  trc('lock.in-feature', 'during free spins: the same, and stop is not taken', async () => {
    s = await boot();
    await s.start(BONUS);
    await s.when({ step: 'spin', nth: 2 });
    expect(s.state().feature).toBe(true);
    const bet = s.state().bet;
    expect(s.act('setBet', { step: -1 }).ok).toBe(false);
    expect(s.act('buy', { id: 'buyfs' }).ok).toBe(false);
    expect(s.act('autoplay', { count: 10 }).ok).toBe(false);
    expect(s.act('spin').ok).toBe(false);
    expect(s.act('stop').ok).toBe(false);
    expect(s.act('skip').ok).toBe(false);
    expect(s.state().bet).toBe(bet);
    const r = await s.play(null);
    expect(r.problems).toEqual([]);
  });
});

describe('autoplay (TRC 7 to 10)', () => {
  trc('autoplay', 'a count starts a run, the count goes down, stop ends it', async () => {
    s = await boot();
    for (let i = 0; i < 10; i++) s.rgs.forceRow('base', 0);
    expect(s.act('autoplay', { count: 10 }).ok).toBe(true);
    expect(s.state().autoplay).toEqual({ active: true, remaining: 10 });
    await s.when({ event: 'round:end', nth: 3 });
    await s.when({ event: 'round:start' });
    await s.advance(0);
    // three rounds are played and the fourth is in play: the button counts the ones still to come
    expect(s.state().autoplay.remaining).toBeLessThanOrEqual(7);
    expect(s.state().autoplay.remaining).toBeGreaterThanOrEqual(6);
    expect(s.act('stopAutoplay').ok).toBe(true);
    await s.idle();
    await s.advance(3000);
    expect(s.state().autoplay.active).toBe(false);
    expect(roundsOf(s.timeline())).toHaveLength(4);
    expect(s.state().balance).toBe(996);
    expect(s.audit().ok).toBe(true);
  });

  it('a press of the spin button during a run hurries that round and no more: the run goes on, a round a spin', async () => {
    s = await boot();
    for (let i = 0; i < 10; i++) s.rgs.forceRow('base', 0);
    s.act('setTurbo', { level: 1 });
    expect(s.act('autoplay', { count: 10 }).ok).toBe(true);
    await s.when({ step: 'reels' });
    expect(s.act('stop').ok).toBe(true);
    // the next round of the run starts from inside idle, in the same tick the slammed one ends
    await s.when({ event: 'round:end', nth: 3 });
    expect(s.state().autoplay.active).toBe(true);
    expect(s.act('stopAutoplay').ok).toBe(true);
    await s.idle();
    await s.advance(3000);
    const rounds = roundsOf(s.timeline());
    expect(rounds.length).toBeGreaterThanOrEqual(3);
    for (const r of rounds) {
      expect(spins(r.events), `round ${r.n}`).toBe(1);
      expect(r.endBalance, `round ${r.n}`).toBe(r.serverBalance);
    }
    expect(s.state().balance).toBe(1000 - rounds.length);
    expect(formatAudit(s.audit())).toBe(`audit: ok, ${rounds.length} rounds`);
  });

  trc('autoplay.low-balance', 'the next bet is more than the balance: the run stops and says insufficient funds, nothing more is sent', async () => {
    s = await boot({ mock: { balance: 2.5 } });
    for (let i = 0; i < 5; i++) s.rgs.forceRow('base', 0);
    s.act('autoplay', { count: 10 });
    await s.until(() => !s.state().autoplay.active && s.state().idle, 60_000);
    const t = s.timeline();
    expect(spins(t.events)).toBe(2);
    expect(s.state().balance).toBe(0.5);
    expect(t.events.some((e) => e.type === 'error' && e.code === 'ERR_IPB')).toBe(true);
    expect(s.state().dialog).not.toBeNull();
  });
});

describe('errors (TRC 19, 22)', () => {
  trc('errors.insufficient-funds', 'a balance below the bet: no spin, nothing deducted, nothing sent, insufficient funds on screen', async () => {
    s = await boot({ mock: { balance: 0.5 } });
    s.act('spin');
    await s.advance(500);
    const t = s.timeline();
    expect(spins(t.events)).toBe(0);
    expect(s.state()).toMatchObject({ balance: 0.5, idle: true });
    expect(t.events.filter((e) => e.type === 'error').map((e) => (e as { code: string }).code)).toEqual(['ERR_IPB']);
    expect(s.state().dialog).not.toBeNull();
  });

  trc('errors.server-500', 'a server error: no crash, a message, and the bet is back', async () => {
    s = await boot();
    s.rgs.failNext(500);
    s.act('spin');
    await s.advance(1500);
    expect(s.state().notices.map((n) => n.title)).toEqual(['Something went wrong']);
    s.act('answer', { index: 0 });
    await s.idle();
    expect(s.state().balance).toBe(1000);
    expect((await s.play(SMALL)).problems).toEqual([]);
  });
});

describe('the connection (TRC 20, 21, 65)', () => {
  trc('session.no-answer', 'no answer to a spin: a spinner after 5 s, a reconnect, the balance from the session; the spin is never sent again', async () => {
    s = await boot();
    s.rgs.forceRow('base', 5);
    s.rgs.simulateNoAnswer({ played: true });
    s.act('spin');
    await s.until(() => s.state().notices.some((n) => n.title === 'Your last round'), 60_000);
    const t = s.timeline();
    expect(spins(t.events)).toBe(1);
    expect(t.events.filter((e) => e.type === 'notice').map((e) => (e as { message: string }).message)).toEqual(['Waiting for the server…', 'Reconnecting…', expect.stringContaining('Your last round finished')]);
    expect(s.state().balance).toBe(999.3); // the stake of 1 and the win of 0.30, as the server has it
    const audit = auditTimeline(t);
    expect(audit.results.find((r) => r.id === 'net.waiting-notice')!.status).toBe('pass');
    expect(audit.results.find((r) => r.id === 'spin.never-twice')!.status).toBe('pass');
    s.act('answer', { label: 'Skip' });
    await s.idle();
    expect((await s.play(NO_WIN)).problems).toEqual([]);
  });

  trc('session.outage-in-autoplay', 'a connection lost during autoplay cancels the run: nothing plays on after the reconnect', async () => {
    s = await boot();
    for (let i = 0; i < 10; i++) s.rgs.forceRow('base', 0);
    s.act('autoplay', { count: 10 });
    await s.when({ event: 'round:end', nth: 2 });
    s.rgs.simulateOutage(6000, { at: 'now' });
    await s.advance(500);
    expect(s.state().autoplay.active).toBe(false);
    expect(s.state().notices.map((n) => n.message)).toEqual(['Reconnecting…']);
    const played = s.state().round;
    await s.advance(30_000);
    expect(s.state()).toMatchObject({ idle: true, round: played, notices: [] });
    expect(s.state().autoplay.active).toBe(false);
    // the game plays on when the player says so
    expect((await s.play(NO_WIN)).problems).toEqual([]);
  });

  trc('session.reconnect', 'a reconnect reads the session again: the balance is the server\'s', async () => {
    s = await boot();
    s.rgs.setBalance(432.1);
    void s.rgs.simulateReconnect(800);
    await s.advance(5000);
    expect(s.state()).toMatchObject({ balance: 432.1, idle: true });
    expect(s.timeline().events.some((e) => e.type === 'response' && e.method === 'session' && e.ok)).toBe(true);
  });
});

describe('free rounds (TRC 24 to 31)', () => {
  trc('frc', 'accepting the offer: the rounds play by themselves, the counter counts them down, the total is shown at the end', async () => {
    s = await boot({ mock: { frc: { rounds: 3 } } });
    await s.advance(100);
    expect(s.state().notices.map((n) => [n.title, n.actions])).toEqual([['Free rounds', ['Play now', 'Later']]]);
    for (let i = 0; i < 3; i++) s.rgs.forceRow('base', 5);
    s.act('answer', { label: 'Play now' });
    await s.until(() => s.state().notices.some((n) => n.title === 'Free rounds complete'), 120_000);
    const t = s.timeline();
    const rounds = roundsOf(t);
    expect(rounds.map((r) => r.freeRound)).toEqual([true, true, true]);
    // no press started any of them
    expect(t.events.filter((e) => e.type === 'input' && e.action === 'spin')).toEqual([]);
    expect(t.events.filter((e) => e.type === 'counter' && e.target === 'freeRounds').map((e) => (e as { value: number }).value)).toEqual([3, 2, 1, 0]);
    expect(s.state().notices[0]!.message).toBe('You won €0.90 in free rounds.');
    // the campaign pays the bet: the balance only grows
    expect(s.state().balance).toBeCloseTo(1000.9, 6);
    s.act('answer', { index: 0 });
    await s.idle();
    const audit = s.audit();
    expect(audit.ok, formatAudit(audit)).toBe(true);
    expect(audit.results.find((r) => r.id === 'frc.counter')).toMatchObject({ status: 'pass', checked: 3 });
    // normal play afterwards
    expect((await s.play(NO_WIN)).round!.freeRound).toBe(false);
  });

  trc('frc.decline', 'declining: normal spins work and the offer does not come back in this session', async () => {
    s = await boot({ mock: { frc: { rounds: 3 } } });
    await s.advance(100);
    s.act('answer', { label: 'Later' });
    const r = await s.play(SMALL);
    expect(r.problems).toEqual([]);
    expect(r.round!.freeRound).toBe(false);
    await s.advance(5000);
    expect(s.state().notices).toEqual([]);
    expect(s.state().freeRounds.active).toBe(false);
  });

  trc('frc.turbo', 'turbo can be switched on during a campaign, and the rounds after it are faster', async () => {
    s = await boot({ mock: { frc: { rounds: 4 } } });
    await s.advance(100);
    for (let i = 0; i < 4; i++) s.rgs.forceRow('base', 5);
    s.act('answer', { label: 'Play now' });
    await s.when({ event: 'round:end', nth: 2 });
    expect(s.act('setTurbo', { level: 1 }).ok).toBe(true);
    await s.until(() => s.state().notices.some((n) => n.title === 'Free rounds complete'), 120_000);
    const rounds = roundsOf(s.timeline());
    expect(rounds).toHaveLength(4);
    // the fourth round is not ended yet (its notice is up): compare the third with the first
    expect(rounds[2]!.ms!).toBeLessThan(rounds[0]!.ms!);
  });

  trc('frc.free-spins-first', 'free spins won inside a campaign play first, with no click, and then the campaign goes on', async () => {
    s = await boot({ mock: { frc: { rounds: 3 } } });
    await s.advance(100);
    s.rgs.forceRow('base', 144).forceRow('base', 0).forceRow('base', 0);
    s.act('answer', { label: 'Play now' });
    await s.until(() => s.state().notices.some((n) => n.title === 'Free rounds complete'), 300_000);
    const t = s.timeline();
    const rounds = roundsOf(t);
    expect(rounds).toHaveLength(3);
    // the first campaign round held the whole bonus: 12 free spins, played before the second started
    expect(rounds[0]!.feature).toBe(true);
    expect(rounds[0]!.steps.filter((st) => st.kind === 'spin')).toHaveLength(12);
    expect(rounds[0]!.end!).toBeLessThanOrEqual(rounds[1]!.start);
    // its screens went on by themselves: nobody tapped
    expect(t.events.filter((e) => e.type === 'input' && (e.action === 'continue' || e.action === 'spin'))).toEqual([]);
    expect(rounds[0]!.steps.filter((st) => st.kind === 'screen').map((st) => st.data?.waits)).toEqual(['timer', 'timer']);
    expect(t.events.filter((e) => e.type === 'counter' && e.target === 'freeRounds').map((e) => (e as { value: number }).value)).toEqual([3, 2, 1, 0]);
    s.act('answer', { index: 0 });
    await s.idle();
    const audit = s.audit();
    expect(audit.ok, formatAudit(audit)).toBe(true);
    expect(audit.results.find((r) => r.id === 'autoplay.never-waits')).toMatchObject({ status: 'pass', checked: 2 });
  });
});

describe('a reload (TRC 30, 37, 64)', () => {
  trc('refresh.spin', 'during a spin: the balance after the reload is the spin\'s result, and the round is offered again', async () => {
    s = await boot();
    await s.start(SMALL);
    await s.when({ step: 'reels' });
    expect(s.state().balance).toBe(999); // the stake is off, the win is not shown yet
    const after = await s.refresh();
    expect(after.ready).toBe(true);
    expect(after.balance).toBe(999.3);
    await s.advance(200);
    expect(s.state().notices.map((n) => n.title)).toEqual(['Your last round']);
    s.act('answer', { label: 'Watch' });
    const replay = await s.play(null);
    expect(replay.round).toMatchObject({ replay: true, totalWin: 0.3 });
    expect(s.state()).toMatchObject({ balance: 999.3, idle: true });
    expect((await s.play(NO_WIN)).problems).toEqual([]);
  });

  trc('refresh.free-spins', 'during free spins: the round is offered again from its start with the same result, and its counter is right', async () => {
    s = await boot();
    await s.start(BONUS);
    await s.when({ step: 'spin', nth: 5 });
    await s.refresh();
    expect(s.state().balance).toBeCloseTo(1000 - 1 + 44.9, 6);
    await s.advance(200);
    s.act('answer', { label: 'Watch' });
    const replay = await s.play(null);
    expect(replay.round).toMatchObject({ replay: true, feature: true });
    expect(replay.round!.totalWin).toBeCloseTo(44.9, 6);
    expect(replay.round!.steps.filter((st) => st.kind === 'spin')).toHaveLength(12);
    const counters = replay.round!.events.filter((e) => e.type === 'counter' && e.target === 'freeSpins').map((e) => (e as { value: number }).value);
    expect(counters[0]).toBe(12);
    expect(counters.at(-1)).toBe(0);
    expect(replay.audit.results.filter((r) => r.status === 'fail')).toEqual([]);
    expect(s.state().balance).toBeCloseTo(1043.9, 6);
  });

  trc('refresh.campaign', 'during a campaign: the rounds played stay played, the counter and the total go on from where they were', async () => {
    s = await boot({ mock: { frc: { rounds: 4 } } });
    await s.advance(100);
    for (let i = 0; i < 4; i++) s.rgs.forceRow('base', 5);
    s.act('answer', { label: 'Play now' });
    await s.when({ event: 'round:end', nth: 2 });
    await s.when({ step: 'reels' }); // the third round is in play
    await s.refresh();
    await s.advance(300);
    // three of the four are played on the server (the one in flight too): one is left
    expect(s.state().freeRounds.remaining).toBe(1);
    const offer = s.state().notices.find((n) => n.title === 'Free rounds');
    if (offer) s.act('answer', { id: offer.id, index: 0 });
    await s.until(() => s.state().notices.some((n) => n.title === 'Free rounds complete'), 120_000);
    expect(s.state().notices.find((n) => n.title === 'Free rounds complete')!.message).toBe('You won €1.20 in free rounds.');
    expect(s.state().balance).toBeCloseTo(1001.2, 6);
  });
});

describe('money on the bar (TRC 60)', () => {
  trc('money.rounding', 'a wallet with more decimals than the currency shows is rounded down, at login, after a bet and after a win', async () => {
    s = await boot({ mock: { balance: 99999.6295, currency: 'KWD' } });
    const shown = (): string => document.getElementById('BalanceValue')!.textContent ?? '';
    expect(shown()).toBe('KD99,999.629'); // not .630: never above the wallet
    await s.start(NO_WIN);
    await s.when({ step: 'reels' });
    expect(shown()).toBe('KD99,998.629');
    await s.play(null);
    expect(shown()).toBe('KD99,998.629');
    const r = await s.play(SMALL); // 0.30x
    expect(r.problems).toEqual([]);
    // the mock wallet keeps the currency's three decimals once it has paid a win, rounded down
    const wallet = 99999.6295 - 2 + 0.3;
    expect(s.state().balance).toBeLessThanOrEqual(wallet);
    expect(wallet - s.state().balance).toBeLessThan(0.001);
    expect(shown()).toBe('KD99,997.929');
    expect(document.getElementById('WinAmountValue')!.textContent).toBe('KD0.300');
  });
});

describe('a long session (TRC 49)', () => {
  trc('soak', '200 rounds in a row leave nothing behind: DOM nodes and pending timers are flat', async () => {
    s = await boot();
    s.act('setTurbo', { level: 2 });
    const result = await soak(s, { rounds: 200 });
    expect(result.problems).toEqual([]);
    expect(result.rounds).toBe(200);
    const first = result.samples[0]!;
    const last = result.samples.at(-1)!;
    expect(last.domNodes).toBeLessThanOrEqual(first.domNodes + 2);
    expect(last.timers).toBeLessThanOrEqual(first.timers + 2);
  }, 120_000);
});

describe('the speed (TRC 56)', () => {
  trc('speed.during-spin', 'a speed switched during a spin leaves that spin as it was; the next one is faster', async () => {
    s = await boot();
    const normal = (await s.play(SMALL)).round!.ms!;
    await s.start(SMALL);
    await s.when({ step: 'reels' });
    s.act('setTurbo', { level: 1 });
    const during = (await s.play(null)).round!.ms!;
    const after = (await s.play(SMALL)).round!.ms!;
    expect(during).toBe(normal);
    expect(after).toBeLessThan(normal * 0.6);
  });
});

describe('the accidents that fail a TRC, and what the audit says about each', () => {
  it('a pause that does not go through ctx.turbo.delay: a skip cannot hurry it', async () => {
    s = await boot({ rawPauseMs: 6000 });
    const r = await s.play(SMALL, { inputs: [{ at: { event: 'reel:stop' }, do: 'skip' }] });
    const rule = r.audit.results.find((x) => x.id === 'skip.honoured')!;
    expect(rule.status).toBe('fail');
    expect(rule.findings[0]!.message).toMatch(/was not honoured.*ctx\.turbo\.delay/s);
    // the limit is the game's to set
    const relaxed = auditTimeline(r.timeline, { limits: { skipHonouredMs: 7000 } });
    expect(relaxed.results.find((x) => x.id === 'skip.honoured')!.status).toBe('pass');
  });

  it('a phase of the game\'s own named "settle": the audit names it', async () => {
    const made = showcase();
    const settle: Phase<never, never, never> = { name: 'settle', enter: (ctx) => ctx.fsm.transition('idle') };
    s = await createScenario({ game: { ...made.game, phases: [...(made.game.phases ?? []), settle as never] }, math });
    open.push(s);
    const r = await s.play(SMALL);
    const rule = r.audit.results.find((x) => x.id === 'phases.core-money')!;
    expect(rule.status).toBe('fail');
    expect(rule.findings[0]!.message).toContain('Extend SettlePhase');
    // and what it cost: the win never reached the balance
    expect(r.audit.failed).toEqual(expect.arrayContaining(['money.settles-to-server', 'round.reported-once']));
  });

  it('a bonus that is never closed (no ctx.turbo.feature(false))', async () => {
    const present: Phase<never, never, never> = {
      name: 'present',
      async enter(ctx) {
        ctx.turbo.feature(true);
        await ctx.turbo.delay(500);
        await ctx.fsm.transition('settle');
      },
    };
    s = await createScenario({ game: { config: { title: 'T' }, interpretBook: (p) => p, phases: [present as never] }, math });
    open.push(s);
    const r = await s.play(NO_WIN);
    expect(r.audit.failed).toContain('turbo.feature-edges');
    expect(r.audit.results.find((x) => x.id === 'turbo.feature-edges')!.findings[0]!.message).toContain('ctx.turbo.feature(false) was not called');
  });

  it('a book with a feature that the game never marks (no ctx.turbo.feature(true))', async () => {
    const present: Phase<never, never, never> = { name: 'present', enter: (ctx) => ctx.fsm.transition('settle') };
    s = await createScenario({ game: { config: { title: 'T' }, interpretBook: (p) => p, phases: [present as never] }, math });
    open.push(s);
    const r = await s.play(BONUS);
    expect(r.audit.failed).toEqual(expect.arrayContaining(['turbo.feature-edges', 'turbo.spin-per-free-spin']));
  });

  it('a screen with no autoContinueMs during autoplay: the run waits, and the audit says which screen', async () => {
    const present: Phase<never, never, never> = {
      name: 'present',
      async enter(ctx) {
        const end = ctx.timeline?.step('screen', { label: 'bonus rules', waits: 'player' });
        await new Promise((r) => setTimeout(r, 20_000)); // stands for a click that never comes
        end?.();
        await ctx.fsm.transition('settle');
      },
    };
    s = await createScenario({ game: { config: { title: 'T' }, interpretBook: (p) => p, phases: [present as never] }, math });
    open.push(s);
    s.act('autoplay', { count: 3 });
    await s.when({ event: 'round:end' }, 60_000);
    s.act('stopAutoplay');
    await s.idle();
    const rule = s.audit().results.find((x) => x.id === 'autoplay.never-waits')!;
    expect(rule.status).toBe('fail');
    expect(rule.findings[0]!.message).toMatch(/"bonus rules" stayed up for 20,000 ms.*autoContinueMs/);
  });

  it('a phase that throws after the server answered: the round is still settled, and still ends', async () => {
    const present: Phase<never, never, never> = {
      name: 'present',
      enter() {
        throw new Error('the scene broke');
      },
    };
    s = await createScenario({ game: { config: { title: 'T' }, interpretBook: (p) => p, phases: [present as never] }, math });
    open.push(s);
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...a: unknown[]) => void errors.push(a);
    const r = await s.play(SMALL);
    console.error = original;
    expect(r.round).toMatchObject({ failed: true, answered: true });
    expect(r.round!.end).not.toBeNull();
    expect(s.state()).toMatchObject({ idle: true, balance: 999.3 });
    expect(r.audit.results.find((x) => x.id === 'round.always-ends')).toMatchObject({ status: 'pass', checked: 1 });
    expect(r.timeline.events.find((e) => e.type === 'phase:error')).toMatchObject({ name: 'present', message: 'the scene broke' });
  });

  it('a phase that never settles is reported, with how long it ran', async () => {
    const present: Phase<never, never, never> = { name: 'present', enter: () => new Promise<void>(() => {}) };
    s = await createScenario({ game: { config: { title: 'T' }, interpretBook: (p) => p, phases: [present as never] }, math });
    open.push(s);
    s.rgs.forceRow('base', 0);
    s.act('spin');
    await s.advance(90_000);
    const rule = s.audit().results.find((x) => x.id === 'phase.never-stuck')!;
    expect(rule.status).toBe('fail');
    expect(rule.findings[0]!.message).toMatch(/nothing happened in "present" for 90,000 ms, and it was still running/);
  });
});

describe('a game that is different on purpose declares it', () => {
  it('an instant game waives the rules it does not follow, each with a reason, and the report says so', async () => {
    const present: Phase<never, never, never> = {
      name: 'present',
      async enter(ctx) {
        // one picture, no reels and no win show: the result is simply there
        await (ctx.timeline?.during('reveal', ctx.turbo.delay(120)) ?? ctx.turbo.delay(120));
        await ctx.fsm.transition('settle');
      },
    };
    const game = (waive?: Record<string, string>) => ({ config: { title: 'Instant', ...(waive ? { audit: { waive } } : {}) }, interpretBook: (p: unknown) => p, phases: [present as never] });
    s = await createScenario({ game: game(), math });
    open.push(s);
    const strict = await s.play(SMALL);
    expect(strict.audit.failed).toEqual(['win.details']);
    s.dispose();
    const instant = await createScenario({ game: game({ 'win.details': 'An instant game: the result is one picture, there is no win show.' }), math });
    open.push(instant);
    const r = await instant.play(SMALL);
    expect(r.audit.ok).toBe(true);
    expect(r.problems).toEqual([]);
    expect(r.audit.waived).toEqual([{ id: 'win.details', reason: 'An instant game: the result is one picture, there is no win show.', wouldFail: true }]);
    expect(formatAudit(r.audit)).toContain('waived: An instant game: the result is one picture, there is no win show. (it would fail)');
    // the waiver travels with the timeline: an audit of the exported data gives the same answer
    expect(auditTimeline(JSON.parse(JSON.stringify(r.timeline))).ok).toBe(true);
  });
});

describe('off by default', () => {
  it('a game that does not ask for the kit has none: no recorder, no bridge, no ctx.timeline', async () => {
    const { createArtubeGame } = await import('../../src/game/createArtubeGame');
    const { MockRgs } = await import('../../src/rgs/MockRgs');
    let seen: unknown = 'unset';
    const game = createArtubeGame({
      config: { title: 'T' },
      interpretBook: (p) => p,
      mountView: (_host, ctx) => {
        seen = ctx.timeline;
        return {};
      },
      phases: [{ name: 'present', enter: (ctx) => ((seen = ctx.timeline), ctx.fsm.transition('settle')) }],
      network: new MockRgs({ math, latency: 0, seed: 1 }),
      pixi: false,
      dev: false,
      loader: { artube: false },
    });
    await game.start();
    expect(game.testing).toBeNull();
    expect((window as unknown as Record<string, unknown>)[BRIDGE_GLOBAL]).toBeUndefined();
    expect(seen).toBeUndefined();
    game.requestSpin();
    for (let i = 0; i < 200 && game.inspect().phase !== 'idle'; i++) await new Promise((r) => setTimeout(r, 5));
    expect(seen).toBeUndefined();
    game.dispose();
  });

  it('with the kit on, the bridge is on window and goes with the game', async () => {
    s = await boot();
    const bridge = (window as unknown as Record<string, { version: number; state(): { ready: boolean } }>)[BRIDGE_GLOBAL]!;
    expect(bridge.version).toBe(1);
    expect(bridge.state().ready).toBe(true);
    s.dispose();
    expect((window as unknown as Record<string, unknown>)[BRIDGE_GLOBAL]).toBeUndefined();
  });
});
