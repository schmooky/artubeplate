// The book reader: the one place that knows what a book's events mean. The analyzer needs three
// things from a book, and nothing else: the STEPS the player sees in sequence, the short list of
// FACTS on screen after each step (books that show the same facts share one belief), and a few
// round facts (did the feature start, how many free spins, what did the feature pay).
//
// `artubeBookReader` reads the artubeplate event contract (docs/MATH_CONTRACT.md) and the Stake
// math-sdk dialect. A game with other events supplies its own reader: `defineBookReader`.
//
// The fact list is deliberately short. The series: "Use the number of scatters, the free spins
// that remain, the multiplier and the win so far. Do not use the full screen. With the full
// screen, each group has 1 book, and the belief is the payout of that book."

import type { SlotConfig } from '../rules/index';

/** What the analyzer knows about a book before it reads its events. */
export interface BookInfo {
  mode: string;
  /** Row in the weights table (0-based). */
  row: number;
  /** Payout of the round, × base bet (from the weights table, which is what the platform pays). */
  payout: number;
  /** Price of the round, × base bet. */
  price: number;
}

/** One event the player can see: a reel stop, the result of a spin, a free spin. */
export interface BookStep {
  /** Name of the step, shared by all books ("Reel 4", "Result", "Free spin 3"). */
  label: string;
  /** Row of the "variance by step" chart this step adds to. Default: the label. */
  group?: string;
  /**
   * The facts on screen after the step, as one short string. Books with the same key are the
   * books "that agree with what the player saw": they share one belief. Leave the money won so
   * far OUT of the key and give it in `paid`: belief = paid + the mean of what such books still pay.
   */
  key: string;
  /** Money the round has paid up to and including this step, × base bet. */
  paid: number;
  /** True when, after this step, the feature is one symbol away and a reel is still to stop. */
  tease?: boolean;
  /**
   * The mechanic the step belongs to: "reels", "base", "respin", "freeSpins", "cascade",
   * "holdAndWin", "collect", "pick", or a name of your own. The report adds up time, money and
   * news by mechanic. Default: the step's `group`, else its label without a trailing number.
   */
  mechanic?: string;
}

export interface RoundFacts {
  /** The feature started in this round. */
  feature: boolean;
  /** Money the feature paid, × base bet (the base spin's own wins are not in it). */
  featureWin?: number;
  /** Free spins played. */
  freeSpins?: number;
  /** Free spins the feature announced when it started (before retriggers). */
  awardedSpins?: number;
  retriggers?: number;
  respins?: number;
  /** Money of each free spin in sequence, × base bet: for the payout centroid. */
  freeSpinWins?: number[];
  /** The feature's wins with every multiplier set to 1: for the effective multiplier. */
  featureWinUnmultiplied?: number;
  /** Duration of the round in seconds, when the game knows better than the default model. */
  seconds?: number;
}

export interface BookReading {
  steps: BookStep[];
  facts: RoundFacts;
}

export interface BookReader {
  /** Printed in the report. */
  name: string;
  /** The facts the reader puts in a key, in plain words: the report prints them with the belief numbers. */
  facts: string[];
  /** Read one parsed book line. Return null when the book has no events this reader understands. */
  read(book: unknown, info: BookInfo): BookReading | null;
}

/** A reader from two functions: the steps of a book and its round facts. */
export function defineBookReader(spec: {
  name?: string;
  facts?: string[];
  steps: (book: unknown, info: BookInfo) => BookStep[] | null;
  roundFacts: (book: unknown, info: BookInfo) => RoundFacts;
}): BookReader {
  return {
    name: spec.name ?? 'custom',
    facts: spec.facts ?? [],
    read(book, info) {
      const steps = spec.steps(book, info);
      return steps && steps.length ? { steps, facts: spec.roundFacts(book, info) } : null;
    },
  };
}

