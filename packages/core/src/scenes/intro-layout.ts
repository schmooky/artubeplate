// Where the pieces of an intro page go. A layout answers one question in the design frame
// (1920×1080, or 1080×1920 in portrait): given N cards of these sizes, where does every card sit
// (x, y, scale, rotation, alpha, zIndex), which cards share the screen, and where do the logo,
// the title, the subtitle, the extras, the prompt, the checkbox and the pager go.
//
//   row        side by side, centred (the classic landscape page)
//   carousel   one card at a time, paged (the classic portrait page)
//   column     one under another (`stack` is the same layout)
//   fan        overlapped and turned like a hand of cards
//   grid       columns × rows; more cards than cells become more pages
//
// A layout that cannot show every card at once returns `pages` (card indices per page) and the
// scene turns them: by itself, on a swipe, on a tap at a side. A game with its own idea passes a
// function instead of a preset name and returns the placements itself; whatever it leaves out
// stays where the presets put it.
//
// Pure (no pixi import), so the geometry runs in tests and tools.

import type { DesignFrame } from './fit';

export type IntroOrientation = 'landscape' | 'portrait';

/** Where one piece sits in the design frame. */
export interface IntroPlacement {
  /** The piece's centre, in design units. */
  x: number;
  y: number;
  /** On top of the piece's own size. Default 1. */
  scale?: number;
  /** Radians, clockwise. Default 0. */
  rotation?: number;
  /** Default 1. Read for cards only: the other pieces fade in and out with the choreography. */
  alpha?: number;
  /** Cards only: the order they overlap in (higher is on top). Default 0. */
  zIndex?: number;
}

export interface IntroCardSize {
  width: number;
  height: number;
}

/** A rectangle in design units. */
export interface IntroArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a layout is given. */
export interface IntroLayoutContext {
  /** 1920×1080 in landscape, 1080×1920 in portrait. */
  design: DesignFrame;
  orientation: IntroOrientation;
  /** How many cards there are (`sizes.length`). */
  count: number;
  /** Each card's size in design units, before the layout scales it. */
  sizes: readonly IntroCardSize[];
  /** How many extras the page has. */
  extras: number;
}

/** What a layout returns. Only `cards` is required: the rest defaults to `introPageDefaults`. */
export interface IntroPageLayout {
  /** One placement per card, in card order. */
  cards: IntroPlacement[];
  /** Card indices per page when the cards do not all show at once. Default: one page with all of them. */
  pages?: number[][];
  title?: IntroPlacement;
  subtitle?: IntroPlacement;
  /** One per extra, or one for the first: the others then follow 70 units apart below it. */
  extras?: IntroPlacement | IntroPlacement[];
  /** Move the logo for the intro (it goes back where the game had it on the way out). Default: leave it alone. */
  logo?: IntroPlacement;
  prompt?: IntroPlacement;
  checkbox?: IntroPlacement;
  /** The pager dots of a paged layout. */
  pager?: IntroPlacement;
}

/** A layout with nothing left to default. */
export interface IntroResolvedLayout {
  cards: Required<IntroPlacement>[];
  pages: number[][];
  title: Required<IntroPlacement>;
  subtitle: Required<IntroPlacement>;
  extras: Required<IntroPlacement>[];
  logo: Required<IntroPlacement> | null;
  prompt: Required<IntroPlacement>;
  checkbox: Required<IntroPlacement>;
  pager: Required<IntroPlacement>;
}

export type IntroLayoutPreset = 'row' | 'carousel' | 'column' | 'stack' | 'fan' | 'grid';

/** A preset with its knobs turned, and any of the other pieces moved. */
export interface IntroLayoutSpec {
  preset: IntroLayoutPreset;
  /** Space between cards, design units. Default 60 in a row (40 in portrait), 24 in a column, 32 in a grid. */
  gap?: number;
  /** The rectangle the cards are arranged in. Default: the band between the extras and the prompt. */
  area?: Partial<IntroArea>;
  /** Shrink the cards (never grow them) so the arrangement stays inside the area. Default true. */
  fit?: boolean;
  /** `grid`: columns per page. Default 3 (2 in portrait), never more than there are cards. */
  columns?: number;
  /** `grid`: rows per page. Default 2. */
  rows?: number;
  /** `fan`: radians between the two outer cards. Default 0.16 per gap, at most 0.5. */
  spread?: number;
  /** `fan`: how much of a card its neighbour covers, 0 to 0.9. Default 0.3. */
  overlap?: number;
  /** `fan`: how far the outer cards hang below the middle one, design units. Default 40. */
  arc?: number;
  title?: IntroPlacement;
  subtitle?: IntroPlacement;
  extras?: IntroPlacement | IntroPlacement[];
  logo?: IntroPlacement;
  prompt?: IntroPlacement;
  checkbox?: IntroPlacement;
  pager?: IntroPlacement;
}

