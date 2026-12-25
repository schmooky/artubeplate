// How `createArtubeGame({ theme })` lays a compiled theme under what the game set itself. Every
// function here puts the theme first and the game's own value over it, key by key. No compiler
// in here: a game ships the compiled object and these few merges.

import type { GameConfig } from '../game/config';
import type { LoaderOptions } from '../game/loader';
import type { SilkHudOptions } from '../hud/silk-hud';
import type { MountSilkMenuOptions } from '../menu/bind';
import type { MenuThemeInput } from '../menu/theme';
import type { CompiledTheme } from './types';

const isGroup = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `over` laid on `base`: groups merge key by key, anything else replaces. Undefined keeps the base. */
export function layOver<T>(base: T, over: unknown): T {
  if (!isGroup(base) || !isGroup(over)) return (over === undefined ? base : over) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) if (value !== undefined) out[key] = layOver(out[key], value);
  return out as T;
}

const without = <T extends object>(group: T | undefined, keys: readonly string[]): T | undefined => {
  if (!group) return undefined;
  const out = Object.fromEntries(Object.entries(group).filter(([k]) => !keys.includes(k)));
  return Object.keys(out).length ? (out as T) : undefined;
};

/**
 * The theme with the game's `font` option in place of its own family: the option is the more
 * explicit of the two, and a game may pick it per language.
 */
export function themeWithFont(theme: CompiledTheme, font: string | undefined): CompiledTheme {
  if (!font) return theme;
  const { type: _type, ...bar } = theme.bar;
  const css = { ...theme.css, '--ap-font': font };
  return {
    ...theme,
    bar,
    css,
    menu: { ...theme.menu, font },
    intro: { ...theme.intro, fonts: { ...theme.intro.fonts, family: font } },
    announcer: { ...theme.announcer, fontFamily: font },
    loader: { ...theme.loader, font },
    splash: { ...theme.splash, font },
    typography: { ...theme.typography, fontFamily: font },
  };
}

/** The config with the theme's bar tokens under `config.spec.theme`. */
export function themedConfig(config: GameConfig, theme: CompiledTheme): GameConfig {
  if (!Object.keys(theme.bar).length) return config;
  const spec = (config.spec ?? {}) as Record<string, unknown>;
  return { ...config, spec: { ...spec, theme: layOver(theme.bar, spec['theme']) } } as GameConfig;
}

/** The painted bar's options with the theme's press, hover and spin under `paint.theme`. */
export function themedPaint(paint: SilkHudOptions, theme: CompiledTheme | null): SilkHudOptions {
  return theme && Object.keys(theme.hud).length ? { ...paint, theme: { ...theme.hud, ...paint.theme } } : paint;
}

// The tokens the canvas menu already takes from the mounted bar (menu/bind.ts). The bar wears the
// same theme, so they arrive that way, and a token the game set on the bar reaches the menu too.
const FROM_BAR = ['panel', 'surface', 'text', 'textDim', 'accent', 'focus', 'link', 'accentText', 'danger', 'knobOn'];

/** The canvas menu's options with the theme under `menu.theme`. */
export function themedMenu(menu: MountSilkMenuOptions, theme: CompiledTheme | null): MountSilkMenuOptions {
  if (!theme) return menu;
  const { font: _font, color, ...rest } = theme.menu;
  const own: MenuThemeInput = menu.hudTheme === false ? theme.menu : { ...rest, ...(without(color, FROM_BAR) ? { color: without(color, FROM_BAR)! } : {}) };
  return Object.keys(own).length ? { ...menu, theme: layOver(own, menu.theme) } : menu;
}

/** The loading screens with the theme under every studio splash that is given as options. */
export function themedLoader(loader: LoaderOptions | undefined, theme: CompiledTheme): LoaderOptions | undefined {
  if (!loader?.studio || !Object.keys(theme.splash).length) return loader;
  const one = <S extends object>(screen: S): S => {
    if ('show' in screen) return screen;
    const merged = layOver(theme.splash as S, screen);
    // `bar: true` asks for the default bar: it keeps the theme's corners
    return (screen as { bar?: unknown }).bar === true && theme.splash.bar ? { ...merged, bar: theme.splash.bar } : merged;
  };
  return { ...loader, studio: Array.isArray(loader.studio) ? loader.studio.map(one) : one(loader.studio) };
}

/** Set the theme's custom properties on an element. Returns what takes them off again. */
export function applyThemeVars(theme: CompiledTheme, element: HTMLElement): () => void {
  const names = Object.keys(theme.css);
  for (const name of names) element.style.setProperty(name, theme.css[name]!);
  return () => {
    for (const name of names) element.style.removeProperty(name);
  };
}
