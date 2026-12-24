// The announcer stage: the one place every announcer goes through, so what they have in common is
// written once. A big win drawn in code, the animator's Spine file, a sprite, a "+5 spins" toast:
//
//   const stage = new AnnouncerStage({ viewport: playArea, screen: windowViewport(), speed: () => turbo.speed });
//   layer.addChild(stage);
//
//   await stage.announce(tieredBigWin({ amount, x, format }), { veil: true });   // a preset
//   await stage.announce(mySprite, { veil: true, hold: 2 });                     // any Container
//   await stage.announce(spineAnnouncer({ spine, intro: 'in', loop: 'idle', outro: 'out' }), { veil: true });
//   stage.toast(retrigger({ spins: 5 }));                                        // does not stop the game
//   scene.onSlam(() => stage.skip());
//
// THE CHOREOGRAPHY of one announcement, each step awaited:
//
//   veil in   the game dims under it (when asked: `veil: true` or options), the HUD steps aside
//   show      the announcer's entrance                                   → onShow at its start
//   run       its main act (a count-up through the tiers)                → onTier as it climbs
//   settle    it lands on its end state (final title, exact amount)      → onSettled
//   hold      seconds, or until a tap, or until the game says so
//   hide      its exit                                                   → onHide at its start
//   veil out  the game comes back (kept up when the next one in line wants a veil too)
//
// `announce()` resolves when all of it is gone, with how it ended. It never rejects: an announcer
// that throws is taken off, the veil with it, and the promise resolves `'failed'`: a broken
// celebration must not hold a paid round.
//
// SKIP (`skip()`, a tap on the stage, a slam). During show / run the announcer jumps to its end
// state (the timelines are put on their last frame without firing their callbacks, then `settle`
// runs), a timed hold shrinks to `skipHold`, and the exit runs faster. During a timed or tap hold
// it ends the hold. During the exit it finishes it. A hold the game owns (a promise, `open()`)
// is not ended by a skip: its owner decides.
//
// TURBO. `speed()` is read once, when the announcement starts: every timeline runs at `1 / speed`
// and every hold is multiplied by it. A slam that arrives later is a `skip()`, not a new speed.
//
// RE-ENTRANCY. A second `announce()` waits for the first (`when: 'queue'`, the default), takes
// its place (`'replace'`), or gives up (`'drop'`). Toasts have a lane of their own, so a toast
// never waits for a big win and never dims the game.
//
// FIT. An announcer is authored around its own origin in design units (1920 × 1080 landscape,
// 1080 × 1920 portrait). The stage puts that origin at a point of the viewport (the middle by
// default), scales design units to the screen, and scales further down when the announcer's
// declared `size` would not fit. Both follow the viewport when it changes.

import { Container, Rectangle } from 'pixi.js';
import { tweens, type Playback, type Tween } from '../motion/clock';
import { windowViewport, type ViewportRect } from '../scenes/smart';
import { Veil, resolveVeil, type VeilOptions, type VeilStyle } from './announce-veil';
import { asSpineAnnouncement } from './announce-spine';

/** How an announcement ended. */
export type AnnounceEnd = 'done' | 'skipped' | 'replaced' | 'dropped' | 'failed' | 'cleared' | 'destroyed';

export type AnnouncePhase = 'veil' | 'show' | 'run' | 'hold' | 'hide';

/** How long it stays: seconds, until a tap, or until a promise (or the promise a function returns) settles. */
export type AnnounceHold = number | 'tap' | PromiseLike<unknown> | (() => PromiseLike<unknown>);

/** What a phase hands back: nothing (it is instant), an animation of the kit's tweener (the stage plays it at the
 *  round's speed and can jump it to its end), or a promise (a Spine track's `finished`). */
export type AnnounceWork = void | null | undefined | Playback | PromiseLike<unknown>;

/** What an announcer is told while it is on stage. */
export interface AnnounceContext {
  /** The duration multiplier of this announcement (1 = normal, less in turbo), read when it started. */
  readonly speed: number;
  /** A skip arrived. */
  readonly skipped: boolean;
  readonly phase: AnnouncePhase;
  /** The hold ends on a tap: an announcer can show its "tap to continue" line. */
  readonly waitsForTap: boolean;
  readonly orientation: 'portrait' | 'landscape';
  /** The room around the announcer's origin, in its own design units (what `size` is fitted into). */
  readonly width: number;
  readonly height: number;
  /** Tell the game the presentation entered a tier (`onTier`: its stinger, a burst of coins). */
  tier(index: number, name: string): void;
  /** Tell the game anything else by name (`onEvent`): a Spine event, the end of the count. */
  cue(name: string, data?: unknown): void;
}

