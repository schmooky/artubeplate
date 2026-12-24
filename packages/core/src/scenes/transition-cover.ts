// A transition made of the game's own art: a display object covers the screen, the scenes swap
// behind it, and it leaves again. A painted panel that sweeps across, a logo plate, a pair of
// doors, a Spine curtain that closes and opens.
//
//   // An art piece sweeps in from the left and out to the right; the swap happens under it.
//   await director.go('bonus', { transition: cover({ view: Sprite.from('wipe-panel'), from: 'left', to: 'right' }) });
//
//   // A Spine curtain: `close` ends with the screen covered, `open` starts from there.
//   await director.go('bonus', { transition: spineCurtain({ spine: curtain, close: 'close', open: 'open', size: { width: 1920, height: 1080 } }) });
//
//   // Your own choreography on any object: resolve `close` when nothing shows through.
//   cover({ view: doors, fit: 'none', close: (v) => tweens.to(v.scale, { x: 1, duration: 0.4 }), open: (v) => tweens.to(v.scale, { x: 0, duration: 0.4 }) })
//
// The art is centred on the screen and scaled to cover it (`fit: 'cover'`), from its `size` or its
// own bounds. An object the game handed over is given back as it was found (taken off the stage,
// its position, scale, alpha and visibility restored); one made by a factory is destroyed.
//
// A `close` or `open` that never finishes (a Spine whose ticker stopped) is given up after
// `timeout` seconds: the swap happens anyway and the game goes on. Reduced motion gets a fade.

import { Container, Graphics, Rectangle } from 'pixi.js';
import { tweens } from '../motion/clock';
import { bounded, tween, wait } from './transition-kit';
import { crossfade, reducedMotion } from './transition-moves';
import type { Transition, TransitionContext } from './types';
import type { SpineLike } from '../spine/types';

/** Where the art comes from, or leaves to: an edge of the screen, or nowhere (`fade`). */
export type CoverSide = 'left' | 'right' | 'top' | 'bottom' | 'fade';

export interface CoverOptions {
  /** The piece that covers the screen: the game's own object, or a factory called once per transition. */
  view: Container | ((ctx: TransitionContext) => Container);
  /** The size the art was drawn for, in its own units, centred on its origin. Default: its local bounds. */
  size?: { width: number; height: number };
  /** `cover` (default) scales the art until it hides the whole screen; `none` leaves its scale alone. */
  fit?: 'cover' | 'none';
  /** The edge it enters from. Default `left`. */
  from?: CoverSide;
  /** The edge it leaves to. Default: the one opposite `from` (it keeps travelling). */
  to?: CoverSide;
  /** Seconds to cover the screen, to stay, and to leave. Defaults 0.45, 0.12, 0.45. */
  in?: number;
  hold?: number;
  out?: number;
  /** The eases, by name, for the way in and the way out. Defaults `power3.in` and `power3.out`. */
  easeIn?: string;
  easeOut?: string;
  /** Your own way to cover the screen instead of the sweep: resolve when nothing shows through. */
  close?: (view: Container, ctx: TransitionContext) => unknown;
  /** Your own way to uncover it: resolve when the art is gone. */
  open?: (view: Container, ctx: TransitionContext) => unknown;
  /** Destroy the art afterwards. Default: only when a factory made it. */
  destroy?: boolean;
  /** Seconds a custom `close` or `open` may take before the transition goes on without it. Default 6. */
  timeout?: number;
}

const OPPOSITE: Record<CoverSide, CoverSide> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top', fade: 'fade' };

