// The backdrop: two tones and two hairlines, no picture. The ground fills the canvas and a band
// in the second tone lies behind the board (across the screen in the column, down it in the wide
// layout). `image()` is the same picture as an SVG, for the sides of a portrait game on a wide
// window (docs/PORTRAIT.md): the band runs on past the column's edge.
//
// Real art goes here later: draw it to cover the canvas and hand its URL to `image()`'s caller.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { INK, STROKE, css } from '../theme';
import type { Mode } from './Trail';

const TONES: Record<Mode, { ground: number; band: number; rule: number }> = {
  base: { ground: INK.ground, band: INK.bed, rule: INK.rule },
  free: { ground: 0x10080d, band: INK.plum, rule: 0x5a1c3e },
};

export class Backdrop extends Container {
  private readonly g = new SilkGraphics();
  private mode: Mode = 'base';
  private w = 0;
  private h = 0;
  /** The band, as shares of the canvas: from..to down the screen, or across it when `upright` is false. */
  private from = 0;
  private to = 0;
  private upright = true;

  constructor() {
    super({ label: 'backdrop' });
    this.addChild(this.g);
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.paint();
  }

  /** Cover a canvas of `w` × `h` CSS pixels, the band from `from` to `to` (pixels along its axis). */
  draw(w: number, h: number, from: number, to: number, upright: boolean): void {
    this.w = w;
    this.h = h;
    this.upright = upright;
    const length = Math.max(1, upright ? h : w);
    this.from = from / length;
    this.to = to / length;
    this.paint();
  }

  /** The same picture as an image URL: it stretches to whatever it covers. */
  image(): string {
    const t = TONES[this.mode];
    const a = (this.from * 100).toFixed(2);
    const s = ((this.to - this.from) * 100).toFixed(2);
    const band = this.upright ? `y="${a}" width="100" height="${s}"` : `x="${a}" width="${s}" height="100"`;
    return `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><rect width="100" height="100" fill="${css(t.ground)}"/><rect ${band} fill="${css(t.band)}"/></svg>`,
    )}`;
  }

  private paint(): void {
    const { w, h, g } = this;
    if (!w || !h) return;
    const t = TONES[this.mode];
    const hair = STROKE.hair;
    g.clear().rect(0, 0, w, h).fill(t.ground);
    if (this.upright) {
      const y = this.from * h;
      const size = (this.to - this.from) * h;
      g.rect(0, y, w, size).fill(t.band).rect(0, y, w, hair).fill(t.rule).rect(0, y + size - hair, w, hair).fill(t.rule);
    } else {
      const x = this.from * w;
      const size = (this.to - this.from) * w;
      g.rect(x, 0, size, h).fill(t.band).rect(x, 0, hair, h).fill(t.rule).rect(x + size - hair, 0, hair, h).fill(t.rule);
    }
  }
}
