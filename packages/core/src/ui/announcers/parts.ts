// What the code-drawn announcers are made of: pixi-silk shapes and SDF type, no filters, no
// textures to load. Each part is one mesh, so a whole big win is a handful of draw calls.
//
//   type      a title and an amount with a colour ramp, an outline and a soft shadow
//   shade     a soft dark patch behind the type, so it reads over any game
//   halo      a blurred pool of light
//   rays      a fan of light wedges that fades out towards its tips (it turns slowly)
//   ring      a thin circle that expands and fades: the flash of a slam
//   sparks    a pool of little stars thrown out from the middle
//
// The motion helpers add tweens to a timeline the stage plays, so a skip can put every one of
// them on its last frame. A tween placed later in a timeline must not show its starting values
// before its time (GSAP renders a `fromTo` at once unless told otherwise), so every helper here
// waits for its turn; only `slam(…, eager)` hides its target from the first frame, for entrances.

import { Container } from 'pixi.js';
import { SilkGraphics, radial, vertical } from 'pixi-silk';
import { SilkText } from 'pixi-silk/text';
import { gsap } from 'gsap';
import type { TierPlan } from '../announce-tiers';
import type { ResolvedTheme } from './theme';

/** A ramp top to bottom, or the flat colour when there is only one. */
const paint = (colors: readonly number[]) => (colors.length > 1 ? vertical([...colors]) : (colors[0] ?? 0xffffff));

export interface TypeOptions {
  size: number;
  colors: readonly number[];
  /** Keep the line within this width (the font shrinks to fit). */
  maxWidth?: number;
  letterSpacing?: number;
  /** Digits of one width, so a count does not jitter. */
  tabular?: boolean;
  /** Outline width as a fraction of the size. Default 0.055. */
  outline?: number;
  weight?: string | number;
}

/** A line of type centred on its origin. The outline and the shadow stay inside the SDF's reach (0.2 em). */
export function type(text: string, theme: ResolvedTheme, o: TypeOptions): SilkText {
  const outline = o.outline ?? 0.055;
  return new SilkText({
    text,
    anchor: 0.5,
    fontFamily: theme.fontFamily,
    fontWeight: o.weight ?? theme.fontWeight,
    fontSize: o.size,
    fill: paint(o.colors),
    letterSpacing: o.letterSpacing ?? 0,
    tabularNumbers: o.tabular ?? false,
    outline: outline > 0 ? { width: o.size * outline, color: theme.outline } : null,
    shadow: { color: theme.outline, alpha: 0.6, blur: o.size * 0.07, offsetY: o.size * 0.045 },
    ...(o.maxWidth ? { maxWidth: o.maxWidth, shrinkToFit: true, ellipsis: null } : {}),
  });
}

/** Give a line of type another ramp (a title re-skinned for its tier). */
export function recolor(text: SilkText, colors: readonly number[]): void {
  text.fill = paint(colors);
}

/** A soft dark patch: full in the middle, gone at its edge. */
export function shade(color: number, rx: number, ry: number, alpha = 0.72): SilkGraphics {
  const g = new SilkGraphics();
  // A radial ramp is a circle: drawn round and squashed, it reaches zero all the way around the oval.
  g.circle(0, 0, rx).fill(
    radial(
      [
        [0, color, alpha],
        [0.5, color, alpha * 0.7],
        [1, color, 0],
      ],
      { units: 'local', center: [0, 0], radius: rx, easing: 'smooth' },
    ),
  );
  g.scale.y = ry / rx;
  return g;
}

/** Draw a blurred pool of light into `g` (cleared first, so a tier can re-colour it). */
export function drawHalo(g: SilkGraphics, color: number, rx: number, ry: number, theme: ResolvedTheme, alpha = 0.5): SilkGraphics {
  g.clear();
  g.ellipse(0, 0, rx, ry).fill({ color, alpha, blur: Math.min(rx, ry) * 0.6, blend: theme.light });
  g.ellipse(0, 0, rx * 0.5, ry * 0.42).fill({ color: 0xffffff, alpha: alpha * 0.35, blur: Math.min(rx, ry) * 0.4, blend: theme.light });
  return g;
}

