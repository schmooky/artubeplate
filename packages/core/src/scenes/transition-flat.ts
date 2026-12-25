// Flat transitions: hard rectangles close over the screen, the scenes swap behind them, and they
// open again. No snapshot, no shader, no fade: square blocks in one colour with a thin accent on
// the moving edges.
//
//   panelWipe()   one panel crosses the screen and keeps going
//   bars()        stacked bars shoot in from the sides one after another, and on out
//   shutter()     upright slats widen until they touch, then thin away
//   seam()        two panels meet on a line and part again
//   plate()       a framed plate grows from a point and folds flat
//   aperture()    four panels close a square window on a point and open one again
//   grid()        squares fill the screen in an order (rows, columns, diagonal, out from a point)
//   band()        the screen shuts on a coloured band with a line of text running along it
//
//   await director.go('bonus', { transition: seam({ message: '3 {scatter} FREE SPINS' }) });
//   await director.go('bonus', { transition: grid({ order: 'point', origin: { x: 0.3, y: 0.4 } }) });
//
// Every one takes a `message`: a line of type shown while the screen is covered, with the game's
// symbols inside it (./transition-message). The cover closes in about a quarter of a second,
// stays as long as the message takes to read (not at all without one) and opens as fast.
//
// SPEED AND SKIPPING. Every duration is multiplied by `ctx.speed`. A tap on the covered screen,
// or an abort of `signal`, ends what is left at once: the cover closes, the swap is made, and
// the cover is gone. REDUCED MOTION gets a cut, and with a message a still plate that holds it.
//
// The blocks are pixi-silk rectangles (plain pixi ones on the Canvas renderer and on WebGL1).

import { Container, Graphics, Rectangle, RendererType } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens, type Timeline } from '../motion/clock';
import { buildMessage, messageHold, toMessage, type BuiltMessage, type TransitionMessage } from './transition-message';
import { reducedMotion, type MoveDirection } from './transition-moves';
import type { Transition, TransitionContext } from './types';
import { rendererKindOf } from '../pixi/renderer';

export const FLAT_COLOR = 0x0b0d11;
export const FLAT_ACCENT = 0xdcfa43;

export interface FlatOptions {
  /** The blocks' colour. Default near black (0x0b0d11). */
  color?: number;
  /** The colour of the thin bars on the moving edges. Default lime (0xdcfa43). */
  accent?: number;
  /** How thick those bars are, in pixels. 0 for none. Default 0.8 % of the screen's shorter side, at least 3. */
  edge?: number;
  /** Seconds to close and to open. */
  in?: number;
  out?: number;
  /** Seconds the screen stays covered. Default: what the message takes to read, 0 without one. */
  hold?: number;
  /** The eases of the way in and the way out, by name. */
  easeIn?: string;
  easeOut?: string;
  /** A line of type shown while the screen is covered: a string, or a string with its inlines and its look. */
  message?: string | TransitionMessage;
  /** A tap on the covered screen ends the transition at once. Default true. */
  tapToSkip?: boolean;
  /** Abort it to end the transition at once (a skip button, a slam). */
  signal?: AbortSignal;
}

interface Pace {
  in: number;
  out: number;
  easeIn: string;
  easeOut: string;
}

/** What a flat transition draws with. */
interface FlatStage {
  readonly ctx: TransitionContext;
  readonly width: number;
  readonly height: number;
  readonly color: number;
  readonly accent: number;
  /** The accent bars' thickness (0: draw none). */
  readonly edge: number;
  readonly in: number;
  readonly out: number;
  readonly easeIn: string;
  readonly easeOut: string;
  /** Under the blocks: an accent bar put here is hidden once a block lies over it. */
  readonly under: Container;
  readonly panels: Container;
  /** A rectangle in the blocks' colour with its top-left at its origin, drawn `BLEED` pixels over on every side. */
  block(width: number, height: number): Container;
  /** An accent bar: a rectangle of exactly this size in the accent colour (or another). */
  bar(width: number, height: number, color?: number): Container;
  /** The message, for a transition that draws it itself. */
  readonly message: TransitionMessage | null;
  /** Seconds the cover stays, at normal speed. */
  readonly hold: number;
  /** Something to free at the end, whatever happened. */
  onEnd(fn: () => void): void;
}