/** Your own layout: placements for this frame, this orientation and this many cards. */
export type IntroLayoutFn = (ctx: IntroLayoutContext) => IntroPageLayout;

export type IntroLayout = IntroLayoutPreset | IntroLayoutSpec | IntroLayoutFn;

// The classic page: where each piece has always been (y, design units), and the band of cards.
const PAGE = {
  landscape: { title: 150, subtitle: 225, extras: 285, cards: 625, band: 560, margin: 60, gap: 60, prompt: 975, checkbox: 1035, pager: 930 },
  portrait: { title: 250, subtitle: 340, extras: 430, cards: 1010, band: 900, margin: 60, gap: 40, prompt: 1650, checkbox: 1745, pager: 1530 },
} as const;

/** Extras follow each other this far apart when the layout places only the first. */
const EXTRAS_STEP = 70;

/** The classic places of everything but the cards, and the area the presets arrange the cards in. */
export function introPageDefaults(ctx: Pick<IntroLayoutContext, 'design' | 'orientation'>): {
  title: IntroPlacement;
  subtitle: IntroPlacement;
  extras: IntroPlacement;
  prompt: IntroPlacement;
  checkbox: IntroPlacement;
  pager: IntroPlacement;
  area: IntroArea;
} {
  const P = PAGE[ctx.orientation];
  const x = ctx.design.width / 2;
  return {
    title: { x, y: P.title },
    subtitle: { x, y: P.subtitle },
    extras: { x, y: P.extras },
    prompt: { x, y: P.prompt },
    checkbox: { x, y: P.checkbox },
    pager: { x, y: P.pager },
    area: { x: P.margin, y: P.cards - P.band / 2, width: ctx.design.width - P.margin * 2, height: P.band },
  };
}

const sum = (xs: number[]): number => xs.reduce((s, x) => s + x, 0);
const whole = (v: number | undefined, fallback: number): number => Math.max(1, Math.round(v ?? fallback));
/** The scale that fits `w × h` into the area without growing it. */
const shrink = (fit: boolean | undefined, area: IntroArea, w: number, h: number): number => (fit === false ? 1 : Math.min(1, area.width / Math.max(1, w), area.height / Math.max(1, h)));

function row(ctx: IntroLayoutContext, spec: IntroLayoutSpec, area: IntroArea): IntroPageLayout {
  const gap = spec.gap ?? PAGE[ctx.orientation].gap;
  const total = sum(ctx.sizes.map((s) => s.width)) + gap * Math.max(0, ctx.count - 1);
  const k = shrink(spec.fit, area, total, Math.max(0, ...ctx.sizes.map((s) => s.height)));
  let x = area.x + area.width / 2 - (total * k) / 2;
  const cards = ctx.sizes.map((s) => {
    const p = { x: x + (s.width * k) / 2, y: area.y + area.height / 2, scale: k };
    x += (s.width + gap) * k;
    return p;
  });
  return { cards };
}

function column(ctx: IntroLayoutContext, spec: IntroLayoutSpec, area: IntroArea): IntroPageLayout {
  const gap = spec.gap ?? 24;
  const total = sum(ctx.sizes.map((s) => s.height)) + gap * Math.max(0, ctx.count - 1);
  const k = shrink(spec.fit, area, Math.max(0, ...ctx.sizes.map((s) => s.width)), total);
  let y = area.y + area.height / 2 - (total * k) / 2;
  const cards = ctx.sizes.map((s) => {
    const p = { x: area.x + area.width / 2, y: y + (s.height * k) / 2, scale: k };
    y += (s.height + gap) * k;
    return p;
  });
  return { cards };
}

