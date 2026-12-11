// Chart primitives of the HTML report.
//
// How a chart is built, and why:
// - A plot is an inline SVG with NO viewBox: its width is 100% of the card and its height is in
//   pixels. Horizontal positions are percentages, vertical positions and text sizes are pixels.
//   So the same markup is sharp at 390 px and at 1440 px, and a label never shrinks with the page.
// - A line needs coordinates in one unit, so it sits in a nested SVG that is stretched over the
//   plot (`preserveAspectRatio="none"`) and keeps its stroke width (`non-scaling-stroke`).
// - The space for the axis labels on the left is the padding of the wrapper; the SVG overflows
//   into it.
// - A chart that is a list of rows with bars is a table with small bars in its cells. The table
//   is then its own data view.

import { odds, percent, plain } from './headline';
import type { Severity } from './types';

export const esc = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ── numbers ─────────────────────────────────────────────────────────────────────────────

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const NA = 'n/a';
/** The helpers of `headline.ts` print a dash for a number that does not exist: the report says "n/a". */
const word = (s: string): string => (s === '–' ? NA : s.replace(/^-/, '−'));

/** A rounding residue ("hope −0.0000") prints as 0. */
const tidy = (v: number | null | undefined): number | null | undefined => (finite(v) && Math.abs(v) < 1e-9 ? 0 : v);
/** A plain number, 3 or 4 significant digits. */
export const num = (v: number | null | undefined): string => word(plain(tidy(v)));
/** A share with all the digits a table needs. */
export const pctx = (v: number | null | undefined): string => word(percent(v));
/** A share for reading: one decimal at most. */
export function pct(v: number | null | undefined): string {
  if (!finite(v)) return NA;
  const p = v * 100;
  const a = Math.abs(p);
  if (a === 0) return '0%';
  if (a < 0.05) return p > 0 ? 'under 0.1%' : '0%';
  if (a >= 99.95) return `${Math.round(p)}%`;
  return `${p.toFixed(1).replace(/\.0$/, '')}%`.replace(/^-/, '−');
}
/** An amount in stakes: "105×". */
export const stakes = (v: number | null | undefined): string => (finite(v) ? `${num(v)}×` : NA);
export const count = (v: number | null | undefined): string => (finite(v) ? Math.round(v).toLocaleString('en-US') : NA);
/** "1 in 151". */
export const oddsOf = (p: number | null | undefined): string => word(odds(p));
export function signed(v: number | null | undefined, digits?: (a: number) => string): string {
  if (!finite(v)) return NA;
  if (Math.abs(v) < 1e-12) return (digits ?? num)(0);
  const text = (digits ?? num)(Math.abs(v));
  // "under 0.1%" has no sign: the value is about 0.
  return text.startsWith('under ') ? `within ±${text.slice(6)}` : `${v > 0 ? '+' : '−'}${text}`;
}
/** "1 in 10k" for an axis. */
export function oddsShort(p: number): string {
  if (!(p > 0)) return 'never';
  if (p >= 0.9995) return 'every round';
  const n = 1 / p;
  if (n >= 999_500) return `1 in ${(n / 1e6).toFixed(n >= 9_950_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 9_950) return `1 in ${Math.round(n / 1000)}k`;
  return `1 in ${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '')}`;
}

// ── geometry ────────────────────────────────────────────────────────────────────────────

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** A fraction of the plot width as a percentage. */
export const X = (f: number): string => `${Math.round(clamp(finite(f) ? f : 0, 0, 1) * 10000) / 100}%`;
/** Pixels, one decimal. */
export const px = (v: number): string => String(Math.round((finite(v) ? v : 0) * 10) / 10);
/** Width of a text in pixels, near enough to keep labels apart. */
export const textWidth = (s: string, size = 11): number => s.length * size * 0.56;

/** 1, 2, 2.5 or 5 times a power of ten, at or above `v`. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * e >= v * 0.9999) return m * e;
  return 10 * e;
}
/** Ticks from 0 to `max` in `n` or fewer nice steps. */
export function ticks(max: number, n = 4): number[] {
  if (!(max > 0)) return [0];
  const raw = max / n;
  const e = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * e).find((s) => s >= raw * 0.9999) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max * 1.0001; v += step) out.push(Math.round(v * 1e9) / 1e9);
  return out;
}
/** A share axis: the smallest nice maximum (as a fraction) that holds `v`, at most 1. */
export const shareMax = (v: number): number => Math.min(1, niceMax(Math.max(v, 0.001) * 100) / 100);
/** A log scale from `lo` to `hi` as a fraction 0..1. */
export const logScale = (lo: number, hi: number) => (v: number): number => (Math.log10(Math.max(v, lo)) - Math.log10(lo)) / Math.max(1e-9, Math.log10(hi) - Math.log10(lo));
/** The powers of ten from `lo` to `hi`. */
export function decades(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = Math.ceil(Math.log10(lo) - 1e-9); e <= Math.floor(Math.log10(hi) + 1e-9); e++) out.push(Math.pow(10, e));
  return out;
}

// ── marks from findings ─────────────────────────────────────────────────────────────────

/** A part of a chart that a finding points at. */
export interface Hit {
  severity: Severity;
  /** The ids of the findings, in the order of the report. */
  ids: string[];
  /** The metric and the value of each finding, in the same order: a chart marks the cell or the link they name. */
  metrics: string[];
  values: Array<number | string | null>;
  /** `id` and `data-finding` attributes when this is the place a finding links to, else only `data-finding`. */
  attrs: string;
  /** The card of the first finding. */
  card: string;
}

export const ICON: Record<Severity, string> = { error: 'i-error', warn: 'i-warn', info: 'i-info' };
export const SEVERITY_WORD: Record<Severity, string> = { error: 'Error', warn: 'Warning', info: 'Note' };
export const icon = (s: Severity | 'ok', cls = ''): string => `<svg class="ic c-${s}${cls ? ` ${cls}` : ''}" aria-hidden="true"><use href="#${s === 'ok' ? 'i-ok' : ICON[s]}"/></svg>`;

/** The tag of a finding inside an SVG: its icon and its id, at pixel offsets from the current origin. */
export function svgTag(hit: Hit, x: number, y: number, anchor: 'start' | 'end' = 'start'): string {
  const text = hit.ids.join(', ');
  const w = textWidth(text, 11.5) + 16;
  const left = anchor === 'start' ? x : x - w;
  return `<use href="#${ICON[hit.severity]}" class="c-${hit.severity}" x="${px(left)}" y="${px(y - 10)}" width="12" height="12"/><text class="tg ha" x="${px(left + 16)}" y="${px(y)}">${esc(text)}</text>`;
}
/** The same tag at a percentage position. */
export const svgTagAt = (hit: Hit, f: number, y: number, anchor: 'start' | 'end' = 'start', dx = 0): string => `<svg class="o" x="${X(f)}" y="0">${svgTag(hit, dx, y, anchor)}</svg>`;
/**
 * The tags of marked parts in rows under a plot. Each sits at the fraction `f` of its part,
 * start-anchored on the left half and end-anchored on the right, in the first row where it clears
 * the others on a plot `min` px wide: the narrowest the plot gets, tags only part on a wider one.
 */
export function tagRows(items: Array<{ hit: Hit; f: number }>, y: number, min = 240): { svg: string; rows: number } {
  const rows: Array<Array<[number, number]>> = [];
  let svg = '';
  for (const it of [...items].sort((p, q) => p.f - q.f)) {
    const w = textWidth(it.hit.ids.join(', '), 11.5) + 16;
    const end = it.f > 0.5;
    const left = end ? it.f * min - w : it.f * min;
    const span: [number, number] = [left - 8, left + w + 8];
    let r = rows.findIndex((row) => row.every(([p, q]) => span[1] <= p || span[0] >= q));
    if (r < 0) r = rows.push([]) - 1;
    rows[r]!.push(span);
    svg += svgTagAt(it.hit, it.f, y + r * 15, end ? 'end' : 'start');
  }
  return { svg, rows: rows.length };
}
/** The tag of a finding in HTML: a link back to its card. */
export const htmlTag = (hit: Hit): string => `<a class="tag ${hit.severity}" href="#${hit.card}">${icon(hit.severity)}${esc(hit.ids.join(', '))}</a>`;
/** A warning the data itself states (no finding needed): "dead time", "dead". */
export const warnTag = (text: string): string => `<span class="tag warn">${icon('warn')}${esc(text)}</span>`;
export const markClass = (hit: Hit | null | undefined): string => (hit ? ` mk-${hit.severity}` : '');

// ── the figure ──────────────────────────────────────────────────────────────────────────

export interface FigureOptions {
  id: string;
  /** The key of the chart: `data-chart`. */
  chart: string;
  /** The question the chart answers. */
  title: string;
  /** One line: how to read it. */
  caption: string;
  body: string;
  /** Legend entries: a swatch class and a label. Only for two or more series. */
  legend?: Array<[string, string]>;
  /** Words the chart uses, as `[word, meaning]`: "Floor: pays often." */
  key?: Array<[string, string]>;
  /** The same data as a table. */
  table?: string;
  wide?: boolean;
  /** HTML after the title (a badge, a tag). */
  badge?: string;
}

export function figure(o: FigureOptions): string {
  const legend = o.legend && o.legend.length ? `<div class="lg">${o.legend.map(([cls, label]) => `<span><i class="${cls}"></i>${esc(label)}</span>`).join('')}</div>` : '';
  const key = o.key && o.key.length ? `<p class="key">${o.key.map(([w, m]) => `<span><b>${esc(w)}</b> ${esc(m)}</span>`).join('')}</p>` : '';
  const table = o.table ? `<details><summary>Table</summary>${o.table}</details>` : '';
  return `<figure class="fig${o.wide ? ' wide' : ''}" id="${o.id}" data-chart="${o.chart}"><figcaption><h4>${esc(o.title)}${o.badge ?? ''}</h4><p>${esc(o.caption)}</p>${key}</figcaption>${legend}${o.body}${table}</figure>`;
}

// ── labels that keep apart ──────────────────────────────────────────────────────────────

/** A mark to label: `f` across (0..1), `y` and `r` in pixels. */
export interface LabelMark {
  f: number;
  y: number;
  r: number;
}
/** Where a label goes, from the centre of its mark, in pixels. `lead`: draw a line from the mark to it. */
export interface LabelSpot {
  dx: number;
  dy: number;
  anchor: 'start' | 'end' | 'middle';
  lead: boolean;
}
type Box = [number, number, number, number];
const overlap = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Places one label for each mark so that no label covers another label or a mark. Positions
 * across are percentages and label offsets are pixels, so a spot is tried at each plot width in
 * `widths`: a spot that is free at all of them is free at the widths between. A label of
 * `w` × `h` pixels has its baseline `h − 3` below its top. `texts[i]` lists the labels of mark
 * `i` from the longest to the shortest: the first that has a free spot is kept. Marks are placed
 * in the order of `order`. Returns, for each mark, the text index and the spot, or null when no
 * label fits.
 */
export function placeLabels(marks: LabelMark[], texts: Array<Array<{ w: number; h: number }>>, area: { top: number; bottom: number }, widths: number[], order: number[] = marks.map((_m, i) => i)): Array<{ text: number; spot: LabelSpot } | null> {
  const placed: Box[][] = widths.map(() => []);
  const out: Array<{ text: number; spot: LabelSpot } | null> = marks.map(() => null);
  const boxOf = (m: LabelMark, s: LabelSpot, w: number, h: number, width: number): Box => {
    const x = m.f * width + s.dx;
    const left = s.anchor === 'start' ? x : s.anchor === 'end' ? x - w : x - w / 2;
    const base = m.y + s.dy;
    return [left - 2, base - h + 3 - 1, left + w + 2, base + 4];
  };
  const marksAt = widths.map((width) => marks.map((m): Box => [m.f * width - m.r, m.y - m.r, m.f * width + m.r, m.y + m.r]));
  for (const i of order) {
    const m = marks[i]!;
    const near = m.r + 5;
    const spots: LabelSpot[] = [
      { dx: near, dy: 4, anchor: 'start', lead: false },
      { dx: -near, dy: 4, anchor: 'end', lead: false },
      { dx: 0, dy: -near, anchor: 'middle', lead: false },
      { dx: 0, dy: near + 10, anchor: 'middle', lead: false },
      { dx: near - 2, dy: -near + 2, anchor: 'start', lead: false },
      { dx: -near + 2, dy: -near + 2, anchor: 'end', lead: false },
      { dx: near - 2, dy: near + 8, anchor: 'start', lead: false },
      { dx: -near + 2, dy: near + 8, anchor: 'end', lead: false },
    ];
    for (const d of [22, 40, 60]) spots.push({ dx: near + d, dy: -d * 0.6, anchor: 'start', lead: true }, { dx: -near - d, dy: -d * 0.6, anchor: 'end', lead: true }, { dx: near + d, dy: d * 0.6 + 8, anchor: 'start', lead: true }, { dx: -near - d, dy: d * 0.6 + 8, anchor: 'end', lead: true });
    let done = false;
    for (let t = 0; t < texts[i]!.length && !done; t++) {
      const { w, h } = texts[i]![t]!;
      for (const s of spots) {
        const free = widths.every((width, k) => {
          const b = boxOf(m, s, w, h, width);
          if (b[0] < -4 || b[2] > width + 4 || b[1] < area.top - 2 || b[3] > area.bottom + 2) return false;
          if (placed[k]!.some((p) => overlap(p, b))) return false;
          return marksAt[k]!.every((mb) => !overlap(mb, b));
        });
        if (!free) continue;
        widths.forEach((width, k) => placed[k]!.push(boxOf(m, s, w, h, width)));
        out[i] = { text: t, spot: s };
        done = true;
        break;
      }
    }
  }
  return out;
}

/** The SVG of a plot. `l` and `r`: pixels kept free for labels left and right of the plot. */
export function plot(height: number, title: string, desc: string, body: string, l = 0, r = 0): string {
  return `<div class="plot" style="padding:0 ${Math.round(r)}px 0 ${Math.round(l)}px"><svg class="ch" role="img" width="100%" height="${Math.round(height)}"><title>${esc(title)}</title><desc>${esc(desc)}</desc>${body}</svg></div>`;
}

export function dataTable(head: string[], rows: string[][], cls = ''): string {
  const th = head.map((h, i) => `<th${i ? ' class="n"' : ''}>${esc(h)}</th>`).join('');
  const body = rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
  return `<div class="scroll"><table${cls ? ` class="${cls}"` : ''}><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// ── parts of a plot ─────────────────────────────────────────────────────────────────────