/**
 * An announcer: a view and what to do with it. Every method is optional; a bare `{ view }` pops in
 * and fades out. The presets, `spineAnnouncer()` and `containerAnnouncer()` all return one.
 */
export interface Announcement {
  /** For logs and `onShow`. */
  readonly name?: string;
  /** What is shown, authored around its own origin in design units. */
  readonly view: Container;
  /** The box (centred on the origin, design units) that must stay on screen. */
  readonly size?: { width: number; height: number };
  /** Defaults this announcer asks for; the call's options win. */
  readonly hold?: AnnounceHold;
  readonly veil?: boolean | VeilOptions;
  readonly at?: { x: number; y: number };
  /** The entrance. */
  show?(ctx: AnnounceContext): AnnounceWork;
  /** The main act, after the entrance (a count-up). */
  run?(ctx: AnnounceContext): AnnounceWork;
  /** Land on the end state: called once, after show and run, whether they played or were skipped. */
  settle?(ctx: AnnounceContext): void;
  /** The exit. Default: a short fade. */
  hide?(ctx: AnnounceContext): AnnounceWork;
  /** A skip hit `phase`: stop what a promise-returning phase started (animations are finished by the stage). */
  skip?(phase: AnnouncePhase, ctx: AnnounceContext): void;
  /** The room changed (first fit, resize, rotation): re-flow for `ctx.orientation`. */
  layout?(ctx: AnnounceContext): void;
  /** Off stage for good: kill loops, destroy what was made, give back what was borrowed. */
  dispose?(): void;
}

export interface ContainerAnnouncerOptions {
  /** How it arrives. Default `pop`. */
  enter?: 'pop' | 'fade' | 'rise' | 'drop' | 'none';
  /** How it leaves. Default `fade`. */
  exit?: 'fade' | 'pop' | 'rise' | 'drop' | 'none';
  /** The box (centred on its origin) that must stay on screen. Default: none (design scale only). */
  size?: { width: number; height: number };
  /** Destroy the object afterwards. Default false: it goes back where it was, as it was. */
  destroy?: boolean;
  name?: string;
}

/**
 * Any display object as an announcer: it pops in, stays, fades out, and is handed back as it was
 * found (parent, position, scale, alpha, visibility). Draw it around its own origin.
 */
export function containerAnnouncer(view: Container, opts: ContainerAnnouncerOptions = {}): Announcement {
  const found = { parent: view.parent, x: view.x, y: view.y, sx: view.scale.x, sy: view.scale.y, alpha: view.alpha, visible: view.visible };
  const enter = opts.enter ?? 'pop';
  const exit = opts.exit ?? 'fade';
  const land = (): void => {
    view.alpha = found.alpha;
    view.scale.set(found.sx, found.sy);
    view.position.set(0, 0);
  };
  return {
    name: opts.name ?? (view.label || 'container'),
    view,
    ...(opts.size ? { size: opts.size } : {}),
    show() {
      view.visible = true;
      view.position.set(0, 0);
      const tl = tweens.timeline({ paused: true });
      if (enter === 'none') return tl;
      tl.fromTo(view, { alpha: 0 }, { alpha: found.alpha, duration: 0.2, ease: 'none' }, 0);
      if (enter === 'pop') tl.fromTo(view.scale, { x: found.sx * 0.6, y: found.sy * 0.6 }, { x: found.sx, y: found.sy, duration: 0.42, ease: 'back.out(1.8)' }, 0);
      if (enter === 'rise' || enter === 'drop') tl.fromTo(view, { y: enter === 'rise' ? 90 : -90 }, { y: 0, duration: 0.42, ease: 'power3.out' }, 0);
      return tl;
    },
    settle: land,
    hide() {
      const tl = tweens.timeline({ paused: true });
      if (exit === 'none') return tl;
      tl.to(view, { alpha: 0, duration: 0.25, ease: 'power1.in' }, 0);
      if (exit === 'pop') tl.to(view.scale, { x: found.sx * 0.7, y: found.sy * 0.7, duration: 0.25, ease: 'back.in(1.6)' }, 0);
      if (exit === 'rise' || exit === 'drop') tl.to(view, { y: exit === 'rise' ? -90 : 90, duration: 0.25, ease: 'power2.in' }, 0);
      return tl;
    },
    dispose() {
      if (view.destroyed) return;
      tweens.killTweensOf([view, view.scale]);
      view.parent?.removeChild(view);
      if (opts.destroy) {
        view.destroy({ children: true });
        return;
      }
      view.position.set(found.x, found.y);
      view.scale.set(found.sx, found.sy);
      view.alpha = found.alpha;
      view.visible = found.visible;
      if (found.parent && !found.parent.destroyed) found.parent.addChild(view);
    },
  };
}

