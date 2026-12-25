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
// One colour carries the data (`s1`, the accent). A second series is the text colour at half
// strength (`s2`). No rounded corner, no gradient.

import { odds, oddsShort, percent, plain, share } from './headline';
import type { Status } from './types';

export const esc = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ── numbers ─────────────────────────────────────────────────────────────────────────────

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const NA = 'n/a';
const minus = (s: string): string => s.replace(/^-/, '−');

/** A rounding residue ("hope −0.0000") prints as 0. */
const tidy = (v: number | null | undefined): number | null | undefined => (finite(v) && Math.abs(v) < 1e-9 ? 0 : v);
/** A plain number, 3 or 4 significant digits. */
export const num = (v: number | null | undefined): string => minus(plain(tidy(v)));
/** A share with all the digits a table needs. */
export const pctx = (v: number | null | undefined): string => minus(percent(v));
/** A share for reading: one decimal at most. */
export const pct = (v: number | null | undefined): string => minus(share(v));
/** An amount in stakes: "105×". */
export const stakes = (v: number | null | undefined): string => (finite(v) ? `${num(v)}×` : NA);
export const count = (v: number | null | undefined): string => (finite(v) ? Math.round(v).toLocaleString('en-US') : NA);
/** "1 in 151". */
export const oddsOf = (p: number | null | undefined): string => odds(p);
export { oddsShort };
export function signed(v: number | null | undefined, digits: (a: number) => string = num): string {
  if (!finite(v)) return NA;
  if (Math.abs(v) < 1e-12) return digits(0);
  const text = digits(Math.abs(v));
  // "under 0.1%" has no sign: the value is about 0.
  return text.startsWith('under ') ? `within ±${text.slice(6)}` : `${v > 0 ? '+' : '−'}${text}`;
}

// ── geometry ────────────────────────────────────────────────────────────────────────────

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** A fraction of the plot width as a percentage. */
export const X = (f: number): string => `${Math.round(clamp(finite(f) ? f : 0, 0, 1) * 10000) / 100}%`;
/** Pixels, one decimal. */
export const px = (v: number): string => String(Math.round((finite(v) ? v : 0) * 10) / 10);
/** Width of a text in pixels, near enough to keep labels apart. */
export const textWidth = (s: string, size = 11): number => s.length * size * 0.58;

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

// ── status marks ────────────────────────────────────────────────────────────────────────

const GLYPH: Record<Status, string> = { pass: '✓', warn: '▲', fail: '✕', skip: '○' };
export const STATUS_WORD: Record<Status, string> = { pass: 'pass', warn: 'warn', fail: 'fail', skip: 'skipped' };
/** The mark of a status: a glyph in its colour, with the word for a screen reader. */
export const mark = (s: Status): string => `<span class="mk ${s}" role="img" aria-label="${STATUS_WORD[s]}">${GLYPH[s]}</span>`;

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
  /** The same data as a table. */
  table?: string;
}

export function figure(o: FigureOptions): string {
  const legend = o.legend && o.legend.length ? `<div class="lg">${o.legend.map(([cls, label]) => `<span><i class="${cls}"></i>${esc(label)}</span>`).join('')}</div>` : '';
  const table = o.table ? `<details class="tb"><summary>The same as a table</summary>${o.table}</details>` : '';
  return `<figure class="fig" id="${o.id}" data-chart="${o.chart}"><figcaption><h4>${esc(o.title)}</h4><p>${esc(o.caption)}</p></figcaption>${legend}${o.body}${table}</figure>`;
}

/** The SVG of a plot. `l` and `r`: pixels kept free for labels left and right of the plot. */
export function plot(height: number, title: string, desc: string, body: string, l = 0, r = 0): string {
  return `<div class="plot" style="padding:0 ${Math.round(r)}px 0 ${Math.round(l)}px"><svg class="ch" role="img" width="100%" height="${Math.round(height)}"><title>${esc(title)}</title><desc>${esc(desc)}</desc>${body}</svg></div>`;
}

