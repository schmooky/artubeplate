import { upper } from '../i18n';
// Reading computed CSS values into numbers the Silk painter can use. Pure functions, no DOM: the
// mirror hands them the strings `getComputedStyle` returns, the tests hand them literals.
//
// Only the subset the HUD's skin uses is understood: flat colours, corner radii, uniform or
// per-side borders, box shadows (outer with blur, inset rings), 2D transforms, text-transform.
// Gradients and images are not: an element that needs them stays HTML (`data-silk-keep`).

export interface Rgba {
  /** `0xRRGGBB`. */
  color: number;
  /** 0..1. */
  alpha: number;
}

const clamp255 = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));

/** `rgb(…)`, `rgba(…)`, `color(srgb …)`, `#hex`, `transparent`. Null when it paints nothing. */
export function parseColor(css: string | null | undefined): Rgba | null {
  if (!css) return null;
  const s = css.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none') return null;
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const n = Number.parseInt(full.slice(0, 6), 16);
    if (Number.isNaN(n)) return null;
    const alpha = full.length >= 8 ? Number.parseInt(full.slice(6, 8), 16) / 255 : 1;
    return alpha > 0 ? { color: n, alpha } : null;
  }
  const m = s.match(/^(rgba?|color)\(([^)]+)\)$/);
  if (!m) return null;
  const srgb = m[1] === 'color';
  const parts = m[2]!
    .replace(/^srgb\s+/, '')
    .split(/[\s,/]+/)
    .filter(Boolean);
  if (parts.length < 3) return null;
  const channel = (p: string): number => (p.endsWith('%') ? (Number.parseFloat(p) / 100) * 255 : srgb ? Number.parseFloat(p) * 255 : Number.parseFloat(p));
  const [r, g, b] = [channel(parts[0]!), channel(parts[1]!), channel(parts[2]!)];
  const a = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? Number.parseFloat(parts[3]) / 100 : Number.parseFloat(parts[3]);
  if (![r, g, b, a].every(Number.isFinite) || a <= 0) return null;
  return { color: (clamp255(r) << 16) | (clamp255(g) << 8) | clamp255(b), alpha: Math.min(1, a) };
}

export interface Shadow extends Rgba {
  x: number;
  y: number;
  blur: number;
  spread: number;
  inset: boolean;
}

/** Splits on the commas that are not inside parentheses. */
export function splitTopLevel(css: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(css.slice(from, i));
      from = i + 1;
    }
  }
  out.push(css.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** A computed `box-shadow`: `rgba(0, 0, 0, 0.3) 0px 3px 5px 3px, rgb(…) 0px 0px 0px 3px inset`. */
export function parseShadows(css: string | null | undefined): Shadow[] {
  if (!css || css === 'none') return [];
  const out: Shadow[] = [];
  for (const part of splitTopLevel(css)) {
    const colorText = part.match(/(rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]{3,8})/i)?.[0];
    const rgba = parseColor(colorText);
    if (!rgba) continue;
    const rest = part.replace(colorText!, ' ');
    const nums = (rest.match(/-?\d*\.?\d+(?=px|\s|$)/g) ?? []).map(Number);
    out.push({ ...rgba, x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0, spread: nums[3] ?? 0, inset: /\binset\b/.test(rest) });
  }
  return out;
}

/** A computed corner radius (`3px`, `50%`, `12px 4px`) for a box of that size, capped at half the box. */
export function parseRadius(css: string | null | undefined, width: number, height: number): number {
  if (!css) return 0;
  const first = css.trim().split(/\s+/)[0] ?? '';
  const n = Number.parseFloat(first);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const px = first.endsWith('%') ? (n / 100) * Math.min(width, height) : n;
  return Math.max(0, Math.min(px, width / 2, height / 2));
}

/** The linear part of a 2D transform: `[a, b, c, d]` of `matrix(a, b, c, d, tx, ty)`. */
export type Linear = readonly [number, number, number, number];
export const IDENTITY: Linear = [1, 0, 0, 1];

