// A portrait-only game: `orientation: 'portrait'` in createArtubeGame.
//
// The game lives in a column of the portrait design aspect. On a screen wider than that (a
// desktop, a tablet held sideways) the column stands in the middle at full height, and the sides
// show the game's picture scaled to cover and blurred. A phone held sideways gets a prompt to turn
// it upright, and the game waits under it.
//
// What is in the column follows the column, not the window. The canvas fills it. The column has
// layout containment, so `position: fixed` inside it (the HUD bar, its dialogs, the loading
// screens) fills the column. The HUD is told it is an upright phone: `channel: 'mobile'` at mount,
// and `data-orientation` held at `portrait` (open-slot-ui reads the window for it).
//
// The math is pure (`portraitLayout`, `portraitText`) and runs without a DOM.

import type { ViewportRect } from '../scenes/smart';
import { directionOf } from '../ui/direction';
import { studioScreens, type LoaderOptions, type LoaderScreen } from './loader';
import { SPLASH_ID } from './splash-markup';

/** `any`: the game lays out for any screen (the default). `portrait`: an upright game only. */
export type GameOrientation = 'any' | 'portrait';

/** The column's shape. All aspects are width over height. */
export interface PortraitShape {
  /** The column on a wider screen. Default 9/16, the portrait design viewport (1080×1920). */
  aspect?: number;
  /**
   * A screen between `minAspect` and `maxAspect` is filled whole: a 20:9 phone, a phone with its
   * browser bars, a tablet held upright. Default 9/21 and 5/6. A screen narrower than `minAspect`
   * gets a column of `minAspect`, centred; one wider than `maxAspect` a column of `aspect`.
   */
  minAspect?: number;
  maxAspect?: number;
}

export interface TurnPromptOptions {
  /** A touch screen held sideways counts as a phone when its height is at most this, CSS px. Default 600. */
  phoneMax?: number;
}

export interface PortraitOptions extends PortraitShape {
  /**
   * The picture at the sides: an image URL. Default the studio loading screen's `background`
   * (`loader.studio.background`). `false`: the colour alone.
   */
  backdrop?: string | false;
  /** Blur of the picture, CSS px. Default 32. */
  blur?: number;
  /** Darkness over the picture, 0..1. Default 0.35. */
  dim?: number;
  /** Behind the picture, and the column's own ground. Default `#0b0d10`. */
  color?: string;
  /**
   * The prompt on a phone held sideways (a touch screen wider than tall, at most `phoneMax` tall).
   * Default on. `false`: never; the game then shows in a small column.
   */
  turn?: boolean | TurnPromptOptions;
}

/** `fill`: the column is the whole screen. `column`: the backdrop shows around it. `turn`: the prompt is up. */
export type PortraitMode = 'fill' | 'column' | 'turn';

export interface PortraitLayout {
  mode: PortraitMode;
  /** The column in window CSS px. Under the prompt it keeps the upright size of the screen. */
  column: ViewportRect;
}

export interface PortraitScreen {
  width: number;
  height: number;
  /** A coarse pointer (a phone, a tablet). Only a touch screen is asked to turn. */
  touch?: boolean;
}

export const PORTRAIT_ASPECT = 9 / 16;
export const PORTRAIT_MIN_ASPECT = 9 / 21;
export const PORTRAIT_MAX_ASPECT = 5 / 6;
export const TURN_PHONE_MAX = 600;

