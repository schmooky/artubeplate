// Where everything in the canvas menu goes. Numbers in, rectangles out: no Pixi, no DOM.
//
// Three layouts, all pure, so they run in a unit test and are computed once per change rather
// than per frame:
//
//   layoutFrame   the panel on the screen: full screen on a phone, a centred sheet on a desktop,
//                 a side panel on request; where the header, the tabs (or the section rail) and
//                 the scrolling window sit; safe-area insets taken off.
//   layoutTabs    one box per section in the tab strip or the rail, with a caption that shrinks
//                 and then gives way to its icon when the strip is narrow.
//   layoutPage    a section's blocks as a flat list of draw operations (text, rectangles, icons,
//                 pictures), the boxes of its controls, and the regions that take a tap.
//
// Right to left: every block is laid out as if the menu read left to right, and the builder
// mirrors each rectangle as it emits it (`x' = width - x - w`). So a switch that sits at the end
// of its row sits on the left in an Arabic menu without any block knowing about direction. Text
// keeps its own direction: an English paragraph inside an Arabic menu still reads left to right
// and is still aligned to its own start.
//
// Text is measured by a function passed in (pixi-silk's `measureText` in the game, fixed-width
// letters in a test). Every text is given a box it cannot leave: it wraps in it, or shrinks to a
// floor and is then cut with an ellipsis.

import {
  blockText,
  controlId,
  hasEmoji,
  plainText,
  resolveDir,
  type CalloutBlock,
  type CustomBlock,
  type GroupBlock,
  type HeadingBlock,
  type ImageBlock,
  type ListBlock,
  type MenuAlign,
  type MenuBlock,
  type MenuControlBlock,
  type MenuDir,
  type MenuIcon,
  type MenuImageSource,
  type MenuSection,
  type MenuSpan,
  type MenuText,
  type ParagraphBlock,
  type TableBlock,
} from './model';
import { isMenuIcon } from './icons';
import { isStyled, layoutRich, type MenuMeasure, type PhysicalAlign, type TextSpec } from './richtext';
import type { MenuTheme } from './theme';

export interface MenuRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MenuInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type MenuMode = 'fullscreen' | 'sheet' | 'side';
export type MenuNav = 'tabs' | 'rail' | 'none';

// ── the frame ───────────────────────────────────────────────────────────────

export interface FrameInput {
  /** The stage, in CSS pixels. */
  width: number;
  height: number;
  /** What a notch, a rounded corner or a home indicator takes off each edge. */
  safe?: Partial<MenuInsets>;
  theme: MenuTheme;
  /** `auto` is full screen on a phone and a sheet anywhere else. */
  mode?: MenuMode | 'auto';
  dir: MenuDir;
  /** How many sections there are: one needs no tabs. */
  sections: number;
  /** The edge a side panel stands on. Default `end`. */
  side?: 'start' | 'end';
}

export interface MenuFrame {
  mode: MenuMode;
  nav: MenuNav;
  dir: MenuDir;
  /** True on a small screen: tighter padding, a lower header. */
  phone: boolean;
  width: number;
  height: number;
  panel: MenuRect;
  /** Corner radius of the panel: none when it fills the screen. */
  radius: number;
  header: MenuRect;
  /** The band the title is centred in. */
  title: MenuRect;
  /** The close button's touch target. */
  close: MenuRect;
  /** The tab strip or the section rail. Null with a single section. */
  bar: MenuRect | null;
  /** The window the page scrolls behind. */
  view: MenuRect;
  /** The column the page is laid out in: `x` is from the window's left edge. */
  column: { x: number; w: number };
  padTop: number;
  /** Space under the last block, the home indicator's included. */
  padBottom: number;
  /** Where the panel comes from as it opens, in pixels from its resting place. */
  slide: { x: number; y: number };
}

/** A phone, as far as the menu cares: a screen too small for a sheet with air around it. */
export const isPhone = (width: number, height: number): boolean => Math.min(width, height) < 520 || width < 600;

