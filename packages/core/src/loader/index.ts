// @artubeplate/core/loader: a studio loading screen drawn on the game's canvas.
//
// The DOM splash (`loader.studio`) covers the stretch before there is a renderer. This one covers
// the stretch after: the game makes it in `mountView`, once the few pictures it shows are loaded,
// and joins it to the chain. It takes over from the screen before it (the Artube loader, used as
// a short preloader, or the DOM splash) and stays until the art is in.
//
//   const screen = createCanvasLoader({
//     app: ctx.app,
//     backdrop,                                  // the game's own backdrop, blurred while loading
//     mascot: { view: fox, animations: { idle: 'idle', exit: 'jump' } },
//     bar: textureBar(track, fill),              // or flatBar(), spineBar(), (p) => void
//     slides: [{ title: 'rules.ways.title', text: 'rules.ways.text', picture: waysPicture }],
//   });
//   ctx.loader.add(screen);                      // it takes over from here
//   await loadAssets(rest, { onProgress: (p) => ctx.loader.setProgress(0.7 + 0.25 * p) });
//
// The backdrop stays the game's: it is never moved or copied. The screen blurs it while loading
// and gives it back sharp, where it was, so the intro and the game grow out of the same picture.
// On the way out the bar, the mascot and the slides leave, the veil lifts, the blur clears, and
// `ctx.loader.done()` resolves for the intro to enter.
//
// Nothing here moves by itself: the bar follows the progress, a slide changes on a press or on
// its timer, the mascot does what its hooks tell it. A game that does not import this entry ships
// none of it.

import { BlurFilter, Container, Rectangle, Sprite, Texture, type Filter } from 'pixi.js';
import { isCanvasRenderer } from '../pixi/renderer';
import { SilkGraphics } from 'pixi-silk';
import { SilkRichText, SilkText, type RichInline } from 'pixi-silk/text';
import { tweens, type Tween } from '../motion/clock';
import { say } from '../i18n';
import { typography } from '../ui/typography';
import { activeTheme } from '../theme/active';
import type { LoaderScreen } from '../game/loader';
import { flatBar, type FlatBarOptions, type LoaderBar } from './bars';

export * from './bars';

/** What the screen needs of the application: `ctx.app` is one. */
export interface CanvasLoaderApp {
  readonly stage: Container;
  /** The canvas's size in CSS pixels. */
  readonly screen: { readonly width: number; readonly height: number };
  readonly renderer: { on(event: 'resize', fn: () => void): unknown; off(event: 'resize', fn: () => void): unknown };
}

/** One thing to read while the game loads: a rule, a feature, a tip. */
export interface LoaderSlide {
  /** A text, or a key of the game's messages: it goes through `say()` (docs/LANGUAGES.md). */
  title?: string;
  /**
   * A text, or a key of the game's messages. `{name}` in it shows the object of that name from
   * `inlines`, in the line like a character.
   */
  text?: string;
  /** A picture over the words: a texture, or a display object of your own. */
  picture?: Texture | Container;
  /** Objects shown inside `text`, by name (pixi-silk's rich text: `{ coin: { object, height: 'cap' } }`). */
  inlines?: Record<string, RichInline>;
}

/** A mascot with its hooks. Every hook gets the view. */
export interface LoaderMascot<V extends Container = Container> {
  /** Any display object: a sprite, a container, a Spine skeleton. */
  view: V;
  /** The size it was drawn for, when its bounds do not say (a skeleton before its first pose). */
  size?: { width: number; height: number };
  /**
   * For a Spine skeleton, the animations by name: `enter` plays once as the screen shows, `idle`
   * loops after it, `exit` plays once as the screen leaves.
   */
  animations?: { enter?: string; idle?: string; exit?: string };
  /** The screen is on. */
  onEnter?(view: V): void;
  /** The bar moved: 0..1 over this screen's stretch of the boot. */
  onProgress?(progress: number, view: V): void;
  /** Loading is over and the screen starts to leave. It has `exitMs`. */
  onExit?(view: V): void;
  /** `true`: taken off the screen at the end and left alive, for the game to use. Default: destroyed. */
  keep?: boolean;
}

