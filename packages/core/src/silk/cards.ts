// Card backs drawn with pixi-silk, for the intro's `card.back` (and anything else that takes a
// card painter). A `SilkGraphics` draws every shape as an exact distance field, so a back stays
// sharp at any card size, turn and device pixel ratio, and its shadow and glow are part of the
// same draw call: no filter pass, nothing to bake.
//
//   new IntroScene({ cards, card: { back: silkCardBack({ gradient: [0x23272f, 0x101216], glow: true }) } });
//
// A back is painted in three layers, back to front: the drop shadow (the shape, blurred and
// offset), the glow (the shape, blurred and added to what is under it), then the body (fill or
// gradient, inner shadows, stroke). The shape is a square rectangle with no shadow by default;
// `radius` rounds it, `shadow: true` lifts it, and `shape` swaps in any closed silk shape: a ticket
// with notched sides (`silkTicket`), a star, an SVG path.
//
// This is the one place in the core that imports pixi-silk: the scenes take painters and never
// know what drew them. pixi-silk renders on WebGL2 by default; a WebGPU app calls
// `enableWebGPU()` from `pixi-silk/webgpu` before its first intro.

import type { ColorSource } from 'pixi.js';
import { SilkGraphics, vertical, type FillStyle, type Gradient, type InnerShadow, type StopInput, type StrokeStyle } from 'pixi-silk';
import type { IntroCardPaint, IntroCardPainter } from '../scenes/intro-card';

export { guardSilkGlyphs, rebindSilkGlyphs, type SilkGlyphGuardTarget } from './glyph-guard';
export { prebakeGlyphs, type GlyphFont } from './prebake';

/** A drop shadow under the back: the shape again, blurred and moved. */
export interface SilkCardShadow {
  /** Default black. */
  color?: ColorSource;
  /** Default 0.45. */
  alpha?: number;
  /** Softness (a gaussian's standard deviation), design units. Default 14. */
  blur?: number;
  /** Offset, design units. Default 0, 10. */
  x?: number;
  y?: number;
  /** Grow the shadow before it is blurred. Default 0. */
  spread?: number;
}

/** A glow around the back: the shape again, blurred and (by default) added to what is under it. */
export interface SilkCardGlow {
  /** Default: the card's accent. */
  color?: ColorSource;
  /** Default 0.5. */
  alpha?: number;
  /** Default 26. */
  blur?: number;
  /** Default 2. */
  spread?: number;
  /** `add` blooms towards white over a dark page; `normal` for a light one. Default `add`. */
  blend?: 'normal' | 'add';
}

/**
 * The outline of a back: add ONE closed shape to `g` for a card of this size, with its top-left at
 * (0, 0). Do not paint it: the back paints it three times. Combine several with `g.boolean()`.
 */
export type SilkCardShape = (g: SilkGraphics, card: { width: number; height: number }) => unknown;

export interface SilkCardBackOptions {
  /** Corner radius, or `[topLeft, topRight, bottomRight, bottomLeft]`. Default 0: square. */
  radius?: number | number[];
  /** 0 for plain round corners, up to 1 for squircle ones (iOS uses about 0.6). Default 0.6. */
  smoothing?: number;
  /** Another outline than the rounded rectangle (then `radius` and `smoothing` are not used). */
  shape?: SilkCardShape;
  /** The body's colour. Default near-black (0x15181e). With a gradient it tints the gradient. */
  fill?: ColorSource;
  /** Default 0.97 (1 with a gradient). */
  fillAlpha?: number;
  /** A silk gradient, or colour stops from top to bottom, in place of the flat fill. */
  gradient?: Gradient | StopInput[];
  /** The outline: a silk stroke style, or `false` for none. Default a thin light line (width 2, white at 0.22). */
  stroke?: StrokeStyle | false;
  /** The drop shadow: on, off, or its settings. Default off. */
  shadow?: SilkCardShadow | boolean;
  /** A glow in the card's accent: on, off, or its settings. Default off. */
  glow?: SilkCardGlow | boolean;
  /** Shadows inside the body (a lit top edge, a darkened foot). */
  innerShadow?: InnerShadow | InnerShadow[];
}