export function layoutFrame(input: FrameInput): MenuFrame {
  const { width, height, theme, dir } = input;
  const s = theme.space;
  const safe: MenuInsets = { top: 0, right: 0, bottom: 0, left: 0, ...input.safe };
  const rtl = dir === 'rtl';
  const phone = isPhone(width, height);

  let mode: MenuMode = input.mode === undefined || input.mode === 'auto' ? (phone ? 'fullscreen' : 'sheet') : input.mode;
  // A sheet or a side panel with no room around it is a worse full screen: be one.
  if (mode === 'sheet' && (width < 480 || height < 420)) mode = 'fullscreen';
  if (mode === 'side' && width < s.sideWidth + 200) mode = 'fullscreen';

  let panel: MenuRect;
  let inner: MenuRect;
  if (mode === 'fullscreen') {
    panel = { x: 0, y: 0, w: width, h: height };
    // The bottom inset is not taken off here: the page scrolls under the home indicator and
    // ends with that much extra padding, as a native sheet does.
    inner = { x: safe.left, y: safe.top, w: Math.max(0, width - safe.left - safe.right), h: Math.max(0, height - safe.top) };
  } else if (mode === 'sheet') {
    const availW = width - safe.left - safe.right - s.sheetMargin * 2;
    const availH = height - safe.top - safe.bottom - s.sheetMargin * 2;
    const w = Math.round(Math.min(s.sheetWidth, availW));
    const h = Math.round(Math.min(760, availH));
    panel = { x: Math.round(safe.left + s.sheetMargin + (availW - w) / 2), y: Math.round(safe.top + s.sheetMargin + (availH - h) / 2), w, h };
    inner = { ...panel };
  } else {
    const w = Math.round(Math.min(s.sideWidth, width - 64));
    const atRight = (input.side ?? 'end') === 'end' ? !rtl : rtl;
    panel = { x: atRight ? width - w : 0, y: 0, w, h: height };
    const edge = atRight ? safe.right : safe.left;
    inner = { x: panel.x + (atRight ? 0 : edge), y: safe.top, w: w - edge, h: height - safe.top };
  }

  const headerH = phone ? Math.min(s.header, 52) : s.header;
  const header: MenuRect = { x: inner.x, y: inner.y, w: inner.w, h: headerH };
  const closeInset = phone ? 4 : 8;
  const closeSide = Math.min(s.close, headerH);
  const close: MenuRect = { x: inner.x + inner.w - closeSide - closeInset, y: header.y + (headerH - closeSide) / 2, w: closeSide, h: closeSide };
  // The title's band leaves the close button's width on both sides, so a centred title is
  // centred on the panel and not on what is left beside the button.
  const reserve = closeSide + closeInset * 2;
  const title: MenuRect = { x: inner.x + reserve, y: header.y, w: Math.max(0, inner.w - reserve * 2), h: headerH };

  const bodyTop = header.y + headerH;
  const bodyH = Math.max(0, inner.y + inner.h - bodyTop);
  let nav: MenuNav = 'none';
  let bar: MenuRect | null = null;
  let view: MenuRect = { x: inner.x, y: bodyTop, w: inner.w, h: bodyH };
  if (input.sections > 1) {
    if (inner.w >= 640 && bodyH >= 240) {
      nav = 'rail';
      const railW = Math.round(Math.min(s.rail, inner.w * 0.32));
      bar = { x: inner.x, y: bodyTop, w: railW, h: bodyH };
      view = { x: inner.x + railW, y: bodyTop, w: inner.w - railW, h: bodyH };
    } else {
      nav = 'tabs';
      const tabH = phone ? Math.min(s.tab, 44) : s.tab;
      bar = { x: inner.x, y: bodyTop, w: inner.w, h: tabH };
      view = { x: inner.x, y: bodyTop + tabH, w: inner.w, h: Math.max(0, bodyH - tabH) };
    }
  }

  const flip = (r: MenuRect): MenuRect => ({ ...r, x: inner.x + inner.w - (r.x - inner.x) - r.w });
  const pad = phone ? s.padPhone : s.pad;
  const columnW = Math.max(0, Math.min(s.contentMax, view.w - pad * 2));
  const frame: MenuFrame = {
    mode,
    nav,
    dir,
    phone,
    width,
    height,
    panel,
    radius: mode === 'fullscreen' ? 0 : theme.radius.panel,
    header,
    title,
    close: rtl ? flip(close) : close,
    bar: bar && rtl && nav === 'rail' ? flip(bar) : bar,
    view: rtl && nav === 'rail' ? flip(view) : view,
    column: { x: Math.round((view.w - columnW) / 2), w: columnW },
    padTop: phone ? Math.min(pad, 14) : Math.round(pad * 0.75),
    padBottom: pad + (mode === 'sheet' ? 0 : safe.bottom),
    slide: mode === 'side' ? { x: (panel.x > 0 ? 1 : -1) * theme.motion.slide * 2, y: 0 } : { x: 0, y: mode === 'fullscreen' ? theme.motion.slide : theme.motion.slide * 0.6 },
  };
  return frame;
}

// ── tabs ────────────────────────────────────────────────────────────────────

export interface TabBox extends MenuRect {
  id: string;
  index: number;
  /** The caption as drawn (in capitals when the theme says so). Empty when only the icon shows. */
  label: string;
  /** Where the caption is drawn. */
  text: { x: number; w: number; align: PhysicalAlign; spec: TextSpec } | null;
  icon: MenuIcon | null;
  iconBox: MenuRect | null;
}

const upper = (text: string, theme: MenuTheme): string => (theme.text.uppercase ? text.toLocaleUpperCase() : text);

function baseSpec(theme: MenuTheme, size: number, dir: MenuDir, over: Partial<TextSpec> = {}): TextSpec {
  return { font: theme.font, size, weight: theme.text.weight, italic: false, lineHeight: Math.round(size * theme.text.lineHeight), letterSpacing: 0, dir, ...over };
}

/**
 * One line that must fit `max`: it shrinks, down to the theme's floor, and what is still too wide
 * is cut with an ellipsis by the text engine (`maxWidth`).
 */
export function fitLine(text: string, spec: TextSpec, max: number, measure: MenuMeasure, minScale: number): { spec: TextSpec; width: number; height: number } {
  const natural = measure(text, spec);
  if (natural.width <= max || max <= 0) return { spec, width: natural.width, height: natural.height };
  const scale = Math.max(minScale, max / natural.width);
  const size = Math.max(1, Math.floor(spec.size * scale * 10) / 10);
  const shrunk: TextSpec = { ...spec, size, lineHeight: spec.lineHeight, letterSpacing: spec.letterSpacing * scale, maxWidth: max };
  const got = measure(text, shrunk);
  return { spec: shrunk, width: Math.min(got.width, max), height: Math.max(got.height, spec.lineHeight) };
}

export function layoutTabs(frame: MenuFrame, sections: readonly MenuSection[], theme: MenuTheme, measure: MenuMeasure): TabBox[] {
  const bar = frame.bar;
  if (!bar || frame.nav === 'none' || sections.length === 0) return [];
  const rtl = frame.dir === 'rtl';
  const out: TabBox[] = [];
  const iconSize = 20;
  const gap = 8;
  const labelSpec = (text: string): TextSpec =>
    baseSpec(theme, theme.text.tab, resolveDir('auto', text, frame.dir), { weight: theme.text.bold, letterSpacing: theme.text.uppercase ? theme.text.tracking : 0, lineHeight: Math.round(theme.text.tab * 1.3) });

  if (frame.nav === 'tabs') {
    const n = sections.length;
    const w = bar.w / n;
    sections.forEach((section, index) => {
      const slot = rtl ? n - 1 - index : index;
      const x = bar.x + slot * w;
      const label = upper(section.title, theme);
      const spec = labelSpec(label);
      const icon = isMenuIcon(section.icon) ? section.icon : null;
      const room = w - 12;
      const natural = measure(label, spec).width;
      const box: TabBox = { id: section.id, index, x, y: bar.y, w, h: bar.h, label, text: null, icon, iconBox: null };
      if (icon && natural + iconSize + gap <= room) {
        // Icon and caption side by side, the pair centred in the tab.
        const total = iconSize + gap + natural;
        const left = x + (w - total) / 2;
        const iconX = rtl ? left + natural + gap : left;
        const textX = rtl ? left : left + iconSize + gap;
        box.iconBox = { x: iconX, y: bar.y + (bar.h - iconSize) / 2, w: iconSize, h: iconSize };
        box.text = { x: textX, w: natural, align: 'left', spec };
      } else if (natural <= room || !icon || natural * theme.text.minScale <= room) {
        // The caption alone: at its size when it fits, shrunk when it nearly does.
        const fit = fitLine(label, spec, room, measure, theme.text.minScale);
        box.icon = null;
        box.text = { x: x + 6, w: room, align: 'center', spec: fit.spec };
      } else {
        // Too narrow for words: the icon stands for the section, the caption stays for readers.
        box.label = '';
        box.iconBox = { x: x + (w - iconSize) / 2, y: bar.y + (bar.h - iconSize) / 2, w: iconSize, h: iconSize };
      }
      out.push(box);
    });
    return out;
  }

  const rowH = 48;
  const inset = 8;
  const padX = 14;
  sections.forEach((section, index) => {
    const x = bar.x + inset;
    const w = bar.w - inset * 2;
    const y = bar.y + inset + index * (rowH + 4);
    const label = upper(section.title, theme);
    const icon = isMenuIcon(section.icon) ? section.icon : null;
    const iconRoom = icon ? iconSize + gap + 2 : 0;
    const room = Math.max(0, w - padX * 2 - iconRoom);
    const fit = fitLine(label, labelSpec(label), room, measure, theme.text.minScale);
    const iconX = rtl ? x + w - padX - iconSize : x + padX;
    const textX = rtl ? x + padX : x + padX + iconRoom;
    out.push({
      id: section.id,
      index,
      x,
      y,
      w,
      h: rowH,
      label,
      text: { x: textX, w: room, align: rtl ? 'right' : 'left', spec: fit.spec },
      icon,
      iconBox: icon ? { x: iconX, y: y + (rowH - iconSize) / 2, w: iconSize, h: iconSize } : null,
    });
  });
  return out;
}

