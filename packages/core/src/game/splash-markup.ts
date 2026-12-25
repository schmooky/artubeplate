// The studio loading screen as plain strings: its CSS and its markup. No DOM here, so the same
// code builds the screen in the browser (`createStudioSplash`) and writes it into index.html at
// build time (`studioSplash()` from `@artubeplate/core/vite`), where it is on screen from the
// first paint, before any script has loaded.

/** The part of the screen that can be written into a page: everything but functions and elements. */
export interface StudioSplashLook {
  /** The logo: an image URL. */
  logo?: string;
  /** Shown when there is no logo, and as the screen's accessible name. */
  title?: string;
  /** A line under the bar. */
  caption?: string;
  /** The picture behind: an image URL. Without one the screen is `color`. */
  background?: string;
  /** The colour behind the picture, and the whole screen without one. Default `#0b0d10`. */
  color?: string;
  /** Blur of the picture in CSS pixels. Default 18. 0 leaves it sharp. */
  blur?: number;
  /** Darkness laid over the picture, 0..1. Default 0.45. */
  dim?: number;
  /** The bar's and the caption's colour. Default white. */
  accent?: string;
  /** The progress bar. Default true. An object sizes it (`radius` default 0: square). */
  bar?: boolean | { width?: number; height?: number; radius?: number; track?: string };
  /** Widest the logo gets, in CSS pixels. Default 320 (and never over 60% of the screen). */
  logoWidth?: number;
  /** CSS font family of the title and the caption. Default the page's. */
  font?: string;
  /** The exit's length in ms. Default 650. */
  exitMs?: number;
  /** Extra class on the root, to restyle any part from your own CSS (`.ap-splash__logo`, `__bar`, `__caption`). */
  className?: string;
}

export const SPLASH_ID = 'ap-splash';
export const SPLASH_STYLE_ID = 'artubeplate-splash';

