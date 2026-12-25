// The card of an intro page. What a card holds never changes: a picture (the slide's art, its
// badge, or an emblem), a caption and a text. How it looks is the game's, at three depths:
//
//   theme     the scene's `theme`: a built-in look (`plate`, `framed`, `glass`, `minimal`) and its colours,
//             radius, padding, fonts                                          → intro-theme.ts
//   design    `card` on the scene and on a slide: the back (the look, a panel, a texture or a
//             nine-slice, a painter such as a pixi-silk shape, any display object), the size,
//             where the picture and the text sit, per orientation
//   class     `cardClass`: your own subclass of `IntroCard`, which draws whatever it likes and
//             moves it on the page's beat (enter, idle, exit)
//
// A style is given once for every card (`IntroSceneOptions.card`) and again on a slide for that
// card alone; `landscape` / `portrait` inside either hold what differs between the two.
//
// Everything inside a card is measured from its top-left corner, in design units. The card
// itself is centred on its origin, so it spins, flips and scales around its middle.

import { Assets, Container, Graphics, NineSliceSprite, Sprite, type Text, type TextStyleOptions, type Texture } from 'pixi.js';
import { tweens, type Playback, type Timeline } from '../motion/clock';
import { drawPanel, label, PANEL_STYLES, type PanelName, type PanelStyle } from '../ui/components';
import type { TextRole } from '../ui/typography';
import type { IntroArea, IntroCardSize, IntroOrientation } from './intro-layout';
import { HIGHLIGHT_TAG, introHighlight, introType, keepLastWord, PORTRAIT_TYPE, resolveIntroTheme, type IntroResolvedTheme } from './intro-theme';
import { drawIntroBar, drawIntroEmblem, drawIntroGlow, drawIntroLookBack, drawIntroPlate, drawIntroRays, drawIntroShine, introClip, introInnerBox, introLinear } from './intro-looks';

export interface IntroSlide {
  title: string;
  /** What the feature does. Numbers (5,000×, ×2) are picked out; so are words between `**`. */
  text: string;
  /** Card art: a URL, a data URI, or an alias already in Pixi's cache (`sym-W`, a spritesheet frame). */
  image?: string;
  /** Shown big in place of art, e.g. `"5,000×"`. */
  badge?: string;
  /** This card's own design, over the scene's `card`. */
  card?: IntroCardStyle;
  /** This card drawn by a class of your own, over the scene's `cardClass`. */
  cardClass?: IntroCardClass;
}

export interface IntroInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What a painter is told about the card it paints. */
export interface IntroCardPaint {
  /** The card's size in design units. Draw from (0, 0), its top-left, to (width, height). */
  width: number;
  height: number;
  orientation: IntroOrientation;
  /** Which card this is, and of how many. */
  index: number;
  count: number;
  /** The card's accent colour (the theme's when the card has none). */
  accent: number;
  slide: IntroSlide;
  /** The page's theme: its look, colours, radius. */
  theme: IntroResolvedTheme;
  /** An empty Graphics already in the back's place: draw into it, or return your own object instead. */
  graphics: Graphics;
}

/**
 * Draws a card's back for the given size: into `card.graphics`, or by returning a display object
 * of its own (a `SilkGraphics`, a Sprite, a Spine). Called again when the orientation changes.
 */
export type IntroCardPainter = (card: IntroCardPaint) => Container | void;

/** A texture as the card's back. */
export interface IntroTextureBack {
  /** An alias already in Pixi's cache, a URL, or a Texture. */
  texture: string | Texture;
  /** Nine-slice insets in texture pixels (one number for all four): the corners keep their size, the
   *  rest stretches, so one texture fits any card. Without it the whole texture is stretched. */
  slice?: number | Partial<IntroInsets>;
  /** Texture pixels per design unit, for a sliced texture drawn larger than it shows. Default 1. */
  resolution?: number;
  /** How far the art reaches past the card's box (a baked shadow or glow), design units. Default 0. */
  outset?: number | Partial<IntroInsets>;
  /** The back when the texture cannot be loaded. Default: the theme's look. */
  fallback?: 'look' | PanelName | Partial<PanelStyle> | IntroCardPainter | false;
}

