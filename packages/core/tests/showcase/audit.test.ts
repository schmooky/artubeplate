// @vitest-environment jsdom
//
// The timeline audit: the default rules on real rounds of the showcase, then on the same timeline
// with one thing broken at a time. What a game does wrong by accident (a raw timer, a missing
// `feature(false)`, its own settle phase…) is played for real in gameplay.test.ts; here the rules,
// the waivers, the limits and the report are tested as code.
import { beforeAll, describe, expect, it } from 'vitest';
import { ASSUMED_LIMITS, DEFAULT_LIMITS, DEFAULT_RULES, assertAudit, auditRule, auditTimeline, formatAudit, mergeAudits, type AuditRule } from '../../src/testing/audit';
import { createScenario } from '../../src/testing/scenario';
import { TimelineRecorder, type Timeline, type TimelineEvent, type TimelineEventBody } from '../../src/testing/timeline';
import { TRC } from '../../src/testing/trc';
import { loadTemplateMath } from '../helpers';
import { showcase } from './showcase-headless';

let clean: Timeline;

beforeAll(async () => {
  const s = await createScenario({ game: showcase().game, math: await loadTemplateMath() });
  await s.play('base:0'); // a loss
  await s.play('base:5'); // a small win
  await s.play('base:144'); // a bonus
  clean = s.timeline();
  s.dispose();
}, 120_000);

const copy = (): Timeline => structuredClone(clean);
/** Put an event right after the first one that fits, in its round and at its time. */
function after(t: Timeline, fits: (e: TimelineEvent) => boolean, body: TimelineEventBody): Timeline {
  const i = t.events.findIndex(fits);
  expect(i, 'the event to put it after').toBeGreaterThanOrEqual(0);
  const at = t.events[i]!;
  t.events.splice(i + 1, 0, { ...body, seq: at.seq, t: at.t, round: at.round } as TimelineEvent);
  return t;
}
const statusOf = (t: Timeline, id: string, options: Parameters<typeof auditTimeline>[1] = {}): string => auditTimeline(t, options).results.find((r) => r.id === id)!.status;
const spinAnswer = (round: number) => (e: TimelineEvent): boolean => e.type === 'response' && e.method === 'spin' && e.round === round;

describe('the default rules', () => {
  it('pass on real rounds of the showcase: a loss, a win and a bonus', () => {
    const report = auditTimeline(clean);
    expect(formatAudit(report)).toBe('audit: ok, 3 rounds');
    expect(report.failed).toEqual([]);
    expect(report.results.filter((r) => r.status === 'warn').map((r) => r.id)).toEqual([]);
    // most rules had something to look at in three rounds
    expect(report.results.filter((r) => r.status === 'pass').length).toBeGreaterThanOrEqual(20);
  });

  it('there are 32, each with an id, one line that says what must hold, and where it comes from', () => {
    expect(DEFAULT_RULES).toHaveLength(32);
    expect(new Set(DEFAULT_RULES.map((r) => r.id)).size).toBe(32);
    for (const r of DEFAULT_RULES) {
      expect(r.id).toMatch(/^[a-z]+\.[a-z-]+$/);
      expect(r.title.length, r.id).toBeGreaterThan(20);
      expect(r.title, r.id).not.toContain('\n');
      expect(r.source.length, r.id).toBeGreaterThan(3);
      expect(auditRule(r.id)).toBe(r);
    }
  });

  it('a rule that takes a number on trust says which, and that number can be set', () => {
    for (const key of ASSUMED_LIMITS) expect(DEFAULT_LIMITS[key], key).not.toBeUndefined();
    const assuming = DEFAULT_RULES.filter((r) => r.assumes);
    expect(assuming.map((r) => r.id).sort()).toEqual(['autoplay.never-waits', 'frames.no-stall', 'load.no-long-delay', 'net.waiting-notice', 'phase.never-stuck', 'skip.honoured', 'win.shown-before-balance']);
    for (const r of assuming) expect(ASSUMED_LIMITS.some((k) => r.assumes!.startsWith(k)), r.id).toBe(true);
    // the TRC names no minimum round time: none is enforced until a market sets one
    expect(DEFAULT_LIMITS.minRoundMs).toBeNull();
    expect(DEFAULT_LIMITS).toMatchObject({ skipHonouredMs: 2000, stuckMs: 60_000, autoContinueMs: 8000, waitingNoticeMs: 5000, loadMaxMs: 10_000, loadFrameGapMs: 2000 });
  });

  it('the rows of the checklist a rule names are the rows of the manifest that name the rule', () => {
    for (const rule of DEFAULT_RULES) {
      const rows = TRC.filter((r) => r.verify.some((v) => v.kind === 'audit' && v.ref === rule.id)).map((r) => r.n);
      expect(rows, rule.id).toEqual([...(rule.trc ?? [])].sort((a, b) => a - b));
    }
  });
});