// ── the page ────────────────────────────────────────────────────────────────

export interface TextOp extends MenuRect {
  kind: 'text';
  text: string;
  /** How the lines sit in the box. */
  align: PhysicalAlign;
  spec: TextSpec;
  color: number;
  alpha: number;
  /** True when the text holds a pictograph: it is drawn as a SilkText to keep its colours. */
  emoji: boolean;
}

export interface RectOp extends MenuRect {
  kind: 'rect';
  radius: number;
  color: number;
  alpha: number;
}

export interface IconOp extends MenuRect {
  kind: 'icon';
  icon: MenuIcon;
  color: number;
  alpha: number;
  /** Mirror a glyph that points somewhere (right to left). */
  flip: boolean;
}

export interface ImageOp extends MenuRect {
  kind: 'image';
  source: MenuImageSource;
}

export interface CustomOp extends MenuRect {
  kind: 'custom';
  block: CustomBlock;
}

export type DrawOp = TextOp | RectOp | IconOp | ImageOp | CustomOp;

export interface ControlText {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  align: PhysicalAlign;
  spec: TextSpec;
}

export interface ControlOption extends MenuRect {
  value: string;
  label: ControlText;
}

/** A control's row: where its parts are. The painter draws it again whenever its state changes. */
export interface ControlBox extends MenuRect {
  index: number;
  /** The block's id, or one made from its place on the page. */
  id: string;
  block: MenuControlBlock;
  /** True when the menu reads right to left: a switch is on towards the left, a slider fills from the right. */
  rtl: boolean;
  label: ControlText | null;
  hint: ControlText | null;
  icon: MenuRect | null;
  /** The switch, the slider's track, or the filled button. */
  widget: MenuRect | null;
  /** A slider's value, as text. */
  readout: ControlText | null;
  options: ControlOption[];
  /** `segments` is a row of options, `rows` a column of them. */
  optionLayout: 'segments' | 'rows';
}

export type MenuHit = (MenuRect & { kind: 'control'; index: number; option: number }) | (MenuRect & { kind: 'link'; span: MenuSpan });

export interface MenuPage {
  width: number;
  height: number;
  dir: MenuDir;
  ops: DrawOp[];
  controls: ControlBox[];
  hits: MenuHit[];
  /** Each top-level block's box, in order: what the tests check and what a focus scrolls to. */
  outline: Array<MenuRect & { block: MenuBlock }>;
}

export interface PageInput {
  /** Width of the column the blocks are laid out in. */
  width: number;
  theme: MenuTheme;
  dir: MenuDir;
  measure: MenuMeasure;
}

const physical = (align: MenuAlign, dir: MenuDir): PhysicalAlign => (align === 'center' ? 'center' : (align === 'start') === (dir === 'ltr') ? 'left' : 'right');

/** Cells that read as figures line up on their end: digits, signs, separators, currency and the times mark. */
const NUMERIC = /^[\s\d.,:;%×xX+\-–—/()€$£¥₺₽₹]*$/;

const isControl = (block: MenuBlock): block is MenuControlBlock => block.type === 'toggle' || block.type === 'slider' || block.type === 'choice' || block.type === 'action';

/** The size of a picture, when the source can say it without loading anything. */
function naturalSize(source: MenuImageSource): { w: number; h: number } | null {
  if (typeof source === 'string' || typeof source === 'function') return null;
  const { width, height } = source as { width?: unknown; height?: unknown };
  return typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0 ? { w: width, h: height } : null;
}

class PageBuilder {
  readonly ops: DrawOp[] = [];
  readonly controls: ControlBox[] = [];
  readonly hits: MenuHit[] = [];
  private readonly rtl: boolean;

  constructor(
    private readonly width: number,
    private readonly theme: MenuTheme,
    private readonly dir: MenuDir,
    private readonly measure: MenuMeasure,
  ) {
    this.rtl = dir === 'rtl';
  }

  /** The physical left edge of a box laid out as if the menu read left to right. */
  px(x: number, w: number): number {
    return this.rtl ? this.width - x - w : x;
  }

  spec(size: number, dir: MenuDir, over: Partial<TextSpec> = {}): TextSpec {
    return baseSpec(this.theme, size, dir, over);
  }

  private dirOf(block: MenuBlock, sample: string): MenuDir {
    return 'dir' in block && block.dir ? resolveDir(block.dir, sample, this.dir) : this.dir;
  }

  rect(x: number, y: number, w: number, h: number, color: number, alpha: number, radius = 0): void {
    this.ops.push({ kind: 'rect', x: this.px(x, w), y, w, h, radius, color, alpha });
  }

