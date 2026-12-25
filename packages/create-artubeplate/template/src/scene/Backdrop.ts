// The backdrop: one flat tone behind everything, darker and warmer in the free spins. No picture.
// `image()` is the same tone as an image, for the sides of a portrait game on a wide window
// (docs/PORTRAIT.md).
//
// Real art goes here: draw it to cover the canvas and hand its URL to `image()`'s caller.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { INK, css } from '../theme';
import type { Mode } from './Trail';

const GROUND: Record<Mode, number> = { base: INK.ground, free: 0x10080d };

export class Backdrop extends Container {
  private readonly g = new SilkGraphics();
  private mode: Mode = 'base';
  private w = 0;
  private h = 0;

  constructor() {
    super({ label: 'backdrop' });
    this.addChild(this.g);
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.paint();
  }

  /** Cover a canvas of `w` × `h` CSS pixels. */
  draw(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.paint();
  }

  /** The same picture as an image URL: it stretches to whatever it covers. */
  image(): string {
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><rect width="100" height="100" fill="${css(GROUND[this.mode])}"/></svg>`)}`;
  }

  private paint(): void {
    const { w, h, g } = this;
    if (!w || !h) return;
    g.clear().rect(0, 0, w, h).fill(GROUND[this.mode]);
  }
}
