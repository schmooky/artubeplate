// The renderer ladder: WebGL2, then WebGL1, then Canvas 2D.
//
// A phone with no WebGL2, or with no WebGL at all (a blocked GPU, an old WebView), still has to
// start the game. The stage asks for each rung in turn and takes the first that starts: a rung that
// throws, or whose context is already lost, is left behind with a line in the console. What WebGL1
// and Canvas need is imported only when that rung is reached, so a game on WebGL2 downloads none
// of it. docs/RENDERERS.md
//
// This file has no Pixi in it: the stage (./stage) gives it the function that starts a rung, and
// the tests give it a fake one.

/** What draws the game. `webgpu` only when the game asked Pixi for it (`pixi.preference`). */
export type RendererKind = 'webgpu' | 'webgl2' | 'webgl1' | 'canvas';

/** The rungs the kit climbs down by itself, best first. */
export const RENDERER_LADDER = ['webgl2', 'webgl1', 'canvas'] as const;
export type RendererRung = (typeof RENDERER_LADDER)[number];

/** The frame rate of the Canvas rung unless the game sets `pixi.canvasFps`. */
export const CANVAS_FPS = 30;

export interface RendererInfo {
  /** What draws the game. */
  readonly kind: RendererKind;
  /**
   * The device draws without a GPU (the Canvas rung): the frame rate is capped, the resolution is
   * 1, blurs are veils. A game drops its own heavy effects on it.
   */
  readonly lowEnd: boolean;
  /** The frame rate cap, or null when frames come at the screen's rate. */
  readonly maxFps: number | null;
  /** The rung was asked for (`pixi.renderer`, `?renderer=` in dev), not found by the ladder. */
  readonly forced: boolean;
}

/** No rung could start. The game shows its boot notice (`boot.noRenderer.message`). */
export class NoRendererError extends Error {
  /** What each rung said, in the order tried. */
  readonly failures: readonly RungFailure[];
  constructor(failures: readonly RungFailure[]) {
    super(`[artubeplate] no renderer could start (${failures.map((f) => `${f.rung}: ${f.reason}`).join(', ') || 'nothing tried'})`);
    this.name = 'NoRendererError';
    this.failures = failures;
  }
}

export interface RungFailure {
  rung: RendererRung;
  reason: string;
}

/** What a started rung hands back: the thing made, and the kind it really is. */
export interface Started<T> {
  /** Pixi falls from WebGL2 to WebGL1 by itself: the `webgl2` rung may answer `webgl1`. */
  kind: RendererKind;
  value: T;
}

export interface ClimbOptions {
  /** Start at this rung. The rungs under it are still tried when it fails. */
  force?: RendererRung | undefined;
  /** Told of every rung left behind. Default: nothing. */
  onFall?: (failure: RungFailure) => void;
}

/** `webgl2`, `webgl1` or `canvas` from an option or a URL parameter, any case. Else undefined. */
export function parseRung(value: unknown): RendererRung | undefined {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const name = v === 'webgl' ? 'webgl2' : v === 'canvas2d' || v === '2d' ? 'canvas' : v;
  return (RENDERER_LADDER as readonly string[]).includes(name) ? (name as RendererRung) : undefined;
}

/** The rungs to try, best first, from the forced one down. */
export function rungsFrom(force?: RendererRung): RendererRung[] {
  const at = force ? RENDERER_LADDER.indexOf(force) : 0;
  return RENDERER_LADDER.slice(Math.max(0, at));
}

/**
 * Try each rung until one starts. `start` resolves with what it made, or with null (or throws)
 * when the rung cannot start on this device. Throws {@link NoRendererError} when none can.
 */
export async function climb<T>(start: (rung: RendererRung) => Promise<Started<T> | null>, options: ClimbOptions = {}): Promise<Started<T> & { forced: boolean; failures: RungFailure[] }> {
  const failures: RungFailure[] = [];
  for (const rung of rungsFrom(options.force)) {
    let reason = 'did not start';
    try {
      const made = await start(rung);
      if (made) return { ...made, forced: options.force !== undefined && made.kind === options.force, failures };
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
    const failure = { rung, reason };
    failures.push(failure);
    options.onFall?.(failure);
  }
  throw new NoRendererError(failures);
}

/** The caps of a rung: Canvas draws at `canvasFps` and at resolution 1, the others as asked. */
export function rendererCaps(kind: RendererKind, opts: { canvasFps?: number | undefined; maxResolution?: number | undefined } = {}): { lowEnd: boolean; maxFps: number | null; maxResolution: number } {
  const maxResolution = opts.maxResolution ?? 2;
  if (kind !== 'canvas') return { lowEnd: false, maxFps: null, maxResolution };
  const fps = opts.canvasFps;
  // 0 or less lifts the cap. Anything else is held between 10 and 60.
  const maxFps = fps === undefined || !Number.isFinite(fps) ? CANVAS_FPS : fps <= 0 ? null : Math.min(60, Math.max(10, Math.round(fps)));
  return { lowEnd: true, maxFps, maxResolution: Math.min(1, maxResolution) };
}

/** Say once which renderer draws the game when it is not the usual one. */
export function announceRenderer(info: RendererInfo, failures: readonly RungFailure[] = [], log: (line: string) => void = (line) => console.info(line)): void {
  if (info.kind === 'webgl2' || info.kind === 'webgpu') return;
  const why = info.forced ? 'asked for' : failures.length ? `after ${failures.map((f) => `${f.rung} (${f.reason})`).join(', ')}` : 'no WebGL2 on this device';
  const how = info.kind === 'canvas' ? `Canvas 2D${info.maxFps ? ` at ${info.maxFps} fps` : ''}, resolution 1, blurs drawn as veils` : 'WebGL1';
  log(`[artubeplate] renderer: ${how} (${why}). docs/RENDERERS.md`);
}

/** What kind of renderer a Pixi application ended up with. */
export function rendererKindOf(renderer: { readonly name?: string; readonly context?: unknown }): RendererKind {
  if (renderer.name === 'canvas') return 'canvas';
  if (renderer.name === 'webgpu') return 'webgpu';
  return (renderer.context as { webGLVersion?: number } | undefined)?.webGLVersion === 1 ? 'webgl1' : 'webgl2';
}

/** Whether a Pixi renderer is the Canvas 2D one: no shaders, so no blur and no filter of ours. */
export function isCanvasRenderer(renderer: unknown): boolean {
  return (renderer as { readonly name?: unknown } | null | undefined)?.name === 'canvas';
}

let active: RendererInfo | null = null;

/** The stage tells the kit what it draws on (`null` when it is destroyed). */
export function setActiveRenderer(info: RendererInfo | null): void {
  active = info;
}

/** What the kit's stage draws on, or null before it is made and with `pixi: false`. */
export function activeRenderer(): RendererInfo | null {
  return active;
}

/** The kit's stage draws on Canvas 2D: effects that need a filter take their plain form. */
export function drawsOnCanvas(): boolean {
  return active?.kind === 'canvas';
}
