// Brush work of the canvas menu: laid-out boxes in, pixi-silk shapes out.
//
// Everything here paints into a SilkGraphics that the caller owns and keeps. Nothing is painted
// per frame: the chrome (panel, header, tabs) is repainted when its state changes, a band of a
// page is painted once when it first scrolls into view, and the controls of a page are repainted
// when one of them changes. Text goes through `drawText`, which lays glyph shapes into the same
// graphics as the rectangles and icons around them, so a whole band of a rules page is one draw
// call. Only what cannot be a shape (a picture, a text with colour emoji, a game's own display
// object) becomes a child of its own; the view (view.ts) makes those.
//
// The looks a game may want to change are behind `MenuSkin`: the panel's back, a row's back, the
// switch, the slider, a tab, the close button. A hook that returns true has painted the part and
// the default is skipped.

import type { Container } from 'pixi.js';
import type { SilkGraphics } from 'pixi-silk';
import { drawText, measureText, type DrawTextStyle } from 'pixi-silk/text';
import { drawMenuIcon } from './icons';
import type { ControlBox, ControlText, DrawOp, MenuFrame, MenuMeasure, MenuRect, PhysicalAlign, TabBox, TextSpec } from './layout';
import { sliderPosition, sliderText, type MenuDir, type MenuIcon } from './model';
import { mixColor, type MenuTheme } from './theme';

// ── text ────────────────────────────────────────────────────────────────────

/** A text's style in pixi-silk's terms. */
export function textStyle(spec: TextSpec, align: PhysicalAlign): DrawTextStyle {
  return {
    fontFamily: spec.font,
    fontSize: spec.size,
    fontWeight: spec.weight,
    fontStyle: spec.italic ? 'italic' : 'normal',
    lineHeight: spec.lineHeight,
    letterSpacing: spec.letterSpacing,
    align,
    direction: spec.dir,
    ...(spec.wrap !== undefined ? { wordWrap: true, wordWrapWidth: spec.wrap } : {}),
    ...(spec.maxWidth !== undefined ? { maxWidth: spec.maxWidth } : {}),
    ...(spec.maxLines !== undefined ? { maxLines: spec.maxLines } : {}),
  };
}

const anchorOf = (align: PhysicalAlign): number => (align === 'left' ? 0 : align === 'center' ? 0.5 : 1);

const MEASURE_CACHE = 2000;