/** Horizontal gridlines with their labels in the left margin. */
export const hGrid = (rows: Array<{ y: number; label: string; axis?: boolean }>): string =>
  rows.map((t) => `<line class="${t.axis ? 'ax' : 'gl'}" x1="0" x2="100%" y1="${px(t.y)}" y2="${px(t.y)}"/><text x="-7" y="${px(t.y + 3.5)}" text-anchor="end">${esc(t.label)}</text>`).join('');

/** Vertical gridlines with their labels under the plot. The first label starts at its line, the last ends at it. */
export function vGrid(cols: Array<{ f: number; label: string }>, top: number, bottom: number, edge = true): string {
  return cols
    .map((t, i) => {
      const anchor = edge && t.f <= 0.02 ? 'start' : edge && t.f >= 0.98 ? 'end' : 'middle';
      // Every other inner label hides on a phone, where five or more would touch.
      const od = cols.length > 4 && i % 2 === 1 && i < cols.length - 1 ? ' class="od"' : '';
      return `<line class="${i === 0 && t.f === 0 ? 'ax' : 'gl'}" x1="${X(t.f)}" x2="${X(t.f)}" y1="${px(top)}" y2="${px(bottom)}"/><text${od} x="${X(t.f)}" y="${px(bottom + 14)}" text-anchor="${anchor}">${esc(t.label)}</text>`;
    })
    .join('');
}

