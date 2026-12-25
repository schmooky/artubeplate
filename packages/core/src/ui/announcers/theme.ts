// The look of the code-drawn announcers, as data: the colour ramps of the title and the amount,
// the outline, the light behind them, and how each of those changes as a win climbs through its
// tiers. A game picks a theme by name, changes a few fields of one, or writes its own:
//
//   tieredBigWin({ amount, x, format, theme: 'royal' })
//   tieredBigWin({ amount, x, format, theme: { base: 'gold', fontFamily: 'Bungee', glow: 0xff5a1f } })
//
// The font is the game's own (`configureTypography`) unless the theme names another.

import { typography } from '../typography';
import { activeTheme } from '../../theme/active';

/** What changes when the count enters a tier. A field left out keeps the theme's own. */
export interface TierLook {
  /** The title's ramp, top to bottom. */
  title?: readonly number[];
  /** The light behind (halo, rays). */
  glow?: number;
  /** Sparks, rules, the flash ring. */
  accent?: number;
}

export interface AnnouncerTheme {
  /** Default: the game's typography. */
  fontFamily?: string;
  /** Default 900. */
  fontWeight?: string | number;
  /** The title's colours, top to bottom (one colour = flat). */
  title: readonly number[];
  /** The amount's colours, top to bottom. */
  amount: readonly number[];
  /** The outline and the drop shadow under the type. */
  outline: number;
  /** The light behind the announcer. */
  glow: number;
  /** Sparks, rules, rings. */
  accent: number;
  /** The soft dark patch that keeps the type readable over a busy game. */
  shade: number;
  /** One look per tier, lowest first; the last one serves every tier above it. */
  tiers?: readonly TierLook[];
  /** `add` (default) sums the light, for dark scenes; `normal` paints it, for light ones. */
  light?: 'add' | 'normal';
}

export const ANNOUNCER_THEMES = {
  /** Warm gold that heats up through pink and electric blue to red: the classic. */
  gold: {
    title: [0xfffbe0, 0xffd54a, 0xff8f1a],
    amount: [0xffffff, 0xffeeb8],
    outline: 0x3a1400,
    glow: 0xffb030,
    accent: 0xfff2b8,
    shade: 0x000000,
    tiers: [
      { title: [0xfffbe0, 0xffd54a, 0xff8f1a], glow: 0xffb030, accent: 0xfff2b8 },
      { title: [0xfff0fb, 0xff7fd6, 0xd0218f], glow: 0xff4fc0, accent: 0xffd0f0 },
      { title: [0xf0ffff, 0x72e6ff, 0x2a78ff], glow: 0x3fc2ff, accent: 0xd8f6ff },
      { title: [0xffffff, 0xff9a70, 0xe21d2c], glow: 0xff5030, accent: 0xffe0c8 },
    ],
  },
  /** White on black, light only: for a monochrome game. The tiers differ by how much light there is. */
  mono: {
    title: [0xffffff, 0xffffff, 0xd4d4d4],
    amount: [0xffffff, 0xf0f0f0],
    outline: 0x000000,
    // A grey light: added to the scene it lifts it without washing the white type out.
    glow: 0x9aa0aa,
    accent: 0xffffff,
    shade: 0x000000,
  },
  /** Sign-maker's tubes: hot pink, cyan, yellow. */
  neon: {
    title: [0xffffff, 0xffc8f4, 0xff5ad8],
    amount: [0xffffff, 0xc8fbff],
    outline: 0x2a0030,
    glow: 0xff2fd0,
    accent: 0x4ff3ff,
    shade: 0x05000a,
    tiers: [
      { title: [0xffffff, 0xffc8f4, 0xff5ad8], glow: 0xff2fd0, accent: 0x4ff3ff },
      { title: [0xffffff, 0xc8fbff, 0x38e4ff], glow: 0x18d8ff, accent: 0xfff36a },
      { title: [0xffffff, 0xfffbc0, 0xffe234], glow: 0xffd818, accent: 0xff5ad8 },
    ],
  },
  /** Deep purple and gold leaf. */
  royal: {
    title: [0xfff6d0, 0xf3c14d, 0xb8791a],
    amount: [0xffffff, 0xf2e2ff],
    outline: 0x1c0638,
    glow: 0x9a4dff,
    accent: 0xffe9a6,
    shade: 0x0a0218,
    tiers: [
      { title: [0xfff6d0, 0xf3c14d, 0xb8791a], glow: 0x9a4dff },
      { title: [0xfffadc, 0xffd65e, 0xd98a14], glow: 0xc15bff },
      { title: [0xffffff, 0xffe680, 0xf09a10], glow: 0xff62e0 },
    ],
  },
  /** Embers: orange to white-hot. */
  ember: {
    title: [0xfff3d6, 0xffa23a, 0xe2401a],
    amount: [0xffffff, 0xffe2c4],
    outline: 0x2a0800,
    glow: 0xff6a1a,
    accent: 0xffd9a0,
    shade: 0x000000,
    tiers: [
      { title: [0xfff3d6, 0xffa23a, 0xe2401a], glow: 0xff6a1a },
      { title: [0xfff8e6, 0xffc24a, 0xf05a1a], glow: 0xff8a2a },
      { title: [0xffffff, 0xffe9a0, 0xff7a1a], glow: 0xffb040 },
    ],
  },
} satisfies Record<string, AnnouncerTheme>;

export type AnnouncerThemeName = keyof typeof ANNOUNCER_THEMES;

/** A theme by name, a whole theme, or a few fields over a named one (`base`, default `gold`). */
export type ThemeInput = AnnouncerThemeName | (Partial<AnnouncerTheme> & { base?: AnnouncerThemeName });

export type ResolvedTheme = AnnouncerTheme & { fontFamily: string; fontWeight: string | number; light: 'add' | 'normal' };

/** The theme an announcer draws with. */
export function announcerTheme(input: ThemeInput | undefined, fallback: AnnouncerThemeName = 'gold'): ResolvedTheme {
  const named = typeof input === 'string' ? input : (input?.base ?? fallback);
  const base: AnnouncerTheme = ANNOUNCER_THEMES[named] ?? ANNOUNCER_THEMES[fallback];
  const over = typeof input === 'object' ? input : {};
  const { base: _base, ...fields } = over as Partial<AnnouncerTheme> & { base?: AnnouncerThemeName };
  // The game's theme (`createArtubeGame({ theme })`) gives the font, the weight and the shade, under the caller's own fields.
  return { fontFamily: typography().fontFamily, fontWeight: '900', light: 'add', ...base, ...activeTheme()?.announcer, ...fields };
}

/** The look of tier `index` (-1: below the first): the theme's own, with that tier's changes. */
export function tierLook(theme: AnnouncerTheme, index: number): Required<TierLook> {
  const looks = theme.tiers ?? [];
  const look = index < 0 || !looks.length ? undefined : looks[Math.min(index, looks.length - 1)];
  return { title: look?.title ?? theme.title, glow: look?.glow ?? theme.glow, accent: look?.accent ?? theme.accent };
}
