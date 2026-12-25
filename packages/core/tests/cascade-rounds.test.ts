// @vitest-environment jsdom
//
// The kit on a game that is not the showcase: cascades, free spins with retriggers, a bought round
// under another name, a round of a few hundred steps that runs for minutes. The game and its math
// are in ./cascade-game. Nothing here names a payline, a mode the kit knows, or a row the kit knows.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LoadedArtifact } from '../src/math/artifact';
import { auditTimeline, formatAudit, type AuditReport } from '../src/testing/audit';
import { findCase, pickCases } from '../src/testing/cases';
import { formatMatrix, momentsOf, skipMatrix } from '../src/testing/matrix';
import { createScenario, type Scenario } from '../src/testing/scenario';
import { roundsOf } from '../src/testing/timeline';
import { BASE, BUY, cascadeGame, cascadeMath, SCENARIOS, type CascadeOptions } from './cascade-game';

let math: LoadedArtifact;
const open: Scenario[] = [];
const rowOf = (rows: Record<string, unknown>, name: string): number => Object.keys(rows).indexOf(name);
const result = (audit: AuditReport, id: string): AuditReport['results'][number] => audit.results.find((r) => r.id === id)!;

async function boot(options: CascadeOptions & { scenarios?: boolean } = {}): Promise<Scenario & { view: { slams: number } }> {
  const { scenarios, ...rest } = options;
  const made = cascadeGame(rest);
  const s = await createScenario({ game: made.game, math, mock: { balance: 1_000_000 }, ...(scenarios === false ? {} : { scenarios: SCENARIOS }) });
  open.push(s);
  return Object.assign(s, { view: made.view });
}

beforeAll(async () => {
  math = await cascadeMath();
});
afterEach(() => {
  for (const s of open.splice(0)) s.dispose();
});