/** Put the closing on `close`, and give back what puts the opening on its timeline (asked for once the screen is covered). */
type FlatBuild = (stage: FlatStage, close: Timeline) => (open: Timeline) => void;

const VECTORS: Record<MoveDirection, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/**
 * How far a block is drawn past its size, on every side. An edge is anti-aliased, so two blocks
 * that only touch, or a block that ends on the screen's edge, would let a hairline of the scene
 * through.
 */
const BLEED = 2;

function blockFor(ctx: TransitionContext): (width: number, height: number, color: number, bleed?: number) => Container {
  // pixi-silk draws on the Canvas renderer only where the app turned that on: a plain rectangle always does.
  // On WebGL1 every silk shape destroyed is a pixi warning about its data texture: plain there too.
  if (ctx.app.renderer.type === RendererType.CANVAS || rendererKindOf(ctx.app.renderer) === 'webgl1') return (w, h, color, b = 0) => new Graphics().rect(-b, -b, w + 2 * b, h + 2 * b).fill({ color });
  return (w, h, color, b = 0) => new SilkGraphics().rect(-b, -b, w + 2 * b, h + 2 * b).fill(color);
}

function showMessage(message: TransitionMessage, ctx: TransitionContext): BuiltMessage | null {
  try {
    const built = buildMessage(message, ctx);
    built.view.position.set(ctx.width / 2, ctx.height / 2);
    return built;
  } catch (error) {
    // Type that cannot be drawn must not hold the game on a covered screen.
    console.warn('[scenes] a transition message could not be drawn; going on without it.', error);
    return null;
  }
}

/** Reduced motion: a cut, or a still plate that holds the message. */
async function still(ctx: TransitionContext, opts: FlatOptions, message: TransitionMessage | null, hold: number): Promise<void> {
  if (!message || hold <= 0) return ctx.swap();
  const layer = new Container({ label: 'transition-flat' });
  layer.eventMode = 'static';
  layer.hitArea = new Rectangle(0, 0, ctx.width, ctx.height);
  layer.addChild(blockFor(ctx)(ctx.width, ctx.height, opts.color ?? FLAT_COLOR, BLEED));
  ctx.overlay.addChild(layer);
  const text = showMessage(message, ctx);
  if (text) layer.addChild(text.view);
  let timer: { kill(): void } | null = null;
  try {
    await ctx.swap();
    await new Promise<void>((resolve) => {
      timer = tweens.delayedCall(hold * ctx.speed, () => resolve());
      if (opts.tapToSkip ?? true) layer.once('pointertap', () => resolve());
      opts.signal?.addEventListener('abort', () => resolve(), { once: true });
      if (opts.signal?.aborted) resolve();
    });
  } finally {
    (timer as { kill(): void } | null)?.kill();
    text?.destroy();
    layer.destroy({ children: true });
  }
}

