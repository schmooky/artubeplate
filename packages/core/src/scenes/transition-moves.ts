// Transitions without a shader: they move, scale or fade two pictures of the screen, so they run
// on every renderer (WebGL1, WebGPU and canvas too).
//
//   crossfade()     the old screen fades into the new one (the plain fade everything falls back to)
//   fadeThrough()   out to a colour, in from it (black, white, the game's own)
//   slide()         the new screen slides in over the old one, which dims under it
//   push()          the new screen pushes the old one off
//   zoomThrough()   the old screen rushes at the viewer and fades, the new one settles behind it
//
// Each takes two snapshots (the screen before the swap and after it), so what moves underneath is
// frozen for the duration. Durations are seconds at normal speed, multiplied by `ctx.speed`.
//
// REDUCED MOTION. A player who asked their system for less motion gets `crossfade()` in place of
// every transition that moves, zooms, flashes or distorts (these, the shader transitions and
// `cover()`). The switch reads `prefers-reduced-motion`; `setReducedMotion(true | false)` puts it
// under the game's own setting, and `null` hands it back to the system.

import { Graphics, Sprite, type Texture } from 'pixi.js';
import { tweens, type Timeline } from '../motion/clock';
import { freeze, playTimeline, throughVeil, tween, type Frozen } from './transition-kit';
import type { Transition, TransitionContext } from './types';

let forced: boolean | null = null;

/** Force reduced motion on or off for every transition (`null`: follow the system setting again). */
export function setReducedMotion(value: boolean | null): void {
  forced = value;
}

