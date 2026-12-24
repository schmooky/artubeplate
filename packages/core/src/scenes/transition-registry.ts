// Every transition of the kit by name, with one line about each: what a gallery page lists, what
// a game's config can name, what a designer picks from.
//
//   for (const [name, entry] of Object.entries(TRANSITIONS)) addButton(name, entry.description, () => director.go(next, { transition: entry.create() }));
//   await director.go('bonus', { transition: transition('burn', { duration: 1.2 }) });
//
// An entry builds its transition with the kit's defaults; `create(tuning)` changes the few things
// most of them share (the duration, the ease, a colour, a shader's parameters). For anything
// else call the factory itself: `slide({ direction: 'up', shade: 0 })`, `shader('clock', …)`,
// `cover({ view: myArt })`.
//
// The table is built by one function call marked pure, so a game that never names it does not
// ship it (nor the shaders it points at).

import { cover, swipePanel } from './transition-cover';
import { crossfade, fadeThrough, push, slide, zoomThrough, type MoveDirection } from './transition-moves';
import { SHADER_INFO, rgb, type ShaderPreset, type TransitionUniforms } from './shaders';
import { cut, dim, morph, shader } from './transitions';
import type { Transition } from './types';

/** What `create` can change on any entry. A field an entry has no use for is ignored. */
export interface TransitionTuning {
  /** Seconds at normal speed (for a transition with two halves: each half). */
  duration?: number;
  /** The ease, by name (`'power2.inOut'`, see @artubeplate/core/motion). */
  ease?: string;
  /** The colour of the transitions that have one: a fade through a colour, a flash, the iris, the curtain, the fire, the swipe panel. */
  color?: number;
  /** Parameters of a shader transition (see `SHADER_UNIFORMS`). */
  uniforms?: TransitionUniforms;
}

export interface TransitionEntry {
  /** One line for a gallery. */
  readonly description: string;
  /**
   * How it is made: `basic` needs nothing, `move` animates two snapshots (any renderer), `shader`
   * blends them on the GPU (WebGL; a fade elsewhere), `cover` hides the swap behind a display object.
   */
  readonly kind: 'basic' | 'move' | 'shader' | 'cover';
  /** Build the transition. */
  create(tuning?: TransitionTuning): Transition;
}

/** An entry for a shader preset: its own description unless another is given, parameters on top of the preset's defaults. */
function gpu(preset: ShaderPreset, opts: { description?: string; uniforms?: TransitionUniforms; duration?: number; colorAs?: string } = {}): TransitionEntry {
  return {
    kind: 'shader',
    description: opts.description ?? SHADER_INFO[preset],
    create: (t = {}) =>
      shader(preset, {
        duration: t.duration ?? opts.duration, ease: t.ease,
        uniforms: { ...opts.uniforms, ...(opts.colorAs && t.color !== undefined ? { [opts.colorAs]: rgb(t.color) } : {}), ...t.uniforms },
      }),
  };
}

function moved(description: string, make: (t: TransitionTuning) => Transition): TransitionEntry {
  return { kind: 'move', description, create: (t = {}) => make(t) };
}

const slid = (direction: MoveDirection, from: string): TransitionEntry => moved(`The new screen slides in from the ${from}, over the old one.`, (t) => slide({ direction, duration: t.duration, ease: t.ease }));
const pushed = (direction: MoveDirection, from: string): TransitionEntry => moved(`The new screen pushes the old one off, coming from the ${from}.`, (t) => push({ direction, duration: t.duration, ease: t.ease }));

