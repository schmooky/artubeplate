// A line of type for a transition: what the player reads while the screen is covered.
//
//   panelWipe({ message: '3 {scatter} FREE SPINS' })                              // a token with no object stays text
//   seam({ message: { text: say('wildsStay'), inlines: { wild: () => new WildSymbol() } } })
//   plate({ message: { text: '{coin} {coin} {coin}', inlines: { coin: Texture.from('coin') }, size: 0.2 } })
//
// The text is a pixi-silk `SilkRichText`: one draw call for the glyphs, and every `{name}` listed
// under `inlines` is a box that flows, wraps and follows right-to-left order like a character.
// An inline is a texture, a display object of the game (shown once and handed back as it was
// found) or a function that makes one (called once per token, and what it made is destroyed).
//
// It always fits: the type is set at `size` (a share of the screen's shorter side), wrapped at
// `maxWidth`, made smaller until the block is no taller than `maxHeight`, and scaled as a whole
// if one word is still too wide. The string is taken as it is, so pass a translated one. Arabic
// and Hebrew are ordered by pixi-silk. A value of unknown direction put into a sentence (a
// player's name) goes between U+2068 and U+2069.

import { Container, Sprite, Texture, type ColorSource } from 'pixi.js';
import { SilkRichText, type InlineAlign, type RichInline, type TextAlign, type TextDirection } from 'pixi-silk/text';
import { typography } from '../ui/typography';

/** What stands in for a `{name}` token: a texture, the game's own object, or a function that makes one per token. */
export type TransitionInlineSource = Texture | Container | (() => Container);

export interface TransitionInline {
  object: TransitionInlineSource;
  /** Its height in ems (1 = the font size). Its width follows its shape. Default 1. */
  height?: number;
  /** Space on each side, in ems. Default 0.12. */
  margin?: number;
  /** How it sits on the line. Default `middle`: centred on the capitals and digits. */
  align?: InlineAlign;
}

export interface TransitionMessage {
  /** The line, with `{name}` where an inline goes. `\n` starts a new line. */
  text: string;
  /** The objects by name. A name that is not listed stays in the text as it was written. */
  inlines?: Record<string, TransitionInlineSource | TransitionInline>;
  /** Default: the game's typography. */
  fontFamily?: string;
  /** Default 900. */
  fontWeight?: string | number;
  /** The font size as a share of the screen's shorter side. Default 0.11. */
  size?: number;
  /** Default off white (0xf3f6e8). */
  fill?: ColorSource;
  /** Default `center`. */
  align?: TextAlign;
  /** `ltr`, `rtl` or `auto` (from the first strong character). Default `auto`. */
  direction?: TextDirection;
  /** Space after each character, in ems. Default 0. */
  letterSpacing?: number;
  /** The most room the block takes, as shares of the screen. Defaults 0.86 and 0.7. */
  maxWidth?: number;
  maxHeight?: number;
  /** Seconds it stays up. Default: from its length (`messageHold`). */
  hold?: number;
  /** `stamp` lands it from a little larger in a tenth of a second, `cut` just shows it. Default `stamp`. */
  enter?: 'stamp' | 'cut';
}

export const MESSAGE_FILL = 0xf3f6e8;

// The names pixi-silk reads: letters, digits, underscore, hyphen.
const TOKEN = /\{([\w-]+)\}/g;

/** The names of the `{name}` tokens in a text, in order. */
export function messageTokens(text: string): string[] {
  return [...text.matchAll(TOKEN)].map((m) => m[1]!);
}

/** A message as options, whatever was passed. An empty text is no message. */
export function toMessage(message: string | TransitionMessage | undefined): TransitionMessage | null {
  const m = typeof message === 'string' ? { text: message } : message;
  return m && m.text.trim() ? m : null;
}

/**
 * Seconds a message needs to be read: 0.5 plus 0.045 per character, an inline counting as two,
 * never under 0.7 or over 2.4.
 */
export function messageHold(message: string | TransitionMessage): number {
  const m = typeof message === 'string' ? { text: message } : message;
  if (m.hold !== undefined) return Math.max(0, m.hold);
  const known = m.inlines ?? {};
  const length = m.text
    .replace(TOKEN, (whole, name: string) => (name in known ? '##' : whole))
    .replace(/\s+/g, ' ')
    .trim().length;
  if (!length) return 0;
  return Math.min(2.4, Math.max(0.7, 0.5 + 0.045 * length));
}

export interface Size {
  width: number;
  height: number;
}

/**
 * The font size and the scale at which a block fits a box. `measure` lays the text out at a
 * font size (wrapped at the box's width) and says how big it came out. The size goes down while
 * the block is too tall, as far as `floor` times the first size. What is still too big after
 * that (one long word, a wall of text) is scaled down as a whole.
 */