export interface ArtubeReaderOptions {
  /** Scatter symbol id. Default: `config.scatter.symbol`, else the symbol of kind "scatter", else "S". */
  scatter?: string;
  /** Scatters that start the feature. Default: the smallest count in `config.scatter.freeSpins`, else 3. */
  triggerCount?: number;
  /** 0-based reels that can show a scatter. Default: all. The last of them is "the last reel" of a tease. */
  scatterReels?: number[];
  /** Event type(s) that start the feature. Default: `featureStart`, and `freeSpinTrigger` when no feature runs yet. */
  featureEvent?: string | string[];
  /**
   * One more fact of a free spin, next to "free spins that remain": the state that makes later
   * spins worth more (a multiplier, the number of sticky wilds). `auto` (default) uses the number
   * of wilds on the board when `config.freeSpins.sticky` is set, else a global multiplier when
   * the events carry one (`globalMult` / `multiplier`), else nothing. `none` uses nothing. A
   * function returns the fact for the free spin just revealed (keep its range small).
   */
  featureState?: 'auto' | 'none' | ((reveal: Record<string, unknown>, spin: number) => string | number);
  /** Board size, when there is no config. Default: read from the first board. */
  reels?: number;
  rows?: number;
  /**
   * Events that are steps of their own, by event type: a cascade refill, a hold-and-win respin, a
   * pick. The entries are added to `DEFAULT_STEP_EVENTS`; `false` turns a default off. `reveal`,
   * `winInfo` and `scatterWin` keep their meaning and cannot be set here.
   */
  stepEvents?: Record<string, StepEventSpec | false>;
}

type Ev = Record<string, unknown>;

/**
 * How the default reader turns one event type into steps, so a mechanic shows up in the report
 * without a reader of its own.
 */
export interface StepEventSpec {
  /**
   * Label stem. The reader numbers the steps: "Cascade 1", "Cascade 2". The count starts again at
   * each `reveal`. Inside a free spin the stem gets the word "Free" in front ("Free cascade 1"),
   * so the base game and the feature keep stages of their own. Leave the label out for an event
   * that only pays: its money joins the step in progress.
   */
  label?: string;
  /** The mechanic of the steps. Default: the label stem in camel case ("Hold spin" gives "holdSpin"). */
  mechanic?: string;
  /** Row of the "variance by step" chart. Default: the label stem. */
  group?: string;
  /**
   * One short fact for the key: a field of the event, a few fields, or a function. A number goes
   * through `bucket`, a list counts as its length, a text is cut at 24 characters. Keep it to a
   * counter, a multiplier or the spins that remain. Never the board.
   */
  fact?: string | string[] | ((event: Record<string, unknown>, index: number) => string | number);
  /**
   * Money the event pays itself, in the unit of `winInfo`: a field of the event or a function.
   * Default: nothing. The `winInfo` and `scatterWin` events that follow the event pay, and their
   * money belongs to its step.
   */
  money?: string | ((event: Record<string, unknown>) => number);
  /**
   * For an event that states a running total: the money its mechanic has paid since the last
   * `reveal`. The reader pays the difference to what it has counted for that mechanic.
   */
  total?: string | ((event: Record<string, unknown>) => number);
}

const isObj = (v: unknown): v is Ev => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const cellId = (c: unknown): string => (typeof c === 'string' ? c : isObj(c) && 'name' in c ? String(c.name) : String(c));

/** The event list of a book line: `{ events }`, a bare array, or `{ state }`. */
export function eventsOf(book: unknown): Ev[] {
  const list = Array.isArray(book) ? book : isObj(book) ? (Array.isArray(book.events) ? book.events : Array.isArray(book.state) ? book.state : null) : null;
  return list ? (list.filter(isObj) as Ev[]) : [];
}

/**
 * A small range for a count or a multiplier, so the belief groups stay large: exact up to 4, then
 * about two buckets for each doubling.
 */
export function bucket(value: number): number {
  if (!(value > 4)) return Math.max(0, Math.round(value));
  return 4 + Math.floor(2 * Math.log2(value / 4));
}

