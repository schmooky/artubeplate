// Layout for HUD blocks: rows and columns of controls, each held at an anchor of the screen (a
// corner, an edge, the centre), clear of the safe area, laid out again on every resize and on the
// portrait and landscape switch.
//
//   const bar = new BlockLayout({ hud: ctx.hud, invalidate: () => ctx.stage?.invalidate() });
//   bar.add([b.menu, b.balance], { anchor: 'top-left', portrait: { anchor: 'bottom-left' } });
//   bar.add([b.betDown, b.spin, b.betUp], {
//     landscape: { anchor: 'right', direction: 'column' },
//     portrait: { anchor: 'bottom', offsetY: -90 },
//   });
//   ctx.stage!.hud.addChild(bar);
//
// Units are design units: the layout is scaled so a design screen of 1280 x 720 (720 x 1280 in
// portrait) fits the viewport, within `scaleRange`. The anchors are the viewport's own edges, so a
// wide phone puts the right column at its right edge, not at the design's.
//
// The math (`stack`, `placeGroup`) is pure and works with any sizes.

import { Container, type ContainerChild, type DestroyOptions } from 'pixi.js';
import type { OpenUI } from '@open-slot-ui/core';
import { SmartContainer } from '../scenes/SmartContainer';
import { safeArea as sharedSafeArea, insetRect, toInsets, type Insets, type SafeArea } from '../scenes/safe-area';
import type { Orientation, SmartViewport, ViewportRect } from '../scenes/smart';

// ── the math ──────────────────────────────────────────────────────────────────

export interface StackSize {
  width: number;
  height: number;
}

export interface StackOptions {
  /** `row`: left to right. `column`: top to bottom. Default `row`. */
  direction?: 'row' | 'column';
  /** Room between two items. Default 0. */
  gap?: number;
  /** Where narrower items sit across the stack. Default `center`. */
  align?: 'start' | 'center' | 'end';
  /** Spread the items over this length: the first at the start, the last at the end. Never closer than `gap`. */
  length?: number;
}

export interface Stack {
  width: number;
  height: number;
  /** Each item's centre, from the stack's top-left. */
  centers: Array<{ x: number; y: number }>;
}

/** Items one after another, `gap` apart. */
export function stack(sizes: readonly StackSize[], opts: StackOptions = {}): Stack {
  const row = (opts.direction ?? 'row') === 'row';
  const main = (s: StackSize): number => (row ? s.width : s.height);
  const cross = (s: StackSize): number => (row ? s.height : s.width);
  const sum = sizes.reduce((t, s) => t + main(s), 0);
  let gap = opts.gap ?? 0;
  const natural = sum + gap * Math.max(0, sizes.length - 1);
  if (opts.length !== undefined && opts.length > natural && sizes.length > 1) gap = (opts.length - sum) / (sizes.length - 1);
  const along = sizes.length ? sum + gap * (sizes.length - 1) : 0;
  const thick = sizes.reduce((t, s) => Math.max(t, cross(s)), 0);
  const align = opts.align ?? 'center';
  let at = 0;
  const centers = sizes.map((s) => {
    const c = cross(s);
    const off = align === 'start' ? c / 2 : align === 'end' ? thick - c / 2 : thick / 2;
    const m = at + main(s) / 2;
    at += main(s) + gap;
    return row ? { x: m, y: off } : { x: off, y: m };
  });
  return { width: row ? along : thick, height: row ? thick : along, centers };
}

/** A point of a box: a corner, the middle of an edge, the centre. */
export type Anchor = 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right';

/** Where `anchor` is across a box, 0 to 1 on each axis. */
export function anchorFraction(anchor: Anchor): [number, number] {
  const fx = anchor.endsWith('left') ? 0 : anchor.endsWith('right') ? 1 : 0.5;
  const fy = anchor.startsWith('top') ? 0 : anchor.startsWith('bottom') ? 1 : 0.5;
  return [fx, fy];
}

