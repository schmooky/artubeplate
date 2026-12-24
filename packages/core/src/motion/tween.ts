// The kit's tweener: tweens and timelines that run on a clock, not on wall time.
//
//   import { tweens } from '@artubeplate/core/motion';
//   tweens.to(sprite, { alpha: 0, duration: 0.3, ease: 'power2.in' });
//   const tl = tweens.timeline({ paused: true });
//   tl.fromTo(card.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(1.7)' }).to(card, { y: 120, duration: 0.2 }, '<0.1');
//   await tl.play();
//
// The calls, the settings and the timing rules are the ones GSAP made common, because every
// animation in the kit was written against them: `to`, `from`, `fromTo`, `set`, timelines with
// position parameters and labels, `delayedCall`, staggers, repeats and yoyo, `killTweensOf`. A
// `from` or `fromTo` writes its start values when it is made unless `immediateRender: false`; a
// `to` reads where its target is when it starts. Values are numbers, or `'+=n'` / `'-=n'` from
// where the property starts. Time is in seconds.
//
// What is not here is left out on purpose: plugins, CSS, keyframes, function values, playing in
// reverse, a place on a timeline before its start (a position below 0). A setting this file does
// not take, a property that is not a number, a position or an ease it cannot read throws when
// the tween is made. A callback that throws is reported and stops only its own animation.
//
// Where it departs from GSAP, it does so on purpose (each case is pinned in tests/tween.test.ts):
// - A timeline that repeats starts every play clean. A frame or a `totalProgress(1)` that jumps
//   over the end of a play plays each play it crosses, and the timeline completes; GSAP fires the
//   first play's callbacks only and never completes it.
// - A timeline with no length that repeats (calls and sets with a repeat delay) completes too.
// - Time only plays forward: a move back shows the earlier pose and fires nothing.
// - A target killed out of a tween of several is no longer tweening, and one target of a stagger
//   can always be killed.
//
// An animation only moves when its clock does (see clock.ts): a hidden tab, a paused game or a
// test that ticks by hand all see the same motion. A running tween allocates nothing per frame.

import { resolveEase, type Ease, type EaseFunction } from './ease';

const TINY = 1e-8;
/** The length of an animation that repeats forever. */
const FOREVER = 1e10;
const precise = (v: number): number => Math.round(v * 1e7) / 1e7 || 0;
const clamp = (min: number, max: number, v: number): number => (v < min ? min : v > max ? max : v);

/**
 * What a tween moves: an object, or a list of them. A `null` or `undefined` (a piece a screen
 * does not have) is left out, so an optional piece needs no check; a tween left with nothing to
 * move still takes its time on a timeline.
 */
export type TweenTarget = object | null | undefined | readonly (object | null | undefined)[];

/** Callbacks an animation fires, for `eventCallback`. */
export type AnimationEvent = 'onStart' | 'onUpdate' | 'onComplete' | 'onInterrupt';

/** What every animation takes. */
export interface AnimationVars {
  /** Seconds to wait before it starts. Default 0. */
  delay?: number;
  /** Start paused; `play()` starts it. */
  paused?: boolean;
  /** Extra plays after the first; -1 repeats forever. Default 0. */
  repeat?: number;
  /** Seconds between repeats. Default 0. */
  repeatDelay?: number;
  onStart?: () => void;
  onUpdate?: () => void;
  onComplete?: () => void;
  /** Fires when it is killed before it completes. A killed animation's promise never settles: settle what waits on it here. */
  onInterrupt?: () => void;
}

/** A stagger with its own repeat: each target loops on its own, `each` seconds after the one before. */
export interface StaggerVars {
  each: number;
  repeat?: number;
  repeatDelay?: number;
  yoyo?: boolean;
}

/**
 * A tween's settings and the properties it moves. Every key that is not a setting is a property
 * of the target: a number to tween to, or a `'+=n'` / `'-=n'` string from where it starts.
 */
export interface TweenVars extends AnimationVars {
  /** Seconds one play takes. Default 0.5. */
  duration?: number;
  /** Default `'power1.out'`. */
  ease?: Ease;
  /** Play every other repeat backwards. */
  yoyo?: boolean;
  /** With a list of targets: seconds between one target's start and the next. */
  stagger?: number | StaggerVars;
  /**
   * Write the start values when the tween is made, before it starts. Default true for `from`
   * and `fromTo`, so a piece waits at its start pose; pass false on a timeline when an earlier
   * tween of the same property must be seen first. A `set` on a timeline writes when the
   * timeline gets there unless this is true.
   */
  immediateRender?: boolean;
  /** true: kill every other tween of these targets when this one is made. */
  overwrite?: boolean;
  [property: string]: unknown;
}

/** Settings of a timeline. */
export type TimelineVars = AnimationVars;

/**
 * Where a child goes on a timeline: seconds from its start, a label, `'<'` (where the last
 * child starts) or `'>'` (where it ends), `'+=n'` / `'-=n'` from the timeline's end, or any of
 * the first three with an offset (`'<0.1'`, `'ready+=0.5'`). Leave it out to append.
 */
export type TimelinePosition = number | string;

const SETTINGS: Record<string, 1> = {
  duration: 1, delay: 1, ease: 1, repeat: 1, repeatDelay: 1, yoyo: 1, stagger: 1, paused: 1, immediateRender: 1, overwrite: 1,
  onStart: 1, onUpdate: 1, onComplete: 1, onInterrupt: 1,
};

// Settings a GSAP config may carry that this tweener does not take. Named so that a ported
// config fails with a sentence, not with a tween of a property called `keyframes`.
const UNSUPPORTED: Record<string, 1> = {
  keyframes: 1, yoyoEase: 1, repeatRefresh: 1, lazy: 1, snap: 1, modifiers: 1, startAt: 1, runBackwards: 1, inherit: 1, callbackScope: 1,
  onRepeat: 1, onReverseComplete: 1, onStartParams: 1, onUpdateParams: 1, onCompleteParams: 1, onRepeatParams: 1, onInterruptParams: 1,
  onReverseCompleteParams: 1, autoRevert: 1, easeParams: 1, easeReverse: 1, motionPath: 1, pixi: 1, css: 1, attr: 1, scrollTrigger: 1, defaults: 1,
  reversed: 1, smoothChildTiming: 1, autoRemoveChildren: 1, useFrames: 1, data: 1, id: 1, parent: 1, stringFilter: 1,
};

const RELATIVE = /^[+-]=-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

type Callback = (() => void) | null;

/** Where an animation failed: in one of its callbacks, or writing a value to its target. */
export type TweenFault = AnimationEvent | 'write';

let report: (error: unknown, where: TweenFault) => void = (error, where) => {
  console.error(where === 'write' ? 'motion: a tween could not write to its target and was stopped' : `motion: an ${where} callback threw${where === 'onStart' || where === 'onUpdate' ? '; its animation was stopped' : ''}`, error);
};

/**
 * Route what a failing animation reports (default: `console.error`). An animation whose
 * callback throws, or whose target cannot be written (a destroyed display object), is stopped
 * as if it were killed; the animations around it play on. Returns the handler it replaces.
 * A handler that throws is itself reported to the console: the frame it was called in goes on.
 */