/** Draw a fan of `count` light wedges into `g`: bright at the hub, gone at `radius`. Every other wedge is wider. */
export function drawRays(g: SilkGraphics, color: number, radius: number, theme: ResolvedTheme, count = 14, alpha = 0.42): SilkGraphics {
  g.clear();
  // One ramp in the graphics' own units, shared by every wedge: they fade at the same distance.
  const ramp = radial(
    [
      [0, color, alpha],
      [0.3, color, alpha * 0.55],
      [1, color, 0],
    ],
    { units: 'local', center: [0, 0], radius },
  );
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i++) {
    const half = step * (i % 2 ? 0.16 : 0.27);
    const a = i * step;
    g.sector(0, 0, radius, a - half, a + half).fill({ gradient: ramp, blend: theme.light });
  }
  return g;
}

/** A thin circle for a flash: scale it up and fade it out. */
export function ring(color: number, radius: number, theme: ResolvedTheme, width = 10): SilkGraphics {
  const g = new SilkGraphics();
  g.circle(0, 0, radius).stroke({ color, width, alpha: 0.9, blend: theme.light });
  g.alpha = 0;
  return g;
}

/** A hairline that fades out at both ends. */
export function rule(color: number, width: number, thickness = 3): SilkGraphics {
  const g = new SilkGraphics();
  g.pill(-width / 2, -thickness / 2, width, thickness).fill(
    radial(
      [
        [0, color, 1],
        [0.6, color, 0.7],
        [1, color, 0],
      ],
      { units: 'local', center: [0, 0], radius: width / 2 },
    ),
  );
  return g;
}

/** A pool of little four-point stars, thrown out from the middle on demand. */
export class Sparks extends Container {
  private readonly stars: SilkGraphics[] = [];

  constructor(count: number, color: number, theme: ResolvedTheme, size = 16) {
    super({ label: 'sparks' });
    for (let i = 0; i < count; i++) {
      const r = size * (0.55 + (i % 4) * 0.22);
      const star = new SilkGraphics();
      star.star(0, 0, 4, r, r * 0.3).fill({ color: 0xffffff, alpha: 0.95, blend: theme.light });
      star.circle(0, 0, r * 0.9).fill({ color, alpha: 0.35, blur: r * 0.8, blend: theme.light });
      star.alpha = 0;
      this.stars.push(star);
      this.addChild(star);
    }
  }

  /** Add a burst to `tl` at `at`: every star flies out to about `reach`, spinning, and burns out. */
  burst(tl: gsap.core.Timeline, at: number, reach: number, squash = 0.7, seconds = 0.9): void {
    const n = this.stars.length;
    this.stars.forEach((star, i) => {
      // Spread around the circle with a little disorder; the golden angle keeps neighbours apart.
      const angle = i * 2.39996 + (i % 3) * 0.21;
      const far = reach * (0.55 + ((i * 7) % 10) / 10 * 0.6);
      const life = seconds * (0.7 + ((i * 3) % 5) * 0.075);
      tl.fromTo(star, { x: 0, y: 0, alpha: 1, rotation: 0 }, { x: Math.cos(angle) * far, y: Math.sin(angle) * far * squash, rotation: (i % 2 ? 1 : -1) * 2.5, duration: life, ease: 'power3.out', immediateRender: false }, at + (i / n) * 0.08);
      tl.fromTo(star.scale, { x: 0.2, y: 0.2 }, { x: 1.25, y: 1.25, duration: life * 0.35, ease: 'power2.out', immediateRender: false }, at + (i / n) * 0.08);
      tl.to(star, { alpha: 0, duration: life * 0.5, ease: 'power1.in' }, at + (i / n) * 0.08 + life * 0.5);
      tl.to(star.scale, { x: 0, y: 0, duration: life * 0.5, ease: 'power1.in' }, at + (i / n) * 0.08 + life * 0.5);
    });
  }
}