/** The title of the horizontal axis, under the tick labels. */
export const xTitle = (text: string, y: number): string => `<text x="50%" y="${px(y)}" text-anchor="middle">${esc(text)}</text>`;
/** The title of the vertical axis: a line above the plot, at the left edge of the labels. */
export const yTitle = (text: string, l: number, y = 10): string => `<text x="${-Math.round(l)}" y="${px(y)}">${esc(text)}</text>`;

/** A line or an area through points (`f` 0..1 across, `y` in pixels), stretched over the plot. */
export function path(points: Array<[number, number]>, cls: string, top: number, height: number, area = false): string {
  if (points.length < 2) return '';
  const p = points.map(([f, y]) => `${Math.round(clamp(f, 0, 1) * 10000) / 10},${px(y - top)}`);
  const shape = area ? `<polygon class="${cls}" points="${p.join(' ')} ${Math.round(clamp(points[points.length - 1]![0], 0, 1) * 10000) / 10},${px(height)} ${Math.round(clamp(points[0]![0], 0, 1) * 10000) / 10},${px(height)}"/>` : `<polyline class="ln ${cls}" points="${p.join(' ')}"/>`;
  return `<svg class="o" x="0" y="${px(top)}" width="100%" height="${px(height)}" viewBox="0 0 1000 ${px(height)}" preserveAspectRatio="none">${shape}</svg>`;
}

