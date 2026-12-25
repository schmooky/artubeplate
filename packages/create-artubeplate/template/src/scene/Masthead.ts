// The game's name, set in type: one line over the board on an upright screen with room for it,
// two big lines over a rule in the side panel of the wide layout.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import type { Box } from '../layout';
import { INK } from '../theme';
import { type } from './type';

export class Masthead extends Container {
  private readonly title = type('', 120, INK.paper, { anchor: { x: 0, y: 0 }, letterSpacing: -2, lineHeight: 0 });
  private readonly rule = new SilkGraphics();
  private readonly words: string[];

  constructor(name: string) {
    super({ label: 'masthead' });
    this.words = name.toUpperCase().split(/\s+/).filter(Boolean);
    this.addChild(this.title, this.rule);
  }

  layout(box: Box | null, wide: boolean): void {
    this.visible = !!box;
    if (!box) return;
    this.position.set(box.x, box.y);
    // Two lines when there are two words and the panel is narrow; one line across the column.
    const stacked = wide && this.words.length > 1;
    this.title.text = stacked ? this.words.join('\n') : this.words.join(' ');
    const longest = stacked ? Math.max(...this.words.map((w) => w.length)) : this.words.join(' ').length;
    // The face is about 0.66 em wide per capital at this weight: size the line to the box.
    const size = Math.min(wide ? 190 : box.h * 0.74, box.w / Math.max(1, longest * 0.66));
    this.title.fontSize = size;
    this.title.lineHeight = size * 0.92;
    const height = size * 0.92 * (stacked ? this.words.length : 1);
    if (wide) {
      this.title.position.set(0, 0);
      this.rule.clear().rect(0, height + 18, Math.min(box.w, 120), 10).fill(INK.lime);
    } else {
      this.title.position.set(0, Math.max(0, (box.h - height) / 2 - size * 0.04));
      this.rule.clear();
    }
  }
}
