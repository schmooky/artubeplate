// A studio's own loading screen: a logo over a blurred picture, a progress bar, and an exit that
// hands over to the intro without a cut.
//
// It is DOM and CSS on purpose. It has to be on screen before the renderer exists and before a
// single texture is decoded, it must not compete with the game for the GPU while the art loads,
// and a blurred background is one CSS filter here. When loading ends it does not pop off: the
// blur clears, the veil and the logo fade, and what is left is the picture the game itself draws
// underneath (give it the game's backdrop as `background`), so the intro seems to grow out of it.
//
// The Artube loading screen is the platform's and stays the default. This screen comes after it
// (`from`), or instead of it where the platform has agreed to that (`loader.artube: false`). With
// `studioSplash()` from `@artubeplate/core/vite` the same markup is written into index.html, on
// screen from the first paint; this code then takes that element over and does not build its own.

import type { LoaderScreen } from './loader';
import { SPLASH_CSS, SPLASH_ID, SPLASH_STYLE_ID, splashHtml, type StudioSplashLook } from './splash-markup';

export * from './splash-markup';

export interface StudioSplashOptions extends Omit<StudioSplashLook, 'logo' | 'caption'> {
  /**
   * When this screen takes over, as boot progress 0..1. Default 0 without the Artube loader and
   * 0.6 with it (the Artube loader covers connecting, this one the art). `1` shows it only once
   * everything is loaded: a logo beat of `minMs` before the intro.
   */
  from?: number;
  /** The logo: an image URL, or an element of your own (an inline SVG, a Lottie host). */
  logo?: string | HTMLElement;
  /** A line under the bar. A function gets the progress 0..1 (`(p) => `${Math.round(p * 100)}%``). */
  caption?: string | ((progress: number) => string);
  /** Least time on screen in ms, so a fast load does not flash it. Default 900. */
  minMs?: number;
  /**
   * How it leaves. `unblur` (the default with a `background`): the picture sharpens while the
   * logo and the veil fade, then the screen fades off what the game drew underneath. `fade`: it
   * fades as a whole.
   */
  exit?: 'unblur' | 'fade';
  /** Where it mounts. Default `document.body`, covering the viewport. In another host it fills that host. */
  host?: HTMLElement;
}

/** The studio loading screen as a `LoaderScreen`. Nothing is on the page until `show()`. */
export function createStudioSplash(options: StudioSplashOptions = {}): LoaderScreen {
  const doc = (options.host?.ownerDocument ?? document) as Document;
  if (!doc.getElementById(SPLASH_STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = SPLASH_STYLE_ID;
    style.textContent = SPLASH_CSS;
    doc.head.appendChild(style);
  }
  const exitMs = Math.max(0, options.exitMs ?? 650);
  const exit = options.exit ?? (options.background ? 'unblur' : 'fade');

  // The screen index.html already shows (the Vite plugin wrote it), or one built here.
  let root = options.host ? null : doc.getElementById(SPLASH_ID);
  const adopted = !!root;
  if (!root) {
    const look: StudioSplashLook = {
      ...options,
      logo: typeof options.logo === 'string' ? options.logo : undefined,
      caption: options.caption === undefined ? undefined : typeof options.caption === 'string' ? options.caption : options.caption(0),
    };
    const holder = doc.createElement('div');
    holder.innerHTML = splashHtml(look, { hosted: !!options.host });
    root = holder.firstElementChild as HTMLElement;
    if (options.logo && typeof options.logo !== 'string') {
      options.logo.classList.add('ap-splash__logo');
      root.querySelector('.ap-splash__center')?.prepend(options.logo);
    }
  }
  const screen = root;
  const fill = screen.querySelector<HTMLElement>('.ap-splash__bar > i');
  const caption = screen.querySelector<HTMLElement>('.ap-splash__caption');

  const paint = (p: number): void => {
    if (fill) fill.style.transform = `scaleX(${p})`;
    screen.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    if (caption && typeof options.caption === 'function') caption.textContent = options.caption(p);
  };
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const still = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = false;
  let leaving = false;

  return {
    minMs: options.minMs ?? 900,
    // What is underneath starts to show once the picture is sharp: the intro may enter then.
    revealAfterMs: exit === 'unblur' ? exitMs : 0,
    show() {
      if (shown) return;
      shown = true;
      if (!adopted) {
        paint(0);
        (options.host ?? doc.body).appendChild(screen);
        // A frame at opacity 0 first, so the fade-in runs (and so it can sit under a screen that
        // is about to leave without a flash).
        void screen.offsetWidth;
      }
      screen.classList.add('is-on');
    },
    setProgress(p) {
      if (shown && !leaving) paint(Math.max(0, Math.min(1, p)));
    },
    async hide() {
      if (leaving) return;
      leaving = true;
      if (!shown && !adopted) return;
      const calm = still();
      if (exit === 'unblur' && !calm) {
        screen.classList.add('is-leaving');
        await wait(exitMs);
      }
      screen.classList.add('is-leaving', 'is-gone');
      await wait(calm ? 120 : 360);
      screen.remove();
    },
    remove() {
      leaving = true;
      screen.remove();
    },
  };
}