export const dot = (f: number, y: number, cls: string, r = 4, tip = ''): string => `<circle class="dt ${cls}" cx="${X(f)}" cy="${px(y)}" r="${r}">${tip ? `<title>${esc(tip)}</title>` : ''}</circle>`;

/** A vertical reference line with a label at its top. The label turns to the side with room. */
export function vRef(f: number, top: number, bottom: number, label: string, labelY: number, cls = ''): string {
  const end = f > 0.55;
  return `<line class="rf${cls ? ` ${cls}` : ''}" x1="${X(f)}" x2="${X(f)}" y1="${px(top)}" y2="${px(bottom)}"/><text class="lb ha" x="${X(f)}" dx="${end ? -5 : 5}" y="${px(labelY)}" text-anchor="${end ? 'end' : 'start'}">${esc(label)}</text>`;
}

// ── rows of bars ────────────────────────────────────────────────────────────────────────

export interface Bar {
  v: number | null | undefined;
  /** `s1`, `s2`, with `lo` for a lighter bar. */
  cls: string;
  /** The value at the tip. */
  text: string;
  tip?: string;
}
export interface Row {
  label: string;
  bars: Bar[];
  hit?: Hit | null;
  /** A warning the data states, as a word at the row. */
  warn?: string;
}
export interface RowBarsOptions {
  rows: Row[];
  /** The value at the right end of the axis. */
  max: number;
  tick: (v: number) => string;
  /** Title of the axis, with the unit. */
  axis: string;
  title: string;
  desc: string;
  refs?: Array<{ v: number; label: string; cls?: string }>;
  /** Thickness of a bar. */
  bar?: number;
  tickCount?: number;
}

