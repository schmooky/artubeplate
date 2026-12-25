import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { clock } from '../src/motion/clock';

// The scene graph is pixi's own; what needs a GL context is replaced: the shader program, its
// quad and the mesh that draws it. `GlProgram.from` hands the sources straight back, so the test
// compile sees the fragment the transition built.
const made = vi.hoisted(() => ({ shaders: [] as Array<{ fragment: string; uniforms: Record<string, { value: unknown; type: string }>; live: { progress: number }; destroyed: boolean }> }));
vi.mock('pixi.js', async (original) => {
  const pixi = await original<typeof import('pixi.js')>();
  class Mesh extends pixi.Container {
    constructor(readonly parts: { geometry: unknown; shader: unknown }) {
      super({ label: 'transition-mesh' });
    }
  }
  class Geometry {
    destroyed = false;
    constructor(readonly spec: unknown) {}
    destroy(): void {
      this.destroyed = true;
    }
  }
  const Shader = {
    from(o: { gl: { fragment: string }; resources: { transition: Record<string, { value: unknown; type: string }> } }) {
      const live = { progress: 0 };
      const record = { fragment: o.gl.fragment, uniforms: o.resources.transition, live, destroyed: false };
      made.shaders.push(record);
      return { resources: { transition: { uniforms: live } }, destroy: () => void (record.destroyed = true) };
    },
  };
  const GlProgram = { from: (o: { vertex: string; fragment: string }) => o };
  return { ...pixi, Mesh, Geometry, Shader, GlProgram };
});

// The flat transitions draw their blocks with pixi-silk, which wants a document: here a block is a Container.
vi.mock('pixi-silk', async () => {
  const { Container: C } = await import('pixi.js');
  class SilkGraphics extends C {
    rect(): this {
      return this;
    }
    fill(): this {
      return this;
    }
  }
  return { SilkGraphics };
});

import { Container, RendererType, Texture, TextureSource } from 'pixi.js';
import {
  SHADER_INFO,
  SHADER_PRESETS,
  SHADER_UNIFORMS,
  TRANSITIONS,
  cover,
  crossfade,
  cut,
  dim,
  fadeThrough,
  push,
  reducedMotion,
  rgb,
  setReducedMotion,
  shader,
  shaderCompiles,
  shaderPreset,
  slide,
  spineCurtain,
  swipePanel,
  transition,
  transitionFragment,
  transitionNames,
  uniformType,
  zoomThrough,
  type ShaderPreset,
  type Transition,
  type TransitionContext,
} from '../src/scenes';

let release = (): void => {};
beforeAll(() => void (release = clock.drive(null)));
afterAll(() => release());
const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const run = async (seconds: number): Promise<void> => {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i++) {
    clock.tick((seconds / frames) * 1000);
    await flush();
  }
};
/** Step until the transition ends (or `limit` seconds pass); how long it took. */
const until = async (p: Promise<void>, limit = 12): Promise<number> => {
  let over = false;
  let failed: unknown = null;
  p.then(
    () => (over = true),
    (e) => {
      over = true;
      failed = e;
    },
  );
  let seconds = 0;
  await flush();
  while (!over && seconds < limit) {
    await run(0.05);
    seconds += 0.05;
  }
  if (failed) throw failed;
  expect(over, 'the transition ended').toBe(true);
  return seconds;
};

/** A GL context as far as a test compile goes. */
function fakeGl(compiles: boolean | ((source: string) => boolean) = true) {
  const gl = {
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    compiled: [] as string[],
    last: '',
    createShader: () => ({}),
    shaderSource: (_s: unknown, source: string) => void (gl.last = source),
    compileShader: () => void gl.compiled.push(gl.last),
    getShaderParameter: () => (typeof compiles === 'function' ? compiles(gl.last) : compiles),
    getShaderInfoLog: () => 'ERROR: 0:1: bad',
    deleteShader: () => undefined,
    isContextLost: () => false,
  };
  return gl;
}