/** A flat transition: the part they all share. */
function flat(opts: FlatOptions, pace: Pace, build: FlatBuild, ownText = false): Transition {
  return async (ctx) => {
    const message = toMessage(opts.message);
    const hold = Math.max(0, opts.hold ?? (message ? messageHold(message) : 0));
    if (reducedMotion()) return still(ctx, opts, message, hold);

    const layer = new Container({ label: 'transition-flat' });
    layer.eventMode = 'static'; // swallow taps while it runs
    layer.hitArea = new Rectangle(0, 0, ctx.width, ctx.height);
    const under = new Container();
    const panels = new Container();
    layer.addChild(under, panels);
    ctx.overlay.addChild(layer);

    // Ending early: what is playing jumps to its last frame and nothing after it takes time.
    let rush = opts.signal?.aborted ?? false;
    let finish: (() => void) | null = null;
    const hurry = (): void => {
      rush = true;
      finish?.();
    };
    if (opts.tapToSkip ?? true) layer.on('pointertap', hurry);
    opts.signal?.addEventListener('abort', hurry, { once: true });

    const play = (tl: Timeline): Promise<void> =>
      new Promise((resolve) => {
        const end = (): void => {
          finish = null;
          resolve();
        };
        if (rush || tl.duration() <= 0) {
          tl.progress(1);
          return end();
        }
        finish = () => {
          tl.progress(1);
          end();
        };
        tl.eventCallback('onComplete', end);
        tl.timeScale(1 / ctx.speed).play(0);
      });
    const pause = (seconds: number): Promise<void> =>
      new Promise((resolve) => {
        if (rush || seconds <= 0) return resolve();
        const timer = tweens.delayedCall(seconds, () => finish?.());
        finish = () => {
          finish = null;
          timer.kill();
          resolve();
        };
      });

    const ends: Array<() => void> = [];
    const draw = blockFor(ctx);
    const color = opts.color ?? FLAT_COLOR;
    const accent = opts.accent ?? FLAT_ACCENT;
    const stage: FlatStage = {
      ctx,
      width: ctx.width,
      height: ctx.height,
      color,
      accent,
      edge: Math.max(0, opts.edge ?? Math.max(3, Math.round(Math.min(ctx.width, ctx.height) * 0.008))),
      in: opts.in ?? pace.in,
      out: opts.out ?? pace.out,
      easeIn: opts.easeIn ?? pace.easeIn,
      easeOut: opts.easeOut ?? pace.easeOut,
      under,
      panels,
      block: (w, h) => draw(w, h, color, BLEED),
      bar: (w, h, c = accent) => draw(w, h, c),
      message,
      hold,
      onEnd: (fn) => void ends.push(fn),
    };

    const close = tweens.timeline({ paused: true });
    let open: Timeline | null = null;
    let text: BuiltMessage | null = null;
    try {
      const opening = build(stage, close);
      // The very first scene has nothing to close over: it starts covered.
      if (ctx.from) await play(close);
      else close.progress(1);
      await ctx.swap();
      if (message && !ownText && !rush && hold > 0) {
        text = showMessage(message, ctx);
        if (text) {
          layer.addChild(text.view);
          if ((message.enter ?? 'stamp') === 'stamp') {
            const s = text.view.scale.x;
            text.view.scale.set(s * 1.12);
            tweens.to(text.view.scale, { x: s, y: s, duration: 0.1 * ctx.speed, ease: 'power3.out' });
          }
        }
      }
      await pause(hold * ctx.speed);
      if (text) {
        tweens.killTweensOf(text.view.scale);
        text.destroy();
        text = null;
      }
      open = tweens.timeline({ paused: true });
      opening(open);
      await play(open);
    } finally {
      opts.signal?.removeEventListener('abort', hurry);
      close.kill();
      open?.kill();
      if (text) {
        tweens.killTweensOf(text.view.scale);
        text.destroy();
      }
      for (const fn of ends) fn();
      layer.destroy({ children: true });
    }
  };
}

// ── panelWipe ────────────────────────────────────────────────────────────────

export interface PanelWipeOptions extends FlatOptions {
  /** The way the panel travels: `right` brings it in from the left edge. Default `right`. */
  direction?: MoveDirection;
}

/** One panel crosses the screen: in from one edge, out through the other. Closes and opens in 0.24 s each. */
export function panelWipe(opts: PanelWipeOptions = {}): Transition {
  const [dx, dy] = VECTORS[opts.direction ?? 'right'];
  return flat(opts, { in: 0.24, out: 0.24, easeIn: 'power2.in', easeOut: 'power2.out' }, (s, close) => {
    const { width: w, height: h, edge: e } = s;
    const panel = new Container();
    panel.addChild(s.block(w, h));
    if (e > 0) {
      // A bar ahead of the panel and one behind it, both off screen while it covers.
      const bars = dx ? [s.bar(e, h), s.bar(e, h)] : [s.bar(w, e), s.bar(w, e)];
      bars[0]!.position.set(dx ? -e : 0, dx ? 0 : -e);
      bars[1]!.position.set(dx ? w : 0, dx ? 0 : h);
      panel.addChild(...bars);
    }
    s.panels.addChild(panel);
    const far = (dx ? w : h) + e;
    panel.position.set(-dx * far, -dy * far);
    close.to(panel, { x: 0, y: 0, duration: s.in, ease: s.easeIn }, 0);
    return (open) => void open.to(panel, { x: dx * far, y: dy * far, duration: s.out, ease: s.easeOut }, 0);
  });
}

// ── bars ─────────────────────────────────────────────────────────────────────