export function setTweenErrorHandler(handler: (error: unknown, where: TweenFault) => void): (error: unknown, where: TweenFault) => void {
  const before = report;
  report = handler;
  return before;
}

/** Report a failure. Never throws: this runs inside a frame, and a frame that throws stops the loop that draws the game. */
function fault(error: unknown, where: TweenFault): void {
  try {
    report(error, where);
  } catch (again) {
    console.error('motion: the tween error handler threw; the animation it was told about is stopped all the same', again, error);
  }
}

const animationCycle = (tTime: number, cycle: number): number => {
  const t = precise(tTime / cycle);
  const whole = Math.floor(t);
  return t && whole === t ? whole - 1 : whole;
};

const parentToChildTotalTime = (parentTime: number, child: Playback): number => (parentTime - child._start) * child._ts;

const setEnd = (a: Playback): void => {
  a._end = precise(a._start + (a._tDur / Math.abs(a._ts || a._rts || TINY) || 0));
};

function setDuration(a: Playback, duration: number): void {
  const repeat = a._repeat;
  const dur = precise(duration) || 0;
  a._dur = dur;
  a._tDur = !repeat ? dur : repeat < 0 ? FOREVER : precise(dur * (repeat + 1) + a._rDelay * repeat);
  if (a._parent) setEnd(a);
}

function uncache(a: Timeline | null, child?: Playback): void {
  if (a && (!child || child._end > a._dur || child._start < 0)) {
    let t: Timeline | null = a;
    while (t) {
      t._dirty = true;
      t = t._parent;
    }
  }
}

function unlink(parent: Timeline, child: Playback): void {
  const prev = child._prev;
  const next = child._next;
  if (prev) prev._next = next;
  else if (parent._first === child) parent._first = next;
  if (next) next._prev = prev;
  else if (parent._last === child) parent._last = prev;
  child._next = child._prev = child._parent = null;
}

function removeFromParent(child: Playback, onlyIfAutoRemove = false): void {
  const parent = child._parent;
  if (parent && (!onlyIfAutoRemove || parent._autoRemove)) parent._remove(child);
  child._act = false;
}

function addTo(timeline: Timeline, child: Playback, position: number, skipChecks = false): void {
  if (child._parent) removeFromParent(child);
  child._start = precise(position + child._delay);
  child._end = precise(child._start + (child.totalDuration() / Math.abs(child._rts) || 0));
  // A timeline keeps its children in time order. The root keeps them in the order they were
  // made: what a callback makes or kills this frame is seen by everything made after it.
  let prev = timeline._last;
  if (!timeline._root) while (prev && prev._start > child._start) prev = prev._prev;
  if (prev) {
    child._next = prev._next;
    prev._next = child;
  } else {
    child._next = timeline._first;
    timeline._first = child;
  }
  if (child._next) child._next._prev = child;
  else timeline._last = child;
  child._prev = prev;
  child._parent = child._dp = timeline;
  child._killed = false;
  timeline._recent = child;
  if (!skipChecks) postAddChecks(timeline, child);
  if (timeline._root) timeline._wake?.();
}

function postAddChecks(timeline: Timeline, child: Playback): void {
  if (child._time || (!child._dur && child._initted) || (child._start < timeline._time && (child._dur > 0 || !(child instanceof Timeline)))) {
    // It lands before the playhead (or has already played): show it where the playhead is.
    const t = parentToChildTotalTime(timeline.rawTime(), child);
    if (!child._dur || clamp(0, child.totalDuration(), t) - child._tTime > TINY) child.render(t, true);
  }
  uncache(timeline, child);
  if (timeline._dp && timeline._initted && timeline._time >= timeline._dur && timeline._ts) {
    // A timeline that had ended and is now longer plays on from where it stopped.
    if (timeline._dur < timeline.duration()) {
      let t: Timeline = timeline;
      while (t._dp) {
        if (t.rawTime() >= 0) t.totalTime(t._tTime);
        t = t._dp;
      }
    }
    timeline._zTime = -TINY;
  }
}

function alignPlayhead(a: Playback, totalTime: number): void {
  const parent = a._dp;
  if (parent && parent._smooth && a._ts) {
    a._start = precise(parent._time - totalTime / a._ts);
    setEnd(a);
    if (!parent._dirty) uncache(parent, a);
  }
}

const hasNoPausedAncestors = (a: Playback | null): boolean => !a || (a._ts !== 0 && hasNoPausedAncestors(a._parent ?? a._host));

const parentPlayheadIsBeforeStart = (a: Playback): boolean => {
  const parent = a._parent;
  return !!parent && parent._ts !== 0 && parent._initted && !parent._lock && (parent.rawTime() < 0 || parentPlayheadIsBeforeStart(parent));
};

/**
 * A tween or a timeline. It plays when its clock ticks; it can be paused, sped up, moved to a
 * time, or killed. It is a thenable that settles when it completes: a killed one never settles
 * (give it an `onInterrupt` if something waits on it).
 *
 * Not for subclassing, and made only through a tweener (`tweens.to(...)`, `tweens.timeline()`).
 */
export abstract class Playback {
  /** @internal */ _parent: Timeline | null = null;
  /** @internal The timeline it goes back on when it is played again after it ended. */
  _dp: Timeline | null = null;
  /** @internal The stagger tween that plays this (inner) timeline. */
  _host: Tween | null = null;
  /** @internal */ _next: Playback | null = null;
  /** @internal */ _prev: Playback | null = null;
  /** @internal */ _start = 0;
  /** @internal */ _end = 0;
  /** @internal */ _dur = 0;
  /** @internal */ _tDur = 0;
  /** @internal */ _time = 0;
  /** @internal */ _tTime = 0;
  /** @internal The working time scale: 0 while paused. */
  _ts = 1;
  /** @internal The time scale it was given. */
  _rts = 1;
  /** @internal */ _ps = false;
  /** @internal */ _pTime = 0;
  /** @internal */ _delay: number;
  /** @internal */ _repeat: number;
  /** @internal */ _rDelay: number;
  /** @internal */ _yoyo = false;
  /** @internal */ _initted = false;
  /** @internal */ _zTime = -TINY;
  /** @internal */ _act = false;
  /** @internal */ _dirty = false;
  /** @internal */ _lock = 0;
  /** @internal Killed, or stopped by a fault, and not put back on a timeline since. */
  _killed = false;
  /** @internal */ _onStart: Callback;
  /** @internal */ _onUpdate: Callback;
  /** @internal */ _onComplete: Callback;
  /** @internal */ _onInterrupt: Callback;
  private _waiters: (() => void)[] | null = null;

  /** @internal */
  constructor(vars: AnimationVars) {
    if (vars === null || typeof vars !== 'object') throw new Error('motion: an animation takes its settings as an object');
    const delay = vars.delay ?? 0;
    if (typeof delay !== 'number' || !(delay >= 0) || !Number.isFinite(delay)) throw new Error(`motion: delay must be a number of seconds, 0 or more, got ${String(delay)}`);
    const repeat = vars.repeat === Infinity ? -1 : (vars.repeat ?? 0);
    if (typeof repeat !== 'number' || !Number.isInteger(repeat) || repeat < -1) throw new Error(`motion: repeat must be a whole number, or -1 to repeat forever, got ${String(vars.repeat)}`);
    const repeatDelay = vars.repeatDelay ?? 0;
    if (typeof repeatDelay !== 'number' || !(repeatDelay >= 0) || !Number.isFinite(repeatDelay)) throw new Error(`motion: repeatDelay must be a number of seconds, 0 or more, got ${String(repeatDelay)}`);
    this._delay = delay;
    this._repeat = repeat;
    this._rDelay = repeatDelay;
    this._onStart = callbackOf(vars, 'onStart');
    this._onUpdate = callbackOf(vars, 'onUpdate');
    this._onComplete = callbackOf(vars, 'onComplete');
    this._onInterrupt = callbackOf(vars, 'onInterrupt');
  }