/** Cover the screen with a display object, swap behind it, uncover. */
export function cover(opts: CoverOptions): Transition {
  return async (ctx) => {
    if (reducedMotion()) return crossfade()(ctx);
    const made = typeof opts.view === 'function';
    const view = typeof opts.view === 'function' ? opts.view(ctx) : opts.view;
    const found = { parent: view.parent, x: view.x, y: view.y, sx: view.scale.x, sy: view.scale.y, alpha: view.alpha, visible: view.visible };
    const layer = new Container({ label: 'transition-cover' });
    layer.eventMode = 'static'; // swallow taps while it runs
    layer.hitArea = new Rectangle(0, 0, ctx.width, ctx.height);
    layer.addChild(view);
    ctx.overlay.addChild(layer);
    view.visible = true;

    // Where the art covers the screen: its box centred on the screen, scaled to hide all of it.
    // Without a size and without fitting (a Spine that animates itself) the box is the origin:
    // the object's own (0, 0) goes to the middle of the screen.
    const wantsFit = (opts.fit ?? 'cover') === 'cover';
    const box = opts.size
      ? { x: -opts.size.width / 2, y: -opts.size.height / 2, width: opts.size.width, height: opts.size.height }
      : wantsFit
        ? view.getLocalBounds()
        : { x: 0, y: 0, width: 0, height: 0 };
    const fit = wantsFit && box.width > 0 && box.height > 0;
    // 2 % over: a hairline of the scene at an edge would give the swap away.
    const k = fit ? Math.max(ctx.width / box.width, ctx.height / box.height) * 1.02 : 1;
    if (fit) view.scale.set(k);
    const w = box.width * view.scale.x;
    const h = box.height * view.scale.y;
    const home = { x: ctx.width / 2 - (box.x + box.width / 2) * view.scale.x, y: ctx.height / 2 - (box.y + box.height / 2) * view.scale.y };
    // Fully off an edge: the art's far side just outside the screen.
    const off = (side: CoverSide): { x: number; y: number } => ({
      x: home.x + (side === 'left' ? -(ctx.width + w) / 2 : side === 'right' ? (ctx.width + w) / 2 : 0),
      y: home.y + (side === 'top' ? -(ctx.height + h) / 2 : side === 'bottom' ? (ctx.height + h) / 2 : 0),
    });
    const from = opts.from ?? 'left';
    const to = opts.to ?? OPPOSITE[from];
    const timeout = opts.timeout ?? 6;

    try {
      if (opts.close) await bounded(opts.close(view, ctx), timeout);
      else {
        const start = off(from);
        view.position.set(start.x, start.y);
        view.alpha = from === 'fade' ? 0 : 1;
        await tween(view, { x: home.x, y: home.y, alpha: 1, duration: (opts.in ?? 0.45) * ctx.speed, ease: opts.easeIn ?? 'power3.in' });
      }
      await ctx.swap();
      const hold = (opts.hold ?? 0.12) * ctx.speed;
      if (hold > 0) await wait(hold);
      if (opts.open) await bounded(opts.open(view, ctx), timeout);
      else {
        const end = off(to);
        await tween(view, { x: end.x, y: end.y, alpha: to === 'fade' ? 0 : 1, duration: (opts.out ?? 0.45) * ctx.speed, ease: opts.easeOut ?? 'power3.out' });
      }
    } finally {
      tweens.killTweensOf(view);
      if (!view.destroyed) {
        layer.removeChild(view);
        if (opts.destroy ?? made) view.destroy({ children: true });
        else {
          // The game's own object: hand it back as it was found.
          view.position.set(found.x, found.y);
          view.scale.set(found.sx, found.sy);
          view.alpha = found.alpha;
          view.visible = found.visible;
          if (found.parent && !found.parent.destroyed) found.parent.addChild(view);
        }
      }
      layer.destroy();
    }
  };
}

export interface SwipePanelOptions {
  /** The panel's colour. Default near-black. */
  color?: number;
  /** The colour of the two light bars on its leading and trailing edge. Default white. */
  accent?: number;
  /** How far the edges lean, as a fraction of the height (0 = upright). Default 0.18. */
  slant?: number;
}

/**
 * A code-drawn piece for `cover()`: a slanted panel with a light bar on each edge, sized for the
 * screen it will cross. The stand-in until the game has art of its own.
 */
export function swipePanel(opts: SwipePanelOptions = {}): (ctx: TransitionContext) => Container {
  return (ctx) => {
    const lean = (opts.slant ?? 0.18) * ctx.height;
    // Wide enough that the upright middle covers the screen while the slanted edges are outside it.
    const w = ctx.width + lean * 2 + 80;
    const h = ctx.height;
    const bar = Math.max(6, ctx.width * 0.012);
    const edge = (x: number): number[] => [x + lean, -h / 2, x + lean + bar, -h / 2, x - lean + bar, h / 2, x - lean, h / 2];
    const g = new Graphics()
      .poly([-w / 2 + lean, -h / 2, w / 2 + lean, -h / 2, w / 2 - lean, h / 2, -w / 2 - lean, h / 2])
      .fill({ color: opts.color ?? 0x0b0d11 })
      .poly(edge(-w / 2))
      .fill({ color: opts.accent ?? 0xffffff })
      .poly(edge(w / 2 - bar))
      .fill({ color: opts.accent ?? 0xffffff });
    const panel = new Container({ label: 'swipe-panel' });
    panel.addChild(g);
    return panel;
  };
}

/** A skeleton on the stage, as far as a curtain uses it. pixi-marrow's `MarrowSpine` fits. */
export type SpineCurtain = Container & Pick<SpineLike, 'play'>;

export interface SpineCurtainOptions {
  /** The curtain's skeleton, loaded by the game (`loadSpine`). It is not destroyed: use it again. */
  spine: SpineCurtain;
  /** The animation that covers the screen; its last frame hides everything. Default `close`. */
  close?: string;
  /** The animation that uncovers it, starting where `close` ended. Default `open`. */
  open?: string;
  /** The frame the curtain was animated in (centred on the skeleton's origin): it is scaled so
   *  this frame covers the screen. Default: the skeleton's scale is left alone. */
  size?: { width: number; height: number };
  /** Seconds to stay closed after the swap. Default 0.1. */
  hold?: number;
  /** Seconds an animation may take before the transition goes on without it. Default 6. */
  timeout?: number;
}

/**
 * A Spine curtain: play `close`, swap behind the covered screen, play `open`. The animations run
 * faster in turbo (`1 / ctx.speed`). Typed against the calls it makes, so no Spine runtime is
 * imported here and a fake skeleton tests it.
 */
export function spineCurtain(opts: SpineCurtainOptions): Transition {
  const play = (name: string, ctx: TransitionContext): Promise<unknown> => opts.spine.play(name, { loop: false, speed: 1 / ctx.speed }).finished;
  return cover({
    view: opts.spine,
    ...(opts.size ? { size: opts.size, fit: 'cover' as const } : { fit: 'none' as const }),
    hold: opts.hold ?? 0.1,
    ...(opts.timeout !== undefined ? { timeout: opts.timeout } : {}),
    destroy: false,
    close: (_view, ctx) => play(opts.close ?? 'close', ctx),
    open: (_view, ctx) => play(opts.open ?? 'open', ctx),
  });
}
