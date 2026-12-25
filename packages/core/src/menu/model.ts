// The canvas menu's content, as data.
//
// A menu is a list of sections (SETTINGS, PAYTABLE, RULES, whatever a game adds), and a section
// is a list of blocks: headings, paragraphs, lists, tables, pictures, switches, sliders, choices,
// buttons. Nothing here draws and nothing here needs Pixi at run time: the layout (layout.ts)
// turns blocks into positioned draw operations, the painter (paint.ts) puts those on the canvas
// and the accessibility mirror (a11y.ts) writes the same blocks as real HTML for a screen reader.
// So one description of a rules page gives the picture, the keyboard path and the spoken text.
//
// Controls are bound to values, not to callbacks: a switch reads and writes a `MenuValue`, which
// is the shape of open-slot-ui's `Signal` (`get` / `set` / `subscribe`); a pixi-silk signal
// (`value` / `subscribe`) is accepted as well. The menu never keeps a copy of a setting.

import type { Container, Texture } from 'pixi.js';
import type { SilkGraphics } from 'pixi-silk';
import { bidiClass } from 'pixi-silk/text/bidi';

export type MenuDir = 'ltr' | 'rtl';
/** `auto` takes the direction from the first strong character of the text it applies to. */
export type MenuDirOption = MenuDir | 'auto';
/** Along the reading direction: `start` is the left in a left-to-right menu and the right in a right-to-left one. */
export type MenuAlign = 'start' | 'center' | 'end';

// ── values ──────────────────────────────────────────────────────────────────

/** A value that can be read and watched: open-slot-ui's `Signal` has this shape. */
export interface MenuReadable<T> {
  get(): T;
  subscribe(fn: (value: T) => void): () => void;
}

/** A value a control reads and writes. */
export interface MenuValue<T> extends MenuReadable<T> {
  set(next: T): void;
}

/** A pixi-silk signal, as far as the menu uses one. */
export interface MenuSignalLike<T> {
  value: T;
  subscribe(fn: (value: T, previous: T) => void): () => void;
}

export type MenuBinding<T> = MenuValue<T> | MenuSignalLike<T>;
/** Whether a control takes input: a constant, or a value that is watched. */
export type MenuFlag = boolean | MenuReadable<boolean> | MenuSignalLike<boolean>;

const isSilkSignal = <T>(b: MenuBinding<T> | MenuReadable<T>): b is MenuSignalLike<T> => !('get' in b) && 'value' in b;

/** One shape for both kinds of binding. */
export function bindingOf<T>(source: MenuBinding<T>): MenuValue<T> {
  if (!isSilkSignal(source)) return source;
  return {
    get: () => source.value,
    set: (next) => {
      source.value = next;
    },
    subscribe: (fn) => source.subscribe((value) => fn(value)),
  };
}

/** A flag as something to read and watch; a constant never changes, so its subscription is empty. */
export function flagOf(flag: MenuFlag | undefined, byDefault = true): MenuReadable<boolean> {
  if (flag === undefined || typeof flag === 'boolean') {
    const value = flag ?? byDefault;
    return { get: () => value, subscribe: () => () => {} };
  }
  if (isSilkSignal(flag)) return { get: () => flag.value, subscribe: (fn) => flag.subscribe((v) => fn(v)) };
  return flag;
}

/** A small value of the menu's own, for a game that has no signal library at hand. */
export function menuValue<T>(initial: T): MenuValue<T> {
  let value = initial;
  const subs = new Set<(value: T) => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const fn of [...subs]) fn(value);
    },
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
  };
}

// ── pictures ────────────────────────────────────────────────────────────────

/**
 * A picture: a texture, an image URL (loaded with Pixi's `Assets`), a display object, or a
 * function that makes one. Pass a function when the same picture shows more than once: one
 * display object can only be in one place.
 */
export type MenuImageSource = Texture | string | Container | (() => Container);

/** One path of a glyph on its grid: filled, or stroked when it has a width. */
export interface MenuGlyphPath {
  /** SVG path data. */
  d: string;
  /** Stroke width in grid units. Absent means the path is filled. */
  width?: number;
  cap?: 'butt' | 'round';
}

/** A vector glyph: paths on a square grid (24 units unless `box` says otherwise). */
export interface MenuGlyph {
  box?: number;
  /** The grid's origin (an SVG viewBox's min). Default 0. */
  origin?: number;
  paths: readonly MenuGlyphPath[];
}

