// Cases from static math: the rounds worth playing to have seen a game.
//
// A math folder holds every outcome the game can show. `pickCases(math)` reads it and picks a few
// rows per mode that stand for the rest: a round with no win, a small win, a big win, the largest
// win, a bonus, a bonus that retriggers. The headless runner (./scenario), the Playwright driver
// and the video review all play these, so a feature is tested because the math has it and not
// because someone remembered to write a test for it.
//
// A case is one row of one mode. Its id is `<mode>:<row>` (`base:12`), which is also what
// `?force=` and the mock's `forceRow` take.

import { artubeBookReader, type BookReader } from '../analyze/reader';
import type { LoadedArtifact, LoadedMode } from '../math/artifact';
import type { CaseFacts } from './timeline';

export type CaseTag = 'no-win' | 'small' | 'big' | 'max' | 'bonus' | 'retrigger' | 'dead-bonus';

export interface TestCase extends CaseFacts {
  /** `<mode>:<row>`. */
  id: string;
  mode: string;
  /** Row in the mode's weights table (0-based). */
  row: number;
  /** The book's own `id`, when it has one. */
  bookId?: number | string;
  /** How the mode is played: a spin, a spin with a boost on, or a bought feature. */
  modeType: 'None' | 'LuckyBet' | 'Purchase';
  /** The round's price, as a multiple of the base bet. */
  cost: number;
  /** The round's payout, as a multiple of the base bet. */
  payout: number;
  /** The chance a real round of this mode is this row. */
  probability: number;
  feature: boolean;
  freeSpins?: number;
  retriggers?: number;
  /** The event types in the book, in first-seen order. */
  events: string[];
  /** Why it was picked. A row can stand for more than one thing. */
  tags: CaseTag[];
  /** `tags[0]`: the one word for it. */
  tier: CaseTag;
  /** For a card or a test title: "base: big win, 42x". */
  label: string;
}

export interface CaseOptions {
  /** Only these modes. Default: every mode of the math. */
  modes?: string[];
  /** A win of at least this many bets is a big win. Default 15 (the kit's first big win tier). */
  bigWinX?: number;
  /** The reader that turns a book into round facts. Default: the kit's (`artubeBookReader`). */
  reader?: BookReader;
  /** Most rows read per mode; a larger mode is sampled evenly. Default 60 000. */
  maxRows?: number;
}

/** Pick a case by what it is: `'base:12'`, `'max'`, `'buyfs:retrigger'`, or the fields below. */
export type CaseSelector =
  | string
  | {
      mode?: string;
      row?: number;
      bookId?: number | string;
      tag?: CaseTag;
      feature?: boolean;
      retrigger?: boolean;
      /** The payout, as a multiple of the base bet. */
      minX?: number;
      maxX?: number;
      /** The book has an event of this type. */
      event?: string;
      /** Your own test on the parsed book. */
      where?: (book: unknown, payout: number, row: number) => boolean;
    };

const TAGS: CaseTag[] = ['no-win', 'small', 'big', 'max', 'bonus', 'retrigger', 'dead-bonus'];
const TAG_WORDS: Record<CaseTag, string> = { 'no-win': 'no win', small: 'small win', big: 'big win', max: 'largest win', bonus: 'bonus', retrigger: 'bonus with a retrigger', 'dead-bonus': 'bonus that pays least' };

const weightOf = (mode: LoadedMode, row: number): number => mode.cumulative[row]! - (row > 0 ? mode.cumulative[row - 1]! : 0);

function eventTypes(book: unknown): string[] {
  const list = Array.isArray(book) ? book : (book as { events?: unknown } | null)?.events;
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const e of list) {
    const t = (e as { type?: unknown } | null)?.type;
    if (typeof t === 'string' && t) out.add(t);
  }
  return [...out];
}

const FEATURE_EVENTS = ['featureStart', 'freeSpinTrigger', 'bonusStart'];
const RETRIGGER_EVENTS = ['freeSpinRetrigger', 'retrigger'];

function modeOrder(art: LoadedArtifact, only?: string[]): LoadedMode[] {
  // A mode the math does not have is a typo, not "no such round".
  for (const n of only ?? []) if (!art.modes.has(n)) throw new Error(`cases: the math has no mode "${n}" (it has ${[...art.modes.keys()].join(', ')})`);
  const names = [...art.modes.keys()].filter((n) => !only || only.includes(n));
  // The base game first, then the boosts, then the bought features: the order a player meets them.
  const rank = (m: LoadedMode): number => (m.type === 'None' ? 0 : m.type === 'LuckyBet' ? 1 : 2);
  return names.map((n) => art.modes.get(n)!).sort((a, b) => rank(a) - rank(b));
}

