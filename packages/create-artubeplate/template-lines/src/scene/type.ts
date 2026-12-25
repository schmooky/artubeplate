// Text on the canvas: one line of pixi-silk SDF type in the game's face. It stays sharp at any
// scale and costs nothing to count up (docs/FONTS.md).

import { SilkText, type SilkTextOptions } from 'pixi-silk/text';
import { FONT } from '../theme';
import { WORDS } from '../words';

/** A line of type, centred on its position unless `anchor` says otherwise. */
export function type(text: string, size: number, fill: number, opts: Partial<SilkTextOptions> = {}): SilkText {
  // A line that has a `maxWidth` gets smaller to fit it. It is never cut.
  return new SilkText({ text, fontFamily: WORDS, fontWeight: FONT.weight.bold, fontSize: size, fill, anchor: 0.5, shrinkToFit: true, ...opts });
}

/** A multiplier as the game writes it: ×5. */
export const times = (n: number): string => `×${n}`;
