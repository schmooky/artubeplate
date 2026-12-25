// The look of an intro page: a built-in look and a theme over it. Four looks ship:
//
//   plate     the default: a dark square rect with a hard stroke. The picture, a caption, a short
//             bar in the accent and the text. No gradient, no glow, no shadow, nothing moves
//   framed    a metal frame in the accent, a deep gradient back lit from the top,
//             the picture breaking out over the top edge with light rays behind it, the caption
//             on a name plate, numbers in the text picked out in the accent
//   glass     a pane of frosted glass with a bright rim, the picture inside, a soft glow
//   minimal   no frame: the picture, a caption, a short accent bar and the text
//
// A theme changes any of it: the accent and the colours, the radius, the padding, the fonts, the
// prompt ("Tap to continue" on touch, "Click to continue" with a mouse), the scrim behind the page,
// the idle motion and the pager dots. Pure (no pixi import at run time), so it runs in tests.

import type { TextStyleOptions } from 'pixi.js';
import type { IntroOrientation } from './intro-layout';
import { say } from '../i18n';
import { activeTheme } from '../theme/active';

export type IntroLook = 'plate' | 'framed' | 'glass' | 'minimal';

export const INTRO_LOOKS: readonly IntroLook[] = ['plate', 'framed', 'glass', 'minimal'];

export interface IntroColors {
  /** The card's back, top and bottom. Default: the accent sunk into near-black. */
  back: [number, number];
  /** The frame (`framed`), or the stroke of the rect (`plate`). Default: the accent; a quiet rule for `plate`. */
  frame: number;
  /** The card's caption. */
  title: number;
  /** The card's text. */
  text: number;
  /** Numbers and `**marked**` words in the text. Default: the accent, lightened. */
  highlight: number;
  /** The light behind the picture. Default: the accent. */
  glow: number;
  /** The page's title (the game's name when it has no logo). */
  pageTitle: number;
  /** "Tap to continue". */
  prompt: number;
}

export interface IntroPromptTheme {
  /** Said on a touch screen. Default "Tap to continue". */
  tap?: string;
  /** Said with a mouse. Default "Click to continue". */
  click?: string;
  /** How it waits: `pulse` (it breathes and grows a little), `fade` (it breathes), `none`. Default `pulse`. */
  motion?: 'pulse' | 'fade' | 'none';
}

/** Text styles over the look's own. Sizes are landscape design units; portrait sets type 1.4× larger. */
export interface IntroFonts {
  /** One family for every text of the page. Default: the typography's (`configureTypography`). */
  family?: string;
  /** The card's caption. */
  title?: Partial<TextStyleOptions>;
  /** The card's text. */
  text?: Partial<TextStyleOptions>;
  /** The page's title. */
  pageTitle?: Partial<TextStyleOptions>;
  /** The line under the page's title. */
  subtitle?: Partial<TextStyleOptions>;
  /** "Tap to continue". */
  prompt?: Partial<TextStyleOptions>;
}

export interface IntroTheme {
  /** The built-in look the rest goes over. Default `plate`. */
  look?: IntroLook;
  /** The one colour the look is built from: the frame, the glow, the highlights, the dots. */
  accent?: number;
  colors?: Partial<IntroColors>;
  /** Corner radius of a card, landscape design units. */
  radius?: number;
  /** Space kept clear at a card's edges, landscape design units (×1.3 in portrait). */
  padding?: number;
  /** Width of the frame (`framed`) or of the rect's stroke (`plate`), landscape design units. */
  frame?: number;
  fonts?: IntroFonts;
  prompt?: IntroPromptTheme;
  /**
   * What the text picks out in the highlight colour: `numbers` (5,000×, ×2, 10), your own
   * pattern, or `false`. Words between `**` are picked out whatever this says. Default `numbers`.
   */
  highlight?: 'numbers' | RegExp | false;
  /** How far the picture reaches above the card's top edge, a share of the card's height. */
  bleed?: number;
  /** Light rays behind the picture. */
  rays?: boolean;
  /** Motion inside the cards: the picture pops as its card arrives, then floats; the light breathes, a shine runs over the frame. Default false: a card arrives as it is and stays still. */
  idle?: boolean;
  /** Darkens the backdrop behind the page, 0 to 1. */
  scrim?: number;
  /** Pager dots under a paged layout (the carousel on a phone). Default true. */
  dots?: boolean;
}

