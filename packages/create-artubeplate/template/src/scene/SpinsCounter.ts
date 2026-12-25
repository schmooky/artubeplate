// The free spins counter: "FREE SPINS 3 / 10" on a slab in the feature's colour. It shows the
// spin being played and the spins awarded, so a retrigger is the second number going up.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens } from '@artubeplate/core/motion';
import type { Pace } from '../pace';
import { FONT, INK } from '../theme';
import { HUD } from '../timing';
import { type } from './type';
import { t } from '../words';

export class SpinsCounter extends Container {
  private readonly plate = new SilkGraphics();
  private readonly caption = type(t('game.freeSpins'), 26, INK.ground, { anchor: { x: 0, y: 0.5 }, fontWeight: FONT.weight.bold, letterSpacing: 3 });
  private readonly number = type('', 46, INK.ground, { anchor: { x: 1, y: 0.5 }, tabularNumbers: true });
  private w = 0;
  private h = 0;
  private stacked = false;
  /** The spin on show and the spins awarded (0 / 0 while the counter is away). */
  played = 0;
  total = 0;

  constructor(private readonly pace: Pace) {
    super({ label: 'free-spins' });
    this.addChild(this.plate, this.caption, this.number);
    this.visible = false;
  }

  /** `stacked`: caption over the number (the wide layout's side panel). The slab's top left is the origin. */
  layout(w: number, h: number, stacked: boolean): void {
    this.w = w;
    this.h = h;
    this.stacked = stacked;
    this.plate.clear().rect(0, 0, w, h).fill(INK.fuchsia);
    if (stacked) {
      this.caption.fontSize = 28;
      this.caption.position.set(20, h * 0.28);
      this.number.fontSize = Math.min(64, h * 0.42);
      this.number.anchor.set(0, 0.5);
      this.number.position.set(20, h * 0.66);
    } else {
      this.caption.fontSize = Math.min(26, h * 0.36);
      this.caption.position.set(18, h / 2);
      this.number.fontSize = Math.min(46, h * 0.64);
      this.number.anchor.set(1, 0.5);
      this.number.position.set(w - 18, h / 2);
    }
  }

  /** Show spin `played` of `total`. `bump`: the total just grew (a retrigger). */
  show(played: number, total: number, bump = false): void {
    this.visible = true;
    this.played = played;
    this.total = total;
    this.number.text = `${played} / ${total}`;
    if (!bump) return;
    const tl = tweens.timeline({ paused: true });
    tl.fromTo(this.scale, { x: 1.12, y: 1.12 }, { x: 1, y: 1, duration: HUD.punch * 1.5, ease: 'power3.out' }, 0);
    void this.pace.play(tl);
  }

  hide(): void {
    this.visible = false;
    this.played = this.total = 0;
    this.scale.set(1);
  }

  /** The slab's size, for the scene's layout. */
  get size(): { w: number; h: number; stacked: boolean } {
    return { w: this.w, h: this.h, stacked: this.stacked };
  }
}
