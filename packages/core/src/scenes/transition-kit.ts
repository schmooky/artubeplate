// What the transitions are built from (internal: not part of the public entry).
//
//   tween / wait / playTimeline   the tweener as promises
//   throughVeil                   a veil fades in, the swap happens behind it, the veil fades out
//   freeze                        both screens as two sprites over a hidden stage: the old one,
//                                 then (after the swap) the new one. What a transition that moves
//                                 whole screens animates, on any renderer.
//   bounded                       a promise that gives up after a while, so a Spine curtain whose
//                                 animation never ends cannot hold the game

import { Container, Graphics, Rectangle, Sprite, type Texture } from 'pixi.js';
import { tweens, type Timeline, type TweenVars } from '../motion/clock';
import type { TransitionContext } from './types';

export const tween = (target: object, vars: TweenVars): Promise<void> =>
  new Promise((resolve) => {
    tweens.to(target, { ...vars, onComplete: () => resolve() });
  });

export const wait = (seconds: number): Promise<void> => new Promise((resolve) => tweens.delayedCall(Math.max(0, seconds), () => resolve()));

/** Play a paused timeline at `1 / speed` and resolve when it ends (at once when it is empty). */
export function playTimeline(tl: Timeline, speed: number): Promise<void> {
  if (tl.duration() <= 0) {
    tl.progress(1).kill();
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    tl.eventCallback('onComplete', () => resolve());
    tl.timeScale(1 / speed).play(0);
  });
}

export interface VeilPass {
  color: number;
  /** How opaque the veil gets (1 = the screen is covered). */
  alpha: number;
  /** Seconds in, covered, out (at normal speed). */
  in: number;
  hold: number;
  out: number;
}

/** A veil fades over the screen, the swap happens behind it, the veil fades away. The very first
 *  scene has nothing to fade from: it starts covered. */
export async function throughVeil(ctx: TransitionContext, pass: VeilPass): Promise<void> {
  const veil = new Graphics().rect(0, 0, ctx.width, ctx.height).fill({ color: pass.color });
  veil.eventMode = 'static'; // swallow taps while it runs
  veil.alpha = ctx.from ? 0 : pass.alpha;
  ctx.overlay.addChild(veil);
  try {
    if (ctx.from) await tween(veil, { alpha: pass.alpha, duration: pass.in * ctx.speed, ease: 'power1.in' });
    await ctx.swap();
    const hold = pass.hold * ctx.speed;
    if (hold > 0) await wait(hold);
    await tween(veil, { alpha: 0, duration: pass.out * ctx.speed, ease: 'power1.out' });
  } finally {
    veil.destroy();
  }
}

/** Both screens, frozen. */
export interface Frozen {
  /** Over the stage, swallowing taps: add what the transition draws to it. Holds `from` and `to`. */
  readonly layer: Container;
  /** The old screen and the new one, each covering the screen from (0, 0). */
  readonly from: Sprite;
  readonly to: Sprite;
  /** Show the live stage again and free the two pictures. */
  release(): void;
}

/**
 * Snapshot the old screen, swap, snapshot the new one, hide the live stage and put both pictures
 * over it. Animation underneath is frozen until `release()`. Throws when the renderer cannot
 * snapshot (the caller falls back to a veil); nothing is left on stage then.
 */
export async function freeze(ctx: TransitionContext): Promise<Frozen> {
  const sprite = (texture: Texture): Sprite => {
    const s = new Sprite(texture);
    s.width = ctx.width;
    s.height = ctx.height;
    return s;
  };
  const before = ctx.snapshot();
  const layer = new Container({ label: 'transition' });
  layer.eventMode = 'static';
  layer.hitArea = new Rectangle(0, 0, ctx.width, ctx.height);
  // The old picture goes up before the swap, so a swap that takes a frame (a theme that loads
  // art) never shows the new scene early.
  const from = sprite(before);
  layer.addChild(from);
  ctx.overlay.addChild(layer);
  let after: Texture;
  try {
    await ctx.swap();
    after = ctx.snapshot();
  } catch (error) {
    layer.destroy({ children: true });
    before.destroy(true);
    throw error;
  }
  const to = sprite(after);
  layer.addChild(to);
  // The pictures cover the screen: skip drawing the live scenes underneath while they move.
  ctx.content.visible = false;
  return {
    layer,
    from,
    to,
    release() {
      ctx.content.visible = true;
      layer.destroy({ children: true });
      before.destroy(true);
      after.destroy(true);
    },
  };
}

/** `work`, or nothing after `seconds`: whichever comes first. A rejection counts as done. */
export function bounded(work: unknown, seconds: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = tweens.delayedCall(Math.max(0, seconds), () => resolve());
    const done = (): void => {
      timer.kill();
      resolve();
    };
    Promise.resolve(work).then(done, done);
  });
}