/** The parts of the screen that a layout places. Each is centred on its origin. */
export interface CanvasLoaderParts {
  mascot: Container | null;
  /** The mascot's own size, before the layout scales it. */
  mascotSize: { width: number; height: number };
  /** The slides, drawn `slideWidth` wide. */
  slides: Container | null;
  /** The marks under the slides, one per slide. */
  pips: Container | null;
  bar: Container | null;
  caption: Container | null;
}

/** Place and scale the parts for a canvas of this size (CSS pixels, origin top left). */
export type CanvasLoaderLayout = (parts: CanvasLoaderParts, size: { width: number; height: number }) => void;

export interface CanvasLoaderOptions {
  /** The game's application: `ctx.app`. */
  app: CanvasLoaderApp;
  /** Where the screen is added. Default `app.stage`, above the game's children and under the HUD. */
  parent?: Container;
  /** Boot progress 0..1 at which it takes over. Default: when it is added (`ctx.loader.add`). */
  from?: number;
  /**
   * The game's own backdrop: blurred while loading, sharp again and untouched when the screen
   * leaves. It stays where the game put it. One with no parent is added under the screen and
   * left there. Without a backdrop the screen is `color`.
   */
  backdrop?: Container;
  /** Blur of the backdrop. Default 12. 0 leaves it sharp. */
  blur?: number;
  /** Darkness of the veil over the backdrop, 0..1. Default 0.6 (1 without a backdrop). */
  dim?: number;
  /** The veil's colour. Default `#0b0d10`. */
  color?: number;
  /** The bar's fill and the lit mark under the slides. Default lime `#dcfa43`. */
  accent?: number;
  /** The text's colour. Default off white `#f3f6e8`. */
  ink?: number;
  /** Font family of the slides and the caption. Default the kit's typography (docs/FONTS.md). */
  font?: string;
  /** A display object (a sprite, a Spine skeleton), or one with hooks. */
  mascot?: Container | LoaderMascot;
  /**
   * The progress bar: a bar (`flatBar()`, `textureBar()`, `spineBar()`, or your own view and
   * `update`), a function of the progress that draws nothing here, options for the default flat
   * bar, or `false` for none. Default: the flat bar in `accent`.
   */
  bar?: LoaderBar | ((progress: number) => void) | FlatBarOptions | false;
  /** A line under the bar: a text or a message key, or a function of the progress. */
  caption?: string | ((progress: number) => string);
  /** Things to read while the game loads, one at a time. A press shows the next, and so does the timer. */
  slides?: LoaderSlide[];
  /** How long a slide stays before the next comes by itself, in ms. Default 4000. `false`: on a press only. */
  slideMs?: number | false;
  /** Width the slides are drawn at, in design units. Default 560. */
  slideWidth?: number;
  /** Least time on screen in ms, so a fast load does not flash it. Default 900. */
  minMs?: number;
  /** The exit's length in ms: the parts leave, the veil lifts, the blur clears. Default 650. */
  exitMs?: number;
  /** Where the parts go. Default {@link canvasLoaderLayout}. */
  layout?: CanvasLoaderLayout;
  /**
   * `auto` follows the player's system setting: with reduced motion the bar and the slides jump
   * and the exit is a short fade. `true` always, `false` never. Default `auto`.
   */
  reducedMotion?: boolean | 'auto';
}

/** The canvas loading screen: a `LoaderScreen` for `ctx.loader.add()`. */
export interface CanvasLoader extends LoaderScreen {
  from?: number;
  /** The screen's own layer (the veil and the parts). Destroyed when the screen has left. */
  readonly view: Container;
  /** The slide on screen, from 0. */
  readonly slide: number;
  /** Show the next slide (what a press does). */
  next(): void;
}

const ACCENT = 0xdcfa43;
const INK = 0xf3f6e8;
const GROUND = 0x0b0d10;
/** Under the HUD's layer (1000), over what the game adds to the stage. */
const LAYER_Z = 990;

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** The scale at which a box of `size` fits `width` by `height`. It never enlarges. */
const fit = (size: { width: number; height: number }, width: number, height: number): number => Math.min(1, width / Math.max(1, size.width), height / Math.max(1, size.height));

/**
 * The default layout, in a design frame fitted to the canvas: 720 by 1100 upright (the mascot,
 * the slides under it, then the bar), 1280 by 720 on its side (the mascot left, the slides
 * right, the bar under both).
 */
