// The built-in transitions. Each one decides when `ctx.swap()` happens:
//
//   cut()      swap at once
//   dim()      fade a veil in, swap behind it, fade it out (partial alpha = a dim, 1 = to black)
//   shader()   snapshot the old screen, swap, snapshot the new one, blend the two on the GPU
//   morph()    keep the background: animate objects away, swap, animate the new ones in (timelines)
//
// The ones that move whole screens without a shader (crossfade, slide, push, zoom) are in
// ./transition-moves, the one that covers the screen with the game's own art or a Spine curtain
// in ./transition-cover, and the list of everything by name in ./transition-registry.
//
// Durations are in seconds at normal speed and are multiplied by `ctx.speed` (turbo, slam-stop).

import { Geometry, GlProgram, Mesh, RendererType, Shader, type Container, type Renderer } from 'pixi.js';
import { tweens, type Timeline } from '../motion/clock';
import { SHADER_PRESETS, SHADER_UNIFORMS, TRANSITION_VERTEX, transitionFragment, uniformType, type ShaderPreset, type TransitionUniforms } from './shaders';
import { playTimeline, throughVeil, tween } from './transition-kit';
import { crossfade, reducedMotion } from './transition-moves';
import type { Transition, TransitionContext } from './types';

/** Swap at once. */
export function cut(): Transition {
  return (ctx) => ctx.swap();
}

export interface DimOptions {
  /** Veil colour. Default black. */
  color?: number;
  /** How dark the veil gets (1 = fully covered). Default 1. */
  alpha?: number;
  /** Seconds for each half (in and out). Default 0.35. */
  duration?: number;
  /** Seconds to stay dark after the swap. Default 0.1. */
  hold?: number;
}

/** Fade a veil over the screen, swap behind it, fade it away. The first scene fades in from it. */
export function dim(opts: DimOptions = {}): Transition {
  const duration = opts.duration ?? 0.35;
  return (ctx) => throughVeil(ctx, { color: opts.color ?? 0x000000, alpha: opts.alpha ?? 1, in: duration, hold: opts.hold ?? 0.1, out: duration });
}

export interface ShaderTransitionOptions {
  /** Seconds. Default 0.9. */
  duration?: number;
  /** The ease of `progress`, by name. Default `power1.inOut`. */
  ease?: string;
  /** Parameters of the preset (see `SHADER_UNIFORMS`), or of your own body: they win over the defaults. */
  uniforms?: TransitionUniforms;
  /** What runs where the shader cannot: another renderer, a body that does not compile, reduced
   *  motion. Default `crossfade()`, at most 0.5 s. */
  fallback?: Transition;
}

export type ShaderSource = ShaderPreset | { glsl: string; uniforms?: TransitionUniforms };

function quad(width: number, height: number): Geometry {
  return new Geometry({
    attributes: {
      aPosition: [0, 0, width, 0, width, height, 0, height],
      aUV: [0, 0, 1, 0, 1, 1, 0, 1],
    },
    indexBuffer: [0, 1, 2, 0, 2, 3],
  });
}

/** What a test compile said about each fragment, per GL context: a body that fails is checked once. */
const compiled = /* @__PURE__ */ new WeakMap<object, Map<string, boolean>>();

/** The handful of WebGL calls a test compile makes. */
type CompileGl = Pick<WebGLRenderingContext, 'createShader' | 'shaderSource' | 'compileShader' | 'getShaderParameter' | 'getShaderInfoLog' | 'deleteShader' | 'isContextLost' | 'FRAGMENT_SHADER' | 'COMPILE_STATUS'>;

/**
 * Whether `renderer` can run a shader transition with this fragment: it is pixi's WebGL renderer
 * and the fragment compiles on its context. The fragment is compiled once (as pixi will compile
 * it, with its precision line and its WebGL1 defines) and the answer is remembered, so a body
 * with a mistake in it costs one failed compile and then falls back for good instead of showing
 * an empty screen for the length of the transition.
 */
export function shaderCompiles(renderer: Pick<Renderer, 'type'>, fragment: string): boolean {
  if (renderer.type !== RendererType.WEBGL) return false;
  const gl = (renderer as { gl?: CompileGl | null }).gl;
  if (!gl || typeof gl.createShader !== 'function') return false;
  // A lost context compiles nothing, and says nothing about the shader: do not remember it.
  if (gl.isContextLost?.()) return false;
  let known = compiled.get(gl);
  if (!known) compiled.set(gl, (known = new Map()));
  let ok = known.get(fragment);
  if (ok === undefined) {
    ok = false;
    try {
      const source = GlProgram.from({ vertex: TRANSITION_VERTEX, fragment }).fragment ?? fragment;
      const handle = gl.createShader(gl.FRAGMENT_SHADER);
      if (handle) {
        gl.shaderSource(handle, source);
        gl.compileShader(handle);
        ok = !!gl.getShaderParameter(handle, gl.COMPILE_STATUS);
        if (!ok) console.warn(`[scenes] a shader transition does not compile here; using the fallback.\n${gl.getShaderInfoLog(handle) ?? ''}`);
        gl.deleteShader(handle);
      }
    } catch {
      ok = false;
    }
    known.set(fragment, ok);
  }
  return ok;
}