/** Draws a glyph centred on (cx, cy), about `size` across. */
export type MenuIconPainter = (g: SilkGraphics, cx: number, cy: number, size: number, color: number, alpha: number) => void;

/** A glyph by name (see `MENU_GLYPHS` in icons.ts), as path data, or as a painter of your own. */
export type MenuIcon = string | MenuGlyph | MenuIconPainter;

// ── text ────────────────────────────────────────────────────────────────────

/**
 * A run of rich text. Text with a look (bold, italic, a colour), a link (`href` or `onPress`), or
 * an inline picture (`icon` or `image`) that flows with the words and follows right-to-left order
 * like a character.
 */
export interface MenuSpan {
  text?: string;
  bold?: boolean;
  italic?: boolean;
  /** `0xRRGGBB`. Default the block's colour. */
  color?: number;
  /** An inline glyph in place of text. */
  icon?: MenuIcon;
  /** An inline picture in place of text: a symbol, a coin. */
  image?: MenuImageSource;
  /** Size of the inline picture, in em. Default 1.25. */
  size?: number;
  /** What a screen reader says for the picture. */
  alt?: string;
  /** Makes the run a link that opens this address in a new tab. */
  href?: string;
  /** Makes the run a link that calls this. */
  onPress?: () => void;
}

/** Plain text, or rich text as a list of runs. `\n` starts a new line in both. */
export type MenuText = string | readonly MenuSpan[];

// ── blocks ──────────────────────────────────────────────────────────────────

interface BlockBase {
  /** A stable id: the accessibility proxies and tests find the block by it. */
  id?: string;
  /** Direction of this block's text. Default the menu's. */
  dir?: MenuDirOption;
}

export interface HeadingBlock extends BlockBase {
  type: 'heading';
  text: string;
  /** 1 is a section title with a rule under it, 2 and 3 are smaller. Default 1. */
  level?: 1 | 2 | 3;
  align?: MenuAlign;
}

export interface ParagraphBlock extends BlockBase {
  type: 'paragraph';
  text: MenuText;
  /** `dim` is secondary copy, `small` is fine print. Default `body`. */
  tone?: 'body' | 'dim' | 'small';
  align?: MenuAlign;
}

export interface ListBlock extends BlockBase {
  type: 'list';
  items: readonly MenuText[];
  /** Numbers in place of the small squares. */
  ordered?: boolean;
  /** A marker per item, in place of the square or the number. An empty one keeps the square. */
  markers?: readonly string[];
}

export interface MenuTableRow {
  /** The row's picture: a symbol. */
  image?: MenuImageSource;
  /** The row's name, beside the picture. */
  label?: string;
  /** One cell per column: what 3, 4, 5 of a kind pay. */
  cells: readonly string[];
}

export interface TableBlock extends BlockBase {
  type: 'table';
  /** Captions of the cell columns. */
  columns?: readonly string[];
  rows: readonly MenuTableRow[];
  /** Side of the row pictures, in pixels. Default the theme's (`space.image`). */
  imageSize?: number;
  /**
   * How cells sit in their columns: `end` for numbers, `start` for words. Default `auto`: a
   * column whose cells all read as numbers is `end`, any other is `start`.
   */
  align?: 'auto' | 'start' | 'end';
  /** Lets cell text wrap (a description beside a term). Default false: a cell is one line that shrinks. */
  wrap?: boolean;
}

export interface ImageBlock extends BlockBase {
  type: 'image';
  source: MenuImageSource;
  /** The box the picture is fitted into. Default its own size, no wider than the column. */
  width?: number;
  height?: number;
  /** What a screen reader says. */
  alt?: string;
  /** A line under the picture. */
  caption?: string;
  align?: MenuAlign;
  /** With `text`, the picture sits beside the copy (a symbol and what it does). */
  title?: string;
  text?: MenuText;
  /** Which side the picture takes when it sits beside the copy. Default `start`. */
  side?: 'start' | 'end';
}

interface ControlBase extends BlockBase {
  label: string;
  /** A second line under the label. */
  hint?: string;
  enabled?: MenuFlag;
}

export interface ToggleBlock extends ControlBase {
  type: 'toggle';
  /** A glyph beside the label, or one per state. */
  icon?: MenuIcon | { on: MenuIcon; off: MenuIcon };
  value: MenuBinding<boolean>;
}