/**
 * The theme's look (`'look'`, the default), a panel (by name, or the `card` panel with changes), a
 * texture, a painter, a display object of the game's (one card only: use a painter for several),
 * or `false` for none.
 */
export type IntroCardBack = 'look' | PanelName | Partial<PanelStyle> | IntroTextureBack | IntroCardPainter | Container | false;

/** The box a card's art sits in, from the card's top-left corner. */
export interface IntroImageBox {
  /** Default: the look's (the top of the card; `framed` reaches above it). */
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /** `contain` shows all of the art; `cover` fills the box and is cut to it. Default `contain`. */
  fit?: 'contain' | 'cover';
  /** A recessed frame behind the art: on (the `inset` panel), off, or a panel style. Default off. */
  frame?: boolean | PanelName | Partial<PanelStyle>;
  /** Space between the box and the art. Default 0 (12 with a frame). */
  inset?: number;
  /** Cut the art to a shape: `box` (the frame's corners), `circle`, a corner radius, or your own
   *  mask for the given box. Default `none` (`box` with `cover`). */
  mask?: 'none' | 'box' | 'circle' | number | ((box: IntroArea) => Container);
}

/** Where a card's title or text goes, and how it is set. */
export interface IntroCardText {
  /** The anchor: the block's centre, or its left or right edge with that `align`. Default: centred in the card. */
  x?: number;
  /** The block's top. Default: under the picture (the title), under the title (the text). */
  y?: number;
  /** Wrap width. Default: the card's width less the padding. */
  width?: number;
  /** Default `center`. */
  align?: 'left' | 'center' | 'right';
  /** The typography role. Default `heading` for the title, `body` for the text. */
  role?: TextRole;
  /** Changes to the style: `fontSize`, `fill`, `letterSpacing`… (over the theme's fonts). */
  style?: Partial<TextStyleOptions>;
  /** Space above the block when it follows the piece before it. */
  gap?: number;
  /** The block is scaled down to this height. Default for the text: what is left of the card. */
  maxHeight?: number;
}

/** A card's design for one orientation. */
export interface IntroCardDesign {
  back?: IntroCardBack;
  /** Design units. Default 480 × 560 (760 × 900 in portrait). */
  width?: number;
  height?: number;
  /** Space kept clear at the card's edges. Default: the theme's (28, or 36 in portrait). */
  padding?: number;
  image?: IntroImageBox;
  title?: IntroCardText;
  body?: IntroCardText;
  /** The card's accent: its frame, its light, a painter's colour. Default: the theme's. */
  accent?: number;
  /** Multiplies the back's colours. */
  tint?: number;
}

/** A card's design, with what differs per orientation in `landscape` / `portrait`. */
export interface IntroCardStyle extends IntroCardDesign {
  landscape?: IntroCardDesign;
  portrait?: IntroCardDesign;
}

/** A design with its sizes worked out. */
export interface IntroResolvedCard extends IntroCardDesign {
  back: IntroCardBack;
  width: number;
  height: number;
  padding: number;
  image: IntroImageBox;
  title: IntroCardText;
  body: IntroCardText;
  /** The accent to paint with. */
  accent: number;
  /** The card (or the scene's `card`) named an accent itself. */
  ownAccent: boolean;
}

// The card's size and type, per orientation (portrait type is PORTRAIT_TYPE larger).
const CARD = {
  landscape: { width: 480, height: 560, padding: 26, title: 38, body: 26 },
  portrait: { width: 760, height: 900, padding: 34, title: 53, body: 36 },
} as const;

const PANEL_KEYS = Object.keys(PANEL_STYLES.card);
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

/**
 * The scene's `card` option as a style. It used to be a panel style (`{ fill, border, radius… }`)
 * and still may be: panel keys at the top level are the built-in back with those changes.
 */
export function introCardStyle(card: IntroCardStyle | Partial<PanelStyle> | undefined): IntroCardStyle {
  if (!card) return {};
  const style: Record<string, unknown> = {};
  const panel: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(card)) (PANEL_KEYS.includes(k) ? panel : style)[k] = v;
  if (Object.keys(panel).length && style.back === undefined) style.back = panel;
  return style as IntroCardStyle;
}

/** The scene's defaults under every card: its old `cardWidth` and `accent`, and the theme's padding. */
export interface IntroCardDefaults {
  cardWidth?: number | undefined;
  accent?: number | undefined;
  /** Landscape design units; portrait is 1.3× that. */
  padding?: number | undefined;
}

