// The round timeline: one recorder, typed events, JSON out.
import { describe, expect, it } from 'vitest';
import { TIMELINE_VERSION, TimelineRecorder, describeEvent, formatTimeline, roundsOf, stepsOf, timelineEnd, type Timeline } from '../src/testing/timeline';

function recorder(): { rec: TimelineRecorder; tick: (ms: number) => void } {
  let now = 1000;
  const rec = new TimelineRecorder({ now: () => now, clock: 'virtual' });
  return { rec, tick: (ms) => void (now += ms) };
}

/** A round as the instrumenting code files it: a trip away from idle. */
function round(rec: TimelineRecorder, tick: (ms: number) => void, body: () => void): void {
  rec.round = ++rec.rounds;
  rec.record({ type: 'round:start', balance: 100, autoplay: false, freeRound: false, replay: false });
  rec.record({ type: 'phase', name: 'spin', from: 'idle' });
  rec.record({ type: 'request', method: 'spin', mode: 'base', betIndex: 3 });
  tick(40);
  rec.record({ type: 'response', method: 'spin', ok: true, ms: 40, totalWin: 2, balance: 101, mode: 'base' });
  rec.record({ type: 'phase', name: 'present', from: 'spin' });
  body();
  rec.record({ type: 'phase', name: 'settle', from: 'present' });
  rec.record({ type: 'phase', name: 'idle', from: 'settle' });
  rec.record({ type: 'round:end', ms: rec.time() - rec.export().events.find((e) => e.type === 'round:start' && e.round === rec.round)!.t, balance: 101, answered: true, failed: false, mode: 'base', stake: 1, totalWin: 2, serverBalance: 101 });
  rec.round = 0;
}