  /** A wrapped text in a box `w` wide. Returns its height. */
  wrapped(text: string, x: number, y: number, w: number, spec: TextSpec, color: number, alpha: number, align: MenuAlign, maxLines = 0): number {
    const set: TextSpec = { ...spec, wrap: w, maxWidth: w, ...(maxLines > 0 ? { maxLines } : {}) };
    const size = this.measure(text, set);
    const h = Math.max(size.height, spec.lineHeight);
    this.ops.push({ kind: 'text', text, x: this.px(x, w), y, w, h, align: physical(align, spec.dir), spec: set, color, alpha, emoji: hasEmoji(text) });
    return h;
  }

  /** One line fitted to `w`. Returns its height. */
  line(text: string, x: number, y: number, w: number, spec: TextSpec, color: number, alpha: number, align: MenuAlign, alignDir: MenuDir = spec.dir): number {
    const fit = fitLine(text, spec, w, this.measure, this.theme.text.minScale);
    const h = Math.max(fit.height, spec.lineHeight);
    this.ops.push({ kind: 'text', text, x: this.px(x, w), y, w, h, align: physical(align, alignDir), spec: fit.spec, color, alpha, emoji: hasEmoji(text) });
    return h;
  }

  /** Plain or rich text, wrapped. Returns its height. */
  flow(text: MenuText, x: number, y: number, w: number, spec: TextSpec, color: number, alpha: number, align: MenuAlign): number {
    if (typeof text === 'string' || !text.some(isStyled)) return this.wrapped(plainText(text), x, y, w, spec, color, alpha, align);
    const t = this.theme;
    const rich = layoutRich(text, spec, { width: w, align: physical(align, spec.dir), bold: t.text.bold, measure: this.measure });
    const left = this.px(x, w);
    for (const run of rich.runs) {
      const link = !!(run.span.href || run.span.onPress);
      const rx = left + run.x;
      if (run.kind === 'box') {
        if (run.span.image !== undefined) this.ops.push({ kind: 'image', source: run.span.image, x: rx, y: y + run.y, w: run.w, h: run.h });
        else if (run.span.icon !== undefined) this.ops.push({ kind: 'icon', icon: run.span.icon, x: rx, y: y + run.y, w: run.w, h: run.h, color: run.span.color ?? color, alpha, flip: this.rtl });
      } else {
        const runColor = run.span.color ?? (link ? t.color.link : color);
        this.ops.push({ kind: 'text', text: run.text, x: rx, y: y + run.y, w: run.w, h: run.h, align: 'left', spec: run.spec, color: runColor, alpha: link ? 1 : alpha, emoji: hasEmoji(run.text) });
        // A link is underlined, so it does not depend on its colour alone to be seen.
        if (link) this.ops.push({ kind: 'rect', x: rx, y: y + run.y + run.h - 3, w: run.w, h: 1, radius: 0, color: runColor, alpha: 0.9 });
      }
      if (link) this.hits.push({ kind: 'link', span: run.span, x: rx, y: y + run.y, w: run.w, h: run.h });
    }
    return rich.height;
  }

  /** A column of blocks. Returns its height. */
  stack(blocks: readonly MenuBlock[], x: number, y: number, w: number, outline?: MenuPage['outline']): number {
    const gap = this.theme.space.gap;
    let at = y;
    let previous: MenuBlock | null = null;
    for (const block of blocks) {
      if (previous) {
        // Rows of controls sit flush, as a list does; a section heading takes more air above it.
        if (isControl(previous) && isControl(block)) at += 0;
        else if (block.type === 'heading' && (block.level ?? 1) === 1) at += Math.round(gap * 1.7);
        else at += gap;
      }
      const h = this.block(block, x, at, w);
      outline?.push({ block, x: this.px(x, w), y: at, w, h });
      at += h;
      previous = block;
    }
    return at - y;
  }

  block(block: MenuBlock, x: number, y: number, w: number): number {
    switch (block.type) {
      case 'heading':
        return this.heading(block, x, y, w);
      case 'paragraph':
        return this.paragraph(block, x, y, w);
      case 'list':
        return this.list(block, x, y, w);
      case 'table':
        return this.table(block, x, y, w);
      case 'image':
        return this.image(block, x, y, w);
      case 'toggle':
      case 'slider':
      case 'choice':
      case 'action':
        return this.control(block, x, y, w);
      case 'divider':
        this.rect(x, y, w, 1, this.theme.color.divider, this.theme.alpha.divider);
        return 1;
      case 'spacer':
        return Math.max(0, block.size ?? this.theme.space.gap);
      case 'callout':
        return this.callout(block, x, y, w);
      case 'group':
        return this.group(block, x, y, w);
      case 'custom':
        return this.custom(block, x, y, w);
      default:
        return 0;
    }
  }

  private heading(block: HeadingBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    const level = block.level ?? 1;
    const caps = t.text.uppercase && level !== 2;
    const text = caps ? block.text.toLocaleUpperCase() : block.text;
    const dir = this.dirOf(block, block.text);
    const size = t.text.heading[level - 1] ?? t.text.body;
    const spec = this.spec(size, dir, { weight: t.text.headingWeight, lineHeight: Math.round(size * 1.3), letterSpacing: caps ? t.text.tracking : 0 });
    const h = this.wrapped(text, x, y, w, spec, level === 3 ? t.color.textDim : t.color.text, 1, block.align ?? 'start');
    if (level !== 1) return h;
    // A section title stands on a rule, as the HTML rules page has it.
    this.rect(x, y + h + 8, w, 1, t.color.divider, t.alpha.divider);
    return h + 9;
  }

  private paragraph(block: ParagraphBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    const tone = block.tone ?? 'body';
    const dir = this.dirOf(block, plainText(block.text));
    const size = tone === 'small' ? t.text.small : t.text.body;
    const spec = this.spec(size, dir);
    return this.flow(block.text, x, y, w, spec, tone === 'body' ? t.color.text : t.color.textDim, tone === 'body' ? t.alpha.body : 1, block.align ?? 'start');
  }

