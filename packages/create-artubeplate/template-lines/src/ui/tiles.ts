// The symbols as pictures, for the places outside the canvas that show them: the paytable in the
// menu and the buy card. Each is the block the board draws, painted from ../theme on a 2D canvas.
//
// The font must be loaded before the first tile is drawn (main.ts waits for it before the game starts).

import type { SlotConfig } from '@artubeplate/core/rules';
import { FONT, STROKE, css, lookOf } from '../theme';

const cache = new Map<string, string>();

/** One symbol as a PNG data URL, `size` pixels square. */
export function tileOf(id: string, size = 256): string {
  const key = `${id}@${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return '';
  const look = lookOf(id);
  g.fillStyle = css(look.block);
  g.fillRect(0, 0, size, size);
  if (look.edge !== null) {
    const w = (STROKE.block * size) / 170;
    g.strokeStyle = css(look.edge);
    g.lineWidth = w;
    g.strokeRect(w / 2, w / 2, size - w, size - w);
  }
  g.fillStyle = css(look.ink);
  g.font = `${FONT.weight.bold} ${Math.round(size * look.size)}px ${FONT.stack}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(look.text, size / 2, size / 2);
  const url = canvas.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

/** The math's slot config with the board's own blocks on it: what is written on each, and its picture. */
export function themedSlot(slot: SlotConfig): SlotConfig {
  return { ...slot, symbols: slot.symbols.map((s) => ({ ...s, label: lookOf(s.id).text, image: tileOf(s.id) })) };
}