/** A table of text. A cell is escaped; pass `{ html }` for a cell that is markup already. */
export type Cell = string | { html: string };
export function dataTable(head: string[], rows: Cell[][], cls = ''): string {
  const th = head.map((h, i) => `<th${i ? ' class="n"' : ''}>${esc(h)}</th>`).join('');
  const body = rows.map((r) => `<tr>${r.map((c, i) => (typeof c === 'string' ? `<td${i ? ' class="n"' : ''}>${esc(c)}</td>` : c.html)).join('')}</tr>`).join('');
  return `<div class="scroll"><table${cls ? ` class="${cls}"` : ''}><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** Two columns: a name and its value, with an optional line on what it is. */
export function facts(rows: Array<[string, string, string?]>): string {
  const body = rows.map(([k, v, note]) => `<tr><td>${esc(k)}${note ? `<small>${esc(note)}</small>` : ''}</td><td class="n">${esc(v)}</td></tr>`).join('');
  return `<div class="scroll"><table class="kv"><tbody>${body}</tbody></table></div>`;
}

// ── parts of a plot ─────────────────────────────────────────────────────────────────────

/** Horizontal gridlines with their labels in the left margin. */
export const hGrid = (rows: Array<{ y: number; label: string; axis?: boolean }>): string =>
  rows.map((t) => `<line class="${t.axis ? 'ax' : 'gl'}" x1="0" x2="100%" y1="${px(t.y)}" y2="${px(t.y)}"/><text x="-7" y="${px(t.y + 3.5)}" text-anchor="end">${esc(t.label)}</text>`).join('');

/** Vertical gridlines with their labels under the plot. The first label starts at its line, the last ends at it. */
export function vGrid(cols: Array<{ f: number; label: string }>, top: number, bottom: number): string {
  return cols
    .map((t, i) => {
      const anchor = t.f <= 0.02 ? 'start' : t.f >= 0.98 ? 'end' : 'middle';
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

/** A vertical reference line with a label at its top. The label turns to the side with room. */
export function vRef(f: number, top: number, bottom: number, label: string, labelY: number, cls = ''): string {
  const end = f > 0.55;
  return `<line class="rf${cls ? ` ${cls}` : ''}" x1="${X(f)}" x2="${X(f)}" y1="${px(top)}" y2="${px(bottom)}"/><text class="lb ha" x="${X(f)}" dx="${end ? -5 : 5}" y="${px(labelY)}" text-anchor="${end ? 'end' : 'start'}">${esc(label)}</text>`;
}

// ── rows of bars ────────────────────────────────────────────────────────────────────────

export interface Bar {
  v: number | null | undefined;
  /** `s1` or `s2`; `fw` and `fe` for a bar that warns or fails. */
  cls: string;
  /** The value at the tip. */
  text: string;
}
export interface Row {
  label: string;
  bars: Bar[];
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
  refs?: Array<{ v: number; label: string }>;
}

/** Horizontal bars, one row for each category, one or more bars in a row, one axis. */
export function rowBars(o: RowBarsOptions): string {
  const longest = Math.max(0, ...o.rows.map((r) => textWidth(r.label, 11.5)));
  // A long label goes above its bars, so the bars keep the width of a phone.
  const above = longest > 128;
  const l = above ? 0 : Math.max(40, Math.ceil(longest) + 12);
  const r = Math.max(34, Math.ceil(Math.max(0, ...o.rows.flatMap((row) => row.bars.map((b) => textWidth(b.text, 11.5))))) + 10);
  const bh = o.rows.some((row) => row.bars.length > 1) ? 10 : 14;
  const top = o.refs && o.refs.length ? 20 : 6;
  let y = top;
  let body = '';
  for (const row of o.rows) {
    const head = above ? 15 : 0;
    const barsH = row.bars.length * bh + (row.bars.length - 1) * 2;
    const y0 = y + 5;
    if (above) body += `<text class="lb" x="0" y="${px(y0 + 10)}">${esc(row.label)}</text>`;
    else body += `<text class="lb" x="-8" y="${px(y0 + barsH / 2 + 4)}" text-anchor="end">${esc(row.label)}</text>`;
    row.bars.forEach((b, i) => {
      const by = y0 + head + i * (bh + 2);
      const f = finite(b.v) && o.max > 0 ? clamp(b.v / o.max, 0, 1) : 0;
      // A value above zero always shows: a sliver is information.
      const w = f > 0 ? Math.max(0.004, f) : 0;
      if (w > 0) body += `<rect class="${b.cls}" x="0" y="${px(by)}" width="${X(w)}" height="${bh}"/>`;
      body += `<text class="vl" x="${X(w)}" dx="5" y="${px(by + bh / 2 + 4)}">${esc(b.text)}</text>`;
    });
    y += 5 + head + barsH + 5;
  }
  const bottom = y + 2;
  const grid = vGrid(ticks(o.max, 4).map((t) => ({ f: t / o.max, label: o.tick(t) })), top, bottom);
  const refs = (o.refs ?? []).filter((ref) => finite(ref.v) && ref.v >= 0 && ref.v <= o.max).map((ref) => vRef(ref.v / o.max, top - 4, bottom, ref.label, top - 8));
  return plot(bottom + 34, o.title, o.desc, grid + refs.join('') + body + xTitle(o.axis, bottom + 30), l, r);
}

// ── a whole split into parts ────────────────────────────────────────────────────────────

export interface Segment {
  v: number;
  cls: string;
  label: string;
  text: string;
}

/** One bar split into parts, as SVG elements at `y`. A part prints its value inside when it has room on a phone. */
export function segments(parts: Segment[], y: number, h: number): string {
  const total = parts.reduce((s, p) => s + Math.max(0, finite(p.v) ? p.v : 0), 0);
  if (!(total > 0)) return `<rect class="tr" x="0" y="${px(y)}" width="100%" height="${h}"/>`;
  let at = 0;
  let out = '';
  for (const p of parts) {
    const f = Math.max(0, finite(p.v) ? p.v : 0) / total;
    if (f <= 0) continue;
    out += `<rect class="${p.cls}" x="${X(at)}" y="${px(y)}" width="${X(f)}" height="${h}"><title>${esc(`${p.label}: ${p.text}`)}</title></rect>`;
    // 250 px is the plot of a phone: a value is printed inside only when it fits there.
    if (f * 250 >= textWidth(p.text, 11) + 12) out += `<text class="in ${p.cls}" x="${X(at)}" dx="6" y="${px(y + h / 2 + 4)}">${esc(p.text)}</text>`;
    at += f;
    if (at < 0.999) out += `<line class="gap" x1="${X(at)}" x2="${X(at)}" y1="${px(y)}" y2="${px(y + h)}"/>`;
  }
  return out;
}

// ── small bars inside a table cell ──────────────────────────────────────────────────────

/** A cell with a value and a bar: `value` of `max`. */
export function barCell(text: string, value: number | null | undefined, max: number, cls = 's1'): Cell {
  const f = finite(value) && max > 0 ? clamp(value / max, 0, 1) : 0;
  const w = f > 0 ? Math.max(1, f * 100) : 0;
  return { html: `<td class="bc"><div class="bv"><span>${esc(text)}</span><svg width="100%" height="10" aria-hidden="true"><rect class="tr" width="100%" height="10"/><rect class="${cls}" width="${Math.round(w * 100) / 100}%" height="10"/></svg></div></td>` };
}