type Fake = TransitionContext & { swaps: number; shots: Texture[]; overlay: Container; content: Container; duringSwap: Array<() => void> };

/** What the director hands a transition, on a renderer of the given kind. */
function context(renderer: { type: number; gl?: unknown } = { type: RendererType.CANVAS }, over: Partial<TransitionContext> = {}): Fake {
  const content = new Container();
  const overlay = new Container();
  const ctx = {
    app: { renderer } as unknown as TransitionContext['app'],
    content,
    overlay,
    width: 800,
    height: 450,
    speed: 1,
    from: { name: 'a', view: new Container() } as unknown as TransitionContext['from'],
    to: { name: 'b', view: new Container() } as unknown as TransitionContext['to'],
    swaps: 0,
    shots: [] as Texture[],
    duringSwap: [] as Array<() => void>,
    snapshot() {
      const t = new Texture({ source: new TextureSource({ width: 8, height: 8 }) });
      ctx.shots.push(t);
      return t;
    },
    async swap() {
      ctx.swaps++;
      for (const fn of ctx.duringSwap) fn();
    },
    ...over,
  };
  return ctx as Fake;
}
const webgl = (compiles: boolean | ((source: string) => boolean) = true) => ({ type: RendererType.WEBGL, gl: fakeGl(compiles) });
/** After a transition: one swap, nothing left over the stage, the stage shown again, the snapshots freed. */
const clean = (ctx: Fake): void => {
  expect(ctx.swaps).toBe(1);
  expect(ctx.overlay.children).toHaveLength(0);
  expect(ctx.content.visible).toBe(true);
  for (const shot of ctx.shots) expect(shot.destroyed, 'snapshot freed').toBe(true);
};

afterEach(() => {
  setReducedMotion(null);
  made.shaders.length = 0;
  vi.restoreAllMocks();
});

