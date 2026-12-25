// The look, in one place: every colour, stroke width and font the game draws with. A symbol is a
// flat square block with the symbol's id on it. Corners are square, strokes are hard, nothing glows.
//
// The symbols come from the math's `settings.config`: `setSymbols` gives each a look by its kind.
// To give a symbol art of your own, change `lookFor` here and `paintBlock` in scene/TypeSymbol.ts.

export const FONT = {
  /** The CSS family, as `@fontsource-variable/stack-sans-notch` registers it. */
  family: 'Stack Sans Notch Variable',
  /** The stack the HUD and the canvas text use. */
  stack: '"Stack Sans Notch Variable", system-ui, sans-serif',
  weight: { medium: 500, bold: 700 },
} as const;

export const INK = {
  /** The ground everything stands on, and the type on a light block. */
  ground: 0x0c0e09,
  /** The bed the board lies in, and a quiet block. */
  bed: 0x090a06,
  block: 0x191c14,
  /** Hairlines and the edge of quiet panels. */
  rule: 0x2b3020,
  /** Quiet captions and the low symbols. */
  dust: 0x8a917a,
  paper: 0xf3f6e8,
  /** The accent, and the type that goes on it. */
  lime: 0xdcfa43,
  olive: 0x2e3b00,
  /** The scatter. */
  fuchsia: 0xff3ea5,
} as const;

export const STROKE = {
  /** The edge of a symbol block. */
  block: 4,
  /** The stroke around a winning block. */
  flash: 8,
  /** The line drawn through a winning payline. */
  line: 10,
  panel: 6,
  hair: 2,
} as const;

export type Kind = 'high' | 'mid' | 'low' | 'wild' | 'scatter';

export interface SymbolLook {
  /** What is written on the block, and what the paytable calls it. */
  text: string;
  name: string;
  kind: Kind;
  block: number;
  ink: number;
  /** The block's edge, or null for none (a light block needs none on a dark ground). */
  edge: number | null;
  /** The text's size as a share of the block's height. */
  size: number;
}

export interface SymbolFacts {
  id: string;
  name?: string;
  kind?: string;
}

/** The id as it is written on a block: the id itself up to four characters, else the start of the name. */
const short = (s: SymbolFacts): string => (s.id.length <= 4 ? s.id : (s.name ?? s.id).slice(0, 3)).toUpperCase();
const SIZE = [0.56, 0.56, 0.46, 0.34, 0.27];

const BLOCKS: Record<Kind, Pick<SymbolLook, 'block' | 'ink' | 'edge'>> = {
  high: { block: INK.paper, ink: INK.ground, edge: null },
  mid: { block: INK.block, ink: INK.paper, edge: INK.paper },
  low: { block: INK.block, ink: INK.dust, edge: INK.rule },
  wild: { block: INK.lime, ink: INK.olive, edge: null },
  scatter: { block: INK.fuchsia, ink: INK.ground, edge: null },
};

/** A symbol's look from what the config says of it. A kind the game does not know is drawn as a low symbol. */
export function lookFor(s: SymbolFacts): SymbolLook {
  const kind = s.kind && s.kind in BLOCKS ? (s.kind as Kind) : 'low';
  const text = short(s);
  return { text, name: s.name ?? s.id, kind, size: SIZE[text.length] ?? 0.27, ...BLOCKS[kind] };
}

const looks = new Map<string, SymbolLook>();

/** The symbols of this session's math. `wild` and `scatter` are the ids the config names for them. */
export function setSymbols(symbols: readonly SymbolFacts[], wild?: string, scatter?: string): void {
  looks.clear();
  for (const s of symbols) looks.set(s.id, lookFor({ ...s, kind: s.id === wild ? 'wild' : s.id === scatter ? 'scatter' : s.kind }));
}

export const lookOf = (id: string): SymbolLook => looks.get(id) ?? lookFor({ id });

/** Every character the canvas draws, for baking under the loader (docs/FONTS.md). */
export const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;+-×x/%!?&'()";

/** A number as a CSS colour, for the places that draw outside Pixi (the paytable tiles, the bar). */
export const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