/** How one group sits. Every field is optional. */
export interface GroupLayout {
  /** The point of the screen it holds to; the group's same point sits there. Default `bottom`. */
  anchor?: Anchor;
  /** Default `row`. */
  direction?: 'row' | 'column';
  /** Room between items, design units. Default 16. */
  gap?: number;
  /** Where narrower items sit across the group. Default `center`. */
  align?: 'start' | 'center' | 'end';
  /** Room from the edges of the safe box, design units. A number is every side. Default 24. */
  margin?: number | Partial<Insets>;
  /** Moves it from the anchor, design units. */
  offsetX?: number;
  offsetY?: number;
  /** Its scale. Default 1. */
  scale?: number;
  /** Spread the items along the whole free length (`true`), or along this many design units. */
  spread?: boolean | number;
  /** Shrink it (never grow it) when it does not fit the box. Default true. */
  fit?: boolean;
  /** Not shown in this orientation. */
  hidden?: boolean;
}

/** One layout for both orientations, with what changes in each. */
export interface GroupLayouts extends GroupLayout {
  portrait?: GroupLayout;
  landscape?: GroupLayout;
}

/** The layout in effect in `orientation`. */
export function groupLayoutFor(layouts: GroupLayouts, orientation: Orientation): GroupLayout {
  const { portrait, landscape, ...base } = layouts;
  return { ...base, ...(orientation === 'portrait' ? portrait : landscape) };
}

export interface PlacedGroup {
  /** The group's origin: its anchor point. */
  x: number;
  y: number;
  scale: number;
  /** Its size before `scale`. */
  width: number;
  height: number;
  /** Each item's centre from the origin, before `scale`. */
  centers: Array<{ x: number; y: number }>;
}

/** Where a group of `sizes` goes in `box` (the safe box, design units). */
export function placeGroup(box: ViewportRect, sizes: readonly StackSize[], layout: GroupLayout = {}): PlacedGroup {
  const inner = insetRect(box, toInsets(layout.margin ?? 24));
  const row = (layout.direction ?? 'row') === 'row';
  const s0 = layout.scale ?? 1;
  const room = row ? inner.width : inner.height;
  const spread = layout.spread === true ? room : typeof layout.spread === 'number' ? layout.spread : undefined;
  const st = stack(sizes, {
    direction: row ? 'row' : 'column',
    gap: layout.gap ?? 16,
    align: layout.align ?? 'center',
    ...(spread !== undefined ? { length: spread / s0 } : {}),
  });
  let scale = s0;
  if (layout.fit !== false && st.width > 0 && st.height > 0) {
    scale = s0 * Math.min(1, inner.width / (st.width * s0), inner.height / (st.height * s0));
  }
  const [fx, fy] = anchorFraction(layout.anchor ?? 'bottom');
  return {
    x: inner.x + fx * inner.width + (layout.offsetX ?? 0),
    y: inner.y + fy * inner.height + (layout.offsetY ?? 0),
    scale,
    width: st.width,
    height: st.height,
    centers: st.centers.map((c) => ({ x: c.x - fx * st.width, y: c.y - fy * st.height })),
  };
}

// ── groups ────────────────────────────────────────────────────────────────────

/** Anything a group can hold. A block knows its size; anything else is measured, around its bounds. */
export type LayoutItem = ContainerChild & { readonly size?: StackSize };

function measure(item: LayoutItem): { size: StackSize; cx: number; cy: number } {
  if (item.size) return { size: item.size, cx: 0, cy: 0 };
  const b = item.getLocalBounds();
  const sx = item.scale.x;
  const sy = item.scale.y;
  return { size: { width: b.width * sx, height: b.height * sy }, cx: (b.x + b.width / 2) * sx, cy: (b.y + b.height / 2) * sy };
}

/** Some items held together at one anchor (`BlockLayout.add`). Change its layout with `layouts`. */
export class BlockGroup extends Container {
  readonly items: readonly LayoutItem[];
  private set_: GroupLayouts;
  private readonly owner: BlockLayout;
  private readonly onItem = (): void => this.owner.relayout();

