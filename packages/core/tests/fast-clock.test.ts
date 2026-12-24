// `fastClock()` from @artubeplate/core/testing: a headless test plays the kit's animations as
// fast as the machine runs them, a frame at a time, and hands the clock back when it is done.
import { describe, it, expect, afterEach } from 'vitest';
import { MotionClock, clock as shared, tweens } from '../src/motion/clock';
import { fastClock } from '../src/testing/fast-clock';
import * as testing from '../src/testing';

const releases: Array<() => void> = [];
afterEach(() => {
  for (const release of releases.splice(0)) release();
  shared.clear();
});
const fast = (...args: Parameters<typeof fastClock>): (() => void) => {
  const release = fastClock(...args);
  releases.push(release);
  return release;
};

describe('fastClock', () => {
  it('is what @artubeplate/core/testing exports', () => {
    expect(testing.fastClock).toBe(fastClock);
  });

  it('an awaited animation on the shared clock ends in a few milliseconds, played frame by frame', async () => {
    fast();
    const o = { x: 0 };
    const seen: number[] = [];
    const order: string[] = [];
    const from = shared.time;
    const started = performance.now();
    const tl = tweens
      .timeline({ onComplete: () => order.push('complete') })
      .to(o, { x: 100, duration: 4, ease: 'none', onUpdate: () => seen.push(o.x) })
      .call(() => order.push('half way'), [], 2);
    await tl;
    order.push('after the await');
    expect(o.x).toBe(100);
    expect(performance.now() - started).toBeLessThan(2000); // 4 s of animation
    expect(shared.time - from).toBeGreaterThanOrEqual(4);
    expect(shared.time - from).toBeLessThan(4.05);
    // Every frame a game would have drawn was played: 60 a second, each one further than the last.
    expect(seen.length).toBeGreaterThanOrEqual(240);
    expect(seen.length).toBeLessThanOrEqual(242);
    expect(seen.every((x, i) => i === 0 || x > seen[i - 1]!)).toBe(true);
    expect(order).toEqual(['half way', 'complete', 'after the await']);
    expect(shared.busy).toBe(false);

    // One after the other, and a wait on the clock: each is awaited in turn.
    await tweens.to(o, { x: 0, duration: 0.5 });
    await new Promise<void>((resolve) => void tweens.delayedCall(0.25, resolve));
    expect(o.x).toBe(0);
    expect(shared.time - from).toBeGreaterThanOrEqual(4.75);
  });

  it('takes the length of a frame, and any clock', async () => {
    const clock = new MotionClock();
    clock.drive(null);
    fast({ clock, frameMs: 100 });
    const o = { x: 0 };
    const seen: number[] = [];
    await clock.tweens.to(o, { x: 10, duration: 1, ease: 'none', onUpdate: () => seen.push(o.x) });
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(clock.time).toBe(1);
    expect(() => fastClock({ frameMs: 0 })).toThrow(/frameMs is a number of milliseconds above 0/);
    expect(() => fastClock({ frameMs: Number.NaN })).toThrow(/frameMs/);
  });

  it('released, it stops and gives the clock back to what drove it before', async () => {
    const clock = new MotionClock();
    clock.drive(null); // a test that ticks by hand
    const release = fast({ clock });
    const o = { x: 0 };
    await clock.tweens.to(o, { x: 1, duration: 0.5 });
    // An animation that repeats for ever keeps the frames coming, until the release.
    clock.tweens.to(o, { x: 0, duration: 0.1, repeat: -1, yoyo: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const reached = clock.time;
    expect(reached).toBeGreaterThan(0.6);
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(clock.time).toBe(reached);
    clock.tick(100); // the hand has it again
    expect(clock.time).toBeCloseTo(reached + 0.1, 9);
    release(); // twice is once
  });

  it('started over a clock that already has something to play, it plays it', async () => {
    const clock = new MotionClock();
    clock.drive(null);
    const o = { x: 0 };
    const tween = clock.tweens.to(o, { x: 1, duration: 1 });
    fast({ clock });
    await tween;
    expect(o.x).toBe(1);
  });
});