describe('the rounds a game names', () => {
  it('the picker takes its modes and prices from the math and adds a case for every scenario', async () => {
    const cases = await pickCases(math, { scenarios: SCENARIOS });
    expect([...new Set(cases.map((c) => c.mode))]).toEqual(['base', 'feature']);
    expect(cases.filter((c) => c.mode === 'feature').every((c) => c.modeType === 'Purchase' && c.cost === 75 && c.feature)).toBe(true);

    const named = Object.fromEntries(cases.filter((c) => c.tags.includes('scenario')).map((c) => [`${c.mode}:${c.name}`, c.id]));
    expect(named).toEqual({
      'base:chain3': `base:${rowOf(BASE, 'chain3')}`,
      'base:trigger': `base:${rowOf(BASE, 'trigger')}`,
      'base:retrigger': `base:${rowOf(BASE, 'retrigger')}`,
      'base:long': `base:${rowOf(BASE, 'long')}`,
      'base:cap': `base:${rowOf(BASE, 'cap')}`,
      'feature:trigger': `feature:${rowOf(BUY, 'trigger')}`,
      'feature:cap': `feature:${rowOf(BUY, 'cap')}`,
    });
    expect(cases.find((c) => c.name === 'cap' && c.mode === 'base')).toMatchObject({ about: 'The 5,000x cap', payout: 5000 });
    // a row picked for a tier and named by the game is one case with both reasons
    const cap = cases.find((c) => c.id === `base:${rowOf(BASE, 'cap')}`)!;
    expect(cap.tags).toEqual(expect.arrayContaining(['max', 'scenario']));
    expect(cases.filter((c) => c.id === cap.id)).toHaveLength(1);
    // the reader finds the retrigger in the book by itself: no scenario is needed for that
    const plain = await pickCases(math);
    expect(plain.find((c) => c.tags.includes('retrigger'))).toMatchObject({ mode: 'base', retriggers: 1, feature: true });
    expect(plain.some((c) => c.tags.includes('scenario'))).toBe(false);
  });

  it('a scenario is found by its name, by <mode>:<name>, and wins over a kind of round of the same name', async () => {
    const opts = { scenarios: SCENARIOS };
    expect((await findCase(math, 'trigger', opts))!.id).toBe(`base:${rowOf(BASE, 'trigger')}`);
    expect((await findCase(math, 'feature:trigger', opts))!.id).toBe(`feature:${rowOf(BUY, 'trigger')}`);
    expect((await findCase(math, 'feature:cap', opts))!.payout).toBe(5000);
    expect((await findCase(math, { name: 'long' }, opts))!.freeSpins).toBe(40);
    // `retrigger` is also a kind of round the picker knows: the game's own round of that name is meant
    expect((await findCase(math, 'retrigger', opts))!.name).toBe('retrigger');
    // and without the list it is the picker's
    expect((await findCase(math, 'retrigger'))!.tags).toContain('retrigger');
    await expect(findCase(math, 'chain3')).rejects.toThrow(/nor a scenario/);
  });

  it('a list and a math that have drifted apart are an error that says which round', async () => {
    await expect(pickCases(math, { scenarios: [{ name: 'trailTop', mode: 'base', where: 'mult === 123456' }] })).rejects.toThrow(/no round of the mode "base" fits the scenario "trailTop"/);
    await expect(pickCases(math, { scenarios: [{ name: 'trigger', mode: 'buyfs', where: 'true' }] })).rejects.toThrow(/for the mode "buyfs", and the math has base, feature/);
    await expect(pickCases(math, { scenarios: [{ name: 'broken', mode: 'base', where: 'mult ===' }] })).rejects.toThrow(/"broken" is not a JavaScript expression/);
    await expect(pickCases(math, { scenarios: [{ name: 'throws', mode: 'base', where: 'book.nope.length > 0' }] })).rejects.toThrow(/"throws" threw on row 0 of "base"/);
  });

  it('the bridge lists them, plays one by name, and takes more as text', async () => {
    const s = await boot();
    expect(s.bridge.scenarios()).toHaveLength(SCENARIOS.length);
    expect(s.bridge.scenarios().find((x) => x.name === 'cap' && x.mode === 'base')).toEqual({ name: 'cap', mode: 'base', about: 'The 5,000x cap' });
    const listed = await s.bridge.cases();
    expect(listed.filter((c) => c.tags.includes('scenario'))).toHaveLength(SCENARIOS.length);

    const played = await s.play('chain3');
    expect(played.problems).toEqual([]);
    expect(played.case).toMatchObject({ name: 'chain3', payout: 6 });
    expect(played.round!.case).toMatchObject({ name: 'chain3', about: 'Three cascades in a row' });
    expect(played.round!.steps.filter((st) => st.kind === 'cascade')).toHaveLength(3);

    // a driver outside the page adds its own, as text; one of the same name and mode is replaced
    s.bridge.scenarios([{ name: 'dead', mode: 'base', where: 'mult === 0' }, { name: 'chain3', mode: 'base', where: `(book.match(/"cascade"/g) || []).length === 4` }]);
    expect(s.bridge.scenarios()).toHaveLength(SCENARIOS.length + 1);
    expect((await s.play('dead')).case!.payout).toBe(0);
    expect((await s.play('chain3')).case!.id).toBe(`base:${rowOf(BASE, 'big')}`);
    expect(() => s.bridge.scenarios([{ name: 'x', mode: 'base' } as never])).toThrow(/a scenario is \{ name, mode, where \}/);
  });

  it('the same name in two modes plays the round of each mode, at its own price', async () => {
    const s = await boot();
    const before = s.state().balance;
    const base = await s.play('base:trigger');
    expect(base.problems).toEqual([]);
    expect(base.round).toMatchObject({ mode: 'base', feature: true });
    const bought = await s.play('feature:trigger');
    expect(bought.problems).toEqual([]);
    expect(bought.round).toMatchObject({ mode: 'feature', feature: true });
    expect(bought.round!.stake! / base.round!.stake!).toBe(75);
    const bet = base.round!.stake!;
    expect(s.state().balance).toBeCloseTo(before - bet + 15 * bet - 75 * bet + 120 * bet, 6);
  });
});

