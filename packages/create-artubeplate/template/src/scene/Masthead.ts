// The game's name, set in type: one line over the board on an upright screen with room for it,
// two big lines in the side panel of the wide layout, with the board's facts under a rule.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import type { Box } from '../layout';
import { FONT, INK } from '../theme';
import { type } from './type';

export class Masthead extends Container {
  private readonly title = type('', 120, INK.paper, { anchor: { x: 0, y: 0 }, letterSpacing: -2, lineHeight: 0 });
  private readonly rule = new SilkGraphics();
  private readonly facts = type('', 28, INK.dust, { anchor: { x: 0, y: 0 }, fontWeight: FONT.weight.medium, letterSpacing: 3 });
  private readonly words: string[];

  /** `facts`: short lines under the rule (the board's size, the ways, the top win). */
  constructor(name: string, private readonly lines: string[]) {
    super({ label: 'masthead' });
    this.words = name.toUpperCase().split(/\s+/).filter(Boolean);
    this.addChild(this.title, this.rule, this.facts);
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
      this.facts.visible = true;
      this.facts.text = this.lines.join('\n');
      this.facts.lineHeight = 44;
      this.facts.position.set(0, height + 52);
    } else {
      this.title.position.set(0, Math.max(0, (box.h - height) / 2 - size * 0.04));
      this.rule.clear();
      this.facts.visible = false;
    }
  }
}