describe('shader presets', () => {
  const names = Object.keys(SHADER_PRESETS) as ShaderPreset[];

  it('has the library the kit promises, each with a line for a gallery', () => {
    expect(names).toEqual(
      expect.arrayContaining(['fade', 'dissolve', 'wipe', 'directional', 'barn', 'diamond', 'iris', 'circle', 'irisClose', 'blinds', 'pixelate', 'mosaic', 'squares', 'noise', 'clock', 'wind', 'zoomBlur', 'glitch', 'flash', 'ripple', 'swirl', 'curtain', 'burn']),
    );
    expect(Object.keys(SHADER_INFO).sort()).toEqual([...names].sort());
    for (const name of Object.keys(SHADER_UNIFORMS)) expect(names).toContain(name);
  });

  it.each(names)('%s: a fragment that declares its uniforms and uses every one of them', (name) => {
    const body = SHADER_PRESETS[name];
    const uniforms = SHADER_UNIFORMS[name] ?? {};
    const fragment = transitionFragment(body, uniforms);
    expect(fragment).toContain('vec4 transition(vec2 uv)');
    expect(fragment).toContain('uniform float progress;');
    expect(fragment).toContain('finalColor = transition(vUV);');
    expect(body).toMatch(/getFromColor\(/);
    expect(body).toMatch(/getToColor\(/);
    for (const [uniform, value] of Object.entries(uniforms)) {
      expect(fragment).toContain(`uniform ${uniformType(value)} ${uniform};`);
      expect(body, `"${uniform}" is used`).toMatch(new RegExp(`\\b${uniform}\\b`));
    }
    // GLSL ES 1.00 (how pixi compiles a shader without a #version line): nothing may be named
    // after what pixi defines away, no integer where a float is meant, no in/out parameters.
    expect(body).not.toMatch(/\b(texture|texture2D|finalColor|gl_FragColor)\b/);
    expect(body).not.toMatch(/\b(in|out|inout)\s+(float|vec[234]|mat[234])\b/);
    expect(body.replace(/\bfor \(int i = 0; i < \d+; i\+\+\)/g, '').replace(/float\(i\)/g, '')).not.toMatch(/[-+*/(,=<>] ?\d+(?![\d.]|\w)(?!\.)/);
  });

  it('types uniforms by their shape and converts colours', () => {
    expect([0.5, [1, 2], [1, 2, 3], [1, 2, 3, 4]].map((v) => uniformType(v as never))).toEqual(['float', 'vec2', 'vec3', 'vec4']);
    expect(rgb(0xff8000)).toEqual([1, 128 / 255, 0]);
    expect(transitionFragment('B', { tint: [1, 0, 0], k: 2 })).toMatch(/uniform vec3 tint;\nuniform float k;/);
    expect(shaderPreset('clock', { clockwise: -1 })).toMatchObject({ glsl: SHADER_PRESETS.clock, uniforms: { clockwise: -1, softness: 0.02 } });
  });
});

describe('shader()', () => {
  it('blends two snapshots on the GPU, with the preset-s parameters and the caller-s on top', async () => {
    const ctx = context(webgl());
    const p = shader('clock', { duration: 1, uniforms: { clockwise: -1, center: [0.2, 0.8] } })(ctx);
    await flush();
    expect(made.shaders).toHaveLength(1);
    const s = made.shaders[0]!;
    expect(s.fragment).toContain('uniform float clockwise;');
    expect(s.uniforms.clockwise).toEqual({ value: -1, type: 'f32' });
    expect(s.uniforms.center).toEqual({ value: new Float32Array([0.2, 0.8]), type: 'vec2<f32>' });
    expect(s.uniforms.startAngle!.value).toBeCloseTo(-Math.PI / 2);
    expect(s.uniforms.ratio!.value).toBeCloseTo(800 / 450);
    expect(ctx.swaps).toBe(1); // both pictures are taken before anything moves
    expect(ctx.content.visible).toBe(false);
    expect(ctx.overlay.children).toHaveLength(1);
    await run(0.5);
    expect(s.live.progress).toBeGreaterThan(0.2);
    expect(s.live.progress).toBeLessThan(0.8);
    await until(p);
    expect(s.live.progress).toBe(1);
    expect(s.destroyed).toBe(true);
    clean(ctx);
  });

  it('takes a body of your own with its uniforms (a colour is a vec3)', async () => {
    const glsl = 'vec4 transition(vec2 uv) { return mix(getFromColor(uv), vec4(tint, 1.0), progress * amount); }';
    const ctx = context(webgl());
    await until(shader({ glsl, uniforms: { tint: rgb(0x00ff00), amount: 0.5 } }, { duration: 0.2 })(ctx));
    expect(made.shaders[0]!.fragment).toContain(glsl);
    expect(made.shaders[0]!.uniforms.tint).toEqual({ value: new Float32Array([0, 1, 0]), type: 'vec3<f32>' });
    expect(() => shader('nope' as ShaderPreset)).toThrow(/unknown preset/);
    clean(ctx);
  });

  it('falls back to a plain fade where there is no WebGL: no shader is built', async () => {
    for (const type of [RendererType.CANVAS, RendererType.WEBGPU]) {
      const ctx = context({ type });
      await until(shader('glitch')(ctx));
      expect(made.shaders).toHaveLength(0);
      clean(ctx);
    }
    expect(shaderCompiles({ type: RendererType.WEBGL } as never, 'x')).toBe(false); // no context to ask
  });

  it('falls back when the fragment does not compile, and asks the driver only once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const renderer = webgl((source) => !source.includes('swirl') && !source.includes('strength'));
    const ctx = context(renderer);
    const broken = shader('swirl');
    await until(broken(ctx));
    expect(made.shaders).toHaveLength(0);
    clean(ctx);
    const again = context(renderer);
    await until(broken(again));
    expect(renderer.gl.compiled).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    // Another preset on the same context still runs as a shader.
    const fine = context(renderer);
    await until(shader('fade', { duration: 0.1 })(fine));
    expect(made.shaders).toHaveLength(1);
    // A fallback of the game's own is used when given.
    const own = vi.fn<Transition>((c) => c.swap());
    await shader('swirl', { fallback: own })(context(renderer));
    expect(own).toHaveBeenCalledTimes(1);
  });

  it('gives a player who asked for less motion a fade instead', async () => {
    setReducedMotion(true);
    expect(reducedMotion()).toBe(true);
    const ctx = context(webgl());
    const seconds = await until(shader('zoomBlur', { duration: 2 })(ctx));
    expect(made.shaders).toHaveLength(0);
    expect(seconds).toBeLessThan(0.7); // the fade is short whatever the transition's own length
    clean(ctx);
    setReducedMotion(false);
    expect(reducedMotion()).toBe(false);
    setReducedMotion(null);
    expect(reducedMotion()).toBe(false); // no matchMedia in Node: the system does not ask
  });
});

describe('TRANSITIONS', () => {
  const names = transitionNames();

  it('lists a substantial library, each entry with a description and a kind', () => {
    expect(names.length).toBeGreaterThanOrEqual(40);
    expect(names).toEqual(
      expect.arrayContaining(['cut', 'dim', 'fadeToBlack', 'fadeToWhite', 'crossfade', 'slideLeft', 'pushUp', 'zoomIn', 'zoomOut', 'swipe', 'wipeLeft', 'wipeDown', 'iris', 'irisClose', 'blinds', 'mosaic', 'noise', 'clock', 'zoomBlur', 'glitch', 'flash', 'ripple', 'curtain', 'burn']),
    );
    for (const name of names) {
      const entry = TRANSITIONS[name];
      expect(entry.description.length, name).toBeGreaterThan(8);
      expect(['basic', 'flat', 'move', 'shader', 'cover']).toContain(entry.kind);
    }
    expect(() => transition('nope' as never)).toThrow(/no transition "nope"/);
  });

  it.each(names)('%s completes on a director without WebGL (a fade where it needs a shader)', async (name) => {
    const ctx = context({ type: RendererType.CANVAS });
    const seconds = await until(TRANSITIONS[name].create()(ctx));
    expect(made.shaders).toHaveLength(0);
    expect(seconds).toBeLessThan(3);
    clean(ctx);
  });

  it.each(names)('%s completes on WebGL, and in turbo', async (name) => {
    const ctx = context(webgl());
    const seconds = await until(transition(name)(ctx));
    expect(made.shaders.length).toBe(TRANSITIONS[name].kind === 'shader' ? 1 : 0);
    clean(ctx);
    const fast = context(webgl(), { speed: 0.25 });
    const turbo = await until(TRANSITIONS[name].create()(fast));
    expect(turbo).toBeLessThanOrEqual(seconds * 0.25 + 0.11);
    clean(fast);
  });

  it.each(names)('%s gives a plain fade under reduced motion, unless it is one already', async (name) => {
    setReducedMotion(true);
    const ctx = context(webgl());
    await until(TRANSITIONS[name].create()(ctx));
    expect(made.shaders).toHaveLength(0);
    clean(ctx);
  });

  it('passes the shared tuning on: duration, colour, shader parameters', async () => {
    const ctx = context(webgl());
    const seconds = await until(transition('flash', { duration: 0.3, color: 0xff0000 })(ctx));
    expect(seconds).toBeLessThan(0.45);
    expect(made.shaders[0]!.uniforms.color!.value).toEqual(new Float32Array([1, 0, 0]));
    made.shaders.length = 0;
    await until(transition('wipeLeft', { uniforms: { softness: 0.5 } })(context(webgl())));
    expect(made.shaders[0]!.uniforms.direction!.value).toEqual(new Float32Array([-1, 0]));
    expect(made.shaders[0]!.uniforms.softness!.value).toBe(0.5);
    expect(await until(transition('slideUp', { duration: 0.2 })(context()))).toBeLessThan(0.35);
  });
});

describe('transitions without a shader', () => {
  it('cut swaps at once; dim and fadeThrough swap behind the veil', async () => {
    const a = context();
    await cut()(a);
    clean(a);
    for (const make of [() => dim({ duration: 0.2, hold: 0 }), () => fadeThrough({ color: 0xffffff, in: 0.2, hold: 0, out: 0.2 })]) {
      const ctx = context();
      let alphaAtSwap = -1;
      ctx.duringSwap.push(() => (alphaAtSwap = ctx.overlay.children[0]!.alpha));
      const p = make()(ctx);
      await run(0.1);
      expect(ctx.swaps).toBe(0);
      await until(p);
      expect(alphaAtSwap).toBe(1);
      clean(ctx);
    }
    // The very first scene has nothing to fade from: it starts covered.
    const first = context({ type: RendererType.CANVAS }, { from: null });
    const p = fadeThrough({ in: 5, out: 0.1, hold: 0 })(first);
    await flush();
    expect(first.swaps).toBe(1);
    await until(p, 1);
  });

  it('crossfade fades a picture of the old screen over the live new one', async () => {
    const ctx = context();
    const p = crossfade({ duration: 0.4 })(ctx);
    await flush();
    expect(ctx.swaps).toBe(1);
    expect(ctx.content.visible).toBe(true); // the new scene is live under the picture
    const old = ctx.overlay.children[0]!;
    expect(old.alpha).toBe(1);
    await run(0.2);
    expect(old.alpha).toBeGreaterThan(0.2);
    expect(old.alpha).toBeLessThan(0.8);
    await until(p);
    clean(ctx);
  });

  it('slide brings the new screen in over the old one; push moves both', async () => {
    const ctx = context();
    const p = slide({ direction: 'left', duration: 0.4, ease: 'none' })(ctx);
    await flush();
    const layer = ctx.overlay.children[0]!;
    const [from, shade, to] = layer.children;
    expect(ctx.content.visible).toBe(false);
    expect([from!.x, to!.x]).toEqual([0, 800]);
    await run(0.2);
    expect(to!.x).toBeGreaterThan(300);
    expect(to!.x).toBeLessThan(500);
    expect(from!.x).toBe(0);
    expect(shade!.alpha).toBeGreaterThan(0.1);
    await until(p);
    clean(ctx);

    const down = context();
    const q = push({ direction: 'down', duration: 0.4, ease: 'none' })(down);
    await flush();
    const [a, b] = down.overlay.children[0]!.children;
    expect([a!.y, b!.y]).toEqual([0, -450]);
    await run(0.2);
    expect(a!.y - b!.y).toBeCloseTo(450, 3); // edge to edge all the way
    expect(a!.y).toBeGreaterThan(150);
    await until(q);
    clean(down);
  });

  it('zoomThrough scales the old screen past the viewer around the origin it is given', async () => {
    const ctx = context();
    const p = zoomThrough({ duration: 0.6, scale: 3, origin: { x: 0.25, y: 0.5 } })(ctx);
    await flush();
    const layer = ctx.overlay.children[0]!;
    const from = layer.children.at(-1)!; // the leaver is on top
    expect([from.x, from.y]).toEqual([200, 225]);
    const base = from.scale.x;
    await run(0.55);
    expect(from.scale.x / base).toBeGreaterThan(2);
    expect(from.alpha).toBeLessThan(0.4);
    await until(p);
    clean(ctx);
  });

  it('dips through black where the renderer cannot take a picture, and passes a failing swap on', async () => {
    const blind = context({ type: RendererType.CANVAS }, {
      snapshot() {
        throw new Error('no render textures here');
      },
    });
    for (const make of [() => crossfade(), () => slide(), () => zoomThrough(), () => shader('burn')]) {
      blind.swaps = 0;
      await until(make()(blind));
      expect(blind.swaps).toBe(1);
      expect(blind.overlay.children).toHaveLength(0);
      expect(blind.content.visible).toBe(true);
    }
    const broken = context();
    broken.duringSwap.push(() => {
      throw new Error('the scene failed to build');
    });
    await expect(until(push()(broken))).rejects.toThrow('the scene failed to build');
    expect(broken.overlay.children).toHaveLength(0);
    expect(broken.content.visible).toBe(true);
  });
});

describe('cover()', () => {
  it('sweeps the game-s art over the screen, swaps under it, and hands it back as it was found', async () => {
    const home = new Container();
    const art = new Container({ label: 'art' });
    art.position.set(12, 34);
    art.alpha = 0.5;
    art.visible = false;
    home.addChild(art);
    const ctx = context();
    let at = { x: NaN, y: NaN, scale: NaN };
    ctx.duringSwap.push(() => (at = { x: art.x, y: art.y, scale: art.scale.x }));
    const p = cover({ view: art, size: { width: 400, height: 400 }, from: 'left', in: 0.3, hold: 0.1, out: 0.3 })(ctx);
    await flush();
    // Scaled to hide an 800 × 450 screen (2 % over), parked just off the left edge.
    expect(art.scale.x).toBeCloseTo(2.04, 5);
    expect(art.x).toBeCloseTo(400 - (800 + 816) / 2, 3);
    expect(art.visible).toBe(true);
    expect(ctx.swaps).toBe(0);
    await run(0.32);
    expect(ctx.swaps).toBe(1);
    expect([at.x, at.y]).toEqual([400, 225]); // covering when the scenes swap
    await run(0.3);
    expect(art.x).toBeGreaterThan(400); // on its way out the other side
    await until(p);
    clean(ctx);
    expect(art.parent).toBe(home);
    expect([art.x, art.y, art.scale.x, art.alpha, art.visible]).toEqual([12, 34, 1, 0.5, false]);
  });

  it('builds a factory-s piece per transition and destroys it; the code-drawn panel covers any screen', async () => {
    const pieces: Container[] = [];
    const ctx = context();
    const panel = swipePanel({ color: 0x101010 });
    await until(
      cover({
        view: (c) => {
          const piece = panel(c);
          pieces.push(piece);
          return piece;
        },
        from: 'top',
        to: 'fade',
        in: 0.1,
        out: 0.1,
      })(ctx),
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]!.destroyed).toBe(true);
    clean(ctx);
  });

  it('runs a Spine curtain: close, swap behind it, open; faster in turbo', async () => {
    const order: string[] = [];
    const ends: Array<() => void> = [];
    const spine = Object.assign(new Container(), {
      play(name: string, options?: { loop?: boolean; speed?: number }) {
        order.push(`${name}@${options?.speed}`);
        return { finished: new Promise<string>((resolve) => ends.push(() => resolve('complete'))) };
      },
    });
    const ctx = context(webgl(), { speed: 0.5 });
    ctx.duringSwap.push(() => order.push('swap'));
    const p = spineCurtain({ spine, size: { width: 1920, height: 1080 }, hold: 0 })(ctx);
    await run(1);
    expect(order).toEqual(['close@2']);
    expect(spine.parent).not.toBeNull();
    ends[0]!();
    await flush();
    expect(order).toEqual(['close@2', 'swap', 'open@2']);
    ends[1]!();
    await until(p, 1);
    clean(ctx);
    expect(spine.destroyed).toBe(false); // the game's skeleton: kept for the next time
    expect(spine.parent).toBeNull();
  });

  it('goes on without a close that never ends, and without motion when asked', async () => {
    const never = Object.assign(new Container(), { play: () => ({ finished: new Promise<string>(() => undefined) }) });
    const ctx = context();
    const seconds = await until(spineCurtain({ spine: never, timeout: 1, hold: 0 })(ctx));
    expect(seconds).toBeGreaterThan(1.9); // both halves waited out
    expect(seconds).toBeLessThan(2.3);
    clean(ctx);

    setReducedMotion(true);
    const art = new Container();
    const calm = context();
    await until(cover({ view: art })(calm));
    expect(art.parent).toBeNull(); // never put on screen
    clean(calm);
  });
});