interface Row {
  row: number;
  payout: number;
  weight: number;
  feature: boolean;
  freeSpins?: number;
  retriggers: number;
  events: string[];
  bookId?: number | string;
}

async function readRows(art: LoadedArtifact, mode: LoadedMode, opts: CaseOptions): Promise<Row[]> {
  await mode.books.load();
  const reader = opts.reader ?? artubeBookReader((art.manifest.settings as { config?: unknown }).config);
  const total = mode.multipliers.length;
  const max = Math.max(1, opts.maxRows ?? 60_000);
  const stride = total > max ? Math.ceil(total / max) : 1;
  const price = mode.cost / art.betCredit;
  const rows: Row[] = [];
  // The largest payout is always read, whatever the stride: `max` must be the real one.
  let top = 0;
  for (let r = 1; r < total; r++) if (mode.multipliers[r]! > mode.multipliers[top]!) top = r;
  const read = (r: number): void => {
    let book: unknown;
    try {
      book = JSON.parse(mode.books.at(r));
    } catch {
      return; // `math validate` reports a broken line
    }
    const payout = mode.multipliers[r]! / art.betCredit;
    const events = eventTypes(book);
    let facts: { feature: boolean; freeSpins?: number; retriggers?: number } | null = null;
    try {
      facts = reader.read(book, { mode: mode.name, row: r, payout, price })?.facts ?? null;
    } catch {
      facts = null;
    }
    const feature = facts ? facts.feature : events.some((e) => FEATURE_EVENTS.includes(e));
    const retriggers = facts?.retriggers ?? (events.some((e) => RETRIGGER_EVENTS.includes(e)) ? 1 : 0);
    const id = (book as { id?: unknown } | null)?.id;
    rows.push({
      row: r,
      payout,
      weight: weightOf(mode, r),
      feature,
      retriggers,
      events,
      ...(facts?.freeSpins !== undefined ? { freeSpins: facts.freeSpins } : {}),
      ...(typeof id === 'number' || typeof id === 'string' ? { bookId: id } : {}),
    });
  };
  for (let r = 0; r < total; r += stride) read(r);
  if (stride > 1 && top % stride !== 0) read(top);
  return rows;
}

/** The row that stands for a group: the one whose payout is nearest the group's weighted median. */
function typical(rows: Row[]): Row | null {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => a.payout - b.payout || a.row - b.row);
  const half = sorted.reduce((s, r) => s + r.weight, 0) / 2;
  let acc = 0;
  for (const r of sorted) {
    acc += r.weight;
    if (acc >= half) return r;
  }
  return sorted[sorted.length - 1]!;
}

function toCase(art: LoadedArtifact, mode: LoadedMode, r: Row, tags: CaseTag[]): TestCase {
  const ordered = TAGS.filter((t) => tags.includes(t));
  const tier = ordered[0] ?? (r.feature ? 'bonus' : r.payout > 0 ? 'small' : 'no-win');
  const x = Number.isInteger(r.payout) ? String(r.payout) : r.payout.toFixed(2);
  return {
    id: `${mode.name}:${r.row}`,
    mode: mode.name,
    row: r.row,
    modeType: mode.type as TestCase['modeType'],
    cost: mode.cost / art.betCredit,
    payout: r.payout,
    probability: mode.totalWeight > 0 ? r.weight / mode.totalWeight : 0,
    feature: r.feature,
    retriggers: r.retriggers,
    events: r.events,
    tags: ordered.length ? ordered : [tier],
    tier,
    label: `${mode.name}: ${(ordered.length ? ordered : [tier]).map((t) => TAG_WORDS[t]).join(', ')}, ${x}x`,
    ...(r.freeSpins !== undefined ? { freeSpins: r.freeSpins } : {}),
    ...(r.bookId !== undefined ? { bookId: r.bookId } : {}),
  };
}

/**
 * The representative cases of a math set: per mode, one row each for no win, a small win, a big
 * win, the largest win, a bonus, a bonus with a retrigger and the bonus that pays least, wherever
 * the mode has such a row. The same math always gives the same cases.
 */
