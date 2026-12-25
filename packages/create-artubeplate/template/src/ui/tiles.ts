// The symbols as pictures, for the places outside the canvas that show them: the paytable in the
// menu and the intro's cards. Each is the same block the board draws, painted from ../theme on a
// 2D canvas, so the paytable shows the game's symbols and not a second set of them.
//
// The font must be loaded before the first tile is drawn (main.ts waits for it before the game starts).

import type { SlotConfig } from '@artubeplate/core/rules';
import { FONT, STROKE, css, lookOf } from '../theme';

const cache = new Map<string, string>();

/** Paint one symbol's block on a 2D canvas, `size` pixels square, its corner at `x`, `y`. */
export function paintTile(g: CanvasRenderingContext2D, id: string, x: number, y: number, size: number): void {
  const look = lookOf(id);
  const k = size / 170;
  g.fillStyle = css(look.block);
  g.fillRect(x, y, size, size);
  if (look.edge !== null) {
    const w = STROKE.block * k;
    g.strokeStyle = css(look.edge);
    g.lineWidth = w;
    g.strokeRect(x + w / 2, y + w / 2, size - w, size - w);
  }
  g.fillStyle = css(look.ink);
  g.font = `${look.weight} ${Math.round(size * look.size)}px ${FONT.stack}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  // Centre the character's own ink, not its line box: an asterisk sits high in its em.
  const m = g.measureText(look.glyph);
  g.fillText(look.glyph, x + (size + m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, y + (size + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
}

/** One symbol as a PNG data URL, `size` pixels square. */
export function tileOf(id: string, size = 256): string {
  const key = `${id}@${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return '';
  paintTile(g, id, 0, 0, size);
  const url = canvas.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

/** The math's slot config with the game's own symbols on it: the theme's character, name and picture. */
export function themedSlot(slot: SlotConfig): SlotConfig {
  return { ...slot, symbols: slot.symbols.map((s) => ({ ...s, name: lookOf(s.id).name, label: lookOf(s.id).glyph, image: tileOf(s.id) })) };
}