describe('a skip and the step it was pressed in', () => {
  // A round made by hand: a slam at 100 ms, then whatever `rest` puts between it and the end.
  const round = (rest: Array<[number, TimelineEventBody]>, end: number): Timeline => {
    const body: Array<[number, TimelineEventBody]> = [
      [0, { type: 'round:start', balance: 100, replay: false, autoplay: false, freeRound: false }],
      [100, { type: 'turbo', what: 'skip' }],
      ...rest,
      [end, { type: 'round:end', ms: end, balance: 100, answered: true, failed: false, mode: 'base', stake: 1, totalWin: 0, serverBalance: 100 }],
    ];
    return { ...copy(), takenAt: end, events: body.map(([t, e], seq) => ({ ...e, seq, t, round: 1 }) as TimelineEvent) };
  };
  const step = (id: number, kind: string, from: number, to: number): Array<[number, TimelineEventBody]> => [
    [from, { type: 'step', kind, edge: 'start', id }],
    [to, { type: 'step', kind, edge: 'end', id }],
  ];
  const skipRule = (t: Timeline) => auditTimeline(t).results.find((r) => r.id === 'skip.honoured')!;

  it('the step it was pressed in ends soon, and the steps after it take as long as they like', () => {
    // The slam lands the reels at 350 ms. The cascades and a card of 2.6 s play at their own pace.
    const steps = [...step(1, 'reels', 50, 350), ...[0, 1, 2].flatMap((i) => step(2 + i, 'cascade', 350 + i * 900, 1250 + i * 900)), ...step(5, 'bigwin', 3050, 5650)];
    expect(skipRule(round(steps, 5650)).status).toBe('pass');
  });

  it('a step that goes on past the limit after the press fails, and is named', () => {
    const result = skipRule(round([...step(1, 'reels', 50, 2700), ...step(2, 'wins', 2700, 2900)], 2900));
    expect(result.status).toBe('fail');
    expect(result.findings[0]!.message).toContain('"reels" went on for 2,600 ms');
  });

  it('pressed between two steps, the next step is the one that must end soon', () => {
    // A press at 100 ms, the next step from 400 ms: 2.3 s of it is over the limit.
    const slow = skipRule(round([...step(1, 'wins', 400, 2700), ...step(2, 'cascade', 2700, 2900)], 2900));
    expect(slow.status).toBe('fail');
    expect(slow.findings[0]!.message).toContain('"wins" went on for 2,300 ms');
    expect(skipRule(round([...step(1, 'wins', 400, 900), ...step(2, 'bigwin', 900, 5000)], 5000)).status).toBe('pass');
  });

  it('a game that marks no steps is measured as a whole', () => {
    expect(skipRule(round([], 1900)).status).toBe('pass');
    const result = skipRule(round([], 2900));
    expect(result.status).toBe('fail');
    expect(result.findings[0]!.message).toContain('the round went on for 2,800 ms');
  });
});

