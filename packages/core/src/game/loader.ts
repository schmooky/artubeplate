// The loading screens, in order: the Artube loader (the platform's, and the default), then the
// studio's own, one or several, then the game.
//
// `@artube/loader`'s Vite plugin (`artubePartnerLoader()`) injects the Artube screen into
// index.html at build time; this drives it: progress across the boot milestones, then the
// fade-out. If the plugin is not installed the controller's constructor throws: the boot then
// runs without it and says so in the console.
//
// A game may add screens of its own. `loader.studio` takes one or a list: options for the
// built-in DOM splash (a logo over a blurred picture with a bar), or any object with show /
// setProgress / hide. A screen drawn on the game's canvas cannot exist before the renderer does:
// the game makes it in `mountView` and joins it to the chain with `ctx.loader.add(screen)`
// (`createCanvasLoader` of `@artubeplate/core/loader` is the kit's). Each screen owns a stretch
// of the boot's progress; where one ends the next is shown UNDER it first and only then does the
// earlier one leave, so there is never a frame of bare page between them. `done()` resolves as
// the last screen STARTS to leave: what comes next (the intro) enters while it fades, which is
// what makes the hand-over read as one movement.

import type { LoaderPort } from '../engine/fsm';
import type { StudioSplashOptions } from './splash';

export interface ArtubeLoaderController {
  showLoader(): void;
  updateProgress(value: number): void;
  hideLoader(): void;
}

/** One loading screen. The studio splash is one; a game can write its own (Pixi, Spine, Lottie). */
export interface LoaderScreen {
  /** Put it on screen. Called once, possibly under a screen that is about to leave. */
  show(): void;
  /** Its own progress, 0..1 over the stretch of the boot it covers. */
  setProgress(progress: number): void;
  /** Take it off, with its exit. The promise resolves when it is gone. */
  hide(): Promise<void> | void;
  /** Take it off at once (a boot error takes the screen). Default: `hide()`. */
  remove?(): void;
  /** Least time on screen in ms before it may leave. Default 0. */
  minMs?: number;
  /**
   * How long after `hide()` starts what is underneath begins to show, in ms. Default 0. A screen
   * whose exit first changes itself (a blur clearing) and only then fades says so here, and the
   * intro waits that long: its entrance is seen, not played under the screen.
   */
  revealAfterMs?: number;
}

export interface LoaderStage {
  screen: LoaderScreen;
  /** Boot progress 0..1 at which this screen takes over. The first stage is shown at once. */
  from: number;
}

/** One studio screen of the chain: options for the built-in splash, or a screen of the game's own. */
export type StudioScreen = StudioSplashOptions | (LoaderScreen & { from?: number });

export interface LoaderOptions {
  /** `manual: true`: the game calls `ctx.loader.done()` when its art is in. */
  manual?: boolean;
  /**
   * The Artube loading screen. Default true: the platform requires it. Turn it off only where the
   * platform has agreed to a game showing its own screen instead.
   */
  artube?: boolean;
  /**
   * The studio's own loading screens, after the Artube one: one, or a list shown in order. Each
   * is options for the built-in splash or a screen of your own, with `from`: the boot progress
   * at which it takes over. A screen on the canvas joins later, with `ctx.loader.add()`.
   */
  studio?: StudioScreen | StudioScreen[] | false;
}

const artubeScreen = (ctl: ArtubeLoaderController): LoaderScreen => ({
  show: () => ctl.showLoader(),
  setProgress: (p) => ctl.updateProgress(Math.round(p * 100)),
  hide: () => ctl.hideLoader(),
});

export class GameLoader implements LoaderPort {
  private readonly stages: LoaderStage[];
  private readonly shownAt = new Map<LoaderStage, number>();
  private active: LoaderStage | null = null;
  private readonly joined = new Set<LoaderStage>();
  private last = 0;
  private finished = false;
  private resolveGone: () => void = () => {};
  /** Resolves when the last screen is off the page (its exit has ended). */
  readonly gone: Promise<void> = new Promise((r) => (this.resolveGone = r));

  /** Stages in the order they show. A bare Artube controller (or null for none) is accepted too. */
  constructor(stages: LoaderStage[] | ArtubeLoaderController | null) {
    const list = Array.isArray(stages) ? stages : stages ? [{ screen: artubeScreen(stages), from: 0 }] : [];
    this.stages = [...list].sort((a, b) => a.from - b.from);
    this.advance(0);
  }

  /** The boot's progress so far, 0..1. */
  get progress(): number {
    return this.last / 100;
  }

  /**
   * Join a screen to the chain while the boot runs: a screen on the game's canvas, made in
   * `mountView` once there is a renderer. `from` is the boot progress at which it takes over.
   * Default: `screen.from`, else now. A point already passed means now. The screen before it
   * leaves over it, as everywhere in the chain. After `done()` it does nothing.
   */
  add(screen: LoaderScreen & { from?: number }, from?: number): void {
    if (this.finished) return;
    const at = Math.max(0, Math.min(1, from ?? screen.from ?? this.progress));
    const stage: LoaderStage = { screen, from: at };
    this.joined.add(stage);
    this.stages.push(stage);
    this.stages.sort((a, b) => a.from - b.from);
    this.advance(this.progress);
    this.paint();
  }