describe('a round of many steps', () => {
  it('free spins with a retrigger pass the four free spins rows of the checklist', async () => {
    const s = await boot();
    const played = await s.play('retrigger');
    expect(played.problems).toEqual([]);
    expect(formatAudit(played.audit)).toContain('audit: ok');
    for (const id of ['fs.announcer', 'fs.counter', 'fs.total-win', 'fs.retrigger', 'turbo.feature-edges', 'turbo.spin-per-free-spin']) {
      expect(result(played.audit, id), id).toMatchObject({ status: 'pass', findings: [] });
      expect(result(played.audit, id).checked, id).toBeGreaterThan(0);
    }
    const round = played.round!;
    expect(round.steps.filter((st) => st.kind === 'spin')).toHaveLength(4);
    expect(round.steps.filter((st) => st.data?.about === 'retrigger')).toHaveLength(1);
    // the counter the player saw: 2, down to 1, up to 3 on the retrigger, then down to 0
    const counter = round.events.flatMap((e) => (e.type === 'counter' && e.target === 'freeSpins' ? [e.value] : []));
    expect(counter).toEqual([2, 1, 3, 2, 1, 0, 0]);
  });

  it('a game that tells the core nothing about its bonus is caught, and its money is still right', async () => {
    const s = await boot({ unmarked: true });
    // its screens wait for a tap and are on no timeline: the test taps blind, twice a second
    const played = await s.play('retrigger', { inputs: [{ at: { event: 'round:start' }, do: 'continue', times: 120, everyMs: 500 }] });
    expect(played.state).toMatchObject({ idle: true, inRound: false });
    expect(played.state.balance).toBeCloseTo(1_000_000 - played.round!.stake! + played.expectedWin!, 6);
    expect(played.round!.steps).toEqual([]);
    expect(played.audit.failed).toEqual(expect.arrayContaining(['turbo.feature-edges', 'turbo.spin-per-free-spin']));
    expect(result(played.audit, 'turbo.feature-edges').findings[0]!.message).toMatch(/ctx\.turbo\.feature\(true\) was never called/);
    expect(result(played.audit, 'turbo.spin-per-free-spin').findings[0]!.message).toMatch(/plays 4 free spins and ctx\.turbo\.spin\(\) was called 0 times/);
  });

  it('a screen nobody taps and nothing times out leaves the round open, and the audit says where it stands', async () => {
    const s = await boot({ unmarked: true });
    const played = await s.play('trigger', { maxMs: 200_000 });
    expect(played.state.inRound).toBe(true);
    expect(played.problems.join('\n')).toMatch(/did not end/);
    expect(played.audit.failed).toContain('phase.never-stuck');
    expect(result(played.audit, 'phase.never-stuck').findings[0]!.message).toMatch(/nothing happened in "present" for .* ms, and it was still running when the timeline was taken/);
  });

  it('a total win screen may show what the free spins paid, when it says so, and never more than the round won', async () => {
    const s = await boot({ featureTotal: true });
    const played = await s.play('retrigger');
    const screen = played.round!.steps.find((st) => st.data?.about === 'total-win')!;
    // the spin that triggered won 1 bet by itself: the screen shows 15 of the round's 16
    expect(screen.data!.amount).toBeCloseTo(played.expectedWin! * (15 / 16), 6);
    expect(result(played.audit, 'fs.total-win')).toMatchObject({ status: 'pass', findings: [] });

    // the same amount without the word is a screen that disagrees with the round
    const t = JSON.parse(JSON.stringify(played.timeline)) as typeof played.timeline;
    for (const e of t.events) if (e.type === 'step' && e.data?.about === 'total-win') delete e.data.of;
    expect(result(auditTimeline(t), 'fs.total-win').findings[0]!.message).toMatch(/the total win announcer showed .*; the round won/);
  });

  it('forty free spins at normal speed: over a minute, one round, whole on the timeline, and the audit passes', async () => {
    const s = await boot();
    const played = await s.play('long', { maxMs: 30 * 60_000 });
    expect(played.problems).toEqual([]);
    const round = played.round!;
    expect(round.ms!).toBeGreaterThan(60_000);
    expect(round.steps.filter((st) => st.kind === 'spin')).toHaveLength(40);
    expect(round.steps.filter((st) => st.kind === 'cascade')).toHaveLength(120);
    expect(round.events[0]!.type).toBe('round:start');
    expect(round.events.at(-1)!.type).toBe('round:end');
    // a phase that runs for minutes is not a stuck phase while things keep happening in it
    expect(result(played.audit, 'phase.never-stuck')).toMatchObject({ status: 'pass', findings: [] });
    expect(result(played.audit, 'fs.counter')).toMatchObject({ status: 'pass', findings: [] });
    expect(played.audit.ok, formatAudit(played.audit)).toBe(true);
    expect(s.state().balance).toBeCloseTo(1_000_000 - round.stake! + 120 * round.stake!, 6);
  });

  it('a recorder with little room keeps the round in play whole', async () => {
    const made = cascadeGame();
    const s = await createScenario({ game: made.game, math, mock: { balance: 1_000_000 }, scenarios: SCENARIOS, limit: 300 });
    open.push(s);
    await s.play('chain3');
    await s.play('trigger');
    const played = await s.play('long', { maxMs: 30 * 60_000 });
    expect(played.round!.events.length).toBeGreaterThan(300);
    expect(played.round!.events[0]!.type).toBe('round:start');
    expect(played.round!.case).toMatchObject({ name: 'long', freeSpins: 40 });
    expect(played.problems).toEqual([]);
    expect(played.audit.ok, formatAudit(played.audit)).toBe(true);
    // once it is over the room is given back: its start is cut, and a round with no start is not
    // read as a round, so nothing is audited by halves
    const last = await s.play('chain3');
    const kept = s.timeline();
    expect(kept.events.length).toBeLessThanOrEqual(300);
    expect(kept.events.some((e) => e.round === played.round!.n)).toBe(true);
    expect(kept.events.some((e) => e.type === 'round:start' && e.round === played.round!.n)).toBe(false);
    expect(roundsOf(kept).map((r) => r.n)).toEqual([last.round!.n]);
    expect(s.audit().ok).toBe(true);
  });

  it('a round that goes quiet for longer than the limit is reported, with the phase and how long', async () => {
    const s = await boot({ silenceMs: 95_000 });
    const played = await s.play('chain3', { maxMs: 10 * 60_000 });
    expect(played.audit.failed).toContain('phase.never-stuck');
    expect(result(played.audit, 'phase.never-stuck').findings[0]!.message).toMatch(/nothing happened in "present" for 9\d,\d{3} ms/);
    s.dispose();
    // a game whose round is slow by design says so, and the report says it was let off
    const slow = await boot({ silenceMs: 95_000, config: { audit: { limits: { stuckMs: 120_000 } } } });
    expect((await slow.play('chain3', { maxMs: 10 * 60_000 })).audit.failed).not.toContain('phase.never-stuck');
    slow.dispose();
    const waived = await boot({ silenceMs: 95_000, config: { audit: { waive: { 'phase.never-stuck': 'a slow reveal is the game' } } } });
    const report = (await waived.play('chain3', { maxMs: 10 * 60_000 })).audit;
    expect(report.failed).not.toContain('phase.never-stuck');
    expect(report.waived).toContainEqual({ id: 'phase.never-stuck', reason: 'a slow reveal is the game', wouldFail: true });
  });

  it('a press at every kind of step of the round, the first and the last of each, ends the round right', async () => {
    const s = await boot();
    const { round } = await s.play('retrigger');
    const moments = momentsOf(round!);
    expect(moments.map((m) => m.id)).toEqual(expect.arrayContaining(['step:reels', 'step:reels:last', 'step:wins', 'step:cascade', 'step:cascade:last', 'step:bonus:enter', 'step:announce:last', 'step:spin:last', 'step:screen', 'step:bonus:exit']));
    expect(moments.every((m) => m.case === round!.case!.id)).toBe(true);
    const rows = await skipMatrix(s, { moments });
    expect(rows.filter((r) => !r.ok), formatMatrix(rows)).toEqual([]);
    expect(rows.filter((r) => !r.reached), formatMatrix(rows)).toEqual([]);
    expect(rows.every((r) => r.case === round!.case!.id)).toBe(true);
  });

  it('a press every 300 ms through the whole long round: it ends at idle with the money of the book', async () => {
    const s = await boot();
    const played = await s.play('long', { maxMs: 30 * 60_000, inputs: [{ at: { event: 'round:start' }, do: 'skip', times: 400, everyMs: 300 }] });
    expect(played.problems).toEqual([]);
    expect(played.state).toMatchObject({ idle: true, inRound: false });
    expect(played.round!.steps.filter((st) => st.kind === 'spin')).toHaveLength(40);
    expect(played.state.balance).toBeCloseTo(1_000_000 - played.round!.stake! + played.expectedWin!, 6);
  });

  it('the standard skip matrix finds its moments in a cascading game by itself', async () => {
    const s = await boot({ scenarios: false });
    const rows = await skipMatrix(s);
    expect(rows.filter((r) => !r.ok), formatMatrix(rows)).toEqual([]);
    const reached = rows.filter((r) => r.reached).map((r) => r.moment);
    expect(reached).toEqual(expect.arrayContaining(['reel-spin', 'reel-stop', 'wins', 'announce', 'bonus-enter', 'transition', 'free-spin', 'retrigger', 'bonus-end', 'settle', 'double', 'spam']));
  });
});