/** pixi-silk's measurer behind the menu's own interface, with the answers kept. */
export function createSilkMeasure(): MenuMeasure {
  const cache = new Map<string, { width: number; height: number; lines: number }>();
  return (text, spec) => {
    const key = `${spec.font}|${spec.size}|${spec.weight}|${spec.italic ? 1 : 0}|${spec.lineHeight}|${spec.letterSpacing}|${spec.dir}|${spec.wrap ?? ''}|${spec.maxWidth ?? ''}|${spec.maxLines ?? ''}|${text}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const m = measureText(text, textStyle(spec, 'left'));
    const size = { width: m.width, height: m.height, lines: m.lines };
    if (cache.size >= MEASURE_CACHE) cache.clear();
    cache.set(key, size);
    return size;
  };
}

/** Text in a box: the lines sit on the box's left, centre or right. */
export function paintText(g: SilkGraphics, text: string, x: number, y: number, w: number, align: PhysicalAlign, spec: TextSpec, color: number, alpha: number): void {
  if (!text) return;
  const a = anchorOf(align);
  drawText(g, text, x + w * a, y, { ...textStyle(spec, align), anchor: [a, 0] }).fill({ color, alpha });
}

// ── a page's static operations ──────────────────────────────────────────────

/** What a band needs besides shapes: the view turns each into a child display object. */
export type ExtraOp = Extract<DrawOp, { kind: 'image' | 'custom' | 'text' }>;

/**
 * Paint a band's operations into one graphics. Returns the ones that cannot be shapes: pictures,
 * custom blocks that build their own object, and texts that hold colour emoji.
 */
export function paintOps(g: SilkGraphics, ops: readonly DrawOp[], theme: MenuTheme, dir: MenuDir): ExtraOp[] {
  const extras: ExtraOp[] = [];
  for (const op of ops) {
    switch (op.kind) {
      case 'rect':
        if (op.radius > 0) g.roundRect(op.x, op.y, op.w, op.h, op.radius);
        else g.rect(op.x, op.y, op.w, op.h);
        g.fill({ color: op.color, alpha: op.alpha });
        break;
      case 'icon':
        drawMenuIcon(g, op.icon, op.x + op.w / 2, op.y + op.h / 2, Math.min(op.w, op.h), op.color, op.alpha, op.flip);
        break;
      case 'text':
        if (op.emoji) extras.push(op);
        else paintText(g, op.text, op.x, op.y, op.w, op.align, op.spec, op.color, op.alpha);
        break;
      case 'image':
        extras.push(op);
        break;
      case 'custom':
        if (op.block.paint) op.block.paint(g, { x: op.x, y: op.y, width: op.w, height: op.h, dir, theme });
        if (op.block.build) extras.push(op);
        break;
    }
  }
  return extras;
}

// ── skin hooks ──────────────────────────────────────────────────────────────

export interface PartState {
  hover: boolean;
  press: boolean;
  focus: boolean;
  enabled: boolean;
}

export interface MenuSkin {
  /**
   * The panel's back. Paint it into `g`, or return a display object (a Sprite, a NineSliceSprite,
   * a pixi-silk shape) placed and sized to `rect`: the menu puts it under its content and leaves
   * it as you made it, so a frame may reach past the panel. The hook is asked again whenever the
   * panel changes size; the object stays yours (it is detached, never destroyed).
   */
  panel?: (g: SilkGraphics, rect: MenuRect, info: { frame: MenuFrame; theme: MenuTheme }) => Container | void;
  /** A control row's back (hover, press, focus). Return true to skip the default. */
  row?: (g: SilkGraphics, box: ControlBox, state: PartState, theme: MenuTheme) => boolean | void;
  /** A switch. `t` runs from 0 (off) to 1 (on) while its knob travels. Return true to skip the default. */
  toggle?: (g: SilkGraphics, rect: MenuRect, t: number, state: PartState & { rtl: boolean }, theme: MenuTheme) => boolean | void;
  /** A slider's track and thumb. `t` is the value's place along the track, 0 to 1. Return true to skip the default. */
  slider?: (g: SilkGraphics, track: MenuRect, t: number, state: PartState & { rtl: boolean }, theme: MenuTheme) => boolean | void;
  /** A tab's back and marker (its caption is drawn after). Return true to skip the default. */
  tab?: (g: SilkGraphics, tab: TabBox, state: PartState & { active: boolean; rail: boolean }, theme: MenuTheme) => boolean | void;
  /** The close button. Return true to skip the default. */
  close?: (g: SilkGraphics, rect: MenuRect, state: PartState, theme: MenuTheme) => boolean | void;
}

// ── controls ────────────────────────────────────────────────────────────────

/** What a control shows right now. */
export interface ControlState {
  value: boolean | number | string;
  enabled: boolean;
  /** The pointer is over the row (-1) or over one of its options (its index). Null when it is elsewhere. */
  hover: number | null;
  press: number | null;
  /** The keyboard is on it. */
  focus: boolean;
  /** A switch's knob, 0 (off) to 1 (on): it lags the value while it travels. */
  t: number;
}

const controlText = (g: SilkGraphics, text: ControlText | null, color: number, alpha: number, over?: string): void => {
  if (text) paintText(g, over ?? text.text, text.x, text.y, text.w, text.align, text.spec, color, alpha);
};

const iconOf = (box: ControlBox, state: ControlState): MenuIcon | undefined => {
  const block = box.block;
  if (block.type === 'choice') return undefined;
  const icon = block.icon;
  if (icon === undefined) return undefined;
  if (block.type === 'toggle' && typeof icon === 'object' && 'on' in icon) return state.value === true ? icon.on : icon.off;
  return icon as MenuIcon;
};

export function paintToggle(g: SilkGraphics, rect: MenuRect, t: number, rtl: boolean, theme: MenuTheme, alpha = 1): void {
  const c = theme.color;
  g.rect(rect.x, rect.y, rect.w, rect.h).fill({ color: mixColor(c.track, c.accent, t), alpha });
  const inset = 3;
  const r = rect.h / 2 - inset;
  const from = rect.x + inset + r;
  const to = rect.x + rect.w - inset - r;
  // On is towards the end of the row: the right in a left-to-right menu, the left in an Arabic one.
  const k = rtl ? 1 - t : t;
  // A square knob in a square track.
  g.rect(from + (to - from) * k - r, rect.y + rect.h / 2 - r, r * 2, r * 2).fill({ color: mixColor(c.knob, c.knobOn, t), alpha });
}

export function paintSlider(g: SilkGraphics, track: MenuRect, t: number, rtl: boolean, theme: MenuTheme, state: PartState, alpha = 1): void {
  const c = theme.color;
  const cy = track.y + track.h / 2;
  g.rect(track.x, track.y, track.w, track.h).fill({ color: c.track, alpha });
  const at = track.x + track.w * (rtl ? 1 - t : t);
  const fillX = rtl ? at : track.x;
  const fillW = rtl ? track.x + track.w - at : at - track.x;
  if (fillW > 0.5) g.rect(fillX, track.y, fillW, track.h).fill({ color: c.accent, alpha });
  const r = theme.control.thumb / 2;
  if (state.press || state.hover) g.rect(at - r - 6, cy - r - 6, (r + 6) * 2, (r + 6) * 2).fill({ color: c.accent, alpha: 0.22 * alpha });
  g.rect(at - r, cy - r, r * 2, r * 2).fill({ color: c.knob, alpha });
}

/** Paint one control row in its current state. */
export function paintControl(g: SilkGraphics, box: ControlBox, state: ControlState, theme: MenuTheme, skin: MenuSkin = {}): void {
  const c = theme.color;
  const block = box.block;
  const fade = state.enabled ? 1 : theme.alpha.disabled;
  const part: PartState = { hover: state.hover !== null, press: state.press !== null, focus: state.focus, enabled: state.enabled };
  const rowTap = block.type === 'toggle' || (block.type === 'action' && block.tone !== 'accent');

  if (!skin.row?.(g, box, part, theme)) {
    // The back reaches a little past the column, so the label keeps the page's edge.
    if (rowTap && state.enabled && (state.hover !== null || state.press !== null)) {
      g.roundRect(box.x - 8, box.y, box.w + 16, box.h, theme.radius.row).fill({ color: 0xffffff, alpha: state.press !== null ? theme.alpha.press : theme.alpha.hover });
    }
    if (state.focus) g.roundRect(box.x - 8, box.y + 1, box.w + 16, box.h - 2, theme.radius.row).stroke({ width: 2, color: c.focus, alpha: 1 });
  }

  const icon = iconOf(box, state);
  if (box.icon && icon !== undefined) {
    const tone = block.type === 'action' && block.tone === 'danger' ? c.danger : c.text;
    drawMenuIcon(g, icon, box.icon.x + box.icon.w / 2, box.icon.y + box.icon.h / 2, box.icon.w, tone, fade, box.rtl);
  }

  if (block.type === 'action' && block.tone === 'accent' && box.widget) {
    const w = box.widget;
    const fill = state.press !== null ? mixColor(c.accent, 0x000000, 0.18) : state.hover !== null ? mixColor(c.accent, 0xffffff, 0.12) : c.accent;
    g.roundRect(w.x, w.y, w.w, w.h, theme.radius.button).fill({ color: fill, alpha: fade });
    if (state.focus) g.roundRect(w.x - 3, w.y - 3, w.w + 6, w.h + 6, theme.radius.button + 3).stroke({ width: 2, color: c.focus, alpha: 1 });
    controlText(g, box.label, c.accentText, fade);
    return;
  }

  controlText(g, box.label, block.type === 'action' && block.tone === 'danger' ? c.danger : c.text, fade);
  controlText(g, box.hint, c.textDim, fade);

  if (block.type === 'toggle' && box.widget) {
    if (!skin.toggle?.(g, box.widget, state.t, { ...part, rtl: box.rtl }, theme)) paintToggle(g, box.widget, state.t, box.rtl, theme, fade);
    return;
  }

  if (block.type === 'slider' && box.widget) {
    const value = typeof state.value === 'number' ? state.value : 0;
    const t = sliderPosition(block, value);
    if (!skin.slider?.(g, box.widget, t, { ...part, rtl: box.rtl }, theme)) paintSlider(g, box.widget, t, box.rtl, theme, part, fade);
    controlText(g, box.readout, c.textDim, fade, sliderText(block, value));
    return;
  }

  if (block.type === 'choice') {
    if (box.optionLayout === 'segments' && box.widget) {
      const w = box.widget;
      g.roundRect(w.x, w.y, w.w, w.h, theme.radius.button).fill({ color: c.surface, alpha: fade });
    }
    box.options.forEach((option, i) => {
      const on = option.value === state.value;
      const hot = state.enabled && (state.hover === i || state.press === i);
      if (box.optionLayout === 'segments') {
        if (on) g.roundRect(option.x + 2, option.y + 2, option.w - 4, option.h - 4, Math.max(0, theme.radius.button - 2)).fill({ color: c.accent, alpha: fade });
        else if (hot) g.roundRect(option.x + 2, option.y + 2, option.w - 4, option.h - 4, Math.max(0, theme.radius.button - 2)).fill({ color: 0xffffff, alpha: state.press === i ? theme.alpha.press : theme.alpha.hover });
        controlText(g, option.label, on ? c.accentText : c.text, fade);
      } else {
        if (hot) g.roundRect(option.x - 8, option.y, option.w + 16, option.h, theme.radius.row).fill({ color: 0xffffff, alpha: state.press === i ? theme.alpha.press : theme.alpha.hover });
        // A radio mark at the row's start: a square frame, filled when chosen.
        const r = 9;
        const cx = box.rtl ? option.x + option.w - r - 1 : option.x + r + 1;
        const cy = option.y + option.h / 2;
        g.rect(cx - r, cy - r, r * 2, r * 2).stroke({ width: 2, color: on ? c.accent : c.textDim, alpha: fade });
        if (on) g.rect(cx - r + 4.5, cy - r + 4.5, (r - 4.5) * 2, (r - 4.5) * 2).fill({ color: c.accent, alpha: fade });
        controlText(g, option.label, c.text, fade);
      }
    });
  }
}

// ── chrome ──────────────────────────────────────────────────────────────────

export interface ChromeState {
  /** The section whose tab is lit. */
  active: number;
  hoverTab: number;
  pressTab: number;
  focusTab: number;
  close: PartState;
}

export interface ChromeInput {
  frame: MenuFrame;
  tabs: readonly TabBox[];
  title: { text: string; spec: TextSpec } | null;
  theme: MenuTheme;
  skin: MenuSkin;
  /** False when the skin's panel hook returned a display object: the default back is not painted. */
  paintPanel: boolean;
}

/** The panel's default back: a soft shadow under a sheet, then the panel itself. */
export function paintPanel(g: SilkGraphics, frame: MenuFrame, theme: MenuTheme): void {
  const p = frame.panel;
  const shadow = theme.shadow;
  if (shadow && frame.mode !== 'fullscreen') {
    g.roundRect(p.x, p.y + shadow.y, p.w, p.h, frame.radius).fill({ color: shadow.color, alpha: shadow.alpha, blur: shadow.blur });
  }
  if (frame.radius > 0) g.roundRect(p.x, p.y, p.w, p.h, frame.radius);
  else g.rect(p.x, p.y, p.w, p.h);
  g.fill({ color: theme.color.panel, alpha: frame.mode === 'fullscreen' ? Math.max(theme.alpha.panel, 0.98) : theme.alpha.panel });
}

/** The header, the tabs or the rail, and the close button. */
export function paintChrome(g: SilkGraphics, input: ChromeInput, state: ChromeState): void {
  const { frame, tabs, theme, skin } = input;
  const c = theme.color;
  const rail = frame.nav === 'rail';
  if (input.paintPanel) paintPanel(g, frame, theme);

  if (input.title) paintText(g, input.title.text, frame.title.x, frame.title.y + (frame.title.h - input.title.spec.lineHeight) / 2, frame.title.w, 'center', input.title.spec, c.text, 1);

  // The close button: a square frame with a cross, as the HTML windows have it.
  const close = frame.close;
  if (!skin.close?.(g, close, state.close, theme)) {
    const cx = close.x + close.w / 2;
    const cy = close.y + close.h / 2;
    const r = Math.min(close.w, close.h) / 2 - 6;
    if (state.close.press || state.close.hover) g.rect(cx - r, cy - r, r * 2, r * 2).fill({ color: 0xffffff, alpha: state.close.press ? theme.alpha.press * 1.6 : theme.alpha.hover * 1.6 });
    g.rect(cx - r, cy - r, r * 2, r * 2).stroke({ width: 1.8, color: c.text, alpha: 0.9 });
    drawMenuIcon(g, 'close', cx, cy, r * 1.25, c.text, 1);
    if (state.close.focus) g.rect(cx - r - 4, cy - r - 4, (r + 4) * 2, (r + 4) * 2).stroke({ width: 2, color: c.focus, alpha: 1 });
  }

  const head = frame.header;
  g.rect(head.x, head.y + head.h - 1, head.w, 1).fill({ color: c.divider, alpha: theme.alpha.divider });

  if (frame.bar) {
    const bar = frame.bar;
    if (rail) {
      // A line between the rail and the page, on the page's side of the rail.
      const lineX = frame.view.x > bar.x ? bar.x + bar.w - 1 : bar.x;
      g.rect(lineX, bar.y, 1, bar.h).fill({ color: c.divider, alpha: theme.alpha.divider });
    } else {
      g.rect(bar.x, bar.y + bar.h - 1, bar.w, 1).fill({ color: c.divider, alpha: theme.alpha.divider });
    }
  }

  for (const tab of tabs) {
    const active = tab.index === state.active;
    const part = { hover: tab.index === state.hoverTab, press: tab.index === state.pressTab, focus: tab.index === state.focusTab, enabled: true, active, rail };
    if (!skin.tab?.(g, tab, part, theme)) {
      if (rail) {
        if (active) g.roundRect(tab.x, tab.y, tab.w, tab.h, theme.radius.row).fill({ color: c.surface, alpha: 1 });
        else if (part.hover || part.press) g.roundRect(tab.x, tab.y, tab.w, tab.h, theme.radius.row).fill({ color: 0xffffff, alpha: part.press ? theme.alpha.press : theme.alpha.hover });
        if (active) {
          const barX = frame.dir === 'rtl' ? tab.x + tab.w - 3 : tab.x;
          g.rect(barX, tab.y + 10, 3, tab.h - 20).fill({ color: c.accent, alpha: 1 });
        }
      } else {
        if (!active && (part.hover || part.press)) g.rect(tab.x, tab.y, tab.w, tab.h - 1).fill({ color: 0xffffff, alpha: part.press ? theme.alpha.press : theme.alpha.hover });
        if (active) g.rect(tab.x + 8, tab.y + tab.h - 3, Math.max(0, tab.w - 16), 3).fill({ color: c.accent, alpha: 1 });
      }
      if (part.focus) g.roundRect(tab.x + 2, tab.y + 2, tab.w - 4, tab.h - 4, theme.radius.row).stroke({ width: 2, color: c.focus, alpha: 1 });
    }
    const tone = active ? c.text : c.textDim;
    if (tab.iconBox && tab.icon) drawMenuIcon(g, tab.icon, tab.iconBox.x + tab.iconBox.w / 2, tab.iconBox.y + tab.iconBox.h / 2, tab.iconBox.w, tone, 1, frame.dir === 'rtl');
    if (tab.text && tab.label) paintText(g, tab.label, tab.text.x, tab.y + (tab.h - tab.text.spec.lineHeight) / 2, tab.text.w, tab.text.align, tab.text.spec, tone, 1);
  }
}

/** The scroll thumb's length and place for a page `content` tall in a window `view` tall, or null when it all fits. */
export function scrollThumb(view: number, content: number, y: number): { length: number; offset: number } | null {
  if (content <= view + 0.5 || view <= 0) return null;
  const length = Math.max(28, (view * view) / content);
  const max = content - view;
  const t = Math.max(0, Math.min(1, y / max));
  return { length, offset: (view - length) * t };
}