export interface BarsOptions extends FlatOptions {
  /** How many bars, stacked. Default 6. */
  count?: number;
  /** The edge they come from. `alternate`: one from the left, the next from the right. Default `alternate`. */
  from?: 'left' | 'right' | 'alternate';
  /** Seconds between one bar and the next. Default 0.03. */
  stagger?: number;
}

/** Stacked bars shoot in from the sides one after another and go on out the far side. 0.3 s each way, the stagger included. */
export function bars(opts: BarsOptions = {}): Transition {
  return flat(opts, { in: 0.3, out: 0.3, easeIn: 'power3.out', easeOut: 'power3.in' }, (s, close) => {
    const { width: w, height: h, edge: e } = s;
    const count = Math.max(1, Math.round(opts.count ?? 6));
    const stagger = Math.max(0, opts.stagger ?? 0.03);
    const from = opts.from ?? 'alternate';
    const bh = h / count;
    const each = (total: number): number => Math.max(0.08, total - stagger * (count - 1));
    const rows = Array.from({ length: count }, (_, i) => {
      const bar = new Container();
      bar.addChild(s.block(w, bh));
      if (e > 0) {
        const lead = s.bar(e, bh);
        const tail = s.bar(e, bh);
        lead.x = -e;
        tail.x = w;
        bar.addChild(lead, tail);
      }
      // 1: it travels to the right (it came from the left edge).
      const way = (from === 'alternate' ? i % 2 === 0 : from === 'left') ? 1 : -1;
      bar.position.set(-way * (w + e + BLEED), i * bh);
      s.panels.addChild(bar);
      close.to(bar, { x: 0, duration: each(s.in), ease: s.easeIn }, i * stagger);
      return { bar, way };
    });
    return (open) => rows.forEach(({ bar, way }, i) => void open.to(bar, { x: way * (w + e + BLEED), duration: each(s.out), ease: s.easeOut }, i * stagger));
  });
}

// ── shutter ──────────────────────────────────────────────────────────────────

export interface ShutterOptions extends FlatOptions {
  /** How many slats. Default 8. */
  count?: number;
  /** The side the first slat is on. Default `left`. */
  from?: 'left' | 'right';
  /** Seconds between one slat and the next. Default 0.02. */
  stagger?: number;
}

/** Upright slats widen until they touch, then thin away to their other edge. 0.28 s each way, the stagger included. */
export function shutter(opts: ShutterOptions = {}): Transition {
  return flat(opts, { in: 0.28, out: 0.28, easeIn: 'power2.in', easeOut: 'power2.in' }, (s, close) => {
    const { width: w, height: h, edge: e } = s;
    const count = Math.max(1, Math.round(opts.count ?? 8));
    const stagger = Math.max(0, opts.stagger ?? 0.02);
    const sw = w / count;
    const each = (total: number): number => Math.max(0.08, total - stagger * (count - 1));
    const order = (i: number): number => ((opts.from ?? 'left') === 'left' ? i : count - 1 - i);
    const slats = Array.from({ length: count }, (_, i) => {
      const slat = new Container();
      slat.addChild(s.block(sw, h));
      if (e > 0) {
        // On the growing edge, and under the next slat once that one is as wide as it gets.
        const bar = s.bar(e, h);
        bar.x = sw + BLEED;
        slat.addChild(bar);
      }
      slat.x = i * sw;
      slat.scale.x = 0;
      s.panels.addChild(slat);
      close.to(slat.scale, { x: 1, duration: each(s.in), ease: s.easeIn }, order(i) * stagger);
      return slat;
    });
    return (open) =>
      slats.forEach((slat, i) => {
        // It thins towards its right edge: move the pivot there without moving the slat.
        slat.pivot.x = sw;
        slat.x += sw;
        open.to(slat.scale, { x: 0, duration: each(s.out), ease: s.easeOut }, order(i) * stagger);
      });
  });
}

// ── seam ─────────────────────────────────────────────────────────────────────

export interface SeamOptions extends FlatOptions {
  /** `vertical`: an upright seam, the panels come from the left and the right. `horizontal`: from the top and the bottom. Default `vertical`. */
  axis?: 'vertical' | 'horizontal';
  /** Where the seam is, as a share of the screen (0.5 = the middle). Default 0.5. */
  at?: number;
}

