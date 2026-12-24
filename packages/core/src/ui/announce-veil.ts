// The veil: "just have it dark". One full-screen sheet under an announcer that dims the game, so
// whatever is shown on top of it (a code-drawn big win, the animator's Spine file, a plain sprite)
// reads without the game having to be redrawn for it.
//
//   flat        one colour at one alpha over everything (the default: black at 0.72)
//   vignette    darker towards the edges, lighter in the middle: the eye goes to the announcer
//   spotlight   a lit circle around a point, dark everywhere else
//
// The shaped ones are a single pixi-silk radial gradient (no filter, no blur pass, no extra render
// target), so a veil costs one quad whatever its shape. The stage owns the veil's life: it fades
// it in before an announcer and out after it, and takes it away on every other way out (a skip,
// an announcer that throws, a destroy), so a dark screen is never left behind.

import { Container, Graphics, Rectangle } from 'pixi.js';
import { tweens, type Tween } from '../motion/clock';
import { SilkGraphics, radial } from 'pixi-silk';

export interface VeilOptions {
  /** The veil's colour. Default black. */
  color?: number;
  /** How dark it gets, 0..1. Default 0.72. */
  alpha?: number;
  /** Seconds to fade in before the announcer and out after it (at normal speed). Defaults 0.22 and 0.3. */
  fadeIn?: number;
  fadeOut?: number;
  /** `flat` (default), `vignette` (darker towards the edges) or `spotlight` (a lit circle, dark around it). */
  shape?: 'flat' | 'vignette' | 'spotlight';
  /** The middle of the vignette or the spotlight, as fractions of the screen. Default the centre. */
  center?: { x: number; y: number };
  /** The lit circle's radius (spotlight) or where the vignette is fully dark, as a fraction of the
   *  screen's shorter side. Defaults 0.42 (spotlight) and 1.1 (vignette). */
  radius?: number;
  /** How soft the spotlight's edge is, 0 (hard) to 1. Default 0.45. */
  softness?: number;
  /** How much of the veil's darkness the lit middle keeps, 0..1. Defaults 0.5 (vignette) and 0.12 (spotlight). */
  inner?: number;
  /** Swallow taps on the game under the veil while it is up. Default true. */
  blockInput?: boolean;
  /** Take the game's HUD away while the veil is up (the stage's `hud` hooks do it). Default false. */
  hideHud?: boolean;
}

export type VeilStyle = Required<Omit<VeilOptions, 'radius' | 'inner'>> & { radius: number | null; inner: number | null };

const DEFAULTS: VeilStyle = {
  color: 0x000000,
  alpha: 0.72,
  fadeIn: 0.22,
  fadeOut: 0.3,
  shape: 'flat',
  center: { x: 0.5, y: 0.5 },
  radius: null,
  softness: 0.45,
  inner: null,
  blockInput: true,
  hideHud: false,
};

/** `true` → the default veil, `false` / nothing → no veil, options → that veil. */
export function resolveVeil(veil: boolean | VeilOptions | undefined | null, base?: VeilOptions | null): VeilStyle | null {
  if (!veil) return null;
  return { ...DEFAULTS, ...base, ...(veil === true ? {} : veil) };
}

/** The sheet itself. `level` 0..1 is how far it is faded in; the stage drives it. */
export class Veil extends Container {
  private sheet: Container | null = null;
  private tween: Tween | null = null;
  private drawn = '';

  constructor() {
    super({ label: 'announcer-veil' });
    this.alpha = 0;
    this.visible = false;
  }

  /** Whether it is up (fading in or fully in). */
  get up(): boolean {
    return this.visible;
  }

  /** Draw it over `screen` in `style`. Cheap when nothing changed. */
  draw(screen: { x: number; y: number; width: number; height: number }, style: VeilStyle): void {
    const key = `${screen.x},${screen.y},${screen.width},${screen.height}|${style.color}|${style.alpha}|${style.shape}|${style.center.x},${style.center.y}|${style.radius}|${style.softness}|${style.inner}`;
    if (key === this.drawn) return;
    this.drawn = key;
    this.sheet?.destroy();
    const { x, y, width, height } = screen;
    this.hitArea = new Rectangle(x, y, width, height);
    if (style.shape === 'flat') {
      // A plain quad: no gradient to bake, and nothing of pixi-silk is needed for the common case.
      this.sheet = new Graphics().rect(x, y, width, height).fill({ color: style.color, alpha: style.alpha });
    } else {
      const side = Math.min(width, height);
      const spot = style.shape === 'spotlight';
      const radius = (style.radius ?? (spot ? 0.42 : 1.1)) * side;
      const inner = style.alpha * (style.inner ?? (spot ? 0.12 : 0.5));
      // The gradient runs to where the dark is full; outside it the last stop holds (`pad`).
      const reach = spot ? radius * (1 + Math.max(0, style.softness)) : radius;
      const lit = spot ? radius / reach : 0;
      const ramp = radial(
        [
          [0, style.color, inner],
          [Math.min(0.98, lit * (1 - Math.min(1, Math.max(0, style.softness)) * 0.5)), style.color, inner],
          [1, style.color, style.alpha],
        ],
        { units: 'local', center: [x + style.center.x * width, y + style.center.y * height], radius: reach, easing: 'smooth' },
      );
      this.sheet = new SilkGraphics().rect(x, y, width, height).fill(ramp);
    }
    this.addChild(this.sheet);
  }

  /** Fade to `level` (0 or 1) in `seconds`; resolves when there (at once when it already is). */
  fadeTo(level: number, seconds: number): Promise<void> {
    this.tween?.kill();
    this.tween = null;
    if (level > 0) this.visible = true;
    if (seconds <= 0 || this.alpha === level) {
      this.snap(level);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const done = (): void => {
        this.tween = null;
        this.snap(level);
        resolve();
      };
      // An interrupted fade (another `fadeTo`, a `snap`) resolves too: nobody waits on a dead tween.
      this.tween = tweens.to(this, { alpha: level, duration: seconds, ease: level > 0 ? 'power1.out' : 'power1.in', onComplete: done, onInterrupt: resolve });
    });
  }

  /** Jump to `level` now. */
  snap(level: number): void {
    const t = this.tween;
    this.tween = null;
    t?.kill();
    if (this.destroyed) return;
    this.alpha = level;
    this.visible = level > 0;
  }

  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    this.tween?.kill();
    this.tween = null;
    super.destroy(options ?? { children: true });
  }
}