/** Scatter id, trigger count and board from `settings.config`, with the defaults of the contract. */
export function readerSettings(config: unknown, o: ArtubeReaderOptions = {}): { scatter: string; trigger: number; reels: number | null; rows: number | null; sticky: boolean; cap: number } {
  const c = (isObj(config) ? config : {}) as Partial<SlotConfig>;
  const symbols = Array.isArray(c.symbols) ? c.symbols : [];
  const scatter = o.scatter ?? c.scatter?.symbol ?? symbols.find((s) => isObj(s) && s.kind === 'scatter')?.id ?? 'S';
  const counts = isObj(c.scatter?.freeSpins) ? Object.keys(c.scatter!.freeSpins!).map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  const trigger = Math.max(1, Math.floor(o.triggerCount ?? (counts.length ? Math.min(...counts) : 3)));
  return {
    scatter,
    trigger,
    reels: o.reels ?? (isObj(c.board) && Number.isInteger(c.board.reels) ? c.board.reels : null),
    rows: o.rows ?? (isObj(c.board) && Number.isInteger(c.board.rows) ? c.board.rows : null),
    sticky: !!c.freeSpins?.sticky,
    // A scatter count above every count that changes the award tells the player nothing new.
    cap: Math.max(trigger, counts.length ? Math.max(...counts) : trigger + 2),
  };
}

const sumOf = (list: unknown, field: string): number => {
  let sum = 0;
  if (Array.isArray(list)) for (const item of list) if (isObj(item)) sum += num(item[field]);
  return sum;
};
/** The prize of an event that pays itself: the first of `win`, `prize`, `amount`, `value` it carries. */
const prizeOf = (ev: Ev): number => num(ev.win ?? ev.prize ?? ev.amount ?? ev.value);

/**
 * The step events the default reader knows without being told. The names are the ones a generator
 * is likely to write: `tumbleBoard` is the Stake math-sdk name of a cascade refill, the others
 * follow the examples of the kit (`skills/artube-math-books/references/new-event.md`).
 *
 * - A cascade refill is a step. Its money is the `winInfo` that follows it; its fact is the
 *   `multiplier` field of the event, when it has one.
 * - A hold-and-win respin (`holdSpin`) is a step. It pays the `value` of each coin in `landed`
 *   when the coin lands; its facts are `respins` (left) and the number of coins that landed.
 *   `holdStart` pays the coins that start the feature into the step in progress, and
 *   `holdEnd.win` is the total of the hold: the reader pays the difference.
 * - `collect`, `pick` and `wheel` are steps that pay their own `win` (or `prize`, `amount`, `value`).
 */
export const DEFAULT_STEP_EVENTS: Record<string, StepEventSpec> = {
  tumbleBoard: { label: 'Cascade', mechanic: 'cascade', group: 'Cascades', fact: 'multiplier' },
  tumble: { label: 'Cascade', mechanic: 'cascade', group: 'Cascades', fact: 'multiplier' },
  cascade: { label: 'Cascade', mechanic: 'cascade', group: 'Cascades', fact: 'multiplier' },
  holdStart: { mechanic: 'holdAndWin', money: (ev) => sumOf(ev.coins, 'value') },
  holdSpin: { label: 'Hold spin', mechanic: 'holdAndWin', group: 'Hold and win', fact: ['respins', 'landed'], money: (ev) => sumOf(ev.landed, 'value') },
  holdEnd: { mechanic: 'holdAndWin', total: 'win' },
  collect: { label: 'Collect', mechanic: 'collect', group: 'Collect', money: prizeOf },
  pick: { label: 'Pick', mechanic: 'pick', group: 'Picks', money: prizeOf },
  wheel: { label: 'Wheel', mechanic: 'wheel', group: 'Wheel', money: prizeOf },
};

/** Event types whose meaning is fixed: a step event cannot replace them. */
const FIXED_EVENTS = new Set(['reveal', 'winInfo', 'scatterWin']);

interface StepRule {
  label: string | null;
  mechanic: string;
  group: string;
  fact: ((ev: Ev, index: number) => string) | null;
  money: ((ev: Ev) => number) | null;
  total: ((ev: Ev) => number) | null;
}

/** One fact as a short text: a number through `bucket`, a list as its length. */
function factText(v: unknown): string {
  if (typeof v === 'number') return Number.isFinite(v) ? String(bucket(v)) : '';
  if (typeof v === 'string') return v.length > 24 ? v.slice(0, 24) : v;
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (Array.isArray(v)) return String(bucket(v.length));
  return '';
}

