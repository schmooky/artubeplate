// The kit's tweener beyond the numbers in tween-parity.test.ts: the clock and what drives it,
// what is refused when a tween is made, what a failing callback or target takes down with it,
// promises, and the few places where it does not do what GSAP did, on purpose.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { MotionClock, clock as shared, tweens as sharedTweens, type ClockTicker } from '../src/motion/clock';
import { setTweenErrorHandler, type TweenFault } from '../src/motion/tween';
import { resolveEase } from '../src/motion/ease';
import { SCENES, run } from './tween-parity.scenarios';

function manual(): MotionClock {
  const clock = new MotionClock();
  clock.drive(null);
  return clock;
}

/** A Pixi-like ticker a test fires by hand. */
function fakeTicker() {
  const listeners: Array<{ fn: () => void; context: unknown; priority: number | undefined }> = [];
  const ticker = {
    elapsedMS: 0,
    add(fn: () => void, context?: unknown, priority?: number) {
      listeners.push({ fn, context, priority });
    },
    remove(fn: () => void, context?: unknown) {
      const i = listeners.findIndex((l) => l.fn === fn && l.context === context);
      if (i >= 0) listeners.splice(i, 1);
    },
    fire(ms: number) {
      ticker.elapsedMS = ms;
      for (const l of [...listeners]) l.fn.call(l.context);
    },
  };
  return { ticker: ticker satisfies ClockTicker & { fire(ms: number): void }, listeners };
}