/** Two panels meet on a line and part again. Closes in 0.2 s, opens in 0.24 s. */
export function seam(opts: SeamOptions = {}): Transition {
  return flat(opts, { in: 0.2, out: 0.24, easeIn: 'power3.in', easeOut: 'power2.in' }, (s, close) => {
    const { width: w, height: h, edge: e } = s;
    const upright = (opts.axis ?? 'vertical') === 'vertical';
    const key = upright ? 'x' : 'y';
    const span = upright ? w : h;
    const at = Math.round(span * Math.min(1, Math.max(0, opts.at ?? 0.5)));
    // Each piece: where it starts (off its edge) and where it is when the seam is shut. The
    // accent bars run ahead of the panels, under them, so each ends up hidden by the other panel.
    const pieces: Array<{ view: Container; off: number; home: number }> = [
      { view: s.panels.addChild(s.block(w, h)), off: -span - e - BLEED, home: at - span },
      { view: s.panels.addChild(s.block(w, h)), off: span + e + BLEED, home: at },
    ];
    if (e > 0) {
      const bar = (): Container => s.under.addChild(upright ? s.bar(e, h) : s.bar(w, e));
      pieces.push({ view: bar(), off: -e, home: at + BLEED }, { view: bar(), off: span, home: at - e - BLEED });
    }
    for (const p of pieces) {
      p.view[key] = p.off;
      close.to(p.view, { [key]: p.home, duration: s.in, ease: s.easeIn }, 0);
    }
    return (open) => pieces.forEach((p) => void open.to(p.view, { [key]: p.off, duration: s.out, ease: s.easeOut }, 0));
  });
}

// ── plate ────────────────────────────────────────────────────────────────────

export interface PlateOptions extends FlatOptions {
  /** The point the plate grows from, as shares of the screen. Default the middle. */
  origin?: { x: number; y: number };
  /** Draw a thin frame in the accent colour inside the plate's edge. Default true. */
  frame?: boolean;
}

/** A framed plate grows from a point until it covers the screen, then folds flat into a line. Closes in 0.2 s, opens in 0.2 s. */
export function plate(opts: PlateOptions = {}): Transition {
  return flat(opts, { in: 0.2, out: 0.2, easeIn: 'power3.in', easeOut: 'power3.in' }, (s, close) => {
    const { width: w, height: h, edge: e } = s;
    const view = new Container();
    view.addChild(s.block(w, h));
    if (e > 0 && (opts.frame ?? true)) {
      const m = Math.round(Math.min(w, h) * 0.035);
      const sides: Array<[number, number, number, number]> = [
        [m, m, w - 2 * m, e],
        [m, h - m - e, w - 2 * m, e],
        [m, m, e, h - 2 * m],
        [w - m - e, m, e, h - 2 * m],
      ];
      for (const [x, y, bw, bh] of sides) view.addChild(s.bar(bw, bh)).position.set(x, y);
    }
    const ox = (opts.origin?.x ?? 0.5) * w;
    const oy = (opts.origin?.y ?? 0.5) * h;
    view.pivot.set(ox, oy);
    view.position.set(ox, oy);
    view.scale.set(0);
    s.panels.addChild(view);
    close.to(view.scale, { x: 1, y: 1, duration: s.in, ease: s.easeIn }, 0);
    return (open) => {
      // It folds on its middle line, wherever it grew from.
      view.pivot.set(w / 2, h / 2);
      view.position.set(w / 2, h / 2);
      open.to(view.scale, { y: 0, duration: s.out, ease: s.easeOut }, 0);
    };
  });
}

// ── aperture ─────────────────────────────────────────────────────────────────

export interface ApertureOptions extends FlatOptions {
  /** The point the window closes on, as shares of the screen. Default the middle. */
  center?: { x: number; y: number };
  /** The point the window opens from. Default: the same one. */
  openAt?: { x: number; y: number };
}