  /** @internal */
  abstract render(totalTime: number, suppressEvents?: boolean, force?: boolean): this;
  /** @internal Back to the state before it played, quietly. */
  abstract _rewind(): void;

  /** Seconds one play takes. */
  duration(): number {
    this.totalDuration();
    return this._dur;
  }

  /** Seconds every play takes together, the delay left out. Repeating forever counts as 1e10. */
  totalDuration(): number {
    return this._tDur;
  }

  /** Seconds before it starts. */
  delay(): number {
    return this._delay;
  }

  /** Extra plays after the first; -1 repeats forever. */
  repeat(): number {
    return this._repeat;
  }

  /** @internal Where its playhead is on its parent's time, repeats included, not clamped to its length. */
  rawTime(): number {
    const parent = this._parent ?? this._dp;
    return !parent ? this._tTime : !this._ts ? this._tTime : parentToChildTotalTime(parent.rawTime(), this);
  }

  /**
   * The playhead in seconds across every play. Set it to move there: callbacks between the old
   * and the new time fire unless `suppressEvents`. Moving back shows the earlier pose and fires
   * nothing.
   */
  totalTime(): number;
  totalTime(value: number, suppressEvents?: boolean): this;
  totalTime(value?: number, suppressEvents = false): number | this {
    if (value === undefined) return this._tTime;
    const parent = this._dp;
    if (parent && parent._smooth && this._ts) {
      alignPlayhead(this, value);
      if (!this._parent && parent._autoRemove && ((this._ts > 0 && value < this._tDur) || (!this._tDur && !value))) {
        // It had ended and left its timeline: put it back to play from here.
        addTo(parent, this, this._start - this._delay);
      }
    }
    if (
      this._tTime !== value ||
      (!this._dur && !suppressEvents) ||
      (this._initted && Math.abs(this._zTime) === TINY) ||
      (!this._initted && this._dur > 0 && value) ||
      (!value && !this._initted)
    ) {
      if (!this._ts) this._pTime = value;
      this.render(value, suppressEvents);
    }
    return this;
  }

  /** The playhead in seconds inside the current play. Set it to move there (see `totalTime`). */
  time(): number;
  time(value: number, suppressEvents?: boolean): this;
  time(value?: number, suppressEvents = false): number | this {
    if (value === undefined) return this._time;
    const cycle = this.duration() + this._rDelay;
    return this.totalTime((cycle ? Math.min(this.totalDuration(), value + animationCycle(this._tTime, cycle) * cycle) % cycle : 0) || (value ? this._dur : 0), suppressEvents);
  }

  /** `time(value)` without the callbacks on the way. */
  seek(value: number, suppressEvents = true): this {
    return this.totalTime(value, suppressEvents);
  }

  /** How far the current play is, 0..1. Set it to move there: `progress(1)` jumps to the end and fires what it passes. */
  progress(): number;
  progress(value: number, suppressEvents?: boolean): this;
  progress(value?: number, suppressEvents = false): number | this {
    if (value === undefined) return this.duration() ? Math.min(1, this._time / this._dur) : this.rawTime() > 0 ? 1 : 0;
    const cycle = this.duration() + this._rDelay;
    const iteration = this._repeat && cycle ? animationCycle(this._tTime, cycle) : 0;
    return this.totalTime(this._dur * (this._yoyo && iteration & 1 ? 1 - value : value) + iteration * cycle, suppressEvents);
  }

  /** How far it is across every play, 0..1. Set it to move there. */
  totalProgress(): number;
  totalProgress(value: number, suppressEvents?: boolean): this;
  totalProgress(value?: number, suppressEvents = false): number | this {
    if (value === undefined) return this.totalDuration() ? Math.min(1, this._tTime / this._tDur) : this.rawTime() >= 0 && this._initted ? 1 : 0;
    return this.totalTime(this.totalDuration() * value, suppressEvents);
  }

  /** How fast it plays: 2 is double speed. Set it to change speed where it is. */
  timeScale(): number;
  timeScale(value: number): this;
  timeScale(value?: number): number | this {
    if (value === undefined) return this._rts;
    if (!(value > 0) || !Number.isFinite(value)) throw new Error(`motion: timeScale must be more than 0, got ${String(value)}. Pause an animation with pause().`);
    if (this._rts === value) return this;
    const tTime = this._parent && this._ts ? parentToChildTotalTime(this._parent._time, this) : this._tTime;
    this._rts = value;
    this._ts = this._ps ? 0 : value;
    const tDur = this.totalDuration();
    if (tTime > 0 && tTime < tDur) this.totalTime(clamp(-this._delay, tDur, tTime), true);
    setEnd(this);
    let parent = this._parent;
    while (parent && parent._parent) {
      parent._dirty = true;
      parent.totalDuration();
      parent = parent._parent;
    }
    return this;
  }

  paused(): boolean {
    return this._ps;
  }

  /** Stop it where it is. */
  pause(): this {
    if (!this._ps) {
      this._ps = true;
      this._pTime = this._tTime || Math.max(-this._delay, this.rawTime());
      this._ts = 0;
      this._act = false;
    }
    return this;
  }

  /** Play on from where it is. */
  resume(): this {
    if (this._ps) {
      this._ps = false;
      this._ts = this._rts;
      const tTime = this._parent && !this._parent._smooth ? this.rawTime() : this._tTime || this._pTime;
      let suppress = this.progress() === 1 && Math.abs(this._zTime) !== TINY;
      if (suppress) {
        this._tTime -= TINY;
        suppress = this._resumeQuietly(tTime);
      }
      this.totalTime(tTime, suppress);
      let top = this._parent ?? this._dp;
      while (top && !top._root) top = top._parent ?? top._dp;
      top?._wake?.();
    }
    return this;
  }

  /** @internal At its end already: false when a child still has something to fire there. */
  _resumeQuietly(_tTime: number): boolean {
    return true;
  }

  /** Play on from where it is, or from `from` seconds. */
  play(from?: number): this {
    if (from !== undefined) this.seek(from);
    return this.resume();
  }

  /** Playing right now: started, not finished, not paused, and so is every timeline it is on. */
  isActive(): boolean {
    const parent = this._parent ?? this._dp;
    if (this._host) return this._host.isActive();
    if (!parent) return true;
    if (!this._ts || !this._initted || !parent.isActive()) return false;
    const raw = parent._activeTime();
    return raw >= this._start && raw < this._start + this.totalDuration() / Math.abs(this._ts || 1) - TINY;
  }

