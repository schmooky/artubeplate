// The Silk HUD: the bar painted with pixi-silk on the game's canvas.
//
// How it is put together:
//   - the HTML bar (open-slot-ui) stays mounted as the layout, input, keyboard and accessibility
//     layer, made invisible by a stylesheet scoped to `[data-paint="silk"]` on the HUD root;
//   - a DomMirror reads what the browser laid out into boxes, texts and glyphs (mirror.ts);
//   - the bar itself is one SilkGraphics; every button is a small container of its own, so a
//     press, a tilt or a spinning glyph is a transform and never a repaint.
//
// What it costs: the mirror reads the DOM only after something changed (a mutation, a resize, a
// pointer state, a CSS transition in flight), and a group is repainted only when its key (what it
// would draw, in quarter pixels) changed. An idle bar does no work per frame beyond one branch.
//
// What a game can change: the theme (press, hover, glow, fonts), a `filter` over every prim
// (recolour, drop, restyle), a painter per control, or a whole skin per control: any display
// object behind `HudButtonSkin`, a Spine button among them (`@artubeplate/core/spine`).

import { Container, Graphics, Sprite, Texture, type Ticker } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { guardSilkGlyphs } from '../silk/glyph-guard';
import { signal, type ReadSignal } from 'pixi-silk/signal';
import { SdfAtlas } from 'pixi-silk/text';
import type { GameStage } from '../pixi/stage';
import type { HudButtonSkin, HudButtonState } from '../spine/types';
import { DEFAULT_MIRROR, DomMirror, MARK, primKey, type ControlInfo, type IconPrim, type MirrorOptions, type Prim } from './mirror';
import { paintPrims, type PaintTheme } from './paint';
import { parseColor, type Rgba } from './css';

export interface SilkHudTheme extends PaintTheme {
  /** Scale of a button while it is pressed. 1 turns the squash off. Default 0.94. */
  press: number;
  /** White laid over a hovered button, 0..1. Default 0.08. */
  hover: number;
  /** Turns per second of the spin glyph while a round runs. 0 keeps it still. Default 0.8. */
  spinRate: number;
  /** A soft light behind the spin button while it can be pressed. Null, the default: none. */
  glow: { color: number; alpha: number; blur: number; spread: number; breathe: number } | null;
  /** The soft shadow under every button with a face. Null for none. */
  lift: { color: number; alpha: number; blur: number; y: number } | null;
  /**
   * Keep every painted group as a texture, so a frame in which nothing changed draws a few
   * sprites and runs no vector shader at all. Default true. Turn it off to compare, or on a
   * device short of texture memory (the bar's texture is the bar's size at the canvas resolution).
   */
  cache: boolean;
}

export const DEFAULT_SILK_HUD_THEME: SilkHudTheme = {
  tabularNumbers: true,
  shadowBlur: 0.5,
  press: 0.94,
  hover: 0.08,
  spinRate: 0.8,
  glow: null,
  lift: { color: 0x000000, alpha: 0.35, blur: 6, y: 3 },
  cache: true,
};

/** Names for the bar's buttons, so a game says `spin` and not three element ids. */
export const HUD_CONTROLS: Record<string, Record<string, string>> = {
  spin: { PlaceBetBtn: 'play', StopBtn: 'stop', StopAutoplayBtn: 'auto' },
  buy: { FeatureBuyToggle: '' },
  menu: { MainMenuToggle: '' },
  autoplay: { StartAutoplayBtn: '', AutoplayBtn: '' },
  betUp: { BetAmountIncrease: '' },
  betDown: { BetAmountDecrease: '' },
};

const aliasOf = (id: string): { name: string; mode: string } => {
  for (const [name, ids] of Object.entries(HUD_CONTROLS)) if (id in ids) return { name, mode: ids[id]! };
  return { name: id, mode: '' };
};