/** A computed `transform` (`none`, `matrix(…)`, `matrix3d(…)`): its linear part. */
export function parseMatrix(css: string | null | undefined): Linear {
  if (!css || css === 'none') return IDENTITY;
  const m = css.match(/^matrix(3d)?\(([^)]+)\)$/);
  if (!m) return IDENTITY;
  const v = m[2]!.split(',').map((x) => Number.parseFloat(x));
  if (m[1]) return v.length >= 6 ? [v[0]!, v[1]!, v[4]!, v[5]!] : IDENTITY;
  return v.length >= 4 ? [v[0]!, v[1]!, v[2]!, v[3]!] : IDENTITY;
}

/** `parent × child`, linear parts only (a child's transform applies inside its parent's). */
export function mulLinear(p: Linear, c: Linear): Linear {
  if (p === IDENTITY) return c;
  if (c === IDENTITY) return p;
  return [p[0] * c[0] + p[2] * c[1], p[1] * c[0] + p[3] * c[1], p[0] * c[2] + p[2] * c[3], p[1] * c[2] + p[3] * c[3]];
}

/** Rotation in radians (CSS direction: clockwise positive, as in Pixi). */
export const rotationOf = (m: Linear): number => (m === IDENTITY ? 0 : Math.atan2(m[1], m[0]));
/** Uniform scale (the x axis' length). */
export const scaleOf = (m: Linear): number => (m === IDENTITY ? 1 : Math.hypot(m[0], m[1]));

/** Rotates a point about a centre by `angle` radians. */
export function rotateAbout(x: number, y: number, cx: number, cy: number, angle: number): { x: number; y: number } {
  if (!angle) return { x, y };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

export function applyTextTransform(text: string, transform: string | null | undefined): string {
  switch (transform) {
    case 'uppercase':
      return upper(text);
    case 'lowercase':
      return text.toLowerCase();
    case 'capitalize':
      return text.replace(/(^|\s)(\S)/g, (_, space: string, ch: string) => space + upper(ch));
    default:
      return text;
  }
}

/** The glyph an element wears: `icon-spin` in its class list gives `spin`. */
export function iconNameOf(className: string | null | undefined): string | null {
  const m = className?.match(/(?:^|\s)icon-([a-z0-9-]+)/);
  return m ? m[1]! : null;
}

/** A word of a text node and where it sits, in layout space (its owner's rotation undone). */
export interface WordBox {
  text: string;
  /** Centre. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextLine {
  text: string;
  x: number;
  y: number;
  /** From the first word's left edge to the last one's right edge, as the browser laid it out. */
  width: number;
}

/**
 * Groups the words of one text node into the lines the browser laid them out on: words whose
 * centres sit within half a line of each other share a line. `exact` says the word boxes are
 * true boxes (no rotation): the line's centre is then the middle of its extent. Under a rotation
 * the boxes are bounding boxes of tilted words, so the centre is the middle of the outermost
 * words' centres (exact for one word a line, close otherwise).
 *
 * A line's text keeps the words in the order the node holds them, not the order they stand in on
 * screen: the painter's bidi shaper then lays out Arabic or Hebrew the way the browser did.
 * Sorting by x would hand it the words of a right-to-left line backwards.
 */
export function linesOf(words: readonly WordBox[], fontSize: number, exact: boolean): TextLine[] {
  const lines: WordBox[][] = [];
  for (const w of words) {
    const line = lines.find((l) => Math.abs(l[0]!.y - w.y) < Math.max(2, fontSize * 0.5));
    if (line) line.push(w);
    else lines.push([w]);
  }
  return lines.map((l) => {
    let first = l[0]!;
    let last = l[0]!;
    for (const w of l) {
      if (w.x < first.x) first = w;
      if (w.x > last.x) last = w;
    }
    const x = exact ? (first.x - first.width / 2 + last.x + last.width / 2) / 2 : (first.x + last.x) / 2;
    const y = l.reduce((sum, w) => sum + w.y, 0) / l.length;
    const width = last.x + last.width / 2 - (first.x - first.width / 2);
    return { text: l.map((w) => w.text).join(' '), x, y, width };
  });
}