/** Whether transitions should keep still: the game's override, else the system's `prefers-reduced-motion`. */
export function reducedMotion(): boolean {
  if (forced !== null) return forced;
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export interface CrossfadeOptions {
  /** Seconds. Default 0.4. */
  duration?: number;
  /** The ease, by name. Default `power1.inOut`. */
  ease?: string;
}

/**
 * The old screen fades into the new one. No shader: a snapshot of the old screen fades out over
 * the live new one, so it works on any renderer. Where even a snapshot fails it dips through black.
 */
export function crossfade(opts: CrossfadeOptions = {}): Transition {
  return async (ctx) => {
    const duration = opts.duration ?? 0.4;
    let shot: Texture;
    try {
      shot = ctx.snapshot();
    } catch {
      return throughVeil(ctx, { color: 0x000000, alpha: 1, in: duration / 2, hold: 0, out: duration / 2 });
    }
    const old = new Sprite(shot);
    old.width = ctx.width;
    old.height = ctx.height;
    old.eventMode = 'static'; // swallow taps while it runs
    ctx.overlay.addChild(old);
    try {
      await ctx.swap();
      await tween(old, { alpha: 0, duration: duration * ctx.speed, ease: opts.ease ?? 'power1.inOut' });
    } finally {
      old.destroy();
      shot.destroy(true);
    }
  };
}

export interface FadeThroughOptions {
  /** The colour between the two screens. Default black. */
  color?: number;
  /** Seconds out to the colour, on it, and in from it. Defaults 0.3, 0.08, 0.4. */
  in?: number;
  hold?: number;
  out?: number;
}

/** Out to a colour, swap behind it, in from it. `dim()` with its own pace each way. */
export function fadeThrough(opts: FadeThroughOptions = {}): Transition {
  return (ctx) => throughVeil(ctx, { color: opts.color ?? 0x000000, alpha: 1, in: opts.in ?? 0.3, hold: opts.hold ?? 0.08, out: opts.out ?? 0.4 });
}

/** The way the incoming screen travels. */
export type MoveDirection = 'left' | 'right' | 'up' | 'down';

const VECTORS: Record<MoveDirection, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

export interface SlideOptions {
  /** The way the new screen travels: `left` brings it in from the right edge. Default `left`. */
  direction?: MoveDirection;
  /** Seconds. Default 0.55. */
  duration?: number;
  /** The ease, by name. Default `power3.inOut`. */
  ease?: string;
  /** How dark the old screen gets under the new one (0 = it stays lit). Default 0.4. */
  shade?: number;
}

/** A transition over two frozen pictures, with the fallbacks every one of them shares. */
function moving(fallback: number, build: (tl: Timeline, f: Frozen, ctx: TransitionContext) => void): Transition {
  return async (ctx) => {
    if (reducedMotion()) return crossfade({ duration: fallback })(ctx);
    let frozen: Frozen;
    try {
      frozen = await freeze(ctx);
    } catch {
      // No snapshot on this renderer: a dip through black still makes the switch. (A swap that
      // itself failed is thrown again by the dip.)
      return throughVeil(ctx, { color: 0x000000, alpha: 1, in: fallback / 2, hold: 0, out: fallback / 2 });
    }
    try {
      const tl = tweens.timeline({ paused: true });
      build(tl, frozen, ctx);
      await playTimeline(tl, ctx.speed);
    } finally {
      frozen.release();
    }
  };
}

/** The new screen slides in over the old one, which stays put and dims under it. */
export function slide(opts: SlideOptions = {}): Transition {
  const duration = opts.duration ?? 0.55;
  const [dx, dy] = VECTORS[opts.direction ?? 'left'];
  return moving(Math.min(duration, 0.4), (tl, { layer, to }, ctx) => {
    // The old picture stays where it is; a shade between the two darkens it as it is covered.
    const shade = new Graphics().rect(0, 0, ctx.width, ctx.height).fill({ color: 0x000000 });
    shade.alpha = 0;
    layer.addChildAt(shade, layer.getChildIndex(to));
    to.position.set(-dx * ctx.width, -dy * ctx.height);
    tl.to(to, { x: 0, y: 0, duration, ease: opts.ease ?? 'power3.inOut' }, 0);
    tl.to(shade, { alpha: opts.shade ?? 0.4, duration, ease: 'none' }, 0);
  });
}

export interface PushOptions {
  /** The way both screens travel: `left` pushes the old one off the left edge. Default `left`. */
  direction?: MoveDirection;
  /** Seconds. Default 0.6. */
  duration?: number;
  /** The ease, by name. Default `power3.inOut`. */
  ease?: string;
}

/** The new screen pushes the old one off: both travel together, edge to edge. */
export function push(opts: PushOptions = {}): Transition {
  const duration = opts.duration ?? 0.6;
  const [dx, dy] = VECTORS[opts.direction ?? 'left'];
  return moving(Math.min(duration, 0.4), (tl, { from, to }, ctx) => {
    const ease = opts.ease ?? 'power3.inOut';
    to.position.set(-dx * ctx.width, -dy * ctx.height);
    tl.to(to, { x: 0, y: 0, duration, ease }, 0);
    tl.to(from, { x: dx * ctx.width, y: dy * ctx.height, duration, ease }, 0);
  });
}

export interface ZoomThroughOptions {
  /** `in` (default): the old screen rushes at the viewer. `out`: it falls away into the distance. */
  direction?: 'in' | 'out';
  /** How far the leaving screen scales (for `out`, the reciprocal is used). Default 2.4. */
  scale?: number;
  /** The point both screens scale around, as fractions of the screen. Default the centre. */
  origin?: { x: number; y: number };
  /** Seconds. Default 0.7. */
  duration?: number;
  /** The colour behind the two pictures while neither covers the screen. Default black. */
  color?: number;
}

/** Fly through the old screen into the new one: one scales past the viewer and fades, the other settles into place. */
export function zoomThrough(opts: ZoomThroughOptions = {}): Transition {
  const duration = opts.duration ?? 0.7;
  return moving(Math.min(duration, 0.4), (tl, { layer, from, to }, ctx) => {
    const inward = (opts.direction ?? 'in') === 'in';
    const big = Math.max(1.05, opts.scale ?? 2.4);
    const ox = (opts.origin?.x ?? 0.5) * ctx.width;
    const oy = (opts.origin?.y ?? 0.5) * ctx.height;
    const backing = new Graphics().rect(0, 0, ctx.width, ctx.height).fill({ color: opts.color ?? 0x000000 });
    layer.addChildAt(backing, 0);
    // Scale each picture around the origin: its pivot goes there, in the picture's own pixels.
    for (const s of [from, to]) {
      const kx = s.scale.x;
      const ky = s.scale.y;
      s.pivot.set(ox / kx, oy / ky);
      s.position.set(ox, oy);
    }
    const base = { x: from.scale.x, y: from.scale.y };
    const leave = inward ? big : 1 / big;
    const arrive = inward ? 1 / Math.sqrt(big) : Math.sqrt(big);
    // The leaver is on top and fades as it goes; the arriver grows (or shrinks) into place under it.
    layer.setChildIndex(from, layer.children.length - 1);
    to.scale.set(base.x * arrive, base.y * arrive);
    to.alpha = 0;
    tl.to(from.scale, { x: base.x * leave, y: base.y * leave, duration, ease: 'power2.in' }, 0);
    tl.to(from, { alpha: 0, duration: duration * 0.7, ease: 'power1.in' }, duration * 0.3);
    tl.to(to, { alpha: 1, duration: duration * 0.5, ease: 'none' }, duration * 0.15);
    tl.to(to.scale, { x: base.x, y: base.y, duration: duration * 0.85, ease: 'power3.out' }, duration * 0.15);
  });
}