/** Horizontal bars, one row for each category, one or more bars in a row, one axis. */
export function rowBars(o: RowBarsOptions): string {
  const longest = Math.max(0, ...o.rows.map((r) => textWidth(r.label, 11.5)));
  // A long label goes above its bars, so the bars keep the width of a phone.
  const above = longest > 128;
  const l = above ? 0 : Math.max(40, Math.ceil(longest) + 12);
  const r = Math.max(34, Math.ceil(Math.max(0, ...o.rows.flatMap((row) => row.bars.map((b) => textWidth(b.text, 11.5))))) + 10);
  const bh = o.bar ?? (o.rows.some((row) => row.bars.length > 1) ? 10 : 14);
  const top = o.refs && o.refs.length ? 20 : 6;
  let y = top;
  let body = '';
  const marks: string[] = [];
  for (const row of o.rows) {
    const tagged = !!row.hit || !!row.warn;
    const head = (above ? 15 : 0) + (tagged ? 15 : 0);
    const barsH = row.bars.length * bh + (row.bars.length - 1) * 2;
    const h = 5 + head + barsH + 5;
    const y0 = y + 5;
    let g = '';
    if (row.hit) g += `<rect class="mb" x="0" y="${px(y + 1)}" width="100%" height="${px(h - 2)}" rx="4"/><rect class="hl" x="0" y="${px(y + 1)}" width="100%" height="${px(h - 2)}" rx="4"/>`;
    if (above) g += `<text class="lb" x="${row.hit ? 6 : 0}" y="${px(y0 + 10)}">${esc(row.label)}</text>`;
    else g += `<text class="lb" x="-8" y="${px(y0 + head + barsH / 2 + 4)}" text-anchor="end">${esc(row.label)}</text>`;
    if (row.hit) g += svgTag(row.hit, 6, y0 + (above ? 15 : 0) + 10);
    else if (row.warn) g += `<use href="#i-warn" class="c-warn" x="0" y="${px(y0 + (above ? 15 : 0))}" width="12" height="12"/><text class="tg" x="16" y="${px(y0 + (above ? 15 : 0) + 10)}">${esc(row.warn)}</text>`;
    row.bars.forEach((b, i) => {
      const by = y0 + head + i * (bh + 2);
      const share = finite(b.v) && o.max > 0 ? clamp(b.v / o.max, 0, 1) : 0;
      // A value above zero always shows: a sliver is information.
      const w = share > 0 ? Math.max(0.004, share) : 0;
      const cls = row.warn && !row.hit ? 'fw' : b.cls;
      if (w > 0) g += `<rect class="${cls}" x="0" y="${px(by)}" width="${X(w)}" height="${bh}" rx="2">${b.tip ? `<title>${esc(b.tip)}</title>` : ''}</rect>`;
      g += `<text class="vl" x="${X(w)}" dx="5" y="${px(by + bh / 2 + 4)}">${esc(b.text)}</text>`;
    });
    if (row.hit) marks.push(`<g class="part${markClass(row.hit)}"${row.hit.attrs}>${g}</g>`);
    else body += g;
    y += h;
  }
  const bottom = y + 2;
  const tks = ticks(o.max, o.tickCount ?? 4);
  const grid = vGrid(tks.map((t) => ({ f: t / o.max, label: o.tick(t) })), top, bottom);
  const refs = (o.refs ?? []).filter((ref) => finite(ref.v) && ref.v >= 0 && ref.v <= o.max).map((ref) => vRef(ref.v / o.max, top - 4, bottom, ref.label, top - 8, ref.cls));
  return plot(bottom + 34, o.title, o.desc, grid + refs.join('') + body + marks.join('') + xTitle(o.axis, bottom + 30), l, r);
}

