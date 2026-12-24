// The multiplier trail: four steps, one per cascade of a spin. The lit step is what the next win
// is paid at; the steps before it stay marked as used. The values come from the math's config
// (`cascade.trail`), one set for the base game and one for the free spins.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import type { SilkText } from 'pixi-silk/text';
import { tweens } from '@artubeplate/core/motion';
import type { Box } from '../layout';
import type { Pace } from '../pace';
import { FONT, INK, STROKE } from '../theme';
import { HUD } from '../timing';
import { times, type } from './type';

export type Mode = 'base' | 'free';

interface Step {
  holder: Container;
  plate: SilkGraphics;
  label: SilkText;
}

export class Trail extends Container {
  private readonly steps: Step[] = [];
  private mode: Mode = 'base';
  private lit = 0;
  private w = 0;
  private h = 0;

  constructor(private readonly pace: Pace) {
    super({ label: 'trail' });
  }

  /** The trail's values (×1 ×2 ×3 ×5) and whose they are. The first step lights. */
  setValues(values: readonly number[], mode: Mode): void {
    while (this.steps.length < values.length) {
      const holder = new Container();
      const plate = new SilkGraphics();
      const label = type('', 44, INK.dust);
      holder.addChild(plate, label);
      this.addChild(holder);
      this.steps.push({ holder, plate, label });
    }
    this.steps.forEach((s, i) => {
      s.holder.visible = i < values.length;
      if (i < values.length) s.label.text = times(values[i]!);
    });
    this.mode = mode;
    this.lit = 0;
    this.paint();
  }

  /** The lit step, 1-based (the trail step the next win is paid at). */
  get step(): number {
    return this.lit + 1;
  }

  /** Put the steps in `box`: a row, or a column in the wide layout. */
  layout(box: Box, column: boolean): void {
    this.position.set(box.x, box.y);
    const n = Math.max(1, this.steps.filter((s) => s.holder.visible).length);
    const gap = 10;
    this.w = column ? box.w : (box.w - gap * (n - 1)) / n;
    this.h = column ? Math.min(150, (box.h - gap * (n - 1)) / n) : box.h;
    this.steps.forEach((s, i) => {
      // In a column the first step is at the bottom: the trail climbs.
      if (column) s.holder.position.set(this.w / 2, box.h - i * (this.h + gap) - this.h / 2);
      else s.holder.position.set(i * (this.w + gap) + this.w / 2, this.h / 2);
      s.label.fontSize = Math.min(this.h * 0.52, this.w * 0.3);
    });
    this.paint();
  }

  /** Light step `step` (1-based; past the last one stays on the last). */
  light(step: number): Promise<void> {
    const index = Math.max(0, Math.min(this.steps.length - 1, step - 1));
    if (index === this.lit) return Promise.resolve();
    this.lit = index;
    this.paint();
    const s = this.steps[index];
    if (!s) return Promise.resolve();
    const tl = tweens.timeline({ paused: true });
    tl.fromTo(s.holder.scale, { x: 1.16, y: 1.16 }, { x: 1, y: 1, duration: HUD.trailStep, ease: 'power3.out' }, 0);
    return this.pace.play(tl);
  }

  /** Back to the first step, with no animation (a new spin). */
  reset(): void {
    if (this.lit === 0) return;
    this.lit = 0;
    this.paint();
  }

  private paint(): void {
    const accent = this.mode === 'free' ? INK.fuchsia : INK.lime;
    const onAccent = this.mode === 'free' ? INK.ground : INK.olive;
    this.steps.forEach((s, i) => {
      const { w, h } = this;
      s.plate.clear().rect(-w / 2, -h / 2, w, h);
      if (i === this.lit) s.plate.fill(accent);
      else s.plate.fill(INK.bed).rect(-w / 2, -h / 2, w, h).stroke({ width: i < this.lit ? STROKE.panel : STROKE.hair, color: i < this.lit ? accent : INK.rule, alignment: 'inside' });
      s.label.fill = i === this.lit ? onAccent : i < this.lit ? accent : INK.dust;
      s.label.fontWeight = i === this.lit ? FONT.weight.bold : FONT.weight.medium;
    });
  }
}