export function fitMessage(measure: (fontSize: number) => Size, box: Size, fontSize: number, floor = 0.4): { fontSize: number; scale: number } {
  const least = fontSize * floor;
  let size = fontSize;
  let got = measure(size);
  for (let i = 0; i < 6; i++) {
    const wide = got.width > box.width + 0.5;
    const tall = got.height > box.height + 0.5;
    if ((!wide && !tall) || size <= least) break;
    // A block of wrapped lines: its height goes with the square of the font size.
    const k = Math.min(wide ? box.width / got.width : 1, tall ? Math.sqrt(box.height / got.height) : 1);
    size = Math.max(least, size * Math.min(0.94, Math.max(0.5, k)));
    got = measure(size);
  }
  const scale = Math.min(1, box.width / Math.max(got.width, 1e-6), box.height / Math.max(got.height, 1e-6));
  return { fontSize: size, scale };
}

export interface BuiltMessage {
  /** Centred on its origin: put it where the middle of the text goes. */
  readonly view: Container;
  readonly rich: SilkRichText;
  /** The block's size on screen, after the fit. */
  readonly width: number;
  readonly height: number;
  /** Free it. The game's own inline objects go back where they were. */
  destroy(): void;
}

interface Found {
  object: Container;
  parent: Container | null;
  index: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  visible: boolean;
}

const isInline = (v: TransitionInlineSource | TransitionInline): v is TransitionInline => typeof v === 'object' && !(v instanceof Texture) && !(v instanceof Container);

/** Options that keep the text on one line and leave its size alone (the band's repeating line). */
export interface MessageBuild {
  /** One line, no fit: the caller sizes it. */
  line?: boolean;
  /** The font size in pixels instead of `size`. */
  fontSize?: number;
  /** The text to draw instead of `message.text` (the same tokens). */
  text?: string;
  /** More inlines, by name. */
  extra?: Record<string, TransitionInline>;
}

/** Build the text for a screen of `screen` pixels. Add `view` to the stage and it draws. */
export function buildMessage(message: TransitionMessage, screen: Size, build: MessageBuild = {}): BuiltMessage {
  const text = build.text ?? message.text;
  const used = new Set(messageTokens(text));
  const found: Found[] = [];
  const defs: Array<{ name: string; inline: TransitionInline; object: Container | (() => Container) }> = [];
  for (const [name, value] of Object.entries({ ...message.inlines, ...build.extra })) {
    if (!used.has(name)) continue;
    const inline = isInline(value) ? value : { object: value };
    const source = inline.object;
    let object: Container | (() => Container);
    if (source instanceof Texture) object = () => new Sprite(source);
    else if (typeof source === 'function') object = source;
    else {
      object = source;
      found.push({ object: source, parent: source.parent, index: source.parent ? source.parent.getChildIndex(source) : 0, x: source.x, y: source.y, sx: source.scale.x, sy: source.scale.y, visible: source.visible });
    }
    defs.push({ name, inline, object });
  }
  // Sizes in ems are pixels to pixi-silk, so the table is made again for every font size.
  const inlinesAt = (fontSize: number): Record<string, RichInline> => {
    const out: Record<string, RichInline> = {};
    for (const d of defs) out[d.name] = { object: d.object, height: (d.inline.height ?? 1) * fontSize, margin: (d.inline.margin ?? 0.12) * fontSize, align: d.inline.align ?? 'middle' };
    return out;
  };

  const box = { width: screen.width * (message.maxWidth ?? 0.86), height: screen.height * (message.maxHeight ?? 0.7) };
  const first = Math.max(8, build.fontSize ?? Math.round(Math.min(screen.width, screen.height) * (message.size ?? 0.11)));
  const spacing = message.letterSpacing ?? 0;
  const rich = new SilkRichText({
    text,
    anchor: 0.5,
    fontFamily: message.fontFamily ?? typography().fontFamily,
    fontWeight: message.fontWeight ?? 900,
    fontSize: first,
    fill: message.fill ?? MESSAGE_FILL,
    align: message.align ?? 'center',
    direction: message.direction ?? 'auto',
    letterSpacing: spacing * first,
    wordWrap: !build.line,
    wordWrapWidth: box.width,
    inlines: inlinesAt(first),
  });
  const view = new Container({ label: 'transition-message' });
  view.addChild(rich);

  const measure = (fontSize: number): Size => {
    const t = rich.textObject;
    if (t.fontSize !== fontSize) {
      t.set({ fontSize, letterSpacing: spacing * fontSize });
      rich.inlines = inlinesAt(fontSize);
    }
    rich.sync();
    const layout = t.layout;
    return { width: layout.width, height: layout.height };
  };
  let size = measure(first);
  let scale = 1;
  if (!build.line) {
    const fit = fitMessage(measure, box, first);
    size = measure(fit.fontSize);
    scale = fit.scale;
    view.scale.set(scale);
  }

  return {
    view,
    rich,
    width: size.width * scale,
    height: size.height * scale,
    destroy() {
      if (view.destroyed) return;
      // The placer destroys what the factories made and takes the game's own objects out.
      view.destroy({ children: true });
      for (const f of found) {
        const o = f.object;
        if (o.destroyed) continue;
        o.position.set(f.x, f.y);
        o.scale.set(f.sx, f.sy);
        o.visible = f.visible;
        if (f.parent && !f.parent.destroyed) f.parent.addChildAt(o, Math.min(f.index, f.parent.children.length));
      }
    },
  };
}
