// The studio theme compiler: an empty file is the kit's defaults, every key reaches its
// consumers, and the checks say what is wrong with a file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultTheme, extendTheme } from '@open-slot-ui/core';
import { validateTheme } from 'pixi-silk/i18n';
import { DEFAULT_SILK_HUD_THEME } from '../src/hud/silk-hud';
import { DEFAULT_MENU_THEME, resolveMenuTheme } from '../src/menu/theme';
import { resolveIntroTheme } from '../src/scenes/intro-theme';
import { announcerTheme } from '../src/ui/announcers/theme';
import { DEFAULT_TYPOGRAPHY } from '../src/ui/typography';
import { splashVars } from '../src/game/splash-markup';
import { BASE_GLYPHS, THEME_KEYS, compileTheme, contrastRatio, formatThemeIssues, parseThemeColor, setActiveTheme, weightRange, type FontFacts, type StudioTheme } from '../src/theme';

afterEach(() => setActiveTheme(null));

const FULL: StudioTheme = {
  color: { ground: '#0c0e09', surface: '#13160e', line: '#2b3020', text: '#f3f6e8', muted: '#8a917a', accent: '#dcfa43', onAccent: '#2e3b00', feature: '#ff3ea5', onFeature: '#0c0e09', danger: '#ff5a36' },
  font: { family: 'Brand Sans', weights: { body: 400, strong: 600, heading: 700, display: 800 }, extraWeights: [300], fallback: 'Arial, sans-serif', glyphs: '€§' },
  shape: { radius: 6, stroke: 3 },
  motion: { press: 0.9, hover: 0.2, spinRate: 1, menuOpen: 300, menuClose: 200, menuSlide: 10, toggle: 90 },
};

describe('an empty theme file', () => {
  const { theme, issues } = compileTheme({});

  it('has no issues and sets nothing', () => {
    expect(issues).toEqual([]);
    expect(theme).toEqual({
      bar: {},
      hud: {},
      menu: {},
      intro: {},
      announcer: {},
      loader: {},
      splash: {},
      transition: {},
      typography: {},
      css: {},
      fonts: { faces: [], glyphs: BASE_GLYPHS, styles: [] },
      silkText: { $silk: 2, base: {}, styles: {} },
    });
  });

  it('is the kit`s defaults in every consumer', () => {
    expect(extendTheme(defaultTheme, theme.bar)).toEqual(defaultTheme);
    expect({ ...DEFAULT_SILK_HUD_THEME, ...theme.hud }).toEqual(DEFAULT_SILK_HUD_THEME);
    expect(resolveMenuTheme(theme.menu)).toEqual(DEFAULT_MENU_THEME);
    const plain = resolveIntroTheme(undefined);
    expect(resolveIntroTheme(theme.intro)).toEqual(plain);
    const gold = announcerTheme(undefined);
    expect(announcerTheme(theme.announcer)).toEqual(gold);
    expect({ ...DEFAULT_TYPOGRAPHY, ...theme.typography }).toEqual(DEFAULT_TYPOGRAPHY);
    expect(splashVars(theme.splash)).toEqual(splashVars({}));
    // and as the game's theme, under what a consumer is given
    setActiveTheme(theme);
    expect(resolveIntroTheme(undefined)).toEqual(plain);
    expect(resolveIntroTheme('framed')).toEqual((setActiveTheme(null), resolveIntroTheme('framed')));
    setActiveTheme(theme);
    expect(announcerTheme(undefined)).toEqual(gold);
    expect(validateTheme(theme.silkText)).toEqual([]);
  });

  it('holds the defaults the brief names: square, near black, off white, lime', () => {
    const intro = resolveIntroTheme(theme.intro);
    expect([intro.radius, intro.accent, intro.colors.title]).toEqual([0, 0xdcfa43, 0xf3f6e8]);
    expect(resolveMenuTheme(theme.menu).radius).toEqual({ panel: 0, row: 0, button: 0 });
  });
});