/** A viewport of the kit: a rect in CSS pixels that may tell when it changed (`SmartViewport`, `hudPlayArea()`). */
export type StageViewport = ViewportRect & { subscribe?(fn: () => void): () => void };

export interface AnnounceHooks {
  /** The entrance starts (the veil is up): the stinger. */
  onShow?(announcement: Announcement): void;
  /** The presentation entered a tier. */
  onTier?(index: number, name: string, announcement: Announcement): void;
  /** It landed on its end state (the count is done, or was skipped). */
  onSettled?(announcement: Announcement, skipped: boolean): void;
  /** The exit starts. */
  onHide?(announcement: Announcement): void;
  /** A named cue from the announcer: a Spine event, `counted`. */
  onEvent?(name: string, data: unknown, announcement: Announcement): void;
}

export interface AnnounceOptions extends AnnounceHooks {
  /** Dim the game under it: `true` for the stage's veil, or options for this one. Default: the announcer's own choice, else the stage's. */
  veil?: boolean | VeilOptions;
  /** How long it stays after it settled. Default: the announcer's own, else the stage's (1.4 s). */
  hold?: AnnounceHold;
  /** The longest a timed hold lasts once skipped. Default: the stage's (0.8 s). */
  skipHold?: number;
  /** Where its origin goes, as fractions of the viewport. Default the middle. */
  at?: { x: number; y: number };
  /** An extra scale on top of the fit. Default 1. */
  scale?: number;
  /** `false`: skips are ignored for this one (a presentation that must be seen). Default true. */
  skippable?: boolean;
  /** What to do when another one is on stage: wait (`queue`, default), take its place, or give up. */
  when?: 'queue' | 'replace' | 'drop';
  /** The duration multiplier for this one. Default: the stage's `speed()`, read now. */
  speed?: number;
}

export interface AnnouncerStageOptions extends AnnounceHooks {
  /** Where announcers are fitted: the play area (above the HUD). Default: `screen`, else the window. */
  viewport?: StageViewport;
  /** What the veil covers: the whole canvas. Default: `viewport`, else the window. */
  screen?: StageViewport;
  /** The design frames announcers are authored in. Default 1920 × 1080 and 1080 × 1920. */
  design?: { landscape?: { width: number; height: number }; portrait?: { width: number; height: number } };
  /** The part of the viewport kept free on each side when fitting a `size`, 0..0.4. Default 0.04. */
  margin?: number;
  /** The game's duration multiplier (turbo). Read once per announcement. Default 1. */
  speed?: () => number;
  /** The stage's veil: `true` dims under every announcement, options set its look (and are the base of every `veil: true`). Default: none unless asked. */
  veil?: boolean | VeilOptions;
  /** Seconds an announcement stays when nothing says otherwise. Default 1.4. */
  hold?: number;
  /** The longest a timed hold lasts once skipped. Default 0.8. */
  skipHold?: number;
  /** A tap anywhere on the stage skips. Default true. (A hold that waits for a tap always takes it.) */
  tapToSkip?: boolean;
  /** Space / Enter do what a tap does while an announcement is on. Default false (the game's slam calls `skip()`). */
  keys?: boolean;
  /** Take the HUD away and bring it back, for veils with `hideHud`. */
  hud?: { hide(): void; show(): void };
  /** Keep frames coming while something is on stage, for an app that renders on demand: returns the release. */
  awake?: () => () => void;
  /** Seconds a phase may take (real time) before the stage moves on without it. Default 20; 0 = never. */
  watchdog?: number;
  /** An announcer threw. Default: `console.error`. */
  onError?(error: unknown, announcement: Announcement): void;
}

