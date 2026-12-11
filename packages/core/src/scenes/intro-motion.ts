// How an intro page arrives and leaves. The entrance keeps the classic beat whatever the move:
//
//   0.15s  the cards come in, staggered: `spin` (scale up from nothing, unwinding a turn: the
//          classic), `rise`, `drop`, `deal` (slide in from a side, one after another), `flip`,
//          `fade`, or `none`
//   0.85s  the extras and the logo drop in from above
//   1.50s  the prompt fades up: this is the READY moment, the second input starts to count
//
// More cards on screen push the later beats back (eight cards need longer than three), so the
// ready moment is derived from the entrance, never a constant beside it. The exit is a fade
// (0.34s) unless the game picks another move.
//
// A game with its own choreography passes a function: it gets the GSAP timeline and the pieces
// (cards, logo, extras, prompt…) and writes whatever it likes. Ready is then the timeline's
// `ready` label, or the number the function returns, or the end of the timeline.
//
// With reduced motion (the player's system setting) every move becomes a short fade on the same
// beat.

import type { Container } from 'pixi.js';
import { dropIn, fadeIn, fadeOut, type Fit } from './SceneContainer';
import type { IntroOrientation } from './intro-layout';

/** The pieces of an intro page, as a choreography gets them. */
export interface IntroParts {
  /** The cards on screen, in order (a paged layout: the current page). */
  cards: Container[];
  /** Every card, on screen or not. */
  allCards: Container[];
  /** The game's logo. It lives outside the intro (often in another layer) and stays after it. */
  logo: Container | null;
  /** Where the logo goes back to when the layout moved it for the intro (its parent's units). */
  logoHome: { x: number; y: number; scaleX: number; scaleY: number; rotation: number } | null;
  extras: Container[];
  title: Container | null;
  subtitle: Container | null;
  prompt: Container | null;
  checkbox: Container | null;
  /** The pager dots of a paged layout. */
  pager: Container | null;
}

export interface IntroMotionContext {
  fit: Fit;
  orientation: IntroOrientation;
  /** Design units as a distance `piece` can be moved by: the intro's own pieces move in screen
   *  pixels, the logo in the units of the layer it lives in. */
  distance(design: number, piece?: Container | null): number;
}

export type IntroEntrancePreset = 'spin' | 'rise' | 'drop' | 'deal' | 'flip' | 'fade' | 'none';

/** A preset with its timing changed. */
export interface IntroEntranceSpec {
  preset: IntroEntrancePreset;
  /** When the first card starts, seconds. Default 0.15. */
  at?: number;
  /** Seconds between cards. Default 0.12 (0.14 for `deal`). */
  stagger?: number;
  /** One card's move, seconds. Default 0.55 (0.5 for `deal` and `flip`, 0.4 for `fade`). */
  duration?: number;
  /** `deal`: the side the cards come from. Default `right`. */
  from?: 'left' | 'right';
  /** When the extras and the logo come in. Default 0.85, later when the cards take longer. */
  extrasAt?: number;
  /** When the prompt fades up and input starts to count. Default 1.5, later when the cards take longer. */
  promptAt?: number;
}

/**
 * Your own entrance. Add tweens to `tl` for the pieces; input counts from the `ready` label if
 * you add one, else from the number you return, else when the timeline ends.
 */
export type IntroEntranceFn = (tl: gsap.core.Timeline, parts: IntroParts, ctx: IntroMotionContext) => number | void;

export type IntroEntrance = IntroEntrancePreset | IntroEntranceSpec | IntroEntranceFn;

export type IntroExitPreset = 'fade' | 'rise' | 'drop' | 'spin' | 'deal' | 'flip' | 'none';

export interface IntroExitSpec {
  preset: IntroExitPreset;
  /** Seconds between cards. Default 0.05. */
  stagger?: number;
  /** One card's move, seconds. Default 0.34. */
  duration?: number;
  /** `deal`: the side the cards leave by. Default `left`. */
  to?: 'left' | 'right';
}

