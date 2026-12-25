import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container } from 'pixi.js';
import type { SilkApp, SilkAppOptions } from 'pixi-silk';

// The renderer ladder (src/pixi/renderer.ts) and the stage that climbs it (src/pixi/stage.ts):
// WebGL2, then WebGL1, then Canvas 2D. The renderers here are fakes that say what they are, so
// the order, the falls, the forced rung and the Canvas caps are checked without a browser. Real
// browsers with no WebGL2 and with no WebGL play both games in e2e/renderers.spec.ts.

const gl1 = vi.hoisted(() => ({ ok: true, calls: 0 }));
vi.mock('pixi-silk/webgl1', () => ({
  enableWebGL1: () => {
    gl1.calls++;
    return gl1.ok;
  },
}));

const { CANVAS_FPS, NoRendererError, activeRenderer, announceRenderer, climb, drawsOnCanvas, isCanvasRenderer, parseRung, rendererCaps, rendererKindOf, rungsFrom } = await import('../src/pixi/renderer');
const { createStage } = await import('../src/pixi/stage');

type Kind = 'webgl2' | 'webgl1' | 'canvas' | 'webgpu';

/** What a device can start, and a `createSilkApp` that behaves like it. */
function device(has: { webgl2?: boolean; webgl1?: boolean; canvas?: boolean; lost?: Kind[]; webgpuForCanvas?: boolean }) {
  const asked: SilkAppOptions[] = [];
  const destroyed: Kind[] = [];
  const apps: Array<{ kind: Kind; ticker: { maxFPS: number } }> = [];
  const make = async (options: SilkAppOptions): Promise<SilkApp> => {
    asked.push(options);
    const first = Array.isArray(options.preference) ? options.preference[0] : options.preference;
    let kind: Kind;
    if (first === 'canvas') {
      if (has.canvas) kind = 'canvas';
      else if (has.webgpuForCanvas) kind = 'webgpu';
      else throw new Error('no 2D context');
    } else if ((options as { preferWebGLVersion?: number }).preferWebGLVersion === 1) {
      if (!has.webgl1) throw new Error('No available renderer for the current environment');
      kind = 'webgl1';
    } else if (has.webgl2) kind = 'webgl2';
    else if (has.webgl1) kind = 'webgl1'; // Pixi falls to a WebGL1 context on the same call
    else throw new Error('No available renderer for the current environment');
    const ticker = { maxFPS: 0, lastTime: 0, elapsedMS: 16, add: () => undefined, remove: () => undefined, update: () => undefined };
    const renderer = {
      name: kind === 'canvas' ? 'canvas' : kind === 'webgpu' ? 'webgpu' : 'webgl',
      context: { webGLVersion: kind === 'webgl1' ? 1 : 2 },
      gl: { isContextLost: () => has.lost?.includes(kind) ?? false },
    };
    apps.push({ kind, ticker });
    return {
      app: { stage: new Container(), ticker, renderer, screen: { width: 800, height: 600 } } as unknown as SilkApp['app'],
      width: 800,
      height: 600,
      resolution: Math.min(2, options.maxResolution ?? 3),
      setResolution: () => undefined,
      destroy: () => void destroyed.push(kind),
    };
  };
  return { make, asked, destroyed, apps };
}

const host = {} as HTMLElement;
const quiet = (): void => void vi.spyOn(console, 'info').mockImplementation(() => undefined);

afterEach(() => {
  vi.restoreAllMocks();
  gl1.ok = true;
  gl1.calls = 0;
});