/** Slam a thing in on `tl` at `at`: from big and transparent onto its place, with a little overshoot.
 *  `eager` hides it from the first frame of the timeline (an entrance); otherwise it stays as it is until `at`. */
export function slam(tl: gsap.core.Timeline, target: Container, at: number, from = 2.4, seconds = 0.34, eager = false): void {
  tl.fromTo(target.scale, { x: from, y: from }, { x: 1, y: 1, duration: seconds, ease: 'back.out(2.2)', immediateRender: eager }, at);
  tl.fromTo(target, { alpha: 0 }, { alpha: 1, duration: seconds * 0.45, ease: 'none', immediateRender: eager }, at);
}

/** A quick swell and back: the amount ticking over a tier, a counter changing. */
export function punch(tl: gsap.core.Timeline, target: Container, at: number, to = 1.16, seconds = 0.3): void {
  tl.fromTo(target.scale, { x: 1, y: 1 }, { x: to, y: to, duration: seconds * 0.35, ease: 'power2.out', immediateRender: false }, at);
  tl.to(target.scale, { x: 1, y: 1, duration: seconds * 0.65, ease: 'power2.inOut' }, at + seconds * 0.35);
}

/** A flash ring: it opens out from `from` to `to` (scales of its drawn radius) and fades. */
export function flash(tl: gsap.core.Timeline, target: Container, at: number, from = 0.3, to = 2.2, seconds = 0.6): void {
  tl.fromTo(target.scale, { x: from, y: from }, { x: to, y: to, duration: seconds, ease: 'power2.out', immediateRender: false }, at);
  tl.fromTo(target, { alpha: 0.9 }, { alpha: 0, duration: seconds, ease: 'power1.out', immediateRender: false }, at);
}

/**
 * A timeline for decoration that plays beside a phase (sparks flying, a ring fading): it starts
 * now, runs at the announcement's speed, and does not hold the stage up the way a tween in the
 * phase's own timeline would. It goes into `bag`, which the announcer kills in `dispose`.
 */
export function aside(speed: number, bag: gsap.core.Animation[], delay = 0): gsap.core.Timeline {
  const pace = Math.max(0.01, speed);
  // The delay is in real time, so it shrinks with the speed like everything inside the timeline.
  const tl = gsap.timeline({ delay: delay * pace });
  tl.timeScale(1 / pace);
  bag.push(tl);
  return tl;
}

/** Fade and move a thing in from `dy` below (negative: above) its place, from the first frame. */
export function rise(tl: gsap.core.Timeline, target: Container, at: number, dy = 50, seconds = 0.36): void {
  const y = target.y;
  tl.fromTo(target, { alpha: 0, y: y + dy }, { alpha: 1, y, duration: seconds, ease: 'power3.out' }, at);
}

/**
 * The count-up of a plan on `tl`, from `at`: `write` gets the running value, `enter(tier, at)`
 * is called while building, once per tier above the first, with the time the count reaches it
 * (add that tier's motion there). Returns the time the count ends.
 */
export function climb(tl: gsap.core.Timeline, plan: TierPlan, at: number, write: (value: number) => void, enter: (tier: number, at: number) => void): number {
  const state = { value: plan.legs[0]?.from ?? 0 };
  let t = at;
  for (const leg of plan.legs) {
    if (leg.tier > 0) enter(leg.tier, t);
    // `to`, not `fromTo`: the legs follow one another, and a `fromTo` would write its start at once.
    tl.to(state, { value: leg.to, duration: leg.seconds, ease: leg.ease, onUpdate: () => write(state.value) }, t);
    t += leg.seconds;
  }
  return t;
}