  /** @internal The playhead `isActive` compares a child's start and end with. */
  _activeTime(): number {
    const parent = this._parent ?? this._dp;
    if (!parent) return this._tTime;
    if (!this._ts || (this._repeat && this._time && this.totalProgress() < 1)) return this._tTime % (this._dur + this._rDelay);
    return parentToChildTotalTime(parent._activeTime(), this);
  }

  /** Read or replace one callback; pass null to clear it. */
  eventCallback(type: AnimationEvent): (() => void) | undefined;
  eventCallback(type: AnimationEvent, callback: (() => void) | null): this;
  eventCallback(type: AnimationEvent, callback?: (() => void) | null): (() => void) | undefined | this {
    const key = `_${type}` as '_onStart' | '_onUpdate' | '_onComplete' | '_onInterrupt';
    if (!(type in EVENTS)) throw new Error(`motion: no "${String(type)}" callback. Use onStart, onUpdate, onComplete or onInterrupt.`);
    if (callback === undefined) return this[key] ?? undefined;
    if (callback !== null && typeof callback !== 'function') throw new Error(`motion: ${type} must be a function or null`);
    this[key] = callback;
    return this;
  }

  /** Stop it for good where it is. `onInterrupt` fires if it had not finished; its promise never settles. */
  kill(): this {
    this._interrupt();
    return this;
  }

  /** Settles when it completes. A killed animation never settles. */
  then<R1 = void, R2 = never>(onFulfilled?: ((value: void) => R1 | PromiseLike<R1>) | null, onRejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null): Promise<R1 | R2> {
    return new Promise<void>((resolve) => {
      if (this._initted && this.totalProgress() === 1) resolve();
      else (this._waiters ??= []).push(resolve);
    }).then(onFulfilled, onRejected);
  }

  /** @internal */
  _interrupt(): void {
    removeFromParent(this);
    if (this._killed) return;
    this._killed = true;
    if (this.progress() < 1) this._fire('onInterrupt');
  }

  /** @internal */
  _settle(): void {
    const waiters = this._waiters;
    if (!waiters) return;
    this._waiters = null;
    for (const resolve of waiters) resolve();
  }

  /** @internal Calls a callback. One that throws is reported and stops this animation only. */
  _fire(event: AnimationEvent): void {
    const fn = this[`_${event}`];
    if (!fn) return;
    try {
      fn();
    } catch (error) {
      fault(error, event);
      if (event === 'onStart' || event === 'onUpdate') this.kill();
    }
  }

  /** @internal Let go of what it moves. */
  _drop(): void {}
}

const EVENTS: Record<AnimationEvent, 1> = { onStart: 1, onUpdate: 1, onComplete: 1, onInterrupt: 1 };

function callbackOf(vars: AnimationVars, name: AnimationEvent): Callback {
  const fn = vars[name];
  if (fn === undefined || fn === null) return null;
  if (typeof fn !== 'function') throw new Error(`motion: ${name} must be a function, got ${typeof fn}`);
  return fn;
}

type Kind = 'to' | 'from' | 'fromTo';

/** What a `from` or `fromTo` wrote ahead of its start, and what was there before. */
interface StartAt {
  targets: object[];
  names: string[];
  before: number[];
}

const read = (target: object, name: string): unknown => (target as Record<string, unknown>)[name];
const write = (target: object, name: string, value: number): void => {
  (target as Record<string, number>)[name] = value;
};

function relative(start: number, value: string): number {
  const amount = parseFloat(value.slice(2));
  return value.charCodeAt(0) === 43 ? start + amount : start - amount;
}

function checkValue(name: string, value: unknown): void {
  if (typeof value === 'number') {
    if (Number.isNaN(value)) throw new Error(`motion: "${name}" is NaN`);
    return;
  }
  if (typeof value === 'string' && RELATIVE.test(value)) return;
  throw new Error(`motion: "${name}" must be a number or a '+=n' / '-=n' string, got ${typeof value === 'string' ? `"${value}"` : typeof value}`);
}

function splitVars(vars: TweenVars, what: string): Record<string, number | string> {
  const props: Record<string, number | string> = {};
  for (const key of Object.keys(vars)) {
    if (key in SETTINGS) continue;
    if (key in UNSUPPORTED) throw new Error(`motion: ${what} does not take "${key}". See the top of motion/tween.ts for what the kit's tweener supports.`);
    const value = vars[key];
    checkValue(key, value);
    props[key] = value as number | string;
  }
  return props;
}

function targetsOf(target: TweenTarget, what: string): object[] {
  const list: object[] = [];
  for (const t of Array.isArray(target) ? (target as readonly unknown[]) : [target]) {
    // A piece that is not there (an optional logo, a prompt a page does not have) is left out.
    if (t === null || t === undefined) continue;
    if (typeof t !== 'object' && typeof t !== 'function') throw new Error(`motion: ${what} needs an object to move, got ${typeof t}`);
    list.push(t as object);
  }
  return list;
}

/** One or more targets' properties moved from where they are (or from `from`) to the values in its vars. */
export class Tween extends Playback {
  /** @internal */ ratio = 0;
  /** @internal */ _targets: object[];
  /** @internal */ _from = false;
  /** @internal The timeline of a stagger: one tween per target. */
  _tl: Timeline | null = null;
  private readonly _kind: Kind;
  private readonly _props: Record<string, number | string>;
  private readonly _fromProps: Record<string, number | string> | null;
  private readonly _ease: EaseFunction;
  private readonly _immediate: boolean;
  private _sa: StartAt | null = null;
  /** The start values were written when it was made. */
  private _ahead = false;
  private _pt: object[] = [];
  private _pn: string[] = [];
  private _ps0: number[] = [];
  private _pc: number[] = [];

  /** @internal */
  constructor(root: Timeline, parent: Timeline, kind: Kind, target: TweenTarget, vars: TweenVars, from: Record<string, unknown> | null, position: TimelinePosition | undefined, nested: boolean) {
    super(vars);
    const what = kind === 'to' ? 'to()' : kind === 'from' ? 'from()' : 'fromTo()';
    this._targets = targetsOf(target, what);
    this._kind = kind;
    this._props = splitVars(vars, what);
    this._fromProps = from ? splitVars(from as TweenVars, 'the from of fromTo()') : null;
    const duration = vars.duration ?? 0.5;
    if (typeof duration !== 'number' || !(duration >= 0) || !Number.isFinite(duration)) throw new Error(`motion: duration must be a number of seconds, 0 or more, got ${String(vars.duration)}`);
    const yoyo = vars.yoyo ?? false;
    if (typeof yoyo !== 'boolean') throw new Error(`motion: yoyo must be true or false, got ${String(yoyo)}`);
    this._yoyo = yoyo;
    const overwrite = vars.overwrite ?? false;
    if (typeof overwrite !== 'boolean') throw new Error(`motion: overwrite must be true or false, got ${String(overwrite)}`);
    const explicit = vars.immediateRender;
    if (explicit !== undefined && typeof explicit !== 'boolean') throw new Error(`motion: immediateRender must be true or false, got ${String(explicit)}`);
    this._immediate = explicit ?? kind !== 'to';
    for (const t of this._targets) {
      for (const name of Object.keys(this._props)) {
        if (this._fromProps && name in this._fromProps) continue;
        if (typeof read(t, name) !== 'number') throw new Error(`motion: cannot tween "${name}": the target has ${read(t, name) === undefined ? 'no such property' : `a ${typeof read(t, name)} there`}`);
      }
    }
    const stagger = vars.stagger;
    let dur = duration;
    if (stagger !== undefined && stagger !== 0) {
      this._ease = linear;
      resolveEase(vars.ease);
      dur = this._stagger(root, kind, vars, from, stagger, duration) || duration;
    } else {
      this._ease = resolveEase(vars.ease);
    }
    setDuration(this, dur);
    if (overwrite) root._killTweensOf(this._targets, this);
    addTo(parent, this, parent._root ? parent._time : parent._position(position));
    if (vars.paused) this.pause();
    if (!this._tl && ((explicit ?? kind !== 'to') || (!dur && this._start === precise(parent._time) && explicit !== false && hasNoPausedAncestors(this) && !nested))) {
      this._tTime = -TINY;
      this.render(0);
    }
  }

