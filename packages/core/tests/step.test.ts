// A step is what one press skips: `ctx.step` (engine/step.ts) on the turbo clock.
import { describe, expect, it } from 'vitest';
import { TurboClock, makeStep } from '../src/engine/index';

const gate = (): { wait: Promise<void>; open: () => void } => {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open };
};

describe('a step is what one press skips', () => {
  it('a skip hurries the step in play and is used up when that step ends', async () => {
    const turbo = new TurboClock();
    const step = makeStep(turbo);
    const reels = gate();
    const played = step('reels', () => reels.wait);
    turbo.skip();
    expect(turbo.skipped).toBe(true);
    reels.open();
    await played;
    expect(turbo.skipped).toBe(false);
  });

  it('the next step plays at its own pace: its delays take their time', async () => {
    const turbo = new TurboClock();
    const step = makeStep(turbo);
    await step('reels', async () => {
      turbo.skip();
      // Hurried: a delay inside the skipped step is over at once.
      const t = performance.now();
      await turbo.delay(200);
      expect(performance.now() - t).toBeLessThan(50);
    });
    const t = performance.now();
    await step('wins', () => turbo.delay(60));
    expect(performance.now() - t).toBeGreaterThanOrEqual(50);
  });

  it('pressed between two steps, it is used up by the next one', async () => {
    const turbo = new TurboClock();
    const step = makeStep(turbo);
    await step('reels', async () => {});
    turbo.skip();
    expect(turbo.skipped).toBe(true);
    await step('wins', async () => expect(turbo.skipped).toBe(true));
    expect(turbo.skipped).toBe(false);
  });

  it('a new spin inside the round ends a skip too', () => {
    const turbo = new TurboClock();
    turbo.skip();
    turbo.spin();
    expect(turbo.skipped).toBe(false);
  });

  it('a step that throws still ends: the skip is used up and the mark is closed', async () => {
    const turbo = new TurboClock();
    const marks: string[] = [];
    const step = makeStep(turbo, { step: (kind) => (marks.push(`start ${kind}`), () => void marks.push(`end ${kind}`)) });
    turbo.skip();
    await expect(step('wins', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(turbo.skipped).toBe(false);
    expect(marks).toEqual(['start wins', 'end wins']);
  });

  it('takes a promise or a function, and hands back what the work returns', async () => {
    const step = makeStep(new TurboClock());
    expect(await step('a', Promise.resolve(1))).toBe(1);
    expect(await step('b', () => 2)).toBe(2);
    expect(await step('c', async () => 3)).toBe(3);
  });
});