describe('a full theme file', () => {
  const { theme, issues } = compileTheme(FULL);

  it('compiles without issues', () => {
    expect(issues).toEqual([]);
  });

  it('fills the bar`s tokens', () => {
    expect(theme.bar).toEqual({
      color: {
        accent: '#dcfa43',
        accentText: '#2e3b00',
        surface: '#292c24',
        surfaceAlt: '#13160e',
        menu: '#13160e',
        text: '#f3f6e8',
        textDim: '#8a917a',
        label: '#8a917a',
        bar: '#0c0e09',
        edge: '#2b3020',
        featureBuy: '#ff3ea5',
        featureBuyText: '#0c0e09',
        bonus: '#ff3ea5',
        danger: '#ff5a36',
      },
      radius: { pill: 6, card: 6 },
      type: { family: '"Brand Sans", Arial, sans-serif' },
    });
    // a theme open-slot-ui takes whole
    expect(extendTheme(defaultTheme, theme.bar).color.accent).toBe('#dcfa43');
  });

  it('fills the painted bar, the menu, the intro, the announcers, the loaders and the transition', () => {
    expect(theme.hud).toEqual({ press: 0.9, hover: 0.2, spinRate: 1 });
    const menu = resolveMenuTheme(theme.menu);
    expect(menu.font).toBe('"Brand Sans", Arial, sans-serif');
    expect(menu.color).toMatchObject({ scrim: 0x0c0e09, panel: 0x13160e, surface: 0x292c24, text: 0xf3f6e8, textDim: 0x8a917a, accent: 0xdcfa43, accentText: 0x2e3b00, focus: 0xdcfa43, link: 0xdcfa43, divider: 0x2b3020, danger: 0xff5a36, knobOn: 0x292c24 });
    // what the theme has no role for keeps the kit's value
    expect(menu.color.knob).toBe(DEFAULT_MENU_THEME.color.knob);
    expect(menu.alpha.divider).toBe(1);
    expect(menu.radius).toEqual({ panel: 6, row: 6, button: 6 });
    expect(menu.text).toMatchObject({ weight: 400, bold: 600, headingWeight: 700, body: DEFAULT_MENU_THEME.text.body });
    expect(menu.motion).toEqual({ open: 300, close: 200, slide: 10, toggle: 90 });
    expect(theme.intro).toEqual({ accent: 0xdcfa43, colors: { back: [0x13160e, 0x13160e], frame: 0x2b3020, title: 0xf3f6e8, text: 0xf3f6e8, pageTitle: 0xf3f6e8, prompt: 0xf3f6e8 }, radius: 6, frame: 3, fonts: { family: '"Brand Sans", Arial, sans-serif' } });
    expect(theme.announcer).toEqual({ fontFamily: '"Brand Sans", Arial, sans-serif', fontWeight: 800, shade: 0x0c0e09 });
    expect(theme.loader).toEqual({ color: 0x0c0e09, accent: 0xdcfa43, ink: 0xf3f6e8, font: '"Brand Sans", Arial, sans-serif' });
    expect(theme.splash).toEqual({ color: '#0c0e09', accent: '#dcfa43', font: '"Brand Sans", Arial, sans-serif', bar: { radius: 6 } });
    expect(theme.transition).toEqual({ color: 0x0c0e09 });
    expect(theme.typography).toEqual({ fontFamily: '"Brand Sans", Arial, sans-serif', fill: 0xf3f6e8, muted: 0x8a917a });
  });

  it('writes the page`s custom properties', () => {
    expect(theme.css).toMatchObject({ '--ap-ground': '#0c0e09', '--ap-accent': '#dcfa43', '--ap-on-accent': '#2e3b00', '--ap-radius': '6px', '--ap-stroke': '3px', '--ap-font': '"Brand Sans", Arial, sans-serif' });
    expect(Object.keys(theme.css)).toHaveLength(13);
  });

  it('lists the font faces to await and the glyphs to bake', () => {
    expect(theme.fonts.family).toBe('Brand Sans');
    expect(theme.fonts.faces).toEqual(['300 1em "Brand Sans"', '400 1em "Brand Sans"', '600 1em "Brand Sans"', '700 1em "Brand Sans"', '800 1em "Brand Sans"']);
    expect(theme.fonts.styles[0]).toEqual({ fontFamily: '"Brand Sans", Arial, sans-serif', fontWeight: 300 });
    expect(theme.fonts.glyphs).toBe(`${BASE_GLYPHS}€§`);
  });

  it('writes a pixi-silk text theme the compiler accepts', () => {
    expect(theme.silkText).toEqual({ $silk: 2, base: { family: 'Brand Sans', weight: 800, fill: '#f3f6e8' }, styles: { accent: { fill: '#dcfa43' }, feature: { fill: '#ff3ea5' }, muted: { fill: '#8a917a' } } });
    expect(validateTheme(theme.silkText)).toEqual([]);
  });

  it('is plain JSON: what a build writes into the bundle is what was compiled', () => {
    expect(JSON.parse(JSON.stringify(theme))).toEqual(theme);
  });

  it('a family alone loads the two weights the menu sets its copy in, with the default fallback', () => {
    const { fonts, bar } = compileTheme({ font: { family: 'Inter' } }).theme;
    expect(fonts.faces).toEqual(['400 1em Inter', '700 1em Inter']);
    expect(bar.type?.family).toBe('Inter, system-ui, sans-serif');
  });
});