/** The design of one card in one orientation: the defaults, the scene's style, then the slide's. */
export function resolveIntroCard(
  orientation: IntroOrientation,
  scene: IntroCardStyle | Partial<PanelStyle> | undefined,
  slide: IntroCardStyle | undefined,
  defaults: IntroCardDefaults = {},
): IntroResolvedCard {
  const base = CARD[orientation];
  const sceneStyle = introCardStyle(scene);
  const layers: IntroCardDesign[] = [sceneStyle, sceneStyle[orientation] ?? {}, slide ?? {}, slide?.[orientation] ?? {}];
  const out: IntroResolvedCard = {
    back: 'look',
    width: defaults.cardWidth ?? base.width,
    height: base.height,
    padding: defaults.padding === undefined ? base.padding : orientation === 'portrait' ? Math.round(defaults.padding * 1.3) : defaults.padding,
    image: {},
    title: {},
    body: {},
    accent: defaults.accent ?? 0xffffff,
    ownAccent: false,
  };
  for (const layer of layers) {
    const { image, title, body, accent, ...rest } = layer as IntroCardStyle;
    // `landscape` / `portrait` are layers of their own, already in the list.
    delete rest.landscape;
    delete rest.portrait;
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) (out as unknown as Record<string, unknown>)[k] = v;
    if (image) out.image = { ...out.image, ...image };
    if (title) out.title = { ...out.title, ...title };
    if (body) out.body = { ...out.body, ...body };
    if (accent !== undefined) {
      out.accent = accent;
      out.ownAccent = true;
    }
  }
  return out;
}

/** Every texture a card style may ask for by name, in either orientation (a back, a fallback has none). */
export function introCardTextures(scene: IntroCardStyle | Partial<PanelStyle> | undefined, slide: IntroSlide): string[] {
  const names = new Set<string>();
  if (slide.image) names.add(slide.image);
  const sceneStyle = introCardStyle(scene);
  for (const d of [sceneStyle, sceneStyle.landscape, sceneStyle.portrait, slide.card, slide.card?.landscape, slide.card?.portrait]) {
    const back = d?.back;
    if (isTextureBack(back) && typeof back.texture === 'string') names.add(back.texture);
  }
  return [...names];
}

/**
 * A texture by alias or URL: an alias already in Pixi's cache is used as it is (a spritesheet
 * frame, a preloaded asset), anything else is loaded. `null` when it cannot be had: the card
 * then shows its badge, or the look in place of a texture back.
 */
export async function loadIntroTexture(name: string): Promise<Texture | null> {
  try {
    if (Assets.cache.has(name)) return Assets.get<Texture>(name) ?? null;
    return (await Assets.load<Texture>(name)) ?? null;
  } catch {
    return null;
  }
}

const isTextureBack = (back: unknown): back is IntroTextureBack => isPlain(back) && 'texture' in back;

function insets(v: number | Partial<IntroInsets> | undefined): IntroInsets {
  if (typeof v === 'number') return { left: v, top: v, right: v, bottom: v };
  return { left: v?.left ?? 0, top: v?.top ?? 0, right: v?.right ?? 0, bottom: v?.bottom ?? 0 };
}

/** Finds a loaded texture: by name in what the scene loaded, or the Texture itself. */
export type IntroTextureLookup = (texture: string | Texture) => Texture | null;

/** What `paintIntroBack` needs to know about the card. Without a theme it paints the default one. */
export type IntroBackCard = Omit<IntroCardPaint, 'graphics' | 'theme'> & { theme?: IntroResolvedTheme; ownAccent?: boolean };

