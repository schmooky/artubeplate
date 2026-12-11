// Cheats: named outcomes a developer can ask the mock RGS for, built from the game's own math.
//
// The mock already lands on any book row (`forceRow`). A row number means nothing to a person,
// so this module reads a mode's weights and books once and files the rows under names: the win
// tiers ("No win", "Big win 20× to 100×", "Max win"), the events the books carry ("featureStart",
// "scatterWin", whatever the game's dialect calls them) and whatever the game itself declares
// (`CheatSpec.where`). Pressing a cheat forces one of its rows on the next round, and the round
// then plays exactly as the platform would play that outcome: same book, same payout, same
// balance maths.
//
// Pure data in, pure data out (no DOM, no Pixi), so the catalogue is unit-tested and the dev
// panel is only a view over it.

import type { LoadedArtifact, LoadedMode } from '../math/artifact';

export type CheatGroup = 'win' | 'event' | 'custom';

/** One named outcome: the rows of a mode that satisfy it. */
export interface Cheat {
  /** Stable id, `<mode>:<group>:<key>`: usable in a URL (`?cheat=base:win:max`) and in tests. */
  id: string;
  mode: string;
  group: CheatGroup;
  label: string;
  /** Book rows that satisfy it, ascending. Never empty. */
  rows: number[];
  /** Chance that a real round of this mode is one of those rows (their share of the weights). */
  probability: number;
  /** Smallest and largest payout among the rows, as a multiple of the base bet. */
  minX: number;
  maxX: number;
}

/** A cheat the game declares itself. */
export interface CheatSpec {
  /** The last part of the id (`<mode>:custom:<id>`). */
  id: string;
  label: string;
  /** Modes it applies to. Default: every mode. */
  modes?: string[];
  /** Whether a row belongs: `book` is the parsed book line, `x` its payout as a multiple of the base bet. */
  where: (book: unknown, x: number, row: number) => boolean;
}

export interface CheatOptions {
  /**
   * Lower bounds of the win tiers above "below the bet", as multiples of the base bet,
   * ascending. Default `[1, 5, 20, 100, 1000]`.
   */
  tiers?: number[];
  /** File rows under the event types their books carry. Default true. */
  events?: boolean;
  /** The game's own cheats. */
  custom?: CheatSpec[];
  /**
   * Most rows of a mode whose books are parsed for events and `custom` cheats. A bigger mode is
   * sampled at an even stride and its catalogue is marked `partial`. Default 60 000.
   */
  maxRows?: number;
  /** Called between slices of work so a long scan does not freeze the page. */
  yield?: () => Promise<void>;
}

export interface CheatCatalog {
  mode: string;
  cheats: Cheat[];
  /** Rows in the mode. */
  rows: number;
  /** True when the books were sampled (`maxRows`): event and custom cheats list some rows, not all. */
  partial: boolean;
}

const DEFAULT_TIERS = [1, 5, 20, 100, 1000];
const TIER_NAMES = ['Win', 'Good win', 'Big win', 'Mega win', 'Epic win'];

const x2 = (x: number): string => `${Number(x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0)).toLocaleString('en-US')}×`;

/** "1 in 412", "37 %", "never": how often a real round does this. */
export function oddsLabel(probability: number): string {
  if (!(probability > 0)) return 'never';
  if (probability >= 0.995) return 'always';
  if (probability >= 0.1) return `${Math.round(probability * 100)} %`;
  const n = 1 / probability;
  return `1 in ${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(1)}`;
}

/** The event types a book line carries. Reads `events[].type` (the artubeplate contract and the
 *  Stake math-sdk dialect); a bare array of events is read the same way. */
export function eventTypesOf(book: unknown): string[] {
  const list = Array.isArray(book) ? book : (book as { events?: unknown } | null)?.events;
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const e of list) {
    const t = (e as { type?: unknown } | null)?.type;
    if (typeof t === 'string' && t) out.add(t);
  }
  return [...out];
}

function weightOf(mode: LoadedMode, row: number): number {
  return mode.cumulative[row]! - (row > 0 ? mode.cumulative[row - 1]! : 0);
}

function finish(mode: LoadedMode, betCredit: number, id: string, group: CheatGroup, label: string, rows: number[]): Cheat | null {
  if (!rows.length) return null;
  let weight = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const r of rows) {
    weight += weightOf(mode, r);
    const x = mode.multipliers[r]! / betCredit;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  return { id: `${mode.name}:${group}:${id}`, mode: mode.name, group, label, rows, probability: mode.totalWeight > 0 ? weight / mode.totalWeight : 0, minX, maxX };
}

/** The win-tier cheats of a mode: from the weights alone, no books needed. */
export function winCheats(mode: LoadedMode, betCredit: number, tiers: number[] = DEFAULT_TIERS): Cheat[] {
  const bounds = [...tiers].filter((t) => t > 0).sort((a, b) => a - b);
  const none: number[] = [];
  const below: number[] = [];
  const byTier: number[][] = bounds.map(() => []);
  let top = -Infinity;
  for (let r = 0; r < mode.multipliers.length; r++) {
    const x = mode.multipliers[r]! / betCredit;
    if (x > top) top = x;
    if (x <= 0) none.push(r);
    else if (!bounds.length || x < bounds[0]!) below.push(r);
    else {
      let t = bounds.length - 1;
      while (t > 0 && x < bounds[t]!) t--;
      byTier[t]!.push(r);
    }
  }
  const maxRows: number[] = [];
  if (top > 0) for (let r = 0; r < mode.multipliers.length; r++) if (mode.multipliers[r]! / betCredit === top) maxRows.push(r);
  const out: Array<Cheat | null> = [
    finish(mode, betCredit, 'none', 'win', 'No win', none),
    finish(mode, betCredit, 'below', 'win', bounds.length ? `Win below ${x2(bounds[0]!)}` : 'Any win', below),
    ...byTier.map((rows, i) => {
      const from = bounds[i]!;
      const to = bounds[i + 1];
      const name = TIER_NAMES[Math.min(i, TIER_NAMES.length - 1)]!;
      return finish(mode, betCredit, `x${from}`, 'win', to === undefined ? `${name} ${x2(from)} and up` : `${name} ${x2(from)} to ${x2(to)}`, rows);
    }),
    finish(mode, betCredit, 'max', 'win', `Max win ${x2(Math.max(top, 0))}`, maxRows),
  ];
  return out.filter((c): c is Cheat => c !== null);
}