/** Where the column goes on `screen`, and whether the turn prompt shows. `phoneMax` 0: never. */
export function portraitLayout(screen: PortraitScreen, shape: PortraitShape = {}, phoneMax = TURN_PHONE_MAX): PortraitLayout {
  const w = Math.max(1, Math.round(screen.width));
  const h = Math.max(1, Math.round(screen.height));
  const aspect = shape.aspect && shape.aspect > 0 ? shape.aspect : PORTRAIT_ASPECT;
  const min = Math.min(shape.minAspect ?? PORTRAIT_MIN_ASPECT, aspect);
  const max = Math.max(shape.maxAspect ?? PORTRAIT_MAX_ASPECT, aspect);
  if (screen.touch && w > h && h <= phoneMax) {
    // A phone held sideways: the game keeps the size it has upright, so turning back is no relayout.
    const upright = portraitLayout({ width: h, height: w }, shape, 0);
    return { mode: 'turn', column: { ...upright.column, x: 0, y: 0 } };
  }
  const r = w / h;
  if (r > max) {
    const cw = Math.min(w, Math.round(h * aspect));
    return { mode: 'column', column: { x: Math.round((w - cw) / 2), y: 0, width: cw, height: h } };
  }
  if (r < min) {
    const ch = Math.min(h, Math.round(w / min));
    return { mode: 'column', column: { x: 0, y: Math.round((h - ch) / 2), width: w, height: ch } };
  }
  return { mode: 'fill', column: { x: 0, y: 0, width: w, height: h } };
}

/** The prompt's copy. A game overrides the keys in `config.messages`, per language. */
export const PORTRAIT_MESSAGES = {
  portrait_turn_title: 'Turn your phone upright',
  portrait_turn_note: 'This game is played upright.',
} as const;

/** The prompt's title and note for `language`: its own messages, then its base language, then English, then the defaults. */
export function portraitText(messages: Record<string, Record<string, string>> | undefined, language = 'en'): { title: string; note: string; dir: 'ltr' | 'rtl' } {
  const base = language.split(/[-_]/)[0] ?? language;
  const pick = (key: keyof typeof PORTRAIT_MESSAGES): string => messages?.[language]?.[key] ?? messages?.[base]?.[key] ?? messages?.en?.[key] ?? PORTRAIT_MESSAGES[key];
  return { title: pick('portrait_turn_title'), note: pick('portrait_turn_note'), dir: directionOf(language) };
}

export const PORTRAIT_STYLE_ID = 'artubeplate-portrait';

export const PORTRAIT_CSS = `
.ap-portrait { position: fixed; inset: 0; overflow: hidden; background: var(--ap-portrait-color, #0b0d10); }
.ap-portrait__backdrop, .ap-portrait__turn-bg { position: absolute; inset: calc(var(--ap-portrait-blur, 32px) * -2); background: center / cover no-repeat; filter: blur(var(--ap-portrait-blur, 32px)); pointer-events: none; }
.ap-portrait__backdrop::after { content: ""; position: absolute; inset: 0; background: #000; opacity: var(--ap-portrait-dim, 0.35); }
.ap-portrait[data-mode="fill"] > .ap-portrait__backdrop, .ap-portrait[data-turn="true"] > .ap-portrait__backdrop { display: none; }
.ap-portrait__column { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; contain: strict; container: ap-column / size; background: var(--ap-portrait-color, #0b0d10); }
.ap-portrait[data-mode="column"] > .ap-portrait__column { box-shadow: 0 0 48px rgba(0, 0, 0, 0.5); }
.ap-portrait__turn { position: absolute; inset: 0; z-index: 1; display: none; place-items: center; overflow: hidden; padding: 24px calc(24px + env(safe-area-inset-right)) 24px calc(24px + env(safe-area-inset-left)); background: var(--ap-portrait-color, #0b0d10); color: #fff; text-align: center; font-family: var(--ap-portrait-font, system-ui, sans-serif); pointer-events: auto; touch-action: none; -webkit-user-select: none; user-select: none; outline: none; }
.ap-portrait[data-turn="true"] > .ap-portrait__turn { display: grid; }
.ap-portrait__turn-bg { opacity: 0.5; }
.ap-portrait__turn-body { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 420px; }
.ap-portrait__turn svg { width: 96px; height: 96px; margin-bottom: 10px; overflow: visible; }
.ap-portrait__phone { transform-origin: 48px 48px; animation: ap-portrait-turn 3s ease-in-out infinite; }
@keyframes ap-portrait-turn {
  0%, 15% { transform: rotate(-90deg); opacity: 1; }
  45%, 80% { transform: rotate(0deg); opacity: 1; }
  92% { transform: rotate(0deg); opacity: 0; }
  93% { transform: rotate(-90deg); opacity: 0; }
  100% { transform: rotate(-90deg); opacity: 1; }
}
.ap-portrait__turn-title { margin: 0; font-size: 20px; font-weight: 800; line-height: 1.2; letter-spacing: 0.02em; }
.ap-portrait__turn-note { margin: 0; font-size: 14px; line-height: 1.35; opacity: 0.72; }
@media (prefers-reduced-motion: reduce) { .ap-portrait__phone { animation: none; } }
/* What the kit's own CSS reads from the window, read from the column. */
.ap-portrait__column .OpenSlotUiContainer[data-channel="mobile"][data-orientation="portrait"] { --hs-spin: clamp(64px, calc(100cqw - 222px), 107px); }
@container ap-column (max-width: 359px) { .OpenSlotUiContainer[data-channel="mobile"] .Accordion__panel { padding: 0 4px 10px; } }
.ap-portrait__column .ap-splash__logo { width: min(var(--ap-splash-logo, 320px), 60cqw); max-height: 40cqh; }
.ap-portrait__column .ap-splash__title { font-size: clamp(28px, 7cqw, 64px); }
.ap-portrait__column .ap-splash__bar { width: min(var(--ap-splash-bar-w, 260px), 70cqw); }
/* The Artube screen keeps its upright proportions (its CSS asks the window's orientation). */
.ap-portrait__column #loader .loader-artube-logo, .ap-portrait__column #loader .loader-partner-logo { background-position-y: 41%; background-size: min(55%, 600px) auto; }
.ap-portrait__column #loader .progress-container { bottom: 21.6%; }
.ap-portrait__column #loader .progress-bg { width: 55%; height: 1.9cqh; }
`;

