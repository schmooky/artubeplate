// What the built-in intro looks draw: the card backs (`framed`, `glass`, `minimal`), the light
// behind a card's picture, the name plate, the page's scrim and the pager. Plain Pixi `Graphics`
// with gradients, no filters and no extra library, so a card costs a handful of draw calls and
// looks the same on WebGL and WebGPU.
//
// Gradients are baked by Pixi on a 2D canvas. Where there is none (Node, jsdom) every gradient
// stands in as a flat colour, so a page still builds in tests and tools.

import { Container, DOMAdapter, FillGradient, Graphics } from 'pixi.js';
import { mixColor, type IntroLook, type IntroResolvedTheme } from './intro-theme';

let canGradient: boolean | undefined;

/** Pixi can bake a gradient here (it needs a 2D canvas). */
export function introGradients(): boolean {
  if (canGradient === undefined) {
    try {
      const jsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
      canGradient = !jsdom && !!DOMAdapter.get().createCanvas(1, 1).getContext('2d');
    } catch {
      canGradient = false;
    }
  }
  return canGradient;
}

/** A colour stop: where (0 to 1), the colour, its alpha (default 1). */
export type IntroColorStop = readonly [offset: number, color: number, alpha?: number];

const rgba = (c: number, a = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
const cache = new Map<string, FillGradient>();

/** A gradient over each shape's own box (cached: the same stops share one texture). Null where gradients cannot be made. */
export function introLinear(stops: readonly IntroColorStop[], from = { x: 0, y: 0 }, to = { x: 0, y: 1 }): FillGradient | null {
  if (!introGradients()) return null;
  const key = `l${from.x},${from.y},${to.x},${to.y}|${stops.join(';')}`;
  let g = cache.get(key);
  if (!g) {
    g = new FillGradient({ type: 'linear', start: from, end: to, colorStops: stops.map(([offset, c, a]) => ({ offset, color: rgba(c, a ?? 1) })), textureSpace: 'local' });
    cache.set(key, g);
  }
  return g;
}

/** A radial gradient over each shape's own box (an ellipse on a box that is not square). */
export function introRadial(stops: readonly IntroColorStop[], center = { x: 0.5, y: 0.5 }, radius = 0.5): FillGradient | null {
  if (!introGradients()) return null;
  const key = `r${center.x},${center.y},${radius}|${stops.join(';')}`;
  let g = cache.get(key);
  if (!g) {
    g = new FillGradient({ type: 'radial', center, innerRadius: 0, outerCenter: center, outerRadius: radius, colorStops: stops.map(([offset, c, a]) => ({ offset, color: rgba(c, a ?? 1) })), textureSpace: 'local' });
    cache.set(key, g);
  }
  return g;
}

/** Fill the current path with a gradient, or with `flat` where there is none. */
function paint(g: Graphics, gradient: FillGradient | null, flat: { color: number; alpha?: number }): Graphics {
  return gradient ? g.fill(gradient) : g.fill(flat);
}

/** Stroke the current path with a gradient, or with `flat`. */
function edge(g: Graphics, width: number, gradient: FillGradient | null, flat: { color: number; alpha?: number }): Graphics {
  return gradient ? g.stroke({ width, fill: gradient }) : g.stroke({ width, ...flat });
}

const lighten = (c: number, t: number): number => mixColor(c, 0xffffff, t);
const darken = (c: number, t: number): number => mixColor(c, 0x000000, t);

/** What a look's back is drawn for. */
export interface IntroLookCard {
  width: number;
  height: number;
  /** 1 in landscape, the portrait type scale upright: frame widths and radii grow with it. */
  k: number;
  theme: IntroResolvedTheme;
  /** The card's accent (the theme's, or the card's own). */
  accent: number;
}

/** A soft shadow under a rounded box: rings of low alpha, no filter. */
function shadow(g: Graphics, w: number, h: number, r: number, k: number, strength: number): void {
  for (let i = 5; i >= 1; i--) {
    const s = i * 5 * k;
    g.roundRect(-s, -s + 14 * k, w + s * 2, h + s * 2, r + s).fill({ color: 0x000000, alpha: 0.06 * strength });
  }
  g.roundRect(0, 6 * k, w, h, r).fill({ color: 0x000000, alpha: 0.3 * strength });
}

/**
 * The back of a card in one of the built-in looks, drawn from (0, 0) to (width, height). This is
 * what `back: 'look'` (the default) paints; a card class of your own may call it and draw over it.
 */
export function drawIntroLookBack(look: IntroLook, card: IntroLookCard): Graphics {
  const { width: w, height: h, k, theme } = card;
  const g = new Graphics({ label: `intro-back-${look}` });
  const r = Math.min(theme.radius * k, w / 2, h / 2);
  const c = theme.colors;
  const accent = card.accent;

  if (look === 'plate') {
    // A dark rect and a hard stroke inside its edge. The corners are the theme's (square by default).
    const sw = Math.max(0, theme.frame * k);
    if (r > 0) g.roundRect(0, 0, w, h, r).fill(c.back[0]);
    else g.rect(0, 0, w, h).fill(c.back[0]);
    if (sw > 0) {
      if (r > 0) g.roundRect(sw / 2, sw / 2, w - sw, h - sw, Math.max(0, r - sw / 2)).stroke({ width: sw, color: c.frame });
      else g.rect(sw / 2, sw / 2, w - sw, h - sw).stroke({ width: sw, color: c.frame });
    }
    return g;
  }

  if (look === 'glass') {
    shadow(g, w, h, r, k, 0.8);
    g.roundRect(0, 0, w, h, r);
    paint(g, introLinear([[0, c.back[0], 0.17], [0.5, c.back[1], 0.07], [1, c.back[1], 0.1]]), { color: c.back[0], alpha: 0.1 });
    g.roundRect(0, 0, w, h, r).fill({ color: accent, alpha: 0.05 });
    // The light catches the top of the pane.
    g.roundRect(0, 0, w, h, r);
    paint(g, introRadial([[0, 0xffffff, 0.16], [1, 0xffffff, 0]], { x: 0.5, y: 0 }, 0.7), { color: 0xffffff, alpha: 0.03 });
    g.roundRect(1, 1, w - 2, h - 2, r);
    edge(g, Math.max(1.5, theme.frame * k), introLinear([[0, c.frame, 0.75], [0.45, c.frame, 0.18], [1, c.frame, 0.38]]), { color: c.frame, alpha: 0.35 });
    return g;
  }

  if (look === 'minimal') {
    g.roundRect(0, 0, w, h, r);
    paint(g, introLinear([[0, c.back[0], 0.5], [1, c.back[1], 0.72]]), { color: c.back[1], alpha: 0.6 });
    g.roundRect(0.5, 0.5, w - 1, h - 1, r).stroke({ width: 1, color: 0xffffff, alpha: 0.08 });
    return g;
  }

  // framed: a metal frame in the accent, a deep back lit from the top, a bevel between them.
  const fw = Math.max(0, theme.frame * k);
  shadow(g, w, h, r, k, 1);
  g.roundRect(0, 0, w, h, r);
  const metal = c.frame;
  paint(g, introLinear([[0, lighten(metal, 0.55)], [0.16, metal], [0.5, darken(metal, 0.5)], [0.84, metal], [1, darken(metal, 0.55)]]), { color: metal });
  g.roundRect(0.75 * k, 0.75 * k, w - 1.5 * k, h - 1.5 * k, r);
  edge(g, 1.5 * k, introLinear([[0, 0xffffff, 0.7], [0.5, 0xffffff, 0.1], [1, 0xffffff, 0.25]]), { color: 0xffffff, alpha: 0.3 });
  const ir = Math.max(2, r - fw);
  const [iw, ih] = [w - fw * 2, h - fw * 2];
  g.roundRect(fw, fw, iw, ih, ir);
  paint(g, introLinear([[0, c.back[0]], [0.55, mixColor(c.back[0], c.back[1], 0.7)], [1, c.back[1]]]), { color: mixColor(c.back[0], c.back[1], 0.5) });
  // The picture's light, inside the back: never past its edge.
  g.roundRect(fw, fw, iw, ih, ir);
  paint(g, introRadial([[0, c.glow, 0.42], [0.45, c.glow, 0.12], [1, c.glow, 0]], { x: 0.5, y: 0.2 }, 0.62), { color: c.glow, alpha: 0.06 });
  // The bevel: a dark seam where the back meets the frame, then a rim of light from the top.
  g.roundRect(fw, fw, iw, ih, ir).stroke({ width: 2.5 * k, color: 0x000000, alpha: 0.6, alignment: 1 });
  g.roundRect(fw + 3 * k, fw + 3 * k, iw - 6 * k, ih - 6 * k, Math.max(2, ir - 3 * k));
  edge(g, 1.5 * k, introLinear([[0, 0xffffff, 0.42], [0.3, 0xffffff, 0.06], [1, 0xffffff, 0.03]]), { color: 0xffffff, alpha: 0.1 });
  return g;
}

/** The inside of a back (where light and shine may go): the frame's inner edge, or the whole card. */
export function introInnerBox(look: IntroLook, card: Pick<IntroLookCard, 'width' | 'height' | 'k' | 'theme'>): { x: number; y: number; width: number; height: number; radius: number } {
  const r = Math.min(card.theme.radius * card.k, card.width / 2, card.height / 2);
  const fw = look === 'framed' || look === 'plate' ? Math.max(0, card.theme.frame * card.k) : 0;
  return { x: fw, y: fw, width: card.width - fw * 2, height: card.height - fw * 2, radius: r > 0 ? Math.max(2, r - fw) : 0 };
}

/** Light rays around (0, 0): `count` wedges fading out to `radius`. Turn the Graphics to turn them. */
export function drawIntroRays(radius: number, color: number, count = 14, alpha = 0.22): Graphics {
  const g = new Graphics({ label: 'intro-rays' });
  const half = (Math.PI / count) * 0.42;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    g.moveTo(0, 0)
      .lineTo(Math.cos(a - half) * radius, Math.sin(a - half) * radius)
      .lineTo(Math.cos(a + half) * radius, Math.sin(a + half) * radius)
      .closePath();
  }
  paint(g, introRadial([[0, color, alpha], [0.35, color, alpha * 0.55], [1, color, 0]]), { color, alpha: alpha * 0.4 });
  return g;
}

