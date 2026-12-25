// open-slot-ui's menu content as the canvas menu's blocks.
//
// A game already describes its paytable and its rules once, as open-slot-ui `BlockSpec`s (the
// kit's `buildSlotRules` writes them, and the HTML info window renders them). The canvas menu
// must show the same content without a second description, so this file translates one into the
// other: a `symbols` block becomes a paytable `table`, `steps` a `list`, `media` a picture beside
// its copy, `paylines` a small drawing, and so on. Every string goes through the `t` passed in,
// which is the HUD's translator with the game's facts filled in (`{{rtp.base}}`), so the canvas
// menu follows the HUD's language.
//
// Like the HTML window, a heading with nothing after it is dropped, and rich markup is `**bold**`
// only. Control blocks (slider, toggle, select, button) are bound to the HUD's own controls when
// `control` can find them, and are left out otherwise.
//
// Type-only imports from open-slot-ui: nothing of it runs here, so this module adds no weight.

import type { BlockSpec, GameFacts } from '@open-slot-ui/core';
import type { SilkGraphics } from 'pixi-silk';
import type { MenuBlock, MenuCustomContext, MenuImageSource, MenuSpan, MenuTableRow, MenuText, MenuValue } from './model';
import type { MenuTheme } from './theme';

export interface SpecContext {
  /** Translate a string and fill its placeholders. Default: the string as written. */
  t?: (text: string) => string;
  /** The game's facts, for a `mode-stats` block. */
  facts?: GameFacts;
  /** Find a HUD control by id (`ui.control`): binds slider, toggle, select and button blocks. */
  control?: (id: string) => unknown;
  /** A picture for a symbol that names one but carries no icon. */
  symbolImage?: (symbol: string) => MenuImageSource | undefined;
}

