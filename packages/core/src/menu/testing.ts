// Stand-ins for the parts of the canvas menu that need a renderer, for unit tests.
//
// The menu's behaviour (menu.ts), its layouts and its freeze are written against small
// interfaces, so a test can drive them in Node with these: a text measurer with fixed-width
// letters, a stage whose ticker is stepped by hand and whose renderer only records what it was
// asked to draw, and a view that remembers what it was told to show. Not exported from the
// package's entry, so it is in no game's bundle: the kit's tests import this file directly.

import { Container } from 'pixi.js';
import type { FreezeHandle, FreezeOptions, FreezeStage } from './freeze';
import type { MenuMeasure, MenuPage } from './layout';
import type { ChromeState, ControlState } from './paint';
import type { MenuInput, MenuScene, MenuViewLike, MenuViewOptions } from './view';

/**
 * Every letter is half its font size wide, plus the letter spacing. Wraps at spaces, honours
 * `maxLines`, and never reports more than `maxWidth`: enough to test where boxes go.
 */
export const fakeMeasure: MenuMeasure = (text, spec) => {
  const letter = spec.size * 0.5 + spec.letterSpacing;
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (spec.wrap === undefined) {
      lines.push(paragraph);
      continue;
    }
    const max = Math.max(1, Math.floor(spec.wrap / letter));
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > max && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  const shown = spec.maxLines ? lines.slice(0, spec.maxLines) : lines;
  let width = Math.max(0, ...shown.map((line) => [...line].length * letter));
  if (spec.maxWidth !== undefined) width = Math.min(width, spec.maxWidth);
  return { width, height: shown.length * spec.lineHeight, lines: shown.length };
};

export interface FakeStage {
  readonly stage: FreezeStage;
  /** A layer of the game, under the HUD. */
  readonly game: Container;
  readonly hud: Container;
  readonly modal: Container;
  readonly overlay: Container;
  /** What the renderer was asked to draw, in order. */
  readonly renders: Array<{ container: Container; target: unknown }>;
  /** Make the next renders throw, as a renderer without render textures would. */
  failRenders: boolean;
  /** Run the ticker: `frames` callbacks of `ms` each. */
  step(ms?: number, frames?: number): void;
  resize(width: number, height: number): void;
  /** Fire an event on the fake canvas (`webglcontextrestored`). */
  emitCanvas(type: string): void;
  /** How many `hold()`s are outstanding. */
  readonly holds: number;
  readonly invalidations: number;
  /** How many callbacks the ticker holds. */
  readonly tickers: number;
}

export function createFakeStage(width = 390, height = 844, resolution = 2): FakeStage {
  const root = new Container();
  root.sortableChildren = true;
  const game = new Container({ label: 'game' });
  const hud = new Container({ label: 'hud', zIndex: 1000 });
  const modal = new Container({ label: 'modal', zIndex: 1500 });
  const overlay = new Container({ label: 'overlay', zIndex: 2000 });
  root.addChild(game, hud, modal, overlay);

  const callbacks: Array<{ fn: (ticker: { deltaMS: number }) => void; ctx: unknown }> = [];
  const resizers = new Set<(width: number, height: number, resolution: number) => void>();
  const canvasListeners = new Map<string, Set<() => void>>();
  const renders: FakeStage['renders'] = [];
  let holds = 0;
  let invalidations = 0;
  const size = { width, height };

  const fake: FakeStage = {
    stage: null as unknown as FreezeStage,
    game,
    hud,
    modal,
    overlay,
    renders,
    failRenders: false,
    step(ms = 16, frames = 1) {
      for (let i = 0; i < frames; i++) for (const { fn, ctx } of [...callbacks]) fn.call(ctx, { deltaMS: ms });
    },
    resize(w, h) {
      size.width = w;
      size.height = h;
      for (const fn of [...resizers]) fn(w, h, resolution);
    },
    emitCanvas(type) {
      for (const fn of [...(canvasListeners.get(type) ?? [])]) fn();
    },
    get holds() {
      return holds;
    },
    get invalidations() {
      return invalidations;
    },
    get tickers() {
      return callbacks.length;
    },
  };

  const stage = {
    app: {
      stage: root,
      renderer: {
        render(options: { container: Container; target: unknown }): void {
          if (fake.failRenders) throw new Error('no render textures here');
          renders.push({ container: options.container, target: options.target });
        },
      },
      ticker: {
        add(fn: (ticker: { deltaMS: number }) => void, ctx?: unknown): void {
          callbacks.push({ fn, ctx });
        },
        remove(fn: (ticker: { deltaMS: number }) => void, ctx?: unknown): void {
          const at = callbacks.findIndex((c) => c.fn === fn && (ctx === undefined || c.ctx === ctx));
          if (at >= 0) callbacks.splice(at, 1);
        },
      },
      canvas: {
        addEventListener(type: string, fn: () => void): void {
          let set = canvasListeners.get(type);
          if (!set) canvasListeners.set(type, (set = new Set()));
          set.add(fn);
        },
        removeEventListener(type: string, fn: () => void): void {
          canvasListeners.get(type)?.delete(fn);
        },
      },
    },
    modal,
    hold(): () => void {
      holds++;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        holds--;
      };
    },
    invalidate(): void {
      invalidations++;
    },
    get width(): number {
      return size.width;
    },
    get height(): number {
      return size.height;
    },
    resolution,
    onResize(fn: (width: number, height: number, resolution: number) => void): () => void {
      resizers.add(fn);
      return () => void resizers.delete(fn);
    },
  };
  (fake as { stage: FreezeStage }).stage = stage as unknown as FreezeStage;
  return fake;
}