/** What `open()` returns: an announcement that stays until it is closed. */
export interface OpenAnnouncement {
  /** Let it leave (its exit plays). */
  close(): void;
  /** Resolves when it is gone. */
  readonly done: Promise<AnnounceEnd>;
}

const ABORT = Symbol('announce-abort');

const isAnimation = (w: unknown): w is Playback =>
  typeof w === 'object' && w !== null && typeof (w as { totalProgress?: unknown }).totalProgress === 'function' && typeof (w as { timeScale?: unknown }).timeScale === 'function';

interface Job {
  readonly item: Announcement;
  readonly opts: AnnounceOptions;
  readonly lane: Lane;
  readonly veil: VeilStyle | null;
  readonly hold: AnnounceHold;
  readonly animations: Set<Playback>;
  readonly promise: Promise<AnnounceEnd>;
  resolve(end: AnnounceEnd): void;
  holder: Container | null;
  speed: number;
  phase: AnnouncePhase;
  skipped: boolean;
  /** Set once it is over: the async flow stops at its next step. */
  end: AnnounceEnd | null;
  /** Ends the wait in progress. */
  wake: (() => void) | null;
  /** The hold in progress ends on a skip (a timed or tap hold). */
  holdYields: boolean;
  waitsForTap: boolean;
  orientation: 'portrait' | 'landscape';
  width: number;
  height: number;
  release: (() => void) | null;
  ctx: AnnounceContext;
}

interface Lane {
  readonly layer: Container;
  readonly dims: boolean;
  current: Job | null;
  readonly queue: Job[];
}

export class AnnouncerStage extends Container {
  private readonly o: AnnouncerStageOptions;
  private readonly viewport: StageViewport;
  private readonly screen: StageViewport;
  private readonly veil = new Veil();
  private readonly catcher = new Container({ label: 'announcer-taps' });
  private readonly main: Lane;
  private readonly side: Lane;
  private readonly unsubscribe: Array<() => void> = [];
  private hudHidden = false;
  private keysOn = false;

  constructor(options: AnnouncerStageOptions = {}) {
    super({ label: 'announcer-stage' });
    this.o = options;
    this.screen = options.screen ?? options.viewport ?? windowViewport();
    this.viewport = options.viewport ?? this.screen;
    const mainLayer = new Container({ label: 'announcements' });
    const sideLayer = new Container({ label: 'toasts' });
    this.main = { layer: mainLayer, dims: true, current: null, queue: [] };
    this.side = { layer: sideLayer, dims: false, current: null, queue: [] };
    // The catcher takes taps for the whole screen; the announcers themselves stay inert, so a
    // tap on the title is a tap on the stage.
    this.catcher.eventMode = 'none';
    this.catcher.on('pointertap', this.onTap);
    mainLayer.eventMode = 'none';
    sideLayer.eventMode = 'none';
    this.addChild(this.veil, this.catcher, mainLayer, sideLayer);
    for (const v of new Set([this.viewport, this.screen])) {
      const off = v.subscribe?.(this.relayout);
      if (off) this.unsubscribe.push(off);
    }
  }

  /** Something is on the main lane (showing or waiting its turn). */
  get busy(): boolean {
    return this.main.current !== null;
  }

  /**
   * Show → hold → hide, as one call. `thing` is a preset (`tieredBigWin(…)`), a Spine announcer
   * (`spineAnnouncer(…)`, or the skeleton itself when it follows the animator's contract), or any
   * Container. Resolves when it is gone (the veil too) with how it ended; never rejects.
   */
  readonly announce = (thing: Announcement | Container, opts: AnnounceOptions = {}): Promise<AnnounceEnd> => this.enqueue(this.main, thing, opts);

  /**
   * The same, on the toast lane: it does not wait for the main announcement, does not dim the
   * game and takes no taps. A new toast replaces the one showing unless `when` says otherwise.
   */
  readonly toast = (thing: Announcement | Container, opts: AnnounceOptions = {}): Promise<AnnounceEnd> => this.enqueue(this.side, thing, { when: 'replace', ...opts });

