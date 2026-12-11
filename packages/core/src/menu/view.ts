// The canvas menu on the stage: the display objects, and nothing that decides anything.
//
// The menu (menu.ts) owns the state, the layouts and the scroll position; this file turns them
// into pixi-silk graphics and hands raw pointer and wheel events back. Keeping the two apart is
// what lets the menu's behaviour be tested without a renderer.
//
// What is retained, and when it is painted:
//
//   chrome     one SilkGraphics for the panel's back, the header, the tabs and the close button.
//              Repainted when the frame, the section or a hover state changes.
//   page       the section's static content, cut into bands about a screen tall. A band is one
//              SilkGraphics (text, rules, icons: one draw call) plus the few children that
//              cannot be shapes (pictures, colour-emoji text, a game's own objects). It is
//              painted the first time it scrolls near the window and kept; scrolling moves the
//              page's container and switches bands on and off. Nothing is laid out or painted
//              while the page scrolls.
//   controls   one SilkGraphics for every switch, slider, choice and button of the section,
//              repainted when one of them changes.
//   thumb      the scroll indicator, a single shape that is moved, not repainted.
//
// Pages are cached per section, so switching tabs back and forth paints nothing new.
//
// The glyph atlas pixi-silk draws text from can restart when it fills up; shapes drawn from the
// old one then show wrong letters. `refresh()` watches its version and repaints what holds text.

import { Assets, Container, Graphics, Rectangle, Sprite, Texture, type FederatedPointerEvent, type FederatedWheelEvent } from 'pixi.js';
import { SilkGraphics, ease } from 'pixi-silk';
import { SdfAtlas, SilkText } from 'pixi-silk/text';
import { chunkInView, chunkPage, type ControlBox, type MenuFrame, type MenuPage, type MenuRect, type PageChunk, type TabBox, type TextOp, type TextSpec } from './layout';
import type { MenuDir, MenuImageSource } from './model';
import { paintChrome, paintControl, paintOps, scrollThumb, textStyle, type ChromeState, type ControlState, type ExtraOp, type MenuSkin } from './paint';
import type { MenuTheme } from './theme';

/** Raw input, in stage pixels. The menu decides what each event means. */
export interface MenuInput {
  down(x: number, y: number, pointer: number, touch: boolean, time: number): void;
  move(x: number, y: number, pointer: number, time: number): void;
  up(x: number, y: number, pointer: number, time: number): void;
  cancel(pointer: number): void;
  /** A mouse moved with no button down. */
  hover(x: number, y: number): void;
  leave(): void;
  wheel(x: number, y: number, deltaY: number, deltaMode: number): void;
}

/** What the chrome shows. */
export interface MenuScene {
  frame: MenuFrame;
  tabs: readonly TabBox[];
  title: { text: string; spec: TextSpec } | null;
  theme: MenuTheme;
  dir: MenuDir;
  /** Draw a veil over the stage behind the panel: on when nothing else dims the game. */
  scrim: boolean;
}

/** The menu's side of the stage. A test passes its own in place of the real one. */
export interface MenuViewLike {
  readonly root: Container;
  /** A new frame: size the hit area, the clip and the panel's back, and paint the chrome. */
  setScene(scene: MenuScene, state: ChromeState): void;
  /** The chrome again, in a new state (a hover, another tab). */
  paintChrome(state: ChromeState): void;
  /** Show a page. `key` names it in the cache: the same key shows the same retained page. */
  setPage(key: string, page: MenuPage): void;
  /** Forget retained pages: one, or all of them. */
  dropPages(key?: string): void;
  paintControls(states: readonly ControlState[]): void;
  /** The page's offset, and the scroll indicator. */
  setScroll(y: number): void;
  /** How far the panel is in: 0 away, 1 in place. */
  setProgress(progress: number): void;
  /** Repaint what the glyph atlas invalidated. True when something was repainted. */
  refresh(): boolean;
  setVisible(visible: boolean): void;
  destroy(): void;
}

export interface MenuViewOptions {
  input: MenuInput;
  skin?: MenuSkin;
  /** Called when something painted itself late (a picture finished loading): a frame is needed. */
  onChange?: () => void;
  /** Height of a band of the page, in pixels. Default about a screen. */
  chunk?: number;
}