  private _stagger(root: Timeline, kind: Kind, vars: TweenVars, from: Record<string, unknown> | null, stagger: number | StaggerVars, duration: number): number {
    const own = typeof stagger === 'object' && stagger !== null ? stagger : null;
    const each = own ? own.each : stagger;
    if (typeof each !== 'number' || !(each >= 0) || !Number.isFinite(each)) throw new Error(`motion: stagger must be a number of seconds or { each, repeat, repeatDelay, yoyo }, got ${String(each)}`);
    if (own) for (const key of Object.keys(own)) if (!(key in STAGGER)) throw new Error(`motion: a stagger does not take "${key}"; it takes each, repeat, repeatDelay and yoyo`);
    const forever = own?.repeat === -1 || own?.repeat === Infinity;
    if ((this._repeat || this._yoyo) && !forever) throw new Error('motion: a staggered tween repeats each target on its own: put repeat and yoyo in the stagger ({ each, repeat, yoyo })');
    // Each target loops for ever on its own, so the tween around them has nothing left to repeat.
    this._repeat = 0;
    this._yoyo = false;
    const tl = new Timeline(root, {}, null);
    tl._host = this;
    const copy: TweenVars = { ...vars };
    for (const key of STAGGER_SKIP) delete copy[key];
    copy.duration = duration;
    if (own) {
      if (own.repeat !== undefined) copy.repeat = own.repeat;
      if (own.repeatDelay !== undefined) copy.repeatDelay = own.repeatDelay;
      if (own.yoyo !== undefined) copy.yoyo = own.yoyo;
    }
    const n = this._targets.length;
    const span = each * (n - 1);
    for (let i = 0; i < n; i++) {
      const at = precise((i / (n - 1) || 0) * span);
      new Tween(root, tl, kind, this._targets[i]!, { ...copy }, from, at, true);
    }
    const length = tl.duration();
    if (!length) return 0;
    this._tl = tl;
    return length;
  }

  /** The objects it moves. */
  targets(): object[] {
    return this._targets;
  }

  /** @internal */
  render(totalTime: number, suppressEvents = false, force = false): this {
    // Killed by one of its own callbacks, it stops there. Killed before and now moved by hand, its callbacks still fire (it writes nothing: it let go of its targets).
    const wasKilled = this._killed;
    const prevTime = this._time;
    const tDur = this._tDur;
    const dur = this._dur;
    const tTime = totalTime > tDur - TINY ? tDur : totalTime < TINY ? 0 : totalTime;
    if (!dur) {
      this._renderZero(totalTime, suppressEvents, force);
      return this;
    }
    if (tTime !== this._tTime || !totalTime || force || (!this._initted && this._tTime)) {
      let time = tTime;
      let iteration = 0;
      let prevIteration = 0;
      let isYoyo = false;
      if (this._repeat) {
        const cycle = dur + this._rDelay;
        time = precise(tTime % cycle);
        if (tTime === tDur) {
          iteration = this._repeat;
          time = dur;
        } else {
          const turns = precise(tTime / cycle);
          iteration = Math.floor(turns);
          if (iteration && iteration === turns) {
            time = dur;
            iteration--;
          } else if (time > dur) time = dur;
        }
        isYoyo = this._yoyo && iteration % 2 === 1;
        if (isYoyo) time = dur - time;
        prevIteration = animationCycle(this._tTime, cycle);
        if (time === prevTime && !force && this._initted && iteration === prevIteration) {
          // Inside the repeat delay: nothing to draw.
          this._tTime = tTime;
          return this;
        }
      }
      if (!this._initted && this._init(time, tTime)) {
        // Made with its start values written ahead: the tween itself waits for its start.
        this._tTime = 0;
        return this;
      }
      let ratio = this._ease(time / dur);
      if (this._from) ratio = 1 - ratio;
      this.ratio = ratio;
      this._tTime = tTime;
      this._time = time;
      if (!this._act && this._ts) this._act = true;
      if (!prevTime && tTime && !suppressEvents && !prevIteration) {
        this._fire('onStart');
        if (this._tTime !== tTime || (this._killed && !wasKilled)) return this;
      }
      if (this._tl) this._tl.render(this._tl._dur * ratio, suppressEvents, force);
      else this._write(ratio);
      if (this._onUpdate && !suppressEvents) this._fire('onUpdate');
      if (this._killed && !wasKilled) return this;
      if ((tTime === this._tDur || !tTime) && this._tTime === tTime) {
        if (totalTime && tTime === this._tDur && this._ts > 0) removeFromParent(this, true);
        if (!suppressEvents && (tTime || prevTime || isYoyo) && tTime === tDur) {
          this._fire('onComplete');
          this._settle();
        }
      }
    }
    return this;
  }

  private _renderZero(totalTime: number, suppressEvents: boolean, force: boolean): void {
    const prevRatio = this.ratio;
    let ratio = totalTime < 0 || (!totalTime && !this._start && parentPlayheadIsBeforeStart(this)) ? 0 : 1;
    if (ratio !== prevRatio || force || this._zTime === TINY || (!totalTime && this._zTime)) {
      if (!this._initted && this._init(totalTime, 0)) return;
      const prevZ = this._zTime;
      // The callback fires when the playhead arrives at this spot or when it leaves it, not both.
      this._zTime = totalTime || (suppressEvents ? TINY : 0);
      if (!suppressEvents) suppressEvents = !!totalTime && !prevZ;
      this.ratio = ratio;
      if (this._from) ratio = 1 - ratio;
      this._time = 0;
      this._tTime = 0;
      this._write(ratio);
      if (this._onUpdate && !suppressEvents) this._fire('onUpdate');
      if (this._killed) return;
      if ((totalTime >= this._tDur || totalTime < 0) && this.ratio === ratio) {
        if (ratio) removeFromParent(this, true);
        if (!suppressEvents) {
          if (ratio) this._fire('onComplete');
          this._settle();
        }
      }
    } else if (!this._zTime) {
      this._zTime = totalTime;
    }
  }

  private _write(ratio: number): void {
    const targets = this._pt;
    const names = this._pn;
    const starts = this._ps0;
    const changes = this._pc;
    try {
      for (let i = 0; i < targets.length; i++) write(targets[i]!, names[i]!, Math.round((starts[i]! + changes[i]! * ratio) * 1000000) / 1000000);
    } catch (error) {
      // A target that throws when written (a destroyed display object) takes its tween with it, not the frame.
      fault(error, 'write');
      this.kill();
    }
  }