/** The back of a card as a display object in card space (top-left at the origin), or null for none. */
export function paintIntroBack(back: IntroCardBack, card: IntroBackCard, lookup: IntroTextureLookup): Container | null {
  if (back === false) return null;
  const { width: w, height: h } = card;
  const theme = card.theme ?? resolveIntroTheme(undefined);
  if (back === 'look') {
    const k = card.orientation === 'portrait' ? PORTRAIT_TYPE : 1;
    // A card with an accent of its own wears it on its frame and in its light.
    const t = card.ownAccent ? { ...theme, colors: { ...theme.colors, frame: card.accent, glow: card.accent } } : theme;
    return drawIntroLookBack(theme.look, { width: w, height: h, k, theme: t, accent: card.accent });
  }
  if (back instanceof Container) return back;
  if (typeof back === 'function') {
    const graphics = new Graphics();
    try {
      const own = back({ width: w, height: h, orientation: card.orientation, index: card.index, count: card.count, accent: card.accent, slide: card.slide, theme, graphics });
      if (!own || own === graphics) return graphics;
      graphics.destroy();
      return own;
    } catch (err) {
      // A painter that cannot draw (a renderer its library does not support) must not take the
      // intro down with it: the card gets the theme's look.
      console.warn('[artubeplate] the intro card painter failed; the card gets the theme`s look', err);
      graphics.destroy();
      return paintIntroBack('look', card, lookup);
    }
  }
  if (isTextureBack(back)) {
    const texture = lookup(back.texture);
    if (!texture) return paintIntroBack(back.fallback ?? 'look', card, lookup);
    const out = insets(back.outset);
    const [bw, bh] = [w + out.left + out.right, h + out.top + out.bottom];
    if (back.slice === undefined) {
      const sprite = new Sprite(texture);
      sprite.position.set(-out.left, -out.top);
      sprite.setSize(bw, bh);
      return sprite;
    }
    const s = insets(back.slice);
    const r = Math.max(0.01, back.resolution ?? 1);
    const sliced = new NineSliceSprite({ texture, leftWidth: s.left, topHeight: s.top, rightWidth: s.right, bottomHeight: s.bottom, width: bw * r, height: bh * r });
    sliced.position.set(-out.left, -out.top);
    sliced.scale.set(1 / r);
    return sliced;
  }
  // A card with an accent of its own wears it on the panel's border.
  const style = card.ownAccent ? { ...(typeof back === 'string' ? PANEL_STYLES[back] : { ...PANEL_STYLES.card, ...back }), border: card.accent, borderAlpha: 0.7 } : back;
  return drawPanel(new Graphics(), 0, 0, w, h, style);
}

// ── the card class ──────────────────────────────────────────────────────────

/** Everything a card is built from. */
export interface IntroCardContext {
  slide: IntroSlide;
  /** This card's design for this orientation: size, padding, back, picture box, text, accent. */
  design: IntroResolvedCard;
  theme: IntroResolvedTheme;
  orientation: IntroOrientation;
  /** Which card this is, and of how many. */
  index: number;
  count: number;
  /** The slide's picture, loaded. Null when the slide has none, or it could not be had. */
  picture: Texture | null;
  /** Any other texture the scene loaded, by name. */
  lookup: IntroTextureLookup;
  /** The player asked for less motion: `enter` and `idle` should keep still. */
  reducedMotion: boolean;
}

/** Stops what `idle()` started. */
export type IntroStop = () => void;

/** A card class: `IntroCard` or your subclass of it. */
export type IntroCardClass = new (ctx: IntroCardContext) => IntroCard;

/** Where the default card puts its pieces, design units from its top-left. */
export interface IntroCardSlots {
  picture: IntroArea;
  /** The caption's top. */
  titleY: number;
}

/**
 * A card of the intro page, centred on its origin. The default card draws the theme's look; a
 * class of your own extends it and changes what it needs:
 *
 *   class GoldCard extends IntroCard {
 *     protected override drawBack() { return new NineSliceSprite({ texture: Assets.get('frame'), … }); }
 *   }
 *   new IntroScene({ cards, cardClass: GoldCard });
 *
 * The scene builds a card with `new`, then calls `draw()` once. It owns the card's place, scale,
 * turn and alpha (the layout and the entrance); the card owns what is inside `face`, and moves it
 * in `enter` (on the entrance's timeline), `idle` (while the page waits) and `exit`.
 */
export class IntroCard extends Container {
  readonly ctx: IntroCardContext;
  /** The card's size, design units: the layout places and scales it by this. */
  readonly size: IntroCardSize;
  /** What the card draws, from its top-left corner (0, 0) to (width, height). It hangs on the card's centre. */
  readonly face: Container;
  /** The pieces, once drawn (null when the card has none): what the motion hooks move. */
  back: Container | null = null;
  light: Container | null = null;
  picture: Container | null = null;
  title: Text | null = null;
  text: Text | null = null;
  /** The light behind the picture, its rays, and the shine that runs over the card. */
  protected glow: Container | null = null;
  protected rays: Container | null = null;
  protected shine: Container | null = null;
  private moving: Playback[] = [];