/** `requestAnimationFrame` and `performance.now` a test steps by hand. */
function fakeFrames() {
  let now = 1000;
  let id = 0;
  const queue = new Map<number, (t: number) => void>();
  vi.stubGlobal('requestAnimationFrame', (fn: (t: number) => void) => {
    queue.set(++id, fn);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => void queue.delete(handle));
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  return {
    get pending() {
      return queue.size;
    },
    frame(ms: number) {
      now += ms;
      const due = [...queue.values()];
      queue.clear();
      for (const fn of due) fn(now);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the clock', () => {
  it('moves only when it is ticked, by exactly what it is ticked', () => {
    const clock = manual();
    const o = { x: 0 };
    clock.tweens.to(o, { x: 100, duration: 1, ease: 'none' });
    expect(o.x).toBe(0);
    clock.tick(250);
    expect(o.x).toBe(25);
    expect(clock.time).toBe(0.25);
    clock.tick(0);
    expect(o.x).toBe(25);
    clock.tick(2000);
    expect(o.x).toBe(100);
    expect(() => clock.tick(-1)).toThrow(/ticks forward/);
    expect(() => clock.tick(Number.NaN)).toThrow(/ticks forward/);
  });

  it('counts a frame that comes more than half a second late as one 33 ms frame', () => {
    const clock = manual();
    const o = { x: 0 };
    clock.tweens.to(o, { x: 1000, duration: 1, ease: 'none' });
    clock.frame(16);
    expect(o.x).toBe(16);
    clock.frame(500);
    expect(o.x).toBe(516);
    clock.frame(501); // a tab that was hidden
    expect(o.x).toBe(549);
    clock.frame(60_000);
    expect(o.x).toBe(582);
    clock.frame(-5); // a clock that went back
    expect(o.x).toBe(582);
  });

  it('is driven by a ticker through one subscription, ahead of the game`s own', () => {
    fakeFrames(); // released at the end, the clock runs itself: on frames this test never fires
    const clock = new MotionClock();
    const { ticker, listeners } = fakeTicker();
    const release = clock.drive(ticker);
    expect(listeners).toHaveLength(1);
    expect(listeners[0]!.priority).toBe(25); // pixi's UPDATE_PRIORITY.HIGH
    const o = { x: 0 };
    clock.tweens.to(o, { x: 100, duration: 1, ease: 'none' });
    clock.tweens.to({ y: 0 }, { y: 100, duration: 1, ease: 'none' });
    expect(listeners).toHaveLength(1);
    ticker.fire(100);
    expect(o.x).toBe(10);
    ticker.fire(9000); // the same cap as any frame
    expect(o.x).toBeCloseTo(13.3, 6);
    release();
    expect(listeners).toHaveLength(0);
    ticker.fire(100);
    expect(o.x).toBeCloseTo(13.3, 6);
    release(); // twice is once
  });

  it('a new driver replaces the one before, and an old release does not unhook it', () => {
    const clock = new MotionClock();
    const one = fakeTicker();
    const two = fakeTicker();
    const releaseOne = clock.drive(one.ticker);
    const releaseTwo = clock.drive(two.ticker);
    expect(one.listeners).toHaveLength(0);
    expect(two.listeners).toHaveLength(1);
    releaseOne();
    expect(two.listeners).toHaveLength(1);
    releaseTwo();
    expect(two.listeners).toHaveLength(0);
  });

  it('drives itself on animation frames, only while it has something to play', () => {
    const frames = fakeFrames();
    const clock = new MotionClock();
    expect(frames.pending).toBe(0); // making a clock asks for nothing
    const o = { x: 0 };
    clock.tweens.to(o, { x: 100, duration: 0.1, ease: 'none' });
    expect(frames.pending).toBe(1);
    clock.tweens.to({ y: 0 }, { y: 100, duration: 0.1, ease: 'none' });
    expect(frames.pending).toBe(1); // one loop, however many tweens
    frames.frame(50);
    expect(o.x).toBe(50);
    expect(frames.pending).toBe(1);
    frames.frame(50);
    expect(o.x).toBe(100);
    expect(frames.pending).toBe(0); // nothing left: the loop stops

    // A paused timeline is not work; playing it is.
    const tl = clock.tweens.timeline({ paused: true });
    tl.to(o, { x: 0, duration: 0.1, ease: 'none' });
    frames.frame(16);
    expect(frames.pending).toBe(0);
    tl.play();
    expect(frames.pending).toBe(1);
    frames.frame(50);
    expect(o.x).toBe(50);
    tl.pause();
    frames.frame(50);
    expect(o.x).toBe(50);
    expect(frames.pending).toBe(0);
    tl.resume();
    frames.frame(1000); // late: one 33 ms frame
    expect(o.x).toBe(17);

    // A tween made by a callback in the last frame of the one before keeps the loop going.
    tl.kill();
    clock.tweens.to(o, { x: 0, duration: 0.02, onComplete: () => void clock.tweens.to(o, { x: 5, duration: 0.02, ease: 'none' }) });
    frames.frame(30);
    expect(frames.pending).toBe(1);
    frames.frame(30);
    expect(o.x).toBe(5);
    expect(frames.pending).toBe(0);
  });

  it('does not drive itself while something else does, and takes over again when released', () => {
    const frames = fakeFrames();
    const clock = new MotionClock();
    const o = { x: 0 };
    clock.tweens.to(o, { x: 100, duration: 1, ease: 'none' });
    expect(frames.pending).toBe(1);
    const { ticker } = fakeTicker();
    const release = clock.drive(ticker);
    expect(frames.pending).toBe(0);
    clock.tweens.to({ y: 0 }, { y: 100, duration: 1, ease: 'none' });
    expect(frames.pending).toBe(0);
    ticker.fire(100);
    expect(o.x).toBe(10);
    release();
    expect(frames.pending).toBe(1);
    frames.frame(100);
    expect(o.x).toBe(20);
  });

  it('where there are no animation frames (Node), it runs on a timer: an awaited tween still ends', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      const clock = new MotionClock();
      expect(vi.getTimerCount()).toBe(0); // making a clock asks for nothing
      const o = { x: 0 };
      let done = false;
      void clock.tweens.to(o, { x: 100, duration: 0.1, ease: 'none' }).then(() => void (done = true));
      clock.tweens.to({ y: 0 }, { y: 1, duration: 0.05 });
      expect(vi.getTimerCount()).toBe(1); // one timer, however many tweens
      await vi.advanceTimersByTimeAsync(48); // three frames of 16 ms
      expect(o.x).toBe(48);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(64);
      expect(o.x).toBe(100);
      expect(done).toBe(true);
      expect(vi.getTimerCount()).toBe(0); // nothing left: the timer stops

      // A driver takes the clock from the timer, and gives it back.
      clock.tweens.to(o, { x: 0, duration: 0.1, ease: 'none' });
      expect(vi.getTimerCount()).toBe(1);
      const release = clock.drive(null);
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(160);
      expect(o.x).toBe(100);
      clock.tick(50);
      expect(o.x).toBe(50);
      release();
      expect(vi.getTimerCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(160);
      expect(o.x).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('releasing a driver gives the clock back to the one before it, in whatever order they go', () => {
    const frames = fakeFrames();
    const clock = new MotionClock();
    const o = { x: 0 };
    clock.tweens.to(o, { x: 1000, duration: 10, ease: 'none' });
    // Two stages on one ticker: the second goes, the first still drives.
    const one = fakeTicker();
    const releaseA = clock.drive(one.ticker);
    const releaseB = clock.drive(one.ticker);
    expect(one.listeners).toHaveLength(1);
    releaseB();
    expect(one.listeners).toHaveLength(1);
    expect(frames.pending).toBe(0);
    one.ticker.fire(100);
    expect(o.x).toBe(10);
    releaseB(); // twice is once: it does not take A's place away
    one.ticker.fire(100);
    expect(o.x).toBe(20);

    // A test takes the clock by hand over a stage, then hands it back.
    const hand = clock.drive(null);
    expect(one.listeners).toHaveLength(0);
    one.ticker.fire(100);
    expect(o.x).toBe(20);
    clock.tick(100);
    expect(o.x).toBe(30);
    hand();
    expect(one.listeners).toHaveLength(1);
    one.ticker.fire(100);
    expect(o.x).toBe(40);

    // The older of two goes first: the newer keeps driving. When it goes too, the clock runs itself.
    const two = fakeTicker();
    const releaseC = clock.drive(two.ticker);
    releaseA();
    expect(one.listeners).toHaveLength(0);
    expect(two.listeners).toHaveLength(1);
    two.ticker.fire(100);
    expect(o.x).toBe(50);
    expect(frames.pending).toBe(0);
    releaseC();
    expect(two.listeners).toHaveLength(0);
    expect(frames.pending).toBe(1);
    frames.frame(100);
    expect(o.x).toBe(60);
  });

  it('tells a hand driver when there is something to play, and says whether it is busy', () => {
    const clock = new MotionClock();
    const o = { x: 0 };
    const woken = vi.fn();
    const release = clock.drive(null, woken);
    expect(clock.busy).toBe(false);
    expect(woken).not.toHaveBeenCalled(); // nothing to play yet
    const tween = clock.tweens.to(o, { x: 100, duration: 0.1, ease: 'none' });
    expect(woken).toHaveBeenCalledTimes(1);
    expect(clock.busy).toBe(true);
    tween.pause();
    expect(clock.busy).toBe(false); // a paused animation is not work
    tween.resume();
    expect(woken).toHaveBeenCalledTimes(2);
    clock.tick(100);
    expect(clock.busy).toBe(false);
    release();

    // A driver that takes a clock with work on it is told at once.
    clock.drive(null)();
    clock.tweens.to(o, { x: 0, duration: 0.1 });
    const late = vi.fn();
    clock.drive(null, late);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('keeps its animations apart from another clock`s', () => {
    const a = manual();
    const b = manual();
    const o = { x: 0, y: 0 };
    a.tweens.to(o, { x: 100, duration: 1, ease: 'none' });
    b.tweens.to(o, { y: 100, duration: 1, ease: 'none' });
    a.tick(500);
    expect(o).toEqual({ x: 50, y: 0 });
    expect(a.tweens.isTweening(o)).toBe(true);
    b.tweens.killTweensOf(o);
    a.tick(100);
    b.tick(100);
    expect(o).toEqual({ x: 60, y: 0 });
    expect(sharedTweens).toBe(shared.tweens);
    expect(shared.animations()).toHaveLength(0);
  });

  it('lists what is on it, and clears it without a callback', () => {
    const clock = manual();
    const o = { x: 0 };
    const fired: string[] = [];
    const tween = clock.tweens.to(o, { x: 1, duration: 1, onInterrupt: () => fired.push('interrupt') });
    const tl = clock.tweens.timeline({ paused: true, onInterrupt: () => fired.push('interrupt') });
    tl.to(o, { x: 2, duration: 1 }).call(() => fired.push('call'));
    expect(clock.animations(false)).toEqual([tween, tl]);
    expect(clock.animations()).toHaveLength(4);
    clock.clear();
    expect(clock.animations()).toHaveLength(0);
    clock.tick(5000);
    expect(o.x).toBe(0);
    expect(fired).toEqual([]);
  });
});

describe('what is refused when a tween is made', () => {
  const { tweens } = manual();
  const o = { x: 0, label: 'text', nested: { x: 0 } };

  it('an ease it cannot read', () => {
    expect(() => tweens.to(o, { x: 1, ease: 'power9.out' })).toThrow(/unknown ease "power9\.out"/);
    expect(() => tweens.to(o, { x: 1, ease: 'slow(0.7, 0.7)' })).toThrow(/unknown ease/);
    expect(() => tweens.to(o, { x: 1, ease: 'back.out(a)' })).toThrow(/unknown ease/);
    expect(() => tweens.timeline().to(o, { x: 1, ease: 'expoScale(1, 2)' })).toThrow(/unknown ease/);
    expect(() => tweens.to(o, { x: 1, ease: 7 as never })).toThrow(/a name or a function/);
    expect(() => resolveEase('nope')).toThrow(/unknown ease "nope"/);
    expect(() => tweens.to(o, { x: 1, stagger: 0.1, ease: 'nope' })).toThrow(/unknown ease/);
    const half = tweens.to(o, { x: 1, ease: (t: number) => t * t });
    half.kill();
  });

  it('a setting it does not take', () => {
    for (const key of ['keyframes', 'yoyoEase', 'repeatRefresh', 'onRepeat', 'startAt', 'lazy', 'onReverseComplete', 'modifiers', 'snap']) {
      expect(() => tweens.to(o, { x: 1, [key]: 1 }), key).toThrow(new RegExp(`does not take "${key}"`));
    }
    expect(() => tweens.timeline({ defaults: { ease: 'none' } } as never)).toThrow(/a timeline does not take "defaults"/);
    expect(() => tweens.timeline({ yoyo: true } as never)).toThrow(/a timeline does not take "yoyo"/);
    expect(() => tweens.to([o, o], { x: 1, stagger: { each: 0.1, from: 'center' } as never })).toThrow(/a stagger does not take "from"/);
    expect(() => tweens.to([o, o], { x: 1, stagger: 0.1, repeat: 2 })).toThrow(/put repeat and yoyo in the stagger/);
    expect(() => tweens.to(o, { x: 1, overwrite: 'auto' as never })).toThrow(/overwrite must be true or false/);
  });

  it('a property that is not a number, or a value that is not one', () => {
    expect(() => tweens.to(o, { y: 1 })).toThrow(/cannot tween "y": the target has no such property/);
    expect(() => tweens.to(o, { label: 1 })).toThrow(/cannot tween "label": the target has a string there/);
    expect(() => tweens.to(o, { nested: 1 })).toThrow(/cannot tween "nested"/);
    expect(() => tweens.to(o, { x: '100px' })).toThrow(/"x" must be a number or a '\+=n' \/ '-=n' string, got "100px"/);
    expect(() => tweens.to(o, { x: Number.NaN })).toThrow(/"x" is NaN/);
    expect(() => tweens.to(o, { x: () => 1 })).toThrow(/"x" must be a number/);
    expect(() => tweens.fromTo(o, { x: 'left' }, { x: 1 })).toThrow(/"x" must be a number/);
    // fromTo gives both ends, so the property need not be there yet.
    const made = { x: 0 } as { x: number; y?: number };
    tweens.fromTo(made, { y: 5 }, { y: 6, duration: 1 }).kill();
    expect(made.y).toBe(5);
  });

  it('a duration, delay or repeat that makes no sense', () => {
    expect(() => tweens.to(o, { x: 1, duration: -1 })).toThrow(/duration must be/);
    expect(() => tweens.to(o, { x: 1, duration: Infinity })).toThrow(/duration must be/);
    expect(() => tweens.to(o, { x: 1, delay: -0.1 })).toThrow(/delay must be/);
    expect(() => tweens.to(o, { x: 1, repeat: 1.5 })).toThrow(/repeat must be/);
    expect(() => tweens.to(o, { x: 1, repeat: -2 })).toThrow(/repeat must be/);
    expect(() => tweens.to(o, { x: 1, repeatDelay: -1 })).toThrow(/repeatDelay must be/);
    expect(() => tweens.to(o, { x: 1, onComplete: 'done' as never })).toThrow(/onComplete must be a function/);
    expect(() => tweens.delayedCall(0.1, null as never)).toThrow(/needs a function/);
    expect(() => tweens.to(o, { x: 1 }).timeScale(0)).toThrow(/timeScale must be more than 0/);
    tweens.to(o, { x: 1, repeat: Infinity }).kill(); // the same as -1
  });

  it('a target that is not an object; a missing one is left out', () => {
    expect(() => tweens.to('#logo' as never, { x: 1 })).toThrow(/needs an object to move, got string/);
    expect(() => tweens.to([o, 5] as never, { x: 1 })).toThrow(/needs an object to move, got number/);
    const t = tweens.to([null, o, undefined], { x: 1, duration: 1 });
    expect(t.targets()).toEqual([o]);
    t.kill();
    // Nothing to move: it still takes its time, as a gap on a timeline.
    const tl = tweens.timeline({ paused: true });
    tl.to(null, { alpha: 0, duration: 0.5 }).to(o, { x: 1, duration: 0.5 });
    expect(tl.duration()).toBe(1);
    tl.kill();
  });

  it('a position it cannot read', () => {
    const tl = tweens.timeline({ paused: true });
    expect(() => tl.to(o, { x: 1 }, '<abc')).toThrow(/cannot read the position "<abc"/);
    expect(() => tl.to(o, { x: 1 }, 'a*=2')).toThrow(/cannot read the position/);
    expect(() => tl.to(o, { x: 1 }, -1)).toThrow(/a position is 0 or more seconds/);
    expect(() => tl.to(o, { x: 1 }, '-=5')).toThrow(/before the timeline starts/);
    expect(() => tl.add(5 as never)).toThrow(/takes an animation or a function/);
    expect(() => tl.eventCallback('onRepeat' as never, () => {})).toThrow(/no "onRepeat" callback/);
    tl.to(o, { x: 1, duration: 1 }, 'later'); // a label that is not there yet is made at the end
    expect(tl.labels.later).toBe(0);
    tl.kill();
  });
});

describe('a failure stops its own animation, not the frame', () => {
  function reports(): { seen: Array<[string, TweenFault]>; restore: () => void } {
    const seen: Array<[string, TweenFault]> = [];
    const before = setTweenErrorHandler((error, where) => seen.push([(error as Error).message, where]));
    return { seen, restore: () => void setTweenErrorHandler(before) };
  }

  it('an onUpdate that throws: the tween is interrupted, its neighbours play on', async () => {
    const { seen, restore } = reports();
    const clock = manual();
    const o = { x: 0, y: 0 };
    const fired: string[] = [];
    let frames = 0;
    const bad = clock.tweens.to(o, {
      x: 100,
      duration: 1,
      ease: 'none',
      onUpdate: () => {
        if (++frames === 2) throw new Error('boom');
      },
      onInterrupt: () => fired.push('interrupt'),
      onComplete: () => fired.push('complete'),
    });
    clock.tweens.to(o, { y: 100, duration: 1, ease: 'none', onComplete: () => fired.push('other complete') });
    clock.tick(100);
    clock.tick(100);
    expect(seen).toEqual([['boom', 'onUpdate']]);
    expect(fired).toEqual(['interrupt']);
    clock.tick(800);
    expect(o).toEqual({ x: 20, y: 100 });
    expect(fired).toEqual(['interrupt', 'other complete']);
    expect(clock.animations()).toHaveLength(0);
    expect(bad.isActive()).toBe(false);
    restore();
  });

  it('a target that cannot be written (a destroyed display object)', () => {
    const { seen, restore } = reports();
    const clock = manual();
    let dead = false;
    let x = 0;
    const sprite = {
      get x(): number {
        return x;
      },
      set x(v: number) {
        if (dead) throw new TypeError("Cannot set properties of null (setting 'x')");
        x = v;
      },
    };
    const other = { y: 0 };
    const fired: string[] = [];
    const tl = clock.tweens.timeline({ onComplete: () => fired.push('timeline complete') });
    tl.to(sprite, { x: 100, duration: 1, ease: 'none', onInterrupt: () => fired.push('interrupt') }).to(other, { y: 100, duration: 1, ease: 'none' }, 0);
    clock.tick(100);
    dead = true;
    expect(() => clock.tick(100)).not.toThrow();
    expect(seen).toEqual([["Cannot set properties of null (setting 'x')", 'write']]);
    expect(fired).toEqual(['interrupt']);
    clock.tick(900);
    expect(seen).toHaveLength(1); // reported once, not every frame
    expect(other.y).toBe(100);
    expect(fired).toEqual(['interrupt', 'timeline complete']);
    restore();
  });

  it('an onComplete or an onInterrupt that throws is reported and changes nothing else', async () => {
    const { seen, restore } = reports();
    const clock = manual();
    const o = { x: 0, y: 0 };
    const done = clock.tweens.to(o, {
      x: 1,
      duration: 0.1,
      onComplete: () => {
        throw new Error('late');
      },
    });
    const cut = clock.tweens.to(o, {
      y: 1,
      duration: 1,
      onInterrupt: () => {
        throw new Error('cut');
      },
    });
    let resolved = false;
    void done.then(() => (resolved = true));
    clock.tick(200);
    expect(() => cut.kill()).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(resolved).toBe(true);
    expect(seen).toEqual([
      ['late', 'onComplete'],
      ['cut', 'onInterrupt'],
    ]);
    restore();
  });

  it('a call on a timeline that throws: the timeline plays on', () => {
    const { seen, restore } = reports();
    const clock = manual();
    const o = { x: 0 };
    const fired: string[] = [];
    const tl = clock.tweens.timeline({ onComplete: () => fired.push('complete') });
    tl.to(o, { x: 100, duration: 1, ease: 'none' })
      .call(() => {
        throw new Error('cue');
      }, [], 0.5)
      .call(() => fired.push('after'), [], 0.6);
    clock.tick(1000);
    expect(seen).toEqual([['cue', 'onComplete']]);
    expect(fired).toEqual(['after', 'complete']);
    expect(o.x).toBe(100);
    restore();
  });

  it('an error handler that throws is reported to the console: the frames keep coming', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const before = setTweenErrorHandler((e) => {
      throw e;
    });
    try {
      const frames = fakeFrames();
      const clock = new MotionClock();
      const o = { x: 0 };
      clock.tweens.to(o, { x: 100, duration: 1, ease: 'none' });
      const bad = clock.tweens.to({ y: 0 }, {
        y: 1,
        duration: 1,
        onUpdate: () => {
          throw new Error('boom');
        },
      });
      expect(() => frames.frame(100)).not.toThrow();
      expect(error).toHaveBeenCalledTimes(1);
      expect(String(error.mock.calls[0]![0])).toMatch(/^motion: the tween error handler threw/);
      expect(clock.animations()).not.toContain(bad); // stopped, as with a handler that does not throw
      expect(frames.pending).toBe(1); // the clock goes on
      frames.frame(100);
      expect(o.x).toBe(20);

      // On a game's ticker a throw would stop the loop that draws the game.
      const { ticker } = fakeTicker();
      const release = clock.drive(ticker);
      clock.tweens.delayedCall(0, () => {
        throw new Error('cue');
      });
      const dead = { get x(): number { return 0; }, set x(_v: number) { throw new Error('destroyed'); } };
      clock.tweens.to(dead, { x: 1, duration: 1 });
      expect(() => ticker.fire(16)).not.toThrow();
      expect(error).toHaveBeenCalledTimes(3);
      ticker.fire(84);
      expect(o.x).toBe(30);
      release();
    } finally {
      setTweenErrorHandler(before);
    }
  });

  it('a frame that throws all the same still asks for the next one', () => {
    const frames = fakeFrames();
    const clock = new MotionClock();
    const o = { x: 0 };
    clock.tweens.to(o, { x: 100, duration: 1, ease: 'none' });
    vi.spyOn(clock, 'tick').mockImplementationOnce(() => {
      throw new Error('lost frame');
    });
    expect(() => frames.frame(100)).toThrow('lost frame');
    expect(frames.pending).toBe(1);
    frames.frame(100);
    expect(o.x).toBe(10);
  });

  it('reports to the console unless told otherwise', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const clock = manual();
    clock.tweens.delayedCall(0, () => {
      throw new Error('quiet');
    });
    clock.tick(16);
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0]![0])).toMatch(/^motion: /);
  });
});

describe('promises and kills', () => {
  it('an animation is a thenable that settles when it completes', async () => {
    const clock = manual();
    const o = { x: 0 };
    const t = clock.tweens.to(o, { x: 1, duration: 0.2 });
    const tl = clock.tweens.timeline().to(o, { x: 2, duration: 0.3 });
    const order: string[] = [];
    void t.then(() => order.push('tween'));
    void (async () => {
      await tl;
      order.push('timeline');
    })();
    clock.tick(100);
    await Promise.resolve();
    expect(order).toEqual([]);
    clock.tick(100);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(order).toEqual(['tween']);
    clock.tick(100);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(order).toEqual(['tween', 'timeline']);
    await t; // already complete: settles at once
    await clock.tweens.set(o, { x: 3 });
  });

  it('a killed animation never settles, and tells its onInterrupt once', async () => {
    const clock = manual();
    const o = { x: 0 };
    let interrupts = 0;
    let settled = false;
    const t = clock.tweens.to(o, { x: 1, duration: 1, onInterrupt: () => interrupts++ });
    void t.then(() => (settled = true));
    clock.tick(100);
    t.kill();
    t.kill();
    clock.tweens.killTweensOf(o);
    clock.tick(2000);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(interrupts).toBe(1);
    expect(settled).toBe(false);
    expect(o.x).toBeLessThan(1);
  });

  it('a killed animation moved to its end by hand completes: its onComplete fires and it settles', async () => {
    // What a skip does (`progress(1)`) to an animation something else has already stopped.
    const clock = manual();
    const o = { x: 0, y: 0 };
    const fired: string[] = [];
    let settled = 0;
    const tl = clock.tweens.timeline({ onComplete: () => fired.push('timeline complete'), onInterrupt: () => fired.push('timeline interrupt') });
    tl.to(o, { x: 100, duration: 1, ease: 'none', onComplete: () => fired.push('x complete') });
    void tl.then(() => settled++);
    clock.tick(200);
    tl.kill();
    expect(o.x).toBe(20);
    tl.progress(1);
    expect(o.x).toBe(100);
    expect(fired).toEqual(['timeline interrupt', 'x complete', 'timeline complete']);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(settled).toBe(1);
    clock.tick(2000); // it is off the clock: nothing more happens
    expect(fired).toHaveLength(3);

    // A tween let go of its targets when it was killed: it writes nothing, and its callback still fires.
    const t = clock.tweens.to(o, { y: 100, duration: 1, ease: 'none', onComplete: () => fired.push('y complete') });
    void t.then(() => settled++);
    clock.tick(200);
    t.kill();
    t.progress(1);
    expect(o.y).toBe(20);
    expect(fired.at(-1)).toBe('y complete');
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(settled).toBe(2);
  });

  it('killTweensOf reaches tweens on timelines, paused ones too, and leaves other targets alone', () => {
    const clock = manual();
    const a = { x: 0 };
    const b = { x: 0 };
    const tl = clock.tweens.timeline({ paused: true });
    tl.to(a, { x: 1, duration: 1 }).to(b, { x: 1, duration: 1 }, 0);
    clock.tweens.to([a, b], { x: 2, duration: 1, delay: 5 });
    expect(clock.tweens.getTweensOf(a)).toHaveLength(2);
    expect(clock.tweens.getTweensOf([a, b])).toHaveLength(3);
    expect(clock.tweens.isTweening(a)).toBe(false); // paused, and waiting
    clock.tweens.killTweensOf(a);
    expect(clock.tweens.getTweensOf(a)).toHaveLength(0);
    expect(clock.tweens.getTweensOf(b)).toHaveLength(2);
    clock.tweens.killTweensOf(null);
    expect(clock.tweens.getTweensOf(b)).toHaveLength(2);
  });
});

describe('where it does not do what GSAP did, on purpose', () => {
  it('a target killed out of a tween of several is no longer tweening', () => {
    const clock = manual();
    const a = { x: 0 };
    const b = { x: 0 };
    clock.tweens.to([a, b], { x: 100, duration: 1, ease: 'none' });
    clock.tick(100);
    clock.tweens.killTweensOf(a);
    clock.tick(100);
    expect([a.x, b.x]).toEqual([10, 20]);
    expect(clock.tweens.isTweening(a)).toBe(false); // GSAP: still true
    expect(clock.tweens.isTweening(b)).toBe(true);
    expect(clock.tweens.getTweensOf(a)).toHaveLength(0);
  });

  it('one target of a stagger is killed whatever was tweened before', () => {
    // GSAP stops finding a staggered target for killTweensOf once any tween was made with
    // overwrite: true (it then reads a flag of 0 as a time).
    const clock = manual();
    const o = { x: 0 };
    clock.tweens.to(o, { x: 1, duration: 0.1, overwrite: true });
    const trace = run(SCENES['stagger: killTweensOf one of its targets']!, clock.tweens, (ms) => clock.tick(ms));
    const last = trace.samples[trace.samples.length - 1]!;
    expect(last[0]).toBe(10);
    expect(last[1]).toBeLessThan(1); // stopped where it was killed
    expect(last[2]).toBe(10);
  });

  it('a timeline that repeats always starts its next play clean, on any frame', () => {
    // GSAP plays a repeat backwards, firing the timeline's calls a second time, when the frame
    // lands on a total time that is a whole number of durations (2.0 s here, of a 0.5 s timeline).
    const clock = manual();
    const scene = { ...SCENES['timeline: repeats for ever, with a delay and a repeat delay']!, steps: 46 };
    const trace = run(scene, clock.tweens, (ms) => clock.tick(ms));
    expect(trace.events).toEqual(['6:call', '19:call', '32:call', '45:call']);
    // Step 41 is the first frame of the fourth play, the same as the first frame of the second (15).
    expect(trace.samples[42]).toEqual(trace.samples[16]);
    expect(trace.samples[42]!.slice(0, 5)).toEqual([25, 0, 0, -5, 8]);
  });

  it('a jump over the end of a play plays every play it crosses, and the timeline completes', () => {
    // GSAP fires the first play's callbacks only and never completes the timeline (what awaits
    // it waits for ever) when one frame, or `totalProgress(1)`, takes a timeline that repeats
    // with no repeat delay from the middle of a play to its very end.
    const clock = manual();
    const o = { x: 0 };
    const fired: string[] = [];
    const twice = () =>
      clock.tweens
        .timeline({ repeat: 1, onComplete: () => fired.push('complete') })
        .to(o, { x: 100, duration: 1, ease: 'none', onStart: () => fired.push('x start'), onComplete: () => fired.push('x complete') })
        .call(() => fired.push('call'), [], 0.5);
    const both = ['x complete', 'call', 'x start', 'x complete', 'call', 'complete'];

    const skipped = twice();
    clock.tick(200);
    expect(fired).toEqual(['x start']);
    fired.length = 0;
    skipped.totalProgress(1);
    expect(fired).toEqual(both);
    expect(o.x).toBe(100);

    fired.length = 0;
    twice();
    clock.tick(200);
    fired.length = 0;
    clock.tick(5000); // one frame longer than both plays (a clock ticked by hand does not cap a frame)
    expect(fired).toEqual(both);
    expect(clock.animations()).toHaveLength(0);
  });

  it('a timeline with no length that repeats fires what it holds once a play, and completes', () => {
    // GSAP gives it the same length (its repeat delays) and the same calls, but never its onComplete.
    const clock = manual();
    const at: number[] = [];
    const fired: string[] = [];
    const tl = clock.tweens.timeline({ repeat: 2, repeatDelay: 0.1, onComplete: () => fired.push('complete') }).call(() => at.push(clock.time));
    expect(tl.duration()).toBe(0);
    expect(tl.totalDuration()).toBeCloseTo(0.2, 9);
    for (let i = 0; i < 30; i++) clock.tick(10);
    expect(at).toEqual([0.01, 0.11, 0.2]); // a play starts on the first frame past the end of the one before; the last one at the very end
    expect(fired).toEqual(['complete']);
    expect(clock.animations()).toHaveLength(0);

    // Placed on another timeline it takes its 0.2 s there, and the timeline ends with it.
    const outer = clock.tweens.timeline({ onComplete: () => fired.push('outer complete') });
    const calls: number[] = [];
    const from = clock.time;
    outer.add(clock.tweens.timeline({ repeat: 2, repeatDelay: 0.1 }).call(() => calls.push(Math.round((clock.time - from) * 1000))), 0.2);
    expect(outer.duration()).toBeCloseTo(0.4, 9);
    for (let i = 0; i < 50; i++) clock.tick(10);
    expect(calls).toEqual([200, 310, 400]);
    expect(fired).toEqual(['complete', 'outer complete']);
  });

  it('moving a timeline back shows the earlier pose and fires nothing', () => {
    const clock = manual();
    const o = { x: 0, y: 0 };
    const fired: string[] = [];
    const tl = clock.tweens.timeline({ paused: true, onComplete: () => fired.push('complete') });
    tl.to(o, { x: 100, duration: 1, ease: 'none', onStart: () => fired.push('start'), onComplete: () => fired.push('x complete') })
      .set(o, { y: 5 }, 0.5)
      .call(() => fired.push('call'), [], 0.5);
    tl.time(0.8);
    expect(o).toEqual({ x: 80, y: 5 });
    expect(fired).toEqual(['start', 'call']);
    tl.time(0.2); // GSAP fires the call again on the way back
    expect(o).toEqual({ x: 20, y: 0 });
    expect(fired).toEqual(['start', 'call']);
    tl.time(0.9);
    expect(o).toEqual({ x: 90, y: 5 });
    expect(fired).toEqual(['start', 'call', 'call']);
    tl.progress(1);
    expect(fired).toEqual(['start', 'call', 'call', 'x complete', 'complete']);
  });
});
