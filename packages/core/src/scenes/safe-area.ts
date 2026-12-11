// Safe areas: the parts of the screen a notch, a rounded corner or the home bar may cover.
//
// The browser gives them as CSS `env(safe-area-inset-*)`, in CSS pixels, and only to a page whose
// viewport meta says `viewport-fit=cover`. This module reads them through a probe element, follows
// rotation and resizes, and turns them into rects a layout can use:
//
//   const area = safeArea();                                  // shared, kept current
//   const view = safeViewport();                              // the window minus the insets
//   const bar = new SmartContainer({ safeArea: area, pinIn: 'viewport' });
//   bar.pinChildAt(spin, { align: 'right', valign: 'bottom', offsetX: -90, offsetY: -90 });
//
// The art may run under a notch; a control may not. So a scene keeps the whole viewport and only
// the pins (and the HUD blocks) keep out of the insets.
//
// The insets are the window's. A viewport is taken to share the window's origin (the canvas fills
// the window, as a game's does): `clip` keeps the part of it that is clear of the insets.

import { SmartViewport, intersectRect, windowViewport, type ViewportRect } from './smart';

/** Room to keep clear along each edge, CSS pixels (or design units, once converted). */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: Readonly<Insets> = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/** One number for every side, or some sides, as a full set. */
export function toInsets(v: number | Partial<Insets> | null | undefined): Insets {
  if (typeof v === 'number') return { top: v, right: v, bottom: v, left: v };
  return { top: v?.top ?? 0, right: v?.right ?? 0, bottom: v?.bottom ?? 0, left: v?.left ?? 0 };
}

export function sameInsets(a: Insets, b: Insets): boolean {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;
}

/** `rect` with `insets` taken off its edges. Never smaller than 0 × 0. */
export function insetRect(rect: ViewportRect, insets: number | Partial<Insets>): ViewportRect {
  const i = toInsets(insets);
  const width = Math.max(0, rect.width - i.left - i.right);
  const height = Math.max(0, rect.height - i.top - i.bottom);
  return { x: rect.x + Math.min(i.left, rect.width), y: rect.y + Math.min(i.top, rect.height), width, height };
}

/** Insets in the units of a container drawn at `scaleX` × `scaleY` (CSS pixels to design units). */
export function insetsIn(insets: Insets, scaleX: number, scaleY = scaleX): Insets {
  const sx = scaleX || 1;
  const sy = scaleY || 1;
  return { top: insets.top / sy, right: insets.right / sx, bottom: insets.bottom / sy, left: insets.left / sx };
}

const PROBE_ID = 'artubeplate-safe-area';

/**
 * The page's safe-area insets right now, read from a hidden probe whose padding is
 * `env(safe-area-inset-*)`. Zero where the browser has none (a desktop, an iframe, a page
 * without `viewport-fit=cover`) and outside a browser.
 */
export function readSafeAreaInsets(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): Insets {
  if (!doc?.body || typeof getComputedStyle !== 'function') return { ...NO_INSETS };
  let probe = doc.getElementById(PROBE_ID);
  if (!probe) {
    probe = doc.createElement('div');
    probe.id = PROBE_ID;
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    doc.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  const px = (v: string): number => Math.max(0, Number.parseFloat(v) || 0);
  return { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
}

/** The safe area as a live value: what layouts keep their controls out of. */
export interface SafeArea {
  /** The insets layouts use: the simulated ones while `simulate` is on, else the measured ones. */
  readonly insets: Readonly<Insets>;
  /** What the browser reports. */
  readonly measured: Readonly<Insets>;
  /** The part of `view` clear of the insets (`view` in CSS pixels, from the window's origin). */
  clip(view: ViewportRect): ViewportRect;
  /** Called with the insets whenever they change. Returns the unsubscribe. */
  subscribe(fn: (insets: Readonly<Insets>) => void): () => void;
  /** Read the browser again (after a change no event announces). */
  refresh(): void;
  /**
   * Use these insets instead of the measured ones, to see a notch on a desktop. A number is every
   * side. `null` goes back to the measured insets.
   */
  simulate(insets: number | Partial<Insets> | null): void;
  /** Stop listening to the window. */
  dispose(): void;
}

export interface SafeAreaOptions {
  /** How to read the insets. Default `readSafeAreaInsets()`. */
  read?: () => Insets;
  /** The screen the insets are taken off, CSS pixels. Default the window's size. */
  screen?: () => { width: number; height: number };
}

/** A safe area of its own (a story, a test). Most code wants the shared one: `safeArea()`. */
export function createSafeArea(opts: SafeAreaOptions = {}): SafeArea {
  const read = opts.read ?? ((): Insets => readSafeAreaInsets());
  const screen =
    opts.screen ?? ((): { width: number; height: number } | null => (typeof window === 'undefined' ? null : { width: window.innerWidth, height: window.innerHeight }));
  const listeners = new Set<(insets: Readonly<Insets>) => void>();
  let measured: Insets = read();
  let simulated: Insets | null = null;
  const current = (): Insets => simulated ?? measured;
  let last = current();
  const notify = (): void => {
    const now = current();
    if (sameInsets(now, last)) return;
    last = now;
    for (const fn of [...listeners]) fn(now);
  };
  const refresh = (): void => {
    measured = read();
    notify();
  };
  // The new insets land with the new layout: read at once, and again on the next frame.
  const onChange = (): void => {
    refresh();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(refresh);
  };
  const vv = typeof window === 'undefined' ? null : (window.visualViewport ?? null);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onChange);
    window.addEventListener('orientationchange', onChange);
    vv?.addEventListener('resize', onChange);
  }
  return {
    get insets() {
      return current();
    },
    get measured() {
      return measured;
    },
    clip(view) {
      const s = screen();
      const i = current();
      if (!s) return insetRect(view, i);
      return intersectRect(view, insetRect({ x: 0, y: 0, width: s.width, height: s.height }, i));
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    refresh,
    simulate(insets) {
      simulated = insets === null ? null : toInsets(insets);
      notify();
    },
    dispose() {
      listeners.clear();
      if (typeof window === 'undefined') return;
      window.removeEventListener('resize', onChange);
      window.removeEventListener('orientationchange', onChange);
      vv?.removeEventListener('resize', onChange);
    },
  };
}

let shared: SafeArea | null = null;

/** The page's safe area, made on first use and kept current. */
export function safeArea(): SafeArea {
  return (shared ??= createSafeArea());
}

export interface SafeViewportOptions {
  /** The area to take the insets off. Default the window (`windowViewport()`). */
  base?: SmartViewport;
  /** Default the shared `safeArea()`. */
  area?: SafeArea;
  /** More room to keep clear on top of the insets, CSS pixels. */
  margin?: number | Partial<Insets>;
}

/** A SmartViewport that keeps itself current; `dispose()` stops listening. */
export type SafeViewport = SmartViewport & { dispose(): void };

/**
 * A SmartViewport of `base` minus the safe area (and `margin`), for a SmartContainer that must
 * sit wholly inside it: `new SmartContainer({ viewport: safeViewport(), … })`. Follows both.
 */
export function safeViewport(opts: SafeViewportOptions = {}): SafeViewport {
  const base = opts.base ?? windowViewport();
  const area = opts.area ?? safeArea();
  const view = new SmartViewport(() => insetRect(area.clip({ x: base.x, y: base.y, width: base.width, height: base.height }), opts.margin ?? 0));
  const refresh = (): void => view.refresh();
  const offBase = base.subscribe(refresh);
  const offArea = area.subscribe(refresh);
  return Object.assign(view, {
    dispose: (): void => {
      offBase();
      offArea();
    },
  });
}
