// Freeze the game behind a modal: one picture in place of everything that was drawing.
//
// A menu over a running slot is expensive twice: the reels, the particles and the HUD keep
// rendering under it, and whatever blurs them has to do so again every frame. `freezeGame` takes
// the frame the player is looking at, once, and shows that instead:
//
//   1. Everything under `stage.modal` (the game and the HUD) is rendered into a texture at the
//      screen's own resolution. That picture goes up at once, the live layers stop rendering
//      (`renderable = false`), and nothing on screen has changed: the switch cannot be seen.
//   2. A soft copy (blurred and partly desaturated, baked once at half resolution) and a dark
//      veil fade in over it. When they are up the sharp copy is dropped, so a frozen game holds
//      one small texture.
//   3. `onFreeze(true)` tells the game. On release the live layers get back exactly the
//      `renderable` they had, `onFreeze(false)` is called, and the picture fades out over the
//      game, which is already drawing again under it.
//
// What it does not do: it never stops `app.ticker`, the kit's clock or any timer. A round that is in flight
// keeps running to its end behind the picture; freezing is about what is drawn and about idle
// motion, not about game logic. In `onFreeze` a game pauses what only exists to be looked at:
// idle loops of symbols and characters (Spine tracks, sprite sheets), ambient particles and
// background movement, attract-mode tweens, and it may duck its music. It must not pause the
// round's own timeline, the network, or anything a settle step waits on.
//
// The picture is taken again when the canvas changes size (the old one is stretched for the two
// frames a game needs to lay itself out) and when a lost WebGL context comes back (a render
// texture's pixels do not survive one). If the capture fails for any reason the freeze degrades
// to the veil over a game that keeps drawing: release always restores, and never throws.
//
// Several holders may freeze the same stage (a menu, then a dialog over it): they share one
// picture, and the game thaws when the last one lets go.

import { BlurFilter, ColorMatrixFilter, Container, RenderTexture, Sprite, Texture, type Filter, type Renderer, type Ticker } from 'pixi.js';
import { isCanvasRenderer, rendererKindOf } from '../pixi/renderer';

/** The part of the kit's `GameStage` the freeze needs. */
export interface FreezeStage {
  readonly app: { readonly stage: Container; readonly renderer: Renderer; readonly ticker: Ticker; readonly canvas?: unknown };
  /** The layer modals draw on: everything under it is what gets frozen. */
  readonly modal: Container;
  hold(): () => void;
  invalidate(): void;
  readonly width: number;
  readonly height: number;
  readonly resolution: number;
  onResize(fn: (width: number, height: number, resolution: number) => void): () => void;
}

export interface FreezeOptions {
  /**
   * Called with `true` when the game is frozen (its picture is up and its layers have stopped
   * rendering) and with `false` when it is released (its layers are rendering again). Pause and
   * resume idle animation here; leave the round's own timers alone.
   */
  onFreeze?: (frozen: boolean) => void;
  /** Blur of the frozen picture, in CSS pixels. 0 keeps it sharp. Default 14. */
  blur?: number;
  /** How much colour is taken out of the picture, 0 to 1. Default 0.45. */
  desaturate?: number;
  /** Opacity of the dark veil over the picture, 0 to 1. Default 0.45. */
  dim?: number;
  /** Colour of the veil. Default the skin's near black. */
  dimColor?: number;
  /** Milliseconds the soft picture and the veil take to come in. Default 200. */
  fadeIn?: number;
  /** Milliseconds they take to leave. Default 160. */
  fadeOut?: number;
  /** No fades: the picture is there, then it is not. Default: what `prefers-reduced-motion` says. */
  reducedMotion?: boolean;
  /** Ceiling of the sharp capture's resolution. Default 2. */
  maxResolution?: number;
  /** Resolution of the soft picture, per CSS pixel. A blurred picture needs few pixels. Default 0.5. */
  softResolution?: number;
  /**
   * A backdrop of your own in place of the picture (pixi-silk's `Glass`, say): add it to `layer`
   * and return what removes it. Nothing is captured then and the game keeps rendering under it,
   * which costs a full-screen pass every frame: fine on a desktop, heavy on a mid phone.
   */
  backdrop?: (layer: Container, stage: FreezeStage) => (() => void) | void;
  /**
   * True while a round is running. When it says so, the freeze waits for the round to end before
   * it takes its picture (`ready` resolves then). Leave it out to freeze at once.
   */
  busy?: () => boolean;
}