  constructor(ctx: IntroCardContext) {
    super({ label: 'intro-card' });
    this.ctx = ctx;
    this.size = { width: ctx.design.width, height: ctx.design.height };
    this.face = new Container({ label: 'intro-card-face' });
    this.face.position.set(-this.size.width / 2, -this.size.height / 2);
    this.addChild(this.face);
  }

  /** 1 in landscape, the portrait type scale upright: spacing and type grow with it. */
  protected get k(): number {
    return this.ctx.orientation === 'portrait' ? PORTRAIT_TYPE : 1;
  }

  /** Draw the card: the back, the light, the picture, the caption and the text. Called once by the scene. */
  draw(): void {
    const slots = this.slots();
    this.back = this.add(this.drawBack());
    this.light = this.add(this.drawLight(slots.picture));
    this.add(this.drawPictureFrame(slots.picture));
    this.picture = this.add(this.drawPicture(slots.picture));
    this.drawWords(slots);
  }

  /** Where the pieces go: the design's own boxes first, else the look's. */
  protected slots(): IntroCardSlots {
    const { design, theme } = this.ctx;
    const { width: w, height: h, padding: pad } = design;
    const k = this.k;
    const img = design.image;
    // A picture in a recessed frame (`image.frame`) sits inside the card, the classic way.
    const boxed = img.frame !== undefined && img.frame !== false;
    const bleed = boxed ? 0 : theme.bleed * h;
    const framed = theme.look === 'framed' && !boxed;
    const zone = Math.round(h * (framed ? 0.44 : 0.42));
    const side = Math.round(w * 0.17);
    const box: IntroArea = framed
      ? { x: side, y: -bleed, width: w - side * 2, height: zone + bleed - 8 * k }
      : { x: pad, y: pad - bleed, width: w - pad * 2, height: zone + bleed };
    const picture: IntroArea = { x: img.x ?? box.x, y: img.y ?? box.y, width: img.width ?? box.width, height: img.height ?? box.height };
    const below = picture.y + picture.height;
    return { picture, titleY: design.title.y ?? below + (design.title.gap ?? (framed ? 22 : 20) * k) };
  }

  /** The back (by default the design's `back`: the theme's look). Return null for none. */
  protected drawBack(): Container | null {
    const { design, slide, orientation, index, count, theme, lookup } = this.ctx;
    let back = design.back;
    // A display object can dress one card only: on a second card it would leave the first bare.
    if (back instanceof Container && back.parent && back.parent !== this.face) {
      console.warn('[artubeplate] an intro card back that is a display object can dress one card; pass a painter for several');
      back = 'look';
    }
    const out = paintIntroBack(back, { width: design.width, height: design.height, orientation, index, count, accent: design.accent, slide, theme, ownAccent: design.ownAccent }, lookup);
    if (out && design.tint !== undefined) out.tint = design.tint;
    return out;
  }

  /**
   * The inside of the back, from the card's top-left: where the light, the shine and the name
   * plate may go. Default: inside the look's frame. A class with a back of its own says where its
   * frame ends.
   */
  protected innerBox(): IntroArea & { radius: number } {
    const { theme, design } = this.ctx;
    return introInnerBox(theme.look, { width: design.width, height: design.height, k: this.k, theme });
  }

  /** The light behind the picture: a glow, rays (`theme.rays`), the shine that runs over the card. Kept inside `innerBox()`. */
  protected drawLight(box: IntroArea): Container | null {
    const { theme, design } = this.ctx;
    // A back the design brings (a texture, a painter) brings its own light; a class that draws its own back keeps this one.
    if (design.back !== 'look') return null;
    // The plate look is a flat rect: no light behind the picture.
    if (theme.look === 'plate') return null;
    const color = design.ownAccent ? design.accent : theme.colors.glow;
    const clip = introClip(this.innerBox(), 'intro-card-light');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const radius = Math.max(box.width, box.height) * 0.62;
    if (theme.rays) {
      this.rays = drawIntroRays(radius * 1.7, color, 16, 0.2);
      this.rays.position.set(cx, cy);
      clip.addChild(this.rays);
    }
    this.glow = drawIntroGlow(radius, color, theme.look === 'framed' ? 0.5 : 0.36);
    this.glow.position.set(cx, cy);
    clip.addChild(this.glow);
    if (theme.idle) {
      this.shine = drawIntroShine(design.width * 0.32, design.height * 1.3);
      this.shine.position.set(-design.width, design.height / 2);
      clip.addChild(this.shine);
    }
    return clip;
  }