  constructor(owner: BlockLayout, items: readonly LayoutItem[], layouts: GroupLayouts) {
    super({ label: 'block-group' });
    this.owner = owner;
    this.items = [...items];
    this.set_ = layouts;
    this.addChild(...this.items);
    for (const item of this.items) item.on('relayout', this.onItem);
  }

  get layouts(): GroupLayouts {
    return this.set_;
  }
  set layouts(l: GroupLayouts) {
    this.set_ = l;
    this.owner.relayout();
  }

  /** Put it and its items in place in `box`. */
  place(box: ViewportRect, orientation: Orientation): void {
    const layout = groupLayoutFor(this.set_, orientation);
    const shown = this.items.filter((i) => i.visible && !i.destroyed);
    this.visible = !layout.hidden && shown.length > 0;
    if (!this.visible) return;
    const m = shown.map(measure);
    const p = placeGroup(
      box,
      m.map((x) => x.size),
      layout,
    );
    this.position.set(p.x, p.y);
    this.scale.set(p.scale);
    shown.forEach((item, i) => item.position.set(p.centers[i]!.x - m[i]!.cx, p.centers[i]!.y - m[i]!.cy));
  }

  override destroy(options?: DestroyOptions): void {
    for (const item of this.items) if (!item.destroyed) item.off('relayout', this.onItem);
    super.destroy(options);
  }
}

// ── the layout ────────────────────────────────────────────────────────────────

export interface BlockLayoutOptions {
  /**
   * The HUD whose bar this replaces: the layout hides with it (the intro screen, a replay, the
   * HUD's `hudState` set to `hidden`) and comes back with it.
   */
  hud?: { readonly ui: OpenUI; readonly root?: HTMLElement | null };
  /** The safe area the groups keep out of. Default the page's (`safeArea()`); `null` for none. */
  safeArea?: SafeArea | null;
  /** The area to lay out in, CSS pixels. Default the window. A canvas that does not fill it: `stageViewport(stage)`. */
  viewport?: SmartViewport;
  /** The design screen, design units. Default 1280 x 720, and 720 x 1280 in portrait. */
  design?: { portrait?: [number, number]; landscape?: [number, number] };
  /** The smallest and largest scale from design units to CSS pixels. Default [0.6, 1.5]. */
  scaleRange?: [number, number];
  /**
   * Keep the groups under the HUD's top strip (`#CoreOverlay`: the clock, the game's name, RTP),
   * which stays with a bar of the game's own. Default true when `hud` is given.
   */
  clearStrip?: boolean;
  /** Asked for a frame after a change: the stage's `invalidate`, with render on demand. */
  invalidate?: () => void;
  label?: string;
}

/**
 * A layer of block groups (`add`), each at an anchor of the box: the viewport, minus the safe
 * area, minus the HUD's top strip. Emits `layout` after every layout with `(orientation, box)`.
 * Put it in the stage's HUD layer.
 */
export class BlockLayout extends SmartContainer {
  private groups?: BlockGroup[];
  private range: [number, number] = [0.6, 1.5];
  private inv?: (() => void) | undefined;
  private offHud?: () => void;
  private fade = 0;
  private fadeTo = 1;
  private seen = false;
  private strip: HTMLElement | null = null;

  constructor(opts: BlockLayoutOptions = {}) {
    const landscape = opts.design?.landscape ?? [1280, 720];
    const portrait = opts.design?.portrait ?? [landscape[1], landscape[0]];
    const data = (s: [number, number]) => ({ viewportWidth: s[0], viewportHeight: s[1], align: 'left' as const, valign: 'top' as const });
    const area = opts.safeArea === null ? undefined : (opts.safeArea ?? sharedSafeArea());
    super({
      label: opts.label ?? 'block-layout',
      portraitData: data(portrait),
      landscapeData: data(landscape),
      pinIn: 'viewport',
      ...(area ? { safeArea: area } : {}),
      ...(opts.viewport ? { viewport: opts.viewport } : {}),
    });
    this.groups = [];
    this.range = opts.scaleRange ?? [0.6, 1.5];
    this.inv = opts.invalidate;
    if (opts.clearStrip !== false) this.strip = opts.hud?.root?.querySelector<HTMLElement>('#CoreOverlay') ?? null;
    if (opts.hud) this.offHud = followHud(opts.hud, (shown) => this.show(shown));
    this.updateContainer();
  }