/** What a painter or a snapshot is told about one control. */
export interface HudControlView {
  /** The element's id (`PlaceBetBtn`). */
  id: string;
  /** Its name in `HUD_CONTROLS` (`spin`), else the id. */
  name: string;
  /** The face it shows: `play` | `stop` | `auto` for the spin button, `''` otherwise. */
  mode: string;
  state: HudButtonState;
  /** A round is running. */
  busy: boolean;
  active: boolean;
  /** Centre on the stage, and size before rotation and scale. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  alpha: number;
}

/** Draws one control's face into `g`, whose origin is the control's centre. Return false to fall back to the mirrored look. */
export type HudPainter = (g: SilkGraphics, control: HudControlView, prims: readonly Prim[]) => boolean | void;

export interface SilkHudOptions extends Partial<MirrorOptions> {
  theme?: Partial<SilkHudTheme>;
  /** Changes or drops a prim before it is painted (return null to drop it). */
  filter?: (prim: Prim) => Prim | null | void;
  /** A custom face per control, by name (`spin`) or element id. */
  painters?: Record<string, HudPainter>;
  /** A custom display object per control, by name or element id: a Spine button, a sprite sheet. */
  skins?: Record<string, HudButtonSkin>;
  /**
   * HTML panels that dim the game but sit under the HTML bar (open-slot-ui's autoplay sheet). The
   * painted bar is on the canvas, under every HTML element, so their background would dim it too:
   * it is taken off the page and painted on the canvas under the bar instead, in the panel's own
   * box and following its opacity. Default `['#AutoplayNav']`.
   */
  underlays?: readonly string[];
}

export interface SilkHudSnapshot {
  controls: HudControlView[];
  /** The texts on the bar, by the element they came from (`BalanceValue: '€1,000.00'`). */
  texts: Record<string, string>;
  prims: number;
  /** How often the DOM was read and how often a group was repainted, since mount. */
  syncs: number;
  repaints: number;
}

export interface SilkHud {
  /** The container on the stage's HUD layer. */
  readonly view: Container;
  readonly theme: SilkHudTheme;
  /** Groups repainted in the last second: 0 on an idle bar. For a dev meter. */
  readonly repaintRate: ReadSignal<number>;
  /** What is on the bar now: for tests and dev tools. Reads the DOM afresh. */
  snapshot(): SilkHudSnapshot;
  /** Read the DOM again and repaint what changed (after a change no observer can see). */
  refresh(): void;
  setTheme(theme: Partial<SilkHudTheme>): void;
  /** Put a skin on a control, or take it off with null. */
  setSkin(name: string, skin: HudButtonSkin | null): void;
  destroy(): void;
}

/** Marks an underlay panel (`SilkHudOptions.underlays`); "peek" lets its own background show for one read. */
const UNDERLAY = 'data-silk-underlay';

/** The stylesheet that makes the HTML bar invisible without taking it out of layout or input. */
export const SILK_HUD_CSS = `
[data-paint="silk"] [${MARK}="hide"] { filter: opacity(0) !important; }
[data-paint="silk"] [${UNDERLAY}=""] { background-color: transparent !important; background-image: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
[data-paint="silk"] [${MARK}="chain"] { background-color: transparent !important; background-image: none !important; border-color: transparent !important; box-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
`;

const STYLE_ID = 'artubeplate-silk-hud';
/** How long the DOM is re-read every frame after a change: CSS transitions move things for a while. */
const HOT_MS = 450;

interface Group {
  id: string;
  box: Container;
  glow: SilkGraphics | null;
  face: SilkGraphics;
  glyph: SilkGraphics;
  sprites: Container | null;
  key: string;
  press: number;
  turn: number;
  skin: HudButtonSkin | null;
  skinKey: string;
  info: ControlInfo | null;
  view: HudControlView | null;
}

/** Glyphs the vector table lacks: the element's own CSS mask drawn once into a texture, white, tinted per use. */
const maskTextures = new Map<string, Texture | null>();
function maskTexture(mask: string, onReady: () => void): Texture | null {
  const url = mask.match(/url\((['"]?)(.*?)\1\)/)?.[2];
  if (!url) return null;
  const hit = maskTextures.get(url);
  if (hit !== undefined) return hit;
  maskTextures.set(url, null);
  const img = new Image();
  img.onload = (): void => {
    const side = 96;
    const cv = document.createElement('canvas');
    cv.width = cv.height = side;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, side, side);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, side, side);
    maskTextures.set(url, Texture.from(cv));
    onReady();
  };
  img.src = url.replace(/\\(["'])/g, '$1');
  return null;
}

export function mountSilkHud(stage: GameStage, hud: { root: HTMLElement }, options: SilkHudOptions = {}): SilkHud {
  const root = hud.root;
  const doc = root.ownerDocument;
  const theme: SilkHudTheme = { ...DEFAULT_SILK_HUD_THEME, ...options.theme };
  const mirror = new DomMirror(root, stage.app.canvas as HTMLElement, {
    roots: options.roots ?? DEFAULT_MIRROR.roots,
    keep: options.keep ?? DEFAULT_MIRROR.keep,
    controls: options.controls ?? DEFAULT_MIRROR.controls,
  });
  const painters = options.painters ?? {};
  const skins = new Map<string, HudButtonSkin>(Object.entries(options.skins ?? {}));

  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = SILK_HUD_CSS;
    doc.head.appendChild(style);
  }

  // pixi-silk 1.6 leaves shapes without text on a dead atlas texture when the atlas grows.
  const unguard = guardSilkGlyphs(stage.app);
  const view = new Container({ label: 'artubeplate:silk-hud' });
  // One graphic per mirrored subtree (the strip at the top, the bar at the bottom), so each
  // cached texture is as small as what it shows and not the whole screen.
  const bases: Array<{ g: SilkGraphics; sprites: Container; key: string }> = mirror.rootCount().map(() => ({ g: new SilkGraphics(), sprites: new Container(), key: '' }));
  const baseLayer = new Container();
  for (const b of bases) baseLayer.addChild(b.g, b.sprites);
  const buttons = new Container();
  // The underlay panels' dim, under the bar (see `underlays`).
  const underlay = new Graphics();
  underlay.visible = false;
  view.addChild(underlay, baseLayer, buttons);
  const underlaySel = options.underlays ?? ['#AutoplayNav'];
  // A panel's background per layout: the phone's sheet is a veil, the desktop's panel is opaque.
  const underlayFill = new WeakMap<HTMLElement, { layout: string; fill: Rgba | null }>();
  let underlayKey = '';
  let underlayAt = 0;
  const paintUnderlay = (): void => {
    let key = '';
    let fill: Rgba | null = null;
    let alpha = 0;
    let box = { x: 0, y: 0, width: 0, height: 0 };
    const layout = `${root.dataset.channel ?? ''}|${root.dataset.orientation ?? ''}`;
    for (const sel of underlaySel) {
      const el = doc.querySelector<HTMLElement>(sel);
      if (!el) continue;
      if (!el.hasAttribute(UNDERLAY)) el.setAttribute(UNDERLAY, '');
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const opacity = Number.parseFloat(cs.opacity || '1');
      if (!(opacity > 0.004)) continue;
      if (underlayFill.get(el)?.layout !== layout) {
        // Its own background, read once a layout with the stripping rule lifted.
        el.setAttribute(UNDERLAY, 'peek');
        underlayFill.set(el, { layout, fill: parseColor(getComputedStyle(el).backgroundColor) });
        el.setAttribute(UNDERLAY, '');
      }
      const f = underlayFill.get(el)?.fill ?? null;
      if (!f || !(f.alpha > 0)) continue;
      // Where the panel is, not the whole screen: a phone's sheet covers the game, a desktop's
      // panel is a small box over the bar and must not black the game out.
      const at = el.getBoundingClientRect();
      const origin = (stage.app.canvas as HTMLElement).getBoundingClientRect();
      if (!(at.width > 0) || !(at.height > 0)) continue;
      box = { x: at.left - origin.left, y: at.top - origin.top, width: at.width, height: at.height };
      fill = f;
      alpha = opacity;
      break;
    }
    if (fill) key = `${fill.color},${fill.alpha}|${alpha.toFixed(3)}|${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.width)}x${Math.round(box.height)}`;
    if (key === underlayKey) return;
    underlayKey = key;
    underlay.clear();
    underlay.visible = !!fill;
    if (fill) underlay.rect(box.x, box.y, box.width, box.height).fill({ color: fill.color, alpha: fill.alpha * alpha });
  };
  stage.hud.addChild(view);

  // A painted graphic kept as a texture until it is painted again. `cached` remembers the
  // resolution each was cached at: a new canvas resolution (a zoom, another screen) recaches.
  const cached = new WeakMap<Container, number>();
  const settle = (c: Container, empty: boolean): void => {
    // Pixi bakes the parents' alpha into a cached texture, so a group cached while the bar fades
    // in would stay faded. While the bar is not fully shown its groups draw live.
    if (!theme.cache || empty || view.alpha < 1) {
      if (cached.has(c)) {
        c.cacheAsTexture(false);
        cached.delete(c);
      }
      return;
    }
    const resolution = stage.resolution;
    if (cached.get(c) === resolution) c.updateCacheTexture();
    else {
      if (cached.has(c)) c.cacheAsTexture(false);
      c.cacheAsTexture({ resolution, antialias: false });
      cached.set(c, resolution);
    }
  };
  const forget = (): void => {
    for (const b of bases) b.key = '';
    for (const g of groups.values()) g.key = '';
  };

  const groups = new Map<string, Group>();
  let structDirty = true;
  let dirty = true;
  let hotUntil = 0;
  let transitions = 0;
  let hoverId: string | null = null;
  let pressedId: string | null = null;
  let syncs = 0;
  let repaints = 0;
  let atlasVersion = SdfAtlas.shared.version;
  let clock = 0;
  const repaintRate = signal(0);
  let rateFrom = 0;
  let rateAt = 0;
  let animating = false;
  let lastSnapshot: { prims: Prim[]; controls: ControlInfo[]; alpha: number } = { prims: [], controls: [], alpha: 1 };

  const touch = (struct = false): void => {
    dirty = true;
    if (struct) structDirty = true;
    hotUntil = performance.now() + HOT_MS;
  };

  // ── what tells the mirror to look again ─────────────────────────────────────
  const mo = new MutationObserver((records) => {
    let struct = false;
    let any = false;
    for (const r of records) {
      if (r.type === 'attributes' && r.attributeName === MARK) continue;
      any = true;
      if (r.type === 'childList') struct = true;
    }
    if (any) touch(struct);
  });
  mo.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  const ro = new ResizeObserver(() => touch(true));
  ro.observe(root);
  ro.observe(stage.app.canvas as HTMLElement);
  let paintedAt = stage.resolution;
  const offResize = stage.onResize(() => {
    if (stage.resolution !== paintedAt) {
      // Another resolution: every cached texture is at the old one.
      paintedAt = stage.resolution;
      forget();
    }
    touch(true);
  });
  const onWindow = (): void => touch(true);
  window.addEventListener('resize', onWindow);
  window.addEventListener('orientationchange', onWindow);
  const onFonts = (): void => {
    forget();
    touch(true);
  };
  doc.fonts?.addEventListener?.('loadingdone', onFonts);

  const controlOf = (target: EventTarget | null): string | null => {
    const el = target instanceof Element ? target.closest<HTMLElement>('button, [role="button"]') : null;
    if (!el || !root.contains(el)) return null;
    return lastSnapshot.controls.find((c) => c.el === el)?.id ?? null;
  };
  const onOver = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    const id = controlOf(e.target);
    if (id !== hoverId) {
      hoverId = id;
      touch();
    }
  };
  const onLeave = (): void => {
    if (hoverId !== null) {
      hoverId = null;
      touch();
    }
  };
  const onDown = (e: PointerEvent): void => {
    pressedId = controlOf(e.target);
    touch();
  };
  const onUp = (): void => {
    if (pressedId !== null) {
      pressedId = null;
      touch();
    }
  };
  const onTransition = (e: Event): void => {
    transitions += e.type === 'transitionrun' ? 1 : -1;
    if (transitions < 0) transitions = 0;
    touch();
  };
  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerleave', onLeave);
  root.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', onUp);
  root.addEventListener('transitionrun', onTransition);
  root.addEventListener('transitionend', onTransition);
  root.addEventListener('transitioncancel', onTransition);

  root.setAttribute('data-paint', 'silk');

  // ── groups ──────────────────────────────────────────────────────────────────
  const group = (id: string): Group => {
    let g = groups.get(id);
    if (g) return g;
    const box = new Container({ label: `hud:${id}` });
    const face = new SilkGraphics();
    const glyph = new SilkGraphics();
    box.addChild(face, glyph);
    buttons.addChild(box);
    g = { id, box, glow: null, face, glyph, sprites: null, key: '', press: 1, turn: 0, skin: null, skinKey: '', info: null, view: null };
    groups.set(id, g);
    return g;
  };

  const skinFor = (id: string, name: string): HudButtonSkin | null => skins.get(id) ?? skins.get(name) ?? null;

  const rasters = (host: Container, missing: IconPrim[]): void => {
    host.removeChildren().forEach((c) => c.destroy());
    for (const p of missing) {
      const tex = maskTexture(p.mask, () => {
        forget();
        touch();
      });
      if (!tex) continue;
      const s = new Sprite(tex);
      s.anchor.set(0.5);
      s.position.set(p.x, p.y);
      s.width = s.height = p.size;
      s.tint = p.fill.color;
      s.alpha = p.fill.alpha * p.alpha;
      host.addChild(s);
    }
  };

  const filterPrims = (prims: Prim[]): Prim[] => {
    const f = options.filter;
    if (!f) return prims;
    const out: Prim[] = [];
    for (const p of prims) {
      const r = f(p);
      if (r === null) continue;
      out.push(r ?? p);
    }
    return out;
  };

  const sync = (): void => {
    if (structDirty) {
      structDirty = false;
      mirror.mark();
    }
    dirty = false;
    syncs++;
    const snap = mirror.read();
    snap.prims = filterPrims(snap.prims);
    lastSnapshot = snap;
    // The root's opacity is the whole bar's: a fade is one number, and a hidden bar is still
    // painted (and its glyphs baked) before it shows.
    if (view.alpha !== snap.alpha) {
      const wasShown = view.alpha >= 1;
      view.alpha = snap.alpha;
      // Fully shown or not decides whether the groups are cached (see settle): repaint them all
      // when that flips, here in this sync.
      if (wasShown !== snap.alpha >= 1) forget();
      stage.invalidate();
    }
    const busy = root.dataset.roundBusy === 'true';

    const own = new Map<string, Prim[]>();
    const loose: Prim[][] = bases.map(() => []);
    for (const p of snap.prims) {
      if (p.owner === null) loose[p.root]?.push(p);
      else {
        const list = own.get(p.owner);
        if (list) list.push(p);
        else own.set(p.owner, [p]);
      }
    }

    bases.forEach((b, i) => {
      const prims = loose[i]!;
      const key = prims.map(primKey).join('~');
      if (key === b.key) return;
      b.key = key;
      repaints++;
      b.g.clear();
      const missing = paintPrims(b.g, prims, theme);
      if (missing.length || b.sprites.children.length) rasters(b.sprites, missing);
      settle(b.g, prims.length === 0);
    });

    const seen = new Set<string>();
    for (const info of snap.controls) {
      seen.add(info.id);
      const g = group(info.id);
      const { name, mode } = aliasOf(info.id);
      const state: HudButtonState = info.disabled ? 'disabled' : pressedId === info.id ? 'pressed' : hoverId === info.id ? 'hover' : 'idle';
      const control: HudControlView = { id: info.id, name, mode, state, busy, active: info.active, x: info.x, y: info.y, width: info.width, height: info.height, rotation: info.rotation, alpha: info.alpha };
      g.info = info;
      g.view = control;
      g.box.visible = true;
      g.box.position.set(info.x, info.y);
      g.box.rotation = info.rotation;

      const skin = skinFor(info.id, name);
      if (skin !== g.skin) {
        if (g.skin && g.skin.view.parent === g.box) g.box.removeChild(g.skin.view);
        g.skin = skin;
        g.skinKey = '';
        g.key = '';
      }
      // One skin serves every face of a control (play, stop and auto are three elements that
      // take each other's place), so it moves to whichever of them is on the bar now.
      if (skin && skin.view.parent !== g.box) {
        g.box.addChild(skin.view);
        g.skinKey = '';
      }
      if (skin) {
        if (g.key !== 'skin') {
          g.key = 'skin';
          g.face.clear();
          g.glyph.clear();
          g.sprites?.removeChildren().forEach((c) => c.destroy());
          g.glow?.clear();
          settle(g.face, true);
          settle(g.glyph, true);
          if (g.glow) settle(g.glow, true);
        }
        skin.view.scale.set(Math.min(info.width / skin.size.width, info.height / skin.size.height) || 1);
        skin.view.alpha = info.alpha;
        const sk = `${state}|${mode}|${busy}|${info.active}`;
        if (sk !== g.skinKey) {
          g.skinKey = sk;
          skin.update({ state, mode, busy, active: info.active });
        }
        continue;
      }

      const prims = own.get(info.id) ?? [];
      const k = `${state === 'hover' ? 'h' : ''}${state === 'disabled' ? 'd' : ''}|${mode}|${prims.map(primKey).join('~')}`;
      if (k === g.key) continue;
      g.key = k;
      repaints++;
      g.face.clear();
      g.glyph.clear();
      const custom = painters[info.id] ?? painters[name];
      if (custom && custom(g.face, control, prims) !== false) {
        g.sprites?.removeChildren().forEach((c) => c.destroy());
        settle(g.face, false);
        settle(g.glyph, true);
        continue;
      }
      const boxes = prims.filter((p) => p.kind === 'box');
      const marks = prims.filter((p) => p.kind !== 'box');
      const faceBox = boxes.find((b) => b.kind === 'box' && b.fill);
      if (theme.lift && faceBox && faceBox.kind === 'box' && state !== 'disabled') {
        const { x, y, width: w, height: h, radius: r } = faceBox;
        g.face.roundRect(x - w / 2, y - h / 2 + theme.lift.y, w, h, r).fill({ color: theme.lift.color, alpha: theme.lift.alpha * faceBox.alpha, blur: theme.lift.blur });
      }
      paintPrims(g.face, boxes, theme);
      if (theme.hover > 0 && state === 'hover' && faceBox && faceBox.kind === 'box') {
        const { x, y, width: w, height: h, radius: r } = faceBox;
        g.face.roundRect(x - w / 2, y - h / 2, w, h, r).fill({ color: 0xffffff, alpha: theme.hover * faceBox.alpha });
      }
      const missing = paintPrims(g.glyph, marks, theme);
      if (missing.length || g.sprites) {
        if (!g.sprites) g.box.addChild((g.sprites = new Container()));
        rasters(g.sprites, missing);
      }

      // The light behind the spin button: its own graphic, so breathing is an alpha change.
      if (name === 'spin' && theme.glow && faceBox && faceBox.kind === 'box') {
        if (!g.glow) g.box.addChildAt((g.glow = new SilkGraphics()), 0);
        const e = theme.glow.spread;
        g.glow.clear();
        g.glow.roundRect(-faceBox.width / 2 - e, -faceBox.height / 2 - e, faceBox.width + e * 2, faceBox.height + e * 2, faceBox.radius + e).fill({ color: theme.glow.color, alpha: theme.glow.alpha, blur: theme.glow.blur });
        settle(g.glow, false);
      } else if (g.glow) {
        g.glow.clear();
        settle(g.glow, true);
      }
      settle(g.face, boxes.length === 0);
      settle(g.glyph, marks.length === 0 || missing.length === marks.length);
    }
    for (const g of groups.values()) {
      if (!seen.has(g.id)) {
        g.box.visible = false;
        g.info = null;
        g.view = null;
      }
    }
    stage.invalidate();
  };

  // ── per frame: read when asked to, then the transform-only motion ───────────
  const tick = (ticker: Ticker): void => {
    const now = performance.now();
    if (SdfAtlas.shared.version !== atlasVersion) {
      // The glyph atlas started over: every text drawn before now shows the wrong letters.
      atlasVersion = SdfAtlas.shared.version;
      forget();
      dirty = true;
    }
    const busy = dirty || structDirty || now < hotUntil || transitions > 0;
    if (busy) sync();
    if (underlaySel.length && (busy || now - underlayAt > 250)) {
      underlayAt = now;
      paintUnderlay();
    }

    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    clock += dt;
    if (now - rateAt >= 1000) {
      const n = repaints - rateFrom;
      rateFrom = repaints;
      rateAt = now;
      if (repaintRate.value !== n) repaintRate.value = n;
    }
    let moving = false;
    for (const g of groups.values()) {
      const c = g.view;
      const info = g.info;
      if (!c || !info || !g.box.visible) continue;
      const target = c.state === 'pressed' ? theme.press : 1;
      if (Math.abs(g.press - target) > 0.0005) {
        g.press += (target - g.press) * Math.min(1, dt * 26);
        moving = true;
      } else g.press = target;
      g.box.scale.set(info.scale * g.press);
      if (g.skin) continue;
      if (c.name === 'spin') {
        const spinning = theme.spinRate > 0 && c.busy && c.mode === 'play';
        if (spinning) {
          g.turn = (g.turn + dt * theme.spinRate * Math.PI * 2) % (Math.PI * 2);
          moving = true;
        } else if (g.turn !== 0) {
          // Run on to the next full turn, then rest.
          g.turn += dt * Math.max(theme.spinRate, 0.8) * Math.PI * 2 * 1.5;
          if (g.turn >= Math.PI * 2) g.turn = 0;
          moving = true;
        }
        g.glyph.rotation = g.turn;
        if (g.sprites) g.sprites.rotation = g.turn;
        if (g.glow && theme.glow) {
          const lit = c.state !== 'disabled' && !c.busy ? 1 : 0;
          const wave = theme.glow.breathe > 0 ? 1 - theme.glow.breathe * (0.5 + 0.5 * Math.sin(clock * 2.2)) : 1;
          const a = lit * wave * info.alpha;
          if (Math.abs(g.glow.alpha - a) > 0.003) {
            g.glow.alpha += (a - g.glow.alpha) * Math.min(1, dt * 8);
            moving = true;
          }
        }
      }
    }
    if (moving || animating) stage.invalidate();
    animating = moving;
  };
  stage.app.ticker.add(tick);

  const snapshot = (): SilkHudSnapshot => {
    sync();
    const texts: Record<string, string> = {};
    for (const p of lastSnapshot.prims) if (p.kind === 'text') texts[p.source] = texts[p.source] ? `${texts[p.source]} ${p.text}` : p.text;
    return { controls: [...groups.values()].flatMap((g) => (g.view && g.box.visible ? [g.view] : [])), texts, prims: lastSnapshot.prims.length, syncs, repaints };
  };

  return {
    view,
    theme,
    repaintRate,
    snapshot,
    refresh: () => touch(true),
    setTheme(next) {
      Object.assign(theme, next);
      forget();
      touch();
    },
    setSkin(name, skin) {
      if (skin) skins.set(name, skin);
      else skins.delete(name);
      touch();
    },
    destroy() {
      stage.app.ticker.remove(tick);
      unguard();
      mo.disconnect();
      ro.disconnect();
      offResize();
      window.removeEventListener('resize', onWindow);
      window.removeEventListener('orientationchange', onWindow);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
      doc.fonts?.removeEventListener?.('loadingdone', onFonts);
      root.removeEventListener('pointerover', onOver);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('transitionrun', onTransition);
      root.removeEventListener('transitionend', onTransition);
      root.removeEventListener('transitioncancel', onTransition);
      root.removeAttribute('data-paint');
      for (const sel of underlaySel) doc.querySelector(sel)?.removeAttribute(UNDERLAY);
      mirror.unmark();
      for (const g of groups.values()) if (g.skin && g.skin.view.parent === g.box) g.box.removeChild(g.skin.view);
      groups.clear();
      view.destroy({ children: true });
    },
  };
}