  private list(block: ListBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    const dir = this.dirOf(block, block.items.map(plainText).join('\n'));
    // A list with its own direction puts its markers on its own start side, whatever the menu's.
    const swap = dir !== this.dir;
    const spec = this.spec(t.text.body, dir);
    // An item with no marker of its own gets its number, or a small square drawn in the marker's place.
    const markers = block.items.map((_, i) => block.markers?.[i] || (block.ordered ? `${i + 1}.` : ''));
    const square = Math.max(4, Math.round(spec.size * 0.3));
    const markerW = Math.min(w * 0.3, Math.ceil(Math.max(14, ...markers.map((m) => (m ? this.measure(m, spec).width : square))) + 8));
    const textW = Math.max(0, w - markerW);
    let at = y;
    block.items.forEach((item, i) => {
      if (i > 0) at += 6;
      const markerX = swap ? x + textW : x;
      const textX = swap ? x : x + markerW;
      const marker = markers[i] ?? '';
      if (marker) this.line(marker, markerX, at, markerW, spec, t.color.textDim, 1, 'start');
      else this.rect(swap ? markerX + markerW - square - 1 : markerX + 1, at + Math.round((spec.lineHeight - square) / 2), square, square, t.color.textDim, 1);
      at += this.flow(item, textX, at, textW, spec, t.color.text, t.alpha.body, 'start');
    });
    return at - y;
  }

  private table(block: TableBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    const dir = this.dirOf(block, blockText(block));
    const cols = Math.max(block.columns?.length ?? 0, ...block.rows.map((r) => r.cells.length), 0);
    const hasImage = block.rows.some((r) => r.image !== undefined);
    const hasLabel = block.rows.some((r) => !!r.label);
    const img = hasImage ? Math.min(block.imageSize ?? t.space.image, Math.max(28, w * 0.22)) : 0;
    const gap = 12;
    const padY = 9;
    const cellSize = Math.min(t.text.body, 15);
    const cellSpec = this.spec(cellSize, dir, { lineHeight: Math.round(cellSize * 1.35) });
    const labelSpec = this.spec(cellSize, dir, { weight: t.text.bold, lineHeight: Math.round(cellSize * 1.35) });
    const headSpec = this.spec(t.text.small - 0.5, dir, { weight: t.text.bold, lineHeight: Math.round(t.text.small * 1.3), letterSpacing: t.text.uppercase ? t.text.tracking * 0.6 : 0 });
    const heads = (block.columns ?? []).map((c) => upper(c, t));
    const widthOf = (text: string, spec: TextSpec): number => (text ? this.measure(text, spec).width : 0);
    const colNat = Array.from({ length: cols }, (_, c) => Math.ceil(Math.max(widthOf(heads[c] ?? '', headSpec), ...block.rows.map((r) => widthOf(r.cells[c] ?? '', cellSpec)))));
    const labelNat = Math.ceil(Math.max(0, ...block.rows.map((r) => widthOf(r.label ?? '', labelSpec))));
    const colAlign = Array.from({ length: cols }, (_, c): MenuAlign => {
      if (block.align === 'start' || block.align === 'end') return block.align;
      return block.rows.every((r) => NUMERIC.test(r.cells[c] ?? '')) && block.rows.some((r) => (r.cells[c] ?? '').trim()) ? 'end' : 'start';
    });
    const fixed = img + (hasImage ? gap : 0);
    const natSum = colNat.reduce((a, b) => a + b, 0);
    const rule = (at: number): void => this.rect(x, at, w, 1, t.color.divider, t.alpha.divider);

    if (block.wrap) return this.wrapTable(block, x, y, w, { img, gap, padY, cellSpec, labelSpec, headSpec, heads, labelNat, colNat, hasLabel });

    // A grid when every column keeps a readable width, else a card per row.
    const labelFloor = hasLabel ? Math.min(labelNat, 64) : 0;
    const tight = fixed + labelFloor + colNat.reduce((sum, n) => sum + Math.max(34, n * t.text.minScale), 0) + gap * cols;
    if (cols > 0 && tight > w) return this.cardTable(block, x, y, w, { img, gap, padY, cellSpec, labelSpec, heads });

    // Columns: the picture, the name (which takes what is left), then the cells.
    const colW: number[] = [];
    let labelW = 0;
    const lead = hasLabel || hasImage;
    const room = w - fixed - gap * (lead ? cols : Math.max(0, cols - 1));
    if (natSum + labelFloor <= room) {
      // Roomy: the name keeps its own width, the cells theirs, and what is left is shared. With
      // a name the cells stay close together and the name takes the rest; with none the cells
      // share the whole width.
      const labelWant = hasLabel ? Math.min(labelNat, room - natSum) : 0;
      const spare = room - natSum - labelWant;
      const each = cols ? (hasLabel ? Math.min(spare / cols, 40) : spare / cols) : 0;
      for (let c = 0; c < cols; c++) colW.push((colNat[c] ?? 0) + each);
      labelW = hasLabel ? room - colW.reduce((a, b) => a + b, 0) : 0;
    } else {
      // Tight: the name keeps a floor and the cells shrink in proportion.
      const forCells = room - labelFloor;
      for (let c = 0; c < cols; c++) colW.push(((colNat[c] ?? 0) * forCells) / (natSum || 1));
      labelW = labelFloor;
    }
    const colX: number[] = [];
    let cx = x + fixed + (hasLabel ? labelW : 0) + (lead ? gap : 0);
    for (let c = 0; c < cols; c++) {
      colX.push(cx);
      cx += (colW[c] ?? 0) + gap;
    }

    let at = y;
    if (heads.length) {
      for (let c = 0; c < cols; c++) {
        const head = heads[c];
        if (head) this.line(head, colX[c] ?? x, at, colW[c] ?? 0, headSpec, t.color.textDim, 1, colAlign[c] ?? 'start', this.dir);
      }
      at += headSpec.lineHeight + 8;
      rule(at);
      at += 1;
    }
    block.rows.forEach((row, r) => {
      const labelH = row.label ? Math.max(this.measure(row.label, { ...labelSpec, wrap: labelW, maxWidth: labelW, maxLines: 2 }).height, labelSpec.lineHeight) : 0;
      const rowH = Math.max(img, labelH, cellSpec.lineHeight) + padY * 2;
      if (row.image !== undefined) this.ops.push({ kind: 'image', source: row.image, x: this.px(x, img), y: at + (rowH - img) / 2, w: img, h: img });
      if (row.label) this.wrapped(row.label, x + fixed, at + (rowH - labelH) / 2, labelW, labelSpec, t.color.text, 1, 'start', 2);
      for (let c = 0; c < cols; c++) {
        const cell = row.cells[c];
        if (cell) this.line(cell, colX[c] ?? x, at + (rowH - cellSpec.lineHeight) / 2, colW[c] ?? 0, cellSpec, t.color.text, t.alpha.body, colAlign[c] ?? 'start', this.dir);
      }
      at += rowH;
      if (r < block.rows.length - 1) {
        rule(at);
        at += 1;
      }
    });
    return at - y;
  }