  /** Writes `props` on every target and remembers what was there. */
  private _startAt(props: Record<string, number | string>, quiet: boolean): StartAt {
    const sa: StartAt = { targets: [], names: [], before: [] };
    for (const t of this._targets) {
      for (const name of Object.keys(props)) {
        const before = +(read(t, name) as number) || 0;
        const value = props[name]!;
        sa.targets.push(t);
        sa.names.push(name);
        sa.before.push(before);
        write(t, name, Math.round((typeof value === 'number' ? value : relative(before, value)) * 1000000) / 1000000);
      }
    }
    if (!quiet && this._onUpdate) this._fire('onUpdate');
    return sa;
  }

  /** What is on every target now, for a `from` that writes nothing ahead. */
  private _remember(props: Record<string, number | string>): StartAt {
    const sa: StartAt = { targets: [], names: [], before: [] };
    for (const t of this._targets) {
      for (const name of Object.keys(props)) {
        sa.targets.push(t);
        sa.names.push(name);
        sa.before.push(+(read(t, name) as number) || 0);
      }
    }
    return sa;
  }

  private _restore(sa: StartAt): void {
    for (let i = sa.targets.length - 1; i >= 0; i--) write(sa.targets[i]!, sa.names[i]!, sa.before[i]!);
  }

  /** Reads the start values. True when it only wrote the start values ahead and the tween has not begun. */
  private _init(time: number, tTime: number): boolean {
    if (this._tl) {
      this._initted = true;
      return false;
    }
    const dur = this._dur;
    const prev = this._sa;
    if (prev) {
      this._restore(prev);
      this._sa = null;
    }
    if (this._kind === 'fromTo') {
      this._sa = this._startAt(this._fromProps!, false);
      if (this._immediate) this._ahead = true;
      if (this._immediate && dur && time <= 0 && tTime <= 0) return true;
    } else if (this._kind === 'from' && dur) {
      if (prev) this._ahead = true;
      if (!prev && this._immediate && !time) {
        this._sa = this._startAt(this._props, true);
        return true;
      }
      if (!prev) this._sa = this._remember(this._props);
    }
    this._from = this._kind === 'from';
    if (this._from) this.ratio = 1;
    const pt = this._pt;
    const pn = this._pn;
    const ps = this._ps0;
    const pc = this._pc;
    pt.length = pn.length = ps.length = pc.length = 0;
    for (const t of this._targets) {
      for (const name of Object.keys(this._props)) {
        const current = read(t, name);
        const start = +(current as number) || 0;
        const value = this._props[name]!;
        const end = typeof value === 'number' ? value : relative(start, value);
        pt.push(t);
        pn.push(name);
        ps.push(start);
        pc.push(end - start);
      }
    }
    this._initted = true;
    return false;
  }

  /** @internal */
  _rewind(): void {
    if (this._tl) this._tl._rewind();
    else if (this._initted) {
      this._write(this._from ? 1 : 0);
      // A start pose that was not written ahead is taken back too: the piece is as it was before the tween.
      if (this._sa && !this._ahead) this._restore(this._sa);
    }
    this.ratio = this._from && this._initted ? 1 : 0;
    this._time = 0;
    this._tTime = 0;
    this._zTime = -TINY;
    this._act = false;
  }

  /** Stop it for good. With targets: stop moving only those, and stop it when none is left. */
  override kill(targets?: TweenTarget): this {
    if (targets === undefined) {
      this._interrupt();
      this._drop();
      return this;
    }
    const list = Array.isArray(targets) ? (targets as readonly object[]) : [targets as object];
    if (this._tl) {
      const tl = this._tl;
      const before = tl.totalDuration();
      tl._killTweensOf(list, null);
      this._targets = this._targets.filter((t) => !list.includes(t));
      if (!tl._first) this._interrupt();
      else if (this._parent && before !== tl.totalDuration()) {
        // The last target left: the others keep their pace, the tween ends sooner.
        setDuration(this, (this._dur * tl._tDur) / before);
        uncache(this._parent, this);
      }
      return this;
    }
    const had = this._targets.length;
    this._targets = this._targets.filter((t) => !list.includes(t));
    if (this._targets.length === had) return this;
    for (let i = this._pt.length - 1; i >= 0; i--) {
      if (list.includes(this._pt[i]!)) {
        this._pt.splice(i, 1);
        this._pn.splice(i, 1);
        this._ps0.splice(i, 1);
        this._pc.splice(i, 1);
      }
    }
    if (!this._targets.length) this._interrupt();
    return this;
  }

  /** @internal */
  override _drop(): void {
    this._pt.length = this._pn.length = this._ps0.length = this._pc.length = 0;
    this._targets = [];
    this._tl = null;
  }
}

const linear: EaseFunction = (p) => p;
const STAGGER: Record<string, 1> = { each: 1, repeat: 1, repeatDelay: 1, yoyo: 1 };
const STAGGER_SKIP = ['stagger', 'delay', 'paused', 'repeat', 'repeatDelay', 'yoyo', 'onStart', 'onUpdate', 'onComplete', 'onInterrupt', 'overwrite'];

/** Tweens, calls and other timelines placed in time and played as one animation. */
export class Timeline extends Playback {
  /** @internal */ _first: Playback | null = null;
  /** @internal */ _last: Playback | null = null;
  /** @internal */ _recent: Playback | null = null;
  /** @internal */ _root = false;
  /** @internal A child that ends leaves the timeline (the root's way). */
  _autoRemove = false;
  /** @internal A child moved to a time keeps playing from there (the root's way). */
  _smooth = false;
  /** @internal The root tells its clock there is something to play. */
  _wake: (() => void) | null = null;
  /** The times that were named with `addLabel`, in seconds. */
  readonly labels: Record<string, number> = {};
  private readonly _rootTl: Timeline;

  /** @internal `root` is null for the root itself. */
  constructor(root: Timeline | null, vars: TimelineVars, parent: Timeline | null) {
    super(vars);
    for (const key of Object.keys(vars)) {
      if (!(key in TIMELINE_SETTINGS)) throw new Error(`motion: a timeline does not take "${key}". It takes delay, paused, repeat, repeatDelay, onStart, onUpdate, onComplete and onInterrupt.`);
    }
    this._rootTl = root ?? this;
    if (!root) {
      this._root = this._autoRemove = this._smooth = true;
      this._initted = true;
      return;
    }
    // An empty timeline is as long as its repeat delays: it is measured before it is placed, since
    // children with no length (a call, a set) never ask for it to be measured again.
    setDuration(this, 0);
    if (parent) addTo(parent, this, parent._root ? parent._time : parent._position(undefined));
    if (vars.paused) this.pause();
  }

  override totalDuration(): number {
    if (this._dirty) {
      let max = 0;
      let child = this._last;
      while (child) {
        const prev = child._prev;
        if (child._dirty) child.totalDuration();
        if (child._end > max && child._ts) max = child._end;
        child = prev;
      }
      setDuration(this, this._root && this._time > max ? this._time : max);
      this._dirty = false;
    }
    return this._tDur;
  }

  /** Add a tween of `target` to the values in `vars`. */
  to(target: TweenTarget, vars: TweenVars, position?: TimelinePosition): this {
    new Tween(this._rootTl, this, 'to', target, vars, null, position, false);
    return this;
  }