/** Your own exit: animate the pieces away on `tl` (the logo stays, it belongs to the game). */
export type IntroExitFn = (tl: gsap.core.Timeline, parts: IntroParts, ctx: IntroMotionContext) => void;

export type IntroExit = IntroExitPreset | IntroExitSpec | IntroExitFn;

const ENTRANCES: readonly IntroEntrancePreset[] = ['spin', 'rise', 'drop', 'deal', 'flip', 'fade', 'none'];
const EXITS: readonly IntroExitPreset[] = ['fade', 'rise', 'drop', 'spin', 'deal', 'flip', 'none'];

/** How long a preset's card takes, and how far apart the cards start. */
const CARD_TIMING: Record<IntroEntrancePreset, { duration: number; stagger: number }> = {
  spin: { duration: 0.55, stagger: 0.12 },
  rise: { duration: 0.55, stagger: 0.12 },
  drop: { duration: 0.55, stagger: 0.12 },
  deal: { duration: 0.5, stagger: 0.14 },
  flip: { duration: 0.5, stagger: 0.12 },
  fade: { duration: 0.4, stagger: 0.12 },
  none: { duration: 0, stagger: 0 },
};

/** A `none` entrance is ready this soon: long enough that the click which closed the loader does not also skip the page. */
const SETTLE = 0.3;
const ms = (t: number): number => Math.round(t * 1000) / 1000;

export interface IntroEntranceTimes {
  /** When the first card starts. */
  cards: number;
  stagger: number;
  duration: number;
  /** When the extras and the logo come in. */
  extras: number;
  /** When the prompt fades up: input counts from here. */
  ready: number;
}

/**
 * The beats of a preset entrance for `count` cards on screen. Up to three cards it is the classic
 * 0.15 / 0.85 / 1.5; more cards finish later and push the extras and the prompt back with them.
 */
export function introEntranceTimes(entrance: IntroEntrancePreset | IntroEntranceSpec = 'spin', count = 3): IntroEntranceTimes {
  const spec: IntroEntranceSpec = typeof entrance === 'string' ? { preset: entrance } : entrance;
  const timing = CARD_TIMING[spec.preset];
  if (!timing) throw new Error(`IntroScene: unknown entrance "${String(spec.preset)}" (presets: ${ENTRANCES.join(', ')})`);
  if (spec.preset === 'none') return { cards: 0, stagger: 0, duration: 0, extras: 0, ready: spec.promptAt ?? SETTLE };
  const cards = spec.at ?? 0.15;
  const stagger = spec.stagger ?? timing.stagger;
  const duration = spec.duration ?? timing.duration;
  const lastLands = cards + Math.max(0, count - 1) * stagger + duration;
  const extras = spec.extrasAt ?? Math.max(0.85, ms(lastLands - 0.1));
  const ready = spec.promptAt ?? Math.max(1.5, ms(extras + 0.65));
  return { cards, stagger, duration, extras, ready };
}

type CardMove = (tl: gsap.core.Timeline, card: Container, at: number, duration: number, ctx: IntroMotionContext, side: 1 | -1) => void;