export interface FakeView {
  /** Pass as `parts.view`. */
  readonly factory: (options: MenuViewOptions) => MenuViewLike;
  /** The container the menu puts on `stage.modal`. */
  readonly root: Container;
  /** The menu's input handlers, once the view was made: call them as pointer events would. */
  readonly input: MenuInput;
  readonly scene: MenuScene | null;
  readonly chrome: ChromeState | null;
  readonly page: MenuPage | null;
  readonly pageKey: string;
  readonly states: readonly ControlState[];
  readonly scroll: number;
  readonly progress: number;
  readonly visible: boolean;
  readonly destroyed: boolean;
  /** Every call the menu made, by name: what happened, in order. */
  readonly calls: string[];
}

export function createFakeView(): FakeView {
  const root = new Container({ label: 'fake-menu-view' });
  const calls: string[] = [];
  const state = {
    input: null as MenuInput | null,
    scene: null as MenuScene | null,
    chrome: null as ChromeState | null,
    page: null as MenuPage | null,
    pageKey: '',
    states: [] as readonly ControlState[],
    scroll: 0,
    progress: 0,
    visible: false,
    destroyed: false,
  };
  const view: MenuViewLike = {
    root,
    setScene(scene, chrome) {
      calls.push('setScene');
      state.scene = scene;
      state.chrome = chrome;
    },
    paintChrome(chrome) {
      calls.push('paintChrome');
      state.chrome = chrome;
    },
    setPage(key, page) {
      calls.push(`setPage:${key}`);
      state.pageKey = key;
      state.page = page;
    },
    dropPages(key) {
      calls.push(key === undefined ? 'dropPages' : `dropPages:${key}`);
    },
    paintControls(states) {
      calls.push('paintControls');
      state.states = states;
    },
    setScroll(y) {
      state.scroll = y;
    },
    setProgress(progress) {
      state.progress = progress;
    },
    refresh() {
      return false;
    },
    setVisible(visible) {
      calls.push(visible ? 'show' : 'hide');
      state.visible = visible;
    },
    destroy() {
      calls.push('destroy');
      state.destroyed = true;
      root.removeFromParent();
    },
  };
  return {
    factory(options) {
      state.input = options.input;
      return view;
    },
    root,
    get input() {
      if (!state.input) throw new Error('the menu has not been opened yet: there is no view');
      return state.input;
    },
    get scene() {
      return state.scene;
    },
    get chrome() {
      return state.chrome;
    },
    get page() {
      return state.page;
    },
    get pageKey() {
      return state.pageKey;
    },
    get states() {
      return state.states;
    },
    get scroll() {
      return state.scroll;
    },
    get progress() {
      return state.progress;
    },
    get visible() {
      return state.visible;
    },
    get destroyed() {
      return state.destroyed;
    },
    calls,
  };
}

export interface FakeFreeze {
  /** Pass as `parts.freeze`. */
  readonly factory: (stage: FreezeStage, options: FreezeOptions) => FreezeHandle;
  /** `freeze`, `onFreeze:true`, `release`, `onFreeze:false`, in the order they happened. */
  readonly log: string[];
  readonly active: number;
}

/** A freeze that only keeps count, and calls `onFreeze` as the real one does. */
export function createFakeFreeze(log: string[] = []): FakeFreeze {
  let active = 0;
  return {
    factory(_stage, options) {
      active++;
      log.push('freeze');
      options.onFreeze?.(true);
      let released = false;
      return {
        get frozen() {
          return !released;
        },
        ready: Promise.resolve(),
        release() {
          if (!released) {
            released = true;
            active--;
            log.push('release');
            options.onFreeze?.(false);
          }
          return Promise.resolve();
        },
      };
    },
    log,
    get active() {
      return active;
    },
  };
}