  /**
   * Show it and keep it until `close()`: for a beat the game times itself
   * (`const banner = stage.open(featureTrigger(…)); await beat(); banner.close(); await banner.done`).
   */
  readonly open = (thing: Announcement | Container, opts: Omit<AnnounceOptions, 'hold'> = {}): OpenAnnouncement => {
    let close!: () => void;
    const closed = new Promise<void>((resolve) => (close = resolve));
    return { close, done: this.announce(thing, { ...opts, hold: closed }) };
  };

  /** Hurry what is on stage (both lanes): see SKIP at the top of the file. Safe at any time. */
  readonly skip = (): void => {
    for (const lane of [this.main, this.side]) if (lane.current) this.skipJob(lane.current);
  };

  /** Take everything off now, waiting ones included; their promises resolve `'cleared'`. */
  readonly clear = (): void => this.drop('cleared');

  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    if (this.destroyed) return;
    this.drop('destroyed');
    for (const off of this.unsubscribe.splice(0)) off();
    this.catcher.off('pointertap', this.onTap);
    super.destroy(options ?? { children: true });
  }

  // ── lanes ──────────────────────────────────────────────────────────────────

  private enqueue(lane: Lane, thing: Announcement | Container, opts: AnnounceOptions): Promise<AnnounceEnd> {
    if (this.destroyed) return Promise.resolve('destroyed');
    const when = opts.when ?? 'queue';
    if (lane.current && when === 'drop') return Promise.resolve('dropped');
    let item: Announcement;
    try {
      item = thing instanceof Container ? (asSpineAnnouncement(thing) ?? containerAnnouncer(thing)) : thing;
    } catch (error) {
      console.error('[announcer] could not wrap the object', error);
      return Promise.resolve('failed');
    }
    const job = this.job(lane, item, opts);
    if (lane.current && when === 'replace') {
      for (const waiting of lane.queue.splice(0)) this.abort(waiting, 'replaced');
      const old = lane.current;
      lane.current = null;
      this.abort(old, 'replaced');
    }
    if (lane.current) lane.queue.push(job);
    else this.start(job);
    return job.promise;
  }

  private job(lane: Lane, item: Announcement, opts: AnnounceOptions): Job {
    let resolve!: (end: AnnounceEnd) => void;
    const promise = new Promise<AnnounceEnd>((r) => (resolve = r));
    const base = typeof this.o.veil === 'object' ? this.o.veil : null;
    const asked = opts.veil ?? item.veil ?? (this.o.veil ? true : false);
    const job: Job = {
      item,
      opts,
      lane,
      veil: lane.dims ? resolveVeil(asked, base) : null,
      hold: opts.hold ?? item.hold ?? this.o.hold ?? 1.4,
      animations: new Set(),
      promise,
      resolve,
      holder: null,
      speed: 1,
      phase: 'veil',
      skipped: false,
      end: null,
      wake: null,
      holdYields: false,
      waitsForTap: false,
      orientation: 'landscape',
      width: 0,
      height: 0,
      release: null,
      ctx: null as unknown as AnnounceContext,
    };
    job.ctx = {
      get speed() {
        return job.speed;
      },
      get skipped() {
        return job.skipped;
      },
      get phase() {
        return job.phase;
      },
      get waitsForTap() {
        return job.hold === 'tap';
      },
      get orientation() {
        return job.orientation;
      },
      get width() {
        return job.width;
      },
      get height() {
        return job.height;
      },
      tier: (index, name) => {
        if (job.end) return;
        this.guard(job, () => job.opts.onTier?.(index, name, item));
        this.guard(job, () => this.o.onTier?.(index, name, item));
      },
      cue: (name, data) => {
        if (job.end) return;
        this.guard(job, () => job.opts.onEvent?.(name, data, item));
        this.guard(job, () => this.o.onEvent?.(name, data, item));
      },
    };
    return job;
  }

  private start(job: Job): void {
    job.lane.current = job;
    void this.perform(job);
  }

  /** The next one in line, or the lane goes quiet. */
  private advance(lane: Lane): void {
    lane.current = null;
    const next = lane.queue.shift();
    if (next) this.start(next);
    else if (lane === this.main) this.listen();
  }

  // ── one announcement ───────────────────────────────────────────────────────

  private async perform(job: Job): Promise<void> {
    const { item, lane } = job;
    let end: AnnounceEnd = 'done';
    try {
      // The speed of the round is read here and kept: a slam later is a skip, not a new speed.
      job.speed = Math.max(0.01, job.opts.speed ?? this.o.speed?.() ?? 1);
      job.release = this.o.awake?.() ?? null;
      this.mount(job);
      if (lane === this.main) this.listen();
      if (job.veil) await this.raise(job, job.veil);
      else if (lane === this.main && this.veil.up) void this.lower(0.15 * job.speed);
      this.check(job);

      this.guard(job, () => job.opts.onShow?.(item));
      this.guard(job, () => this.o.onShow?.(item));
      await this.act(job, 'show', item.show);
      await this.act(job, 'run', item.run);
      item.settle?.(job.ctx);
      this.guard(job, () => job.opts.onSettled?.(item, job.skipped));
      this.guard(job, () => this.o.onSettled?.(item, job.skipped));

      await this.stay(job);

      job.phase = 'hide';
      this.guard(job, () => job.opts.onHide?.(item));
      this.guard(job, () => this.o.onHide?.(item));
      const holder = job.holder;
      const exit = item.hide ? item.hide(job.ctx) : holder ? tweens.to(holder, { alpha: 0, duration: 0.25, ease: 'power1.in', paused: true }) : null;
      await this.wait(job, exit);
      this.check(job);
      end = job.skipped ? 'skipped' : 'done';
    } catch (error) {
      // Aborted from outside (replaced, cleared, destroyed): whoever did it already cleaned up.
      if (error === ABORT || job.end) return;
      end = 'failed';
      this.report(error, item);
    }
    job.end = end;
    this.teardown(job);
    // The veil goes with it, unless the next one in line wants a veil too: no blink between two.
    if (lane === this.main && this.veil.up && !lane.queue[0]?.veil) {
      const style = job.veil;
      await this.lower(end === 'failed' ? 0.12 : (style?.fadeOut ?? 0.3) * job.speed * (job.skipped ? 0.6 : 1));
    }
    job.resolve(end);
    if (this.destroyed || lane.current !== job) return;
    this.advance(lane);
  }

  /** One phase: call it, play or await what it returns, stop there when the job is over. */
  private async act(job: Job, phase: 'show' | 'run', fn: Announcement['show']): Promise<void> {
    job.phase = phase;
    if (!fn) return;
    const work = fn.call(job.item, job.ctx);
    if (job.skipped) {
      // Skipped before it began: it still has to reach its end state, without playing.
      if (isAnimation(work)) work.totalProgress(1, true).kill();
      job.item.skip?.(phase, job.ctx);
      this.check(job);
      return;
    }
    await this.wait(job, work);
    this.check(job);
  }

  private async stay(job: Job): Promise<void> {
    job.phase = 'hold';
    const hold = job.hold;
    if (typeof hold === 'number') {
      const skipHold = job.opts.skipHold ?? this.o.skipHold ?? 0.8;
      const seconds = (job.skipped ? Math.min(hold, skipHold) : hold) * job.speed;
      job.holdYields = true;
      if (seconds > 0) await this.wait(job, seconds, 0);
    } else if (hold === 'tap') {
      job.holdYields = true;
      job.waitsForTap = true;
      this.listen();
      // Nothing but a tap, a skip or an abort ends it.
      await this.wait(job, new Promise<void>(() => undefined), 0);
      job.waitsForTap = false;
    } else {
      job.holdYields = false;
      await this.wait(job, typeof hold === 'function' ? hold() : hold, 0);
    }
    job.holdYields = false;
    this.check(job);
  }

  /**
   * Wait for `work` (seconds, an animation, a promise), or until the job is woken (a skip, an
   * abort), or until the watchdog gives up on it. A rejection of `work` rejects.
   */
  private wait(job: Job, work: AnnounceWork | number, limit = this.o.watchdog ?? 20): Promise<void> {
    if (work === null || work === undefined) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      let timer: Tween | null = null;
      let over = false;
      const end = (error?: unknown): void => {
        if (over) return;
        over = true;
        if (job.wake === wake) job.wake = null;
        timer?.kill();
        if (error === undefined) resolve();
        else reject(error);
      };
      const wake = (): void => end();
      job.wake = wake;
      if (typeof work === 'number') {
        timer = tweens.delayedCall(work, wake);
        return;
      }
      if (isAnimation(work)) {
        job.animations.add(work);
        // The exit of a skipped announcement runs faster: it is on its way out.
        work.timeScale(1 / (job.speed * (job.skipped && job.phase === 'hide' ? 0.6 : 1)));
        if (work.totalDuration() <= 0 || work.totalProgress() >= 1) {
          work.totalProgress(1);
          end();
          return;
        }
        const own = work.eventCallback('onComplete') as (() => void) | null | undefined;
        work.eventCallback('onComplete', () => {
          own?.();
          end();
        });
        work.play();
      } else {
        Promise.resolve(work).then(
          () => end(),
          (error: unknown) => end(error ?? new Error('announcer phase rejected')),
        );
      }
      if (limit > 0) {
        timer = tweens.delayedCall(limit, () => {
          console.warn(`[announcer] "${job.item.name ?? 'announcement'}" took over ${limit}s in "${job.phase}"; moving on.`);
          this.hurry(job);
          end();
        });
      }
    });
  }

  /** Stop here when the job was ended from outside. */
  private check(job: Job): void {
    if (job.end) throw ABORT;
  }

  // ── skip, abort, teardown ──────────────────────────────────────────────────

  private skipJob(job: Job): void {
    if (job.end || job.opts.skippable === false) return;
    switch (job.phase) {
      case 'veil':
        job.skipped = true;
        this.veil.snap(1);
        job.wake?.();
        break;
      case 'show':
      case 'run':
        job.skipped = true;
        this.hurry(job);
        break;
      case 'hold':
        job.skipped = true;
        if (job.holdYields) job.wake?.();
        break;
      case 'hide':
        this.hurry(job);
        break;
    }
  }

  /** Put the phase in progress on its last frame and end the wait for it. */
  private hurry(job: Job): void {
    // Callbacks stay silent on the way (the tiers that were jumped over do not announce): `settle`
    // lands the end state. The exit has nothing after it, so it may fire its own.
    const silent = job.phase !== 'hide';
    for (const a of job.animations) if (a.totalProgress() < 1) a.totalProgress(1, silent);
    try {
      job.item.skip?.(job.phase, job.ctx);
    } catch (error) {
      this.report(error, job.item);
    }
    job.wake?.();
  }

  /** End a job from outside: it is off stage when this returns. */
  private abort(job: Job, end: AnnounceEnd): void {
    if (job.end) return;
    job.end = end;
    this.teardown(job);
    job.wake?.();
    job.resolve(end);
  }

  /** Everything off, both lanes. */
  private drop(end: 'cleared' | 'destroyed'): void {
    for (const lane of [this.main, this.side]) {
      const jobs = [...(lane.current ? [lane.current] : []), ...lane.queue.splice(0)];
      lane.current = null;
      for (const job of jobs) this.abort(job, end);
    }
    this.veil.snap(0);
    this.restoreHud();
    this.listen();
  }

  /** Take a job's view off the stage and free what it held. Safe to call twice. */
  private teardown(job: Job): void {
    for (const a of job.animations) a.kill();
    job.animations.clear();
    const holder = job.holder;
    job.holder = null;
    try {
      job.item.dispose?.();
    } catch (error) {
      this.report(error, job.item);
    }
    if (holder && !holder.destroyed) {
      tweens.killTweensOf(holder);
      const view = job.item.view;
      if (!view.destroyed && view.parent === holder) holder.removeChild(view);
      holder.destroy();
    }
    const release = job.release;
    job.release = null;
    release?.();
  }

  // ── veil, HUD, input ───────────────────────────────────────────────────────

  private async raise(job: Job, style: VeilStyle): Promise<void> {
    job.phase = 'veil';
    this.veil.draw(this.screen, style);
    if (style.hideHud && !this.hudHidden && this.o.hud) {
      this.hudHidden = true;
      this.guard(job, () => this.o.hud?.hide());
    } else if (!style.hideHud) this.restoreHud(); // the veil was kept up from one that hid it

    this.listen();
    if (job.skipped) this.veil.snap(1);
    else await this.wait(job, this.veil.fadeTo(1, style.fadeIn * job.speed), 0);
  }

  private async lower(seconds: number): Promise<void> {
    await this.veil.fadeTo(0, seconds);
    // Another announcement may have raised it again meanwhile: the HUD stays away for that one.
    if (!this.veil.up) this.restoreHud();
  }

  private restoreHud(): void {
    if (!this.hudHidden) return;
    this.hudHidden = false;
    try {
      this.o.hud?.show();
    } catch (error) {
      console.error('[announcer] hud.show() threw', error);
    }
  }

  /** Whether the stage takes taps right now, and the keys with it. */
  private listen(): void {
    if (this.destroyed) return;
    const job = this.main.current;
    const taps = !!job && !job.end && ((this.o.tapToSkip ?? true) || job.waitsForTap || !!job.veil?.blockInput);
    this.catcher.eventMode = taps ? 'static' : 'none';
    if (taps) this.catcher.hitArea = new Rectangle(this.screen.x, this.screen.y, this.screen.width, this.screen.height);
    const keys = !!job && !!this.o.keys && typeof window !== 'undefined';
    if (keys === this.keysOn) return;
    this.keysOn = keys;
    if (typeof window === 'undefined') return;
    if (keys) window.addEventListener('keydown', this.onKey, true);
    else window.removeEventListener('keydown', this.onKey, true);
  }

  private readonly onTap = (): void => {
    const job = this.main.current;
    if (!job) return;
    // A hold that waits for a tap takes it whatever `tapToSkip` says; otherwise a tap is a skip.
    if (job.waitsForTap) job.wake?.();
    else if (this.o.tapToSkip ?? true) this.skipJob(job);
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    if (!this.main.current) return;
    e.preventDefault();
    e.stopPropagation();
    this.onTap();
  };

  // ── fit ────────────────────────────────────────────────────────────────────

  private mount(job: Job): void {
    const holder = new Container({ label: `announcement:${job.item.name ?? 'view'}` });
    job.holder = holder;
    holder.addChild(job.item.view);
    job.lane.layer.addChild(holder);
    this.fit(job);
  }

  private fit(job: Job): void {
    const holder = job.holder;
    if (!holder || holder.destroyed) return;
    const area = this.viewport;
    const orientation = area.width >= area.height ? 'landscape' : 'portrait';
    const design = orientation === 'landscape' ? (this.o.design?.landscape ?? { width: 1920, height: 1080 }) : (this.o.design?.portrait ?? { width: 1080, height: 1920 });
    // Design units to pixels, then smaller still when the announcer's own box would not fit.
    let k = Math.min(area.width / design.width, area.height / design.height);
    const size = job.item.size;
    const free = 1 - 2 * Math.min(0.4, Math.max(0, this.o.margin ?? 0.04));
    if (size && size.width > 0 && size.height > 0) k = Math.min(k, (area.width * free) / size.width, (area.height * free) / size.height);
    if (!(k > 0) || !Number.isFinite(k)) k = 1;
    const at = job.opts.at ?? job.item.at ?? { x: 0.5, y: 0.5 };
    holder.position.set(area.x + area.width * at.x, area.y + area.height * at.y);
    holder.scale.set(k * (job.opts.scale ?? 1));
    job.orientation = orientation;
    job.width = area.width / k;
    job.height = area.height / k;
    this.guard(job, () => job.item.layout?.(job.ctx));
  }

  private readonly relayout = (): void => {
    if (this.destroyed) return;
    for (const lane of [this.main, this.side]) if (lane.current) this.fit(lane.current);
    const job = this.main.current;
    if (job?.veil && this.veil.up) this.veil.draw(this.screen, job.veil);
    this.listen();
  };

  // ── errors ─────────────────────────────────────────────────────────────────

  /** A hook of the game's must not break the announcement it listens to. */
  private guard(job: Job, fn: () => void): void {
    try {
      fn();
    } catch (error) {
      this.report(error, job.item);
    }
  }

  private report(error: unknown, item: Announcement): void {
    if (this.o.onError) {
      try {
        this.o.onError(error, item);
        return;
      } catch {
        // fall through to the console
      }
    }
    console.error(`[announcer] "${item.name ?? 'announcement'}" failed`, error);
  }
}
