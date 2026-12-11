// Baked localized text from the asset pipeline (pixi-silk/i18n), the game side.
//
//   import assets from 'artubeplate:assets';
//   import { loadBakedText } from '@artubeplate/core/assets';
//   import { SilkMessage } from 'pixi-silk/i18n/pixi';
//
//   // in mountView, while the loader is up
//   const text = await loadBakedText(assets, { locale: ctx.hud.ui.locale, renderer: ctx.app?.renderer });
//   const set = await text.prepare({ messages: { title: { key: 'bonus.title', size: 44 } } });
//   scene.addChild(new SilkMessage(set.get('title')));
//
// The Vite plugin compiles `silk.config.json` into files with hashed names and lists them in the
// manifest (`assets.silk`, see ./silk-build). This side picks the locale, fetches that one bundle
// and its atlas pages by their hashed URLs, and makes the theme. `pixi-silk/i18n/pixi` is imported
// only when it runs.

import type { AssetsManifest } from 'pixi.js';
import type { SilkBundle, ThemeData } from 'pixi-silk/i18n';
import type { PreparedSet, PrepareOptions, Silk, SilkOptions, SilkTheme } from 'pixi-silk/i18n/pixi';
import { urlParam } from '../rgs/runtime';
import { DEFAULT_ASSETS_BASE, joinPath } from './paths';

/** `assets.silk`: what the build wrote. Paths are relative to the assets base path. */
export interface BakedTextManifest {
  /** `sourceLocale` of the config (default `en`): the last step of every fallback chain. */
  defaultLocale: string;
  /** Bundles by the app's locale code: `{ en: 'i18n/en-<hash>.silk' }`. */
  locales: Record<string, string>;
  /** Atlas pages by the name the bundles give them: `{ 'atlas/latin-0.webp': 'i18n/atlas/latin-0-<hash>.webp' }`. */
  pages: Record<string, string>;
  /** Locales that lack some keys. Their missing messages come from the default locale. */
  incomplete?: string[];
  /** The theme file, as the compile read it. */
  theme?: ThemeData;
}

/** The manifest of `artubeplate:assets`, with `silk` when the game has a `silk.config.json`. */
export type AssetsWithText = AssetsManifest & { silk?: BakedTextManifest };

const norm = (code: string): string => code.trim().toLowerCase().replace(/_/g, '-');

/**
 * The locales to try for `wanted`, best first, out of `available`: the code, then shorter and
 * shorter (`zh-Hant-TW`, `zh-Hant`, `zh`), then `fallback`. Case and `_` do not matter. Each code
 * comes once, as `available` spells it.
 */
export function localeChain(wanted: string | undefined, available: readonly string[], fallback?: string): string[] {
  const known = new Map(available.map((a) => [norm(a), a]));
  const out: string[] = [];
  const take = (code: string): void => {
    const hit = known.get(norm(code));
    if (hit !== undefined && !out.includes(hit)) out.push(hit);
  };
  const parts = norm(wanted ?? '').split('-').filter(Boolean);
  for (let n = parts.length; n > 0; n--) take(parts.slice(0, n).join('-'));
  if (fallback) take(fallback);
  return out;
}

/** The language of the launch URL as written (`?lng=ar-EG`), from the parameters the runtime reads. */
function sessionLanguage(): string | undefined {
  for (const name of ['lng', 'lang', 'language', 'locale']) {
    const v = urlParam(name);
    if (v) return v;
  }
  return undefined;
}

export interface LoadBakedTextOptions {
  /**
   * The language to show: a code (`ar-EG`), or the HUD's locale (`ctx.hud.ui.locale`, read once).
   * Default: the launch URL's `?lng=`, the language the HUD shows.
   */
  locale?: string | { get(): string } | undefined;
  /** The renderer, for the Silk this call makes: it checks once for WebGL2 or WebGPU. */
  renderer?: SilkOptions['renderer'] | undefined;
  /** Other options of the Silk this call makes (`dynamicText` for player names). */
  create?: Omit<SilkOptions, 'renderer'>;
  /** A Silk to add the bundles to, instead of a new one. A bundle it already uses is not loaded again. */
  silk?: Silk;
  /**
   * Load the default locale too, for keys the chosen one lacks. Default: only when the build found
   * keys missing in the chosen locale (`incomplete` in the manifest).
   */
  fallback?: boolean;
  /** Where the processed files are served, relative to the page. Default `assets`. */
  basePath?: string;
}