/** A theme with nothing left to default. */
export interface IntroResolvedTheme {
  look: IntroLook;
  accent: number;
  colors: IntroColors;
  radius: number;
  padding: number;
  frame: number;
  fonts: IntroFonts;
  prompt: Required<IntroPromptTheme>;
  highlight: 'numbers' | RegExp | false;
  bleed: number;
  rays: boolean;
  idle: boolean;
  scrim: number;
  dots: boolean;
}

type LookDefaults = Omit<IntroResolvedTheme, 'colors' | 'fonts' | 'prompt' | 'highlight' | 'look'> & { colors: (accent: number) => IntroColors };

/** Mix two colours: `t` = 0 is `a`, 1 is `b`. */
export function mixColor(a: number, b: number, t: number): number {
  const ch = (c: number, s: number): number => (c >> s) & 255;
  const m = (s: number): number => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

const LOOKS: Record<IntroLook, LookDefaults> = {
  plate: {
    accent: 0xdcfa43,
    radius: 0,
    padding: 26,
    frame: 2,
    bleed: 0,
    rays: false,
    idle: false,
    scrim: 0.86,
    dots: true,
    colors: (a) => ({
      back: [0x13160e, 0x13160e],
      frame: 0x2b3020,
      title: 0xf3f6e8,
      text: 0xc9cdbb,
      highlight: a,
      glow: a,
      pageTitle: 0xf3f6e8,
      prompt: 0xf3f6e8,
    }),
  },
  framed: {
    accent: 0xf2c14e,
    radius: 26,
    padding: 28,
    frame: 7,
    bleed: 0.07,
    rays: true,
    idle: false,
    scrim: 0.45,
    dots: true,
    colors: (a) => ({
      back: [mixColor(a, 0x14121c, 0.8), 0x09080d],
      frame: a,
      title: mixColor(a, 0xffffff, 0.62),
      text: 0xe9e4da,
      highlight: mixColor(a, 0xffffff, 0.22),
      glow: a,
      pageTitle: mixColor(a, 0xffffff, 0.55),
      prompt: 0xffffff,
    }),
  },
  glass: {
    accent: 0x7fd6ff,
    radius: 34,
    padding: 30,
    frame: 2,
    bleed: 0,
    rays: false,
    idle: false,
    scrim: 0.35,
    dots: true,
    colors: (a) => ({
      back: [0xffffff, mixColor(a, 0xffffff, 0.5)],
      frame: 0xffffff,
      title: 0xffffff,
      text: 0xe8eef5,
      highlight: mixColor(a, 0xffffff, 0.15),
      glow: a,
      pageTitle: 0xffffff,
      prompt: 0xffffff,
    }),
  },
  minimal: {
    accent: 0xffd166,
    radius: 22,
    padding: 26,
    frame: 0,
    bleed: 0,
    rays: false,
    idle: false,
    scrim: 0.5,
    dots: true,
    colors: (a) => ({
      back: [0x0c0d12, 0x0c0d12],
      frame: a,
      title: 0xffffff,
      text: 0xd9dde4,
      highlight: a,
      glow: a,
      pageTitle: 0xffffff,
      prompt: 0xffffff,
    }),
  },
};

/** The theme a scene draws with: the look's defaults, the accent, then the game's changes. */
export function resolveIntroTheme(theme: IntroLook | IntroTheme | undefined, accent?: number): IntroResolvedTheme {
  const t: IntroTheme = typeof theme === 'string' ? { look: theme } : (theme ?? {});
  const look: IntroLook = t.look && LOOKS[t.look] ? t.look : 'plate';
  const base = LOOKS[look];
  // The game's theme (`createArtubeGame({ theme })`) stands under the page's own. `plate` takes
  // all of it. The other looks are built from their accent: they take the accent and the fonts.
  const kit: IntroTheme = activeTheme()?.intro ?? {};
  const flat: IntroTheme = look === 'plate' ? kit : {};
  const a = t.accent ?? accent ?? kit.accent ?? base.accent;
  return {
    look,
    accent: a,
    colors: { ...base.colors(a), ...flat.colors, ...t.colors },
    radius: t.radius ?? flat.radius ?? base.radius,
    padding: t.padding ?? base.padding,
    frame: t.frame ?? flat.frame ?? base.frame,
    fonts: { ...kit.fonts, ...t.fonts },
    prompt: { tap: t.prompt?.tap ?? say('intro_tap'), click: t.prompt?.click ?? say('intro_click'), motion: t.prompt?.motion ?? 'pulse' },
    highlight: t.highlight ?? 'numbers',
    bleed: Math.max(0, Math.min(0.4, t.bleed ?? base.bleed)),
    rays: t.rays ?? base.rays,
    idle: t.idle ?? base.idle,
    scrim: Math.max(0, Math.min(1, t.scrim ?? base.scrim)),
    dots: t.dots ?? base.dots,
  };
}

/** Type for a look: flat in `plate` (no outline, no drop shadow), the role's own in the others. */
export const introType = (look: IntroLook): Partial<TextStyleOptions> => (look === 'plate' ? { stroke: { width: 0 }, dropShadow: false } : {});

/** Portrait sets type and spacing this much larger than landscape. */
export const PORTRAIT_TYPE = 1.4;

/** A landscape size for this orientation. */
export const forOrientation = (size: number, orientation: IntroOrientation, k = PORTRAIT_TYPE): number => (orientation === 'portrait' ? Math.round(size * k) : size);

/** 5,000×, ×2, 1.5×, 10, 25%: a number, with its multiplier sign or percent. */
const NUMBERS = /(?:×|x(?=\d))?\d+(?:[.,]\d{3})*(?:\.\d+)?(?:×|%|x\b)?/g;

/**
 * Ties a short last word to the word before it with a no-break space, so a card's text never
 * ends on a lone "×3." line. Only words of up to `maxChars` count as short.
 */
export function keepLastWord(text: string, maxChars = 3): string {
  const at = text.lastIndexOf(' ');
  if (at <= 0 || !text.slice(0, at).trim().includes(' ')) return text;
  // Measured without tags and closing punctuation: "×3." counts as two characters
  const last = text.slice(at + 1).replace(/<[^>]*>/g, '').replace(/[.,!?;:…)]+$/, '');
  if (last.length === 0 || last.length > maxChars || last.includes('\n')) return text;
  return `${text.slice(0, at)}\u00a0${text.slice(at + 1)}`;
}