  /** Add a tween of `target` from the values in `vars` to where it is. */
  from(target: TweenTarget, vars: TweenVars, position?: TimelinePosition): this {
    new Tween(this._rootTl, this, 'from', target, vars, null, position, false);
    return this;
  }

  /** Add a tween of `target` from `from`'s values to `to`'s. */
  fromTo(target: TweenTarget, from: Record<string, unknown>, to: TweenVars, position?: TimelinePosition): this {
    new Tween(this._rootTl, this, 'fromTo', target, to, from, position, false);
    return this;
  }

  /** Write `vars` on `target` when the timeline gets to `position`. */
  set(target: TweenTarget, vars: TweenVars, position?: TimelinePosition): this {
    new Tween(this._rootTl, this, 'to', target, { ...vars, duration: 0, repeat: 0, immediateRender: vars.immediateRender === true }, null, position, false);
    return this;
  }

  /** Call `callback` when the timeline gets to `position`. */
  call<A extends unknown[]>(callback: (...args: A) => void, params?: A | null, position?: TimelinePosition): this {
    return this.add(params && params.length ? () => callback(...params) : (callback as () => void), position);
  }

  /** Add an animation, or a callback, at `position`. An animation that was playing on its own moves here. */
  add(child: Playback | (() => void), position?: TimelinePosition): this {
    const at = this._position(position);
    if (typeof child === 'function') {
      new Tween(this._rootTl, this, 'to', NOTHING, { duration: 0, immediateRender: false, onComplete: child }, null, at, false);
      return this;
    }
    if (!(child instanceof Playback)) throw new Error('motion: add() takes an animation or a function');
    if (child === this) return this;
    addTo(this, child, at);
    return this;
  }

  /** Name a time, to place children at (`tl.to(x, vars, 'ready')`). */
  addLabel(name: string, position?: TimelinePosition): this {
    this.labels[name] = this._position(position);
    return this;
  }

  /** @internal */
  _position(position: TimelinePosition | undefined): number {
    const recent = this._recent;
    // With a child that repeats for ever the end is no place to append: go after the last child's first play.
    const end = this.duration() >= FOREVER ? (recent ? recent._start + recent.duration() / Math.abs(recent._ts || 1) : 0) : this._dur;
    if (position === undefined || position === null) return end;
    if (typeof position === 'number') {
      if (Number.isNaN(position) || position < 0) throw new Error(`motion: a position is 0 or more seconds, got ${String(position)}`);
      return position;
    }
    if (typeof position !== 'string') throw new Error(`motion: a position is a number of seconds or a string, got ${typeof position}`);
    let at: number;
    const first = position.charAt(0);
    if (first === '<' || first === '>') {
      const offset = position.slice(1).replace('=', '');
      if (offset && Number.isNaN(Number(offset))) throw new Error(`motion: cannot read the position "${position}"`);
      const base = !recent ? 0 : first === '<' ? recent._start : recent._start + (recent._repeat >= 0 ? recent.totalDuration() : recent.duration()) / Math.abs(recent._ts || 1);
      at = base + (Number(offset) || 0);
    } else {
      const i = position.indexOf('=');
      if (i < 0) {
        if (!Number.isNaN(Number(position)) && !(position in this.labels)) return this._position(Number(position));
        if (!(position in this.labels)) this.labels[position] = end;
        return this.labels[position]!;
      }
      const sign = position.charAt(i - 1);
      const offset = Number(position.slice(i + 1));
      if ((sign !== '+' && sign !== '-') || Number.isNaN(offset)) throw new Error(`motion: cannot read the position "${position}"`);
      const signed = sign === '-' ? -offset : offset;
      at = i > 1 ? this._position(position.slice(0, i - 1)) + signed : end + signed;
    }
    if (at < 0) throw new Error(`motion: the position "${position}" is before the timeline starts`);
    return at;
  }

  /** The animations on it, in time order; with `nested`, the ones on its child timelines too. */
  getChildren(nested = true): Playback[] {
    const out: Playback[] = [];
    let child = this._first;
    while (child) {
      out.push(child);
      if (nested && child instanceof Timeline) out.push(...child.getChildren(true));
      child = child._next;
    }
    return out;
  }

  /** The tweens on it (and on its child timelines) that move any of `targets`. */
  getTweensOf(targets: TweenTarget, onlyActive = false): Tween[] {
    const list = Array.isArray(targets) ? (targets as readonly object[]) : [targets as object];
    const out: Tween[] = [];
    this._collect(list, onlyActive, out);
    return out;
  }

  private _collect(list: readonly object[], onlyActive: boolean, out: Tween[]): void {
    let child = this._first;
    while (child) {
      if (child instanceof Tween) {
        if ((!onlyActive || child.isActive()) && child._targets.some((t) => list.includes(t))) out.push(child);
      } else if (child instanceof Timeline) child._collect(list, onlyActive, out);
      child = child._next;
    }
  }

  /** Kill every tween on it (and on its child timelines) that moves any of `targets`. */
  killTweensOf(targets: TweenTarget): this {
    this._killTweensOf(Array.isArray(targets) ? (targets as readonly object[]) : [targets as object], null);
    return this;
  }

