// The win box: what the round has won so far. It is not on screen until the round wins. Then it
// comes up over the board's bottom edge, each win falls into it (the stamp over the winning
// symbols, see Stamp.ts) and it counts up to the new total. Under the amount it says the win in
// view in words ("§ × 5 · 12 WAYS · 2.40"). The amounts are the book's and the platform's: this
// only shows them.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens, type Timeline } from '@artubeplate/core/motion';
import type { Box } from '../layout';
import type { Pace } from '../pace';
import { FONT, INK } from '../theme';
import { HUD } from '../timing';
import type { Mode } from './Trail';
import { type } from './type';

/** The plate is at least this wide, and this much wider than what is written on it. */
const MIN = 260;
const PAD = 72;

export class WinBox extends Container {
  private readonly plate = new SilkGraphics();
  private readonly amount = type('', 64, INK.olive, { tabularNumbers: true });
  private readonly note = type('', 24, INK.olive, { fontWeight: FONT.weight.medium, letterSpacing: 1 });
  /** The value on show, and the tween's own number (one object for the game's life). */
  private readonly counter = { value: 0 };
  private shown = '';
  private format: (n: number) => string = String;
  private run: Timeline | null = null;
  private box: Box = { x: 0, y: 0, w: 0, h: 0 };
  private mode: Mode = 'base';
  private plateW = 0;

  constructor(private readonly pace: Pace) {
    super({ label: 'win-box' });
    this.addChild(this.plate, this.amount, this.note);
    this.visible = false;
  }

  /** The money formatter (the HUD's: the session's currency, rounded down). */
  setFormat(format: (n: number) => string): void {
    this.format = format;
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    this.paint();
  }

  /** Stand in the middle of `box`. */
  layout(box: Box): void {
    this.box = box;
    this.position.set(box.x + box.w / 2, box.y + box.h / 2);
    this.amount.maxWidth = box.w - PAD - 40;
    this.note.maxWidth = box.w - PAD - 40;
    this.fit();
  }

  /** A new spin: nothing won yet, nothing on screen. */
  clear(): void {
    this.run?.kill();
    this.run = null;
    this.counter.value = 0;
    this.write('');
    this.note.text = '';
    this.visible = false;
    this.scale.set(1);
  }

  /** The amount on show, in money. */
  get value(): number {
    return this.counter.value;
  }

  /** A win has landed: come up if this is the first, then count to `value` (money). Resolves when the number has landed. */
  countTo(value: number): Promise<void> {
    this.run?.progress(1);
    if (value === this.counter.value) {
      this.set(value);
      return Promise.resolve();
    }
    const first = !this.visible;
    const tl = tweens.timeline({ paused: true });
    // Sized for the number it is counting to, so the plate does not grow under the digits.
    this.fit(this.format(value));
    this.visible = true;
    if (first) {
      this.write(this.format(this.counter.value));
      tl.fromTo(this.scale, { x: 1, y: 0 }, { x: 1, y: 1, duration: HUD.boxIn, ease: 'power3.out' }, 0);
    }
    tl.to(this.counter, { value, duration: HUD.count, ease: HUD.countEase, onUpdate: () => this.write(this.format(this.counter.value)) }, 0)
      .call(() => this.write(this.format(value)), [], HUD.count)
      .fromTo(this.scale, { x: 1.1, y: 1.1 }, { x: 1, y: 1, duration: HUD.punch, ease: 'power3.out', immediateRender: false }, HUD.count);
    this.run = tl;
    return this.pace.play(tl).then(() => {
      if (this.run !== tl) return;
      this.run = null;
      this.fit();
    });
  }

  /** Show `value` at once (a resumed round, the platform's final amount). Nothing won: not on screen. */
  set(value: number): void {
    this.run?.kill();
    this.run = null;
    this.counter.value = value;
    this.write(value > 0 ? this.format(value) : '');
    this.visible = value > 0;
    this.scale.set(1);
    this.fit();
  }

  /** The line under the amount: the win in view, in words. */
  detail(text: string): void {
    if (this.note.text === text) return;
    this.note.text = text;
    this.fit();
  }

  /** A number that counts writes its text only when the text changes. */
  private write(text: string): void {
    if (text === this.shown) return;
    this.shown = text;
    this.amount.text = text;
  }

  /** Size the plate to what is on it (or to `upTo`, the amount it is about to show) and place the two lines. */
  private fit(upTo?: string): void {
    const noted = this.note.text !== '';
    this.amount.position.set(0, noted ? -14 : 0);
    this.note.position.set(0, 30);
    this.note.visible = noted;
    // Tabular digits: a string of the same length is as wide. About 0.6 em a character at this weight.
    const digits = Math.max(this.shown.length, upTo?.length ?? 0);
    const want = Math.max(MIN, digits * this.amount.fontSize * 0.6 + PAD, noted ? this.note.width + PAD : 0);
    const w = Math.min(Math.max(MIN, this.box.w), Math.ceil(want / 8) * 8);
    if (w === this.plateW) return;
    this.plateW = w;
    this.paint();
  }

  private paint(): void {
    const w = this.plateW;
    const h = this.box.h;
    if (!w || !h) return;
    const free = this.mode === 'free';
    this.plate.clear().rect(-w / 2, -h / 2, w, h).fill(free ? INK.fuchsia : INK.lime).rect(-w / 2, -h / 2, w, h).stroke({ width: 5, color: INK.ground, alignment: 'inside' });
    this.amount.fill = this.note.fill = free ? INK.ground : INK.olive;
  }
}
