// IntroScene: the info screen between the loader and the game, with the logo, feature cards (a
// picture, a caption and a text each), "tap to continue", an optional "don't show again". What is
// on the page never changes; how it looks and moves belongs to the game:
//
//   theme      the look (`plate`, the default; `framed`; `glass`; `minimal`) and its accent, colours,
//              radius, padding, fonts, prompt, scrim, idle motion, pager dots → intro-theme.ts
//   card       the cards' design: the back (the look, a panel, a texture, a nine-slice, a
//              painter such as a pixi-silk shape, a display object), the size, where the picture
//              and the text sit, for all cards and per card                   → intro-card.ts
//   cardClass  a class of your own (`extends IntroCard`) that draws a card its way and moves
//              its insides on the page's beat (enter, idle, exit)            → intro-card.ts
//   layout     where the cards, the logo, the title, the extras, the prompt and the checkbox
//              go in landscape and in portrait: a preset (`row`, `carousel`, `column`, `fan`,
//              `grid`) or the game's own function                            → intro-layout.ts
//   entrance   how the page arrives and leaves: a preset (`spin`, `rise`, `drop`, `deal`,
//   exit       `flip`, `fade`, `none`) or the game's own choreography on a timeline
//                                                                            → intro-motion.ts
//
// Left alone it is the classic studio intro:
//
//   0.15s  the cards spin in, staggered (scale from nothing with a back-out, unwinding a turn)
//   0.85s  the extras and the logo drop in from above
//   1.50s  the prompt fades up; only now does a click (or Space / Enter) continue
//   exit   the cards, extras and prompt fade out (0.34s) in `outro`, so `morph()` can play it
//          and the next scene's `intro` (a board scaling in) follows while the background and
//          the logo stay put
//
// Cards are either slides (drawn for you by `IntroCard` or your class: picture, caption, text) or
// your own pixi Containers, centred on their origin so they spin around it. Landscape lays them
// out in a row; portrait shows one at a time with pager dots and turns them: by itself, on a
// swipe, on a tap at a side of the screen. A page turn is never a "continue". Everything is placed
// in a design frame (1920×1080, or 1080×1920 in portrait), like the rest of a slot's art.
//
// No options, `false`, or no cards: no intro screen (`IntroScene.from`).

import { Container, Graphics, Rectangle, type Texture } from 'pixi.js';
import { tweens, type Timeline, type Tween } from '../motion/clock';
import { SceneContainer, type Fit } from './SceneContainer';
import { label, type PanelStyle } from '../ui/components';
import { buildIntroCard, IntroCard, introCardTextures, loadIntroTexture, resolveIntroCard, type IntroCardClass, type IntroCardStyle, type IntroSlide, type IntroStop } from './intro-card';
import { introTapAction, resolveIntroLayout, type IntroCardSize, type IntroLayout, type IntroOrientation, type IntroPlacement } from './intro-layout';
import { introEntranceTimes, playIntroEntrance, playIntroExit, prefersReducedMotion, type IntroEntrance, type IntroEntranceSpec, type IntroExit, type IntroMotionContext, type IntroParts } from './intro-motion';
import { introType, resolveIntroTheme, type IntroLook, type IntroResolvedTheme, type IntroTheme } from './intro-theme';
import { drawIntroFlourish, drawIntroPager, drawIntroScrim, introLinear } from './intro-looks';
import { say } from '../i18n';

export * from './intro-theme';
export * from './intro-looks';

/** One value for both orientations, or one for each. */
export type IntroPerOrientation<T> = T | { landscape?: T; portrait?: T };

/** A layout with more cards than fit on screen at once: how its pages turn. */
export interface IntroCarouselOptions {
  /** Seconds a page stays before the next one comes by itself; `false` to turn by hand only. Default 2.6. */
  rotateEvery?: number | false;
  /** A sideways drag turns the page. Default true. */
  swipe?: boolean;
  /** A tap at a side of the screen turns the page: `true` (the outer 18% each side), a share of
   *  the width, or `false`. Default true. */
  tapSides?: boolean | number;
  /** The left and right arrow keys turn the page. Default true. */
  keys?: boolean;
  /** Pager dots under the cards. Default: the theme's (`theme.dots`, on). */
  dots?: boolean;
}