  /** @internal */
  _killTweensOf(list: readonly object[], except: Tween | null): void {
    const tweens = this.getTweensOf(list);
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i] !== except) tweens[i]!.kill(list);
  }

  /** @internal */
  _remove(child: Playback): void {
    unlink(this, child);
    if (child === this._recent) this._recent = this._last;
    uncache(this);
  }

  /** @internal Take everything off, quietly. */
  _clear(): void {
    let child = this._first;
    while (child) {
      const next = child._next;
      unlink(this, child);
      child._act = false;
      child = next;
    }
    this._recent = null;
    uncache(this);
  }

  override _resumeQuietly(tTime: number): boolean {
    let child = this._first;
    while (child) {
      if (!child._dur && child._zTime < 0 && child._ts && child._start <= tTime + TINY) return false;
      child = child._next;
    }
    return true;
  }

  /** @internal */
  render(totalTime: number, suppressEvents = false, force = false): this {
    // Killed by one of its own callbacks, it stops there. Killed before and now moved by hand, it plays what it is asked to.
    const wasKilled = this._killed;
    let prevTime = this._time;
    let tDur = this._root ? 0 : this._dirty ? this.totalDuration() : this._tDur;
    let dur = this._dur;
    const asked = totalTime <= 0 ? 0 : precise(totalTime);
    let tTime = asked;
    const crossingStart = this._zTime < 0 !== totalTime < 0 && (this._initted || !dur);
    if (!this._root && tTime > tDur && totalTime >= 0) tTime = tDur;
    if (tTime !== this._tTime || force || crossingStart) {
      // (A timeline that got shorter under its playhead, because a child was killed, is not
      // moved back: it ends where it now ends.)
      if (tTime < this._tTime && asked < this._tTime && !this._lock && !this._root) {
        // Time only plays forward. A move back shows the earlier pose: back to the start, then
        // forward to the new time, with no callbacks. A step back smaller than a rounding error
        // (a start time realigned by a pause or a change of speed) is not a move.
        if (this._tTime - tTime < 1e-5 && !force) return this;
        this._rewindChildren();
        this._time = this._tTime = prevTime = 0;
        suppressEvents = true;
      }
      let time = tTime;
      const prevStart = this._start;
      const timeScale = this._ts;
      const prevPaused = !timeScale;
      let prevIteration = 0;
      if (crossingStart) {
        if (!dur) prevTime = this._zTime;
        if (totalTime || !suppressEvents) this._zTime = totalTime;
      }
      if (this._repeat) {
        const cycle = dur + this._rDelay;
        let iteration: number;
        time = precise(tTime % cycle);
        if (tTime === tDur) {
          iteration = this._repeat;
          time = dur;
        } else {
          const turns = precise(tTime / cycle);
          iteration = Math.floor(turns);
          if (iteration && iteration === turns) {
            time = dur;
            iteration--;
          }
          if (time > dur) time = dur;
        }
        prevIteration = animationCycle(this._tTime, cycle);
        if (!prevTime && this._tTime && prevIteration !== iteration && this._tTime - prevIteration * cycle - this._dur <= 0) prevIteration = iteration;
        if (iteration !== prevIteration && !this._lock) {
          // A new play: finish the one before (what sits at its very end still shows and fires),
          // put every child back at its start, then play on from the top. A timeline with no
          // length has nothing left to finish: all it holds fired when its play began.
          if (dur) {
            this._lock = 1;
            this.render(dur, suppressEvents);
            this._lock = 0;
            this._tTime = tTime;
            if (dur !== this._time || prevPaused !== !this._ts || (this._killed && !wasKilled)) return this;
            dur = this._dur;
            tDur = this._tDur;
          }
          this._rewindChildren();
          prevTime = -0.0001;
          if (!this._ts && !prevPaused) return this;
        }
      }
      this._tTime = tTime;
      this._time = time;
      this._act = !!timeScale;
      if (!this._initted) {
        this._initted = true;
        this._zTime = totalTime;
        prevTime = 0;
      }
      if (!prevTime && tTime && dur && !suppressEvents && !prevIteration) {
        this._fire('onStart');
        if (this._tTime !== tTime || (this._killed && !wasKilled)) return this;
      }
      let child = this._first;
      while (child) {
        const next: Playback | null = child._next;
        if ((child._act || time >= child._start) && child._ts) {
          // A child's callback may have taken the next one off: start over, which skips the ones already drawn.
          if (child._parent !== this) return this.render(totalTime, suppressEvents, force);
          if (this._root) this._renderSafely(child, (time - child._start) * child._ts);
          else child.render((time - child._start) * child._ts, suppressEvents, force);
          if (time !== this._time || (!this._ts && !prevPaused)) {
            // A callback moved or paused this timeline: the rest is drawn on the next render.
            if (next) tTime += this._zTime = -TINY;
            break;
          }
        }
        child = next;
      }
      if (this._root) return this;
      if (this._onUpdate && !suppressEvents) this._fire('onUpdate');
      if (this._killed && !wasKilled) return this;
      if (((tTime === tDur && this._tTime >= this.totalDuration()) || (!tTime && prevTime)) && (prevStart === this._start || Math.abs(timeScale) !== Math.abs(this._ts)) && !this._lock) {
        if ((totalTime || !dur) && tTime === tDur && this._ts > 0) removeFromParent(this, true);
        if (!suppressEvents && !(totalTime < 0 && !prevTime) && (tTime || prevTime || !tDur) && tTime === tDur && totalTime >= 0) {
          this._fire('onComplete');
          this._settle();
        }
      }
    }
    return this;
  }

  /** The root's render of one animation: whatever it throws stops that animation, not the clock. */
  private _renderSafely(child: Playback, totalTime: number): void {
    try {
      child.render(totalTime);
    } catch (error) {
      fault(error, 'write');
      child.kill();
    }
  }

  private _rewindChildren(): void {
    let child = this._last;
    while (child) {
      const prev: Playback | null = child._prev;
      if (child._ts) child._rewind();
      child = prev;
    }
  }

  /** @internal */
  _rewind(): void {
    this._rewindChildren();
    this._time = 0;
    this._tTime = 0;
    this._zTime = -TINY;
    this._act = false;
  }
}

const TIMELINE_SETTINGS: Record<string, 1> = { delay: 1, paused: 1, repeat: 1, repeatDelay: 1, onStart: 1, onUpdate: 1, onComplete: 1, onInterrupt: 1 };
const NOTHING: object[] = [];

/** The tween factory of a clock: `clock.tweens`, and `tweens` for the shared clock. */
export interface Tweener {
  /** Tween `target`'s properties to the values in `vars`, from where they are when it starts. */
  to(target: TweenTarget, vars: TweenVars): Tween;
  /** Tween `target`'s properties from the values in `vars` to where they are now. */
  from(target: TweenTarget, vars: TweenVars): Tween;
  /** Tween `target`'s properties from `from`'s values to `to`'s. */
  fromTo(target: TweenTarget, from: Record<string, unknown>, to: TweenVars): Tween;
  /** Write `vars` on `target` now. */
  set(target: TweenTarget, vars: TweenVars): Tween;
  /** An empty timeline to place tweens and calls on. It plays as soon as the clock ticks unless `paused`. */
  timeline(vars?: TimelineVars): Timeline;
  /** Call `callback` after `seconds` on the clock. Kill what it returns to cancel. */
  delayedCall<A extends unknown[]>(seconds: number, callback: (...args: A) => void, params?: A): Tween;
  /** Kill every tween on this clock that moves `targets`, on timelines too. A tween of several targets goes on moving the others. */
  killTweensOf(targets: TweenTarget): void;
  /** The tweens on this clock that move any of `targets`: playing, waiting to start or paused. */
  getTweensOf(targets: TweenTarget, onlyActive?: boolean): Tween[];
  /** True while a tween of `target` is playing (not one that waits to start or is paused). */
  isTweening(target: TweenTarget): boolean;
}

/** @internal The root timeline of a clock: every animation made by its tweener starts on it. */
export function createRoot(): Timeline {
  return new Timeline(null, {}, null);
}

/** @internal */
export function createTweener(root: Timeline): Tweener {
  return {
    to: (target, vars) => new Tween(root, root, 'to', target, vars, null, undefined, false),
    from: (target, vars) => new Tween(root, root, 'from', target, vars, null, undefined, false),
    fromTo: (target, from, to) => new Tween(root, root, 'fromTo', target, to, from, undefined, false),
    set: (target, vars) => new Tween(root, root, 'to', target, { ...vars, duration: 0, repeat: 0 }, null, undefined, false),
    timeline: (vars = {}) => new Timeline(root, vars, root),
    delayedCall: (seconds, callback, params) => {
      if (typeof callback !== 'function') throw new Error('motion: delayedCall() needs a function to call');
      return new Tween(root, root, 'to', NOTHING, { duration: 0, delay: seconds, immediateRender: false, onComplete: params && params.length ? () => callback(...params) : (callback as () => void) }, null, undefined, false);
    },
    killTweensOf: (targets) => void root.killTweensOf(targets),
    getTweensOf: (targets, onlyActive = false) => root.getTweensOf(targets, onlyActive),
    isTweening: (target) => root.getTweensOf(target, true).length > 0,
  };
}