/** The tag the highlighted runs are wrapped in (a pixi `tagStyles` key). */
export const HIGHLIGHT_TAG = 'hi';

/**
 * The text with its highlights marked for pixi's `tagStyles`: words between `**` always, else
 * what the rule finds. `tagged` is false when nothing was marked (the text is then unchanged).
 */
export function introHighlight(text: string, rule: IntroResolvedTheme['highlight']): { text: string; tagged: boolean } {
  const open = `<${HIGHLIGHT_TAG}>`;
  const close = `</${HIGHLIGHT_TAG}>`;
  // A `<` of the text's own would read as a tag once tags are on.
  const safe = (s: string): string => s.replace(/</g, '‹');
  if (/\*\*[^*]+\*\*/.test(text)) return { text: safe(text).replace(/\*\*([^*]+)\*\*/g, `${open}$1${close}`), tagged: true };
  if (rule === false) return { text, tagged: false };
  const pattern = rule === 'numbers' ? NUMBERS : new RegExp(rule.source, rule.flags.includes('g') ? rule.flags : `${rule.flags}g`);
  pattern.lastIndex = 0;
  let tagged = false;
  const out = safe(text).replace(pattern, (m) => {
    if (!m) return m;
    tagged = true;
    return `${open}${m}${close}`;
  });
  return tagged ? { text: out, tagged } : { text, tagged: false };
}