export const canvasLoaderLayout: CanvasLoaderLayout = (parts, { width, height }) => {
  const wide = width > height * 1.2;
  const s = wide ? Math.min(width / 1280, height / 720) : Math.min(width / 720, height / 1100);
  const at = (part: Container | null, x: number, y: number, k = 1): void => {
    part?.position.set(width / 2 + x * s, height / 2 + y * s);
    part?.scale.set(s * k);
  };
  const both = !!parts.mascot && !!parts.slides;
  if (wide) {
    at(parts.mascot, both ? -310 : 0, -50, fit(parts.mascotSize, both ? 460 : 620, 420));
    at(parts.slides, both ? 280 : 0, -70);
    at(parts.pips, both ? 280 : 0, 170);
    at(parts.bar, 0, 262);
    at(parts.caption, 0, 306);
  } else {
    at(parts.mascot, 0, both ? -330 : -90, fit(parts.mascotSize, 560, both ? 340 : 560));
    at(parts.slides, 0, both ? 80 : -60);
    at(parts.pips, 0, both ? 300 : 180);
    at(parts.bar, 0, 400);
    at(parts.caption, 0, 446);
  }
};

const isBar = (v: unknown): v is LoaderBar => !!v && typeof (v as LoaderBar).update === 'function';
const isSpine = (v: unknown): v is { play(name: string, options?: { loop?: boolean }): unknown; queue?(name: string, options?: { loop?: boolean }): unknown } => !!v && typeof (v as { play?: unknown }).play === 'function';

