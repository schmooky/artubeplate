// The canvas menu's glyphs: the same pictures the HTML menu shows, as path data on a 24 grid.
//
// The skin (skin/icons.ts) ships its glyphs as CSS masks, which a canvas cannot use, so the
// shapes are written out here once more as paths that `SilkGraphics.svgPath` draws: a filled
// path, or a stroked one with round ends. A glyph costs no texture and no draw call of its own:
// it goes into the graphics that holds the text beside it.
//
// A game names a glyph (`icon: 'sound'`), passes its own path data, or passes a function that
// draws whatever it wants into the graphics.

import type { SilkGraphics } from 'pixi-silk';
import type { MenuGlyph, MenuIcon } from './model';

/** Stroke width of the line glyphs, in grid units, as the skin draws them. */
const LINE = 2.2;

/** A circle as path data, so one drawing routine covers every shape. */
const circle = (cx: number, cy: number, r: number): string => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;

const SPEAKER = 'M4 9.5h3.5L12 6v12l-4.5-3.5H4z';
const NOTE_STEM = 'M9 17.5V6l9.5-2v11.5';
const BOLT = 'M13 2.5L5 13.2h6L10 21.5l8.5-11H12.4z';

export const MENU_GLYPHS: Readonly<Record<string, MenuGlyph>> = {
  sound: {
    paths: [{ d: SPEAKER }, { d: 'M15.5 9a4.5 4.5 0 0 1 0 6', width: LINE }, { d: 'M18 6.5a8 8 0 0 1 0 11', width: LINE }],
  },
  'sound-off': { paths: [{ d: SPEAKER }, { d: 'M16 9.5l5 5M21 9.5l-5 5', width: LINE }] },
  music: { paths: [{ d: NOTE_STEM, width: LINE }, { d: circle(6.6, 17.6, 2.5) }, { d: circle(16.1, 15.6, 2.5) }] },
  'music-off': {
    paths: [{ d: NOTE_STEM, width: LINE }, { d: circle(6.6, 17.6, 2.5) }, { d: circle(16.1, 15.6, 2.5) }, { d: 'M4 4l16 16', width: LINE }],
  },
  turbo: { paths: [{ d: BOLT }] },
  'super-turbo': { paths: [{ d: 'M9.2 3L3.4 12h4.2l-1 7.5 6.6-9.6H8.9z' }, { d: 'M17.2 5l-4.5 7.2h3.3l-.8 6.8 5.4-8.3h-3.4z' }] },
  spacebar: { paths: [{ d: 'M3.9 7h16.2a2.4 2.4 0 0 1 2.4 2.4v5.2a2.4 2.4 0 0 1-2.4 2.4H3.9a2.4 2.4 0 0 1-2.4-2.4V9.4a2.4 2.4 0 0 1 2.4-2.4z', width: 1.8 }, { d: 'M7 11.2v2.3h10v-2.3', width: 1.8 }] },
  history: { paths: [{ d: 'M3.5 12a8.5 8.5 0 1 0 2.5-6', width: LINE }, { d: 'M3 3.5V7h3.5', width: LINE }, { d: 'M12 7.5V12l3 2', width: LINE }] },
  info: { paths: [{ d: circle(12, 12, 9), width: LINE }, { d: 'M12 11v6', width: LINE }, { d: circle(12, 7.6, 1.2) }] },
  home: { paths: [{ d: 'M4 11l8-7 8 7', width: LINE }, { d: 'M6 10v10h12V10', width: LINE }, { d: 'M10 20v-5h4v5', width: LINE }] },
  close: { paths: [{ d: 'M6 6l12 12M18 6L6 18', width: 2.6 }] },
  settings: {
    // Three sliders: the usual picture of a settings page, and readable at 20 pixels.
    paths: [
      { d: 'M4 7h7M15 7h5M4 12h3M11 12h9M4 17h9M17 17h3', width: LINE },
      { d: circle(13, 7, 2), width: LINE },
      { d: circle(9, 12, 2), width: LINE },
      { d: circle(15, 17, 2), width: LINE },
    ],
  },
  paytable: {
    // A table: a frame, a header line and two columns.
    paths: [{ d: 'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 5 4.5z', width: LINE }, { d: 'M3.5 9.5h17M3.5 14.5h17M10 9.5v10', width: LINE }],
  },
  rules: {
    // A page with lines of text.
    paths: [{ d: 'M7 3.5h7.5L18.5 7.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z', width: LINE }, { d: 'M9 11h6M9 14.5h6M9 7.5h3', width: LINE }],
  },
  support: { paths: [{ d: circle(12, 12, 9), width: LINE }, { d: 'M9.5 9.5a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.2 1-1.2 1.9', width: LINE }, { d: circle(12, 17, 1.2) }] },
  wallet: { paths: [{ d: 'M4 7.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 18V6.5A1.5 1.5 0 0 1 5.5 5H17', width: LINE }, { d: circle(16.5, 13.5, 1.3) }] },
  external: { paths: [{ d: 'M13.5 4.5H19.5V10.5M19 5l-8 8', width: LINE }, { d: 'M10 6.5H6A1.5 1.5 0 0 0 4.5 8V18A1.5 1.5 0 0 0 6 19.5H16A1.5 1.5 0 0 0 17.5 18V14', width: LINE }] },
  chevron: { paths: [{ d: 'M9 5.5l6.5 6.5L9 18.5', width: LINE }] },
  check: { paths: [{ d: 'M5 12.5l4.5 4.5L19 7.5', width: 2.6 }] },
  language: { paths: [{ d: circle(12, 12, 9), width: LINE }, { d: 'M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18', width: 1.8 }] },
};

/** Glyphs with a side: they point the other way in a right-to-left menu. */
const DIRECTIONAL = new Set(['chevron', 'external']);

/**
 * Draw a glyph centred on (cx, cy), `size` across. A name that is not a glyph draws nothing and
 * returns false, so a caller can fall back to text. `flip` mirrors it left to right, for the
 * glyphs that point somewhere in a right-to-left menu.
 */
export function drawMenuIcon(g: SilkGraphics, icon: MenuIcon, cx: number, cy: number, size: number, color: number, alpha = 1, flip = false): boolean {
  if (typeof icon === 'function') {
    icon(g, cx, cy, size, color, alpha);
    return true;
  }
  const glyph = typeof icon === 'string' ? MENU_GLYPHS[icon] : icon;
  if (!glyph) return false;
  const box = glyph.box ?? 24;
  const origin = glyph.origin ?? 0;
  const k = size / box;
  const mirrored = flip && typeof icon === 'string' && DIRECTIONAL.has(icon);
  g.save();
  g.translateTransform(cx, cy);
  g.scaleTransform(mirrored ? -k : k, k);
  g.translateTransform(-(origin + box / 2), -(origin + box / 2));
  for (const path of glyph.paths) {
    g.svgPath(path.d);
    if (path.width !== undefined) g.stroke({ width: path.width, color, alpha, cap: path.cap ?? 'round', join: 'round' });
    else g.fill({ color, alpha });
  }
  g.restore();
  return true;
}

/** True when the icon can be drawn: a painter, path data, or a known name. */
export const isMenuIcon = (icon: MenuIcon | undefined): icon is MenuIcon => icon !== undefined && (typeof icon !== 'string' || icon in MENU_GLYPHS);