/** Four panels close a square window on a point (the scatter that triggered it) and open one again. 0.26 s each way. */
export function aperture(opts: ApertureOptions = {}): Transition {
  return flat(opts, { in: 0.26, out: 0.26, easeIn: 'power2.in', easeOut: 'power2.in' }, (s, close) => {
    const { width: w, height: h, edge: e } = s;
    type Piece = { view: Container; key: 'x' | 'y'; off: number; home: (cx: number, cy: number) => number };
    const pieces: Piece[] = [
      { view: s.panels.addChild(s.block(w, h)), key: 'x', off: -w - e - BLEED, home: (cx) => cx - w },
      { view: s.panels.addChild(s.block(w, h)), key: 'x', off: w + e + BLEED, home: (cx) => cx },
      { view: s.panels.addChild(s.block(w, h)), key: 'y', off: -h - e - BLEED, home: (_cx, cy) => cy - h },
      { view: s.panels.addChild(s.block(w, h)), key: 'y', off: h + e + BLEED, home: (_cx, cy) => cy },
    ];
    if (e > 0) {
      // The window's frame: a bar ahead of each panel, under all of them.
      pieces.push(
        { view: s.under.addChild(s.bar(e, h)), key: 'x', off: -e, home: (cx) => cx + BLEED },
        { view: s.under.addChild(s.bar(e, h)), key: 'x', off: w, home: (cx) => cx - e - BLEED },
        { view: s.under.addChild(s.bar(w, e)), key: 'y', off: -e, home: (_cx, cy) => cy + BLEED },
        { view: s.under.addChild(s.bar(w, e)), key: 'y', off: h, home: (_cx, cy) => cy - e - BLEED },
      );
    }
    const point = (p: { x: number; y: number } | undefined): [number, number] => [Math.round((p?.x ?? 0.5) * w), Math.round((p?.y ?? 0.5) * h)];
    const [cx, cy] = point(opts.center);
    for (const p of pieces) {
      p.view[p.key] = p.off;
      close.to(p.view, { [p.key]: p.home(cx, cy), duration: s.in, ease: s.easeIn }, 0);
    }
    return (open) => {
      const [ox, oy] = point(opts.openAt ?? opts.center);
      for (const p of pieces) {
        p.view[p.key] = p.home(ox, oy); // covered either way: the panels meet wherever the point is
        open.to(p.view, { [p.key]: p.off, duration: s.out, ease: s.easeOut }, 0);
      }
    };
  });
}

// ── grid ─────────────────────────────────────────────────────────────────────

export type GridOrder = 'rows' | 'columns' | 'diagonal' | 'point';

export interface GridOptions extends FlatOptions {
  /** Squares along the screen's longer side. Default 7. */
  cells?: number;
  /** `rows`: like reading. `columns`: top to bottom, left to right. `diagonal`: from the top-left corner. `point`: outwards from `origin`. Default `diagonal`. */
  order?: GridOrder;
  /** For `point`: where it starts, as shares of the screen. Default the middle. */
  origin?: { x: number; y: number };
}

/** Squares fill the screen in an order and clear in the same order. 0.3 s each way. */
export function grid(opts: GridOptions = {}): Transition {
  return flat(opts, { in: 0.3, out: 0.3, easeIn: 'power2.out', easeOut: 'power2.in' }, (s, close) => {
    const { width: w, height: h } = s;
    const along = Math.max(1, Math.round(opts.cells ?? 7));
    const side = Math.max(w, h) / along;
    const cols = Math.max(1, Math.round(w / side));
    const rows = Math.max(1, Math.round(h / side));
    const cw = w / cols;
    const ch = h / rows;
    const order = opts.order ?? 'diagonal';
    const ox = (opts.origin?.x ?? 0.5) * w;
    const oy = (opts.origin?.y ?? 0.5) * h;
    const cells: Array<{ view: Container; rank: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const view = s.block(cw, ch);
        view.pivot.set(cw / 2, ch / 2);
        view.position.set(c * cw + cw / 2, r * ch + ch / 2);
        view.scale.set(0);
        s.panels.addChild(view);
        const rank = order === 'rows' ? r * cols + c : order === 'columns' ? c * rows + r : order === 'diagonal' ? r + c : Math.hypot(view.x - ox, view.y - oy);
        cells.push({ view, rank });
      }
    }
    const most = Math.max(1e-6, ...cells.map((c) => c.rank));
    // A square takes 45 % of the time to grow; the rest is the spread from the first to the last.
    const add = (tl: Timeline, total: number, to: number, ease: string): void => {
      const grow = total * 0.45;
      for (const c of cells) tl.to(c.view.scale, { x: to, y: to, duration: grow, ease }, (c.rank / most) * (total - grow));
    };
    add(close, s.in, 1, s.easeIn);
    return (open) => add(open, s.out, 0, s.easeOut);
  });
}

