// Web fonts must be loaded before pixi measures and rasterizes text, or the first frames render in
// a fallback face (and keep its metrics). Bundle the font with the game (e.g. `@fontsource/*` in
// Vite: no third-party font CDN at runtime) and await it before building text.

export interface EnsureFontsOptions {
  /** Give up waiting after this long, ms. Default 3000. */
  timeoutMs?: number;
  /**
   * The characters the game will show in these fonts. A font split into subsets (most web fonts:
   * Latin, Latin Extended, Cyrillic, Greek) loads only the files that cover this text, and the
   * default covers basic Latin alone. Pass your currency signs and one sample of each script you
   * ship, or the first "ł", "₽" or "Я" on screen is drawn in the fallback font.
   */
  text?: string;
}

/**
 * Wait for web fonts: CSS font shorthands such as `'800 1em Montserrat'`. Resolves after the
 * timeout at the latest, so a missing font never blocks the game (it falls back).
 */
export async function ensureFonts(fonts: string[], options: number | EnsureFontsOptions = {}): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const { timeoutMs = 3000, text } = typeof options === 'number' ? { timeoutMs: options } : options;
  const load = Promise.all(fonts.map((f) => (text ? document.fonts.load(f, text) : document.fonts.load(f)).catch(() => [])));
  await Promise.race([load, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