const PHONE_SVG = `<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
<path opacity="0.5" d="M48 8A40 40 0 0 1 88 48M82 42L88 49L94 42M48 88A40 40 0 0 1 8 48M2 54L8 47L14 54"/>
<g class="ap-portrait__phone"><rect x="33" y="17" width="30" height="62" rx="6"/><path d="M44 24H52"/><circle cx="48" cy="71" r="1.6" fill="currentColor" stroke="none"/></g>
</svg>`;

/** The parts of the HUD the frame talks to. */
interface HudLike {
  root: HTMLElement;
  ui: { setScreen(width: number, height: number): void };
}

/** The part of the mixer the frame mutes while the prompt is up. */
interface MutableAudio {
  setMuted(muted: boolean): void;
}

export interface PortraitFrame {
  /** The whole frame: the backdrop, the column and the prompt. It covers the window. */
  readonly root: HTMLElement;
  /** Where the game lives. */
  readonly column: HTMLElement;
  /** Where the HUD mounts: the game's `hudHost`, moved into the column, or the column. */
  readonly hudHost: HTMLElement;
  /** Where the scene mounts: the game's `sceneHost`, moved into the column, or `hudHost`. */
  readonly sceneHost: HTMLElement;
  readonly layout: PortraitLayout;
  /** The turn prompt is up: no input reaches the game, autoplay waits, the sound is off. */
  readonly turned: boolean;
  /** Called after the column moved or the prompt came or went. */
  onChange(fn: (frame: PortraitFrame) => void): () => void;
  /** Change the look or the shape (a bonus with its own picture, a story's controls). */
  update(options: PortraitOptions): void;
  /** The prompt's copy, from the game's messages (`portrait_turn_title`, `portrait_turn_note`). */
  localize(messages: Record<string, Record<string, string>> | undefined, language?: string): void;
  /** Show the prompt whatever the screen, or stop doing so (a storybook, a test). */
  previewTurn(on: boolean): void;
  /** @internal The loader options with the studio screen in the column. */
  loaderOptions(loader: LoaderOptions | undefined): LoaderOptions | undefined;
  /** @internal Hold the HUD at an upright phone in the column. */
  bindHud(hud: HudLike): () => void;
  /** @internal Mute the mixer while the prompt is up. */
  bindAudio(mixer: MutableAudio, muted: () => boolean): () => void;
  /** Take the frame down; the game's own hosts go back where they were. */
  destroy(): void;
}