const settings = <T extends object>(value: T | boolean | undefined, byDefault: boolean): T | null => (value === undefined ? (byDefault ? ({} as T) : null) : value === false ? null : value === true ? ({} as T) : value);

/**
 * A card back drawn with pixi-silk. Pass the look once, or a function of the card (its size,
 * index, accent, orientation) for backs that differ from card to card.
 */
export function silkCardBack(options: SilkCardBackOptions | ((card: IntroCardPaint) => SilkCardBackOptions) = {}): IntroCardPainter {
  return (card) => {
    const o = typeof options === 'function' ? options(card) : options;
    const box = { width: card.width, height: card.height };
    const outline: SilkCardShape = o.shape ?? ((g) => g.roundRect(0, 0, box.width, box.height, o.radius ?? 0, o.smoothing ?? 0.6));
    const g = new SilkGraphics({ label: 'silk-card-back' });

    const shadow = settings<SilkCardShadow>(o.shadow, false);
    if (shadow) {
      g.save().translateTransform(shadow.x ?? 0, shadow.y ?? 10);
      outline(g, box);
      g.fill({ color: shadow.color ?? 0x000000, alpha: shadow.alpha ?? 0.45, blur: shadow.blur ?? 14, spread: shadow.spread ?? 0 });
      g.restore();
    }
    const glow = settings<SilkCardGlow>(o.glow, false);
    if (glow) {
      outline(g, box);
      g.fill({ color: glow.color ?? card.accent, alpha: glow.alpha ?? 0.5, blur: glow.blur ?? 26, spread: glow.spread ?? 2, blend: glow.blend ?? 'add' });
    }

    const gradient = Array.isArray(o.gradient) ? vertical(o.gradient) : o.gradient;
    const body: FillStyle = { alpha: o.fillAlpha ?? (gradient ? 1 : 0.97) };
    if (gradient) body.gradient = gradient;
    // A colour beside a gradient tints it, so the default colour is for the flat fill only.
    if (o.fill !== undefined) body.color = o.fill;
    else if (!gradient) body.color = 0x15181e;
    if (o.innerShadow) body.innerShadow = o.innerShadow;
    outline(g, box);
    g.fill(body);
    // A stroke right after a fill follows the same shape.
    if (o.stroke !== false) g.stroke({ width: 2, ...(o.stroke ?? { color: 0xffffff, alpha: 0.22 }) });
    return g;
  };
}

/** The size a silk painter draws for: from (0, 0) to (width, height). */
export interface SilkCardSize {
  width: number;
  height: number;
}

/**
 * A card back you draw yourself on a `SilkGraphics`: `(g, size, card) => void`. `card` says which
 * card it is (its index, accent, slide, the page's theme). Returns a painter for `card.back`.
 *
 *   card: { back: silkPainter((g, { width, height }, card) => {
 *     g.roundRect(0, 0, width, height, 32, 0.6).fill({ gradient: vertical([0x2b2140, 0x0d0a14]) });
 *     g.roundRect(0, 0, width, height, 32, 0.6).stroke({ width: 3, color: card.accent });
 *   }) }
 */
export function silkPainter(draw: (g: SilkGraphics, size: SilkCardSize, card: IntroCardPaint) => void): IntroCardPainter {
  return (card) => {
    const g = new SilkGraphics({ label: 'silk-card-back' });
    draw(g, { width: card.width, height: card.height }, card);
    return g;
  };
}

export interface SilkTicketOptions {
  /** Corner radius. Default 0: square. */
  radius?: number;
  /** Radius of the half-round notch bitten out of each side. Default 22. */
  notch?: number;
  /** Where the notches sit down the card, 0 (top) to 1 (bottom). Default 0.5. */
  at?: number;
}

/** A ticket: a rectangle with a half-round notch in each side. Use it as a back's `shape`. */
export function silkTicket(options: SilkTicketOptions = {}): SilkCardShape {
  return (g, { width, height }) => {
    const y = height * (options.at ?? 0.5);
    const notch = options.notch ?? 22;
    return g.boolean(
      'subtract',
      (s) => s.roundRect(0, 0, width, height, options.radius ?? 0),
      (s) => s.circle(0, y, notch).circle(width, y, notch),
    );
  };
}