/** `**bold**` as rich text; anything else as the plain string. open-slot-ui's rules copy knows no other markup. */
export function specText(text: string): MenuText {
  if (!text.includes('**')) return text;
  const out: MenuSpan[] = [];
  let from = 0;
  for (const m of text.matchAll(/\*\*(.+?)\*\*/g)) {
    const at = m.index ?? 0;
    if (at > from) out.push({ text: text.slice(from, at) });
    out.push({ text: m[1] ?? '', bold: true });
    from = at + m[0].length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

const formatRtp = (rtp: number): string => `${rtp.toFixed(2)}%`;
const formatTimes = (x: number): string => `${x.toLocaleString('en-US', { maximumFractionDigits: 2 })}×`;

/**
 * The placeholders a rules text may use, from the game's facts: `rtp.<mode>`, `maxWin.<mode>`,
 * `cost.<mode>`, `price.<mode>`, `name.<mode>`, `freeSpins.count`, `volatility`, `maxWinCap`.
 * The same table open-slot-ui's `factsVars` builds, written out here so the menu's entry needs
 * nothing of open-slot-ui at run time.
 */
export function factVars(facts: GameFacts | undefined, extra: Record<string, string | number> = {}): Record<string, string | number> {
  const vars: Record<string, string | number> = {};
  for (const m of facts?.modes ?? []) {
    if (!m.id) continue;
    vars[`name.${m.id}`] = m.name;
    if (m.rtp != null) vars[`rtp.${m.id}`] = formatRtp(m.rtp);
    if (m.maxWinX != null) vars[`maxWin.${m.id}`] = formatTimes(m.maxWinX);
    if (m.cost != null) vars[`cost.${m.id}`] = formatTimes(m.cost);
    // What a round in the mode costs altogether: the stake plus a surcharge, or a buy's price.
    const price = m.price ?? (m.cost == null ? undefined : m.kind === 'buy' || m.kind === 'bonus' ? m.cost : 1 + m.cost);
    if (price != null) vars[`price.${m.id}`] = formatTimes(price);
  }
  const fs = facts?.freeSpins;
  if (fs) {
    if (fs.count != null) vars['freeSpins.count'] = fs.count;
    if (fs.retrigger != null) vars['freeSpins.retrigger'] = fs.retrigger ? 'can' : 'cannot';
  }
  if (facts?.volatility) vars['volatility'] = facts.volatility;
  if (facts?.maxWinCapX != null) vars['maxWinCap'] = formatTimes(facts.maxWinCapX);
  return { ...vars, ...extra };
}

/** The rows of a `mode-stats` block: RTP and top win per mode, volatility, the round's cap. */
export function modeStats(facts: GameFacts | undefined, t: (text: string) => string): Array<{ label: string; value: string }> {
  const out: Array<{ label: string; value: string }> = [];
  // A word of the kit by its key; the English through `t` where the dictionary has no such key.
  const word = (key: string, english: string): string => {
    const said = t(key);
    return said === key ? t(english) : said;
  };
  for (const m of facts?.modes ?? []) {
    if (m.rtp != null) out.push({ label: `${word('rtp_label', 'RTP')}, ${t(m.name)}`, value: formatRtp(m.rtp) });
    if (m.maxWinX != null) out.push({ label: `${word('rules.maxWin', 'Max win')}, ${t(m.name)}`, value: formatTimes(m.maxWinX) });
  }
  if (facts?.volatility) out.push({ label: word('rules.volatility', 'Volatility'), value: t(facts.volatility) });
  if (facts?.maxWinCapX != null) out.push({ label: word('menu.roundCap', 'Round cap'), value: formatTimes(facts.maxWinCapX) });
  return out;
}

// ── small drawings ──────────────────────────────────────────────────────────

const CELL = 7;
const CELL_GAP = 2;

/** A little picture of the reels with some cells lit: a payline, or where a feature lands. */
function paintGrid(g: SilkGraphics, x: number, y: number, reels: number, rows: number, lit: (reel: number, row: number) => boolean, theme: MenuTheme): void {
  for (let reel = 0; reel < reels; reel++) {
    for (let row = 0; row < rows; row++) {
      const on = lit(reel, row);
      g.rect(x + reel * (CELL + CELL_GAP), y + row * (CELL + CELL_GAP), CELL, CELL).fill({ color: on ? theme.color.accent : theme.color.textDim, alpha: on ? 1 : 0.28 });
    }
  }
}

const gridSize = (reels: number, rows: number): { w: number; h: number } => ({ w: reels * (CELL + CELL_GAP) - CELL_GAP, h: rows * (CELL + CELL_GAP) - CELL_GAP });

/** Every payline as its own little grid, flowing in rows that fit the column. */
function paylinesBlock(id: string, reels: number, rows: number, lines: readonly (readonly number[])[], alt: string): MenuBlock {
  const size = gridSize(reels, rows);
  const gapX = 16;
  const gapY = 14;
  const perRow = (width: number): number => Math.max(1, Math.floor((width + gapX) / (size.w + gapX)));
  return {
    type: 'custom',
    id,
    alt,
    height: (width) => {
      const n = perRow(width);
      const count = Math.ceil(lines.length / n);
      return count * size.h + Math.max(0, count - 1) * gapY;
    },
    paint: (g, ctx: MenuCustomContext) => {
      const n = perRow(ctx.width);
      const theme = ctx.theme as MenuTheme;
      // The rows of grids are centred in the column, and run from the right in a right-to-left menu.
      const rowW = Math.min(n, lines.length) * (size.w + gapX) - gapX;
      const left = ctx.x + (ctx.width - rowW) / 2;
      lines.forEach((line, i) => {
        const col = i % n;
        const slot = ctx.dir === 'rtl' ? Math.min(n, lines.length) - 1 - col : col;
        paintGrid(g, left + slot * (size.w + gapX), ctx.y + Math.floor(i / n) * (size.h + gapY), reels, rows, (reel, row) => line[reel] === row, theme);
      });
    },
  };
}

function gridBlock(id: string, reels: number, rows: number, cells: ReadonlyArray<readonly [number, number]>, alt: string): MenuBlock {
  const size = gridSize(reels, rows);
  const scale = 2;
  return {
    type: 'custom',
    id,
    alt,
    width: size.w * scale,
    height: size.h * scale,
    align: 'center',
    paint: (g, ctx) => {
      g.save();
      g.translateTransform(ctx.x, ctx.y);
      g.scaleTransform(scale, scale);
      paintGrid(g, 0, 0, reels, rows, (reel, row) => cells.some(([r, c]) => r === reel && c === row), ctx.theme as MenuTheme);
      g.restore();
    },
  };
}

function meterBlock(id: string, value: number, max: number): MenuBlock {
  return {
    type: 'custom',
    id,
    height: 10,
    paint: (g, ctx) => {
      const theme = ctx.theme as MenuTheme;
      const t = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
      g.rect(ctx.x, ctx.y + 2, ctx.width, 6).fill({ color: theme.color.track, alpha: 1 });
      const w = ctx.width * t;
      if (w > 1) g.rect(ctx.dir === 'rtl' ? ctx.x + ctx.width - w : ctx.x, ctx.y + 2, w, 6).fill({ color: theme.color.accent, alpha: 1 });
    },
  };
}

// ── controls ────────────────────────────────────────────────────────────────

interface Watchable<T> {
  get(): T;
  subscribe(fn: (value: T) => void): () => void;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isWatchable = (v: unknown): v is Watchable<unknown> => isObject(v) && typeof v['get'] === 'function' && typeof v['subscribe'] === 'function';

/** A HUD slider (`value` signal, `setNormalized`) as a value the menu's slider reads and writes. */
function sliderValue(control: unknown): MenuValue<number> | null {
  if (!isObject(control) || !isWatchable(control['value']) || typeof control['setNormalized'] !== 'function') return null;
  const value = control['value'] as Watchable<number>;
  const set = control['setNormalized'] as (v: number) => void;
  return { get: () => value.get(), set: (v) => set.call(control, v), subscribe: (fn) => value.subscribe(fn) };
}

/** A HUD toggle (`isOn`, `set`, a `state` signal). */
function toggleValue(control: unknown): MenuValue<boolean> | null {
  if (!isObject(control) || typeof control['isOn'] !== 'boolean' || typeof control['set'] !== 'function' || !isWatchable(control['state'])) return null;
  const state = control['state'] as Watchable<unknown>;
  const set = control['set'] as (on: boolean) => void;
  return { get: () => control['isOn'] === true, set: (on) => set.call(control, on), subscribe: (fn) => state.subscribe(() => fn(control['isOn'] === true)) };
}

/** A HUD select (`value`, `choose`, an `index` signal). */
function selectValue(control: unknown): MenuValue<string> | null {
  if (!isObject(control) || typeof control['choose'] !== 'function' || !isWatchable(control['index'])) return null;
  const index = control['index'] as Watchable<number>;
  const choose = control['choose'] as (value: string) => void;
  return { get: () => String(control['value'] ?? ''), set: (v) => choose.call(control, v), subscribe: (fn) => index.subscribe(() => fn(String(control['value'] ?? ''))) };
}

// ── the translation ─────────────────────────────────────────────────────────

/** "5: 100×" lines of a paytable row as count and pay. A line with no colon is a pay with no count. */
function payouts(text: string): Array<{ count: string; pay: string }> {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.indexOf(':');
      return at < 0 ? { count: '', pay: line } : { count: line.slice(0, at).trim(), pay: line.slice(at + 1).trim() };
    });
}

/** Translate open-slot-ui blocks into menu blocks. */
export function blocksFromSpec(blocks: readonly BlockSpec[] | undefined, ctx: SpecContext = {}): MenuBlock[] {
  const t = ctx.t ?? ((text: string): string => text);
  const rt = (text: string): MenuText => specText(t(text));
  const picture = (icon: string | undefined, symbol: string | undefined): MenuImageSource | undefined => icon ?? (symbol ? ctx.symbolImage?.(symbol) : undefined);
  const out: MenuBlock[] = [];

  const walk = (list: readonly BlockSpec[]): MenuBlock[] => blocksFromSpec(list, ctx);

  for (const b of blocks ?? []) {
    switch (b.kind) {
      case 'heading':
        out.push({ type: 'heading', id: b.id, text: t(b.text), level: 1 });
        break;
      case 'subheading':
        out.push({ type: 'heading', id: b.id, text: t(b.text), level: 2 });
        break;
      case 'text':
        out.push({ type: 'paragraph', id: b.id, text: rt(b.text) });
        break;
      case 'legal':
        out.push({ type: 'paragraph', id: b.id, text: rt(b.text), tone: 'small' });
        break;
      case 'quote':
        out.push({ type: 'callout', id: b.id, text: b.cite ? `${t(b.text)}\n${t(b.cite)}` : t(b.text) });
        break;
      case 'callout':
        out.push({ type: 'callout', id: b.id, text: rt(b.text), ...(b.title ? { title: t(b.title) } : {}), tone: b.tone === 'bonus' ? 'accent' : b.tone === 'warning' ? 'warning' : 'info' });
        break;
      case 'stat-grid':
        out.push({ type: 'table', id: b.id, rows: b.items.map((it) => ({ label: t(it.label), cells: [t(it.value)] })), align: 'end' });
        break;
      case 'mode-stats': {
        const rows = [...modeStats(ctx.facts, t), ...(b.extras ?? []).map((it) => ({ label: t(it.label), value: t(it.value) }))];
        if (rows.length) out.push({ type: 'table', id: b.id, rows: rows.map((it) => ({ label: it.label, cells: [it.value] })), align: 'end' });
        break;
      }
      case 'steps':
        out.push({ type: 'list', id: b.id, items: b.items.map(rt), ordered: b.ordered ?? false });
        break;
      case 'table':
        out.push({ type: 'table', id: b.id, ...(b.columns ? { columns: b.columns.map(t) } : {}), rows: b.rows.map((cells) => ({ cells: cells.map(t) })) });
        break;
      case 'paytable': {
        // One column per count that any symbol pays for, in the order the counts first appear.
        const parsed = b.rows.map((row) => ({ row, pays: payouts(t(row.payouts)) }));
        const counts: string[] = [];
        for (const { pays } of parsed) for (const p of pays) if (p.count && !counts.includes(p.count)) counts.push(p.count);
        const rows: MenuTableRow[] = parsed.map(({ row, pays }) => {
          const image = picture(row.icon, row.symbol);
          const cells = counts.length ? counts.map((count) => pays.find((p) => p.count === count)?.pay ?? '') : [pays.map((p) => p.pay).join(', ')];
          return { ...(image !== undefined ? { image } : {}), ...(row.symbol ? { label: t(row.symbol) } : {}), cells };
        });
        out.push({ type: 'table', id: b.id, ...(counts.length ? { columns: counts } : {}), rows, align: 'end' });
        break;
      }
      case 'symbols': {
        const rows: MenuTableRow[] = b.rows.map((row) => {
          const image = picture(row.icon, row.symbol);
          const label = row.name ?? row.symbol;
          return { ...(image !== undefined ? { image } : {}), ...(label ? { label: t(label) } : {}), cells: row.pays.map(t) };
        });
        out.push({ type: 'table', id: b.id, ...(b.counts ? { columns: b.counts.map(t) } : {}), rows, align: 'end' });
        break;
      }
      case 'paylines':
        if (b.lines.length) out.push(paylinesBlock(b.id, b.reels, b.rows, b.lines, `${b.lines.length} ${t('paylines')}`));
        break;
      case 'grid': {
        const image = picture(b.icon, b.symbol);
        if (image !== undefined) out.push({ type: 'image', id: `${b.id}-symbol`, source: image, width: 56, height: 56, ...(b.symbol ? { alt: t(b.symbol) } : {}) });
        out.push(gridBlock(b.id, b.reels, b.rows, b.cells, b.label ? t(b.label) : ''));
        if (b.label) out.push({ type: 'paragraph', id: `${b.id}-label`, text: t(b.label), tone: 'small', align: 'center' });
        break;
      }
      case 'kv':
        out.push({ type: 'table', id: b.id, rows: b.items.map((it) => ({ label: t(it.term), cells: [t(it.text)] })), wrap: true });
        break;
      case 'compare':
        out.push({ type: 'table', id: b.id, columns: b.columns.map(t), rows: b.rows.map((row) => ({ label: t(row.label), cells: [t(row.a), t(row.b)] })), wrap: true });
        break;
      case 'meter':
        if (b.label) out.push({ type: 'paragraph', id: `${b.id}-label`, text: t(b.label) });
        out.push(meterBlock(b.id, b.value, b.max ?? 1));
        if (b.caption) out.push({ type: 'paragraph', id: `${b.id}-caption`, text: t(b.caption), tone: 'small' });
        break;
      case 'badges':
        if (b.items.length) out.push({ type: 'paragraph', id: b.id, text: b.items.map((it) => t(it.text)).join(', '), tone: 'dim' });
        break;
      case 'timeline':
        out.push({
          type: 'list',
          id: b.id,
          items: b.items.map((it): MenuText => [{ text: t(it.title), bold: true }, ...(it.text ? [{ text: `: ${t(it.text)}` }] : [])]),
          ...(b.items.some((it) => it.marker) ? { markers: b.items.map((it) => it.marker ?? '') } : {}),
        });
        break;
      case 'link':
        out.push({ type: 'paragraph', id: b.id, text: [{ text: t(b.text), href: b.href }] });
        break;
      case 'spacer':
        out.push({ type: 'spacer', size: b.size === 'lg' ? 28 : b.size === 'sm' ? 8 : 16 });
        break;
      case 'divider':
        out.push({ type: 'divider' });
        break;
      case 'image':
        out.push({ type: 'image', id: b.id, source: b.src, ...(b.alt ? { alt: t(b.alt) } : {}), ...(b.width ? { width: b.width } : {}), ...(b.height ? { height: b.height } : {}) });
        break;
      case 'media':
        out.push({
          type: 'image',
          id: b.id,
          source: b.src,
          text: rt(b.text),
          side: b.side === 'right' ? 'end' : 'start',
          ...(b.alt ? { alt: t(b.alt) } : {}),
          ...(b.title ? { title: t(b.title) } : {}),
          ...(b.width ? { width: b.width } : {}),
          ...(b.height ? { height: b.height } : {}),
        });
        break;
      case 'gallery':
        out.push({
          type: 'group',
          id: b.id,
          columns: b.columns ?? 2,
          content: b.items.map((it): MenuBlock => ({ type: 'image', source: it.src, ...(it.alt ? { alt: t(it.alt) } : {}), ...(it.caption ? { caption: t(it.caption) } : {}) })),
        });
        break;
      case 'cards':
        out.push({
          type: 'group',
          id: b.id,
          columns: 2,
          content: b.items.map((it): MenuBlock => ({ type: 'callout', title: t(it.title), text: it.text ? rt(it.text) : '' })),
        });
        break;
      case 'group':
        out.push({ type: 'group', id: b.id, ...(b.title ? { title: t(b.title) } : {}), content: walk(b.children) });
        break;
      case 'tabs':
        for (const tab of b.tabs) out.push({ type: 'group', id: `${b.id}-${tab.id}`, title: t(tab.label), content: walk(tab.children) });
        break;
      case 'sections':
        for (const item of b.items) out.push({ type: 'group', id: `${b.id}-${item.id}`, title: t(item.title), content: walk(item.children) });
        break;
      case 'columns':
        out.push({ type: 'group', id: b.id, columns: b.of ?? b.children.length, content: b.children.map((column, i): MenuBlock => ({ type: 'group', id: `${b.id}-${i}`, content: walk(column) })) });
        break;
      case 'slider': {
        const value = sliderValue(ctx.control?.(b.id));
        if (value) out.push({ type: 'slider', id: b.id, label: t(b.label ?? b.id), value, ...(b.hint ? { hint: t(b.hint) } : {}) });
        break;
      }
      case 'toggle': {
        const value = toggleValue(ctx.control?.(b.id));
        if (value) out.push({ type: 'toggle', id: b.id, label: t(b.label ?? b.id), value, ...(b.hint ? { hint: t(b.hint) } : {}) });
        break;
      }
      case 'select': {
        const value = selectValue(ctx.control?.(b.id));
        if (value) out.push({ type: 'choice', id: b.id, label: t(b.label ?? b.id), value, options: b.options.map((o) => ({ value: o.value, label: t(o.label) })), ...(b.hint ? { hint: t(b.hint) } : {}) });
        break;
      }
      case 'button': {
        const control = ctx.control?.(b.id);
        if (isObject(control) && typeof control['activate'] === 'function') {
          const activate = control['activate'] as () => void;
          out.push({ type: 'action', id: b.id, label: t(b.label), onPress: () => activate.call(control), ...(b.hint ? { hint: t(b.hint) } : {}) });
        }
        break;
      }
      default:
        // `stepper` and `value` are parts of the bet bar, not of a menu page.
        break;
    }
  }
  // A heading with nothing under it says nothing: drop it, as the HTML window does. A heading
  // followed by a smaller one has something under it; one followed by its equal has not.
  return out.filter((block, i) => {
    if (block.type !== 'heading') return true;
    const next = out[i + 1];
    if (!next) return false;
    return next.type !== 'heading' || (next.level ?? 1) > (block.level ?? 1);
  });
}