/** Bands this far outside the window are painted and kept ready. */
const READY_MARGIN = 240;

interface Band {
  chunk: PageChunk;
  box: Container | null;
  /** Children the menu made and must destroy; a game's own display objects are only detached. */
  foreign: Container[];
  version: number;
}

interface PageView {
  page: MenuPage;
  box: Container;
  bands: Band[];
  live: SilkGraphics;
}

export function createMenuView(options: MenuViewOptions): MenuViewLike {
  const { input, skin = {} } = options;
  const root = new Container({ label: 'artubeplate:menu' });
  root.eventMode = 'static';
  root.visible = false;
  const scrim = new Sprite(Texture.WHITE);
  scrim.visible = false;
  const panel = new Container({ label: 'menu:panel' });
  const backSlot = new Container({ label: 'menu:back' });
  const chrome = new SilkGraphics();
  const clip = new Graphics();
  const content = new Container({ label: 'menu:content' });
  content.mask = clip;
  const thumb = new SilkGraphics();
  panel.addChild(backSlot, chrome, clip, content, thumb);
  root.addChild(scrim, panel);

  let scene: MenuScene | null = null;
  let chromeState: ChromeState | null = null;
  /** Who draws the panel's back: the menu, a display object from the skin, or the skin's paint. */
  let backMode: 'default' | 'object' | 'painted' = 'default';
  let back: Container | null = null;
  let thumbLength = -1;
  let current: PageView | null = null;
  const pages = new Map<string, PageView>();
  let states: readonly ControlState[] = [];
  let scroll = 0;
  let atlasVersion = SdfAtlas.shared.version;
  let destroyed = false;

  // ── input ────────────────────────────────────────────────────────────────
  // Every pointer event on the stage belongs to the menu while it is up: the root's hit area is
  // the whole stage, so nothing reaches the game behind.
  const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  const held = new Set<number>();
  const onDown = (e: FederatedPointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    held.add(e.pointerId);
    input.down(e.global.x, e.global.y, e.pointerId, e.pointerType !== 'mouse', now());
  };
  const onMove = (e: FederatedPointerEvent): void => {
    if (held.has(e.pointerId)) input.move(e.global.x, e.global.y, e.pointerId, now());
    else if (e.pointerType === 'mouse') input.hover(e.global.x, e.global.y);
  };
  const onUp = (e: FederatedPointerEvent): void => {
    if (!held.delete(e.pointerId)) return;
    input.up(e.global.x, e.global.y, e.pointerId, now());
  };
  const onCancel = (e: FederatedPointerEvent): void => {
    if (held.delete(e.pointerId)) input.cancel(e.pointerId);
  };
  const onLeave = (): void => input.leave();
  // Pixi listens to the wheel passively, so there is nothing to cancel here: the game's page
  // does not scroll (the canvas fills it), and the menu simply moves its own page.
  const onWheel = (e: FederatedWheelEvent): void => input.wheel(e.global.x, e.global.y, e.deltaY, e.deltaMode);
  root.on('pointerdown', onDown);
  root.on('globalpointermove', onMove);
  root.on('pointerup', onUp);
  root.on('pointerupoutside', onUp);
  root.on('pointercancel', onCancel);
  root.on('pointerleave', onLeave);
  root.on('wheel', onWheel);

  // ── pictures and other children ──────────────────────────────────────────
  const fit = (obj: Container, box: MenuRect): void => {
    const b = obj.getLocalBounds();
    if (b.width <= 0 || b.height <= 0) return;
    const s = Math.min(box.w / b.width, box.h / b.height);
    obj.scale.set(s);
    obj.position.set(box.x + (box.w - b.width * s) / 2 - b.x * s, box.y + (box.h - b.height * s) / 2 - b.y * s);
  };

  const picture = (source: MenuImageSource, box: MenuRect, band: Band): Container | null => {
    if (typeof source === 'string') {
      const sprite = new Sprite(Texture.EMPTY);
      const version = band.version;
      Assets.load<Texture>(source).then(
        (texture) => {
          // The band may have been repainted or dropped while the picture loaded.
          if (destroyed || sprite.destroyed || band.version !== version) return;
          sprite.texture = texture;
          fit(sprite, box);
          options.onChange?.();
        },
        () => {
          // A picture that does not load leaves its place empty: the rules still read.
        },
      );
      return sprite;
    }
    if (source instanceof Texture) {
      const sprite = new Sprite(source);
      fit(sprite, box);
      return sprite;
    }
    const own = typeof source === 'function';
    const object = own ? source() : source;
    if (!own) band.foreign.push(object);
    fit(object, box);
    return object;
  };

  const emojiText = (op: TextOp): Container => {
    const a = op.align === 'left' ? 0 : op.align === 'center' ? 0.5 : 1;
    const text = new SilkText({ text: op.text, ...textStyle(op.spec, op.align), fill: op.color, anchor: { x: a, y: 0 } });
    text.alpha = op.alpha;
    text.position.set(op.x + op.w * a, op.y);
    return text;
  };

  const buildBand = (band: Band, page: MenuPage): void => {
    if (!scene) return;
    const box = new Container();
    const g = new SilkGraphics();
    box.addChild(g);
    const extras: ExtraOp[] = paintOps(g, band.chunk.ops, scene.theme, page.dir);
    for (const op of extras) {
      let child: Container | null = null;
      if (op.kind === 'image') child = picture(op.source, op, band);
      else if (op.kind === 'text') child = emojiText(op);
      else if (op.block.build) {
        child = op.block.build({ x: op.x, y: op.y, width: op.w, height: op.h, dir: page.dir, theme: scene.theme });
        child.position.set(op.x, op.y);
      }
      if (child) box.addChild(child);
    }
    band.box = box;
  };

  const dropBand = (band: Band): void => {
    band.version++;
    if (!band.box) return;
    // A display object the game handed over is its own: take it out before the band is destroyed.
    for (const object of band.foreign) if (!object.destroyed) object.removeFromParent();
    band.foreign = [];
    band.box.destroy({ children: true });
    band.box = null;
  };

  const dropPage = (view: PageView): void => {
    for (const band of view.bands) dropBand(band);
    if (current === view) current = null;
    view.box.destroy({ children: true });
  };

  const cull = (): void => {
    if (!current || !scene) return;
    const viewH = scene.frame.view.h;
    const y = scroll - scene.frame.padTop;
    for (const band of current.bands) {
      const near = chunkInView(band.chunk, y, viewH, READY_MARGIN);
      if (near && !band.box) {
        buildBand(band, current.page);
        if (band.box) current.box.addChildAt(band.box, 0);
      }
      if (band.box) band.box.visible = chunkInView(band.chunk, y, viewH, 8);
    }
  };

  const paintLive = (): void => {
    if (!current || !scene) return;
    const g = current.live;
    g.clear();
    const theme = scene.theme;
    current.page.controls.forEach((box: ControlBox, i) => {
      const state = states[i];
      if (state) paintControl(g, box, state, theme, skin);
    });
  };

  const place = (): void => {
    if (!scene) return;
    const { view, column, padTop } = scene.frame;
    content.position.set(view.x + column.x, view.y + padTop - scroll);
    const page = current?.page;
    const mark = page ? scrollThumb(view.h, page.height + padTop + scene.frame.padBottom, scroll) : null;
    thumb.visible = !!mark;
    if (mark) {
      // The indicator is painted once per layout at its full length; here it only moves.
      thumb.position.set(scene.dir === 'rtl' ? view.x + 3 : view.x + view.w - 6, view.y + mark.offset);
      if (thumbLength !== mark.length) {
        thumbLength = mark.length;
        thumb.clear();
        thumb.pill(0, 2, 3, Math.max(4, mark.length - 4)).fill({ color: scene.theme.color.textDim, alpha: 0.5 });
      }
    }
    cull();
  };

  const repaintChrome = (): void => {
    if (!scene || !chromeState) return;
    chrome.clear();
    // A skin that paints the panel's back does so into the chrome's graphics, under the rest.
    if (backMode === 'painted') skin.panel?.(chrome, scene.frame.panel, { frame: scene.frame, theme: scene.theme });
    paintChrome(chrome, { frame: scene.frame, tabs: scene.tabs, title: scene.title, theme: scene.theme, skin, paintPanel: backMode === 'default' }, chromeState);
  };

  return {
    root,
    setScene(next, state) {
      scene = next;
      chromeState = state;
      const { frame, theme } = next;
      root.hitArea = new Rectangle(0, 0, frame.width, frame.height);
      scrim.visible = next.scrim;
      scrim.tint = theme.color.scrim;
      scrim.alpha = theme.alpha.scrim;
      scrim.width = frame.width;
      scrim.height = frame.height;
      clip.clear().rect(frame.view.x, frame.view.y, frame.view.w, frame.view.h).fill(0xffffff);
      // The skin may give the panel a back of its own: a display object that goes under the
      // chrome, or paint in the chrome's graphics. It is asked again on every new frame. The
      // object stays the skin's: it is detached here, never destroyed.
      if (back) {
        back.removeFromParent();
        back = null;
      }
      backMode = 'default';
      if (skin.panel) {
        chrome.clear();
        const made = skin.panel(chrome, frame.panel, { frame, theme });
        if (made) {
          back = made;
          backSlot.addChild(made);
          backMode = 'object';
        } else backMode = 'painted';
      }
      thumbLength = -1;
      repaintChrome();
      place();
      paintLive();
    },
    paintChrome(state) {
      chromeState = state;
      repaintChrome();
    },
    setPage(key, page) {
      let view = pages.get(key);
      if (view && view.page !== page) {
        dropPage(view);
        pages.delete(key);
        view = undefined;
      }
      if (!view) {
        const box = new Container({ label: `menu:page:${key}` });
        const live = new SilkGraphics();
        box.addChild(live);
        const size = options.chunk ?? Math.max(480, Math.round((scene?.frame.view.h ?? 720) * 1.1));
        view = { page, box, live, bands: chunkPage(page.ops, size).map((chunk) => ({ chunk, box: null, foreign: [], version: 0 })) };
        pages.set(key, view);
      }
      if (current && current !== view) current.box.removeFromParent();
      current = view;
      if (view.box.parent !== content) content.addChild(view.box);
      thumbLength = -1;
      place();
      paintLive();
    },
    dropPages(key) {
      if (key !== undefined) {
        const view = pages.get(key);
        if (view) {
          dropPage(view);
          pages.delete(key);
        }
        return;
      }
      for (const view of pages.values()) dropPage(view);
      pages.clear();
    },
    paintControls(next) {
      states = next;
      paintLive();
    },
    setScroll(y) {
      scroll = y;
      place();
    },
    setProgress(progress) {
      if (!scene) return;
      const k = ease.outCubic(Math.max(0, Math.min(1, progress)));
      panel.alpha = k;
      panel.position.set(scene.frame.slide.x * (1 - k), scene.frame.slide.y * (1 - k));
      if (scrim.visible) scrim.alpha = scene.theme.alpha.scrim * Math.max(0, Math.min(1, progress));
    },
    refresh() {
      const version = SdfAtlas.shared.version;
      if (version === atlasVersion) return false;
      atlasVersion = version;
      // Every retained band holds glyph shapes from the old atlas: drop them all (they are
      // rebuilt as they come into view) and repaint what is on screen now.
      for (const view of pages.values()) for (const band of view.bands) dropBand(band);
      repaintChrome();
      place();
      paintLive();
      return true;
    },
    setVisible(visible) {
      root.visible = visible;
      if (!visible) held.clear();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      // A stage destroyed before the menu took every display object here with it.
      if (root.destroyed) {
        pages.clear();
        return;
      }
      root.off('pointerdown', onDown);
      root.off('globalpointermove', onMove);
      root.off('pointerup', onUp);
      root.off('pointerupoutside', onUp);
      root.off('pointercancel', onCancel);
      root.off('pointerleave', onLeave);
      root.off('wheel', onWheel);
      for (const view of pages.values()) dropPage(view);
      pages.clear();
      if (back) back.removeFromParent();
      content.mask = null;
      root.removeFromParent();
      root.destroy({ children: true });
    },
  };
}
