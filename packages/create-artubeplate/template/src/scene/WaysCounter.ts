// The ways counter above the board: how many ways the board pays ("15,625 WAYS") and, while a
// win shows, how many of them won.

import { Container } from 'pixi.js';
import { tweens } from '@artubeplate/core/motion';
import type { Pace } from '../pace';
import { FONT, INK } from '../theme';
import { HUD } from '../timing';
import { count, type } from './type';

export class WaysCounter extends Container {
  private readonly number = type('', 50, INK.paper, { anchor: { x: 0, y: 0.5 }, tabularNumbers: true });
  private readonly caption = type('WAYS', 26, INK.dust, { anchor: { x: 0, y: 0.5 }, fontWeight: FONT.weight.medium, letterSpacing: 4 });
  private total = 0;

  constructor(private readonly pace: Pace) {
    super({ label: 'ways' });
    this.addChild(this.number, this.caption);
  }

  /** The ways the board holds (the math's `pays.ways`). */
  setTotal(ways: number): void {
    this.total = ways;
    this.write(ways, 'WAYS', INK.paper, false);
  }

  /** The ways that won in the cascade on show. */
  showWinning(ways: number, accent: number): void {
    this.write(ways, ways === 1 ? 'WAY WON' : 'WAYS WON', accent, true);
  }

  /** Back to the board's total. */
  reset(): void {
    this.write(this.total, 'WAYS', INK.paper, false);
  }

  /** `stacked`: the caption under the number (the wide layout's side panel). */
  layout(stacked: boolean, size: number): void {
    this.stacked = stacked;
    this.number.fontSize = size;
    this.caption.fontSize = Math.max(20, size * 0.5);
    this.place();
  }

  private stacked = false;

  private write(ways: number, caption: string, fill: number, flip: boolean): void {
    const text = count(ways);
    if (this.number.text === text && this.caption.text === caption) return;
    this.number.text = text;
    this.number.fill = fill;
    this.caption.text = caption;
    this.place();
    if (!flip) return;
    const tl = tweens.timeline({ paused: true });
    tl.fromTo(this.number.scale, { x: 1, y: 0.2 }, { x: 1, y: 1, duration: HUD.flip, ease: 'power3.out' }, 0);
    void this.pace.play(tl);
  }

  private place(): void {
    if (this.stacked) {
      this.number.position.set(0, 0);
      this.caption.position.set(2, this.number.fontSize * 0.78);
    } else {
      this.number.position.set(0, 0);
      this.caption.position.set(this.number.width + 14, this.number.fontSize * 0.08);
    }
  }
}