  /** The stage that owns progress `p`: the last one that has started by then. */
  private stageAt(p: number): LoaderStage | null {
    let stage = this.stages[0] ?? null;
    for (let k = 1; k < this.stages.length; k++) if (p >= this.stages[k]!.from) stage = this.stages[k]!;
    return stage;
  }

  private advance(p: number): void {
    const entering = this.stageAt(p);
    if (entering === this.active) return;
    const leaving = this.active;
    this.active = entering;
    // The next screen first, under the one that is leaving: no bare page in between.
    if (entering) {
      this.shownAt.set(entering, Date.now());
      entering.screen.show();
    }
    if (leaving) {
      leaving.screen.setProgress(1);
      void leaving.screen.hide();
    }
  }

  /** Give the active screen its own progress: 0..1 over its stretch of the boot. */
  private paint(): void {
    const stage = this.active;
    if (!stage) return;
    const i = this.stages.indexOf(stage);
    // The first screen is up from the start, whatever its `from`. One that joined later is not.
    const from = i === 0 && !this.joined.has(stage) ? 0 : stage.from;
    const to = this.stages[i + 1]?.from ?? 1;
    stage.screen.setProgress(to > from ? Math.max(0, Math.min(1, (this.progress - from) / (to - from))) : 1);
  }

  /** 0..1, monotonic (a milestone never moves the bar backwards). */
  setProgress(p: number): void {
    const pct = Math.round(Math.max(0, Math.min(1, p)) * 100);
    if (pct <= this.last) return;
    this.last = pct;
    this.advance(this.progress);
    this.paint();
  }

  /** Loading is over. Resolves as the last screen starts to leave; `gone` when it has left. */
  async done(): Promise<void> {
    if (this.finished) return;
    this.setProgress(1);
    this.finished = true;
    await new Promise((r) => setTimeout(r, 250)); // let 100% register before the fade
    const stage = this.active;
    if (!stage) {
      this.resolveGone();
      return;
    }
    const held = Date.now() - (this.shownAt.get(stage) ?? 0);
    const owed = (stage.screen.minMs ?? 0) - held;
    if (owed > 0) await new Promise((r) => setTimeout(r, owed));
    void Promise.resolve(stage.screen.hide()).then(this.resolveGone, this.resolveGone);
    const reveal = stage.screen.revealAfterMs ?? 0;
    if (reveal > 0 && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) await new Promise((r) => setTimeout(r, reveal));
  }

  /** Remove every screen immediately (a boot error takes the screen). */
  remove(): void {
    this.finished = true;
    const stage = this.active;
    if (stage) {
      if (stage.screen.remove) stage.screen.remove();
      else void stage.screen.hide();
    }
    this.resolveGone();
  }
}

const isScreen = (v: unknown): v is LoaderScreen & { from?: number } => !!v && typeof (v as LoaderScreen).show === 'function' && typeof (v as LoaderScreen).hide === 'function';

/** `loader.studio` as a list, in the order written. */
export function studioScreens(options: LoaderOptions | undefined): StudioScreen[] {
  const studio = options?.studio;
  return !studio ? [] : Array.isArray(studio) ? studio : [studio];
}

/**
 * Build the loader for this launch: the Artube screen against `@artube/loader` (a lazy import,
 * the package is an optional peer) unless the game turned it off, then the studio's own.
 */
export async function createGameLoader(options: LoaderOptions = {}): Promise<GameLoader> {
  const stages: LoaderStage[] = [];
  let artube: ArtubeLoaderController | null = null;
  if (options.artube === false) {
    // This game shows its own screen instead. Should the Artube plugin still be in vite.config,
    // its screen is in the page: take it off (and take the plugin out, or it shows until here).
    if (typeof document !== 'undefined') document.querySelector('#loader.loader:has(#loader-artube)')?.remove();
  } else {
    try {
      const mod = (await import('@artube/loader')) as { LoaderViewController: new () => ArtubeLoaderController };
      artube = new mod.LoaderViewController();
    } catch (err) {
      console.warn(
        '[artubeplate] the Artube loader is not on the page. Add `artubePartnerLoader()` from @artube/loader to vite.config (it is mandatory on Artube).',
        err instanceof Error ? err.message : err,
      );
    }
  }
  if (artube) stages.push({ screen: artubeScreen(artube), from: 0 });

  const studio = studioScreens(options);
  if (studio.length) {
    // A screen with no `from` of its own: the first after the Artube loader's stretch (connecting),
    // the others at even steps of what is left.
    const first = studio[0]!.from ?? (artube ? 0.6 : 0);
    const createStudioSplash = studio.every(isScreen) ? null : (await import('./splash')).createStudioSplash;
    studio.forEach((entry, i) => {
      const from = entry.from ?? first + ((1 - first) * i) / studio.length;
      if (isScreen(entry)) return void stages.push({ screen: entry, from });
      // Only the first takes over the screen `studioSplash()` wrote into index.html. One with a
      // screen after it fades: clearing its blur would show a sharp picture between two screens.
      const last = i === studio.length - 1;
      stages.push({ screen: createStudioSplash!({ ...entry, ...(i ? { adopt: false } : {}), ...(last ? {} : { exit: entry.exit ?? 'fade' }) }), from });
    });
  }
  return new GameLoader(stages);
}

/** The Artube loader alone. Kept for games written against 2.x. */
export const createArtubeLoader = (): Promise<GameLoader> => createGameLoader();
