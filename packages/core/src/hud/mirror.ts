// The DOM mirror: reads the HTML bar's layout and look into a flat list of boxes, texts and glyphs
// for the Silk painter.
//
// Why a mirror and not a second layout engine: open-slot-ui's DOM bar already solves the layout
// (desktop ribbon, phone portrait, phone landscape, feature states, safe areas), the input
// (pointer, keyboard, hold-to-spin), the accessibility tree and the play-area measurement, and the
// game's CSS variables theme it. So the bar stays mounted and laid out, made invisible, and this
// module reads what the browser computed: every element with a background, a border or a shadow
// is a box; every direct text node is one text per line; every `icon-*` span is a glyph. Buttons
// become controls, and what is inside a button is stored relative to the button's centre with the
// button's rotation and scale undone, so a press or a tilt is a transform, not a repaint.
//
// Anything the skin or a game adds to the bar shows up without a line of code here, as long as it
// stays in the CSS subset css.ts understands. `data-silk-keep` on an element leaves it (and its
// subtree) as HTML.

import { iconOfMask } from './icons';
import {
  IDENTITY,
  applyTextTransform,
  iconNameOf,
  linesOf,
  mulLinear,
  parseColor,
  parseMatrix,
  parseRadius,
  parseShadows,
  rotateAbout,
  rotationOf,
  scaleOf,
  type Linear,
  type Rgba,
  type Shadow,
  type WordBox,
} from './css';

interface PrimBase {
  /** The control (button) this belongs to, or null for the bar itself. */
  owner: string | null;
  /** Which of the mirrored subtrees (`roots`) it is in: each is painted and cached on its own. */
  root: number;
  /** Centre. Stage pixels for the bar's own, the owner's local space otherwise. */
  x: number;
  y: number;
  /** 0..1, the element's opacity times its ancestors'. */
  alpha: number;
  /** Radians, relative to the owner (or to the stage). */
  rotation: number;
  /** The element it was read from (`id`, else its first class): for filters and tests. */
  source: string;
}

export interface BoxPrim extends PrimBase {
  kind: 'box';
  width: number;
  height: number;
  radius: number;
  fill: Rgba | null;
  /** Top, right, bottom, left. Null when the element has no border. */
  border: Array<(Rgba & { width: number }) | null> | null;
  shadows: Shadow[];
}

export interface TextPrim extends PrimBase {
  kind: 'text';
  text: string;
  fontSize: number;
  fontWeight: string;
  fontFamily: string;
  letterSpacing: number;
  fill: Rgba;
  /** The element's CSS direction: the painter shapes the line with it, as the browser did. */
  direction?: 'ltr' | 'rtl';
  /** The line's width in the browser's layout. A painted line that runs wider is squeezed to it. */
  width?: number;
}

export interface IconPrim extends PrimBase {
  kind: 'icon';
  name: string;
  size: number;
  fill: Rgba;
  /** The element's CSS mask (`url("data:image/svg+xml…")`): what to rasterise when the name is unknown. */
  mask: string;
}

export type Prim = BoxPrim | TextPrim | IconPrim;

export interface ControlInfo {
  id: string;
  el: HTMLElement;
  /** Centre, stage pixels. */
  x: number;
  y: number;
  /** Size before its own rotation and scale. */
  width: number;
  height: number;
  rotation: number;
  scale: number;
  alpha: number;
  disabled: boolean;
  /** `is-active`, `aria-pressed` or `aria-expanded`. */
  active: boolean;
}

export interface MirrorSnapshot {
  prims: Prim[];
  controls: ControlInfo[];
  /**
   * The HUD root's own opacity, 0..1. It is NOT multiplied into the prims: the painter applies it
   * to the whole bar. A bar that fades in or out is then one number changing, with nothing to
   * repaint, and a bar hidden under the loader or the intro is still read, so it is painted and
   * its glyphs are baked before it shows.
   */
  alpha: number;
}

export interface MirrorOptions {
  /** The subtrees to mirror, as selectors inside the HUD root. */
  roots: string[];
  /** Elements that stay HTML (and visible), with their subtrees. */
  keep: string[];
  /** What counts as a control besides `button` and `[role="button"]`. */
  controls: string[];
}

