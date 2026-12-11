// The HUD's glyphs as path data the Silk painter draws: the same shapes as the skin's SVG masks
// (skin/icons.ts), on the same 24-unit grid, so the canvas bar and the HTML bar wear one icon set.
// A glyph the table does not know is rasterised from the element's own CSS mask instead (see
// silk-hud.ts), so a game's custom icon shows either way; adding it here makes it a vector.

import type { SilkGraphics } from 'pixi-silk';
import { ICONS } from '../skin/icons';

export interface IconStroke {
  d: string;
  /** Stroke width in grid units. Absent means the path is filled. */
  width?: number;
  cap?: 'butt' | 'round';
}

export interface IconDef {
  /** Grid size (the SVG viewBox's side). Default 24. */
  box?: number;
  /** Offset of the grid's origin (the viewBox's min). Default 0. */
  origin?: number;
  paths: IconStroke[];
}

// ↻ and its arrow head, ⟳ with ▶: the skin's REDO / CYCLE / PLAY.
const REDO: IconStroke[] = [
  { d: 'M18.86 18.86A9.7 9.7 0 1 1 21.63 10.82', width: 2.2, cap: 'butt' },
  { d: 'M24.61 10.45L22.21 15.58L18.65 11.18Z' },
];
const CYCLE: IconStroke[] = [
  { d: 'M3.98 9.85A8.3 8.3 0 0 1 19.52 8.49', width: 2.1, cap: 'butt' },
  { d: 'M21.97 7.35L20.92 11.48L17.08 9.63Z' },
  { d: 'M20.02 14.15A8.3 8.3 0 0 1 4.48 15.51', width: 2.1, cap: 'butt' },
  { d: 'M2.03 16.65L3.08 12.52L6.92 14.37Z' },
];
const PLAY: IconStroke[] = [{ d: 'M10.2 9.2v5.6l4.7-2.8z' }, { d: 'M10.2 9.2v5.6l4.7-2.8z', width: 1.2 }];

export const HUD_ICONS: Record<string, IconDef> = {
  menu: { paths: [{ d: 'M0.5 2h23v4h-23zM0.5 10h23v4h-23zM0.5 18h23v4h-23z' }] },
  close: { paths: [{ d: 'M5.5 5.5l13 13M18.5 5.5l-13 13', width: 3.2 }] },
  'menu-close': { paths: [{ d: 'M5 5l14 14M19 5L5 19', width: 4.2 }] },
  spin: { box: 26, origin: -1, paths: REDO },
  stop: { paths: [{ d: 'M3.5 1h17a2.5 2.5 0 0 1 2.5 2.5v17a2.5 2.5 0 0 1 -2.5 2.5h-17a2.5 2.5 0 0 1 -2.5 -2.5v-17a2.5 2.5 0 0 1 2.5 -2.5z' }] },
  autoplay2: { paths: [...CYCLE, ...PLAY] },
  play: { paths: PLAY },
  'arrow-up': { paths: [{ d: 'M5 15.5l7-7 7 7', width: 3 }] },
  'arrow-down': { paths: [{ d: 'M5 8.5l7 7 7-7', width: 3 }] },
  plus: { paths: [{ d: 'M12 4v16M4 12h16', width: 4 }] },
  minus: { paths: [{ d: 'M4 12h16', width: 4 }] },
};

/**
 * Draws a glyph into `g`, centred on (cx, cy) and fitted into `size`. Returns false when the
 * table has no such glyph (nothing is drawn).
 */
export function drawIcon(g: SilkGraphics, name: string, cx: number, cy: number, size: number, color: number, alpha = 1): boolean {
  const def = HUD_ICONS[name];
  if (!def || size <= 0) return false;
  const box = def.box ?? 24;
  const origin = def.origin ?? 0;
  const k = size / box;
  g.save();
  // The transform maps grid units to pixels, so a stroke width in grid units scales with the glyph.
  g.translateTransform(cx - size / 2 - origin * k, cy - size / 2 - origin * k);
  g.scaleTransform(k, k);
  for (const p of def.paths) {
    g.svgPath(p.d);
    if (p.width === undefined) g.fill({ color, alpha });
    else g.stroke({ width: p.width, color, alpha, cap: p.cap ?? 'round', join: 'round' });
  }
  g.restore();
  return true;
}

const bare = (mask: string): string => {
  const url = mask.match(/url\((['"]?)(.*?)\1\)/)?.[2] ?? mask;
  try {
    return decodeURIComponent(url.replace(/\\(["'])/g, '$1'));
  } catch {
    return url;
  }
};
let byMask: Map<string, string> | null = null;

/**
 * Which glyph a computed `mask-image` is. The class name does not say: the skin puts another
 * mask on the same class per layout (the bet arrows are chevrons on desktop and plus / minus on a
 * phone), so the mask itself is looked up among the skin's glyphs. Null for a mask the skin does
 * not ship (a game's own icon): the painter rasterises that one.
 */
export function iconOfMask(mask: string): string | null {
  if (!byMask) {
    byMask = new Map();
    for (const [name, css] of Object.entries(ICONS)) byMask.set(bare(css), name);
  }
  return byMask.get(bare(mask)) ?? null;
}