  /** A table too wide for its column: each row is a card, its cells listed under its name. */
  private cardTable(
    block: TableBlock,
    x: number,
    y: number,
    w: number,
    p: { img: number; gap: number; padY: number; cellSpec: TextSpec; labelSpec: TextSpec; heads: string[] },
  ): number {
    const t = this.theme;
    const fixed = p.img ? p.img + p.gap : 0;
    const textW = Math.max(0, w - fixed);
    let at = y;
    block.rows.forEach((row, r) => {
      const top = at + p.padY;
      let ty = top;
      if (row.label) ty += this.wrapped(row.label, x + fixed, ty, textW, p.labelSpec, t.color.text, 1, 'start', 2) + 2;
      // "caption value" pairs flow like words and wrap as a paragraph would.
      let lx = 0;
      row.cells.forEach((cell, c) => {
        if (!cell) return;
        const head = p.heads[c];
        const text = head ? `${head}  ${cell}` : cell;
        const width = Math.min(textW, Math.ceil(this.measure(text, p.cellSpec).width));
        if (lx > 0 && lx + width > textW) {
          lx = 0;
          ty += p.cellSpec.lineHeight + 2;
        }
        this.line(text, x + fixed + lx, ty, width, p.cellSpec, t.color.text, t.alpha.body, 'start', this.dir);
        lx += width + 16;
      });
      if (row.cells.some(Boolean)) ty += p.cellSpec.lineHeight;
      const rowH = Math.max(p.img, ty - top) + p.padY * 2;
      if (row.image !== undefined) this.ops.push({ kind: 'image', source: row.image, x: this.px(x, p.img), y: at + (rowH - p.img) / 2, w: p.img, h: p.img });
      at += rowH;
      if (r < block.rows.length - 1) {
        this.rect(x, at, w, 1, t.color.divider, t.alpha.divider);
        at += 1;
      }
    });
    return at - y;
  }

  /** A table of words: a term and what it means. Cells wrap; on a narrow column they go under the term. */
  private wrapTable(
    block: TableBlock,
    x: number,
    y: number,
    w: number,
    p: { img: number; gap: number; padY: number; cellSpec: TextSpec; labelSpec: TextSpec; headSpec: TextSpec; heads: string[]; labelNat: number; colNat: number[]; hasLabel: boolean },
  ): number {
    const t = this.theme;
    const cols = p.colNat.length;
    const fixed = p.img ? p.img + p.gap : 0;
    const stacked = w - fixed < 340 || cols === 0;
    const labelW = stacked ? w - fixed : p.hasLabel ? Math.min(p.labelNat, Math.round((w - fixed) * 0.36)) : 0;
    const rest = w - fixed - labelW - (p.hasLabel ? p.gap : 0);
    const cellW = stacked ? w - fixed : cols ? (rest - p.gap * (cols - 1)) / cols : 0;
    let at = y;
    if (!stacked && p.heads.length) {
      p.heads.forEach((head, c) => {
        if (head) this.line(head, x + fixed + labelW + (p.hasLabel ? p.gap : 0) + c * (cellW + p.gap), at, cellW, p.headSpec, t.color.textDim, 1, 'start', this.dir);
      });
      at += p.headSpec.lineHeight + 8;
      this.rect(x, at, w, 1, t.color.divider, t.alpha.divider);
      at += 1;
    }
    block.rows.forEach((row, r) => {
      const top = at + p.padY;
      let bottom = top;
      if (stacked) {
        let ty = top;
        if (row.label) ty += this.wrapped(row.label, x + fixed, ty, labelW, p.labelSpec, t.color.text, 1, 'start') + 2;
        for (const cell of row.cells) if (cell) ty += this.wrapped(cell, x + fixed, ty, cellW, p.cellSpec, t.color.text, t.alpha.body, 'start');
        bottom = ty;
      } else {
        if (row.label) bottom = Math.max(bottom, top + this.wrapped(row.label, x + fixed, top, labelW, p.labelSpec, t.color.text, 1, 'start'));
        row.cells.forEach((cell, c) => {
          if (cell) bottom = Math.max(bottom, top + this.wrapped(cell, x + fixed + labelW + (p.hasLabel ? p.gap : 0) + c * (cellW + p.gap), top, cellW, p.cellSpec, t.color.text, t.alpha.body, 'start'));
        });
      }
      const rowH = Math.max(p.img, bottom - top) + p.padY * 2;
      if (row.image !== undefined) this.ops.push({ kind: 'image', source: row.image, x: this.px(x, p.img), y: at + p.padY, w: p.img, h: p.img });
      at += rowH;
      if (r < block.rows.length - 1) {
        this.rect(x, at, w, 1, t.color.divider, t.alpha.divider);
        at += 1;
      }
    });
    return at - y;
  }

  private image(block: ImageBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    const natural = naturalSize(block.source);
    const dir = this.dirOf(block, [block.title ?? '', plainText(block.text)].join('\n'));
    const hasCopy = block.text !== undefined || !!block.title;

    if (hasCopy) {
      const beside = w >= 340;
      const boxW = Math.round(Math.min(block.width ?? 120, beside ? w * 0.4 : w));
      const boxH = Math.round(block.height ?? (natural ? (boxW * natural.h) / natural.w : boxW));
      const gap = 16;
      const textX = beside ? (block.side === 'end' ? x : x + boxW + gap) : x;
      const textW = beside ? w - boxW - gap : w;
      const imageX = beside ? (block.side === 'end' ? x + w - boxW : x) : x + (w - boxW) / 2;
      let ty = beside ? y : y + boxH + 10;
      const textTop = ty;
      if (block.title) {
        const size = t.text.heading[1];
        ty += this.wrapped(block.title, textX, ty, textW, this.spec(size, dir, { weight: t.text.headingWeight, lineHeight: Math.round(size * 1.3) }), t.color.text, 1, 'start') + 4;
      }
      if (block.text !== undefined) ty += this.flow(block.text, textX, ty, textW, this.spec(t.text.body, dir), t.color.text, t.alpha.body, 'start');
      const textH = ty - textTop;
      // Beside its copy the picture is centred on it when the copy is the taller of the two.
      const imageY = beside ? y + Math.max(0, Math.min(8, (textH - boxH) / 2)) : y;
      this.ops.push({ kind: 'image', source: block.source, x: this.px(imageX, boxW), y: imageY, w: boxW, h: boxH });
      return beside ? Math.max(boxH, textH) : boxH + 10 + textH;
    }

    const boxW = Math.round(Math.min(block.width ?? natural?.w ?? Math.min(w, 480), w));
    const ratio = block.width && block.height ? block.height / block.width : natural ? natural.h / natural.w : 9 / 16;
    const boxH = Math.round(block.height && !block.width ? block.height : boxW * ratio);
    const align = block.align ?? 'center';
    const ix = align === 'center' ? x + (w - boxW) / 2 : align === 'end' ? x + w - boxW : x;
    this.ops.push({ kind: 'image', source: block.source, x: this.px(ix, boxW), y, w: boxW, h: boxH });
    let h = boxH;
    if (block.caption) {
      const spec = this.spec(t.text.small, this.dirOf(block, block.caption));
      h += 8 + this.wrapped(block.caption, x, y + boxH + 8, w, spec, t.color.textDim, 1, 'center');
    }
    return h;
  }