export const DEFAULT_MIRROR: MirrorOptions = {
  roots: ['#CoreOverlay', '#UiWrapper'],
  keep: ['#MainMenu', '#AutoplayNav', '[data-silk-keep]'],
  controls: [],
};

/** The attribute the mirror marks elements with; the paint stylesheet hides by it. */
export const MARK = 'data-silk';

interface Frame {
  id: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
}

interface Clip {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface ChainLook {
  fill: Rgba | null;
  border: BoxPrim['border'];
  shadows: Shadow[];
  radiusCss: string;
}

const sourceOf = (el: Element): string => el.id || (typeof el.className === 'string' ? el.className.split(/\s+/)[0] : '') || el.tagName.toLowerCase();

export class DomMirror {
  private readonly styles = new WeakMap<Element, CSSStyleDeclaration>();
  private readonly chain = new Map<HTMLElement, ChainLook>();
  private marked = new Set<HTMLElement>();
  private readonly range: Range;
  private anon = 0;
  private readonly anonIds = new WeakMap<Element, string>();

  constructor(
    private readonly root: HTMLElement,
    private readonly canvas: HTMLElement,
    private readonly opts: MirrorOptions = DEFAULT_MIRROR,
  ) {
    this.range = root.ownerDocument.createRange();
  }

  private style(el: Element): CSSStyleDeclaration {
    let cs = this.styles.get(el);
    if (!cs) this.styles.set(el, (cs = getComputedStyle(el)));
    return cs;
  }

  private look(cs: CSSStyleDeclaration): ChainLook {
    const side = (w: string, c: string, s: string): (Rgba & { width: number }) | null => {
      const width = Number.parseFloat(w) || 0;
      const rgba = width > 0 && s !== 'none' && s !== 'hidden' ? parseColor(c) : null;
      return rgba ? { ...rgba, width } : null;
    };
    const border = [
      side(cs.borderTopWidth, cs.borderTopColor, cs.borderTopStyle),
      side(cs.borderRightWidth, cs.borderRightColor, cs.borderRightStyle),
      side(cs.borderBottomWidth, cs.borderBottomColor, cs.borderBottomStyle),
      side(cs.borderLeftWidth, cs.borderLeftColor, cs.borderLeftStyle),
    ];
    return {
      fill: parseColor(cs.backgroundColor),
      border: border.some(Boolean) ? border : null,
      shadows: parseShadows(cs.boxShadow),
      radiusCss: cs.borderTopLeftRadius,
    };
  }

  /**
   * Marks what the paint stylesheet hides. An element that holds something kept as HTML (the menu
   * popover lives inside the bar) cannot be hidden whole, so it is a "chain" element: only its own
   * background, border and shadow are taken away, and its look is read first and remembered.
   * Everything else directly under a chain element is hidden whole. Call it after the DOM's
   * structure changed. Its own attribute writes must not count as changes: the observer in
   * silk-hud.ts skips mutations of `MARK`.
   */
  mark(): void {
    const next = new Set<HTMLElement>();
    this.chain.clear();
    const keepSel = this.opts.keep.join(',');
    for (const sel of this.opts.roots) {
      const top = this.root.querySelector<HTMLElement>(sel);
      if (!top) continue;
      const keeps = keepSel ? [...top.querySelectorAll<HTMLElement>(keepSel)] : [];
      const chain = new Set<HTMLElement>();
      for (const k of keeps) {
        for (let p = k.parentElement; p && top.contains(p); p = p.parentElement) chain.add(p);
      }
      if (!chain.size) {
        top.setAttribute(MARK, 'hide');
        next.add(top);
        continue;
      }
      for (const c of chain) {
        // Read the look with the mark off: the stylesheet makes a chain element's own paint transparent.
        c.removeAttribute(MARK);
        this.chain.set(c, this.look(getComputedStyle(c)));
        c.setAttribute(MARK, 'chain');
        next.add(c);
        for (const child of c.children) {
          if (!(child instanceof HTMLElement) || chain.has(child) || keeps.includes(child)) continue;
          child.setAttribute(MARK, 'hide');
          next.add(child);
        }
      }
    }
    for (const el of this.marked) if (!next.has(el)) el.removeAttribute(MARK);
    this.marked = next;
  }

