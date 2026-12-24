// The look, in one place: every colour, stroke width and font the game draws with. Change a font
// or an ink here and the board, the counters, the cards and the paytable tiles follow.
//
// The game is a letterpress shop: a symbol is a block of type, a flat rectangle with one
// character. Corners are square and strokes are hard. Nothing glows.

/** The typeface. It must hold every glyph in SYMBOLS (see `GLYPHS`), or that glyph falls back. */
export const FONT = {
  /** The CSS family, as `@fontsource-variable/stack-sans-notch` registers it. */
  family: 'Stack Sans Notch Variable',
  /** The stack the HUD and the canvas text use. */
  stack: '"Stack Sans Notch Variable", system-ui, sans-serif',
  /** The weights the game draws with (a variable font: any value from 200 to 700 works). */
  weight: { light: 300, regular: 400, medium: 500, bold: 700 },
} as const;

export const INK = {
  /** The ground everything stands on, and the type on a light block. */
  ground: 0x0c0e09,
  /** The second tone of the backdrop: the bed the board lies in. */
  bed: 0x13160e,
  /** Hairlines and the edge of quiet panels. */
  rule: 0x2b3020,
  /** Quiet captions. */
  dust: 0x8a917a,
  paper: 0xf3f6e8,
  /** The accent, and the type that goes on it. */
  lime: 0xdcfa43,
  olive: 0x2e3b00,
  /** The second colour, for the scatter and the free spins only. */
  fuchsia: 0xff3ea5,
  plum: 0x2a0a1c,
} as const;

export const STROKE = {
  /** The edge of a symbol block. */
  block: 4,
  /** The second, inset stroke of a framed symbol, and how far in it sits. */
  frame: 5,
  frameInset: 13,
  /** The stroke that flashes around a winning block. */
  flash: 8,
  /** Panels: the win bar, the trail steps, the cards. */
  panel: 4,
  hair: 2,
} as const;

export type Tier = 'high' | 'low' | 'wild' | 'scatter';

export interface SymbolLook {
  /** The one character on the block, and what the paytable calls it. */
  glyph: string;
  name: string;
  tier: Tier;
  /** The block's fill. */
  block: number;
  /** The character, and the frame of a framed symbol. */
  ink: number;
  /** The block's edge, or null for none (a light block needs none on a dark ground). */
  edge: number | null;
  weight: number;
  /** The character's size as a share of the block's height. */
  size: number;
  /** The character's shift down, as a share of the block's height (optical centring). */
  dy: number;
}

const high = (glyph: string, name: string, block: number, size = 0.66, dy = 0): SymbolLook => ({ glyph, name, tier: 'high', block, ink: INK.ground, edge: null, weight: FONT.weight.bold, size, dy });
const low = (glyph: string, ink: number, name = `Type ${glyph}`): SymbolLook => ({ glyph, name, tier: 'low', block: 0x191c14, ink, edge: ink, weight: FONT.weight.medium, size: 0.5, dy: 0 });

/**
 * The symbols by the math's ids. The sorts (the marks a printer keeps in a separate case) pay
 * high and stand dark on an inked block; the letters pay low and stand in colour on a dark one.
 */
export const SYMBOLS: Record<string, SymbolLook> = {
  H1: high('&', 'Ampersand', 0xff5a36),
  H2: high('§', 'Section', 0xffb224),
  H3: high('¶', 'Pilcrow', 0x3ddc84),
  H4: high('#', 'Hash', INK.paper),
  L1: low('R', 0xff9d85),
  L2: low('N', 0xffd27a),
  L3: low('E', 0x8fe8b6),
  L4: low('T', 0xe9ecdf),
  L5: low('A', 0xc9b08a),
  // The asterisk is the wildcard. The font draws it small and high: twice the size, moved down.
  W: { glyph: '*', name: 'Wild', tier: 'wild', block: INK.lime, ink: INK.olive, edge: null, weight: FONT.weight.bold, size: 1.3, dy: 0.27 },
  S: { glyph: '!', name: 'Scatter', tier: 'scatter', block: INK.fuchsia, ink: INK.ground, edge: null, weight: FONT.weight.bold, size: 0.7, dy: 0 },
};

/** A symbol the theme does not know (a math drop with a new id): a quiet block with its id's first letter. */
export const lookOf = (id: string): SymbolLook => SYMBOLS[id] ?? low(id.slice(0, 1), INK.dust, id);

/** Every character the canvas draws, for baking under the loader (docs/FONTS.md). */
export const GLYPHS = `${Object.values(SYMBOLS)
  .map((s) => s.glyph)
  .join('')}ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;+-×x/%!?&'()`;

/** A number as a CSS colour, for the few places that draw outside Pixi (the paytable tiles, the page). */
export const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