describe('one thing broken at a time', () => {
  it('a balance above the wallet during a round', () => {
    const start = clean.events.find((e) => e.type === 'round:start' && e.round === 2)! as Extract<TimelineEvent, { type: 'round:start' }>;
    const report = auditTimeline(after(copy(), spinAnswer(2), { type: 'balance', value: start.balance + 50 }));
    expect(report.failed).toContain('balance.never-above-wallet');
    const finding = report.results.find((r) => r.id === 'balance.never-above-wallet')!.findings[0]!;
    expect(finding.round).toBe(2);
    expect(formatAudit(report)).toContain('FAIL   balance.never-above-wallet');
    expect(() => assertAudit(report)).toThrow(/balance\.never-above-wallet/);
  });

  it('a second spin sent in the same round', () => {
    const t = after(copy(), (e) => e.type === 'request' && e.method === 'spin' && e.round === 1, { type: 'request', method: 'spin', mode: 'base', betIndex: 0 });
    expect(statusOf(t, 'spin.never-twice')).toBe('fail');
  });

  it('a bet that changes during a round', () => {
    expect(statusOf(after(copy(), spinAnswer(1), { type: 'bet', value: 2, index: 5 }), 'input.locked-states')).toBe('fail');
  });

  it('a round that ends with a balance the server did not give', () => {
    const t = copy();
    const end = t.events.find((e) => e.type === 'round:end' && e.round === 2)! as Extract<TimelineEvent, { type: 'round:end' }>;
    end.balance += 5;
    expect(statusOf(t, 'money.settles-to-server')).toBe('fail');
  });

  it('a round that was never reported to the HUD, and one reported twice', () => {
    const none = copy();
    none.events = none.events.filter((e) => !(e.type === 'report' && e.round === 2));
    expect(statusOf(none, 'round.reported-once')).toBe('fail');
    const report = clean.events.find((e) => e.type === 'report' && e.round === 2)! as Extract<TimelineEvent, { type: 'report' }>;
    expect(statusOf(after(copy(), (e) => e === undefined || (e.type === 'report' && e.round === 2), { type: 'report', win: report.win, stake: report.stake }), 'round.reported-once')).toBe('fail');
  });

  it('a bonus that is never closed, and free spins that are not marked', () => {
    const open = copy();
    open.events = open.events.filter((e) => !(e.type === 'turbo' && e.what === 'feature' && e.value === false));
    expect(statusOf(open, 'turbo.feature-edges')).toBe('fail');
    const unmarked = copy();
    unmarked.events = unmarked.events.filter((e) => !(e.type === 'turbo' && e.what === 'spin'));
    expect(statusOf(unmarked, 'turbo.spin-per-free-spin')).toBe('fail');
  });

  it('free spins with no announcer, no counter and no total', () => {
    const bare = copy();
    bare.events = bare.events.filter((e) => !(e.type === 'step' && (e.kind === 'announce' || e.kind === 'screen')) && !(e.type === 'counter' && e.target === 'freeSpins'));
    const report = auditTimeline(bare);
    expect(report.failed).toEqual(expect.arrayContaining(['fs.announcer', 'fs.counter', 'fs.total-win']));
  });

  it('a win with nothing that shows what won', () => {
    const silent = copy();
    silent.events = silent.events.filter((e) => !(e.type === 'step' && (e.kind === 'wins' || e.kind === 'bigwin')));
    expect(statusOf(silent, 'win.details')).toBe('fail');
  });
});