  /** The recessed frame behind the art, when the design asks for one (`image.frame`). */
  protected drawPictureFrame(box: IntroArea): Container | null {
    const f = this.ctx.design.image.frame;
    if (f === undefined || f === false) return null;
    const style: PanelStyle = f === true ? PANEL_STYLES.inset : typeof f === 'string' ? PANEL_STYLES[f] : { ...PANEL_STYLES.inset, ...f };
    return drawPanel(new Graphics(), box.x, box.y, box.width, box.height, style);
  }

  /** The picture: the slide's art in its box, else its badge, else an emblem in the accent. */
  protected drawPicture(box: IntroArea): Container {
    const { slide, picture: texture, design, theme } = this.ctx;
    const img = design.image;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    if (texture) {
      const cover = img.fit === 'cover';
      const framed = img.frame !== undefined && img.frame !== false;
      const inset = img.inset ?? (framed && !cover ? 12 : 0);
      const [iw, ih] = [box.width - inset * 2, box.height - inset * 2];
      const art = new Sprite(texture);
      art.label = 'intro-card-picture';
      art.anchor.set(0.5);
      art.scale.set((cover ? Math.max : Math.min)(iw / texture.width, ih / texture.height));
      art.position.set(cx, cy);
      const shape = img.mask ?? (cover ? 'box' : 'none');
      if (shape !== 'none') {
        const inner: IntroArea = { x: box.x + inset, y: box.y + inset, width: iw, height: ih };
        let mask: Container;
        if (typeof shape === 'function') mask = shape(inner);
        else if (shape === 'circle') mask = new Graphics().ellipse(inner.x + iw / 2, inner.y + ih / 2, iw / 2, ih / 2).fill(0xffffff);
        else {
          // `box` follows the frame's corners, so covered art sits flush in it.
          const frameRadius = framed ? (typeof img.frame === 'object' ? (img.frame.radius ?? PANEL_STYLES.inset.radius) : PANEL_STYLES.inset.radius) : theme.radius * this.k;
          const radius = typeof shape === 'number' ? shape : Math.max(0, frameRadius - inset);
          mask = new Graphics().roundRect(inner.x, inner.y, iw, ih, Math.min(radius, iw / 2, ih / 2)).fill(0xffffff);
        }
        this.face.addChild(mask);
        art.mask = mask;
      }
      return art;
    }
    if (slide.badge) {
      const framed = theme.look === 'framed';
      const accent = design.ownAccent ? design.accent : theme.accent;
      const fill = framed ? introLinear([[0, 0xffffff], [0.45, theme.colors.highlight], [1, accent]]) : null;
      const badge = label('badge', slide.badge, { ...introType(theme.look), fontSize: Math.round(box.height * 0.4), ...(fill ? { fill } : {}), ...(theme.fonts.family ? { fontFamily: theme.fonts.family } : {}) });
      badge.label = 'intro-card-badge';
      badge.position.set(cx, cy);
      if (badge.width > box.width * 0.94) badge.scale.set((box.width * 0.94) / badge.width);
      return badge;
    }
    const emblem = drawIntroEmblem(Math.min(box.width, box.height) * 0.36, design.ownAccent ? design.accent : theme.accent);
    emblem.position.set(cx, cy);
    return emblem;
  }