describe('the game`s theme under what a consumer is given', () => {
  const { theme } = compileTheme(FULL);

  it('the plate intro takes all of it, and the page`s own theme wins key by key', () => {
    setActiveTheme(theme);
    const t = resolveIntroTheme({ colors: { title: 0xff0000 }, fonts: { title: { fontSize: 40 } } });
    expect(t).toMatchObject({ look: 'plate', accent: 0xdcfa43, radius: 6, frame: 3 });
    expect(t.colors).toMatchObject({ title: 0xff0000, frame: 0x2b3020, back: [0x13160e, 0x13160e], highlight: 0xdcfa43 });
    expect(t.fonts).toEqual({ family: '"Brand Sans", Arial, sans-serif', title: { fontSize: 40 } });
    expect(resolveIntroTheme({ accent: 0x33ccff, radius: 0 })).toMatchObject({ accent: 0x33ccff, radius: 0 });
  });

  it('a look built from its accent takes the accent and the font, and keeps its own shape', () => {
    setActiveTheme(theme);
    const t = resolveIntroTheme('framed');
    expect(t).toMatchObject({ look: 'framed', accent: 0xdcfa43, radius: 26, frame: 7 });
    expect(t.colors.frame).toBe(0xdcfa43);
    expect(t.fonts.family).toBe('"Brand Sans", Arial, sans-serif');
  });

  it('an announcer takes the font, the weight and the shade, and its own fields win', () => {
    setActiveTheme(theme);
    expect(announcerTheme('royal')).toMatchObject({ fontFamily: '"Brand Sans", Arial, sans-serif', fontWeight: 800, shade: 0x0c0e09, glow: 0x9a4dff });
    expect(announcerTheme({ fontWeight: 500, shade: 0x111111 })).toMatchObject({ fontWeight: 500, shade: 0x111111 });
  });
});