describe('limits', () => {
  it('a limit is the game\'s to set: the same rounds fail a stricter one', () => {
    expect(statusOf(clean, 'phase.never-stuck')).toBe('pass');
    expect(statusOf(clean, 'phase.never-stuck', { limits: { stuckMs: 10 } })).toBe('fail');
  });

  it('a minimum round time is checked once a market sets one', () => {
    expect(statusOf(clean, 'round.min-duration')).toBe('skipped');
    expect(statusOf(clean, 'round.min-duration', { limits: { minRoundMs: 500 } })).toBe('pass');
    const report = auditTimeline(clean, { limits: { minRoundMs: 600_000 } });
    expect(report.failed).toEqual(['round.min-duration']);
    expect(report.limits.minRoundMs).toBe(600_000);
  });

  it('what the game declares in its config travels with the timeline', () => {
    const t = copy();
    t.meta.audit = { limits: { stuckMs: 10 }, waive: { 'phase.never-stuck': 'an instant game: one phase is the whole round' } };
    const report = auditTimeline(t);
    expect(report.ok).toBe(true);
    expect(report.waived).toEqual([{ id: 'phase.never-stuck', reason: 'an instant game: one phase is the whole round', wouldFail: true }]);
    // the test that audits can still overrule it
    expect(auditTimeline(t, { limits: { stuckMs: 60_000 } }).waived[0]!.wouldFail).toBe(false);
  });
});

describe('the load (TRC 23)', () => {
  const loaded = (boot: { sinceLoadMs: number; longestFrameMs: number }): Timeline => {
    const rec = new TimelineRecorder();
    rec.record({ type: 'boot', stage: 'ready', frames: 120, ...boot });
    return rec.export();
  };

  it('a slow load, or a long stretch with no frame, is a warning: it never fails the audit', () => {
    expect(statusOf(loaded({ sinceLoadMs: 2400, longestFrameMs: 180 }), 'load.no-long-delay')).toBe('pass');
    const slow = auditTimeline(loaded({ sinceLoadMs: 14_500, longestFrameMs: 7200 }));
    expect(slow.ok).toBe(true);
    const result = slow.results.find((r) => r.id === 'load.no-long-delay')!;
    expect(result.status).toBe('warn');
    expect(result.findings.map((f) => f.message)).toEqual(['the game took 14500 ms to its first idle (limit 10000 ms)', 'the game drew no frame for 7200 ms while it loaded (limit 2000 ms)']);
  });

  it('the bounds are the game\'s to set, and a headless run on a virtual clock has no load to time', () => {
    expect(statusOf(loaded({ sinceLoadMs: 14_500, longestFrameMs: 900 }), 'load.no-long-delay', { limits: { loadMaxMs: 20_000 } })).toBe('pass');
    expect(statusOf(clean, 'load.no-long-delay')).toBe('skipped');
  });
});

describe('a page that stops drawing (a busy machine, a software renderer)', () => {
  /** A spin the server answers `waited` ms later, with the page drawing no frame for `stall` ms of it. */
  const slowSpin = (waited: number, stall: number, notice: boolean): Timeline => {
    let now = 0;
    const rec = new TimelineRecorder({ now: () => now, clock: 'real' });
    rec.round = rec.rounds = 1;
    rec.record({ type: 'round:start', balance: 100, autoplay: false, freeRound: false, replay: false });
    rec.record({ type: 'request', method: 'spin', mode: 'base', betIndex: 0 });
    if (notice) {
      now = 5000;
      rec.record({ type: 'notice', id: 1, message: 'Waiting for the server…', blocking: true, busy: true, actions: [] });
    }
    now = waited;
    if (stall) rec.record({ type: 'stall', ms: stall });
    rec.record({ type: 'response', method: 'spin', ok: true, ms: waited, totalWin: 0, balance: 99, mode: 'base' });
    return rec.export();
  };

  it('a spin unanswered for 6 s with no notice fails; the same 6 s with the page frozen for 5 of them does not', () => {
    expect(statusOf(slowSpin(6240, 0, false), 'net.waiting-notice')).toBe('fail');
    expect(statusOf(slowSpin(6240, 0, true), 'net.waiting-notice')).toBe('pass');
    // the notice is a timer of the client: it cannot fire while the page is not running
    expect(statusOf(slowSpin(6240, 5200, false), 'net.waiting-notice')).toBe('skipped');
  });

  it('the stall itself is reported, as a warning', () => {
    const report = auditTimeline(slowSpin(6240, 5200, false));
    expect(report.ok).toBe(true);
    expect(report.results.find((r) => r.id === 'frames.no-stall')).toMatchObject({ status: 'warn', findings: [{ round: 1, message: 'no frame for 5,200 ms (limit 1,000 ms)' }] });
    expect(statusOf(slowSpin(6240, 5200, false), 'frames.no-stall', { limits: { frameStallMs: 6000 } })).toBe('pass');
  });
});