// ── a whole split into parts ────────────────────────────────────────────────────────────

export interface Segment {
  v: number;
  cls: string;
  label: string;
  text: string;
  hit?: Hit | null;
}

/** One bar split into parts, as SVG elements at `y`. A part prints its value inside when it has room on a phone. */
export function segments(parts: Segment[], y: number, h: number, dark: (cls: string) => boolean = () => false): string {
  const total = parts.reduce((s, p) => s + Math.max(0, finite(p.v) ? p.v : 0), 0);
  if (!(total > 0)) return `<rect class="tr" x="0" y="${px(y)}" width="100%" height="${h}" rx="3"/>`;
  let at = 0;
  let out = '';
  let gaps = '';
  parts.forEach((p, i) => {
    const f = Math.max(0, finite(p.v) ? p.v : 0) / total;
    if (f <= 0) return;
    const cls = p.hit && p.hit.severity !== 'info' ? (p.hit.severity === 'error' ? 'fe' : 'fw') : p.cls;
    out += `<rect class="${cls}" x="${X(at)}" y="${px(y)}" width="${X(f)}" height="${h}"${i === 0 || at === 0 ? ' rx="3"' : ''}><title>${esc(`${p.label}: ${p.text}`)}</title></rect>`;
    // 250 px is the plot of a phone: a value is printed inside only when it fits there.
    if (f * 250 >= textWidth(p.text, 11) + 12) out += `<text class="in${dark(cls) ? ' d' : ''}" x="${X(at)}" dx="6" y="${px(y + h / 2 + 4)}">${esc(p.text)}</text>`;
    at += f;
    if (at < 0.999) gaps += `<line class="gap" x1="${X(at)}" x2="${X(at)}" y1="${px(y)}" y2="${px(y + h)}"/>`;
  });
  return out + gaps;
}