export interface SliderBlock extends ControlBase {
  type: 'slider';
  icon?: MenuIcon;
  value: MenuBinding<number>;
  /** Default 0. */
  min?: number;
  /** Default 1. */
  max?: number;
  /** Default a twentieth of the range. */
  step?: number;
  /** The readout beside the label. Default a percentage of the range. */
  format?: (value: number) => string;
}

export interface MenuChoiceOption {
  value: string;
  label: string;
}

export interface ChoiceBlock extends ControlBase {
  type: 'choice';
  options: readonly MenuChoiceOption[];
  value: MenuBinding<string>;
}

export interface ActionBlock extends ControlBase {
  type: 'action';
  icon?: MenuIcon;
  onPress: () => void;
  /** Close the menu before the callback runs (a row that opens something else). Default false. */
  closes?: boolean;
  /** `row` is a menu row, `accent` a filled button, `danger` a row in the warning colour. Default `row`. */
  tone?: 'row' | 'accent' | 'danger';
}

export interface DividerBlock {
  type: 'divider';
}

export interface SpacerBlock {
  type: 'spacer';
  /** Pixels. Default the theme's gap. */
  size?: number;
}

export interface CalloutBlock extends BlockBase {
  type: 'callout';
  title?: string;
  text: MenuText;
  tone?: 'info' | 'accent' | 'warning';
}

export interface GroupBlock extends BlockBase {
  type: 'group';
  title?: string;
  content: readonly MenuBlock[];
  /** Lay the children out side by side, one per column, while each column keeps a readable width. */
  columns?: number;
}

/** What a custom block is told when it is built or painted. Positions are in the page's own space. */
export interface MenuCustomContext {
  x: number;
  y: number;
  width: number;
  height: number;
  dir: MenuDir;
  /** The resolved theme (see theme.ts). */
  theme: unknown;
}

export interface CustomBlock extends BlockBase {
  type: 'custom';
  /** Height of the block, or a function of the width it gets. */
  height: number | ((width: number) => number);
  /** Width, when it should not take the whole column. */
  width?: number | ((available: number) => number);
  align?: MenuAlign;
  /** Paint into the page's shared graphics: no extra draw call. Shapes go at (ctx.x, ctx.y). */
  paint?: (g: SilkGraphics, ctx: MenuCustomContext) => void;
  /** Or return a display object of your own; it is placed at (ctx.x, ctx.y). */
  build?: (ctx: MenuCustomContext) => Container;
  /** What a screen reader says in its place. */
  alt?: string;
}

export type MenuControlBlock = ToggleBlock | SliderBlock | ChoiceBlock | ActionBlock;

export type MenuBlock =
  | HeadingBlock
  | ParagraphBlock
  | ListBlock
  | TableBlock
  | ImageBlock
  | ToggleBlock
  | SliderBlock
  | ChoiceBlock
  | ActionBlock
  | DividerBlock
  | SpacerBlock
  | CalloutBlock
  | GroupBlock
  | CustomBlock;

export interface MenuSection {
  id: string;
  /** The tab's caption. */
  title: string;
  icon?: MenuIcon;
  content: readonly MenuBlock[];
  /** Direction of this section's text, when it differs from the menu's. */
  dir?: MenuDirOption;
}

// ── helpers ─────────────────────────────────────────────────────────────────

const RICH = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

/**
 * Rich text from a little markup: `**bold**`, `*italic*`, `[a link](https://…)`. Everything else
 * is text as written. open-slot-ui's rules copy uses the same `**bold**`.
 */
export function rich(markup: string): MenuSpan[] {
  const out: MenuSpan[] = [];
  let from = 0;
  for (const m of markup.matchAll(RICH)) {
    const at = m.index ?? 0;
    if (at > from) out.push({ text: markup.slice(from, at) });
    if (m[1] !== undefined) out.push({ text: m[1], bold: true });
    else if (m[2] !== undefined) out.push({ text: m[2], italic: true });
    else if (m[3] !== undefined && m[4] !== undefined) out.push({ text: m[3], href: m[4] });
    from = at + m[0].length;
  }
  if (from < markup.length) out.push({ text: markup.slice(from) });
  return out;
}

/** True when the markup holds something `rich()` would style. */
export const hasMarkup = (text: string): boolean => text.search(RICH) >= 0;

/** A text without its looks: what a screen reader says, and what direction detection reads. */
export function plainText(text: MenuText | undefined): string {
  if (text === undefined) return '';
  if (typeof text === 'string') return text;
  return text.map((s) => s.text ?? s.alt ?? '').join('');
}