export interface IntroSceneOptions {
  /** Feature cards: slides, or your own Containers centred on their origin. The default layout
   *  shows the first three; with a `layout` of your choice every card is shown. No cards: no intro. */
  cards: Array<IntroSlide | Container>;
  /** The look: `plate` (the default), `framed`, `glass`, `minimal`, or a theme over one of them (accent,
   *  colours, radius, padding, fonts, prompt, scrim, idle motion, dots). */
  theme?: IntroLook | IntroTheme;
  /** Draw every slide with a class of your own (`extends IntroCard`). A slide's `cardClass` goes over it. */
  cardClass?: IntroCardClass;
  /** Pieces that drop in after the cards (a volatility strip, a tagline). Faded out with the intro. */
  extras?: Container[];
  /** A persistent logo (e.g. in `director.foreground`): dropped in with the extras, kept after. */
  logo?: Container;
  /** The title area: words drawn in the theme's page title style, or the game's logo art (a
   *  Container, fitted into the area, kept when the phone is turned, gone with the intro like the
   *  extras). For a logo that stays after the intro use `logo`. */
  title?: string | Container;
  subtitle?: string;
  /** One line for every screen. Default: the theme's prompt, "Tap to continue" on a touch screen
   *  and "Click to continue" with a mouse (`theme.prompt.tap` / `.click` to translate them). */
  continueLabel?: string;
  /** Offer "Don't show again", remembered in localStorage under `key`. */
  dontShowAgain?: { key: string; label?: string } | false;
  /** The theme's accent, when `theme.accent` is not set: the frame, the light, the highlights, the
   *  check mark, the lit pager dot, the colour handed to card painters. */
  accent?: number;
  /** The cards' design: back, size, picture box, text (a slide's own `card` goes over it). A bare
   *  panel style (`{ fill, border… }`) is still read as the built-in panel with those changes. */
  card?: IntroCardStyle | Partial<PanelStyle>;
  /** Seconds per page of a paged layout. Default 2.6. (Also `carousel.rotateEvery`.) */
  rotateEvery?: number;
  /** Card width in design units (custom cards are scaled to it). Default 480 / 760 (portrait). */
  cardWidth?: number;
  /** Where everything goes: a preset, a preset with options, or your own function, for both
   *  orientations or one each. Default: `row` in landscape, `carousel` in portrait. */
  layout?: IntroPerOrientation<IntroLayout>;
  /** How the page arrives: a preset or your own choreography. Default `spin`. */
  entrance?: IntroPerOrientation<IntroEntrance>;
  /** How the page leaves (what `morph()` plays). Default `fade`. */
  exit?: IntroPerOrientation<IntroExit>;
  /** `auto` follows the player's system setting: with reduced motion the moves become short
   *  fades. `false` always plays the full choreography, `true` never does. Default `auto`. */
  reducedMotion?: boolean | 'auto';
  /** How a paged layout turns its pages. */
  carousel?: IntroCarouselOptions;
}

const LANDSCAPE = { width: 1920, height: 1080 };
const PORTRAIT = { width: 1080, height: 1920 };
/** The classic page holds this many cards; a layout of the game's choice holds what it can place. */
const CLASSIC_CARDS = 3;

const isSlide = (c: IntroSlide | Container): c is IntroSlide => !(c instanceof Container);

/** Stop every tween on each of these (a piece that is not there is passed over). */
function stopTweens(...targets: Array<object | null | undefined>): void {
  tweens.killTweensOf(targets);
}

/** The player's main pointer is a finger: the prompt says "Tap", else "Click". */
function touchFirst(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(pointer: coarse)')?.matches) return true;
      if (window.matchMedia('(pointer: fine)')?.matches) return false;
    }
    return 'ontouchstart' in window;
  } catch {
    return false;
  }
}

/** Screen pixels per local unit of `parent` (1 when it has none). */
function screenScale(parent: Container | null): number {
  if (!parent) return 1;
  const a = parent.toGlobal({ x: 0, y: 0 });
  const b = parent.toGlobal({ x: 0, y: 100 });
  return Math.abs(b.y - a.y) / 100 || 1;
}

/** The value for this orientation. A preset's options carry `preset`, so they are never mistaken for a pair. */
function pick<T>(value: IntroPerOrientation<T> | undefined, orientation: IntroOrientation): T | undefined {
  if (value && typeof value === 'object' && !('preset' in value) && ('landscape' in value || 'portrait' in value)) return (value as { landscape?: T; portrait?: T })[orientation];
  return value as T | undefined;
}

/** A card as the layout left it on screen: what a page turn and a resize put it back to. */
interface Rest {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  alpha: number;
}

export class IntroScene extends SceneContainer {
  /** Resolves when the player continues. */
  readonly done: Promise<void>;
  /** The look the page is drawn in: the theme with every default filled in. */
  readonly theme: IntroResolvedTheme;