describe('waivers', () => {
  it('a waived rule does not fail the audit, and shows as waived with the reason', () => {
    const t = after(copy(), spinAnswer(1), { type: 'bet', value: 2, index: 5 });
    const report = auditTimeline(t, { waive: { 'input.locked-states': 'the bet is the stake of the next card, changed at any time' } });
    expect(report.ok).toBe(true);
    expect(report.results.find((r) => r.id === 'input.locked-states')).toMatchObject({ status: 'waived', reason: 'the bet is the stake of the next card, changed at any time' });
    expect(report.waived).toEqual([{ id: 'input.locked-states', reason: 'the bet is the stake of the next card, changed at any time', wouldFail: true }]);
    expect(formatAudit(report)).toContain('waived: the bet is the stake of the next card, changed at any time (it would fail)');
  });

  it('a waiver for a rule that does not exist fails: a typo must not hide', () => {
    const report = auditTimeline(clean, { waive: { 'input.locked-state': 'typo' } });
    expect(report.ok).toBe(false);
    expect(report.failed).toEqual(['input.locked-state']);
  });
});

describe('rules of your own', () => {
  const noLongRounds: AuditRule = {
    id: 'studio.round-under-a-minute',
    title: 'No round takes more than a minute.',
    source: 'the studio',
    check: ({ rounds }) => ({ checked: rounds.length, findings: rounds.filter((r) => (r.ms ?? 0) > 60_000).map((r) => ({ round: r.n, message: `the round took ${r.ms} ms` })) }),
  };

  it('run after the default set, or alone', () => {
    const report = auditTimeline(clean, { extraRules: [noLongRounds] });
    expect(report.results).toHaveLength(33);
    expect(report.results.at(-1)).toMatchObject({ id: 'studio.round-under-a-minute', checked: 3 });
    expect(auditTimeline(clean, [noLongRounds]).results).toHaveLength(1);
  });

  it('a rule that throws is a failure of that rule, not of the run', () => {
    const broken: AuditRule = { id: 'studio.broken', title: 'A rule with a bug in it throws.', source: 'the studio', check: () => { throw new Error('undefined is not a round'); } };
    const report = auditTimeline(clean, [broken]);
    expect(report.failed).toEqual(['studio.broken']);
    expect(report.results[0]!.findings[0]!.message).toContain('undefined is not a round');
  });
});

describe('mergeAudits', () => {
  it('a rule fails when it failed on any page, and passes when it passed on one', () => {
    const good = auditTimeline(clean);
    const bad = auditTimeline(after(copy(), spinAnswer(1), { type: 'bet', value: 2, index: 5 }));
    const empty = auditTimeline(new TimelineRecorder().export()); // a page that played nothing
    expect(empty.results.every((r) => r.status === 'skipped')).toBe(true);
    const merged = mergeAudits([empty, good, bad]);
    expect(merged.rounds).toBe(6);
    expect(merged.failed).toEqual(['input.locked-states']);
    expect(merged.results.find((r) => r.id === 'money.settles-to-server')).toMatchObject({ status: 'pass', checked: 6 });
    expect(mergeAudits([empty, good]).ok).toBe(true);
    expect(mergeAudits([]).results).toEqual([]);
  });
});
