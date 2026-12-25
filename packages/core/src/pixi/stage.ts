// The stage: the one Pixi application of a game, made by the core.
//
// Before v3 every game made its own `Application` in its scene. The HUD is drawn in Pixi now
// (pixi-silk) and so are the dev isles, and a second WebGL context for them would cost a phone
// more than the HTML bar ever did; so the core makes the application once, the game's scene
// draws on it (`ctx.app` in `mountView`), and the HUD and the dev isles get their own layers on
// top of whatever the game adds to the stage:
//
//   app.stage
//     …the game's own children (zIndex 0: a SceneDirector's root, an fx layer)
//     hud      (zIndex 1000)  the pixi-silk HUD
//     modal    (zIndex 1500)  the canvas menu, anything that covers the game and its HUD
//     overlay  (zIndex 2000)  dev isles, anything that must cover even a modal
//
// The application comes from pixi-silk's `createSilkApp`: the backing store follows
// `devicePixelContentBoxSize` (one canvas pixel per device pixel at any zoom), it follows the
// host's size and the screen's DPR by itself, and new filters render at the renderer's
// resolution. A game that would rather keep its own application passes `pixi: false`; the HUD
// then draws on a small application of its own over the game (see `createArtubeGame`).
//
// The stage's ticker also drives the kit's clock (../motion/clock): every tween and timeline
// moves on the beat of the frame that draws it, ahead of the game's own ticker work. Without a
// stage the clock runs on its own animation frames.
//
// The renderer comes off a ladder (./renderer): WebGL2, then WebGL1, then Canvas 2D. What the two
// lower rungs need is imported when they are reached. On Canvas the ticker is capped (30 fps
// unless `canvasFps` says otherwise) and the resolution is 1. `stage.renderer` says which it is.
//
// A frame that throws does not end the frames (./frames): Pixi would stop asking for them, and
// with the reels and the clock on this ticker the round in flight would never end.

import { Container, type Application, type ApplicationOptions } from 'pixi.js';
import { createSilkApp, enableLowEnd, renderOnDemand, type FrameGate, type SilkApp, type SilkAppOptions } from 'pixi-silk';
import { clock } from '../motion/clock';
import { keepFramesComing, type FrameErrorHandler } from './frames';
import { announceRenderer, climb, parseRung, rendererCaps, rendererKindOf, setActiveRenderer, type RendererInfo, type RendererKind, type RendererRung, type Started } from './renderer';

export { NoRendererError, RENDERER_LADDER, CANVAS_FPS, activeRenderer, isCanvasRenderer, rendererKindOf, type RendererInfo, type RendererKind, type RendererRung } from './renderer';

// A game that keeps its own application (`pixi: false`) guards its ticker with the same call.
export { keepFramesComing, consoleFrameErrors, type FrameErrorHandler, type FrameTicker } from './frames';

export interface PixiOptions extends Partial<ApplicationOptions> {
  /** Upper bound for the resolution when it follows devicePixelRatio. Default 2 (a slot's art is authored for it). */
  maxResolution?: number;
  /**
   * Draw a frame only when something asks for one (pixi-silk's frame gate). The HUD and the
   * isles ask by themselves; the core keeps the gate open while a round runs; anything else a
   * game animates between rounds must hold it (`ctx.stage.hold()`) or call `invalidate()`.
   * Default false: every frame is drawn, as before.
   */
  renderOnDemand?: boolean;
  /**
   * Start on this renderer instead of the best the device has: `'webgl2'`, `'webgl1'` or
   * `'canvas'`. For testing the lower rungs on a good device. The rungs under it are still tried
   * when it cannot start. In dev the URL does the same: `?renderer=canvas`. docs/RENDERERS.md
   */
  renderer?: RendererRung;
  /** The frame rate on the Canvas rung. Default 30. 0 lifts the cap. */
  canvasFps?: number;
  /** pixi-silk's preset for weak devices: resolution capped at 1.5, flat blocks, the frame gate on. Default false. */
  lowEnd?: boolean;
  /**
   * CSS `touch-action` of the canvas. Default `none`: a game canvas handles its own drags, and
   * the page behind it never scrolls.
   */
  touchAction?: string;
  /**
   * Called with what a frame threw: a ticker listener of the game's, or the renderer. The frame
   * ends there and the next one comes as usual. Default: reported to the console (the first of
   * a kind in full, then a line every 5 s while it keeps coming).
   */
  onFrameError?: FrameErrorHandler;
}

export interface GameStage {
  readonly app: Application;
  /** What draws the game: `kind` (`webgl2`, `webgl1`, `canvas`) and `lowEnd` (true on Canvas). */
  readonly renderer: RendererInfo;
  /** The HUD's layer, above everything the game adds to `app.stage`. */
  readonly hud: Container;
  /** Above the HUD, under the overlay: the canvas menu and other full-screen panels. */
  readonly modal: Container;
  /** Above the HUD: the dev isles. */
  readonly overlay: Container;
  /** The frame gate, when `renderOnDemand` (or `lowEnd`) is on. */
  readonly gate: FrameGate | null;
  /**
   * Keep drawing every frame until the returned function is called. Does nothing without a
   * frame gate, so a game calls it around whatever it animates and never asks which mode is on.
   */
  hold(): () => void;
  /** Draw the next frame (after a change the gate cannot see). Does nothing without a gate. */
  invalidate(): void;
  /** The canvas's size in CSS pixels and the renderer's resolution, right now. */
  readonly width: number;
  readonly height: number;
  readonly resolution: number;
  /** Called after every size or resolution change. */
  onResize(fn: (width: number, height: number, resolution: number) => void): () => void;
  destroy(): void;
}