  /** One entry per mirrored subtree, in `roots` order (a prim's `root` indexes it). */
  rootCount(): number[] {
    return this.opts.roots.map((_, i) => i);
  }

  /** Takes every mark away (the HTML bar shows again). */
  unmark(): void {
    for (const el of this.marked) el.removeAttribute(MARK);
    this.marked.clear();
    this.chain.clear();
  }

  /** One pass over the mirrored subtrees. `scale` is stage units per CSS pixel (1 unless the canvas is stretched). */
  read(): MirrorSnapshot {
    const prims: Prim[] = [];
    const controls: ControlInfo[] = [];
    const origin = this.canvas.getBoundingClientRect();
    if (origin.width <= 0 || origin.height <= 0) return { prims, controls, alpha: 0 };
    const rootStyle = this.style(this.root);
    if (rootStyle.display === 'none') return { prims, controls, alpha: 0 };
    const opacity = Number.parseFloat(rootStyle.opacity);
    const alpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
    const keepSel = this.opts.keep.join(',');
    const controlSel = ['button', '[role="button"]', ...this.opts.controls].join(',');
    const ox = origin.left;
    const oy = origin.top;

    let rootIndex = 0;
    const walk = (el: HTMLElement, alphaIn: number, mIn: Linear, owner: Frame | null, clip: Clip | null): void => {
      if (keepSel && el.matches(keepSel)) return;
      const cs = this.style(el);
      if (cs.display === 'none') return;
      const alpha = alphaIn * Number.parseFloat(cs.opacity || '1');
      if (!(alpha > 0.004)) return;
      const own = parseMatrix(cs.transform);
      const m = mulLinear(mIn, own);
      const rect = el.getBoundingClientRect();
      const shown = cs.visibility !== 'hidden' && cs.visibility !== 'collapse' && rect.width > 0 && rect.height > 0;
      const cx = rect.left + rect.width / 2 - ox;
      const cy = rect.top + rect.height / 2 - oy;
      const inClip = !clip || (cx >= clip.left - 1 && cx <= clip.right + 1 && cy >= clip.top - 1 && cy <= clip.bottom + 1);
      const straight = m === IDENTITY || (Math.abs(m[1]) < 1e-4 && Math.abs(m[2]) < 1e-4);
      const s = scaleOf(m);
      // A straight element's rect is exact; a tilted one's is a bounding box, so take its layout size.
      const width = straight ? rect.width : el.offsetWidth * s;
      const height = straight ? rect.height : el.offsetHeight * s;

      let frame = owner;
      if (shown && inClip && !owner && el.matches(controlSel)) {
        let id = el.id || el.getAttribute('data-silk-id') || this.anonIds.get(el);
        if (!id) this.anonIds.set(el, (id = `control-${++this.anon}`));
        frame = { id, x: cx, y: cy, rotation: rotationOf(m), scale: s };
        controls.push({
          id,
          el,
          x: cx,
          y: cy,
          width: width / s,
          height: height / s,
          rotation: frame.rotation,
          scale: s,
          alpha,
          disabled: (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true' || el.classList.contains('is-disabled'),
          active: el.classList.contains('is-active') || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-expanded') === 'true',
        });
      }

      // Into the owner's local space: its rotation and scale undone, its centre the origin.
      const local = (x: number, y: number): { x: number; y: number } => {
        if (!frame) return { x, y };
        const p = rotateAbout(x, y, frame.x, frame.y, -frame.rotation);
        return { x: (p.x - frame.x) / frame.scale, y: (p.y - frame.y) / frame.scale };
      };
      const k = frame ? 1 / frame.scale : 1;
      const rotation = rotationOf(m) - (frame ? frame.rotation : 0);
      const source = sourceOf(el);

      if (shown && inClip) {
        const at = local(cx, cy);
        const base = { owner: frame ? frame.id : null, root: rootIndex, x: at.x, y: at.y, alpha, source };
        const icon = iconNameOf(typeof el.className === 'string' ? el.className : '');
        const mask = icon ? cs.maskImage || cs.webkitMaskImage || '' : '';
        if (icon && mask && mask !== 'none') {
          const fill = parseColor(cs.backgroundColor) ?? parseColor(cs.color);
          // A glyph keeps its owner's angle: the skin may spin it with a CSS animation, which the
          // painter replaces with its own (a transform, no DOM read per frame).
          if (fill) prims.push({ ...base, kind: 'icon', name: iconOfMask(mask) ?? `mask:${icon}`, size: Math.min(width, height) * k, fill, mask, rotation: 0 });
        } else {
          const look = this.chain.get(el) ?? this.look(cs);
          if (look.fill || look.border || look.shadows.length) {
            const w = width * k;
            const h = height * k;
            prims.push({ ...base, kind: 'box', width: w, height: h, radius: parseRadius(look.radiusCss, w, h), fill: look.fill, border: look.border, shadows: look.shadows, rotation });
          }
        }

        // The element's own text: one prim per line the browser broke it into.
        let textFill: Rgba | null | undefined;
        for (let node = el.firstChild; node; node = node.nextSibling) {
          if (node.nodeType !== 3) continue;
          const data = (node as Text).data;
          if (!data.trim()) continue;
          textFill ??= parseColor(cs.color);
          if (!textFill) break;
          const fontSize = (Number.parseFloat(cs.fontSize) || 16) * s * k;
          const words: WordBox[] = [];
          for (const match of data.matchAll(/\S+/g)) {
            this.range.setStart(node, match.index);
            this.range.setEnd(node, match.index + match[0].length);
            const r = this.range.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) continue;
            const c = local(r.left + r.width / 2 - ox, r.top + r.height / 2 - oy);
            words.push({ text: applyTextTransform(match[0], cs.textTransform), x: c.x, y: c.y, width: r.width * k, height: r.height * k });
          }
          for (const line of linesOf(words, fontSize, straight)) {
            prims.push({
              owner: base.owner,
              root: rootIndex,
              source,
              alpha,
              kind: 'text',
              text: line.text,
              x: line.x,
              y: line.y,
              rotation,
              fontSize,
              fontWeight: cs.fontWeight,
              fontFamily: cs.fontFamily,
              letterSpacing: (Number.parseFloat(cs.letterSpacing) || 0) * s * k,
              fill: textFill,
              direction: cs.direction === 'rtl' ? 'rtl' : 'ltr',
              width: line.width,
            });
          }
        }
      }

      const clips = cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
      let inner = clip;
      if (clips && straight) {
        const box = { left: rect.left - ox, top: rect.top - oy, right: rect.right - ox, bottom: rect.bottom - oy };
        inner = clip ? { left: Math.max(clip.left, box.left), top: Math.max(clip.top, box.top), right: Math.min(clip.right, box.right), bottom: Math.min(clip.bottom, box.bottom) } : box;
      }
      for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
        if (child instanceof HTMLElement) walk(child, alpha, m, frame, inner);
      }
    };