export const SPLASH_CSS = `
.ap-splash { position: fixed; inset: 0; z-index: 9990; overflow: hidden; display: grid; place-items: center; background: var(--ap-splash-color, #0b0d10); color: var(--ap-splash-accent, #fff); opacity: 0; transition: opacity 0.25s ease; pointer-events: auto; contain: strict; }
.ap-splash.is-hosted { position: absolute; }
.ap-splash.is-on { opacity: 1; }
.ap-splash__bg { position: absolute; inset: -6%; background: center / cover no-repeat; filter: blur(var(--ap-splash-blur, 18px)); transform: scale(1.04); transition: filter var(--ap-splash-exit, 650ms) ease, transform var(--ap-splash-exit, 650ms) ease; }
.ap-splash__veil { position: absolute; inset: 0; background: #000; opacity: var(--ap-splash-dim, 0.45); transition: opacity var(--ap-splash-exit, 650ms) ease; }
.ap-splash__center { position: relative; display: flex; flex-direction: column; align-items: center; gap: 28px; padding: 24px; max-width: 100%; transition: opacity calc(var(--ap-splash-exit, 650ms) * 0.6) ease, transform var(--ap-splash-exit, 650ms) ease; }
.ap-splash__logo { display: block; width: min(var(--ap-splash-logo, 320px), 60vw); max-height: 40vh; object-fit: contain; }
.ap-splash__title { margin: 0; font-family: var(--ap-splash-font, inherit); font-weight: 900; font-size: clamp(28px, 7vw, 64px); line-height: 1.05; letter-spacing: 0.04em; text-transform: uppercase; text-align: center; }
.ap-splash__bar { width: min(var(--ap-splash-bar-w, 260px), 70vw); height: var(--ap-splash-bar-h, 6px); border-radius: var(--ap-splash-bar-r, 0); background: var(--ap-splash-track, rgba(255, 255, 255, 0.18)); overflow: hidden; }
.ap-splash__bar > i { display: block; width: 100%; height: 100%; border-radius: inherit; background: currentColor; transform-origin: 0 50%; transform: scaleX(0); transition: transform 0.25s ease-out; }
.ap-splash__caption { min-height: 1.2em; font-family: var(--ap-splash-font, inherit); font-weight: 700; font-size: 13px; line-height: 1.2; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.85; font-variant-numeric: tabular-nums; }
.ap-splash__slides { display: grid; width: min(var(--ap-splash-slides, 420px), 84vw); text-align: center; font-family: var(--ap-splash-font, inherit); color: #f3f6e8; cursor: pointer; user-select: none; -webkit-user-select: none; }
.ap-splash__slide { grid-area: 1 / 1; display: grid; gap: 10px; justify-items: center; align-content: start; opacity: 0; visibility: hidden; transition: opacity 0.18s linear, visibility 0s 0.18s; }
.ap-splash__slide.is-on { opacity: 1; visibility: visible; transition: opacity 0.18s linear; }
.ap-splash__slide img { display: block; max-width: 100%; max-height: 22vh; object-fit: contain; }
.ap-splash__slide b { font-weight: 800; font-size: clamp(18px, 4.6vw, 26px); line-height: 1.15; }
.ap-splash__slide span { font-weight: 500; font-size: clamp(13px, 3.4vw, 16px); line-height: 1.4; opacity: 0.82; }
.ap-splash__pips { display: flex; gap: 6px; justify-content: center; }
.ap-splash__pips > i { width: 14px; height: 4px; background: #f3f6e8; opacity: 0.28; }
.ap-splash__pips > i.is-on { background: var(--ap-splash-accent, #fff); opacity: 1; }
.ap-splash.is-leaving { pointer-events: none; }
.ap-splash.is-leaving .ap-splash__bg { filter: blur(0); transform: scale(1); }
.ap-splash.is-leaving .ap-splash__veil { opacity: 0; }
.ap-splash.is-leaving .ap-splash__center { opacity: 0; transform: translateY(-8px) scale(0.98); }
.ap-splash.is-gone { opacity: 0; transition: opacity 0.35s ease; }
@media (prefers-reduced-motion: reduce) { .ap-splash__bg, .ap-splash__center, .ap-splash__bar > i, .ap-splash__slide, .ap-splash__slide.is-on { transition: none; } }
`;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The custom properties the look sets on the root, as `name: value` pairs. */
export function splashVars(look: StudioSplashLook): Array<[string, string]> {
  const vars: Array<[string, string]> = [];
  const set = (name: string, value: string | undefined): void => {
    if (value !== undefined && value !== '') vars.push([name, value]);
  };
  set('--ap-splash-color', look.color);
  set('--ap-splash-accent', look.accent);
  set('--ap-splash-blur', `${Math.max(0, look.blur ?? 18)}px`);
  set('--ap-splash-dim', String(Math.max(0, Math.min(1, look.dim ?? 0.45))));
  set('--ap-splash-exit', `${Math.max(0, look.exitMs ?? 650)}ms`);
  set('--ap-splash-font', look.font);
  if (look.logoWidth) set('--ap-splash-logo', `${look.logoWidth}px`);
  if (typeof look.bar === 'object') {
    if (look.bar.width) set('--ap-splash-bar-w', `${look.bar.width}px`);
    if (look.bar.height) set('--ap-splash-bar-h', `${look.bar.height}px`);
    if (look.bar.radius !== undefined) set('--ap-splash-bar-r', `${look.bar.radius}px`);
    set('--ap-splash-track', look.bar.track);
  }
  return vars;
}

/**
 * The screen's markup. `visible` writes it already shown (for index.html: on screen at the first
 * paint); `hosted` makes it fill its parent and not the viewport.
 */
export function splashHtml(look: StudioSplashLook, state: { visible?: boolean; hosted?: boolean } = {}): string {
  const classes = ['ap-splash', state.hosted ? 'is-hosted' : '', state.visible ? 'is-on' : '', look.className ?? ''].filter(Boolean).join(' ');
  const style = splashVars(look)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
  const label = look.title ? `${look.title}: loading` : 'Loading';
  const parts: string[] = [];
  if (look.background) {
    parts.push(`<div class="ap-splash__bg" style="${esc(`background-image: url(${JSON.stringify(look.background)})`)}"></div>`, '<div class="ap-splash__veil"></div>');
  }
  const center: string[] = [];
  if (look.logo) center.push(`<img class="ap-splash__logo" src="${esc(look.logo)}" alt="${esc(look.title ?? '')}" decoding="async">`);
  else if (look.title) center.push(`<p class="ap-splash__title">${esc(look.title)}</p>`);
  if (look.bar ?? true) center.push('<div class="ap-splash__bar"><i></i></div>');
  if (look.caption !== undefined) center.push(`<div class="ap-splash__caption">${esc(look.caption)}</div>`);
  parts.push(`<div class="ap-splash__center">${center.join('')}</div>`);
  return `<div id="${SPLASH_ID}" class="${esc(classes)}" style="${esc(style)}" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${parts.join('')}</div>`;
}