export const HUD_LAYER_Z = 1000;
export const MODAL_LAYER_Z = 1500;
export const OVERLAY_LAYER_Z = 2000;

/** How the stage makes an application. The tests pass a fake one. */
export type MakeSilkApp = (options: SilkAppOptions) => Promise<SilkApp>;

/**
 * Start one rung of the ladder. Null when this device cannot draw on it: a context that is
 * already lost, or a WebGL1 without what pixi-silk's shaders need.
 */
async function startRung(rung: RendererRung, base: SilkAppOptions, asked: ApplicationOptions['preference'] | undefined, state: { gl1Failed: boolean }, make: MakeSilkApp): Promise<Started<SilkApp> | null> {
  if (rung === 'webgl1' && state.gl1Failed) return null;
  const silk = await make({
    ...base,
    // Asked for alone: Pixi would otherwise go on to Canvas by itself, without the Canvas caps.
    preference: rung === 'canvas' ? 'canvas' : (rung === 'webgl2' && asked) || ['webgl'],
    ...(rung === 'webgl1' ? { preferWebGLVersion: 1 as const } : {}),
    ...(rung === 'canvas' ? { antialias: false, maxResolution: rendererCaps('canvas', base).maxResolution } : {}),
    // pixi-silk's WebGL1 shaders are loaded below, once it is known they are needed.
    webgl1: () => {},
  });
  const renderer = silk.app.renderer;
  const kind = rendererKindOf(renderer);
  const drop = (): null => {
    try {
      silk.destroy();
    } catch {
      /* a renderer that never started has nothing to free */
    }
    return null;
  };
  // pixi-silk answers a Canvas renderer that failed with whatever else Pixi can start: not this rung.
  if (rung === 'canvas' && kind !== 'canvas') return drop();
  if (kind === 'webgl2' || kind === 'webgl1') {
    const gl = (renderer as unknown as { gl?: { isContextLost?: () => boolean } }).gl;
    if (gl?.isContextLost?.()) return drop();
    // Pixi answers a device with no WebGL2 with a WebGL1 context on the same call.
    if (rung === 'webgl1' && kind === 'webgl2') return drop();
    if (kind === 'webgl1') {
      const { enableWebGL1 } = await import('pixi-silk/webgl1');
      if (!enableWebGL1(renderer)) {
        state.gl1Failed = true;
        return drop();
      }
    }
  }
  return { kind, value: silk };
}

/** Make the game's application in `host` (it fills it) and the layers over the game. */
export async function createStage(host: HTMLElement, opts: PixiOptions = {}, make: MakeSilkApp = createSilkApp): Promise<GameStage> {
  const { renderOnDemand: onDemand = false, lowEnd = false, maxResolution = 2, touchAction = 'none', onFrameError, renderer: force, canvasFps, preference, ...pixi } = opts;
  const listeners = new Set<(width: number, height: number, resolution: number) => void>();
  const base: SilkAppOptions = {
    backgroundAlpha: 0,
    // A slot's art is sprites and Graphics: MSAA keeps the Graphics' edges as they were before v3.
    antialias: true,
    ...pixi,
    parent: host,
    maxResolution,
    touchAction,
    onResize: (width, height, resolution) => {
      for (const fn of [...listeners]) fn(width, height, resolution);
    },
  };
  const state = { gl1Failed: false };
  // `preference: 'canvas'` is the Canvas rung asked for the Pixi way.
  const from = parseRung(force) ?? (preference === 'canvas' ? 'canvas' : undefined);
  const started = await climb((rung) => startRung(rung, base, preference, state, make), { force: from });
  const silk = started.value;
  const caps = rendererCaps(started.kind, { canvasFps, maxResolution });
  const renderer: RendererInfo = { kind: started.kind, lowEnd: caps.lowEnd, maxFps: caps.maxFps, forced: started.forced };
  announceRenderer(renderer, started.failures);
  setActiveRenderer(renderer);
  const app = silk.app;
  if (caps.maxFps) app.ticker.maxFPS = caps.maxFps;
  app.stage.sortableChildren = true;
  const hud = new Container({ label: 'artubeplate:hud', zIndex: HUD_LAYER_Z });
  const modal = new Container({ label: 'artubeplate:modal', zIndex: MODAL_LAYER_Z });
  const overlay = new Container({ label: 'artubeplate:overlay', zIndex: OVERLAY_LAYER_Z });
  app.stage.addChild(hud, modal, overlay);

  const releaseFrames = keepFramesComing(app.ticker, onFrameError);
  const releaseClock = clock.drive(app.ticker);

  const low = lowEnd ? enableLowEnd(silk, { renderOnDemand: true }) : null;
  const gate: FrameGate | null = low?.gate ?? (onDemand ? renderOnDemand(app) : null);

  return {
    app,
    renderer,
    hud,
    modal,
    overlay,
    gate,
    hold: () => gate?.hold() ?? ((): void => {}),
    invalidate: () => gate?.invalidate(),
    get width() {
      return silk.width;
    },
    get height() {
      return silk.height;
    },
    get resolution() {
      return silk.resolution;
    },
    onResize(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    destroy() {
      listeners.clear();
      setActiveRenderer(null);
      releaseClock();
      releaseFrames();
      low?.disable();
      if (!low) gate?.destroy();
      silk.destroy();
    },
  };
}
