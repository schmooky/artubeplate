// The free spins counter: "FREE SPINS 3 / 10" on a slab. It shows the spin being played and the
// spins awarded, so a retrigger is the second number going up.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens } from '@artubeplate/core/motion';
import type { Pace } from '../pace';
import { INK } from '../theme';
import { HUD } from '../timing';
import { t } from '../words';
import { type } from './type';

export class SpinsCounter extends Container {
  private readonly plate = new SilkGraphics();
  private readonly caption = type(t('game.freeSpins'), 26, INK.ground, { anchor: { x: 0, y: 0.5 }, letterSpacing: 3 });
  private readonly number = type('', 44, INK.ground, { anchor: { x: 1, y: 0.5 }, tabularNumbers: true });
  /** The spin on show and the spins awarded (0 / 0 while the counter is away). */
  played = 0;
  total = 0;

  constructor(private readonly pace: Pace) {
    super({ label: 'free-spins' });
    this.addChild(this.plate, this.caption, this.number);
    this.visible = false;
  }

  /** A slab of `w` by `h`, its top left at the origin. */
  layout(w: number, h: number): void {
    this.plate.clear().rect(0, 0, w, h).fill(INK.paper);
    this.caption.maxWidth = w * 0.6;
    this.caption.position.set(18, h / 2);
    this.number.position.set(w - 18, h / 2);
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
}