// Each move ends on the card as the layout left it (its place, scale, turn and alpha), so a fan
// keeps its angles and a dimmed card stays dimmed.
const ENTER: Record<Exclude<IntroEntrancePreset, 'none'>, CardMove> = {
  // The classic `popIn`: scale up from nothing with a back-out while unwinding a turn.
  spin(tl, card, at, duration) {
    const { rotation, alpha } = card;
    tl.fromTo(card.scale, { x: 0, y: 0 }, { x: card.scale.x, y: card.scale.y, duration, ease: 'back.out(1.7)' }, at);
    tl.fromTo(card, { rotation: rotation - 0.55, alpha: 0 }, { rotation, alpha, duration, ease: 'back.out(1.7)', immediateRender: true }, at);
  },
  rise(tl, card, at, duration, ctx) {
    tl.fromTo(card, { y: card.y + ctx.distance(160, card), alpha: 0 }, { y: card.y, alpha: card.alpha, duration, ease: 'back.out(1.4)' }, at);
  },
  drop(tl, card, at, duration, ctx) {
    tl.fromTo(card, { y: card.y - ctx.distance(260, card), alpha: 0 }, { y: card.y, alpha: card.alpha, duration, ease: 'back.out(1.4)' }, at);
  },
  // From beyond the screen's edge, a little turned, straightening as it lands.
  deal(tl, card, at, duration, ctx, side) {
    tl.fromTo(card, { x: card.x + side * ctx.fit.width, rotation: card.rotation + side * 0.3, alpha: 0 }, { x: card.x, rotation: card.rotation, alpha: card.alpha, duration, ease: 'power3.out' }, at);
  },
  // Turning over on its upright axis: the width opens from an edge-on card.
  flip(tl, card, at, duration) {
    tl.fromTo(card.scale, { x: 0 }, { x: card.scale.x, duration, ease: 'back.out(1.6)' }, at);
    tl.fromTo(card, { alpha: 0 }, { alpha: card.alpha, duration: duration * 0.4, ease: 'none' }, at);
  },
  fade(tl, card, at, duration) {
    tl.fromTo(card, { alpha: 0 }, { alpha: card.alpha, duration, ease: 'none' }, at);
  },
};

const some = <T>(xs: Array<T | null>): T[] => xs.filter((x): x is T => !!x);

/**
 * Build the entrance on `tl` and return the READY time: the second from which a click (or
 * Space / Enter) continues. With `reduced` every move is a short fade on the same beat.
 */
export function playIntroEntrance(tl: gsap.core.Timeline, parts: IntroParts, ctx: IntroMotionContext, entrance: IntroEntrance = 'spin', reduced = false): number {
  const tail = some([parts.prompt, parts.checkbox, parts.pager]);
  if (typeof entrance === 'function' && !reduced) {
    const told = entrance(tl, parts, ctx);
    const label: unknown = tl.labels.ready;
    const ready = typeof label === 'number' ? label : typeof told === 'number' ? told : tl.duration();
    // A timeline that never ends (a looping tween in it) must not mean a page that never continues.
    return Number.isFinite(ready) && ready >= 0 && ready < 600 ? ready : 0;
  }
  // Reduced motion replaces a custom choreography too: its beat is the classic one.
  const spec: IntroEntranceSpec = typeof entrance === 'function' ? { preset: 'spin' } : typeof entrance === 'string' ? { preset: entrance } : entrance;
  const t = introEntranceTimes(spec, parts.cards.length);
  if (spec.preset === 'none') return t.ready;

  if (reduced) {
    parts.cards.forEach((card, i) => tl.fromTo(card, { alpha: 0 }, { alpha: card.alpha, duration: 0.25, ease: 'none' }, t.cards + i * t.stagger));
    const second = some([...parts.extras, parts.logo]);
    if (second.length) fadeIn(tl, second, { at: t.extras, duration: 0.25 });
    if (tail.length) fadeIn(tl, tail, { at: t.ready, duration: 0.25 });
    return t.ready;
  }

  const move = ENTER[spec.preset];
  const side = spec.from === 'left' ? -1 : 1;
  parts.cards.forEach((card, i) => move(tl, card, t.cards + i * t.stagger, t.duration, ctx, side));
  if (spec.preset === 'fade') {
    const second = some([...parts.extras, parts.logo]);
    if (second.length) fadeIn(tl, second, { at: t.extras, duration: 0.4 });
  } else {
    if (parts.extras.length) dropIn(tl, parts.extras, { at: t.extras, distance: ctx.distance(260) });
    // The logo lives in another layer (often a SmartContainer): the same drop in its units.
    if (parts.logo) dropIn(tl, parts.logo, { at: t.extras, distance: ctx.distance(260, parts.logo) });
  }
  if (tail.length) fadeIn(tl, tail, { at: t.ready });
  return t.ready;
}