export interface MountPortraitOptions extends PortraitOptions {
  hudHost?: HTMLElement;
  sceneHost?: HTMLElement;
  /** The picture when `backdrop` is not set (createArtubeGame passes the studio screen's). */
  fallbackBackdrop?: string;
  messages?: Record<string, Record<string, string>>;
  language?: string;
  /** Font family of the prompt. */
  font?: string;
}

const isScreen = (v: unknown): v is LoaderScreen => !!v && typeof (v as LoaderScreen).show === 'function';
let frames = 0;

/** Build the frame and move the game's hosts and the loading screens into its column. */
export function mountPortrait(options: MountPortraitOptions = {}): PortraitFrame {
  const doc = document;
  let opts: MountPortraitOptions = { ...options };
  if (!doc.getElementById(PORTRAIT_STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = PORTRAIT_STYLE_ID;
    style.textContent = PORTRAIT_CSS;
    doc.head.appendChild(style);
  }
  const id = `ap-portrait-${++frames}`;
  const root = doc.createElement('div');
  root.className = 'ap-portrait';
  root.innerHTML = `<div class="ap-portrait__backdrop"></div><div class="ap-portrait__column"></div>
<div class="ap-portrait__turn" role="alertdialog" aria-modal="true" aria-labelledby="${id}-title" aria-describedby="${id}-note" tabindex="-1">
<div class="ap-portrait__turn-bg"></div><div class="ap-portrait__turn-body">${PHONE_SVG}<p class="ap-portrait__turn-title" id="${id}-title"></p><p class="ap-portrait__turn-note" id="${id}-note"></p></div></div>`;
  const backdrop = root.querySelector<HTMLElement>('.ap-portrait__backdrop')!;
  const column = root.querySelector<HTMLElement>('.ap-portrait__column')!;
  const prompt = root.querySelector<HTMLElement>('.ap-portrait__turn')!;
  const promptBg = root.querySelector<HTMLElement>('.ap-portrait__turn-bg')!;
  const titleEl = root.querySelector<HTMLElement>('.ap-portrait__turn-title')!;
  const noteEl = root.querySelector<HTMLElement>('.ap-portrait__turn-note')!;

  // The game's own hosts go into the column, in their order; the frame takes their place.
  const own = (el: HTMLElement | undefined): el is HTMLElement => !!el && el !== doc.body && el !== doc.documentElement;
  const moved = [...new Set([opts.sceneHost, opts.hudHost].filter(own))];
  const homes = moved.map((el) => ({ el, parent: el.parentNode, next: el.nextSibling }));
  const anchor = moved[0];
  if (anchor?.parentNode) anchor.parentNode.insertBefore(root, anchor);
  else doc.body.appendChild(root);
  for (const el of moved) column.appendChild(el);
  const hudHost = own(opts.hudHost) ? opts.hudHost : column;
  const sceneHost = own(opts.sceneHost) ? opts.sceneHost : hudHost;
  // The loading screens already on the page (the Artube one, a studio screen written into
  // index.html) show in the column too.
  for (const el of [doc.querySelector<HTMLElement>('#loader.loader'), doc.getElementById(SPLASH_ID)]) if (el) column.appendChild(el);

  const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
  let layout: PortraitLayout = { mode: 'fill', column: { x: 0, y: 0, width: 0, height: 0 } };
  let turned = false;
  let preview = false;
  const listeners = new Set<(frame: PortraitFrame) => void>();
  const huds = new Set<() => void>();

  const look = (): void => {
    const picture = opts.backdrop === false ? undefined : (opts.backdrop ?? opts.fallbackBackdrop);
    const image = picture ? `url(${JSON.stringify(picture)})` : 'none';
    backdrop.style.backgroundImage = image;
    promptBg.style.backgroundImage = image;
    root.style.setProperty('--ap-portrait-blur', `${Math.max(0, opts.blur ?? 32)}px`);
    root.style.setProperty('--ap-portrait-dim', String(Math.max(0, Math.min(1, opts.dim ?? 0.35))));
    if (opts.color) root.style.setProperty('--ap-portrait-color', opts.color);
    else root.style.removeProperty('--ap-portrait-color');
    if (opts.font) root.style.setProperty('--ap-portrait-font', opts.font);
  };

  const phoneMax = (): number => (opts.turn === false ? 0 : typeof opts.turn === 'object' ? (opts.turn.phoneMax ?? TURN_PHONE_MAX) : TURN_PHONE_MAX);
  const apply = (): void => {
    const next = portraitLayout({ width: window.innerWidth, height: window.innerHeight, touch: coarse?.matches ?? false }, opts, phoneMax());
    const nextTurned = next.mode === 'turn' || preview;
    const c = next.column;
    const p = layout.column;
    const same = c.x === p.x && c.y === p.y && c.width === p.width && c.height === p.height;
    if (same && next.mode === layout.mode && nextTurned === turned) return;
    layout = next;
    Object.assign(column.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${c.width}px`, height: `${c.height}px` });
    root.dataset.mode = next.mode;
    if (nextTurned !== turned) {
      turned = nextTurned;
      root.dataset.turn = String(turned);
      column.inert = turned;
      if (turned) prompt.focus({ preventScroll: true });
    }
    for (const sync of huds) sync();
    for (const fn of [...listeners]) fn(frame);
  };

  // While the prompt is up no key reaches the game (the HUD listens on the document).
  const blockKeys = (e: KeyboardEvent): void => {
    if (!turned) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', blockKeys, true);
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  coarse?.addEventListener?.('change', apply);

  const localize = (messages: Record<string, Record<string, string>> | undefined, language = opts.language ?? 'en'): void => {
    const text = portraitText(messages, language);
    titleEl.textContent = text.title;
    noteEl.textContent = text.note;
    prompt.dir = text.dir;
  };

  const frame: PortraitFrame = {
    root,
    column,
    hudHost,
    sceneHost,
    get layout() {
      return layout;
    },
    get turned() {
      return turned;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    update(next) {
      opts = { ...opts, ...next };
      look();
      apply();
    },
    localize,
    previewTurn(on) {
      preview = on;
      apply();
    },
    loaderOptions(loader) {
      const studio = studioScreens(loader);
      // A screen of the game's own mounts where it likes; one written into index.html is in the column already.
      if (!loader || !studio.length) return loader;
      const adopted = !!doc.getElementById(SPLASH_ID);
      return { ...loader, studio: studio.map((s, i) => (isScreen(s) || s.host || (adopted && i === 0) ? s : { ...s, host: column })) };
    },
    bindHud(hud) {
      // open-slot-ui sets the orientation from the window on every resize; the column is upright.
      const sync = (): void => {
        if (hud.root.dataset.orientation !== 'portrait') hud.root.dataset.orientation = 'portrait';
        if (layout.column.width > 0) hud.ui.setScreen(layout.column.width, layout.column.height);
      };
      const mo = new MutationObserver(sync);
      mo.observe(hud.root, { attributes: true, attributeFilter: ['data-orientation'] });
      huds.add(sync);
      sync();
      return () => {
        mo.disconnect();
        huds.delete(sync);
      };
    },
    bindAudio(mixer, muted) {
      let was = false;
      const sync = (): void => {
        if (turned === was) return;
        was = turned;
        mixer.setMuted(turned || muted());
      };
      sync();
      listeners.add(sync);
      return () => void listeners.delete(sync);
    },
    destroy() {
      window.removeEventListener('keydown', blockKeys, true);
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
      coarse?.removeEventListener?.('change', apply);
      listeners.clear();
      huds.clear();
      // The game's hosts go back where they were, if that place is still on the page.
      for (const { el, parent, next } of homes) {
        if (parent?.isConnected && el.parentNode === column) parent.insertBefore(el, next?.parentNode === parent ? next : null);
      }
      root.remove();
    },
  };

  look();
  localize(opts.messages);
  apply();
  return frame;
}
