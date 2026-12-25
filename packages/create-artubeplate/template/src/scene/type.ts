// Text on the canvas: one line of pixi-silk SDF type in the game's face. It stays sharp at any
// scale and costs nothing to count up (docs/FONTS.md).

import { SilkText, type SilkTextOptions } from 'pixi-silk/text';
import { FONT } from '../theme';
import { WORDS } from '../words';

/** A line of type, centred on its position unless `anchor` says otherwise. */
export function type(text: string, size: number, fill: number, opts: Partial<SilkTextOptions> = {}): SilkText {
  // A line that has a `maxWidth` gets smaller to fit it; it is never cut.
  return new SilkText({ text, fontFamily: WORDS, fontWeight: FONT.weight.bold, fontSize: size, fill, anchor: 0.5, shrinkToFit: true, ...opts });
}

/** A whole number with thousands separators: 15,625. */
export const count = (n: number): string => Math.round(n).toLocaleString('en-US');

/** A multiplier as the trail writes it: ×5. */
export const times = (n: number): string => `×${n}`;
