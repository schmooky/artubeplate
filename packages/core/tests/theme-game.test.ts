// @vitest-environment jsdom
// `createArtubeGame({ theme })`: the theme goes under what the game set itself, key by key, in
// every consumer. And with no theme nothing changes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createArtubeGame } from '../src/game/createArtubeGame';
import type { GameConfig } from '../src/game/config';
import { MockRgs } from '../src/rgs/MockRgs';
import { resolveIntroTheme } from '../src/scenes/intro-theme';
import { announcerTheme } from '../src/ui/announcers/theme';
import { configureTypography, DEFAULT_TYPOGRAPHY, typography } from '../src/ui/typography';
import { activeTheme, compileTheme, layOver, setActiveTheme, themeWithFont, themedConfig, themedLoader, themedMenu, themedPaint } from '../src/theme';
import { loadTemplateMath } from './helpers';

const { theme } = compileTheme({
  color: { ground: '#0c0e09', surface: '#13160e', line: '#2b3020', text: '#f3f6e8', accent: '#dcfa43', onAccent: '#2e3b00' },
  font: { family: 'Brand', weights: { body: 400, strong: 700, display: 800 } },
  shape: { radius: 6 },
  motion: { press: 0.9, hover: 0.2, menuOpen: 300 },
});
const STACK = 'Brand, system-ui, sans-serif';

afterEach(() => {
  setActiveTheme(null);
  configureTypography({ ...DEFAULT_TYPOGRAPHY });
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  document.documentElement.removeAttribute('style');
});

const barTheme = (config: GameConfig): Record<string, Record<string, unknown>> => (config.spec as { theme: Record<string, Record<string, unknown>> }).theme;

describe('the merge order', () => {
  it('layOver: groups merge key by key, a value replaces, undefined keeps', () => {
    expect(layOver({ a: 1, g: { x: 1, y: 2 }, list: [1, 2] }, { g: { y: 3 }, list: [9], b: undefined, a: undefined })).toEqual({ a: 1, g: { x: 1, y: 3 }, list: [9] });
    expect(layOver({ a: 1 }, undefined)).toEqual({ a: 1 });
  });

  it('the bar: `config.spec.theme` wins key by key, and the rest of the spec is kept', () => {
    const config = { title: 'T', spec: { lockDuringSpin: true, theme: { color: { accent: '#ff0000' }, radius: { card: 2 } } } } as unknown as GameConfig;
    const out = themedConfig(config, theme);
    expect(barTheme(out)['color']).toMatchObject({ accent: '#ff0000', accentText: '#2e3b00', text: '#f3f6e8', menu: '#13160e' });
    expect(barTheme(out)['radius']).toEqual({ pill: 6, card: 2 });
    expect(barTheme(out)['type']).toEqual({ family: STACK });
    expect((out.spec as { lockDuringSpin: boolean }).lockDuringSpin).toBe(true);
    // a config without a spec gets the theme's tokens, and the config given is not changed
    expect(barTheme(themedConfig({ title: 'T' } as GameConfig, theme))['radius']).toEqual({ pill: 6, card: 6 });
    expect(barTheme(config)['radius']).toEqual({ card: 2 });
  });

  it('the painted bar: `paint.theme` wins, the other paint options are kept', () => {
    const painters = {};
    expect(themedPaint({ painters, theme: { press: 1 } }, theme)).toEqual({ painters, theme: { press: 1, hover: 0.2 } });
    expect(themedPaint({}, theme)).toEqual({ theme: { press: 0.9, hover: 0.2 } });
    expect(themedPaint({ painters }, null)).toEqual({ painters });
  });

  it('the menu: its own theme wins, and what the mounted bar hands the menu is left to the bar', () => {
    const out = themedMenu({ theme: { radius: { panel: 2 }, color: { scrim: 0x111111 } } }, theme).theme!;
    expect(out.radius).toEqual({ panel: 2, row: 6, button: 6 });
    expect(out.color).toEqual({ scrim: 0x111111, divider: 0x2b3020, track: expect.any(Number) });
    expect(out.motion).toEqual({ open: 300 });
    expect(out.text).toEqual({ weight: 400, bold: 700 });
    expect(out).not.toHaveProperty('font');
    // a menu that does not follow the bar takes every token from the theme
    const alone = themedMenu({ hudTheme: false }, theme).theme!;
    expect(alone.font).toBe(STACK);
    expect(alone.color).toMatchObject({ panel: 0x13160e, accent: 0xdcfa43 });
    expect(themedMenu({ title: 'M' }, null)).toEqual({ title: 'M' });
  });

  it('the studio splash: its own look wins, and a screen of the game`s own is left alone', () => {
    const screen = { show() {}, setProgress() {}, hide() {} };
    const out = themedLoader({ manual: true, studio: [{ title: 'A', accent: '#ffffff', bar: true }, screen] }, theme)!;
    expect(out.manual).toBe(true);
    expect((out.studio as unknown[])[0]).toEqual({ title: 'A', color: '#0c0e09', accent: '#ffffff', font: STACK, bar: { radius: 6 } });
    expect((out.studio as unknown[])[1]).toBe(screen);
    expect(themedLoader({ studio: { title: 'A', bar: false } }, theme)!.studio).toMatchObject({ bar: false, color: '#0c0e09' });
    expect(themedLoader({ manual: true }, theme)).toEqual({ manual: true });
  });

  it('the `font` option wins over the theme`s family everywhere', () => {
    const t = themeWithFont(theme, 'Mine, serif');
    expect(t.bar.type).toBeUndefined();
    expect([t.menu.font, t.intro.fonts?.family, t.announcer.fontFamily, t.loader.font, t.splash.font, t.typography.fontFamily, t.css['--ap-font']]).toEqual(Array(7).fill('Mine, serif'));
    expect(t.bar.color).toEqual(theme.bar.color);
    expect(themeWithFont(theme, undefined)).toBe(theme);
  });
});

