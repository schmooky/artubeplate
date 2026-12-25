// The multiplier trail: a row of cells over the board, one per cascade of a spin. The lit cell is
// what the next win is paid at; the cells before it keep a bar in the accent, the ones to come
// are quiet. The values come from the math's config (`cascade.trail`), one set for the base game
// and one for the free spins.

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

/** The bar under a step that has been used. */
const USED = 6;

interface Step {
  holder: Container;
  plate: SilkGraphics;
  label: SilkText;
}

export class Trail extends Container {
  private readonly frame = new SilkGraphics();
  private readonly steps: Step[] = [];
  private mode: Mode = 'base';
  private lit = 0;
  private w = 0;
  private h = 0;
  private cell = 0;

  constructor(private readonly pace: Pace) {
    super({ label: 'trail' });
    this.addChild(this.frame);
  }

  /** The trail's values (×1 ×2 ×3 ×5) and whose they are. The first step lights. */
  setValues(values: readonly number[], mode: Mode): void {
    while (this.steps.length < values.length) {
      const holder = new Container();
      const plate = new SilkGraphics();
      const label = type('', 32, INK.dust);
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
    this.place();
  }

  /** The lit step, 1-based (the trail step the next win is paid at). */
  get step(): number {
    return this.lit + 1;
  }

  /** How wide the row is for a cell of `cell` units: the scene sizes the box from it. */
  widthFor(cell: number): number {
    return cell * Math.max(1, this.steps.filter((s) => s.holder.visible).length);
  }

  /** Fill `box` with the cells. */
  layout(box: Box): void {
    this.position.set(box.x, box.y);
    this.w = box.w;
    this.h = box.h;
    this.place();
  }

  private place(): void {
    const n = Math.max(1, this.steps.filter((s) => s.holder.visible).length);
    this.cell = this.w / n;
    this.steps.forEach((s, i) => {
      s.holder.position.set(i * this.cell + this.cell / 2, this.h / 2);
      s.label.fontSize = Math.min(this.h * 0.52, this.cell * 0.36);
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
    tl.fromTo(s.holder.scale, { x: 1.12, y: 1.12 }, { x: 1, y: 1, duration: HUD.trailStep, ease: 'power3.out' }, 0);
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
    const { w, h, cell } = this;
    if (!w) return;
    const n = this.steps.filter((s) => s.holder.visible).length;
    // The row: the bed, a hairline around it, a hairline between two cells.
    this.frame.clear().rect(0, 0, w, h).fill(INK.bed).rect(0, 0, w, h).stroke({ width: STROKE.hair, color: INK.rule, alignment: 'inside' });
    for (let i = 1; i < n; i++) this.frame.rect(i * cell - STROKE.hair / 2, 0, STROKE.hair, h).fill(INK.rule);
    this.steps.forEach((s, i) => {
      s.plate.clear();
      if (i === this.lit) s.plate.rect(-cell / 2, -h / 2, cell, h).fill(accent);
      else if (i < this.lit) s.plate.rect(-cell / 2, h / 2 - USED, cell, USED).fill(accent);
      s.label.fill = i === this.lit ? onAccent : i < this.lit ? accent : INK.dust;
      s.label.fontWeight = i === this.lit ? FONT.weight.bold : FONT.weight.medium;
    });
  }
}