/** A soft round light (a glow) of `radius` around (0, 0). */
export function drawIntroGlow(radius: number, color: number, alpha = 0.6, squash = 1): Graphics {
  const g = new Graphics({ label: 'intro-glow' });
  g.ellipse(0, 0, radius, radius * squash);
  paint(g, introRadial([[0, color, alpha], [0.4, color, alpha * 0.35], [1, color, 0]]), { color, alpha: alpha * 0.25 });
  return g;
}

/** A band of light to sweep over a card: tall, slanted, brightest in the middle. Its centre is (0, 0). */
export function drawIntroShine(width: number, height: number): Graphics {
  const g = new Graphics({ label: 'intro-shine' });
  const s = height * 0.35;
  g.poly([-width / 2 + s, -height / 2, width / 2 + s, -height / 2, width / 2 - s, height / 2, -width / 2 - s, height / 2]);
  paint(g, introLinear([[0, 0xffffff, 0], [0.5, 0xffffff, 0.16], [1, 0xffffff, 0]], { x: 0, y: 0 }, { x: 1, y: 0 }), { color: 0xffffff, alpha: 0.05 });
  return g;
}

/** The name plate behind a caption (`framed`): a dark band with a line of the accent above and below, fading at the ends. */
export function drawIntroPlate(x: number, y: number, width: number, height: number, accent: number, k: number): Graphics {
  const g = new Graphics({ label: 'intro-plate' });
  g.rect(x, y, width, height);
  paint(g, introLinear([[0, 0x000000, 0.5], [1, 0x000000, 0.28]]), { color: 0x000000, alpha: 0.4 });
  const line = introLinear([[0, accent, 0], [0.5, accent, 0.95], [1, accent, 0]], { x: 0, y: 0 }, { x: 1, y: 0 });
  const t = Math.max(1.5, 2 * k);
  g.rect(x, y, width, t);
  paint(g, line, { color: accent, alpha: 0.6 });
  g.rect(x, y + height - t, width, t);
  paint(g, line, { color: accent, alpha: 0.6 });
  // A small diamond on the lower line, the plate's clasp.
  const d = 7 * k;
  const cx = x + width / 2;
  const cy = y + height - t / 2;
  g.poly([cx, cy - d, cx + d, cy, cx, cy + d, cx - d, cy]).fill(lighten(accent, 0.25)).stroke({ width: 1.5 * k, color: darken(accent, 0.55) });
  return g;
}

