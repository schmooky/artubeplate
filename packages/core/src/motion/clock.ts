// The clock every kit animation runs on.
//
//   import { clock, tweens } from '@artubeplate/core/motion';
//   tweens.to(sprite, { alpha: 0, duration: 0.3 });   // plays on the shared clock
//
// A tween moves only when its clock does. The shared `clock` looks after itself: on a page with
// nothing else driving it, it runs on `requestAnimationFrame` while it has something to play
// and stops when it has not. Where there are no animation frames (Node, a worker) it runs on a
// timer, so a tween awaited there still ends. `createArtubeGame` drives it from the Pixi ticker
// once there is a stage (`clock.drive(app.ticker)`), so tweens, reels and the frame that draws
// them share one beat. A test drives it by hand:
//
//   const release = clock.drive(null);   // nothing ticks it but the test
//   clock.tick(300);                     // 300 ms pass, exactly
//   release();                           // back to whoever drove it before
//
// or lets `fastClock()` of `@artubeplate/core/testing` play every frame without the wait.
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
/** The frame of a clock that runs on a timer, where there are no animation frames. */
const TIMER_FRAME_MS = 16;

const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** One `drive()` call: who asked, so that its release gives the clock back to the one before. */
interface Driver {
  ticker: ClockTicker | null;
  wake: (() => void) | null;
}

/**
 * A clock with its own tweener. The kit plays everything on the shared `clock`; make another
 * for animations that must keep a time of their own (a replay scrubbed by hand, a test).
 */
export class MotionClock {
  /** Makes tweens and timelines that play on this clock. */
  readonly tweens: Tweener;
  private readonly _root: Timeline;
  /** Every `drive()` not yet released, oldest first. The last one drives. */
  private readonly _drivers: Driver[] = [];
  private _driver: Driver | null = null;
  /** Its own frames: 0 none asked for, 1 one is asked for, 2 one is playing. */
  private _own: 0 | 1 | 2 = 0;
  private _handle: unknown = null;
  private _onTimer = false;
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
   * for a caller that ticks it by hand. The newest driver drives. Returns a function that
   * releases this one: the clock goes back to the driver before it, or to itself when there is
   * none. `onWake` is called when the clock is given something to play, for a hand driver that
   * ticks only while there is work.
   */
  drive(ticker: ClockTicker | null, onWake?: () => void): () => void {
    const driver: Driver = { ticker, wake: onWake ?? null };
    this._drivers.push(driver);
    this._use(driver);
    return () => {
      const i = this._drivers.indexOf(driver);
      if (i < 0) return;
      this._drivers.splice(i, 1);
      if (this._driver === driver) this._use(this._drivers[this._drivers.length - 1] ?? null);
    };
  }

  /** True while it has an animation that is not paused: something a frame would move. */
  get busy(): boolean {
    let child = this._root._first;
    while (child) {
      if (child._ts) return true;
      child = child._next;
    }
    return false;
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
    this.frame(this._driver!.ticker!.elapsedMS);
  }

  /** Hand the clock to `driver`, or back to itself. */
  private _use(driver: Driver | null): void {
    this._driver?.ticker?.remove(this._onTicker, this);
    this._driver = driver;
    if (!driver) {
      this._wake();
      return;
    }
    if (this._own === 1) (this._onTimer ? clearTimeout : cancelAnimationFrame)(this._handle as number);
    this._own = 0;
    driver.ticker?.add(this._onTicker, this, TICKER_PRIORITY);
    if (driver.wake && this.busy) driver.wake();
  }

  /** Something was added or resumed: tell the driver, or run on its own frames until there is nothing left to play. */
  private _wake(): void {
    if (this._driver) {
      this._driver.wake?.();
      return;
    }
    if (this._own) return;
    this._last = nowMs();
    this._ask();
  }

  private _ask(): void {
    this._own = 1;
    this._onTimer = typeof requestAnimationFrame !== 'function';
    this._handle = this._onTimer ? setTimeout(this._loop, TIMER_FRAME_MS) : requestAnimationFrame(this._loop);
  }

  private readonly _loop = (now?: number): void => {
    // 2 while the frame plays: what it adds needs no wake of its own.
    this._own = 2;
    const at = typeof now === 'number' ? now : nowMs();
    const elapsed = at - this._last;
    this._last = at;
    try {
      this.frame(elapsed);
    } finally {
      // Whatever a frame throws, the next one is still asked for: one failure does not stop the clock for good.
      if (this._own === 2) {
        this._own = 0;
        if (!this._driver && this.busy) this._ask();
      }
    }
  };
}

const tweenerOf = (c: MotionClock): Tweener => c.tweens;

/** The clock the kit's animations play on. */
export const clock: MotionClock = /* @__PURE__ */ new MotionClock();

/** Tweens and timelines on the shared clock. */
export const tweens: Tweener = /* @__PURE__ */ tweenerOf(clock);

export type { Playback, AnimationEvent, AnimationVars, StaggerVars, Timeline, TimelinePosition, TimelineVars, Tween, TweenFault, TweenTarget, TweenVars, Tweener } from './tween';