function carousel(ctx: IntroLayoutContext, spec: IntroLayoutSpec, area: IntroArea): IntroPageLayout {
  const cards = ctx.sizes.map((s) => ({ x: area.x + area.width / 2, y: area.y + area.height / 2, scale: shrink(spec.fit, area, s.width, s.height) }));
  return { cards, pages: cards.map((_, i) => [i]) };
}

function fan(ctx: IntroLayoutContext, spec: IntroLayoutSpec, area: IntroArea): IntroPageLayout {
  const n = ctx.count;
  const spread = spec.spread ?? Math.min(0.5, 0.16 * Math.max(0, n - 1));
  const overlap = Math.min(0.9, Math.max(0, spec.overlap ?? 0.3));
  const arc = spec.arc ?? 40;
  const step = Math.max(0, ...ctx.sizes.map((s) => s.width)) * (1 - overlap);
  // Laid out around the origin first: −1 … 1 across the hand, the outer cards turned and lower.
  const raw = ctx.sizes.map((_, i) => {
    const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
    return { x: (i - (n - 1) / 2) * step, y: t * t * arc, rotation: (t * spread) / 2 };
  });
  // The box the turned cards cover: that is what has to fit the area.
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  raw.forEach((p, i) => {
    const s = ctx.sizes[i]!;
    const c = Math.abs(Math.cos(p.rotation));
    const sn = Math.abs(Math.sin(p.rotation));
    const hw = (c * s.width + sn * s.height) / 2;
    const hh = (sn * s.width + c * s.height) / 2;
    [x0, y0, x1, y1] = [Math.min(x0, p.x - hw), Math.min(y0, p.y - hh), Math.max(x1, p.x + hw), Math.max(y1, p.y + hh)];
  });
  if (!n) return { cards: [] };
  const k = shrink(spec.fit, area, x1 - x0, y1 - y0);
  const cx = area.x + area.width / 2 - ((x0 + x1) / 2) * k;
  const cy = area.y + area.height / 2 - ((y0 + y1) / 2) * k;
  // Left to right, each card over the one before it, as a hand is held.
  return { cards: raw.map((p, i) => ({ x: cx + p.x * k, y: cy + p.y * k, scale: k, rotation: p.rotation, zIndex: i })) };
}

function grid(ctx: IntroLayoutContext, spec: IntroLayoutSpec, area: IntroArea): IntroPageLayout {
  const n = ctx.count;
  if (!n) return { cards: [] };
  const gap = spec.gap ?? 32;
  const cols = Math.min(n, whole(spec.columns, ctx.orientation === 'portrait' ? 2 : 3));
  const rows = Math.min(whole(spec.rows, 2), Math.ceil(n / cols));
  const perPage = cols * rows;
  const cw = Math.max(...ctx.sizes.map((s) => s.width));
  const ch = Math.max(...ctx.sizes.map((s) => s.height));
  // One scale for every page (the fullest decides), so a card is the same size wherever it lands.
  const k = shrink(spec.fit, area, cols * cw + (cols - 1) * gap, rows * ch + (rows - 1) * gap);
  const pages: number[][] = [];
  for (let i = 0; i < n; i += perPage) pages.push(Array.from({ length: Math.min(perPage, n - i) }, (_, j) => i + j));
  const cards: IntroPlacement[] = [];
  for (const page of pages) {
    const used = Math.ceil(page.length / cols);
    const top = area.y + area.height / 2 - ((used * ch + (used - 1) * gap) * k) / 2;
    page.forEach((index, j) => {
      const r = Math.floor(j / cols);
      // A row that is not full is centred, not left hanging at the left.
      const inRow = Math.min(cols, page.length - r * cols);
      const left = area.x + area.width / 2 - ((inRow * cw + (inRow - 1) * gap) * k) / 2;
      cards[index] = { x: left + ((j % cols) * (cw + gap) + cw / 2) * k, y: top + (r * (ch + gap) + ch / 2) * k, scale: k };
    });
  }
  return pages.length > 1 ? { cards, pages } : { cards };
}

const PRESETS: Record<IntroLayoutPreset, (ctx: IntroLayoutContext, spec: IntroLayoutSpec, area: IntroArea) => IntroPageLayout> = { row, carousel, column, stack: column, fan, grid };