type CardLeave = (tl: gsap.core.Timeline, card: Container, at: number, duration: number, ctx: IntroMotionContext, side: 1 | -1) => void;

const LEAVE: Record<Exclude<IntroExitPreset, 'fade' | 'none'>, CardLeave> = {
  rise(tl, card, at, duration, ctx) {
    tl.to(card, { y: card.y - ctx.distance(140, card), alpha: 0, duration, ease: 'power2.in' }, at);
  },
  drop(tl, card, at, duration, ctx) {
    tl.to(card, { y: card.y + ctx.distance(180, card), alpha: 0, duration, ease: 'power2.in' }, at);
  },
  // The entrance played backwards: winding up a turn while shrinking to nothing.
  spin(tl, card, at, duration) {
    tl.to(card.scale, { x: 0, y: 0, duration, ease: 'back.in(1.7)' }, at);
    tl.to(card, { rotation: card.rotation + 0.55, alpha: 0, duration, ease: 'power2.in' }, at);
  },
  deal(tl, card, at, duration, ctx, side) {
    tl.to(card, { x: card.x + side * ctx.fit.width, rotation: card.rotation + side * 0.3, alpha: 0, duration, ease: 'power3.in' }, at);
  },
  flip(tl, card, at, duration) {
    tl.to(card.scale, { x: 0, duration, ease: 'power2.in' }, at);
    tl.to(card, { alpha: 0, duration, ease: 'power2.in' }, at);
  },
};

/**
 * Build the exit on `tl` (the timeline `morph()` plays): everything the intro owns goes, the logo
 * stays: it only travels back to where the game had it when the layout moved it for the intro.
 */
export function playIntroExit(tl: gsap.core.Timeline, parts: IntroParts, ctx: IntroMotionContext, exit: IntroExit = 'fade', reduced = false): void {
  if (typeof exit === 'function' && !reduced) {
    exit(tl, parts, ctx);
    return;
  }
  const spec: IntroExitSpec = typeof exit === 'function' ? { preset: 'fade' } : typeof exit === 'string' ? { preset: exit } : exit;
  if (!EXITS.includes(spec.preset)) throw new Error(`IntroScene: unknown exit "${String(spec.preset)}" (presets: ${EXITS.join(', ')})`);
  const rest = some([...parts.extras, parts.title, parts.subtitle, parts.prompt, parts.checkbox, parts.pager]);
  const home = parts.logoHome;
  const logo = parts.logo;

  if (spec.preset === 'none') {
    const all = [...parts.allCards, ...rest];
    if (all.length) tl.set(all, { alpha: 0 }, 0);
    if (logo && home) {
      tl.set(logo, { x: home.x, y: home.y, rotation: home.rotation }, 0);
      tl.set(logo.scale, { x: home.scaleX, y: home.scaleY }, 0);
    }
    return;
  }
  if (spec.preset === 'fade' || reduced) {
    // The classic exit: one fade for everything the intro owns.
    const all = [...parts.allCards, ...rest];
    if (all.length) fadeOut(tl, all, reduced ? { duration: 0.2 } : {});
  } else {
    const leave = LEAVE[spec.preset];
    const side = spec.to === 'right' ? 1 : -1;
    parts.cards.forEach((card, i) => leave(tl, card, i * (spec.stagger ?? 0.05), spec.duration ?? 0.34, ctx, side));
    // The cards of other pages are not on screen, but they leave with the rest all the same.
    const others = [...parts.allCards.filter((c) => !parts.cards.includes(c)), ...rest];
    if (others.length) fadeOut(tl, others);
  }
  if (logo && home) {
    const duration = reduced ? 0.2 : 0.45;
    tl.to(logo, { x: home.x, y: home.y, rotation: home.rotation, duration, ease: 'power2.inOut' }, 0);
    tl.to(logo.scale, { x: home.scaleX, y: home.scaleY, duration, ease: 'power2.inOut' }, 0);
  }
}

/** The player asked the system for less motion (`prefers-reduced-motion: reduce`). */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