/** A studio loading screen on the game's canvas. Nothing is on the stage until `show()`. */
export function createCanvasLoader(options: CanvasLoaderOptions): CanvasLoader {
  const { app } = options;
  const parent = options.parent ?? app.stage;
  // The game's theme (`createArtubeGame({ theme })`) stands under the screen's own options.
  const look = activeTheme()?.loader ?? {};
  const accent = options.accent ?? look.accent ?? ACCENT;
  const ink = options.ink ?? look.ink ?? INK;
  const font = options.font ?? look.font ?? typography().fontFamily;
  const backdrop = options.backdrop ?? null;
  // Canvas 2D has no blur: the backdrop stays sharp under a darker veil (docs/RENDERERS.md).
  const flat = isCanvasRenderer(app.renderer);
  const dim = Math.max(0, Math.min(1, (options.dim ?? (backdrop ? 0.6 : 1)) + (flat && backdrop ? 0.2 : 0)));
  const exit = Math.max(0, options.exitMs ?? 650) / 1000;
  const slideWidth = options.slideWidth ?? 560;
  const calm = (): boolean => options.reducedMotion === true || (options.reducedMotion !== false && prefersReducedMotion());

  const layer = new Container({ label: 'canvas-loader' });
  layer.zIndex = LAYER_Z;
  const veil = new SilkGraphics();
  veil.alpha = dim;
  const content = new Container({ label: 'canvas-loader-parts' });
  layer.addChild(veil, content);

  const mascot: LoaderMascot | null = !options.mascot ? null : options.mascot instanceof Container ? { view: options.mascot } : options.mascot;
  const bar: { view: Container | null; update(p: number): void } | null =
    options.bar === false ? null : typeof options.bar === 'function' ? { view: null, update: options.bar } : isBar(options.bar) ? options.bar : flatBar({ color: accent, ...options.bar });
  const parts: CanvasLoaderParts = { mascot: null, mascotSize: { width: 1, height: 1 }, slides: null, pips: null, bar: bar?.view ?? null, caption: null };
  const cards: Container[] = [];
  let pips: SilkGraphics | null = null;
  let caption: SilkText | null = null;

  let shown = false;
  let leaving = false;
  let gone = false;
  let at = 0;
  let timer: Tween | null = null;
  let blur: BlurFilter | null = null;
  let filtersBefore: readonly Filter[] = [];
  let finishLate: ReturnType<typeof setTimeout> | undefined;
  let resolveHidden: () => void = () => {};
  const hidden = new Promise<void>((r) => (resolveHidden = r));
  /** The progress the bar shows: it runs after the boot's milestones, it does not jump to them. */
  const meter = { shown: 0, target: 0 };

  const paint = (): void => {
    const p = meter.shown;
    bar?.update(p);
    mascot?.onProgress?.(p, mascot.view);
    if (caption && typeof options.caption === 'function') caption.text = options.caption(p);
  };

  const words = (text: string, size: number, weight: number, inlines?: Record<string, RichInline>): Container => {
    const style = { text: say(text), fontFamily: font, fontSize: size, fontWeight: weight, fill: ink, align: 'center' as const, wordWrap: true, wordWrapWidth: slideWidth, anchor: { x: 0.5, y: 0 } };
    return inlines ? new SilkRichText({ ...style, inlines }) : new SilkText(style);
  };

  /** One slide: the picture, the title and the text in a column, centred on its origin. */
  const card = (slide: LoaderSlide): Container => {
    const box = new Container({ label: 'loader-slide' });
    let y = 0;
    const stack = (item: Container, gap: number): void => {
      item.y += y;
      box.addChild(item);
      y += item.getLocalBounds().height * item.scale.y + gap;
    };
    if (slide.picture) {
      const art = slide.picture instanceof Texture ? new Sprite(slide.picture) : slide.picture;
      const holder = new Container();
      holder.addChild(art);
      const b = holder.getLocalBounds();
      holder.pivot.set(b.x + b.width / 2, b.y);
      holder.scale.set(fit(b, slideWidth, 240));
      stack(holder, 26);
    }
    if (slide.title) stack(words(slide.title, 40, 800), 14);
    if (slide.text) {
      const text = words(slide.text, 24, 500, slide.inlines);
      text.alpha = 0.82;
      stack(text, 0);
    }
    box.pivot.y = y / 2;
    return box;
  };

  const drawPips = (): void => {
    if (!pips) return;
    const w = 22;
    const gap = 8;
    const left = -(cards.length * (w + gap) - gap) / 2;
    pips.clear();
    cards.forEach((_, i) => pips!.rect(left + i * (w + gap), -3, w, 6).fill(i === at ? { color: accent } : { color: ink, alpha: 0.28 }));
  };

  const armTimer = (): void => {
    timer?.kill();
    timer = null;
    const every = options.slideMs ?? 4000;
    if (every !== false && cards.length > 1 && shown && !leaving) timer = tweens.delayedCall(every / 1000, () => turn(at + 1));
  };

  const turn = (to: number): void => {
    if (!cards.length || leaving) return;
    const before = cards[at]!;
    at = ((to % cards.length) + cards.length) % cards.length;
    const after = cards[at]!;
    tweens.killTweensOf(cards);
    for (const c of cards) {
      c.visible = c === before || c === after;
      c.alpha = c === after && before !== after ? 0 : 1;
    }
    if (before !== after) {
      if (calm()) {
        before.visible = false;
        after.alpha = 1;
      } else {
        tweens.to(before, { alpha: 0, duration: 0.14, ease: 'none', onComplete: () => void (before.visible = false) });
        tweens.to(after, { alpha: 1, duration: 0.18, delay: 0.1, ease: 'none' });
      }
    }
    drawPips();
    armTimer();
  };

  const layout = (): void => {
    if (gone) return;
    const size = { width: app.screen.width, height: app.screen.height };
    veil.clear().rect(0, 0, size.width, size.height).fill({ color: options.color ?? look.color ?? GROUND });
    layer.hitArea = new Rectangle(0, 0, size.width, size.height);
    (options.layout ?? canvasLoaderLayout)(parts, size);
  };

  const finish = (): void => {
    if (gone) return;
    gone = true;
    clearTimeout(finishLate);
    timer?.kill();
    tweens.killTweensOf([meter, layer, veil, content, ...cards, ...(blur ? [blur] : [])]);
    app.renderer.off('resize', layout);
    if (backdrop && blur) {
      // The game's backdrop, as it was: its own filters and nothing of ours.
      backdrop.filters = [...filtersBefore];
      blur.destroy();
    }
    if (mascot?.keep) mascot.view.removeFromParent();
    layer.destroy({ children: true });
    resolveHidden();
  };

  return {
    ...(options.from !== undefined ? { from: options.from } : {}),
    minMs: options.minMs ?? 900,
    // What is underneath is clear once the veil has lifted: the intro enters then.
    revealAfterMs: exit * 1000,
    view: layer,
    get slide() {
      return at;
    },
    next: () => turn(at + 1),

    show() {
      if (shown || gone) return;
      shown = true;
      if (backdrop) {
        if (!backdrop.parent) parent.addChildAt(backdrop, 0);
        const strength = Math.max(0, options.blur ?? 12);
        if (strength > 0 && !flat) {
          blur = new BlurFilter({ strength, quality: 4 });
          const before = backdrop.filters as Filter | readonly Filter[] | null | undefined;
          filtersBefore = !before ? [] : Array.isArray(before) ? [...(before as readonly Filter[])] : [before as Filter];
          backdrop.filters = [...filtersBefore, blur];
        }
      }
      if (mascot) {
        // A holder takes the layout's place and scale: the game's own stay on the view.
        const holder = new Container({ label: 'loader-mascot' });
        holder.addChild(mascot.view);
        const b = holder.getLocalBounds();
        parts.mascotSize = mascot.size ?? { width: b.width || 1, height: b.height || 1 };
        parts.mascot = holder;
        content.addChild(holder);
      }
      if (options.slides?.length) {
        const deck = new Container({ label: 'loader-slides' });
        for (const slide of options.slides) cards.push(deck.addChild(card(slide)));
        parts.slides = deck;
        content.addChild(deck);
        if (cards.length > 1) {
          pips = parts.pips = new SilkGraphics();
          content.addChild(pips);
          // A press anywhere on the screen shows the next slide.
          layer.eventMode = 'static';
          layer.on('pointertap', () => turn(at + 1));
        }
      }
      if (bar?.view) content.addChild(bar.view);
      if (options.caption !== undefined) {
        caption = new SilkText({ text: typeof options.caption === 'function' ? options.caption(0) : say(options.caption), fontFamily: font, fontSize: 20, fontWeight: 700, fill: ink, letterSpacing: 2, anchor: 0.5, tabularNumbers: true });
        caption.alpha = 0.85;
        parts.caption = caption;
        content.addChild(caption);
      }
      parent.addChild(layer);
      app.renderer.on('resize', layout);
      layout();
      paint();
      turn(0);
      mascot?.onEnter?.(mascot.view);
      const moves = mascot?.animations;
      if (moves && isSpine(mascot.view)) {
        const spine = mascot.view;
        if (moves.enter) spine.play(moves.enter);
        if (moves.idle) (moves.enter && spine.queue ? spine.queue.bind(spine) : spine.play.bind(spine))(moves.idle, { loop: true });
      }
    },

    setProgress(p) {
      if (!shown || leaving) return;
      meter.target = Math.max(meter.target, Math.max(0, Math.min(1, p)));
      tweens.killTweensOf(meter);
      if (calm()) {
        meter.shown = meter.target;
        paint();
      } else tweens.to(meter, { shown: meter.target, duration: 0.25, ease: 'power2.out', onUpdate: paint });
    },

    hide() {
      if (leaving) return hidden;
      leaving = true;
      if (!shown) {
        finish();
        return hidden;
      }
      timer?.kill();
      tweens.killTweensOf(meter);
      meter.shown = meter.target;
      paint();
      layer.eventMode = 'none';
      mascot?.onExit?.(mascot.view);
      if (mascot?.animations?.exit && isSpine(mascot.view)) mascot.view.play(mascot.animations.exit);
      if (calm() || exit === 0) {
        tweens.to(layer, { alpha: 0, duration: 0.12, ease: 'none', onComplete: finish });
        finishLate = setTimeout(finish, 600);
        return hidden;
      }
      // The parts first, the veil and the blur over the whole exit: the backdrop is left alone and sharp.
      const tl = tweens.timeline({ onComplete: finish });
      tl.to(content, { alpha: 0, duration: exit * 0.6, ease: 'power2.in' }, 0);
      tl.to(veil, { alpha: 0, duration: exit, ease: 'power1.inOut' }, 0);
      if (blur) tl.to(blur, { strength: 0, duration: exit, ease: 'power1.inOut' }, 0);
      // A hidden tab stops the frames: the screen still leaves.
      finishLate = setTimeout(finish, exit * 1000 + 1500);
      return hidden;
    },

    remove() {
      leaving = true;
      finish();
    },
  };
}
