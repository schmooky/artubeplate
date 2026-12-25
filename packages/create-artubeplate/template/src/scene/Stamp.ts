// The amount of the win in view, stamped over the winning symbols: a paper slab, dark type.
// When it has been read it falls into the win box, which adds it to the round's total.
// One instance for the game's life.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens } from '@artubeplate/core/motion';
import type { Pace } from '../pace';
import { INK } from '../theme';
import { HUD } from '../timing';
import { type } from './type';

export class Stamp extends Container {
  private readonly plate = new SilkGraphics();
  private readonly text = type('', 62, INK.ground, { tabularNumbers: true });

  constructor(private readonly pace: Pace) {
    super({ label: 'stamp' });
    this.addChild(this.plate, this.text);
    this.visible = false;
  }

  /** Stamp `label` centred on (x, y), kept inside `0..maxX`. */
  show(label: string, x: number, y: number, maxX: number, ink: number = INK.paper): Promise<void> {
    this.text.text = label;
    const w = this.text.width + 56;
    const h = 92;
    this.plate.clear().rect(-w / 2, -h / 2, w, h).fill(ink).rect(-w / 2, -h / 2, w, h).stroke({ width: 5, color: INK.ground, alignment: 'inside' });
    this.position.set(Math.max(w / 2 + 6, Math.min(maxX - w / 2 - 6, x)), y);
    this.visible = true;
    this.alpha = 1;
    const tl = tweens.timeline({ paused: true });
    tl.fromTo(this.scale, { x: 1.5, y: 1.5 }, { x: 1, y: 1, duration: HUD.stampIn, ease: 'power3.in' }, 0);
    return this.pace.play(tl);
  }

  hide(): Promise<void> {
    if (!this.visible) return Promise.resolve();
    const tl = tweens.timeline({ paused: true });
    tl.to(this.scale, { x: 1, y: 0, duration: HUD.stampOut, ease: 'power3.in' }, 0).call(() => this.drop(), [], HUD.stampOut);
    return this.pace.play(tl);
  }

  /** Fall to (x, y), in the board's units, getting smaller: the win box takes it from there. */
  fallTo(x: number, y: number): Promise<void> {
    if (!this.visible) return Promise.resolve();
    const tl = tweens.timeline({ paused: true });
    tl.to(this.position, { x, y, duration: HUD.fall, ease: 'power2.in' }, 0)
      .to(this.scale, { x: 0.5, y: 0.5, duration: HUD.fall, ease: 'power2.in' }, 0)
      .call(() => this.drop(), [], HUD.fall);
    return this.pace.play(tl);
  }

  /** Gone at once (a new spin, a slam). */
  drop(): void {
    this.visible = false;
    this.scale.set(1);
  }
}
