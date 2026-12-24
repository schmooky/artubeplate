// How a block of type is drawn: the fill and its edge, the second stroke of a framed symbol, the
// character, and the stroke a win lights. Four shapes, redrawn only when the symbol changes
// (a new id from the pool, a frame, a size), never per frame.

import type { SilkGraphics } from 'pixi-silk';
import { drawText } from 'pixi-silk/text';
import { FONT, INK, STROKE, type SymbolLook } from '../theme';

export interface BlockParts {
  block: SilkGraphics;
  frame: SilkGraphics;
  glyph: SilkGraphics;
  flash: SilkGraphics;
}

export interface BlockState {
  w: number;
  h: number;
  look: SymbolLook;
  framed: boolean;
  /** The paper flash in the middle of a pop: the fill alone. */
  blank: boolean;
}

/** Draw the block around its own centre. */
export function paintBlock(p: BlockParts, s: BlockState): void {
  const { w, h, look, framed, blank } = s;
  if (!w || !h) return;
  const x = -w / 2;
  const y = -h / 2;
  p.block.clear().rect(x, y, w, h).fill(blank ? INK.paper : look.block);
  if (look.edge !== null && !blank) p.block.rect(x, y, w, h).stroke({ width: STROKE.block, color: look.edge, alignment: 'inside' });
  p.frame.clear();
  p.glyph.clear();
  p.flash.clear().rect(x, y, w, h).stroke({ width: STROKE.flash, color: look.tier === 'low' ? INK.paper : INK.ground, alignment: 'inside' });
  if (blank) return;
  const inset = STROKE.frameInset;
  if (framed) p.frame.rect(x + inset, y + inset, w - 2 * inset, h - 2 * inset).stroke({ width: STROKE.frame, color: look.ink, alignment: 'inside' });
  // A framed character is a size smaller: it has to stand inside the frame.
  const fit = framed ? 0.8 : 1;
  drawText(p.glyph, look.glyph, 0, h * look.dy * fit, { fontFamily: FONT.stack, fontWeight: look.weight, fontSize: h * look.size * fit, anchor: 0.5 }).fill(look.ink);
}