  /** The caption and the text, with the look's plate (`framed`) or bar (`glass`, `minimal`) between them. */
  protected drawWords(slots: IntroCardSlots): void {
    const { design, theme } = this.ctx;
    const { width: w, height: h, padding: pad } = design;
    const k = this.k;
    const framed = theme.look === 'framed';
    const accent = design.ownAccent ? design.accent : theme.accent;
    // The name plate: the framed look's own back, with the caption where the look puts it.
    const plate = framed && design.back === 'look' && design.title.y === undefined;
    const plateGap = plate ? 15 * k : 0;
    const title = this.drawTitle(slots.titleY + plateGap);
    let below = title.y + title.height;
    if (plate) {
      const inner = this.innerBox();
      this.add(drawIntroPlate(inner.x, slots.titleY, inner.width, title.height + plateGap * 2, accent, k));
      below = slots.titleY + title.height + plateGap * 2;
    } else if (!framed && design.title.y === undefined) {
      const bar = drawIntroBar(this.anchorX(design.title), below + 12 * k, 56 * k, 5 * k, accent, theme.radius === 0);
      if (design.title.align === 'left' || design.title.align === 'right') bar.x += ((design.title.align === 'left' ? 1 : -1) * 56 * k) / 2;
      this.add(bar);
      below += 17 * k;
    }
    this.title = this.add(title);
    const y = design.body.y ?? below + (design.body.gap ?? 16 * k);
    const room = design.body.maxHeight ?? h - pad - y;
    const text = (this.text = this.add(this.drawText(y, room)));
    // A short text sits in the middle of the room it has, not at its top with a gap under it.
    if (text && design.body.y === undefined && design.body.maxHeight === undefined && text.height < room) text.y = y + Math.round((room - text.height) / 2);
  }

  /** The caption at `y` (its top). */
  protected drawTitle(y: number): Text {
    const { design, theme, slide } = this.ctx;
    const spec = design.title;
    const framed = theme.look === 'framed';
    const fill = framed ? introLinear([[0, 0xffffff], [1, theme.colors.title]]) : null;
    return this.setText('heading', slide.title, spec, { fill: fill ?? theme.colors.title, letterSpacing: 2 * this.k, ...theme.fonts.title, fontSize: this.typeSize(CARD.landscape.title, theme.fonts.title) }, y);
  }

  /** The text at `y`, scaled down to `maxHeight` when it is longer. Numbers are picked out in the highlight colour. */
  protected drawText(y: number, maxHeight: number): Text {
    const { design, theme, slide } = this.ctx;
    const marked = introHighlight(slide.text, theme.highlight);
    const hi = { fill: theme.colors.highlight, fontWeight: '800' as const };
    const tags = marked.tagged ? { tagStyles: { [HIGHLIGHT_TAG]: hi, [HIGHLIGHT_TAG.toUpperCase()]: hi } } : {};
    return this.setText('body', keepLastWord(marked.text), { ...design.body, maxHeight }, { fill: theme.colors.text, ...tags, ...theme.fonts.text, fontSize: this.typeSize(CARD.landscape.body, theme.fonts.text) }, y);
  }

  /** A text in a role, set by the design's spec over the look's style. */
  protected setText(role: TextRole, content: string, spec: IntroCardText, look: Partial<TextStyleOptions>, y: number): Text {
    const { design, theme } = this.ctx;
    const align = spec.align ?? 'center';
    const wrap = spec.width ?? design.width - design.padding * 2;
    const t = label(spec.role ?? role, content, {
      ...introType(theme.look),
      ...look,
      ...(theme.fonts.family ? { fontFamily: theme.fonts.family } : {}),
      wordWrap: true,
      wordWrapWidth: wrap,
      ...(align === 'center' ? {} : { align }),
      ...spec.style,
    });
    t.anchor.set(align === 'left' ? 0 : align === 'right' ? 1 : 0.5, 0);
    t.position.set(this.anchorX(spec), y);
    if (spec.maxHeight !== undefined && spec.maxHeight > 0 && t.height > spec.maxHeight) t.scale.set(spec.maxHeight / t.height);
    return t;
  }

  /** A type size for this orientation: the theme's (landscape) or the look's. */
  protected typeSize(landscape: number, font?: Partial<TextStyleOptions>): number {
    const size = typeof font?.fontSize === 'number' ? font.fontSize : landscape;
    return this.ctx.orientation === 'portrait' ? Math.round(size * PORTRAIT_TYPE) : size;
  }

  /** Where a text block's anchor goes across the card. */
  protected anchorX(spec: IntroCardText): number {
    const { width: w, padding: pad } = this.ctx.design;
    return spec.x ?? (spec.align === 'left' ? pad : spec.align === 'right' ? w - pad : w / 2);
  }

