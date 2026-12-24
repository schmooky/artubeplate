// A frame that throws must not be the last one. Pixi's ticker asks for the next frame after a
// frame returns; with the reels and the kit's clock on that ticker, one exception in a listener
// or in the renderer left a round standing in `present` for good (seen in e2e: the renderer
// threw "Cannot read properties of null (reading 'source')" on a mesh with no texture to bind).
// `keepFramesComing` is what the stage puts on its ticker.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Ticker, UPDATE_PRIORITY } from 'pixi.js';
import { consoleFrameErrors, keepFramesComing } from '../src/pixi/frames';
import { MotionClock } from '../src/motion/clock';

/** `requestAnimationFrame` a test steps by hand, with the time Pixi's ticker reads. */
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
    frame(ms = 16) {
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

describe('keepFramesComing', () => {
  it('Pixi alone: a listener that throws once stops every frame after it', () => {
    const frames = fakeFrames();
    const ticker = new Ticker();
    let drawn = 0;
    let bad = true;
    ticker.add(() => {
      if (bad) throw new Error('one bad frame');
    });
    ticker.add(() => void drawn++, undefined, UPDATE_PRIORITY.LOW);
    ticker.start();
    expect(frames.pending).toBe(1);
    expect(() => frames.frame()).toThrow('one bad frame');
    bad = false;
    expect(frames.pending).toBe(0); // nobody asked for the next one
    frames.frame();
    expect(drawn).toBe(0);
    ticker.destroy();
  });

  it('guarded: the frame that throws is reported, and the next one comes', () => {
    const frames = fakeFrames();
    const ticker = new Ticker();
    const seen: unknown[] = [];
    const release = keepFramesComing(ticker, (error) => seen.push(error));
    let drawn = 0;
    let bad = false;
    const clock = new MotionClock();
    const stop = clock.drive(ticker);
    const o = { x: 0 };
    clock.tweens.to(o, { x: 100, duration: 1, ease: 'none' });
    ticker.add(() => {
      if (bad) throw new Error('one bad frame');
    });
    ticker.add(() => void drawn++, undefined, UPDATE_PRIORITY.LOW);
    ticker.start();
    frames.frame(100);
    expect([o.x, drawn]).toEqual([10, 1]);

    bad = true;
    expect(() => frames.frame(100)).not.toThrow();
    expect(seen.map((e) => (e as Error).message)).toEqual(['one bad frame']);
    expect([o.x, drawn]).toEqual([20, 1]); // the clock is ahead of the game's listeners; the draw after the throw was skipped
    expect(frames.pending).toBe(1);

    bad = false;
    frames.frame(100);
    expect([o.x, drawn]).toEqual([30, 2]); // one frame's time, not two: the bad frame's time had passed
    expect(seen).toHaveLength(1);

    // Taken off, the ticker is Pixi's own again.
    release();
    bad = true;
    expect(() => frames.frame(100)).toThrow('one bad frame');
    stop();
    clock.clear();
    ticker.destroy();
  });

  it('a handler that throws does not stop the frames either', () => {
    const frames = fakeFrames();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ticker = new Ticker();
    keepFramesComing(ticker, () => {
      throw new Error('handler');
    });
    ticker.add(() => {
      throw new Error('frame');
    });
    ticker.start();
    expect(() => frames.frame()).not.toThrow();
    expect(frames.pending).toBe(1);
    expect(String(error.mock.calls[0]![0])).toMatch(/the frame error handler threw/);
    ticker.destroy();
  });

  it('the console report: the first error of a kind in full, then a line every 5 s while it keeps coming', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const report = consoleFrameErrors();
      const boom = new TypeError("Cannot read properties of null (reading 'source')");
      report(boom);
      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0]![1]).toBe(boom);
      for (let i = 0; i < 100; i++) report(boom); // a frame that throws every time: 60 lines a second would bury the log
      expect(error).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(5000);
      report(boom);
      expect(error).toHaveBeenCalledTimes(2);
      expect(String(error.mock.calls[1]![0])).toMatch(/threw again \(102 frames so far\): TypeError: Cannot read properties of null/);
      report(new Error('another'));
      expect(error).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