const camel = (text: string): string =>
  text
    .trim()
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word, i) => (i === 0 ? word.charAt(0).toLowerCase() + word.slice(1) : word.charAt(0).toUpperCase() + word.slice(1)))
    .join('');

function stepRules(own: ArtubeReaderOptions['stepEvents']): Map<string, StepRule> {
  const rules = new Map<string, StepRule>();
  for (const [type, spec] of Object.entries({ ...DEFAULT_STEP_EVENTS, ...(own ?? {}) })) {
    if (!spec || FIXED_EVENTS.has(type)) continue;
    const label = typeof spec.label === 'string' && spec.label.trim() ? spec.label.trim() : null;
    const fact = spec.fact;
    const money = spec.money;
    const total = spec.total;
    const fields = typeof fact === 'string' ? [fact] : Array.isArray(fact) ? fact : null;
    rules.set(type, {
      label,
      mechanic: spec.mechanic ?? (label ? camel(label) : type),
      group: spec.group ?? label ?? type,
      fact: typeof fact === 'function' ? (ev, index) => factText(fact(ev, index)) : fields ? (ev) => fields.map((f) => factText(ev[f])).join(',') : null,
      money: typeof money === 'function' ? (ev) => num(money(ev)) : typeof money === 'string' ? (ev) => num(ev[money]) : null,
      total: typeof total === 'function' ? (ev) => num(total(ev)) : typeof total === 'string' ? (ev) => num(ev[total]) : null,
    });
  }
  return rules;
}

/**
 * The default reader, for the artubeplate event contract.
 *
 * Steps: the base `reveal` carries the whole board, so the reel stops are made from it by
 * showing the columns from the left ("Reel 1" to "Reel N"; fact: scatters on screen so far). Then
 * "Result": the wins of the base spin appear and, if the feature starts, its spin count. Then one
 * step for each respin and each free spin (facts: free spins that remain, and the feature state),
 * and one step for each step event (`stepEvents`: a cascade refill, a hold-and-win respin, a pick;
 * facts: its number in the run and the fact its spec names).
 * The money won so far is never part of a key: it is carried in `paid`.
 *
 * Each step names its mechanic: `reels`, `base`, `respin`, `freeSpins`, or the mechanic of its
 * step event.
 *
 * This is the "scatter cues only" display of the series (Part 7), not the "all symbols" display
 * its headline numbers use: the level of travel is not comparable with those, the laws hold alike.
 */