// ── small bars inside a table cell ──────────────────────────────────────────────────────

/** A bar in a table cell: `value` of `max`. */
export function cellBar(value: number | null | undefined, max: number, cls = 's1'): string {
  const share = finite(value) && max > 0 ? clamp(value / max, 0, 1) : 0;
  const w = share > 0 ? Math.max(1, share * 100) : 0;
  return `<svg width="100%" height="12" aria-hidden="true"><rect class="tr" width="100%" height="12" rx="2"/><rect class="${cls}" width="${Math.round(w * 100) / 100}%" height="12" rx="2"/></svg>`;
}
export const barCell = (text: string, svg: string, cls = ''): string => `<td class="bc${cls ? ` ${cls}` : ''}"><div class="bv"><span>${esc(text)}</span>${svg}</div></td>`;

/** A bar from the middle: left of it below zero, right of it above, `limit` at the ends. */
export function cellDiverging(v: number | null | undefined, limit: number, cls = 's1'): string {
  const c = finite(v) && limit > 0 ? clamp(v / limit, -1, 1) : 0;
  const half = Math.abs(c) * 50;
  const x = c >= 0 ? 50 : 50 - half;
  return `<svg width="100%" height="12" aria-hidden="true"><rect class="tr" width="100%" height="12" rx="2"/>${half > 0 ? `<rect class="${cls}" x="${Math.round(x * 100) / 100}%" width="${Math.round(Math.max(half, 1) * 100) / 100}%" height="12"/>` : ''}<line class="ax" x1="50%" x2="50%" y1="0" y2="12"/></svg>`;
}

/** The scale of a cell whose bar takes its whole width. */
export const axisFull = (max: string, min = '0', mid = ''): string => `<td class="x"><div class="sc"><span>${esc(min)}</span>${mid ? `<span>${esc(mid)}</span>` : ''}<span>${esc(max)}</span></div></td>`;

/** The scale of a bar column, as a row under the header. */
export const axisCell = (max: string, min = '0', mid = ''): string => `<td class="x"><div class="bv"><span></span><div class="sc"><span>${esc(min)}</span>${mid ? `<span>${esc(mid)}</span>` : ''}<span>${esc(max)}</span></div></div></td>`;
