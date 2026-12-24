// A headless test of a game has no frames: nothing ticks the kit's clock, so an awaited tween
// would take real time (the clock's own timer) or, driven by hand, as long as the test forgets
// to tick. `fastClock()` plays every frame the game would have seen, one after the other with
// no wait between them:
//
//   import { fastClock } from '@artubeplate/core/testing';
//   const release = fastClock();      // in beforeAll / beforeEach
//   await scene.playBigWin();          // 4 s of animation, a few milliseconds of test
//   release();                         // in afterAll / afterEach
//
// Time on the clock still passes a frame at a time (60 a second unless told otherwise), so
// callbacks, staggers and timelines fire in the order and on the frames they do in a game.

import { clock as shared, type MotionClock } from '../motion/clock';

export interface FastClockOptions {
  /** The clock to drive. Default: the shared one every kit animation plays on. */
  clock?: MotionClock;
  /** Milliseconds of clock time a frame takes. Default 1000 / 60. */
  frameMs?: number;
}

/**
 * Drive a clock as fast as the machine runs it, while it has something to play. Returns the
 * function that stops and gives the clock back to whoever drove it before. An animation that
 * repeats for ever keeps the frames coming until then, so release it when the test is over.
 */
export function fastClock(options: FastClockOptions = {}): () => void {
  const clock = options.clock ?? shared;
  const frameMs = options.frameMs ?? 1000 / 60;
  if (!(frameMs > 0)) throw new Error(`fastClock: frameMs is a number of milliseconds above 0, got ${String(frameMs)}`);
  // A macrotask per frame: what awaits a tween runs between two frames, as it does in a game.
  const later: (fn: () => void) => void = typeof setImmediate === 'function' ? (fn) => void setImmediate(fn) : (fn) => void setTimeout(fn, 0);
  let on = true;
  let queued = false;
  const frame = (): void => {
    queued = false;
    if (!on) return;
    try {
      clock.tick(frameMs);
    } finally {
      if (clock.busy) wake();
    }
  };
  const wake = (): void => {
    if (queued || !on) return;
    queued = true;
    later(frame);
  };
  const release = clock.drive(null, wake);
  return () => {
    on = false;
    release();
  };
}