// ── band ─────────────────────────────────────────────────────────────────────

export interface BandOptions extends FlatOptions {
  /** The band's height as a share of the screen's shorter side. Default 0.3. */
  size?: number;
  /** Where its middle is, as a share of the screen's height. Default 0.5. */
  at?: number;
  /** The band's colour. Default: the accent. */
  band?: number;
  /** The colour of the type on it. Default: the blocks' colour. A message's own `fill` wins. */
  ink?: number;
  /** How far the line travels, in screen widths a second. Negative runs it the other way. Default 0.22. */
  drift?: number;
}

/**
 * The screen shuts from the top and the bottom on a coloured band, and the message runs along
 * the band, repeated, with a square between the repeats. Closes in 0.22 s, opens in 0.22 s.
 */
export function band(opts: BandOptions = {}): Transition {
  return flat(
    opts,
    { in: 0.22, out: 0.22, easeIn: 'power3.in', easeOut: 'power2.in' },
    (s, close) => {
      const { width: w, height: h } = s;
      const bh = Math.round(Math.min(w, h) * (opts.size ?? 0.3));
      const top = Math.round(h * (opts.at ?? 0.5) - bh / 2);
      const ink = opts.ink ?? s.color;
      // The band opens from a line; the two panels shut on it.
      const strip = new Container();
      strip.addChild(s.bar(w, bh, opts.band ?? s.accent));
      strip.pivot.y = bh / 2;
      strip.position.set(0, top + bh / 2);
      strip.scale.y = 0;
      const above = s.block(w, h);
      const below = s.block(w, h);
      above.y = -h - BLEED;
      below.y = h + BLEED;
      s.panels.addChild(above, below, strip);
      // The panels end a little way under the band, which is drawn over them.
      close.to(above, { y: top - h + BLEED, duration: s.in, ease: s.easeIn }, 0);
      close.to(below, { y: top + bh - BLEED, duration: s.in, ease: s.easeIn }, 0);
      close.to(strip.scale, { y: 1, duration: s.in, ease: s.easeIn }, 0);

      if (s.message) {
        try {
          const unit = `${s.message.text.replace(/\s*\n\s*/g, ' ')} {band-gap} `;
          const line = buildMessage({ ...s.message, fill: s.message.fill ?? ink, align: 'left' }, s.ctx, {
            line: true,
            fontSize: Math.round(bh * 0.5),
            text: unit,
            extra: { 'band-gap': { object: () => s.bar(10, 10, ink), height: 0.34, margin: 0.5 } },
          });
          s.onEnd(() => {
            tweens.killTweensOf(line.view);
            line.destroy();
          });
          // Enough repeats to fill the band for as far as the line travels.
          const seconds = s.in + s.hold + s.out;
          const travel = (opts.drift ?? 0.22) * w * seconds;
          const repeats = Math.min(40, Math.max(1, Math.ceil((w + Math.abs(travel)) / Math.max(1, line.width)) + 1));
          line.rich.text = unit.repeat(repeats);
          line.rich.sync();
          const length = line.rich.textObject.layout.width;
          // The text is centred on its origin. Running left it starts flush left; running right it ends there.
          const start = length / 2 - (travel < 0 ? Math.abs(travel) + line.width : 0);
          line.view.position.set(start, bh / 2);
          strip.addChild(line.view);
          tweens.to(line.view, { x: start - travel, duration: seconds * s.ctx.speed, ease: 'none' });
        } catch (error) {
          console.warn('[scenes] a transition message could not be drawn; going on without it.', error);
        }
      }
      return (open) => {
        open.to(above, { y: -h - BLEED, duration: s.out, ease: s.easeOut }, 0);
        open.to(below, { y: h + BLEED, duration: s.out, ease: s.easeOut }, 0);
        open.to(strip.scale, { y: 0, duration: s.out, ease: s.easeOut }, 0);
      };
    },
    true,
  );
}