/**
 * Every cheat of one mode. Loads the mode's books (the mock does the same the first time the mode
 * plays) and parses them once for the event and custom cheats.
 */
export async function buildCheats(art: LoadedArtifact, modeName: string, opts: CheatOptions = {}): Promise<CheatCatalog> {
  const mode = art.modes.get(modeName);
  if (!mode) throw new Error(`cheats: the math has no mode "${modeName}"`);
  const total = mode.multipliers.length;
  const cheats = winCheats(mode, art.betCredit, opts.tiers);
  const custom = (opts.custom ?? []).filter((c) => !c.modes || c.modes.includes(modeName));
  const wantEvents = opts.events !== false;
  if (!wantEvents && !custom.length) return { mode: modeName, cheats, rows: total, partial: false };

  await mode.books.load();
  const max = Math.max(1, opts.maxRows ?? 60_000);
  const stride = total > max ? Math.ceil(total / max) : 1;
  const byEvent = new Map<string, number[]>();
  const byCustom = custom.map(() => [] as number[]);
  let scanned = 0;
  for (let r = 0; r < total; r += stride) {
    let book: unknown;
    try {
      book = JSON.parse(mode.books.at(r));
    } catch {
      continue; // `math validate` reports a broken line; a cheat list just leaves it out
    }
    if (wantEvents) {
      for (const t of eventTypesOf(book)) {
        const rows = byEvent.get(t);
        if (rows) rows.push(r);
        else byEvent.set(t, [r]);
      }
    }
    if (custom.length) {
      const x = mode.multipliers[r]! / art.betCredit;
      custom.forEach((c, i) => {
        try {
          if (c.where(book, x, r)) byCustom[i]!.push(r);
        } catch {
          /* a predicate that throws on a book it does not expect: not a match */
        }
      });
    }
    if (opts.yield && ++scanned % 2000 === 0) await opts.yield();
  }
  const seen = Math.ceil(total / stride);
  // An event every scanned round has (the opening reveal, the closing total) names nothing.
  for (const [type, rows] of [...byEvent].sort((a, b) => a[1].length - b[1].length)) {
    if (rows.length >= seen) continue;
    const c = finish(mode, art.betCredit, type, 'event', type, rows);
    if (c) cheats.push(c);
  }
  custom.forEach((spec, i) => {
    const c = finish(mode, art.betCredit, spec.id, 'custom', spec.label, byCustom[i]!);
    if (c) cheats.push(c);
  });
  return { mode: modeName, cheats, rows: total, partial: stride > 1 };
}

/** How a cheat picks one of its rows. */
export type CheatPick = 'random' | 'first' | 'last' | 'weighted';

/**
 * One row of a cheat. `random` (the default) is uniform over its rows, so a tier's rare outcomes
 * come up as often as its common ones; `weighted` draws as the platform would within the cheat;
 * `first` and `last` are its lowest and highest row, for a test that needs the same round twice.
 */
export function pickCheatRow(cheat: Cheat, mode: LoadedMode, pick: CheatPick = 'random', rng: () => number = Math.random): number {
  const rows = cheat.rows;
  if (pick === 'first') return rows[0]!;
  if (pick === 'last') return rows[rows.length - 1]!;
  if (pick === 'weighted') {
    let total = 0;
    for (const r of rows) total += weightOf(mode, r);
    let target = rng() * total;
    for (const r of rows) {
      target -= weightOf(mode, r);
      if (target < 0) return r;
    }
    return rows[rows.length - 1]!;
  }
  return rows[Math.min(rows.length - 1, Math.floor(rng() * rows.length))]!;
}

/** `"base:win:max"` → its parts; a bare `"win:max"` or `"max"` leaves the mode (and group) open. */
export function parseCheatId(id: string): { mode?: string; group?: CheatGroup; key: string } {
  const parts = id.split(':');
  const isGroup = (s: string | undefined): s is CheatGroup => s === 'win' || s === 'event' || s === 'custom';
  if (parts.length >= 3 && isGroup(parts[1])) return { mode: parts[0]!, group: parts[1], key: parts.slice(2).join(':') };
  if (parts.length === 2 && isGroup(parts[0])) return { group: parts[0], key: parts[1]! };
  if (parts.length === 2) return { mode: parts[0]!, key: parts[1]! };
  return { key: id };
}

/** Find a cheat by its id; a short id (`win:max`, `featureStart`) matches within `defaultMode`. */
export function findCheat(catalogs: CheatCatalog[], id: string, defaultMode?: string): Cheat | null {
  const want = parseCheatId(id);
  const mode = want.mode ?? defaultMode;
  for (const cat of catalogs) {
    if (mode && cat.mode !== mode) continue;
    for (const c of cat.cheats) {
      const [, group, ...rest] = c.id.split(':');
      if (rest.join(':') === want.key && (!want.group || want.group === group)) return c;
    }
  }
  return null;
}