const full = (p: IntroPlacement): Required<IntroPlacement> => ({ x: p.x, y: p.y, scale: p.scale ?? 1, rotation: p.rotation ?? 0, alpha: p.alpha ?? 1, zIndex: p.zIndex ?? 0 });

/**
 * Work a layout out: run the preset (or the game's function), check it placed every card, and
 * fill what it left out with the classic places.
 */
export function resolveIntroLayout(layout: IntroLayout, ctx: IntroLayoutContext): IntroResolvedLayout {
  const base = introPageDefaults(ctx);
  let out: IntroPageLayout;
  if (typeof layout === 'function') out = layout(ctx);
  else {
    const spec: IntroLayoutSpec = typeof layout === 'string' ? { preset: layout } : layout;
    const preset = PRESETS[spec.preset];
    if (!preset) throw new Error(`IntroScene: unknown layout "${String(spec.preset)}" (presets: ${Object.keys(PRESETS).join(', ')})`);
    const { cards, pages } = preset(ctx, spec, { ...base.area, ...spec.area });
    out = { ...spec, cards, ...(pages ? { pages } : {}) };
  }
  // A card without a place would simply not be there: say so instead.
  if (out.cards.length < ctx.count) throw new Error(`IntroScene: the layout placed ${out.cards.length} of ${ctx.count} cards`);
  const first = Array.isArray(out.extras) ? out.extras[0] : out.extras;
  const extras = Array.from({ length: ctx.extras }, (_, i) => {
    const own = Array.isArray(out.extras) ? out.extras[i] : undefined;
    const lead = first ?? base.extras;
    return full(own ?? { ...lead, y: lead.y + i * EXTRAS_STEP });
  });
  const all = Array.from({ length: ctx.count }, (_, i) => i);
  const pages = (out.pages ?? []).map((p) => p.filter((i) => Number.isInteger(i) && i >= 0 && i < ctx.count)).filter((p) => p.length > 0);
  return {
    cards: out.cards.slice(0, ctx.count).map(full),
    pages: pages.length ? pages : [all],
    title: full(out.title ?? base.title),
    subtitle: full(out.subtitle ?? base.subtitle),
    extras,
    logo: out.logo ? full(out.logo) : null,
    prompt: full(out.prompt ?? base.prompt),
    checkbox: full(out.checkbox ?? base.checkbox),
    pager: full(out.pager ?? base.pager),
  };
}

// ── input on a paged layout ─────────────────────────────────────────────────

export interface IntroTap {
  /** Where the pointer went down and where it came up (screen pixels). `down` is null for a bare tap. */
  down: { x: number; y: number } | null;
  up: { x: number; y: number };
  /** Screen width (pixels). */
  width: number;
  /** The layout has more than one page. */
  paged: boolean;
  /** A sideways drag turns the page. Default true. */
  swipe?: boolean;
  /** The share of the screen at each side where a tap turns the page; `false` for none. Default 0.18. */
  tapSides?: number | boolean;
}

/**
 * What a tap on the intro means. On a paged layout a sideways drag, or a tap at a side, turns the
 * page; everything else continues. One answer per tap, so a page turn can never also continue.
 */
export function introTapAction(tap: IntroTap): 'continue' | 'next' | 'prev' {
  if (!tap.paged) return 'continue';
  const dx = tap.down ? tap.up.x - tap.down.x : 0;
  const dy = tap.down ? tap.up.y - tap.down.y : 0;
  // A drag, not a shaky tap: a clear sideways travel, more across than down.
  const far = Math.max(24, tap.width * 0.06);
  if (Math.abs(dx) >= far && Math.abs(dx) > Math.abs(dy) * 1.2) {
    // Dragging the card away to the left brings the next one, as on any phone.
    return tap.swipe === false ? 'continue' : dx < 0 ? 'next' : 'prev';
  }
  const side = tap.tapSides === false ? 0 : tap.tapSides === true || tap.tapSides === undefined ? 0.18 : Math.min(0.45, Math.max(0, tap.tapSides));
  if (side > 0 && tap.up.x < tap.width * side) return 'prev';
  if (side > 0 && tap.up.x > tap.width * (1 - side)) return 'next';
  return 'continue';
}
