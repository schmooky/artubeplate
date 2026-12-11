// Painting the mirror's prims with pixi-silk. A group of prims (the bar itself, or one button)
// goes into one SilkGraphics: boxes as exact rounded shapes with their borders and shadows, texts
// as glyph shapes in the same mesh (`drawText`), glyphs as vector paths. One group is one draw.

import type { SilkGraphics } from 'pixi-silk';
import { drawText, measureText, type DrawTextStyle } from 'pixi-silk/text';
import { drawIcon } from './icons';
import type { BoxPrim, IconPrim, Prim, TextPrim } from './mirror';

export interface PaintTheme {
  /** Replaces every font family the DOM reports. Default: the DOM's own. */
  font?: string;
  /** Digits of equal width, so a counting number does not shake. Default true. */
  tabularNumbers: boolean;
  /** How much of a CSS shadow's blur radius becomes Silk blur. Default 0.5 (CSS blur is two sigmas). */
  shadowBlur: number;
}

const shape = (g: SilkGraphics, x: number, y: number, w: number, h: number, r: number): SilkGraphics =>
  r <= 0.01 ? g.rect(x, y, w, h) : Math.abs(w - h) < 0.01 && r >= w / 2 - 0.01 ? g.circle(x + w / 2, y + h / 2, w / 2) : g.roundRect(x, y, w, h, r);

export function paintBox(g: SilkGraphics, p: BoxPrim, theme: PaintTheme): void {
  const turn = Math.abs(p.rotation) > 1e-4;
  if (turn) g.save().translateTransform(p.x, p.y).rotateTransform(p.rotation);
  const x = (turn ? 0 : p.x) - p.width / 2;
  const y = (turn ? 0 : p.y) - p.height / 2;
  const { width: w, height: h, radius: r, alpha: a } = p;

  // Outer shadows lie under the box, the last one listed lowest.
  for (let i = p.shadows.length - 1; i >= 0; i--) {
    const s = p.shadows[i]!;
    if (s.inset) continue;
    const e = s.spread;
    shape(g, x + s.x - e, y + s.y - e, w + e * 2, h + e * 2, r > 0 ? r + e : 0).fill({ color: s.color, alpha: s.alpha * a, blur: s.blur * theme.shadowBlur });
  }
  if (p.fill) shape(g, x, y, w, h, r).fill({ color: p.fill.color, alpha: p.fill.alpha * a });
  // Inset shadows without blur are rings from the edge inward, the first one listed on top.
  for (let i = p.shadows.length - 1; i >= 0; i--) {
    const s = p.shadows[i]!;
    if (!s.inset || s.spread <= 0) continue;
    shape(g, x, y, w, h, r).stroke({ width: s.spread, color: s.color, alpha: s.alpha * a, alignment: 'inside' });
  }
  if (p.border) {
    const [t, rt, b, l] = p.border;
    const same = t && rt && b && l && t.width === rt.width && t.width === b.width && t.width === l.width && t.color === rt.color && t.color === b.color && t.color === l.color;
    if (same) shape(g, x, y, w, h, r).stroke({ width: t.width, color: t.color, alpha: t.alpha * a, alignment: 'inside' });
    else {
      if (t) g.rect(x, y, w, t.width).fill({ color: t.color, alpha: t.alpha * a });
      if (b) g.rect(x, y + h - b.width, w, b.width).fill({ color: b.color, alpha: b.alpha * a });
      if (l) g.rect(x, y, l.width, h).fill({ color: l.color, alpha: l.alpha * a });
      if (rt) g.rect(x + w - rt.width, y, rt.width, h).fill({ color: rt.color, alpha: rt.alpha * a });
    }
  }
  if (turn) g.restore();
}

export function paintText(g: SilkGraphics, p: TextPrim, theme: PaintTheme): void {
  const style: DrawTextStyle = {
    fontFamily: theme.font ?? p.fontFamily,
    fontSize: p.fontSize,
    fontWeight: p.fontWeight,
    letterSpacing: p.letterSpacing,
    tabularNumbers: theme.tabularNumbers,
    ...(p.direction ? { direction: p.direction } : {}),
    anchor: 0.5,
  };
  // Equal-width digits (and any font metrics that differ from the browser's) can run a line past
  // the box the HTML laid out for it, into its neighbour: squeeze it back to the browser's width.
  let squeeze = 1;
  if (p.width && p.width > 0) {
    const drawn = measureText(p.text, style).width;
    if (drawn > p.width * 1.02) squeeze = p.width / drawn;
  }
  const turn = Math.abs(p.rotation) > 1e-4;
  const local = turn || squeeze !== 1;
  if (local) {
    g.save().translateTransform(p.x, p.y);
    if (turn) g.rotateTransform(p.rotation);
    if (squeeze !== 1) g.scaleTransform(squeeze, 1);
  }
  drawText(g, p.text, local ? 0 : p.x, local ? 0 : p.y, style).fill({ color: p.fill.color, alpha: p.fill.alpha * p.alpha });
  if (local) g.restore();
}

/** False when the glyph is not in the vector table (the caller rasterises its mask instead). */
export function paintIcon(g: SilkGraphics, p: IconPrim): boolean {
  return drawIcon(g, p.name, p.x, p.y, p.size, p.fill.color, p.fill.alpha * p.alpha);
}

/** Paints `prims` into `g` in order. Returns the glyphs it could not draw as vectors. */
export function paintPrims(g: SilkGraphics, prims: readonly Prim[], theme: PaintTheme): IconPrim[] {
  const missing: IconPrim[] = [];
  for (const p of prims) {
    if (p.kind === 'box') paintBox(g, p, theme);
    else if (p.kind === 'text') paintText(g, p, theme);
    else if (!paintIcon(g, p)) missing.push(p);
  }
  return missing;
}