describe('the ladder', () => {
  it('tries WebGL2, then WebGL1, then Canvas, and takes the first that starts', async () => {
    const tried: string[] = [];
    const got = await climb(async (rung) => {
      tried.push(rung);
      return rung === 'canvas' ? { kind: rung, value: 'c' } : null;
    });
    expect(tried).toEqual(['webgl2', 'webgl1', 'canvas']);
    expect(got).toMatchObject({ kind: 'canvas', value: 'c', forced: false });
    expect(got.failures.map((f) => f.rung)).toEqual(['webgl2', 'webgl1']);
  });

  it('stops at the first rung that starts', async () => {
    const tried: string[] = [];
    await climb(async (rung) => (tried.push(rung), { kind: rung, value: 1 }));
    expect(tried).toEqual(['webgl2']);
  });

  it('a rung that throws is left behind with its reason', async () => {
    const fell: string[] = [];
    const got = await climb(
      async (rung) => {
        if (rung === 'webgl2') throw new Error('context lost');
        return { kind: rung, value: 1 };
      },
      { onFall: (f) => fell.push(`${f.rung}: ${f.reason}`) },
    );
    expect(got.kind).toBe('webgl1');
    expect(fell).toEqual(['webgl2: context lost']);
  });

  it('a forced rung is where it starts, and the rungs under it are still tried', async () => {
    expect(rungsFrom('webgl1')).toEqual(['webgl1', 'canvas']);
    expect(rungsFrom('canvas')).toEqual(['canvas']);
    expect(rungsFrom()).toEqual(['webgl2', 'webgl1', 'canvas']);
    const tried: string[] = [];
    const got = await climb(async (rung) => (tried.push(rung), rung === 'canvas' ? { kind: rung, value: 1 } : null), { force: 'webgl1' });
    expect(tried).toEqual(['webgl1', 'canvas']);
    // It asked for WebGL1 and got Canvas: that is found, not forced.
    expect(got.forced).toBe(false);
    expect((await climb(async (rung) => ({ kind: rung, value: 1 }), { force: 'canvas' })).forced).toBe(true);
  });

  it('throws NoRendererError with what every rung said when none starts', async () => {
    const error = await climb(async (rung) => {
      if (rung === 'webgl1') throw new Error('no extensions');
      return null;
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NoRendererError);
    expect((error as InstanceType<typeof NoRendererError>).failures).toEqual([
      { rung: 'webgl2', reason: 'did not start' },
      { rung: 'webgl1', reason: 'no extensions' },
      { rung: 'canvas', reason: 'did not start' },
    ]);
  });

  it('reads a rung from an option or a URL parameter', () => {
    expect(parseRung('canvas')).toBe('canvas');
    expect(parseRung(' WebGL1 ')).toBe('webgl1');
    expect(parseRung('webgl')).toBe('webgl2');
    expect(parseRung('2d')).toBe('canvas');
    expect(parseRung('webgpu')).toBeUndefined();
    expect(parseRung(undefined)).toBeUndefined();
  });

  it('caps Canvas at 30 fps and resolution 1, and nothing else', () => {
    expect(CANVAS_FPS).toBe(30);
    expect(rendererCaps('canvas')).toEqual({ lowEnd: true, maxFps: 30, maxResolution: 1 });
    expect(rendererCaps('canvas', { canvasFps: 20, maxResolution: 0.75 })).toEqual({ lowEnd: true, maxFps: 20, maxResolution: 0.75 });
    expect(rendererCaps('canvas', { canvasFps: 0 }).maxFps).toBeNull();
    expect(rendererCaps('canvas', { canvasFps: 500 }).maxFps).toBe(60);
    expect(rendererCaps('canvas', { canvasFps: 1 }).maxFps).toBe(10);
    expect(rendererCaps('webgl1', { canvasFps: 20, maxResolution: 3 })).toEqual({ lowEnd: false, maxFps: null, maxResolution: 3 });
    expect(rendererCaps('webgl2')).toEqual({ lowEnd: false, maxFps: null, maxResolution: 2 });
  });

  it('says once which renderer it is, unless it is WebGL2', () => {
    const lines: string[] = [];
    const log = (line: string): void => void lines.push(line);
    announceRenderer({ kind: 'webgl2', lowEnd: false, maxFps: null, forced: false }, [], log);
    expect(lines).toEqual([]);
    announceRenderer({ kind: 'webgl1', lowEnd: false, maxFps: null, forced: false }, [], log);
    announceRenderer({ kind: 'canvas', lowEnd: true, maxFps: 30, forced: false }, [{ rung: 'webgl2', reason: 'none' }], log);
    announceRenderer({ kind: 'canvas', lowEnd: true, maxFps: 30, forced: true }, [], log);
    expect(lines[0]).toContain('WebGL1 (no WebGL2 on this device)');
    expect(lines[1]).toContain('Canvas 2D at 30 fps');
    expect(lines[1]).toContain('after webgl2 (none)');
    expect(lines[2]).toContain('(asked for)');
  });

  it('names a Pixi renderer', () => {
    expect(rendererKindOf({ name: 'canvas' })).toBe('canvas');
    expect(rendererKindOf({ name: 'webgpu' })).toBe('webgpu');
    expect(rendererKindOf({ name: 'webgl', context: { webGLVersion: 1 } })).toBe('webgl1');
    expect(rendererKindOf({ name: 'webgl', context: { webGLVersion: 2 } })).toBe('webgl2');
    expect(isCanvasRenderer({ name: 'canvas' })).toBe(true);
    expect(isCanvasRenderer({ name: 'webgl' })).toBe(false);
    expect(isCanvasRenderer(null)).toBe(false);
  });
});

describe('the stage on the ladder', () => {
  it('WebGL2: one start, no WebGL1 code, no cap, nothing said', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const d = device({ webgl2: true, webgl1: true, canvas: true });
    const stage = await createStage(host, {}, d.make);
    expect(stage.renderer).toEqual({ kind: 'webgl2', lowEnd: false, maxFps: null, forced: false });
    expect(d.asked).toHaveLength(1);
    expect(d.asked[0]!.preference).toEqual(['webgl']);
    expect(d.asked[0]!.maxResolution).toBe(2);
    expect(gl1.calls).toBe(0);
    expect(d.apps[0]!.ticker.maxFPS).toBe(0);
    expect(info).not.toHaveBeenCalled();
    expect(activeRenderer()?.kind).toBe('webgl2');
    stage.destroy();
    expect(activeRenderer()).toBeNull();
  });

  it('no WebGL2: the WebGL1 context Pixi answers with gets pixi-silk\'s WebGL1 shaders, at full rate', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const d = device({ webgl1: true, canvas: true });
    const stage = await createStage(host, {}, d.make);
    expect(stage.renderer).toEqual({ kind: 'webgl1', lowEnd: false, maxFps: null, forced: false });
    expect(d.asked).toHaveLength(1);
    expect(gl1.calls).toBe(1);
    expect(d.apps[0]!.ticker.maxFPS).toBe(0);
    expect(info).toHaveBeenCalledTimes(1);
    expect(String(info.mock.calls[0]![0])).toContain('WebGL1');
    stage.destroy();
  });

  it('no WebGL: Canvas 2D at 30 fps and resolution 1, with lowEnd set', async () => {
    quiet();
    const d = device({ canvas: true });
    const stage = await createStage(host, { maxResolution: 3 }, d.make);
    expect(stage.renderer).toEqual({ kind: 'canvas', lowEnd: true, maxFps: 30, forced: false });
    expect(d.asked.map((o) => (Array.isArray(o.preference) ? o.preference[0] : o.preference))).toEqual(['webgl', 'webgl', 'canvas']);
    expect(d.asked[2]!.maxResolution).toBe(1);
    expect(d.asked[2]!.antialias).toBe(false);
    expect(d.apps[0]!.ticker.maxFPS).toBe(30);
    expect(drawsOnCanvas()).toBe(true);
    stage.destroy();
    expect(drawsOnCanvas()).toBe(false);
  });

  it('`canvasFps` changes the Canvas frame rate', async () => {
    quiet();
    const d = device({ canvas: true });
    const stage = await createStage(host, { canvasFps: 24 }, d.make);
    expect(stage.renderer.maxFps).toBe(24);
    expect(d.apps[0]!.ticker.maxFPS).toBe(24);
    stage.destroy();
  });

  it('a WebGL2 context that is lost at the start falls to WebGL1, and the lost one is destroyed', async () => {
    quiet();
    const d = device({ webgl2: true, webgl1: true, canvas: true, lost: ['webgl2'] });
    const stage = await createStage(host, {}, d.make);
    expect(stage.renderer.kind).toBe('webgl1');
    expect(d.destroyed).toEqual(['webgl2']);
    expect((d.asked[1] as { preferWebGLVersion?: number }).preferWebGLVersion).toBe(1);
    stage.destroy();
  });

  it('a WebGL1 without what pixi-silk needs falls to Canvas, and is not tried twice', async () => {
    quiet();
    gl1.ok = false;
    const d = device({ webgl1: true, canvas: true });
    const stage = await createStage(host, {}, d.make);
    expect(stage.renderer.kind).toBe('canvas');
    expect(gl1.calls).toBe(1);
    expect(d.destroyed).toEqual(['webgl1']);
    expect(d.asked).toHaveLength(2);
    stage.destroy();
  });

  it('a forced rung starts there: `renderer: "canvas"` on a device with WebGL2', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const d = device({ webgl2: true, webgl1: true, canvas: true });
    const stage = await createStage(host, { renderer: 'canvas' }, d.make);
    expect(stage.renderer).toEqual({ kind: 'canvas', lowEnd: true, maxFps: 30, forced: true });
    expect(d.asked).toHaveLength(1);
    expect(String(info.mock.calls[0]![0])).toContain('asked for');
    stage.destroy();
    const again = device({ webgl2: true, webgl1: true, canvas: true });
    const gl = await createStage(host, { renderer: 'webgl1' }, again.make);
    expect(gl.renderer).toMatchObject({ kind: 'webgl1', forced: true });
    expect((again.asked[0] as { preferWebGLVersion?: number }).preferWebGLVersion).toBe(1);
    gl.destroy();
  });

  it('a Canvas rung answered with another renderer is not taken', async () => {
    const d = device({ webgpuForCanvas: true });
    await expect(createStage(host, {}, d.make)).rejects.toBeInstanceOf(NoRendererError);
    expect(d.destroyed).toEqual(['webgpu']);
  });

  it('no rung starts: NoRendererError, never a half made stage', async () => {
    const d = device({});
    const error = await createStage(host, {}, d.make).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NoRendererError);
    expect((error as InstanceType<typeof NoRendererError>).failures.map((f) => f.rung)).toEqual(['webgl2', 'webgl1', 'canvas']);
    expect(activeRenderer()).toBeNull();
  });
});