export function artubeBookReader(config?: unknown, options: ArtubeReaderOptions = {}): BookReader {
  const s = readerSettings(config, options);
  const featureEvents = new Set(options.featureEvent === undefined ? ['featureStart'] : Array.isArray(options.featureEvent) ? options.featureEvent : [options.featureEvent]);
  const defaultEvents = options.featureEvent === undefined;
  const stateOpt = options.featureState ?? 'auto';
  const scatterReels = options.scatterReels ? new Set(options.scatterReels) : null;
  const rules = stepRules(options.stepEvents);

  const stateOf = (reveal: Ev, spin: number, globalMult: number | null): string | number => {
    if (typeof stateOpt === 'function') return stateOpt(reveal, spin);
    if (stateOpt === 'none') return '';
    if (s.sticky) return bucket(Array.isArray(reveal.wilds) ? reveal.wilds.length : 0);
    const m = globalMult ?? (typeof reveal.globalMult === 'number' ? reveal.globalMult : typeof reveal.multiplier === 'number' ? reveal.multiplier : null);
    return m === null ? '' : bucket(m);
  };

  /** The reel stops of the base spin, made from the board by showing its columns from the left. Returns the scatters on the board. */
  function reelStops(reveal: Ev, steps: BookStep[]): number {
    const board = Array.isArray(reveal.board) ? reveal.board : [];
    const reels = board.length;
    if (!reels) return 0;
    // math-sdk boards carry one padding row above and below the visible window.
    const padded = Array.isArray(reveal.paddingPositions) || (s.rows !== null && Array.isArray(board[0]) && board[0].length === s.rows + 2);
    let last = reels - 1;
    if (scatterReels) {
      last = -1;
      for (let r = 0; r < reels; r++) if (scatterReels.has(r)) last = r;
    }
    let count = 0;
    for (let r = 0; r < reels; r++) {
      const col = Array.isArray(board[r]) ? (board[r] as unknown[]) : [];
      const from = padded ? 1 : 0;
      const to = padded ? col.length - 1 : col.length;
      for (let i = from; i < to; i++) if (cellId(col[i]) === s.scatter) count++;
      const step: BookStep = { label: `Reel ${r + 1}`, key: `R${r + 1}|${Math.min(count, s.cap)}`, paid: 0, mechanic: 'reels' };
      // The tease: one scatter short, and a reel that can show a scatter is still to stop.
      if (s.trigger >= 2 && count === s.trigger - 1 && r < last) step.tease = true;
      steps.push(step);
    }
    return Math.min(count, s.cap);
  }

  return {
    name: 'artubeplate events',
    facts: [
      `scatters (${s.scatter}) on screen after each reel stop`,
      'free spins that remain',
      stateOpt === 'none' ? 'no feature state' : typeof stateOpt === 'function' ? 'the feature state the game supplies' : s.sticky ? 'sticky wilds on the board' : 'the global multiplier, when the events carry one',
      ...(rules.size ? ['for a step event (a cascade, a hold-and-win respin, a pick): its number in the run and the fact its spec names'] : []),
      'the money won so far (carried outside the key)',
    ],
    read(book, info) {
      const events = eventsOf(book);
      let reveals = 0;
      let freeReveals = 0;
      for (const ev of events) {
        if (ev.type !== 'reveal') continue;
        reveals++;
        if (String(ev.gameType ?? 'base').toLowerCase().startsWith('free')) freeReveals++;
      }
      if (reveals === 0) return null;

      const steps: BookStep[] = [];
      // A segment is one step being shown: a spin or a step event. Its wins arrive in the events
      // that follow it, so its step is written when the next reveal, the next step event or the
      // end of the book closes it.
      let open: { kind: 'base' | 'respin' | 'free'; reveal: Ev } | { kind: 'event'; rule: StepRule; event: Ev; index: number; label: string; inFree: boolean; inFeature: boolean } | null = null;
      // The spin in progress: the kind of the last reveal. A step event belongs to it.
      let spin: 'base' | 'respin' | 'free' | null = null;
      let spinReveal: Ev | null = null;
      let spinWin = 0;
      let paid = 0;
      let feature = false;
      let awarded = 0;
      let firstAward = 0;
      let retriggers = 0;
      let respins = 0;
      let freeDone = 0;
      let featureSteps = 0;
      let featurePaid = 0;
      let featureBase = 0;
      let multSeen = false;
      let globalMult: number | null = null;
      let scatters = 0;
      const freeWins: number[] = [];
      let segmentWin = 0;
      // Step events of the spin in progress: how many of each label, and the money paid when each mechanic began.
      const counts = new Map<string, number>();
      const bases = new Map<string, number>();

      // A feature made of step events only (a hold and win started by `featureEvent`) has no free spin: its steps are its spins.
      const eventFeature = (): boolean => feature && freeReveals === 0 && open?.kind === 'event' && open.inFeature;

      /** `ofFeature`: money of a step event that belongs to the feature even when no step of the feature is shown yet. */
      const pay = (win: number, unmultiplied: number, ofFeature = false): void => {
        paid += win;
        segmentWin += win;
        if (spin === 'free') spinWin += win;
        if (spin === 'free' || eventFeature() || ofFeature) {
          featurePaid += win;
          featureBase += unmultiplied;
        }
      };

      /** `next`: the reveal that follows, "end", or the mechanic of the step event that follows (`byEvent`). */
      const close = (next: string, byEvent = false): void => {
        if (!open) return;
        if (open.kind === 'free') {
          freeDone++;
          // A book that plays more spins than it announced still plays them: never show 0 left
          // while a free spin follows.
          const more = next === 'free' || (byEvent && freeDone < freeReveals);
          const left = Math.max(awarded - freeDone, more ? 1 : 0);
          steps.push({ label: `Free spin ${freeDone}`, group: 'Feature', key: `F|${left}|${stateOf(open.reveal, freeDone, globalMult)}${byEvent ? `|${next}` : ''}`, paid, mechanic: 'freeSpins' });
        } else if (open.kind === 'event') {
          const o = open;
          // What the player knows around the step: the feature and its count, or the scatters of the base spin.
          let around: string;
          if (o.inFree) around = `F|${Math.max(awarded - freeDone, freeDone < freeReveals ? 1 : 0)}|${spinReveal ? stateOf(spinReveal, freeDone, globalMult) : ''}`;
          else if (feature) around = `F|${Math.max(awarded, 1)}|start`;
          else around = `B|s${scatters}${globalMult !== null && stateOpt !== 'none' ? `|g${bucket(globalMult)}` : ''}`;
          const fact = o.rule.fact ? o.rule.fact(o.event, o.index) : '';
          const after = byEvent || !(o.inFree || feature) ? next : '';
          steps.push({ label: o.label, group: o.rule.group, key: `${around}|${o.rule.mechanic}${bucket(o.index)}|${fact}|${after}`, paid, mechanic: o.rule.mechanic });
          if (o.inFeature && freeReveals === 0) {
            featureSteps++;
            freeWins.push(segmentWin);
          }
        } else {
          const label = open.kind === 'base' ? 'Result' : `Respin ${respins}`;
          const group = open.kind === 'base' ? 'Result' : 'Respins';
          const key = feature ? `F|${Math.max(awarded, 1)}|start` : next === 'respin' ? `B|respin|${respins}` : next === 'end' ? 'B|end' : byEvent ? `B|${next}|s${scatters}` : `B|${next}`;
          steps.push({ label, group, key, paid, mechanic: open.kind === 'base' ? 'base' : 'respin' });
        }
        open = null;
        segmentWin = 0;
      };

      const endSpin = (): void => {
        if (spin === 'free') freeWins.push(spinWin);
        spinWin = 0;
        counts.clear();
        bases.clear();
      };

      for (const ev of events) {
        const type = ev.type;
        if (type === 'reveal') {
          const gt = String(ev.gameType ?? 'base').toLowerCase();
          const kind: 'base' | 'respin' | 'free' = gt.startsWith('free') ? 'free' : gt === 'respin' ? 'respin' : 'base';
          close(kind);
          endSpin();
          if (kind === 'free' && !feature) {
            // A book that opens inside the feature (some bought rounds): the feature is a fact from the start.
            feature = true;
            awarded = Math.max(awarded, freeReveals);
            firstAward = awarded;
          }
          if (kind === 'respin') respins++;
          if (kind === 'base' && steps.length === 0) scatters = reelStops(ev, steps);
          open = { kind, reveal: ev };
          spin = kind;
          spinReveal = ev;
          continue;
        }
        if (type === 'winInfo') {
          const wins = Array.isArray(ev.wins) ? (ev.wins.filter(isObj) as Ev[]) : [];
          let win = 0;
          let unmultiplied = 0;
          if (wins.length) {
            for (const w of wins) {
              const meta = isObj(w.meta) ? w.meta : {};
              const amount = num(w.win);
              const rawMult = w.mult ?? meta.multiplier ?? meta.globalMult;
              if (rawMult !== undefined) multSeen = true;
              const mult = Math.max(1, num(rawMult, 1));
              win += amount;
              unmultiplied += amount / mult;
            }
          } else {
            win = num(ev.totalWin);
            unmultiplied = win;
          }
          pay(win, unmultiplied);
          continue;
        }
        if (type === 'scatterWin') {
          const win = num(ev.win);
          pay(win, win);
          continue;
        }
        if (typeof type !== 'string') continue;
        if (featureEvents.has(type) || type === 'freeSpinTrigger') {
          const total = num(ev.totalSpins ?? ev.totalFs ?? ev.total);
          const add = num(ev.add);
          if (!feature) {
            // `freeSpinTrigger` starts the feature in the math-sdk dialect; with the game's own
            // start event configured it is only ever a retrigger.
            if (featureEvents.has(type) || defaultEvents) {
              feature = true;
              awarded = total || add || freeReveals;
              firstAward = awarded;
            }
          } else if (type === 'freeSpinTrigger' || add > 0) {
            // A retrigger. `add` is the spins it adds; the math-sdk dialect states the new total.
            awarded = add > 0 ? awarded + add : Math.max(awarded, total);
            retriggers++;
          }
        } else if (type === 'updateFreeSpin') {
          // The counter the player sees. It can only grow: a larger total is a retrigger.
          const total = num(ev.total);
          if (feature && total > awarded) awarded = total;
        } else if (type === 'updateGlobalMult') {
          globalMult = num(ev.globalMult ?? ev.multiplier, 1);
        }
        // A step event. An event can both start the feature and be a step (or pay).
        const rule = rules.get(type);
        if (!rule) continue;
        if (!bases.has(rule.mechanic)) bases.set(rule.mechanic, paid);
        if (rule.label !== null) {
          close(rule.mechanic, true);
          const stem = spin === 'free' ? `Free ${rule.label.charAt(0).toLowerCase()}${rule.label.slice(1)}` : rule.label;
          const index = (counts.get(stem) ?? 0) + 1;
          counts.set(stem, index);
          open = { kind: 'event', rule, event: ev, index, label: `${stem} ${index}`, inFree: spin === 'free', inFeature: feature };
        }
        // In a feature made of step events (a hold and win), the money its events pay is feature
        // money, also before its first step: the coins that start a hold and win land with the
        // base spin, so they join its "Result" step, and they are part of the feature win.
        const ofFeature = feature && freeReveals === 0;
        if (rule.money) {
          const win = rule.money(ev);
          pay(win, win, ofFeature);
        }
        if (rule.total) {
          const win = bases.get(rule.mechanic)! + rule.total(ev) - paid;
          pay(win, win, ofFeature);
        }
      }
      close('end');
      endSpin();
      if (!steps.length) return null;

      // Win units: artubeplate books state wins × the base bet, the Stake math-sdk writes them
      // × 100. The row's own multiplier says which (the same test as the template's interpretBook).
      const scale = paid > 0 && info.payout > 0 && paid / info.payout > 20 ? 0.01 : 1;
      if (scale !== 1) for (const st of steps) st.paid *= scale;
      const spins = freeReveals > 0 ? freeDone : featureSteps;
      // The feature announced fewer spins than it played: the first award was understated.
      if (feature && spins > awarded) firstAward += spins - awarded;

      const facts: RoundFacts = { feature, respins };
      if (feature) {
        facts.featureWin = featurePaid * scale;
        facts.freeSpins = spins;
        facts.awardedSpins = firstAward;
        facts.retriggers = retriggers;
        facts.freeSpinWins = scale === 1 ? freeWins : freeWins.map((v) => v * scale);
        if (multSeen) facts.featureWinUnmultiplied = featureBase * scale;
      }
      return { steps, facts };
    },
  };
}

