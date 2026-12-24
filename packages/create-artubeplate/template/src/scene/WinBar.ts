// The win bar under the board: the round's win so far, counted up cascade by cascade, and under
// it the win in view in words ("§ ×5 · 12 WAYS · 2.40"). The amounts are the book's and the
// platform's: this only shows them.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens, type Timeline } from '@artubeplate/core/motion';
import type { Box } from '../layout';
import type { Pace } from '../pace';
import { FONT, INK, STROKE } from '../theme';
import { HUD } from '../timing';
import type { Mode } from './Trail';
import { type } from './type';

export class WinBar extends Container {
  private readonly plate = new SilkGraphics();
  private readonly caption = type('WIN', 26, INK.dust, { fontWeight: FONT.weight.medium, letterSpacing: 4, anchor: { x: 0, y: 0.5 } });
  private readonly amount = type('', 72, INK.paper, { tabularNumbers: true });
  private readonly note = type('', 28, INK.dust, { fontWeight: FONT.weight.medium, letterSpacing: 1 });
  private readonly amountHolder = new Container();
  /** The value on show, and the tween's own number (one object for the game's life). */
  private readonly counter = { value: 0 };
  private shown = '';
  private format: (n: number) => string = String;
  private run: Timeline | null = null;
  private box: Box = { x: 0, y: 0, w: 0, h: 0 };
  private mode: Mode = 'base';

  constructor(private readonly pace: Pace) {
    super({ label: 'win-bar' });
    this.amountHolder.addChild(this.amount);
    this.addChild(this.plate, this.caption, this.amountHolder, this.note);
  }

  /** The money formatter (the HUD's: the session's currency, rounded down). */
  setFormat(format: (n: number) => string): void {
    this.format = format;
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    this.paint();
  }

  layout(box: Box, wide: boolean): void {
    this.box = box;
    this.position.set(box.x, box.y);
    this.caption.position.set(22, wide ? 34 : 30);
    this.amount.fontSize = wide ? 78 : 70;
    this.amountHolder.position.set(box.w / 2, wide ? box.h * 0.48 : box.h * 0.42);
    this.note.position.set(box.w / 2, wide ? box.h * 0.8 : box.h * 0.82);
    this.note.fontSize = wide ? 26 : 27;
    this.amount.maxWidth = box.w - 60;
    this.note.maxWidth = box.w - 40;
    this.paint();
  }

  /** A new spin: nothing won yet. */
  clear(): void {
    this.run?.kill();
    this.run = null;
    this.counter.value = 0;
    this.write('');
    this.note.text = '';
    this.amountHolder.scale.set(1);
  }

  /** The amount on show, in money. */
  get value(): number {
    return this.counter.value;
  }

  /** Count from what is shown to `value` (money). Resolves when the number has landed. */
  countTo(value: number): Promise<void> {
    this.run?.progress(1);
    if (value === this.counter.value) {
      this.write(value > 0 ? this.format(value) : '');
      return Promise.resolve();
    }
    const tl = tweens.timeline({ paused: true });
    tl.to(this.counter, { value, duration: HUD.count, ease: HUD.countEase, onUpdate: () => this.write(this.format(this.counter.value)) }, 0)
      .call(() => this.write(this.format(value)), [], HUD.count)
      .fromTo(this.amountHolder.scale, { x: 1.12, y: 1.12 }, { x: 1, y: 1, duration: HUD.punch, ease: 'power3.out', immediateRender: false }, HUD.count);
    this.run = tl;
    return this.pace.play(tl).then(() => {
      if (this.run === tl) this.run = null;
    });
  }

  /** Show `value` at once (a resumed round, the platform's final amount). */
  set(value: number): void {
    this.run?.kill();
    this.run = null;
    this.counter.value = value;
    this.write(value > 0 ? this.format(value) : '');
    this.amountHolder.scale.set(1);
  }

  /** The line under the amount: the win in view, in words. */
  detail(text: string): void {
    if (this.note.text !== text) this.note.text = text;
  }

  /** A number that counts writes its text only when the text changes. */
  private write(text: string): void {
    if (text === this.shown) return;
    this.shown = text;
    this.amount.text = text;
  }

  private paint(): void {
    const { w, h } = this.box;
    if (!w) return;
    this.plate.clear().rect(0, 0, w, h).fill(INK.bed).rect(0, 0, w, h).stroke({ width: STROKE.hair, color: this.mode === 'free' ? INK.fuchsia : INK.rule, alignment: 'inside' });
    this.amount.fill = this.mode === 'free' ? INK.fuchsia : INK.lime;
  }
}