  /**
   * The intro for these options, or null when there is nothing to show: no options, `false`, or
   * no cards. Null means no intro screen: go straight to the game.
   */
  static from(options: IntroSceneOptions | false | null | undefined): IntroScene | null {
    return options && options.cards.length ? new IntroScene(options) : null;
  }

  /** The player ticked "Don't show again" for this key before. */
  static dismissed(key: string): boolean {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  }

  private resolveDone!: () => void;
  private finished = false;
  /** Input counts once the prompt is up. */
  private ready = false;
  /** The exit has started. */
  private leaving = false;
  private dontShow = false;
  /** Every texture the cards ask for by name, and what loading it gave (`null`: it could not be had). */
  private readonly wanted: string[];
  private readonly textures = new Map<string, Texture | null>();
  private loaded = false;
  private cards: Container[] = [];
  /** The cards' own layer, so a layout's zIndex orders cards among themselves and never over the prompt. */
  private cardLayer: Container | null = null;
  private baseScale: number[] = [];
  private sizes: IntroCardSize[] = [];
  private rest: Rest[] = [];
  private extras: Container[];
  private title: Container | null = null;
  private subtitle: Container | null = null;
  private prompt: Container | null = null;
  /** Darkens the backdrop behind the page. */
  private scrim: Graphics | null = null;
  /** What stops each card's idle motion. */
  private cardStops: IntroStop[] = [];
  private check: Container | null = null;
  private pager: Graphics | null = null;
  private portrait: boolean | null = null;
  /** Card indices per page; one page when the layout shows them all. */
  private pageCards: number[][] = [[]];
  private pageIndex = 0;
  private arranged = '';
  /** The page was re-fitted while its entrance was playing. */
  private stale = false;
  /** Where the layout wants the logo (design units), where that put it, and where the game had it (its parent's units). */
  private logoPlace: Required<IntroPlacement> | null = null;
  private logoAt: IntroParts['logoHome'] = null;
  private logoHome: IntroParts['logoHome'] = null;
  private down: { x: number; y: number } | null = null;
  private carousel: Tween | null = null;
  private turning: Timeline | null = null;
  private timeline: Timeline | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    const by = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
    if (by) {
      // Arrows are the intro's only while there is a page to turn.
      if (!this.ready || this.finished || this.pageCards.length < 2 || this.opts.carousel?.keys === false) return;
      e.preventDefault();
      e.stopPropagation();
      this.turn(by);
      return;
    }
    if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    // Capture phase: the HUD must not read this key as a spin.
    e.preventDefault();
    e.stopPropagation();
    this.finish();
  };

  constructor(private readonly opts: IntroSceneOptions) {
    super('intro');
    this.theme = resolveIntroTheme(opts.theme, opts.accent);
    this.extras = opts.extras ?? [];
    this.done = new Promise((resolve) => (this.resolveDone = resolve));
    this.wanted = [...new Set(this.shown().flatMap((c) => (isSlide(c) ? introCardTextures(opts.card, c) : [])))];
    if (opts.layout === undefined && opts.cards.length > CLASSIC_CARDS) {
      console.warn(`[artubeplate] IntroScene: the default layout shows ${CLASSIC_CARDS} of the ${opts.cards.length} cards. Pass \`layout\` (e.g. 'carousel' or 'grid') to show them all`);
    }
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointerdown', (e) => (this.down = { x: e.global.x, y: e.global.y }));
    this.on('pointertap', (e?: { global: { x: number; y: number } }) => this.tap(e?.global ?? null));
  }

  /** The page of a paged layout on screen (0 when every card shows at once). */
  get page(): number {
    return this.pageIndex;
  }

  /** How many pages the layout has for this screen. */
  get pageCount(): number {
    return this.pageCards.length;
  }

  async enter(): Promise<void> {
    // A card's `image` (or a texture back) may be a URL or an alias already in Pixi's cache (a
    // spritesheet frame): cache first. What cannot be had leaves the card its badge, or the look.
    const got = await Promise.all(this.wanted.map((name) => loadIntroTexture(name)));
    this.wanted.forEach((name, i) => this.textures.set(name, got[i] ?? null));
    this.loaded = true;
    this.layout(this.fit);
  }

  entered(): void {
    window.addEventListener('keydown', this.onKey, { capture: true });
    if (this.opts.logo) this.opts.logo.visible = true;
    // Nothing to show: no page, straight on.
    if (!this.cards.length) {
      this.ready = true;
      this.finish();
      return;
    }
    const tl = (this.timeline = tweens.timeline());
    const entrance = pick(this.opts.entrance, this.orientation);
    const reduced = this.reduced();
    const readyAt = playIntroEntrance(tl, this.parts(), this.motion(), entrance, reduced);
    if (this.scrim) tl.fromTo(this.scrim, { alpha: 0 }, { alpha: 1, duration: reduced ? 0.25 : 0.45, ease: 'none' }, 0);
    // Each card's own part, once the scene's move has brought it in.
    if (typeof entrance !== 'function' && !reduced) {
      const spec: IntroEntranceSpec = typeof entrance === 'string' ? { preset: entrance } : (entrance ?? { preset: 'spin' });
      if (spec.preset !== 'none') {
        const t = introEntranceTimes(spec, this.parts().cards.length);
        this.parts().cards.forEach((card, i) => {
          if (card instanceof IntroCard) card.enter(tl, t.cards + i * t.stagger + t.duration * 0.55);
        });
      }
    }
    tl.call(
      () => {
        this.ready = true;
        this.idle();
      },
      [],
      readyAt,
    );
    // A resize during the entrance leaves its tweens aiming at the old screen: once they have
    // landed, put the page where the new screen wants it. The call at the end keeps that moment
    // on the timeline: `idle()` stops the prompt's entrance at `readyAt`, and a timeline whose
    // last tween was stopped ends there and then, without completing.
    const land = (): void => {
      if (!this.stale || this.leaving) return;
      this.stale = false;
      this.arrange(this.fit);
    };
    tl.call(land, [], tl.duration());
    tl.eventCallback('onComplete', land);
  }

  /** The exit `morph()` plays: by default fade everything the intro owns (the logo stays). */
  outro(tl: Timeline): void {
    this.ready = false;
    this.leaving = true;
    this.stopRotation();
    this.settle();
    if (this.prompt) stopTweens(this.prompt, this.prompt.scale);
    const exit = pick(this.opts.exit, this.orientation);
    const reduced = this.reduced();
    playIntroExit(tl, this.parts(), this.motion(), exit, reduced);
    if (typeof exit !== 'function' && !reduced) this.parts().cards.forEach((card, i) => card instanceof IntroCard && card.exit(tl, i * 0.05));
    // The scrim lifts over the whole exit.
    if (this.scrim) {
      const d = tl.duration();
      if (d > 0) tl.to(this.scrim, { alpha: 0, duration: d, ease: 'none' }, 0);
      else tl.set(this.scrim, { alpha: 0 }, 0);
    }
  }

  left(): void {
    window.removeEventListener('keydown', this.onKey, { capture: true });
    this.stopRotation();
    this.stopCards();
    this.turning?.kill();
    this.timeline?.kill();
    stopTweens(this.prompt, this.prompt?.scale, this.scrim, ...this.cards, ...this.cards.map((c) => c.scale), ...this.extras);
    this.destroy({ children: true });
  }

  /**
   * The prompt is up and input counts: a click, a tap or Space/Enter now continues, and the
   * checkbox can be ticked. False during the entrance and after the player continued.
   */
  get promptUp(): boolean {
    return this.ready && !this.finished;
  }

  /** Continue (also what a click or Space/Enter does once the prompt is up). */
  finish(): void {
    if (this.finished || !this.ready) return;
    this.finished = true;
    const key = this.opts.dontShowAgain ? this.opts.dontShowAgain.key : null;
    if (key && this.dontShow) {
      try {
        localStorage.setItem(key, '1');
      } catch {
        /* storage blocked: the intro shows again next time */
      }
    }
    this.stopRotation();
    this.resolveDone();
  }

  /** Turn a paged layout one page on (`1`) or back (`-1`), around the ends. Never continues. */
  turn(by: 1 | -1): void {
    const n = this.pageCards.length;
    if (n < 2 || !this.ready || this.finished) return;
    this.show((this.pageIndex + by + n) % n, by);
    // The player turned it: the next turn by itself waits its full time from here.
    this.stopRotation();
    this.startRotation();
  }

  // ── input ───────────────────────────────────────────────────────────────────
  /** One tap, one meaning: it turns the page (a sideways drag, a tap at a side) or it continues. */
  private tap(up: { x: number; y: number } | null): void {
    const down = this.down;
    this.down = null;
    if (!this.ready || this.finished) return;
    if (!up) return this.finish();
    const c = this.opts.carousel ?? {};
    const action = introTapAction({ down, up: { x: up.x, y: up.y }, width: this.fit.width, paged: this.pageCards.length > 1, swipe: c.swipe ?? true, tapSides: c.tapSides ?? true });
    if (action === 'continue') this.finish();
    else this.turn(action === 'next' ? 1 : -1);
  }

  // ── layout ──────────────────────────────────────────────────────────────────
  override resize(width: number, height: number): void {
    const portrait = width / Math.max(1, height) < 0.8;
    this.design = portrait ? PORTRAIT : LANDSCAPE;
    super.resize(width, height);
  }

  override layout(fit: Fit): void {
    this.hitArea = new Rectangle(0, 0, fit.width, fit.height);
    if (!this.loaded && this.wanted.length) return; // art not loaded yet
    if (this.leaving) return; // the exit is playing: nothing is put back on the page
    const portrait = fit.design.height > fit.design.width;
    const rebuilt = portrait !== this.portrait;
    if (rebuilt) {
      this.portrait = portrait;
      this.build(portrait);
    }
    // The same screen again (a game re-fits its whole scene for many reasons): nothing has moved.
    const key = [fit.width, fit.height, fit.scale, fit.x, fit.y].join('|');
    if (rebuilt || key !== this.arranged) {
      this.arranged = key;
      this.arrange(fit);
    }
    this.placeLogo();
    // Rebuilt after the entrance (the phone was turned): the new prompt breathes, the new pages turn.
    if (rebuilt && this.ready && !this.finished) this.idle();
  }

  private get orientation(): IntroOrientation {
    return this.portrait ? 'portrait' : 'landscape';
  }

  /** The cards on the page: all of them once the game picks a layout, the classic three before that. */
  private shown(): Array<IntroSlide | Container> {
    return this.opts.layout === undefined ? this.opts.cards.slice(0, CLASSIC_CARDS) : this.opts.cards;
  }

  /** The entrance is still playing. */
  private entering(): boolean {
    return !!this.timeline && this.timeline.progress() < 1;
  }

  private reduced(): boolean {
    const r = this.opts.reducedMotion ?? 'auto';
    return r === 'auto' ? prefersReducedMotion() : r;
  }

  private parts(): IntroParts {
    const onPage = this.pageCards[this.pageIndex] ?? [];
    return {
      cards: onPage.map((i) => this.cards[i]).filter((c): c is Container => !!c),
      allCards: [...this.cards],
      logo: this.opts.logo ?? null,
      logoHome: this.logoAt ? this.logoHome : null,
      extras: [...this.extras],
      title: this.title,
      subtitle: this.subtitle,
      prompt: this.prompt,
      checkbox: this.check,
      pager: this.pager?.visible ? this.pager : null,
    };
  }

  private motion(): IntroMotionContext {
    const logo = this.opts.logo;
    const fit = this.fit;
    // The intro's own pieces move in screen pixels; the logo lives in another layer with its own units.
    return { fit, orientation: this.orientation, distance: (design, piece) => (design * fit.scale) / (piece && piece === logo ? screenScale(logo.parent) : 1) };
  }

  /** Take the page apart: destroy what the intro built, keep what the game handed in. */
  private clear(): void {
    this.stopCards();
    const kept = (c: Container): boolean => this.extras.includes(c) || this.opts.cards.includes(c) || c === this.opts.title;
    for (const c of [...(this.cardLayer?.removeChildren() ?? []), ...this.removeChildren()]) {
      stopTweens(c, c.scale);
      if (!kept(c)) c.destroy({ children: true });
    }
    this.cardLayer = null;
    this.cards = [];
    this.baseScale = [];
    this.sizes = [];
    this.rest = [];
    this.title = this.subtitle = this.prompt = null;
    this.check = null;
    this.pager = null;
    this.scrim = null;
  }

  private build(portrait: boolean): void {
    // The phone was turned while the page was still arriving: let the entrance land before the
    // page is rebuilt, or its tweens would go on writing to pieces that are gone.
    if (this.entering()) this.timeline?.progress(1);
    this.stopRotation();
    this.settle();
    this.clear();
    const orientation: IntroOrientation = portrait ? 'portrait' : 'landscape';
    const theme = this.theme;
    const accent = theme.accent;
    const family = theme.fonts.family ? { fontFamily: theme.fonts.family } : {};
    const k = portrait ? 1.4 : 1;
    const defaults = { cardWidth: this.opts.cardWidth, accent, padding: theme.padding };

    if (theme.scrim > 0) {
      this.scrim = new Graphics({ label: 'intro-scrim' });
      this.addChild(this.scrim);
    }
    const title = this.opts.title;
    if (title instanceof Container) {
      // The game's logo art in the title area: fitted in `arrange`, kept when the page is rebuilt.
      this.title = title;
      this.addChild(title);
    } else if (title) {
      const fill = theme.look === 'framed' ? introLinear([[0, 0xffffff], [0.55, theme.colors.pageTitle], [1, accent]]) : null;
      const words = label('display', title, { ...introType(theme.look), fontSize: portrait ? 104 : 96, fill: fill ?? theme.colors.pageTitle, ...family, ...theme.fonts.pageTitle });
      // One line, shrunk to the frame's width: a wrapped name would run into the line under it.
      const room = (portrait ? PORTRAIT : LANDSCAPE).width - 120;
      if (words.width > room) words.scale.set(room / words.width);
      this.title = new Container({ label: 'intro-title' });
      this.title.addChild(words);
      this.addChild(this.title);
    }
    if (this.opts.subtitle) {
      // The line under the title, between two flourishes in the accent (the plate look: the words alone).
      const words = label('caption', this.opts.subtitle, { ...introType(theme.look), fontSize: Math.round(30 * k), letterSpacing: 6 * k, fill: theme.colors.title, ...family, ...theme.fonts.subtitle });
      const sub = new Container({ label: 'intro-subtitle' });
      if (theme.look !== 'plate') sub.addChild(drawIntroFlourish(words.width + 44 * k, 110 * k, accent, k));
      sub.addChild(words);
      this.subtitle = sub;
      this.addChild(sub);
    }
    for (const e of this.extras) this.addChild(e);

    const layer = (this.cardLayer = new Container({ label: 'intro-cards' }));
    this.addChild(layer);
    const lookup = (texture: string | Texture): Texture | null => (typeof texture === 'string' ? (this.textures.get(texture) ?? null) : texture);
    const shown = this.shown();
    const reducedMotion = this.reduced();
    shown.forEach((c, index) => {
      if (isSlide(c)) {
        const design = resolveIntroCard(orientation, this.opts.card, c.card, defaults);
        const card = buildIntroCard({ slide: c, design, orientation, index, count: shown.length, lookup, theme, reducedMotion, ...(this.opts.cardClass ? { cardClass: this.opts.cardClass } : {}) });
        this.cards.push(card);
        this.sizes.push({ width: card.size.width, height: card.size.height });
        this.baseScale.push(1);
      } else {
        // The game's own card: scaled to the card width, and as tall as that makes it.
        const design = resolveIntroCard(orientation, this.opts.card, undefined, defaults);
        const bounds = c.getLocalBounds();
        const k = design.width / (bounds.width || design.width);
        this.cards.push(c);
        this.sizes.push({ width: design.width, height: (bounds.height || design.height) * k });
        this.baseScale.push(k);
      }
      layer.addChild(this.cards[index]!);
    });
    // One page at a time on a phone, turning by themselves.
    this.pageIndex = 0;

    const words = this.opts.continueLabel ?? (touchFirst() ? theme.prompt.tap : theme.prompt.click);
    const line = label('prompt', words, { ...introType(theme.look), fontSize: portrait ? 56 : 44, fill: theme.colors.prompt, ...family, ...theme.fonts.prompt });
    // A longer line in another language keeps to the frame: smaller type, never a second line.
    const promptRoom = (portrait ? PORTRAIT : LANDSCAPE).width - 120;
    if (line.width > promptRoom) line.style.fontSize = Math.floor((Number(line.style.fontSize) * promptRoom) / line.width);
    this.prompt = line;
    this.addChild(this.prompt);
    if (this.opts.dontShowAgain) {
      this.check = this.checkbox(this.opts.dontShowAgain.label ?? say('intro_dont_show'), accent, portrait ? 36 : 28);
      this.addChild(this.check);
    }
    // Pager dots under a paged layout: a phone shows one card at a time, the dots say how many.
    if (this.opts.carousel?.dots ?? theme.dots) {
      this.pager = new Graphics({ label: 'intro-pager' });
      this.addChild(this.pager);
    }
  }

  /** Put every piece where the layout says, for this screen. */
  private arrange(fit: Fit): void {
    const orientation = this.orientation;
    // The classic page is exactly as it always was; a layout the game names keeps its cards inside the frame.
    const classic: IntroLayout = { preset: orientation === 'portrait' ? 'carousel' : 'row', fit: this.opts.layout !== undefined };
    const L = resolveIntroLayout(pick(this.opts.layout, orientation) ?? classic, { design: fit.design, orientation, count: this.cards.length, sizes: this.sizes, extras: this.extras.length });
    const at = (obj: Container, p: Required<IntroPlacement>, k = 1): void => {
      const s = fit.toScreen(p.x, p.y);
      obj.position.set(s.x, s.y);
      obj.scale.set(fit.scale * p.scale * k);
    };
    if (this.scrim) drawIntroScrim(this.scrim, fit.width, fit.height, this.theme.scrim, this.theme.look === 'plate');
    if (this.title) at(this.title, L.title, this.title === this.opts.title ? this.titleFit(orientation) : 1);
    if (this.subtitle) at(this.subtitle, L.subtitle);
    this.extras.forEach((e, i) => at(e, L.extras[i]!));
    if (this.prompt) {
      at(this.prompt, L.prompt);
      // A breathing prompt aims at its old scale: start it again from the new one.
      if (this.ready && !this.finished && !this.leaving) this.breathe();
    }
    if (this.check) at(this.check, L.checkbox);

    // A page turn in flight ends where the old screen had it; the cards then take their new places.
    this.settle();
    this.pageCards = L.pages;
    if (this.pageIndex >= L.pages.length) this.pageIndex = 0;
    const onPage = new Set(L.pages[this.pageIndex]);
    const entering = this.entering();
    if (entering) this.stale = true;
    this.rest = this.cards.map((card, i) => {
      const p = L.cards[i]!;
      const s = fit.toScreen(p.x, p.y);
      const rest: Rest = { x: s.x, y: s.y, scale: fit.scale * p.scale * (this.baseScale[i] ?? 1), rotation: p.rotation, alpha: p.alpha };
      card.position.set(rest.x, rest.y);
      card.scale.set(rest.scale);
      card.zIndex = p.zIndex;
      card.visible = onPage.has(i);
      // The entrance owns a card's turn and alpha until it has landed (a card waiting for its
      // beat is already hidden by it).
      if (!entering) {
        card.rotation = rest.rotation;
        card.alpha = rest.alpha;
      }
      return rest;
    });
    if (this.pager) {
      at(this.pager, L.pager);
      this.drawPager();
    }
    this.logoPlace = L.logo;
  }

  /**
   * Move the logo where the layout wants it for the intro. It belongs to the game and lives in
   * another layer, so the place is worked out in its parent's units, and where the game had it is
   * remembered: the exit takes it back. A game that pins it again (on a resize) sets a new home.
   */
  private placeLogo(): void {
    const logo = this.opts.logo;
    const p = this.logoPlace;
    // On the way out the exit is taking it home: leave it be.
    if (!logo || !p || this.leaving) return;
    const now = { x: logo.x, y: logo.y, scaleX: logo.scale.x, scaleY: logo.scale.y, rotation: logo.rotation };
    const last = this.logoAt;
    const moved = !last || now.x !== last.x || now.y !== last.y || now.scaleX !== last.scaleX || now.scaleY !== last.scaleY || now.rotation !== last.rotation;
    // Moved, and not by the intro's own choreography: the game pinned it again.
    if (!last || (moved && !this.entering() && !tweens.isTweening(logo))) this.logoHome = now;
    const screen = this.toGlobal(this.fit.toScreen(p.x, p.y));
    const local = logo.parent ? logo.parent.toLocal(screen) : screen;
    const k = (this.fit.scale * p.scale) / screenScale(logo.parent);
    logo.position.set(local.x, local.y);
    logo.scale.set(k);
    logo.rotation = p.rotation;
    this.logoAt = { x: local.x, y: local.y, scaleX: k, scaleY: k, rotation: p.rotation };
  }

  private checkbox(text: string, accent: number, size: number): Container {
    const row = new Container();
    const box = new Graphics();
    const b = size * 1.2;
    const draw = (): void => {
      box.clear().roundRect(0, -b / 2, b, b, this.theme.radius === 0 ? 0 : 7).fill({ color: 0x08090c, alpha: 0.85 }).stroke({ color: 0xffffff, alpha: 0.85, width: 3 });
      if (this.dontShow) box.moveTo(b * 0.22, 0).lineTo(b * 0.42, b * 0.22).lineTo(b * 0.78, -b * 0.24).stroke({ color: accent, width: 5, ...(this.theme.radius === 0 ? { cap: 'butt' as const, join: 'miter' as const } : { cap: 'round' as const, join: 'round' as const }) });
    };
    draw();
    const caption = label('body', text, { ...introType(this.theme.look), fontSize: size, align: 'left' });
    caption.anchor.set(0, 0.5);
    caption.position.set(b + 14, 0);
    row.addChild(box, caption);
    row.pivot.set((b + 14 + caption.width) / 2, 0);
    row.eventMode = 'static';
    row.cursor = 'pointer';
    row.hitArea = new Rectangle(-10, -b / 2 - 10, b + 34 + caption.width, b + 20);
    row.on('pointertap', (e) => {
      e.stopPropagation();
      this.dontShow = !this.dontShow;
      draw();
    });
    return row;
  }

  // ── pages ───────────────────────────────────────────────────────────────────
  /** The page is up: the prompt breathes, the cards move gently, a paged layout starts turning by itself. */
  private idle(): void {
    this.breathe();
    this.startRotation();
    this.stopCards();
    for (const card of this.cards) {
      if (!(card instanceof IntroCard)) continue;
      const stop = card.idle();
      if (stop) this.cardStops.push(stop);
    }
  }

  /** The prompt waits for the player: it breathes (`fade`), and grows a little with it (`pulse`). */
  private breathe(): void {
    const p = this.prompt;
    if (!p) return;
    stopTweens(p, p.scale);
    const how = this.theme.prompt.motion;
    if (how === 'none') return;
    p.alpha = 1;
    tweens.to(p, { alpha: 0.4, duration: 0.85, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    // With reduced motion it only breathes.
    if (how === 'pulse' && !this.reduced()) tweens.to(p.scale, { x: p.scale.x * 1.07, y: p.scale.y * 1.07, duration: 0.85, yoyo: true, repeat: -1, ease: 'sine.inOut' });
  }

  private stopCards(): void {
    for (const stop of this.cardStops.splice(0)) stop();
  }

  /** The game's logo art in the title area: no larger than the area, never grown. */
  private titleFit(orientation: IntroOrientation): number {
    const art = this.title;
    if (!art) return 1;
    const b = art.getLocalBounds();
    const [w, h] = orientation === 'portrait' ? [940, 260] : [1100, 190];
    return Math.min(1, w / Math.max(1, b.width), h / Math.max(1, b.height));
  }

  private startRotation(): void {
    const every = this.opts.carousel?.rotateEvery ?? this.opts.rotateEvery ?? 2.6;
    if (this.pageCards.length < 2 || this.finished || every === false) return;
    this.carousel = tweens.delayedCall(every, () => {
      this.show((this.pageIndex + 1) % this.pageCards.length, 1);
      this.startRotation();
    });
  }

  private stopRotation(): void {
    this.carousel?.kill();
    this.carousel = null;
  }

  /** Finish a page turn in flight: the leaving cards hidden, the arriving ones in place. */
  private settle(): void {
    const turning = this.turning;
    this.turning = null;
    turning?.progress(1).kill();
  }

  private drawPager(): void {
    const g = this.pager;
    if (!g) return;
    const n = this.pageCards.length;
    g.visible = n > 1;
    drawIntroPager(g, n, this.pageIndex, this.theme.accent, this.theme.radius === 0);
  }

  /** Show page `next`: the cards on screen slide away one way, the new ones come in from the other. */
  private show(next: number, by: 1 | -1 = 1): void {
    if (next === this.pageIndex || !this.pageCards[next]) return;
    this.settle();
    const leaving = this.pageCards[this.pageIndex] ?? [];
    const arriving = this.pageCards[next]!;
    const reduced = this.reduced();
    // With reduced motion the pages cross-fade in place.
    const shift = reduced ? 0 : 90 * this.fit.scale * by;
    const tl = (this.turning = tweens.timeline());
    for (const i of leaving) {
      const card = this.cards[i];
      const rest = this.rest[i];
      if (!card || !rest) continue;
      tl.to(card, { alpha: 0, x: rest.x - shift, duration: reduced ? 0.2 : 0.3, ease: 'power2.in', onComplete: () => void ((card.visible = false), (card.x = rest.x)) }, 0);
    }
    for (const i of arriving) {
      const card = this.cards[i];
      const rest = this.rest[i];
      if (!card || !rest) continue;
      card.visible = true;
      tl.fromTo(card, { alpha: 0, x: rest.x + shift }, { alpha: rest.alpha, x: rest.x, duration: reduced ? 0.2 : 0.4, ease: 'power2.out' }, 0.2);
    }
    this.pageIndex = next;
    this.drawPager();
  }
}