  /** Hold `items` together at an anchor: one layout, or one per orientation. Returns the group. */
  add(items: readonly LayoutItem[], layouts: GroupLayouts = {}): BlockGroup {
    const group = new BlockGroup(this, items, layouts);
    this.groups!.push(group);
    this.addChild(group);
    this.relayout();
    return group;
  }

  /** Take a group out (its items go with it, not destroyed). */
  remove(group: BlockGroup): void {
    const at = this.groups?.indexOf(group) ?? -1;
    if (at < 0) return;
    this.groups!.splice(at, 1);
    this.removeChild(group);
    this.relayout();
  }

  /** The box the groups are placed in now, design units. */
  get blockBox(): ViewportRect {
    const box = this.pinBox;
    // The strip is laid out by the HUD in CSS pixels from the window's top, as the canvas is.
    const r = this.strip?.isConnected ? this.strip.getBoundingClientRect() : null;
    if (!r || r.height <= 0) return box;
    const bottom = (r.bottom - this.position.y) / (this.scale.y || 1);
    return bottom > box.y ? { ...box, y: bottom, height: Math.max(0, box.height - (bottom - box.y)) } : box;
  }

  /** Place every group again (a block showed or hid itself, a layout changed). */
  relayout(): void {
    if (!this.groups || this.destroyed) return;
    const box = this.blockBox;
    for (const g of this.groups) g.place(box, this.orientation);
    this.emit('layout', this.orientation, box);
    this.inv?.();
  }

  protected override placePins(): void {
    // Runs inside the base constructor too, before this class has its fields.
    if (!this.groups) return;
    const [lo, hi] = this.range;
    const s = Math.min(hi, Math.max(lo, this.scale.x));
    if (s !== this.scale.x) this.scale.set(s);
    super.placePins();
    this.relayout();
  }

  override destroy(options?: DestroyOptions): void {
    this.offHud?.();
    this.fadeTo = this.fade = -1;
    super.destroy(options);
  }

  /** Fade in or out with the HUD (the first call sets it at once). */
  private show(shown: boolean): void {
    const first = !this.seen;
    this.seen = true;
    this.fadeTo = shown ? 1 : 0;
    if (this.fade) return;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
    if (!raf || first) {
      this.alpha = this.fadeTo;
      this.visible = shown;
      return;
    }
    this.visible = true;
    let last = performance.now();
    const step = (t: number): void => {
      if (this.destroyed || this.fadeTo < 0) return;
      const dt = Math.min(64, t - last);
      last = t;
      const d = this.fadeTo - this.alpha;
      this.alpha += Math.sign(d) * Math.min(Math.abs(d), dt / 300);
      this.inv?.();
      if (this.alpha !== this.fadeTo) {
        this.fade = raf(step);
        return;
      }
      this.fade = 0;
      this.visible = this.alpha > 0;
    };
    this.fade = raf(step);
  }
}

/**
 * Tells `fn` whether the HUD is on screen: off while its `hudState` is `hidden` and while the
 * core keeps it faded out (the intro, the loading screen, a replay). Returns the unsubscribe.
 */
export function followHud(hud: { readonly ui: OpenUI; readonly root?: HTMLElement | null }, fn: (shown: boolean) => void): () => void {
  const root = hud.root ?? null;
  let last: boolean | null = null;
  const check = (): void => {
    const shown = hud.ui.hudState.get() !== 'hidden' && root?.style.opacity !== '0';
    if (shown === last) return;
    last = shown;
    fn(shown);
  };
  const off = hud.ui.hudState.subscribe(check);
  const mo = root && typeof MutationObserver !== 'undefined' ? new MutationObserver(check) : null;
  mo?.observe(root!, { attributes: true, attributeFilter: ['style'] });
  check();
  return () => {
    off();
    mo?.disconnect();
  };
}