/** What `loadBakedText` loaded. */
export interface BakedText {
  readonly silk: Silk;
  /** The locale shown: the first code of `chain`. Silk's `prepare` takes it as `locale`. */
  readonly locale: string;
  /** The default locale when its bundle was loaded as well, else undefined. */
  readonly fallbackLocale: string | undefined;
  /** The bundle of `locale`. */
  readonly bundle: SilkBundle;
  /** The locale reads right to left. */
  readonly rtl: boolean;
  /** The theme of the build, made for this Silk. Null when the manifest has none. */
  readonly theme: SilkTheme | null;
  /** The codes that had a bundle, best first. */
  readonly chain: readonly string[];
  /** Silk's `prepare` with `locale`, `fallbackLocale` and `theme` filled in. */
  prepare<Names extends string>(options: Omit<PrepareOptions<Names>, 'locale' | 'fallbackLocale' | 'theme'> & { theme?: SilkTheme }): Promise<PreparedSet<Names>>;
  /** Stops using the bundles this call added. Release the prepared sets first. */
  release(): void;
}

/**
 * Load the baked text for one locale: the best bundle of the fallback chain (`ar-EG`, `ar`, then
 * the default locale), its atlas pages, and the theme. Only that locale is downloaded, plus the
 * default locale when the build found keys missing in it.
 */
export async function loadBakedText(manifest: AssetsWithText, opts: LoadBakedTextOptions = {}): Promise<BakedText> {
  const text = manifest.silk;
  if (!text) throw new Error('artubeplate: the assets manifest has no baked text. Put silk.config.json next to vite.config.ts (docs/FONTS.md, "Baked localized text").');
  const available = Object.keys(text.locales);
  const wanted = typeof opts.locale === 'object' && opts.locale ? opts.locale.get() : (opts.locale ?? sessionLanguage());
  const chain = localeChain(wanted, available, text.defaultLocale);
  // a default locale that was not compiled: the first bundle there is
  if (!chain.length && available.length) chain.push(available[0]!);
  const locale = chain[0];
  if (locale === undefined) throw new Error('artubeplate: the assets manifest lists no baked text bundle');
  const base = opts.basePath ?? DEFAULT_ASSETS_BASE;
  const { Silk, silkBundleLoader, loadAtlasPage } = await import('pixi-silk/i18n/pixi');
  const silk = opts.silk ?? (await Silk.create({ ...opts.create, ...(opts.renderer !== undefined ? { renderer: opts.renderer } : {}) }));
  const added: SilkBundle[] = [];
  const use = async (code: string): Promise<SilkBundle> => {
    const inUse = silk.bundles.get(code);
    if (inUse) return inUse;
    // A plain path ending in `.silk`, never a data: URL: the loader recognises the extension.
    const bundle = await silkBundleLoader.load(joinPath(base, text.locales[code]!));
    await silk.addBundle(bundle, (_url, page) => {
      const file = text.pages[page.file];
      if (!file) throw new Error(`artubeplate: the atlas page "${page.file}" of the ${code} bundle is not in the assets manifest`);
      return loadAtlasPage(joinPath(base, file));
    });
    added.push(bundle);
    return bundle;
  };
  const withFallback = locale !== text.defaultLocale && available.includes(text.defaultLocale) && (opts.fallback ?? !!text.incomplete?.includes(locale));
  const fallbackLocale = withFallback ? text.defaultLocale : undefined;
  const [bundle] = await Promise.all([use(locale), fallbackLocale ? use(fallbackLocale) : null]);
  const theme = text.theme ? silk.createTheme(text.theme) : null;
  return {
    silk,
    locale,
    fallbackLocale,
    bundle,
    rtl: bundle.dir === 1,
    theme,
    chain,
    async prepare(options) {
      const t = options.theme ?? theme;
      if (!t) throw new Error('artubeplate: baked text has no theme: pass `theme`, or keep theme.json next to silk.config.json');
      return silk.prepare({ ...options, locale, theme: t, ...(fallbackLocale ? { fallbackLocale } : {}) });
    },
    release() {
      for (const b of added.splice(0)) silk.releaseBundle(b);
    },
  };
}