// ── the reader options as JSON ───────────────────────────────────────────────────────────

const OPTION_KEYS = ['scatter', 'triggerCount', 'scatterReels', 'featureEvent', 'featureState', 'reels', 'rows', 'stepEvents'];
const SPEC_KEYS = ['label', 'mechanic', 'group', 'fact', 'money', 'total'];

/**
 * The options of the default reader from plain JSON, for a command line or a saved file. Where
 * the options take a function, the JSON takes the name of a field of the event:
 *
 *     {
 *       "scatter": "S", "triggerCount": 3, "scatterReels": [0, 2, 4],
 *       "featureEvent": ["bonusStart"], "featureState": { "field": "level" },
 *       "stepEvents": {
 *         "coinLand": { "label": "Coin", "mechanic": "holdAndWin", "fact": ["left", "coins"], "money": "value" },
 *         "bonusEnd": { "mechanic": "holdAndWin", "total": "win" },
 *         "tumbleBoard": false
 *       }
 *     }
 *
 * Throws an Error with one line that says what is wrong.
 */
export function readerOptionsFromJson(data: unknown): ArtubeReaderOptions {
  const fail = (message: string): never => {
    throw new Error(message);
  };
  const text = (v: unknown, name: string): string => (typeof v === 'string' && v !== '' ? v : fail(`"${name}" must be a text that is not empty`));
  const whole = (v: unknown, name: string, min: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= min ? v : fail(`"${name}" must be a whole number of ${min} or more`));
  if (!isObj(data)) return fail('the file must hold one JSON object, for example { "stepEvents": { "coinLand": { "label": "Coin", "money": "value" } } }');
  for (const key of Object.keys(data)) if (!OPTION_KEYS.includes(key)) fail(`"${key}" is not a reader option (the options are: ${OPTION_KEYS.join(', ')})`);

  const out: ArtubeReaderOptions = {};
  if (data.scatter !== undefined) out.scatter = text(data.scatter, 'scatter');
  if (data.triggerCount !== undefined) out.triggerCount = whole(data.triggerCount, 'triggerCount', 1);
  if (data.reels !== undefined) out.reels = whole(data.reels, 'reels', 1);
  if (data.rows !== undefined) out.rows = whole(data.rows, 'rows', 1);
  if (data.scatterReels !== undefined) {
    const list = Array.isArray(data.scatterReels) && data.scatterReels.length ? data.scatterReels : fail('"scatterReels" must be a list of reel numbers that start at 0, for example [0, 2, 4]');
    out.scatterReels = list.map((v: unknown) => whole(v, 'scatterReels', 0));
  }
  if (data.featureEvent !== undefined) {
    const v = data.featureEvent;
    out.featureEvent = Array.isArray(v) && v.length ? v.map((item: unknown) => text(item, 'featureEvent')) : typeof v === 'string' ? text(v, 'featureEvent') : fail('"featureEvent" must be an event type or a list of event types');
  }
  if (data.featureState !== undefined) {
    const v = data.featureState;
    if (v === 'auto' || v === 'none') out.featureState = v;
    else if (isObj(v) && typeof v.field === 'string' && v.field !== '' && Object.keys(v).length === 1) {
      const field = v.field;
      out.featureState = (reveal) => factText(reveal[field]);
    } else fail('"featureState" must be "auto", "none" or { "field": "<a field of the free reveal>" }');
  }
  if (data.stepEvents !== undefined) {
    const events = isObj(data.stepEvents) ? data.stepEvents : fail('"stepEvents" must be an object: one entry for each event type');
    const specs: Record<string, StepEventSpec | false> = {};
    for (const [type, raw] of Object.entries(events)) {
      const at = `stepEvents.${type}`;
      if (FIXED_EVENTS.has(type)) fail(`"${at}": the reader always reads "${type}" itself, it cannot be a step event`);
      if (raw === false) {
        specs[type] = false;
        continue;
      }
      const v = isObj(raw) ? raw : fail(`"${at}" must be false or an object like { "label": "Cascade", "fact": "multiplier" }`);
      for (const key of Object.keys(v)) if (!SPEC_KEYS.includes(key)) fail(`"${at}.${key}" is not a field of a step event (the fields are: ${SPEC_KEYS.join(', ')})`);
      const spec: StepEventSpec = {};
      if (v.label !== undefined) spec.label = text(v.label, `${at}.label`);
      if (v.mechanic !== undefined) spec.mechanic = text(v.mechanic, `${at}.mechanic`);
      if (v.group !== undefined) spec.group = text(v.group, `${at}.group`);
      if (v.fact !== undefined) spec.fact = Array.isArray(v.fact) && v.fact.length ? v.fact.map((f: unknown) => text(f, `${at}.fact`)) : typeof v.fact === 'string' ? text(v.fact, `${at}.fact`) : fail(`"${at}.fact" must be a field name or a list of field names`);
      if (v.money !== undefined) spec.money = text(v.money, `${at}.money`);
      if (v.total !== undefined) spec.total = text(v.total, `${at}.total`);
      if (spec.label === undefined && spec.money === undefined && spec.total === undefined) fail(`"${at}" needs a "label" (the event is a step) or "money" or "total" (the event pays)`);
      specs[type] = spec;
    }
    out.stepEvents = specs;
  }
  return out;
}