describe('the checks', () => {
  const codes = (input: unknown, probe = {}): string[] => compileTheme(input, probe).issues.map((i) => `${i.severity} ${i.code} ${i.path}`);

  it('measures contrast as WCAG does', () => {
    expect(contrastRatio(0x000000, 0xffffff)).toBeCloseTo(21, 5);
    expect(contrastRatio(0x777777, 0xffffff)).toBeCloseTo(4.48, 2);
    expect(contrastRatio(0xffffff, 0x777777)).toBeCloseTo(4.48, 2);
  });

  it('warns under 4.5 for body text and under 3 for large text and marks', () => {
    const { issues } = compileTheme({ color: { surface: '#ffffff', text: '#777777', accent: '#cccccc' } });
    expect(issues.map((i) => `${i.code} ${i.path}`)).toEqual(['contrast color.text', 'contrast color.accent']);
    expect(issues[0]!.message).toBe('text #777777 on surface #ffffff has a contrast of 4.48, under 4.5 (body text)');
    expect(issues[1]!.message).toContain('under 3 (large text and marks)');
    // 4.54 passes as body text; 3.1 passes for a mark and fails for body text
    expect(codes({ color: { ground: '#ffffff', surface: '#ffffff', text: '#767676', accent: '#333333', onAccent: '#ffffff' } })).toEqual([]);
    // a light surface under the kit's default accent is said too
    expect(codes({ color: { surface: '#ffffff', text: '#767676' } })).toEqual(['warn contrast color.surface']);
    expect(codes({ color: { accent: '#ffffff', onAccent: '#909090' } })).toContain('warn contrast color.onAccent');
  });

  it('checks a colour the file sets against the kit`s default for the other side', () => {
    const { issues } = compileTheme({ color: { text: '#333333' } });
    expect(issues.map((i) => i.message)).toEqual([
      'text #333333 on ground #000000 (the default) has a contrast of 1.66, under 4.5 (body text)',
      'text #333333 on surface #0d0d0d (the default) has a contrast of 1.54, under 4.5 (body text)',
    ]);
    // nothing set, nothing measured
    expect(codes({ shape: { radius: 4 } })).toEqual([]);
  });

  it('names unknown keys at any depth, as warnings', () => {
    expect(codes({ colour: {}, color: { acent: '#fff' }, font: { weights: { tiny: 100 }, files: [{ path: 'a.woff2', wieght: 400 }] }, motion: { bounce: 1 } })).toEqual([
      'warn unknown-key colour',
      'warn unknown-key color.acent',
      'warn unknown-key motion.bounce',
      'warn font-family font.family',
      'warn unknown-key font.weights.tiny',
      'warn unknown-key font.files[0].wieght',
    ]);
  });

  it('refuses values it cannot read, and leaves them out of the result', () => {
    const { theme, issues } = compileTheme({ color: { accent: 'lime', text: '#f3f6e8' }, shape: { radius: -1 }, motion: { press: 2 }, font: { family: 'A', files: [{ path: 'a.svg' }], weights: { body: 'bold' } } });
    expect(issues.filter((i) => i.severity === 'error').map((i) => i.path)).toEqual(['color.accent', 'shape.radius', 'motion.press', 'font.weights.body', 'font.files[0].path']);
    expect(theme.bar.color).toEqual({ text: '#f3f6e8' });
    expect(theme.hud).toEqual({});
    expect(compileTheme('nope').issues[0]).toMatchObject({ severity: 'error', code: 'value' });
    expect(compileTheme([]).issues[0]).toMatchObject({ severity: 'error' });
  });

  it('reads colours as #rgb or #rrggbb only, and weights as one value or a range', () => {
    expect([parseThemeColor('#fff'), parseThemeColor('#DCFA43'), parseThemeColor('rgb(0,0,0)'), parseThemeColor('#ffff'), parseThemeColor(5)]).toEqual([0xffffff, 0xdcfa43, null, null, null]);
    expect([weightRange(700), weightRange('200 700'), weightRange(undefined), weightRange('bold')]).toEqual([[700, 700], [200, 700], [400, 400], null]);
  });

  const latin = (cp: number): boolean => cp < 0x100;
  const facts = (over: Partial<FontFacts> = {}): FontFacts => ({ path: 'fonts/a.woff2', exists: true, weights: [400, 400], has: latin, ...over });
  const withFile = (font: object): StudioTheme => ({ font: { family: 'A', files: [{ path: 'fonts/a.woff2' }], ...font } });

  it('a font file that does not exist is an error', () => {
    const { issues } = compileTheme(withFile({}), { files: [{ path: 'fonts/a.woff2', exists: false }] });
    expect(issues).toEqual([{ severity: 'error', code: 'font-file', path: 'font.files[0].path', message: 'fonts/a.woff2 does not exist' }]);
    // without a probe (a browser) nothing is known, and nothing is said
    expect(codes(withFile({}))).toEqual([]);
  });

  it('warns about a weight role the font does not have', () => {
    expect(codes(withFile({ weights: { body: 400, display: 900 }, extraWeights: [300] }), { files: [facts()] })).toEqual(['warn font-weight font.weights.display', 'warn font-weight font.extraWeights[0]']);
    const range: StudioTheme = { font: { family: 'A', files: [{ path: 'fonts/a.woff2', weight: '200 700' }], weights: { body: 400, strong: 700, display: 900 } } };
    const { issues } = compileTheme(range, { files: [facts({ weights: [200, 700] })] });
    expect(issues.map((i) => i.message)).toEqual(['the font has no weight 900 (it has 200 to 700): the browser draws the nearest one']);
  });

  it('warns when the theme gives a file weights it does not hold', () => {
    const variable = { files: [facts({ weights: [200, 700] })] };
    expect(compileTheme(withFile({}), variable).issues.map((i) => i.message)).toEqual(['fonts/a.woff2 holds weights 200 to 700 and the theme gives it no weight (400): write "200 700"']);
    expect(codes({ font: { family: 'A', files: [{ path: 'fonts/a.woff2', weight: 800 }], weights: { body: 800 } } }, variable)).toEqual(['warn font-weight font.files[0].weight']);
    expect(codes({ font: { family: 'A', files: [{ path: 'fonts/a.woff2', weight: '200 700' }] } }, variable)).toEqual([]);
  });

  it('warns about a glyph the font files do not hold, and only when every file could be read', () => {
    const { issues } = compileTheme(withFile({ glyphs: '§₽Я' }), { files: [facts()] });
    expect(issues).toEqual([{ severity: 'warn', code: 'glyph', path: 'font.glyphs', message: 'the font files do not hold ₽ (U+20BD), Я (U+042F): they are drawn in the fallback font' }]);
    expect(codes(withFile({ glyphs: '₽' }), { files: [facts({ has: undefined })] })).toEqual([]);
    // two files cover it between them
    const two: StudioTheme = { font: { family: 'A', files: [{ path: 'a.woff2' }, { path: 'b.woff2' }], glyphs: 'Я' } };
    expect(codes(two, { files: [facts(), facts({ has: (cp) => cp === 0x42f })] })).toEqual([]);
  });

  it('checks a font package: installed, the family it registers, its weights and glyphs', () => {
    const pkg: StudioTheme = { font: { family: 'A', package: '@fontsource/a', weights: { display: 900 }, glyphs: 'Я' } };
    expect(codes(pkg, { package: false })).toEqual(['error font-package font.package']);
    expect(codes(pkg, { package: [facts({ family: 'A', weights: [200, 700] })] })).toEqual(['warn font-weight font.weights.display', 'warn glyph font.glyphs']);
    expect(compileTheme(pkg, { package: [facts({ family: 'A Variable' })] }).issues[0]).toMatchObject({ code: 'font-family', message: '@fontsource/a registers "A Variable", not "A"' });
  });

  it('prints errors first', () => {
    const lines = formatThemeIssues(compileTheme({ nope: 1, color: { accent: 'x' } }).issues);
    expect(lines).toEqual(['error value color.accent: "x" is not a colour: write #rgb or #rrggbb', 'warn  unknown-key nope: unknown key: nothing reads it (known: $schema, color, font, shape, motion)']);
  });
});

describe('theme.schema.json', () => {
  const schema = JSON.parse(readFileSync(join(__dirname, '../theme.schema.json'), 'utf8')) as { properties: Record<string, { properties?: Record<string, { properties?: object; items?: { properties: object } }> }> };

  it('names exactly the keys the compiler reads, so an editor completes what works', () => {
    const keys = (o: object | undefined): string[] => Object.keys(o ?? {}).sort();
    const sorted = (list: readonly string[]): string[] => [...list].sort();
    expect(keys(schema.properties)).toEqual(['$schema', 'color', 'font', 'motion', 'shape']);
    for (const group of ['color', 'font', 'shape', 'motion'] as const) expect(keys(schema.properties[group]!.properties), group).toEqual(sorted(THEME_KEYS[group]));
    expect(keys(schema.properties['font']!.properties!['weights']!.properties)).toEqual(sorted(THEME_KEYS['font.weights']));
    expect(keys(schema.properties['font']!.properties!['files']!.items!.properties)).toEqual(sorted(THEME_KEYS['font.files[]']));
  });
});
