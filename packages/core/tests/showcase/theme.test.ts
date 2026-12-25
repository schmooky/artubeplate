// The two example games took their bar colours, corners and font out of src/config.ts and into
// artubeplate.theme.json. They must look as they did: what each consumer resolves to with the
// theme is compared here with what the game set by hand before (recorded from src/theme.ts and
// src/config.ts at the commit before the move).
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameConfig } from '../../src/game/config';
import { DEFAULT_SILK_HUD_THEME } from '../../src/hud/silk-hud';
import { DEFAULT_MENU_THEME, resolveMenuTheme } from '../../src/menu/theme';
import { resolveIntroTheme } from '../../src/scenes/intro-theme';
import { announcerTheme } from '../../src/ui/announcers/theme';
import { configureTypography, DEFAULT_TYPOGRAPHY } from '../../src/ui/typography';
import { setActiveTheme, themeWithFont, themedConfig, themedMenu, themedPaint } from '../../src/theme';
import { compileThemeFile } from '../../src/theme/node';

const GAMES = join(__dirname, '../../../create-artubeplate');
/** `FONT.stack` of both games, which is `WORDS` (the `font` option) in every language but Vietnamese. */
const STACK = '"Stack Sans Notch Variable", system-ui, sans-serif';

const BEFORE = {
  rush: {
    dir: 'template',
    // `config.spec.theme` as config.ts wrote it, with `type.family: WORDS`
    bar: { color: { accent: '#dcfa43', accentText: '#2e3b00', bonus: '#ff3ea5', featureBuy: '#ff3ea5', featureBuyText: '#0c0e09' }, radius: { pill: 0, card: 0 }, type: { family: STACK } },
    // `Object.values(FONT.weight)` as CSS shorthands: what main.ts awaited
    faces: ['300 1em "Stack Sans Notch Variable"', '400 1em "Stack Sans Notch Variable"', '500 1em "Stack Sans Notch Variable"', '700 1em "Stack Sans Notch Variable"'],
    // the intro's theme (src/game/intro.ts), which the game still sets itself
    intro: { look: 'plate' as const, accent: 0xdcfa43, scrim: 1, fonts: { family: STACK }, colors: { back: [0x13160e, 0x13160e] as [number, number], frame: 0x2b3020, title: 0xf3f6e8, text: 0xf3f6e8, highlight: 0xdcfa43 } },
  },
  lines: {
    dir: 'template-lines',
    bar: { color: { accent: '#dcfa43', accentText: '#2e3b00', bonus: '#dcfa43', featureBuy: '#dcfa43', featureBuyText: '#2e3b00' }, radius: { pill: 0, card: 0 }, type: { family: STACK } },
    faces: ['500 1em "Stack Sans Notch Variable"', '700 1em "Stack Sans Notch Variable"'],
    // the lines game has no intro screen
    intro: null,
  },
};

afterEach(() => {
  setActiveTheme(null);
  configureTypography({ ...DEFAULT_TYPOGRAPHY });
});

describe.each(Object.entries(BEFORE))('the %s game looks as it did before its theme file', (_name, before) => {
  const compiled = compileThemeFile(join(GAMES, before.dir, 'artubeplate.theme.json'));
  /** As `createArtubeGame({ theme, font: WORDS })` sees it. */
  const theme = themeWithFont(compiled.theme, STACK);

  it('the theme file has no issues, and its font is the package the game depends on', () => {
    expect(compiled.issues).toEqual([]);
    expect(compiled.fontImport).toBe('@fontsource-variable/stack-sans-notch');
    expect(compiled.theme.fonts.stack).toBe(STACK);
  });

  it('the bar`s tokens are the ones config.ts set', () => {
    // the theme under a config with no `spec`, then the `font` option as the family (`withFont`)
    const config = themedConfig({ title: 'T' } as GameConfig, theme);
    const tokens = (config.spec as { theme: object }).theme;
    expect({ ...tokens, type: { family: STACK } }).toEqual(before.bar);
    // without the `font` option the family would be the same one
    expect((themedConfig({ title: 'T' } as GameConfig, compiled.theme).spec as { theme: object }).theme).toEqual(before.bar);
  });

  it('the painted bar and the menu keep the kit`s defaults, as with no `paint` and no menu theme', () => {
    expect(themedPaint({}, theme)).toEqual({});
    expect({ ...DEFAULT_SILK_HUD_THEME, ...themedPaint({}, theme).theme }).toEqual(DEFAULT_SILK_HUD_THEME);
    expect(resolveMenuTheme(themedMenu({}, theme).theme)).toEqual(DEFAULT_MENU_THEME);
  });

  it('the font faces it awaits are the same', () => {
    expect(compiled.theme.fonts.faces).toEqual(before.faces);
  });

  it('the intro, the announcers and the canvas text resolve as before', () => {
    // before: `font: WORDS` alone configured the typography
    configureTypography({ fontFamily: STACK });
    const typographyBefore = { ...DEFAULT_TYPOGRAPHY, fontFamily: STACK };
    const introBefore = before.intro && resolveIntroTheme(before.intro);
    const announcerBefore = announcerTheme(undefined);
    // after: the theme's typography, then the option, and the theme as the kit's defaults
    expect(configureTypography({ ...theme.typography, fontFamily: STACK })).toEqual(typographyBefore);
    setActiveTheme(theme);
    if (before.intro) expect(resolveIntroTheme(before.intro)).toEqual(introBefore);
    expect(announcerTheme(undefined)).toEqual(announcerBefore);
    // the loading screen on the canvas: lime and the game's face were its defaults already
    expect(theme.loader).toEqual({ accent: 0xdcfa43, font: STACK });
    expect(theme.splash).toEqual({ accent: '#dcfa43', font: STACK, bar: { radius: 0 } });
    expect(theme.transition).toEqual({});
  });
});