export interface FreezeHandle {
  /** Thaw. Resolves when the picture has faded out. Safe to call twice. */
  release(): Promise<void>;
  /** True from the moment the picture is up until `release`. */
  readonly frozen: boolean;
  /** Resolves when the game is frozen: at once, or after the round `busy` reported has ended. */
  readonly ready: Promise<void>;
}

const DEFAULTS = { blur: 14, desaturate: 0.45, dim: 0.45, dimColor: 0x0e0e10, fadeIn: 200, fadeOut: 160, maxResolution: 2, softResolution: 0.5 };

/** Frames a game gets to lay itself out after a resize before its picture is taken again. */
const SETTLE_TICKS = 2;

/**
 * Pixi sets an application's `stage` and `ticker` to null when it is destroyed. A freeze (or a
 * menu) that is let go after its stage has gone must still end quietly, so the few calls made on
 * the way out ask this first.
 */
export function stageAlive(stage: FreezeStage): boolean {
  const app = stage.app as { stage: Container | null; ticker: Ticker | null };
  return !!app.stage && !app.stage.destroyed && !!app.ticker;
}

/** True when the player asked the system for less motion. False where there is no way to ask. */
export function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

type Phase = 'idle' | 'in' | 'held' | 'out';

/** One per stage: the picture, the saved layers and the fade, shared by every holder. */
class FreezeCore {
  private count = 0;
  private phase: Phase = 'idle';
  private layer: Container | null = null;
  private sharp: Sprite | null = null;
  private soft: Sprite | null = null;
  private veil: Sprite | null = null;
  private textures: RenderTexture[] = [];
  private readonly saved = new Map<Container, boolean>();
  /** 0 when nothing shows, 1 when the soft picture and the veil are fully up. */
  private progress = 0;
  private duration = 0;
  private dim = DEFAULTS.dim;
  private options: FreezeOptions = {};
  private live = false;
  private settle = 0;
  private ticking = false;
  private unhold: (() => void) | null = null;
  private unresize: (() => void) | null = null;
  private dropBackdrop: (() => void) | null = null;
  private waiters: Array<() => void> = [];

  constructor(private readonly stage: FreezeStage) {}

  acquire(options: FreezeOptions): void {
    this.count++;
    if (this.count > 1 && this.phase !== 'out') return;
    // A freeze that starts while the last one is still fading out takes over its fade where it
    // is, so the veil does not blink.
    const carry = this.phase === 'out' ? this.progress : 0;
    this.teardown();
    this.options = options;
    // Canvas 2D has no filters: the picture stays sharp, under a darker veil (docs/RENDERERS.md).
    const flat = isCanvasRenderer(this.stage.app.renderer);
    this.dim = Math.min(0.9, (options.dim ?? DEFAULTS.dim) + (flat ? 0.25 : 0));
    const reduced = options.reducedMotion ?? prefersReducedMotion();
    this.duration = reduced ? 0 : Math.max(0, options.fadeIn ?? DEFAULTS.fadeIn);

    const stage = this.stage;
    const layer = new Container({ label: 'artubeplate:freeze', zIndex: stage.modal.zIndex - 0.5 });
    layer.eventMode = 'none';
    this.layer = layer;
    stage.app.stage.addChild(layer);

    this.live = true;
    if (options.backdrop) {
      try {
        this.dropBackdrop = options.backdrop(layer, stage) ?? null;
      } catch (error) {
        console.warn('[artubeplate] freeze: the backdrop failed, the game shows through the veil', error);
      }
    } else if (this.capture()) {
      this.live = false;
      this.stopLayers();
    }
    const veil = new Sprite(Texture.WHITE);
    veil.tint = options.dimColor ?? DEFAULTS.dimColor;
    veil.width = stage.width;
    veil.height = stage.height;
    layer.addChild(veil);
    this.veil = veil;

    this.unresize = stage.onResize(() => this.resized());
    this.listenContext(true);
    stage.app.stage.on('childAdded', this.added, this);
    this.phase = 'in';
    this.progress = this.duration > 0 ? carry : 1;
    this.apply();
    if (this.progress >= 1) this.arrived();
    this.run();
    stage.invalidate();
  }