/** A short bar in the accent under a caption (`plate`, `glass`, `minimal`). Centred on (cx, y). `square`: no round ends. */
export function drawIntroBar(cx: number, y: number, width: number, height: number, accent: number, square = false): Graphics {
  const g = new Graphics({ label: 'intro-bar' });
  return square ? g.rect(cx - width / 2, y, width, height).fill(accent) : g.roundRect(cx - width / 2, y, width, height, height / 2).fill(accent);
}

/** An emblem in place of a picture when a card has neither art nor a badge: a star in the accent. */
export function drawIntroEmblem(radius: number, accent: number): Graphics {
  const g = new Graphics({ label: 'intro-emblem' });
  const points: number[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.46;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    points.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.poly(points);
  paint(g, introLinear([[0, lighten(accent, 0.6)], [0.5, accent], [1, darken(accent, 0.35)]]), { color: accent });
  g.poly(points).stroke({ width: Math.max(2, radius * 0.06), color: darken(accent, 0.6), join: 'round' });
  return g;
}

/** Ornament lines either side of a caption: they fade outwards. `gap` is the room left for the words. */
export function drawIntroFlourish(gap: number, length: number, color: number, k: number): Graphics {
  const g = new Graphics({ label: 'intro-flourish' });
  const t = Math.max(1.5, 2 * k);
  const d = 5 * k;
  g.rect(-gap / 2 - length, -t / 2, length, t);
  paint(g, introLinear([[0, color, 0], [1, color, 0.9]], { x: 0, y: 0 }, { x: 1, y: 0 }), { color, alpha: 0.6 });
  g.rect(gap / 2, -t / 2, length, t);
  paint(g, introLinear([[0, color, 0.9], [1, color, 0]], { x: 0, y: 0 }, { x: 1, y: 0 }), { color, alpha: 0.6 });
  for (const x of [-gap / 2 - d * 1.6, gap / 2 + d * 1.6]) g.poly([x, -d, x + d, 0, x, d, x - d, 0]).fill(color);
  return g;
}

/** Darken the screen behind the page: more at the edges than in the middle, or evenly (`flat`). */
export function drawIntroScrim(g: Graphics, width: number, height: number, alpha: number, flat = false): Graphics {
  g.clear();
  if (alpha <= 0) return g;
  if (flat) return g.rect(0, 0, width, height).fill({ color: 0x000000, alpha });
  g.rect(0, 0, width, height).fill({ color: 0x000000, alpha: alpha * 0.45 });
  g.rect(0, 0, width, height);
  paint(g, introRadial([[0, 0x000000, 0], [0.55, 0x000000, alpha * 0.25], [1, 0x000000, alpha * 0.9]], { x: 0.5, y: 0.5 }, 0.75), { color: 0x000000, alpha: alpha * 0.25 });
  return g;
}

/** The pager: a mark per page, the current one longer and in the accent. Dots and a pill, or squares and a bar (`square`). Centred on (0, 0). */
export function drawIntroPager(g: Graphics, count: number, current: number, accent: number, square = false): Graphics {
  g.clear();
  if (count < 2) return g;
  const dot = 14;
  const lit = 44;
  const gap = 16;
  const total = lit + (count - 1) * dot + (count - 1) * gap;
  let x = -total / 2;
  for (let i = 0; i < count; i++) {
    const w = i === current ? lit : dot;
    const fill = i === current ? { color: accent } : { color: 0xffffff, alpha: 0.32 };
    if (square) g.rect(x, -dot / 2, w, dot).fill(fill);
    else g.roundRect(x, -dot / 2, w, dot, dot / 2).fill(fill);
    x += w + gap;
  }
  return g;
}

/** A container that keeps its children inside a rounded box (a mask of its own). */
export function introClip(box: { x: number; y: number; width: number; height: number; radius: number }, label = 'intro-clip'): Container {
  const clip = new Container({ label });
  const mask = new Graphics().roundRect(box.x, box.y, box.width, box.height, box.radius).fill(0xffffff);
  clip.addChild(mask);
  clip.mask = mask;
  return clip;
}