/** Every word a block shows, in reading order. */
export function blockText(block: MenuBlock): string {
  switch (block.type) {
    case 'heading':
      return block.text;
    case 'paragraph':
      return plainText(block.text);
    case 'list':
      return block.items.map(plainText).join('\n');
    case 'table':
      return [...(block.columns ?? []), ...block.rows.flatMap((r) => [r.label ?? '', ...r.cells])].join(' ');
    case 'image':
      return [block.title ?? '', plainText(block.text), block.caption ?? '', block.alt ?? ''].filter(Boolean).join('\n');
    case 'toggle':
    case 'slider':
    case 'action':
      return [block.label, block.hint ?? ''].filter(Boolean).join('\n');
    case 'choice':
      return [block.label, block.hint ?? '', ...block.options.map((o) => o.label)].filter(Boolean).join('\n');
    case 'callout':
      return [block.title ?? '', plainText(block.text)].filter(Boolean).join('\n');
    case 'group':
      return [block.title ?? '', ...block.content.map(blockText)].filter(Boolean).join('\n');
    case 'custom':
      return block.alt ?? '';
    default:
      return '';
  }
}

/** The direction of the first strong character (a letter that reads one way), or null when there is none. */
export function strongDir(text: string): MenuDir | null {
  for (const ch of text) {
    const type = bidiClass(ch.codePointAt(0) ?? 0);
    if (type === 'L') return 'ltr';
    if (type === 'R' || type === 'AL') return 'rtl';
  }
  return null;
}

/** `auto` resolved against a sample of the text it applies to. */
export function resolveDir(option: MenuDirOption | undefined, sample: string, fallback: MenuDir = 'ltr'): MenuDir {
  if (option === 'ltr' || option === 'rtl') return option;
  return strongDir(sample) ?? fallback;
}

/**
 * The direction of a whole menu left on `auto`: that of its first section title or text with a
 * strong character. The menu's own title is asked last: it is the game's name, a brand that often
 * stays in Latin letters in an Arabic build, and must not turn the whole menu around.
 */
export function menuDir(option: MenuDirOption | undefined, sections: readonly MenuSection[], title = ''): MenuDir {
  if (option === 'ltr' || option === 'rtl') return option;
  for (const s of sections) {
    const d = strongDir(s.title) ?? strongDir(s.content.map(blockText).join('\n'));
    if (d) return d;
  }
  return strongDir(title) ?? 'ltr';
}

/** Pictographs (emoji): glyph shapes draw them in one colour, so text holding one is drawn as a SilkText. */
const EMOJI = /\p{Extended_Pictographic}/u;
export const hasEmoji = (text: string): boolean => EMOJI.test(text);

/** Controls of a block list, in reading order, groups included. */
export function controlsOf(blocks: readonly MenuBlock[]): MenuControlBlock[] {
  const out: MenuControlBlock[] = [];
  for (const b of blocks) {
    if (b.type === 'toggle' || b.type === 'slider' || b.type === 'choice' || b.type === 'action') out.push(b);
    else if (b.type === 'group') out.push(...controlsOf(b.content));
  }
  return out;
}

/**
 * The id a control goes by: its own, or one from its type and its place among the section's
 * controls. The layout and the accessibility mirror both use it, so a focused proxy finds its row.
 */
export const controlId = (block: MenuControlBlock, index: number): string => block.id ?? `${block.type}-${index}`;

/** A slider's value from a position along its track, 0 at the start and 1 at the end. */
export function sliderValueAt(block: SliderBlock, t: number): number {
  const min = block.min ?? 0;
  const max = block.max ?? 1;
  const step = block.step ?? (max - min) / 20;
  const raw = min + Math.max(0, Math.min(1, t)) * (max - min);
  const snapped = step > 0 ? Math.round((raw - min) / step) * step + min : raw;
  // Rounding to the step's own precision keeps 0.1 + 0.2 from reading 0.30000000000000004.
  return Math.max(min, Math.min(max, Number(snapped.toFixed(6))));
}

/** Where a slider's value sits along its track, 0 to 1. */
export function sliderPosition(block: SliderBlock, value: number): number {
  const min = block.min ?? 0;
  const max = block.max ?? 1;
  return max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
}

/** The readout beside a slider's label. */
export function sliderText(block: SliderBlock, value: number): string {
  return block.format ? block.format(value) : `${Math.round(sliderPosition(block, value) * 100)}%`;
}