describe('createArtubeGame({ theme })', () => {
  const boot = async (options: Partial<Parameters<typeof createArtubeGame>[0]>): Promise<ReturnType<typeof createArtubeGame>> => {
    const game = createArtubeGame({
      config: { title: 'T' } as never,
      interpretBook: () => null,
      mountView: () => {
        throw new Error('the view must not mount');
      },
      // the hub refuses the session: the boot stops at its own screen, which wears the bar's font
      network: new MockRgs({ math: await loadTemplateMath(), latency: 0, boot: 'session-over' }),
      ...options,
    });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    await game.start();
    quiet.mockRestore();
    return game;
  };
  const bootFont = (): string => (document.querySelector('.artubeplate-boot') as HTMLElement).style.getPropertyValue('--ohm-font') || (document.querySelector('.artubeplate-boot') as HTMLElement).getAttribute('style') || '';

  it('without a theme nothing is set', async () => {
    const game = await boot({});
    expect(activeTheme()).toBeNull();
    expect(typography()).toEqual(DEFAULT_TYPOGRAPHY);
    expect(document.documentElement.getAttribute('style') ?? '').toBe('');
    expect(bootFont()).not.toContain('Brand');
    game.dispose();
  });

  it('with a theme: the page`s variables, the canvas text, the intro and the announcers follow, and the boot screen wears the font', async () => {
    const game = await boot({ theme });
    expect(document.documentElement.style.getPropertyValue('--ap-accent')).toBe('#dcfa43');
    expect(document.documentElement.style.getPropertyValue('--ap-radius')).toBe('6px');
    expect(typography()).toMatchObject({ fontFamily: STACK, fill: 0xf3f6e8, outline: DEFAULT_TYPOGRAPHY.outline });
    expect(resolveIntroTheme(undefined)).toMatchObject({ accent: 0xdcfa43, radius: 6 });
    expect(announcerTheme(undefined)).toMatchObject({ fontFamily: STACK, fontWeight: 800 });
    expect(bootFont()).toContain('Brand');
    game.dispose();
    // taken off with the game
    expect(activeTheme()).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--ap-accent')).toBe('');
    expect(resolveIntroTheme(undefined).radius).toBe(0);
  });

  it('the `font` option and the config`s own family win over the theme`s', async () => {
    const withFont = await boot({ theme, font: 'Mine, serif' });
    expect(typography().fontFamily).toBe('Mine, serif');
    expect(announcerTheme(undefined).fontFamily).toBe('Mine, serif');
    expect(document.documentElement.style.getPropertyValue('--ap-font')).toBe('Mine, serif');
    expect(bootFont()).toContain('Mine');
    expect(bootFont()).not.toContain('Brand');
    withFont.dispose();
    document.body.innerHTML = '';
    const own = await boot({ theme, config: { title: 'T', spec: { theme: { type: { family: 'Config Face' } } } } as never });
    expect(bootFont()).toContain('Config Face');
    own.dispose();
  });
});