  private callout(block: CalloutBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    const pad = 14;
    const bar = 3;
    const dir = this.dirOf(block, [block.title ?? '', plainText(block.text)].join('\n'));
    const innerX = x + pad + bar;
    const innerW = Math.max(0, w - pad * 2 - bar);
    // The back is emitted first and sized afterwards: it has to lie under the text it frames.
    const back: RectOp = { kind: 'rect', x: this.px(x, w), y, w, h: 0, radius: t.radius.row, color: t.color.surface, alpha: 1 };
    const edge: RectOp = { kind: 'rect', x: this.px(x, bar), y, w: bar, h: 0, radius: 0, color: block.tone === 'warning' ? t.color.danger : block.tone === 'accent' ? t.color.accent : t.color.textDim, alpha: 1 };
    this.ops.push(back, edge);
    let at = y + pad;
    if (block.title) at += this.wrapped(block.title, innerX, at, innerW, this.spec(t.text.label, dir, { weight: t.text.bold, lineHeight: Math.round(t.text.label * 1.35) }), t.color.text, 1, 'start') + 4;
    at += this.flow(block.text, innerX, at, innerW, this.spec(t.text.body - 0.5, dir), t.color.text, t.alpha.body, 'start');
    const h = at + pad - y;
    back.h = h;
    edge.h = h;
    return h;
  }

  private group(block: GroupBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    let at = y;
    if (block.title) at += this.heading({ type: 'heading', text: block.title, level: 2, ...(block.dir ? { dir: block.dir } : {}) }, x, at, w) + 8;
    const gap = t.space.gap;
    const n = Math.max(1, Math.min(block.columns ?? 1, Math.floor((w + gap) / (200 + gap)), block.content.length));
    if (n <= 1) return at - y + this.stack(block.content, x, at, w);
    const colW = (w - gap * (n - 1)) / n;
    for (let i = 0; i < block.content.length; i += n) {
      if (i > 0) at += gap;
      let rowH = 0;
      for (let c = 0; c < n; c++) {
        const child = block.content[i + c];
        if (child) rowH = Math.max(rowH, this.block(child, x + c * (colW + gap), at, colW));
      }
      at += rowH;
    }
    return at - y;
  }

  private custom(block: CustomBlock, x: number, y: number, w: number): number {
    const cw = Math.max(0, Math.min(w, typeof block.width === 'function' ? block.width(w) : (block.width ?? w)));
    const h = Math.max(0, typeof block.height === 'function' ? block.height(cw) : block.height);
    const align = block.align ?? 'start';
    const cx = align === 'center' ? x + (w - cw) / 2 : align === 'end' ? x + w - cw : x;
    this.ops.push({ kind: 'custom', block, x: this.px(cx, cw), y, w: cw, h });
    return h;
  }

  private controlText(text: string, x: number, y: number, w: number, spec: TextSpec, align: MenuAlign, maxLines: number): ControlText {
    const set: TextSpec = { ...spec, wrap: w, maxWidth: w, maxLines };
    const h = Math.max(this.measure(text, set).height, spec.lineHeight);
    return { text, x: this.px(x, w), y, w, h, align: physical(align, this.dir), spec: set };
  }