  release(options: FreezeOptions): Promise<void> {
    if (this.count === 0) return Promise.resolve();
    this.count--;
    if (this.count > 0) return Promise.resolve();
    // The game draws again first, under the picture: what fades out reveals a live scene.
    this.startLayers();
    if (!stageAlive(this.stage)) {
      this.teardown();
      return Promise.resolve();
    }
    const reduced = options.reducedMotion ?? this.options.reducedMotion ?? prefersReducedMotion();
    this.duration = reduced ? 0 : Math.max(0, options.fadeOut ?? this.options.fadeOut ?? DEFAULTS.fadeOut);
    // From here the whole layer fades as one: what was half up stays half up, with no step.
    if (this.soft) this.soft.alpha = 1;
    if (this.veil) this.veil.alpha = this.dim;
    this.phase = 'out';
    this.apply();
    this.stage.invalidate();
    if (this.duration <= 0 || this.progress <= 0) {
      this.teardown();
      return Promise.resolve();
    }
    this.run();
    return new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  /** Render what is under the modal layer into `target`. The layers must be renderable when this runs. */
  private renderLive(target: RenderTexture): void {
    const root = this.stage.app.stage;
    const from = this.layer?.zIndex ?? this.stage.modal.zIndex;
    const hidden: Container[] = [];
    for (const child of root.children) {
      if (child.zIndex >= from && child.visible) {
        child.visible = false;
        hidden.push(child);
      }
    }
    try {
      this.stage.app.renderer.render({ container: root, target, clear: true, clearColor: [0, 0, 0, 0] });
    } finally {
      for (const child of hidden) child.visible = true;
    }
  }

  /** Take the picture. False when it could not be taken: the caller leaves the game drawing. */
  private capture(): boolean {
    const stage = this.stage;
    const layer = this.layer;
    if (!layer || stage.width <= 0 || stage.height <= 0) return false;
    const o = this.options;
    const made: RenderTexture[] = [];
    try {
      const resolution = Math.max(0.25, Math.min(stage.resolution || 1, o.maxResolution ?? DEFAULTS.maxResolution));
      // WebGL1 has no antialiased render textures (pixi warns and takes it off anyway).
      const sharpTexture = RenderTexture.create({ width: stage.width, height: stage.height, resolution, antialias: rendererKindOf(stage.app.renderer) !== 'webgl1' });
      made.push(sharpTexture);
      this.renderLive(sharpTexture);
      const sharp = new Sprite(sharpTexture);
      sharp.width = stage.width;
      sharp.height = stage.height;

      let soft: Sprite | null = null;
      const blur = Math.max(0, o.blur ?? DEFAULTS.blur);
      const desaturate = Math.max(0, Math.min(1, o.desaturate ?? DEFAULTS.desaturate));
      if ((blur > 0 || desaturate > 0) && !isCanvasRenderer(stage.app.renderer)) {
        try {
          soft = this.bake(sharpTexture, blur, desaturate, made);
        } catch (error) {
          // No filters on this renderer: the sharp picture under the veil is still a freeze.
          console.warn('[artubeplate] freeze: the soft picture could not be baked', error);
          soft = null;
        }
      }
      this.textures.push(...made);
      this.sharp = sharp;
      this.soft = soft;
      layer.addChildAt(sharp, 0);
      if (soft) layer.addChildAt(soft, 1);
      return true;
    } catch (error) {
      for (const texture of made) texture.destroy(true);
      console.warn('[artubeplate] freeze: the game could not be captured, it keeps drawing under the veil', error);
      return false;
    }
  }

  /** The blurred, greyed copy: filtered once into a small texture, then shown as a plain sprite. */
  private bake(source: RenderTexture, blur: number, desaturate: number, made: RenderTexture[]): Sprite {
    const stage = this.stage;
    const resolution = Math.max(0.125, Math.min(1, this.options.softResolution ?? DEFAULTS.softResolution));
    const target = RenderTexture.create({ width: stage.width, height: stage.height, resolution });
    made.push(target);
    const stamp = new Sprite(source);
    stamp.width = stage.width;
    stamp.height = stage.height;
    const filters: Filter[] = [];
    if (blur > 0) {
      const filter = new BlurFilter({ strength: blur, quality: 4, resolution });
      // Without this the blur reads transparent beyond the picture and its edges go dark.
      filter.repeatEdgePixels = true;
      filters.push(filter);
    }
    if (desaturate > 0) {
      const matrix = new ColorMatrixFilter({ resolution });
      matrix.saturate(-desaturate, false);
      filters.push(matrix);
    }
    stamp.filters = filters;
    try {
      stage.app.renderer.render({ container: stamp, target, clear: true, clearColor: [0, 0, 0, 0] });
    } finally {
      stamp.filters = [];
      for (const filter of filters) filter.destroy();
      stamp.destroy();
    }
    const soft = new Sprite(target);
    soft.width = stage.width;
    soft.height = stage.height;
    return soft;
  }

  /** Stop every layer under the picture from rendering, remembering what each was set to. */
  private stopLayers(): void {
    const root = this.stage.app.stage;
    const from = this.layer?.zIndex ?? this.stage.modal.zIndex;
    for (const child of root.children) {
      if (child === this.layer || child.zIndex >= from || this.saved.has(child)) continue;
      this.saved.set(child, child.renderable);
      child.renderable = false;
    }
  }

  /** Something joined the stage behind the picture: it must not draw over it. */
  private added(child: Container): void {
    if (this.live || this.phase === 'out' || this.phase === 'idle' || child === this.layer) return;
    if (child.zIndex >= (this.layer?.zIndex ?? this.stage.modal.zIndex) || this.saved.has(child)) return;
    this.saved.set(child, child.renderable);
    child.renderable = false;
  }

  /** Give every layer back the `renderable` it had. */
  private startLayers(): void {
    for (const [child, was] of this.saved) if (!child.destroyed) child.renderable = was;
    this.saved.clear();
  }

  private resized(): void {
    const { width, height } = this.stage;
    for (const sprite of [this.sharp, this.soft, this.veil]) {
      if (!sprite) continue;
      sprite.width = width;
      sprite.height = height;
    }
    if (!this.live && this.phase !== 'out') this.settle = SETTLE_TICKS;
    this.run();
    this.stage.invalidate();
  }

  private readonly restored = (): void => {
    // The textures are empty after a context loss: take the picture again once Pixi is back up.
    if (!this.live && this.phase !== 'out' && this.phase !== 'idle') this.settle = SETTLE_TICKS;
    this.run();
  };

  private listenContext(on: boolean): void {
    const canvas = this.stage.app.canvas as { addEventListener?: (type: string, fn: () => void) => void; removeEventListener?: (type: string, fn: () => void) => void } | undefined;
    if (on) canvas?.addEventListener?.('webglcontextrestored', this.restored);
    else canvas?.removeEventListener?.('webglcontextrestored', this.restored);
  }

  /** Take the picture again: the layers draw for the one render it needs, then stop again. */
  private recapture(): void {
    const layer = this.layer;
    if (!layer || this.live) return;
    const oldSprites = [this.sharp, this.soft];
    const oldTextures = this.textures;
    this.textures = [];
    this.sharp = null;
    this.soft = null;
    this.startLayers();
    const ok = this.capture();
    for (const sprite of oldSprites) sprite?.destroy();
    for (const texture of oldTextures) texture.destroy(true);
    if (ok) {
      this.stopLayers();
      if (this.phase === 'held' && this.soft && this.sharp) this.dropSharp();
    } else {
      this.live = true;
    }
    this.apply();
    this.stage.invalidate();
  }

  /** Once the soft picture covers it, the sharp one is only memory. */
  private dropSharp(): void {
    const sharp = this.sharp;
    if (!sharp) return;
    const texture = sharp.texture;
    sharp.destroy();
    this.sharp = null;
    const at = this.textures.indexOf(texture as RenderTexture);
    if (at >= 0) {
      this.textures.splice(at, 1);
      texture.destroy(true);
    }
  }

  private arrived(): void {
    this.phase = 'held';
    if (this.soft) this.dropSharp();
  }

  private apply(): void {
    const k = this.progress;
    // Fading in, the layer is solid and the soft picture and the veil come up over the sharp
    // one. Fading out, the whole layer leaves over the live game.
    if (this.phase === 'out') {
      if (this.layer) this.layer.alpha = k;
      return;
    }
    if (this.layer) this.layer.alpha = 1;
    if (this.soft) this.soft.alpha = k;
    if (this.veil) this.veil.alpha = this.dim * k;
  }

  private run(): void {
    if (this.ticking) return;
    this.ticking = true;
    this.unhold = this.stage.hold();
    this.stage.app.ticker.add(this.tick, this);
  }

  private rest(): void {
    if (!this.ticking) return;
    this.ticking = false;
    if (stageAlive(this.stage)) this.stage.app.ticker.remove(this.tick, this);
    this.unhold?.();
    this.unhold = null;
  }

  private tick(ticker: Ticker): void {
    const dt = Math.min(100, ticker.deltaMS);
    let busy = false;
    if (this.settle > 0) {
      busy = true;
      if (--this.settle === 0) this.recapture();
    }
    if (this.phase === 'in') {
      this.progress = this.duration > 0 ? Math.min(1, this.progress + dt / this.duration) : 1;
      this.apply();
      if (this.progress >= 1) this.arrived();
      else busy = true;
    } else if (this.phase === 'out') {
      this.progress = this.duration > 0 ? Math.max(0, this.progress - dt / this.duration) : 0;
      this.apply();
      if (this.progress <= 0) {
        this.teardown();
        return;
      }
      busy = true;
    }
    if (!busy) this.rest();
  }

  /** Drop the picture and everything around it. The layers are untouched: `startLayers` restores them. */
  private teardown(): void {
    this.rest();
    this.unresize?.();
    this.unresize = null;
    this.listenContext(false);
    const alive = stageAlive(this.stage);
    if (alive) this.stage.app.stage.off('childAdded', this.added, this);
    try {
      this.dropBackdrop?.();
    } catch {
      // A backdrop that fails to leave must not keep the game frozen.
    }
    this.dropBackdrop = null;
    // A stage that was destroyed took the layer and its textures with it.
    if (this.layer && !this.layer.destroyed) {
      this.layer.removeFromParent();
      this.layer.destroy({ children: true });
    }
    if (alive) for (const texture of this.textures) texture.destroy(true);
    this.textures = [];
    this.layer = null;
    this.sharp = null;
    this.soft = null;
    this.veil = null;
    this.settle = 0;
    this.progress = 0;
    this.phase = 'idle';
    this.live = false;
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
    if (alive) this.stage.invalidate();
  }
}

const CORES = new WeakMap<object, FreezeCore>();

/**
 * Freeze everything under `stage.modal` into one picture until the returned handle is released.
 * Usable for any modal, not only the menu.
 *
 * @example
 * ```ts
 * const frozen = freezeGame(ctx.stage, { onFreeze: (on) => scene.setIdle(!on) });
 * await showMyDialog();
 * await frozen.release();
 * ```
 */
export function freezeGame(stage: FreezeStage, options: FreezeOptions = {}): FreezeHandle {
  let core = CORES.get(stage.app);
  if (!core) {
    core = new FreezeCore(stage);
    CORES.set(stage.app, core);
  }
  const owner = core;
  let state: 'waiting' | 'held' | 'released' = 'waiting';
  let done: Promise<void> | null = null;
  let ready!: () => void;
  const whenReady = new Promise<void>((resolve) => (ready = resolve));

  const begin = (): void => {
    state = 'held';
    owner.acquire(options);
    try {
      options.onFreeze?.(true);
    } catch (error) {
      console.warn('[artubeplate] freeze: onFreeze(true) threw', error);
    }
    ready();
  };
  const poll = (): void => {
    if (state !== 'waiting' || options.busy?.()) return;
    stage.app.ticker.remove(poll);
    begin();
  };
  if (options.busy?.()) stage.app.ticker.add(poll);
  else begin();

  return {
    get frozen() {
      return state === 'held';
    },
    ready: whenReady,
    release() {
      if (done) return done;
      if (state === 'waiting') {
        if (stageAlive(stage)) stage.app.ticker.remove(poll);
        state = 'released';
        ready();
        done = Promise.resolve();
        return done;
      }
      state = 'released';
      done = owner.release(options);
      try {
        options.onFreeze?.(false);
      } catch (error) {
        console.warn('[artubeplate] freeze: onFreeze(false) threw', error);
      }
      return done;
    },
  };
}
