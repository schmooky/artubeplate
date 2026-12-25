// The studio theme: one file a designer edits (`artubeplate.theme.json`), and what it compiles to.
//
// The file names colours by role, one font, the shape and a few motion numbers. The compiler
// (./compile) turns it into one part per consumer of the kit, each in that consumer's own type.
// A part holds only what the file set: a key left out of the file keeps that consumer's default,
// so an empty file changes nothing.

import type { DeepPartial, Theme as BarTokens } from '@open-slot-ui/core';
import type { ThemeData as SilkTextTheme } from 'pixi-silk/i18n';
import type { SilkHudTheme } from '../hud/silk-hud';
import type { MenuThemeInput } from '../menu/theme';
import type { IntroTheme } from '../scenes/intro-theme';
import type { AnnouncerTheme } from '../ui/announcers/theme';
import type { TypographyConfig } from '../ui/typography';
import type { StudioSplashLook } from '../game/splash-markup';

/** Colours by role, as `#rgb` or `#rrggbb`. */
export interface StudioThemeColors {
  /** What everything stands on: the page, the loading screens, the bar's plate, the menu's veil, a transition's cover. */
  ground?: string;
  /** Panels: the menu, the bar's sheets, an intro card. Raised parts are this, mixed a step toward `text`. */
  surface?: string;
  /** Hairlines: the menu's dividers, the stroke of an intro card, the edge of the bar's buttons. */
  line?: string;
  /** Body text and titles. */
  text?: string;
  /** Captions and what is switched off. */
  muted?: string;
  /** What is on, selected or pressed, and the loading bar. */
  accent?: string;
  /** Text on the accent. */
  onAccent?: string;
  /** The second colour: the buy button and the free spins. */
  feature?: string;
  /** Text on the feature colour. */
  onFeature?: string;
  /** A destructive action. */
  danger?: string;
}

/** One font file of the family. */
export interface StudioThemeFontFile {
  /** Relative to the theme file. `.woff2`, `.woff`, `.ttf` or `.otf`. */
  path: string;
  /** One weight (`700`) or the range of a variable font (`"200 700"`). Default 400. */
  weight?: number | string;
  /** Default `normal`. */
  style?: 'normal' | 'italic';
}

export interface StudioThemeFont {
  /** The CSS family name, as the font files or the package register it. */
  family?: string;
  /** An npm package whose main file is the font's CSS (`@fontsource/montserrat`). */
  package?: string;
  /** Font files of your own. The Vite plugin emits them with hashed names and an `@font-face` rule each. */
  files?: StudioThemeFontFile[];
  /** The weight each kind of text is set in. */
  weights?: {
    /** Body copy of the menu. */
    body?: number;
    /** Bold runs in the menu. */
    strong?: number;
    /** Headings of the menu. */
    heading?: number;
    /** Announcers and baked text. */
    display?: number;
  };
  /** Weights the game's own canvas text draws with: loaded and baked with the others. */
  extraWeights?: number[];
  /** Families after yours in the stack. Default `system-ui, sans-serif`. */
  fallback?: string;
  /** Characters beyond basic Latin that the game shows: loaded, baked and checked against the font. */
  glyphs?: string;
}

export interface StudioThemeShape {
  /** Corner radius in pixels: the bar's buttons and cards, the menu, the intro cards, the loading bar. */
  radius?: number;
  /** Width of a hard stroke in pixels: the edge of an intro card. */
  stroke?: number;
}

export interface StudioThemeMotion {
  /** Scale of a bar button while it is pressed. 1 turns the squash off. */
  press?: number;
  /** White laid over a hovered bar button, 0 to 1. */
  hover?: number;
  /** Turns per second of the spin glyph while a round runs. */
  spinRate?: number;
  /** Milliseconds the menu takes to open. */
  menuOpen?: number;
  /** Milliseconds the menu takes to close. */
  menuClose?: number;
  /** Pixels the menu travels as it opens. */
  menuSlide?: number;
  /** Milliseconds of a switch in the menu. */
  toggle?: number;
}

/** The theme file. Every key is optional: one left out keeps the kit's default. */
export interface StudioTheme {
  $schema?: string;
  color?: StudioThemeColors;
  font?: StudioThemeFont;
  shape?: StudioThemeShape;
  motion?: StudioThemeMotion;
}

/** The looks the canvas loading screen takes (`createCanvasLoader`). */
export interface LoaderLook {
  color?: number;
  accent?: number;
  ink?: number;
  font?: string;
}

export interface CompiledThemeFonts {
  /** The family name, when the file names one. */
  family?: string;
  /** The family and its fallbacks, as a CSS stack. */
  stack?: string;
  /** CSS font shorthands for `ensureFonts`, one per weight. Empty without a family. */
  faces: string[];
  /** The characters to load and bake: basic Latin and the file's `glyphs`. */
  glyphs: string;
  /** Styles for `prebakeGlyphs`, one per weight. Empty without a family. */
  styles: { fontFamily: string; fontWeight: number }[];
}

/** What a theme file compiles to: one part per consumer, each holding only what the file set. */
export interface CompiledTheme {
  /** The HTML bar's tokens (`config.spec.theme`). */
  bar: DeepPartial<BarTokens>;
  /** The painted bar (`paint.theme`). */
  hud: Partial<SilkHudTheme>;
  /** The canvas menu (`menu.theme`). */
  menu: MenuThemeInput;
  /** The intro (`IntroScene`'s `theme`). */
  intro: IntroTheme;
  /** The announcers (`theme` of `tieredBigWin` and the others). */
  announcer: Partial<AnnouncerTheme>;
  /** The loading screen on the canvas (`createCanvasLoader`). */
  loader: LoaderLook;
  /** The studio loading screen in the page (`loader.studio`, `studioSplash()`). */
  splash: Pick<StudioSplashLook, 'color' | 'accent' | 'font' | 'bar'>;
  /** The default colour of a scene transition: `transition('swipe', theme.transition)`. */
  transition: { color?: number };
  /** The canvas text roles (`configureTypography`). */
  typography: Partial<TypographyConfig>;
  /** Custom properties for the page (`--ap-accent`, `--ap-radius`). */
  css: Record<string, string>;
  fonts: CompiledThemeFonts;
  /** The theme of the baked text step (`@pixi-silk/compiler`), used when the game has no `theme.json`. */
  silkText: SilkTextTheme;
}

export interface ThemeIssue {
  /** An error fails `artubeplate theme check` and a build. A warning is printed. */
  severity: 'error' | 'warn';
  /** `contrast`, `unknown-key`, `value`, `font-file`, `font-package`, `font-family`, `font-weight`, `glyph`. */
  code: string;
  /** Where in the file: `color.accent`, `font.files[0].path`. */
  path: string;
  message: string;
}

/** What is known about one font file without a browser (read by `@artubeplate/core/node`). */
export interface FontFacts {
  /** As the theme (or the package's CSS) names it. */
  path: string;
  exists: boolean;
  /** The family the file belongs to, when a package's CSS says so. */
  family?: string;
  /**
   * A range of weights, one value twice for a single weight. For a file of `font.files`: what the
   * file itself holds. For a file of a package: what the package's CSS serves it for.
   */
  weights?: [number, number];
  /** Whether the file holds a character. Absent when the file could not be read. */
  has?: (codePoint: number) => boolean;
}

/** Facts the pure compiler cannot find out by itself. Without them the font checks are skipped. */
export interface ThemeProbe {
  /** One entry per `font.files` item, in order. */
  files?: FontFacts[];
  /** The files of `font.package`, or `false` when the package is not installed. */
  package?: FontFacts[] | false;
}
