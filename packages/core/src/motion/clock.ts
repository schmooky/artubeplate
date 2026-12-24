// The clock every kit animation runs on.
//
//   import { clock, tweens } from '@artubeplate/core/motion';
//   tweens.to(sprite, { alpha: 0, duration: 0.3 });   // plays on the shared clock
//
// A tween moves only when its clock does. The shared `clock` looks after itself: on a page with
// nothing else driving it, it runs on `requestAnimationFrame` while it has something to play
// and stops when it has not. `createArtubeGame` drives it from the Pixi ticker once there is a
// stage (`clock.drive(app.ticker)`), so tweens, reels and the frame that draws them share one
// beat. A test drives it by hand:
//
//   const release = clock.drive(null);   // nothing ticks it but the test
//   clock.tick(300);                     // 300 ms pass, exactly
//   release();
//
// A frame that arrives more than half a second late (a tab that was hidden, a breakpoint)
// counts as one 33 ms frame: an animation carries on from where it was, it does not jump.

import { createRoot, createTweener, type Playback, type Timeline, type Tweener } from './tween';

/** A frame longer than this counts as `LAG_FRAME_MS`. */
const LAG_LIMIT_MS = 500;
const LAG_FRAME_MS = 33;

/** What `drive()` needs of a ticker: a Pixi `Ticker` fits. */
export interface ClockTicker {
  add(fn: () => void, context?: unknown, priority?: number): unknown;
  remove(fn: () => void, context?: unknown): unknown;
  /** Milliseconds since the frame before, not scaled and not capped. */
  readonly elapsedMS: number;
}

/** Ahead of a game's own ticker work (Pixi's `UPDATE_PRIORITY.HIGH`), so a frame draws what its tweens just wrote. */
const TICKER_PRIORITY = 25;

/**
 * A clock with its own tweener. The kit plays everything on the shared `clock`; make another
 * for animations that must keep a time of their own (a replay scrubbed by hand, a test).
 */
export class MotionClock {
  /** Makes tweens and timelines that play on this clock. */
  readonly tweens: Tweener;
  private readonly _root: Timeline;
  private _ticker: ClockTicker | null = null;
  /** Something else ticks it: a ticker, or a caller by hand. */
  private _driven = false;
  private _raf = 0;
  private _last = 0;
  private _ms = 0;

  constructor() {
    this._root = createRoot();
    this._root._wake = () => this._wake();
    this.tweens = createTweener(this._root);
  }

  /** Seconds this clock has played. */
  get time(): number {
    return this._root._time;
  }

  /** Advance by exactly `ms` and play what is due. */
  tick(ms: number): void {
    if (!(ms >= 0)) throw new Error(`motion: a clock ticks forward, by 0 or more milliseconds, got ${String(ms)}`);
    this._ms += ms;
    this._root.render(this._ms / 1000);
  }

  /** Advance by one frame of `ms`, as a frame loop does: a frame that comes very late counts as a short one. */
  frame(ms: number): void {
    this.tick(ms > LAG_LIMIT_MS ? LAG_FRAME_MS : ms > 0 ? ms : 0);
  }

  /**
   * Say what ticks this clock: a ticker (one subscription, ahead of the game's own), or `null`
   * for a caller that ticks it by hand. Returns a function that hands the clock back to
   * itself. Driving it again replaces the driver before.
   */
  drive(ticker: ClockTicker | null): () => void {
    this._release();
    this._driven = true;
    this._ticker = ticker;
    ticker?.add(this._onTicker, this, TICKER_PRIORITY);
    return () => {
      if (!this._driven || this._ticker !== ticker) return;
      this._release();
      this._wake();
    };
  }

  /** The animations on this clock, the ones on timelines included; with `nested` false, only the top ones. */
  animations(nested = true): Playback[] {
    return this._root.getChildren(nested);
  }

  /** Drop every animation on this clock where it is. No callback fires. */
  clear(): void {
    this._root._clear();
  }

  private _onTicker(): void {
    this.frame(this._ticker!.elapsedMS);
  }

  private _release(): void {
    this._ticker?.remove(this._onTicker, this);
    this._ticker = null;
    this._driven = false;
    if (this._raf > 0) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  /** Something was added or resumed: run on animation frames until there is nothing left to play. */
  private _wake(): void {
    if (this._driven || this._raf || typeof requestAnimationFrame !== 'function') return;
    this._last = performance.now();
    this._raf = requestAnimationFrame(this._loop);
  }

  private readonly _loop = (now: number): void => {
    // -1 while the frame plays: what it adds needs no wake of its own.
    this._raf = -1;
    const elapsed = now - this._last;
    this._last = now;
    try {
      this.frame(elapsed);
    } finally {
      // Whatever a frame throws, the next one is still asked for: one failure does not stop the clock for good.
      if (this._raf === -1) this._raf = !this._driven && this._busy() ? requestAnimationFrame(this._loop) : 0;
    }
  };

  private _busy(): boolean {
    let child = this._root._first;
    while (child) {
      if (child._ts) return true;
      child = child._next;
    }
    return false;
  }
}

const tweenerOf = (c: MotionClock): Tweener => c.tweens;

/** The clock the kit's animations play on. */
export const clock: MotionClock = /* @__PURE__ */ new MotionClock();

/** Tweens and timelines on the shared clock. */
export const tweens: Tweener = /* @__PURE__ */ tweenerOf(clock);

export type { Playback, AnimationEvent, AnimationVars, StaggerVars, Timeline, TimelinePosition, TimelineVars, Tween, TweenFault, TweenTarget, TweenVars, Tweener } from './tween';