export async function pickCases(art: LoadedArtifact, opts: CaseOptions = {}): Promise<TestCase[]> {
  const big = opts.bigWinX ?? 15;
  const out: TestCase[] = [];
  for (const mode of modeOrder(art, opts.modes)) {
    const rows = await readRows(art, mode, opts);
    if (!rows.length) continue;
    const picked = new Map<number, CaseTag[]>();
    const pick = (tag: CaseTag, r: Row | null): void => {
      if (!r) return;
      const tags = picked.get(r.row);
      if (tags) tags.push(tag);
      else picked.set(r.row, [tag]);
    };
    const plain = rows.filter((r) => !r.feature);
    const bonus = rows.filter((r) => r.feature);
    pick('no-win', typical(plain.filter((r) => r.payout === 0)));
    pick('small', typical(plain.filter((r) => r.payout > 0 && r.payout < big)));
    pick('big', typical(plain.filter((r) => r.payout >= big)));
    pick('bonus', typical(bonus.filter((r) => r.retriggers === 0)) ?? typical(bonus));
    pick('retrigger', typical(bonus.filter((r) => r.retriggers > 0)));
    // In a mode where every round is a bonus, the one that pays least is the "nothing happened" case.
    if (bonus.length && !plain.length) pick('dead-bonus', [...bonus].sort((a, b) => a.payout - b.payout || a.row - b.row)[0]!);
    pick('max', [...rows].sort((a, b) => b.payout - a.payout || a.row - b.row)[0]!);
    const byRow = new Map(rows.map((r) => [r.row, r]));
    for (const [row, tags] of picked) out.push(toCase(art, mode, byRow.get(row)!, tags));
  }
  return out;
}

function parseSelector(sel: CaseSelector): Exclude<CaseSelector, string> {
  if (typeof sel !== 'string') return sel;
  const parts = sel.split(':');
  const last = parts[parts.length - 1]!;
  const mode = parts.length > 1 ? parts.slice(0, -1).join(':') : undefined;
  if (/^\d+$/.test(last)) return { ...(mode ? { mode } : {}), row: Number(last) };
  if ((TAGS as string[]).includes(last)) return { ...(mode ? { mode } : {}), tag: last as CaseTag };
  throw new Error(`cases: "${sel}" is neither <mode>:<row> nor one of ${TAGS.join(', ')}`);
}

/**
 * One case by what it is. `'base:12'` is that row; `'max'` or `'buyfs:retrigger'` is the
 * representative row `pickCases` would take; the object form finds the first row that fits.
 * Returns null when the math has no such round.
 */
export async function findCase(art: LoadedArtifact, selector: CaseSelector, opts: CaseOptions = {}): Promise<TestCase | null> {
  const sel = parseSelector(selector);
  const modes = modeOrder(art, sel.mode ? [sel.mode] : opts.modes);
  if (sel.tag) {
    const picked = await pickCases(art, { ...opts, modes: modes.map((m) => m.name) });
    return picked.find((c) => c.tags.includes(sel.tag!)) ?? null;
  }
  for (const mode of modes) {
    if (sel.row !== undefined && (sel.row < 0 || sel.row >= mode.multipliers.length)) continue;
    const rows = await readRows(art, mode, sel.row !== undefined ? { ...opts, maxRows: Infinity } : opts);
    const needsBook = !!sel.where;
    for (const r of rows) {
      if (sel.row !== undefined && r.row !== sel.row) continue;
      if (sel.bookId !== undefined && r.bookId !== sel.bookId) continue;
      if (sel.feature !== undefined && r.feature !== sel.feature) continue;
      if (sel.retrigger !== undefined && r.retriggers > 0 !== sel.retrigger) continue;
      if (sel.minX !== undefined && r.payout < sel.minX) continue;
      if (sel.maxX !== undefined && r.payout > sel.maxX) continue;
      if (sel.event !== undefined && !r.events.includes(sel.event)) continue;
      if (needsBook) {
        try {
          if (!sel.where!(JSON.parse(mode.books.at(r.row)), r.payout, r.row)) continue;
        } catch {
          continue;
        }
      }
      const tags: CaseTag[] = [];
      if (r.feature) tags.push(r.retriggers > 0 ? 'retrigger' : 'bonus');
      else tags.push(r.payout === 0 ? 'no-win' : r.payout >= (opts.bigWinX ?? 15) ? 'big' : 'small');
      return toCase(art, mode, r, tags);
    }
  }
  return null;
}

/** What the timeline keeps of a case (`case` events): enough for the audit and a card's title. */
export function caseFacts(c: TestCase): CaseFacts {
  return {
    id: c.id,
    mode: c.mode,
    row: c.row,
    payout: c.payout,
    tier: c.tier,
    feature: c.feature,
    label: c.label,
    ...(c.freeSpins !== undefined ? { freeSpins: c.freeSpins } : {}),
    ...(c.retriggers !== undefined ? { retriggers: c.retriggers } : {}),
  };
}
