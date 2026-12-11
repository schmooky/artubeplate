// Glyphs baked before the player sees them.
//
// pixi-silk draws text from one shared atlas of distance fields. A glyph is baked the first time
// a text needs it, which costs a few tenths of a millisecond each: 80 new glyphs in the first
// frame of a screen is a visible hitch. Bake them under the loader instead.
//
//   await ensureFonts(['800 1em Montserrat'], { text: digits });   // the font first
//   prebakeGlyphs('0123456789.,:+-×% ' + currency, { fontFamily: typography().fontFamily, fontWeight: 800 });
//
// Pass the family and weight exactly as the text will use them: another family string, even one
// that resolves to the same font, is another set of glyphs. For a shaped script (Arabic), pass
// the words you will show, because a letter has a different glyph in each position.

import { SilkText } from 'pixi-silk/text';

export interface GlyphFont {
  fontFamily: string;
  /** Default: pixi-silk's own default weight. */
  fontWeight?: string | number;
  fontStyle?: 'normal' | 'italic' | 'oblique';
}

/**
 * Bakes the glyphs `chars` needs in each of `fonts` into pixi-silk's shared atlas. Nothing is
 * added to the stage. Load the fonts first (`ensureFonts`): a glyph baked from a fallback font
 * stays in the atlas.
 */
export function prebakeGlyphs(chars: string, fonts: GlyphFont | readonly GlyphFont[]): void {
  if (!chars) return;
  const list: readonly GlyphFont[] = Array.isArray(fonts) ? (fonts as readonly GlyphFont[]) : [fonts as GlyphFont];
  for (const font of list) {
    const probe = new SilkText({ text: chars, ...font });
    try {
      // Lays the text out, which bakes what the atlas does not hold yet.
      probe.updateText();
    } finally {
      probe.destroy();
    }
  }
}