  private control(block: MenuControlBlock, x: number, y: number, w: number): number {
    const t = this.theme;
    const index = this.controls.length;
    const id = controlId(block, index);
    const dir = this.dirOf(block, block.label);
    const iconSize = 24;
    const gap = 12;
    const labelSpec = this.spec(t.text.label, dir, { weight: t.text.bold, lineHeight: Math.round(t.text.label * 1.3), letterSpacing: t.text.uppercase ? t.text.tracking : 0 });
    const hintSpec = this.spec(t.text.hint, dir, { lineHeight: Math.round(t.text.hint * 1.4) });
    const label = upper(block.label, t);
    const box: ControlBox = { index, id, block, rtl: this.rtl, x: this.px(x, w), y, w, h: 0, label: null, hint: null, icon: null, widget: null, readout: null, options: [], optionLayout: 'segments' };
    this.controls.push(box);
    const hit = (rx: number, ry: number, rw: number, rh: number, option = -1): void => void this.hits.push({ kind: 'control', index, option, x: this.px(rx, rw), y: ry, w: rw, h: rh });

    if (block.type === 'action' && block.tone === 'accent') {
      const h = 48;
      const spec = fitLine(label, { ...labelSpec, dir }, w - 24, this.measure, t.text.minScale).spec;
      box.widget = { x: this.px(x, w), y: y + 4, w, h };
      box.label = { text: label, x: this.px(x + 12, w - 24), y: y + 4 + (h - labelSpec.lineHeight) / 2, w: w - 24, h: labelSpec.lineHeight, align: 'center', spec };
      box.h = h + 8;
      hit(x, y + 4, w, h);
      return box.h;
    }

    const hasIcon = block.type !== 'choice' && block.icon !== undefined;
    const lead = hasIcon ? iconSize + gap : 0;
    // What stands at the row's end: a switch, or a slider's value.
    const trail = block.type === 'toggle' ? t.control.switchWidth + gap : block.type === 'slider' ? 56 + gap : 0;
    const labelW = Math.max(0, w - lead - trail);
    const labelBox = this.controlText(label, x + lead, 0, labelW, labelSpec, 'start', 2);
    const hintBox = block.hint ? this.controlText(block.hint, x + lead, 0, labelW, hintSpec, 'start', 3) : null;
    const textH = labelBox.h + (hintBox ? hintBox.h + 2 : 0);
    const headH = Math.max(block.type === 'choice' ? 40 : t.space.row, textH + 20);
    labelBox.y = y + (headH - textH) / 2;
    if (hintBox) hintBox.y = labelBox.y + labelBox.h + 2;
    box.label = labelBox;
    box.hint = hintBox;
    if (hasIcon) box.icon = { x: this.px(x, iconSize), y: y + (headH - iconSize) / 2, w: iconSize, h: iconSize };

    if (block.type === 'toggle') {
      const sw = t.control.switchWidth;
      const sh = t.control.switchHeight;
      box.widget = { x: this.px(x + w - sw, sw), y: y + (headH - sh) / 2, w: sw, h: sh };
      box.h = headH;
      hit(x, y, w, headH);
      return box.h;
    }

    if (block.type === 'action') {
      box.h = headH;
      hit(x, y, w, headH);
      return box.h;
    }

    if (block.type === 'slider') {
      const thumb = t.control.thumb;
      const band = 32;
      const trackY = y + headH - 6 + (band - t.control.track) / 2;
      box.widget = { x: this.px(x + thumb / 2, w - thumb), y: trackY, w: Math.max(0, w - thumb), h: t.control.track };
      box.readout = { text: '', x: this.px(x + w - 56, 56), y: y + (headH - labelSpec.lineHeight) / 2, w: 56, h: labelSpec.lineHeight, align: physical('end', this.dir), spec: this.spec(t.text.label, 'ltr', { lineHeight: labelSpec.lineHeight }) };
      box.h = headH - 6 + band + 4;
      // The band around the track takes the drag; it is taller than the track so a thumb can find it.
      hit(x, y + headH - 6, w, band, 0);
      return box.h;
    }

    // A choice: its options as one segmented row when the captions fit, else as a column.
    const options = block.options;
    const n = options.length;
    const optSpec = this.spec(t.text.label - 1, dir, { weight: t.text.bold, lineHeight: Math.round(t.text.label * 1.3) });
    const widest = Math.max(0, ...options.map((o) => this.measure(o.label, optSpec).width));
    const segW = n ? w / n : w;
    if (n > 0 && widest * t.text.minScale + 16 <= segW) {
      const segH = 40;
      const top = y + headH;
      options.forEach((option, i) => {
        const ox = x + i * segW;
        const fit = fitLine(option.label, optSpec, segW - 16, this.measure, t.text.minScale);
        box.options.push({ value: option.value, x: this.px(ox, segW), y: top, w: segW, h: segH, label: { text: option.label, x: this.px(ox + 8, segW - 16), y: top + (segH - optSpec.lineHeight) / 2, w: segW - 16, h: optSpec.lineHeight, align: 'center', spec: fit.spec } });
        hit(ox, top, segW, segH, i);
      });
      box.widget = { x: this.px(x, w), y: top, w, h: segH };
      box.h = headH + segH + 10;
      return box.h;
    }
    box.optionLayout = 'rows';
    const rowH = 44;
    const dot = 20;
    let at = y + headH;
    options.forEach((option, i) => {
      const text = this.controlText(option.label, x + dot + gap, 0, Math.max(0, w - dot - gap), optSpec, 'start', 2);
      const h = Math.max(rowH, text.h + 16);
      text.y = at + (h - text.h) / 2;
      box.options.push({ value: option.value, x: this.px(x, w), y: at, w, h, label: text });
      hit(x, at, w, h, i);
      at += h;
    });
    box.h = at - y + 6;
    return box.h;
  }
}

/** A section's blocks, laid out in a column `width` wide. */
export function layoutPage(blocks: readonly MenuBlock[], input: PageInput): MenuPage {
  const builder = new PageBuilder(input.width, input.theme, input.dir, input.measure);
  const outline: MenuPage['outline'] = [];
  const height = builder.stack(blocks, 0, 0, input.width, outline);
  return { width: input.width, height, dir: input.dir, ops: builder.ops, controls: builder.controls, hits: builder.hits, outline };
}

// ── what is in view ─────────────────────────────────────────────────────────

/** A band of the page: the operations that start in it. The painter builds one graphics per band. */
export interface PageChunk {
  top: number;
  bottom: number;
  ops: DrawOp[];
}

/** Cut a page into bands `height` tall. An operation belongs to the band its top is in. */
export function chunkPage(ops: readonly DrawOp[], height: number): PageChunk[] {
  const size = Math.max(64, height);
  const map = new Map<number, PageChunk>();
  for (const op of ops) {
    const key = Math.max(0, Math.floor(op.y / size));
    let chunk = map.get(key);
    if (!chunk) {
      chunk = { top: op.y, bottom: op.y + op.h, ops: [] };
      map.set(key, chunk);
    }
    chunk.top = Math.min(chunk.top, op.y);
    chunk.bottom = Math.max(chunk.bottom, op.y + op.h);
    chunk.ops.push(op);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([, chunk]) => chunk);
}

/** True when a band shows in a window `view` tall scrolled to `scroll`, with a margin kept ready around it. */
export const chunkInView = (chunk: PageChunk, scroll: number, view: number, margin = 0): boolean => chunk.bottom >= scroll - margin && chunk.top <= scroll + view + margin;

/** The topmost region under a point of the page, or null. Links win over the rows they are in. */
export function hitPage(page: MenuPage, x: number, y: number): MenuHit | null {
  let found: MenuHit | null = null;
  for (const hit of page.hits) {
    if (x < hit.x || x > hit.x + hit.w || y < hit.y || y > hit.y + hit.h) continue;
    if (hit.kind === 'link') return hit;
    found ??= hit;
  }
  return found;
}

/** The slider's position, 0 to 1, for a point on its track; mirrored in a right-to-left menu. */
export function sliderAt(box: ControlBox, x: number): number {
  const track = box.widget;
  if (!track || track.w <= 0) return 0;
  const t = Math.max(0, Math.min(1, (x - track.x) / track.w));
  return box.rtl ? 1 - t : t;
}

export type { MenuMeasure, PhysicalAlign, TextSpec } from './richtext';