/**
 * Blend the old screen into the new one with a fragment shader: a preset (`SHADER_PRESETS`: fades,
 * wipes, irises, blinds, mosaics, burns, glitches…) or your own `vec4 transition(vec2 uv)` body.
 * A preset's parameters are in `SHADER_UNIFORMS`; `uniforms` changes them for this use. Both
 * screens are snapshots (the director's underlay included), so what moves underneath freezes for
 * the duration.
 *
 * It needs WebGL (1 or 2). On another renderer, with a body that does not compile, and for a
 * player who asked for reduced motion, the `fallback` runs instead: a plain `crossfade()`.
 */
export function shader(source: ShaderSource, opts: ShaderTransitionOptions = {}): Transition {
  const body = typeof source === 'string' ? SHADER_PRESETS[source] : source.glsl;
  if (!body) throw new Error(`shader(): unknown preset "${String(source)}" (presets: ${Object.keys(SHADER_PRESETS).join(', ')})`);
  const extra: TransitionUniforms = { ...(typeof source === 'string' ? SHADER_UNIFORMS[source] : source.uniforms), ...opts.uniforms };
  const fragment = transitionFragment(body, extra);
  const fallback = opts.fallback ?? crossfade({ duration: Math.min(opts.duration ?? 0.9, 0.5) });
  return async (ctx) => {
    if (reducedMotion() || !shaderCompiles(ctx.app.renderer, fragment)) return fallback(ctx);
    const from = ctx.snapshot();
    await ctx.swap();
    const to = ctx.snapshot();
    const uniforms: Record<string, { value: number | Float32Array; type: string }> = {
      progress: { value: 0, type: 'f32' },
      ratio: { value: ctx.width / Math.max(1, ctx.height), type: 'f32' },
    };
    for (const [name, v] of Object.entries(extra)) uniforms[name] = typeof v === 'number' ? { value: v, type: 'f32' } : { value: new Float32Array(v), type: `${uniformType(v)}<f32>` };
    const program = Shader.from({
      gl: { vertex: TRANSITION_VERTEX, fragment },
      resources: { uFrom: from.source, uTo: to.source, transition: uniforms },
    });
    const geometry = quad(ctx.width, ctx.height);
    const mesh = new Mesh({ geometry, shader: program });
    mesh.eventMode = 'static';
    ctx.overlay.addChild(mesh);
    // The quad covers the screen: skip drawing the live scenes underneath while it runs.
    ctx.content.visible = false;
    try {
      const live = (program.resources as { transition: { uniforms: { progress: number } } }).transition.uniforms;
      await tween(live, { progress: 1, duration: (opts.duration ?? 0.9) * ctx.speed, ease: opts.ease ?? 'power1.inOut' });
    } finally {
      ctx.content.visible = true;
      mesh.destroy();
      geometry.destroy();
      program.destroy();
      from.destroy(true);
      to.destroy(true);
    }
  };
}

type Targets = Container | Container[];
type Animate = Targets | ((tl: Timeline) => void);

export interface MorphOptions {
  /** What leaves: display objects (default animation) or your own timeline builder. Default:
   *  the outgoing scene's `outro`, else every child of its view. Ignored for in-scene changes. */
  out?: Animate;
  /** What arrives, likewise. Default: the incoming scene's `intro`, else every child of its view. */
  in?: Animate;
  /** Seconds per object for the default animations. Default 0.4. */
  duration?: number;
  /** Seconds between objects. Default 0.07. */
  stagger?: number;
  /** Pixels the default animations travel. Default 48. */
  distance?: number;
}

const list = (t: Targets): Container[] => (Array.isArray(t) ? t : [t]);

/**
 * Keep the background: animate objects away on a timeline, swap, then animate the new ones
 * in. Leavers get their alpha and position back after the swap (the swap decides what shows).
 */
export function morph(opts: MorphOptions = {}): Transition {
  return async (ctx: TransitionContext) => {
    const duration = opts.duration ?? 0.4;
    const stagger = opts.stagger ?? 0.07;
    const distance = opts.distance ?? 48;
    const sceneChange = ctx.from !== ctx.to;

    const out = tweens.timeline({ paused: true });
    const restore: Array<() => void> = [];
    const leave = (targets: Container[]): void => {
      for (const t of targets) {
        const { alpha, x, y } = t;
        restore.push(() => {
          if (t.destroyed) return;
          t.alpha = alpha;
          t.position.set(x, y);
        });
      }
      out.to(targets, { alpha: 0, y: `-=${distance}`, duration, stagger, ease: 'power2.in' });
    };
    if (typeof opts.out === 'function') opts.out(out);
    else if (opts.out) leave(list(opts.out));
    else if (sceneChange && ctx.from) {
      if (ctx.from.outro) ctx.from.outro(out);
      else leave([...ctx.from.view.children] as Container[]);
    }
    await playTimeline(out, ctx.speed);

    await ctx.swap();
    for (const r of restore) r();

    const inn = tweens.timeline({ paused: true });
    const arrive = (targets: Container[]): void => {
      inn.from(targets, { alpha: 0, y: `-=${distance}`, duration: duration * 1.25, stagger, ease: 'back.out(1.6)' });
    };
    if (typeof opts.in === 'function') opts.in(inn);
    else if (opts.in) arrive(list(opts.in));
    else if (sceneChange && ctx.to) {
      if (ctx.to.intro) ctx.to.intro(inn);
      else arrive([...ctx.to.view.children] as Container[]);
    }
    await playTimeline(inn, ctx.speed);
  };
}