describe('TimelineRecorder', () => {
  it('numbers and times every event, and files it under the round in play', () => {
    const { rec, tick } = recorder();
    rec.record({ type: 'boot', stage: 'ready' });
    tick(250);
    round(rec, tick, () => {
      tick(300);
      rec.reelStop(0);
    });
    const t = rec.export();
    expect(t.version).toBe(TIMELINE_VERSION);
    expect(t.clock).toBe('virtual');
    expect(t.events.map((e) => e.seq)).toEqual(t.events.map((_, i) => i + 1));
    expect(t.events[0]).toMatchObject({ type: 'boot', t: 0, round: 0 });
    expect(t.events.find((e) => e.type === 'reel:stop')).toMatchObject({ t: 590, round: 1, reel: 0 });
    expect(t.events.at(-1)).toMatchObject({ type: 'round:end', round: 1, ms: 340 });
    expect(rec.position).toBe(t.events.length);
    expect(rec.last).toMatchObject({ type: 'round:end' });
    expect(timelineEnd(t)).toBe(590);
  });

  it('is plain data: it survives JSON, and the copy reads the same', () => {
    const { rec, tick } = recorder();
    round(rec, tick, () => {
      const end = rec.step('wins', { label: 'line 3', amount: 2 });
      tick(700);
      end();
    });
    const t = rec.export();
    const copy = JSON.parse(JSON.stringify(t)) as Timeline;
    expect(copy).toEqual(t);
    expect(roundsOf(copy)).toEqual(roundsOf(t));
    // an export is a copy: what is recorded later does not change it
    rec.mark('later');
    expect(t.events.some((e) => e.type === 'mark')).toBe(false);
  });

  it('steps: named stretches with a start and an end, nested and overlapping', async () => {
    const { rec, tick } = recorder();
    const outer = rec.step('bonus:enter');
    tick(100);
    await rec.during('transition', async () => tick(600), { label: 'to the bonus' });
    tick(50);
    outer();
    outer(); // closing twice records once
    const steps = stepsOf(rec.export().events);
    expect(steps.map((s) => [s.kind, s.start, s.end, s.label])).toEqual([
      ['bonus:enter', 0, 750, undefined],
      ['transition', 100, 700, 'to the bonus'],
    ]);
    // a step that never ended is still there, open
    rec.step('screen', { waits: 'player' });
    expect(stepsOf(rec.export().events).at(-1)).toMatchObject({ kind: 'screen', end: null, data: { waits: 'player' } });
  });

  it('a step still ends when its work throws', async () => {
    const { rec } = recorder();
    await expect(rec.during('wins', () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(rec.export().events.map((e) => (e.type === 'step' ? e.edge : e.type))).toEqual(['start', 'end']);
  });

  it('reads rounds off the events: phases, money, steps, skips, the case that was forced', () => {
    const { rec, tick } = recorder();
    rec.record({ type: 'case', facts: { id: 'base:5', mode: 'base', row: 5, payout: 2, feature: false } });
    round(rec, tick, () => {
      const end = rec.step('reels');
      tick(500);
      rec.record({ type: 'turbo', what: 'skip' });
      end();
    });
    round(rec, tick, () => tick(10));
    const [first, second] = roundsOf(rec.export());
    expect(first).toMatchObject({ n: 1, start: 0, end: 540, ms: 540, requested: true, answered: true, failed: false, replay: false, mode: 'base', stake: 1, totalWin: 2, serverBalance: 101, startBalance: 100, endBalance: 101, skips: [540], feature: false, case: { id: 'base:5' } });
    expect(first!.phases.map((p) => [p.name, p.start, p.end])).toEqual([
      ['spin', 0, 40],
      ['present', 40, 540],
      ['settle', 540, 540],
    ]);
    expect(first!.steps).toHaveLength(1);
    expect(second!.case).toBeUndefined(); // a case names the next round only
    expect(second!.n).toBe(2);
  });

  it('exports a part: the events after a point, or one round', () => {
    const { rec, tick } = recorder();
    round(rec, tick, () => tick(10));
    const at = rec.position;
    round(rec, tick, () => tick(10));
    expect(rec.export({ since: at }).events.every((e) => e.seq > at && e.round === 2)).toBe(true);
    expect(rec.export({ round: 1 }).events.every((e) => e.round === 1)).toBe(true);
    expect(rec.export({ round: 1 }).events.length + rec.export({ round: 2 }).events.length).toBe(rec.export().events.length);
  });

  it('keeps the newest events when it is full, and says how many it dropped', () => {
    const rec = new TimelineRecorder({ limit: 100 });
    for (let i = 0; i < 130; i++) rec.mark(`m${i}`);
    const t = rec.export();
    expect(t.events).toHaveLength(100);
    expect(t.dropped).toBe(30);
    expect(t.events[0]).toMatchObject({ name: 'm30', seq: 31 });
  });

  it('clear forgets the events; the clock and the numbering go on', () => {
    const { rec, tick } = recorder();
    rec.mark('a');
    tick(500);
    rec.clear();
    rec.mark('b');
    expect(rec.export().events).toEqual([{ seq: 2, t: 500, round: 0, type: 'mark', name: 'b' }]);
  });

  it('a listener hears every event, and one that throws does not break the recording', () => {
    const { rec } = recorder();
    const heard: string[] = [];
    rec.on(() => {
      throw new Error('a bad listener');
    });
    const off = rec.on((e) => heard.push(e.type));
    rec.mark('a');
    off();
    rec.mark('b');
    expect(heard).toEqual(['mark']);
    expect(rec.export().events).toHaveLength(2);
  });

  it('prints as text, one event a line, for a failing test or an agent', () => {
    const { rec, tick } = recorder();
    round(rec, tick, () => {
      tick(300);
      rec.record({ type: 'input', action: 'skip', accepted: true, via: 'bridge' });
    });
    const text = formatTimeline(rec.export());
    expect(text.split('\n')).toHaveLength(rec.export().events.length);
    expect(text).toContain('response     spin ok in 40 ms, win 2, balance 101');
    expect(text).toMatch(/340\.0 +r1 +input +skip via bridge/);
    expect(formatTimeline(rec.export(), { types: ['input'] }).split('\n')).toHaveLength(1);
    expect(describeEvent({ seq: 1, t: 0, round: 0, type: 'reel:stop', reel: 2 })).toBe('reel 2');
  });
});