  /** Add to the face (null passes through). */
  protected add<T extends Container>(piece: T | null): T | null {
    if (piece) this.face.addChild(piece);
    return piece;
  }

  // ── motion ────────────────────────────────────────────────────────────────

  /**
   * The card's part of the entrance, on the page's timeline. `at` is when the scene's move has
   * brought the card in (it is on screen from then). Default: the picture pops and a shine runs
   * over the card. Not called with your own entrance function: call it from there if you like.
   */
  enter(tl: Timeline, at: number): void {
    // A card arrives as it is: its picture pops and its shine runs only when the theme asks for
    // motion inside the cards (`theme.idle`).
    if (this.ctx.reducedMotion || !this.ctx.theme.idle) return;
    const pic = this.picture;
    if (pic) {
      const { x, y } = pic.scale;
      tl.fromTo(pic.scale, { x: x * 0.55, y: y * 0.55 }, { x, y, duration: 0.5, ease: 'back.out(2.4)', immediateRender: false }, at);
    }
    if (this.shine) tl.fromTo(this.shine, { x: -this.size.width * 0.4 }, { x: this.size.width * 1.4, duration: 0.8, ease: 'power2.inOut', immediateRender: false }, at + 0.15);
  }

  /**
   * Gentle motion while the page waits for the player; return what stops it. Default (with
   * `theme.idle`): the picture floats, its light breathes, the rays turn, a shine runs over the
   * card now and then. Nothing with reduced motion.
   */
  idle(): IntroStop | void {
    if (!this.ctx.theme.idle || this.ctx.reducedMotion) return;
    const i = this.ctx.index;
    const k = this.k;
    const w = this.size.width;
    const moves: Playback[] = [];
    if (this.picture) moves.push(tweens.to(this.picture, { y: this.picture.y - 8 * k, duration: 1.8, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: i * 0.35 }));
    if (this.glow) moves.push(tweens.to(this.glow, { alpha: 0.55, duration: 2.1, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: i * 0.3 }));
    if (this.rays) moves.push(tweens.to(this.rays, { rotation: `+=${Math.PI * 2}`, duration: 48, ease: 'none', repeat: -1 }));
    if (this.shine) {
      const sweep = tweens.timeline({ repeat: -1, repeatDelay: 3.6, delay: 1.2 + i * 0.6 });
      sweep.fromTo(this.shine, { x: -w * 0.4 }, { x: w * 1.4, duration: 1.1, ease: 'power2.inOut' });
      moves.push(sweep);
    }
    this.moving.push(...moves);
    return () => {
      for (const m of moves) m.kill();
      this.moving = this.moving.filter((m) => !moves.includes(m));
    };
  }

  /** The card's part of the exit, on the timeline `morph()` plays. `at` is when its move starts. Default: nothing. */
  exit(_tl: Timeline, _at: number): void {}

  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    for (const m of this.moving.splice(0)) m.kill();
    tweens.killTweensOf([this.picture, this.picture?.scale, this.glow, this.rays, this.shine]);
    // A back the game handed in is the game's: it is taken off, not destroyed.
    const own = this.ctx.design.back;
    if (own instanceof Container && own.parent === this.face) this.face.removeChild(own);
    super.destroy(options);
  }
}

export interface IntroCardBuild {
  slide: IntroSlide;
  design: IntroResolvedCard;
  orientation: IntroOrientation;
  index: number;
  count: number;
  /** The textures the scene loaded (`null`: could not be had). */
  lookup: IntroTextureLookup;
  /** Default: the default theme (`framed`). */
  theme?: IntroResolvedTheme;
  /** Default `IntroCard`. */
  cardClass?: IntroCardClass;
  reducedMotion?: boolean;
}

/** Build and draw a card, centred on its origin: the slide's class (or the given one, or `IntroCard`). */
export function buildIntroCard({ slide, design, orientation, index, count, lookup, theme, cardClass, reducedMotion }: IntroCardBuild): IntroCard {
  const Card = slide.cardClass ?? cardClass ?? IntroCard;
  const card = new Card({
    slide,
    design,
    theme: theme ?? resolveIntroTheme(undefined),
    orientation,
    index,
    count,
    picture: slide.image ? lookup(slide.image) : null,
    lookup,
    reducedMotion: !!reducedMotion,
  });
  card.draw();
  return card;
}