function build() {
  return {
    // ── basic ───────────────────────────────────────────────────────────────
    cut: { kind: 'basic', description: 'An instant switch.', create: () => cut() },
    dim: { kind: 'basic', description: 'A dark veil dips over the screen; the swap happens behind it.', create: (t = {}) => dim({ alpha: 0.85, duration: t.duration, color: t.color }) },
    fadeToBlack: { kind: 'basic', description: 'Out to black, in from black.', create: (t = {}) => fadeThrough({ color: t.color ?? 0x000000, in: t.duration, out: t.duration }) },
    fadeToWhite: { kind: 'basic', description: 'Out to white, in from white.', create: (t = {}) => fadeThrough({ color: t.color ?? 0xffffff, in: t.duration, out: t.duration }) },
    morph: { kind: 'basic', description: 'The background stays: the old objects animate away, the new ones in.', create: (t = {}) => morph({ duration: t.duration }) },
    // ── moves (two snapshots, any renderer) ─────────────────────────────────
    crossfade: moved('The old screen fades into the new one (no shader: the fallback of all the others).', (t) => crossfade({ duration: t.duration, ease: t.ease })),
    slideLeft: slid('left', 'right'),
    slideRight: slid('right', 'left'),
    slideUp: slid('up', 'bottom'),
    slideDown: slid('down', 'top'),
    pushLeft: pushed('left', 'right'),
    pushRight: pushed('right', 'left'),
    pushUp: pushed('up', 'bottom'),
    pushDown: pushed('down', 'top'),
    zoomIn: moved('Fly through: the old screen rushes at the viewer and fades, the new one settles behind it.', (t) => zoomThrough({ direction: 'in', duration: t.duration, color: t.color })),
    zoomOut: moved('Pull back: the old screen falls away into the distance, the new one lands from the front.', (t) => zoomThrough({ direction: 'out', duration: t.duration, color: t.color })),
    // ── a display object covers the swap ────────────────────────────────────
    swipe: {
      kind: 'cover',
      description: 'A slanted panel sweeps across; the swap happens under it. Give `cover()` your own art or a Spine curtain.',
      create: (t = {}) => cover({ view: swipePanel({ color: t.color }), from: 'left', in: t.duration, out: t.duration }),
    },
    swipeDown: {
      kind: 'cover',
      description: 'A panel drops over the screen and leaves through the floor.',
      create: (t = {}) => cover({ view: swipePanel({ slant: 0, color: t.color }), from: 'top', in: t.duration, out: t.duration }),
    },
    // ── shaders: fades and dissolves ────────────────────────────────────────
    fade: gpu('fade'),
    dissolve: gpu('dissolve'),
    noise: gpu('noise'),
    burn: gpu('burn', { colorAs: 'color', duration: 1.2 }),
    // ── shaders: wipes ──────────────────────────────────────────────────────
    wipe: gpu('wipe'),
    wipeRight: gpu('directional', { description: 'A straight soft wipe, left to right.', uniforms: { direction: [1, 0] } }),
    wipeLeft: gpu('directional', { description: 'A straight soft wipe, right to left.', uniforms: { direction: [-1, 0] } }),
    wipeDown: gpu('directional', { description: 'A straight soft wipe, top to bottom.', uniforms: { direction: [0, 1] } }),
    wipeUp: gpu('directional', { description: 'A straight soft wipe, bottom to top.', uniforms: { direction: [0, -1] } }),
    wipeDiagonal: gpu('directional', { description: 'A soft wipe from the top-left corner to the bottom-right.', uniforms: { direction: [1, 1], softness: 0.12 } }),
    barn: gpu('barn'),
    barnVertical: gpu('barn', { description: 'Barn doors opening up and down from the middle.', uniforms: { vertical: 1 } }),
    blinds: gpu('blinds'),
    blindsVertical: gpu('blinds', { description: 'Vertical blinds turning over one after another.', uniforms: { vertical: 1, count: 12 } }),
    clock: gpu('clock'),
    clockReverse: gpu('clock', { description: 'A clock hand sweeps the new screen in, anticlockwise.', uniforms: { clockwise: -1 } }),
    wind: gpu('wind'),
    // ── shaders: shapes ─────────────────────────────────────────────────────
    iris: gpu('iris'),
    circle: gpu('circle'),
    irisClose: gpu('irisClose', { colorAs: 'color', duration: 1.1 }),
    diamond: gpu('diamond'),
    burst: gpu('burst'),
    halftone: gpu('halftone'),
    squares: gpu('squares'),
    peel: gpu('peel'),
    // ── shaders: through a colour ───────────────────────────────────────────
    flash: gpu('flash', { colorAs: 'color', duration: 0.7 }),
    curtain: gpu('curtain', { colorAs: 'color', duration: 1.4 }),
    // ── shaders: distortions ────────────────────────────────────────────────
    pixelate: gpu('pixelate'),
    mosaic: gpu('mosaic'),
    zoomBlur: gpu('zoomBlur', { duration: 0.8 }),
    glitch: gpu('glitch', { duration: 0.7 }),
    ripple: gpu('ripple', { duration: 1.1 }),
    swirl: gpu('swirl', { duration: 1.1 }),
  } satisfies Record<string, TransitionEntry>;
}

/**
 * Every transition by name: `TRANSITIONS.burn.create()`, `TRANSITIONS.slideUp.description`.
 * Enumerate it for a gallery; each entry runs on any renderer (a shader entry fades where it
 * cannot compile) and gives a plain fade to a player who asked for reduced motion.
 */
export const TRANSITIONS = /* @__PURE__ */ build();

export type TransitionName = keyof typeof TRANSITIONS;

/** The names, in the table's order. */
export function transitionNames(): TransitionName[] {
  return Object.keys(TRANSITIONS) as TransitionName[];
}

/** A transition by name: `transition('irisClose', { color: 0x1b0d2a })`. */
export function transition(name: TransitionName, tuning: TransitionTuning = {}): Transition {
  const entry: TransitionEntry | undefined = TRANSITIONS[name];
  if (!entry) throw new Error(`transition(): no transition "${String(name)}" (there are: ${Object.keys(TRANSITIONS).join(', ')})`);
  return entry.create(tuning);
}