    for (const sel of this.opts.roots) {
      const top = this.root.querySelector<HTMLElement>(sel);
      if (top) walk(top, 1, IDENTITY, null, null);
      rootIndex++;
    }
    return { prims, controls, alpha };
  }
}

const q = (n: number): number => Math.round(n * 4);
const c = (r: Rgba | null): string => (r ? `${r.color.toString(36)}/${Math.round(r.alpha * 100)}` : '-');

/** A string that changes exactly when the prim would paint differently (quarter-pixel steps). */
export function primKey(p: Prim): string {
  const head = `${p.kind[0]}${q(p.x)},${q(p.y)},${Math.round(p.alpha * 100)},${Math.round(p.rotation * 500)}`;
  if (p.kind === 'text') return `${head}|${p.text}|${q(p.fontSize)}|${p.fontWeight}|${c(p.fill)}|${q(p.letterSpacing)}|${p.fontFamily}|${p.direction ?? ''}`;
  if (p.kind === 'icon') return `${head}|${p.name}|${q(p.size)}|${c(p.fill)}`;
  const border = p.border ? p.border.map((b) => (b ? `${q(b.width)}${c(b)}` : '-')).join(';') : '';
  const shadows = p.shadows.map((s) => `${q(s.x)},${q(s.y)},${q(s.blur)},${q(s.spread)},${s.inset ? 'i' : 'o'}${c(s)}`).join(';');
  return `${head}|${q(p.width)}x${q(p.height)}r${q(p.radius)}|${c(p.fill)}|${border}|${shadows}`;
}
