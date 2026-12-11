// The book table: every book of a mode read ONCE into flat typed arrays. After this pass no
// parsed book is alive: a round is a row of numbers plus a run of steps in a few shared arrays
// (which belief group, how much was paid so far, which step, which mechanic). A million books
// with about 7 steps each cost roughly 160 MB, and the belief, prospect, audit and session code
// only ever walk arrays.

import type { LoadedMode } from '../math/artifact';
import type { BookReader, BookReading } from './reader';
import type { TimingModel } from './types';

export interface BookTable {
  mode: string;
  n: number;
  /** Price of the round, stakes. */
  price: number;
  /** One credit in stakes (1 ÷ betCredit): the step of every payout. */
  credit: number;
  /** Payout and weight of each row; running sum of the weights for draws. */
  x: Float64Array;
  w: Float64Array;
  cum: Float64Array;
  totalW: number;
  /** Round facts, one value for each row. */
  feature: Uint8Array;
  tease: Uint8Array;
  teaseReels: Uint8Array;
  featureWin: Float64Array;
  freeSpins: Int32Array;
  awardedSpins: Int32Array;
  retriggers: Int32Array;
  /** Feature wins at multiplier 1 (NaN: the book states no multipliers). */
  featureBase: Float64Array;
  /** Payout centroid of the feature (NaN: no feature, or it paid nothing). */
  centroid: Float64Array;
  seconds: Float64Array;
  /** What the book's own events add up to (NaN: the reader could not read the book). */
  paidEnd: Float64Array;
  /** Steps of row i are `stepStart[i] .. stepStart[i + 1]`. */
  stepStart: Uint32Array;
  stepState: Int32Array;
  stepPaid: Float64Array;
  stepLabel: Uint16Array;
  stepTease: Uint8Array;
  /** The mechanic of each step: an index into `mechanics`. */
  stepMech: Uint8Array;
  /** Step names, and the chart row of each. */
  labels: string[];
  groups: string[];
  /** Mechanic names, in the order the books show them. At most 255. */
  mechanics: string[];
  /** Distinct belief groups (fact keys). */
  states: number;
  /** Books the reader could read. */
  readable: number;
}

export const DEFAULT_TIMING: Required<TimingModel> = { spin: 2.5, respin: 2.5, featureStart: 6, freeSpin: 2.5, cascade: 1.5 };

const MAX_MECHANICS = 255;

/** The mechanic of a step whose reader names none and gives no group: the label without a number at its end ("Cascade 3" gives "Cascade"). */
export function defaultMechanic(label: string): string {
  const stem = label.replace(/\s+\d+$/, '');
  return stem === '' ? label : stem;
}

/** Weights from the running sums the loader keeps. */
export function rowWeights(mode: LoadedMode): Float64Array {
  const n = mode.cumulative.length;
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = mode.cumulative[i]! - (i > 0 ? mode.cumulative[i - 1]! : 0);
  return w;
}

export function rowPayouts(mode: LoadedMode, betCredit: number): Float64Array {
  const n = mode.multipliers.length;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = mode.multipliers[i]! / betCredit;
  return x;
}

function grow<T extends Float64Array | Int32Array | Uint16Array | Uint8Array>(a: T, need: number): T {
  if (need <= a.length) return a;
  const next = new (a.constructor as new (n: number) => T)(Math.max(need, Math.ceil(a.length * 1.5) + 16));
  next.set(a as never);
  return next;
}

/**
 * In a mode where every round starts the feature (a feature buy), two scatters on the screen are
 * not a tease: the player already knows the feature comes. Returns true when flags were removed.
 */
export function clearTeasesWhenFeatureIsCertain(t: BookTable): boolean {
  let any = false;
  for (let i = 0; i < t.n; i++) {
    if (t.w[i]! > 0 && !t.feature[i]) return false;
    if (t.tease[i]) any = true;
  }
  if (!any) return false;
  t.tease.fill(0);
  t.teaseReels.fill(0);
  t.stepTease.fill(0);
  return true;
}

export interface BuildOptions {
  /** Seconds of a round. A model without `cascade` gives a cascade no time. */
  timing: Required<Omit<TimingModel, 'cascade'>> & Pick<TimingModel, 'cascade'>;
  onProgress?: (message: string) => void;
  /** Called between slices of work, so a long read does not freeze a page. */
  pause?: () => Promise<void>;
}

/** Read every book of a loaded mode (`await mode.books.load()` first). */
export async function buildTable(mode: LoadedMode, betCredit: number, reader: BookReader, o: BuildOptions): Promise<BookTable> {
  const n = mode.multipliers.length;
  const price = mode.cost / betCredit;
  const x = rowPayouts(mode, betCredit);
  const w = rowWeights(mode);
  const t: BookTable = {
    mode: mode.name,
    n,
    price,
    credit: 1 / betCredit,
    x,
    w,
    cum: mode.cumulative,
    totalW: mode.totalWeight,
    feature: new Uint8Array(n),
    tease: new Uint8Array(n),
    teaseReels: new Uint8Array(n),
    featureWin: new Float64Array(n),
    freeSpins: new Int32Array(n),
    awardedSpins: new Int32Array(n),
    retriggers: new Int32Array(n),
    featureBase: new Float64Array(n).fill(NaN),
    centroid: new Float64Array(n).fill(NaN),
    seconds: new Float64Array(n),
    paidEnd: new Float64Array(n).fill(NaN),
    stepStart: new Uint32Array(n + 1),
    stepState: new Int32Array(n * 8 + 16),
    stepPaid: new Float64Array(n * 8 + 16),
    stepLabel: new Uint16Array(n * 8 + 16),
    stepTease: new Uint8Array(n * 8 + 16),
    stepMech: new Uint8Array(n * 8 + 16),
    labels: [],
    groups: [],
    mechanics: [],
    states: 0,
    readable: 0,
  };
  const labelIds = new Map<string, number>();
  const stateIds = new Map<string, number>();
  const labelOf = (label: string, group: string): number => {
    let id = labelIds.get(label);
    if (id === undefined) {
      id = t.labels.length;
      labelIds.set(label, id);
      t.labels.push(label);
      t.groups.push(group);
    }
    return id;
  };
  const stateOf = (key: string): number => {
    let id = stateIds.get(key);
    if (id === undefined) {
      id = stateIds.size;
      stateIds.set(key, id);
    }
    return id;
  };
  // A label nearly always keeps one mechanic: remember the last name each label used, so the
  // common step costs one comparison and no lookup.
  const mechIds = new Map<string, number>();
  const lastMechName: string[] = [];
  const lastMechId: number[] = [];
  const defaultIds: number[] = [];
  const mechOf = (label: number, name: string): number => {
    if (lastMechName[label] === name) return lastMechId[label]!;
    let id = mechIds.get(name);
    if (id === undefined) {
      // The index is one byte. A reader with more names than that is not naming mechanics: the rest share one.
      if (t.mechanics.length >= MAX_MECHANICS) id = MAX_MECHANICS - 1;
      else {
        id = t.mechanics.length;
        t.mechanics.push(id === MAX_MECHANICS - 1 ? 'other' : name);
      }
      mechIds.set(name, id);
    }
    lastMechName[label] = name;
    lastMechId[label] = id;
    return id;
  };

  let at = 0;
  const slice = 20_000;
  for (let i = 0; i < n; i++) {
    if (i > 0 && i % slice === 0) {
      if (i % (slice * 5) === 0) o.onProgress?.(`mode ${mode.name}: read ${i.toLocaleString('en-US')} of ${n.toLocaleString('en-US')} books`);
      if (o.pause) await o.pause();
    }
    let reading: BookReading | null = null;
    try {
      reading = reader.read(JSON.parse(mode.books.at(i)), { mode: mode.name, row: i, payout: x[i]!, price });
    } catch {
      reading = null; // an unreadable line is `math validate`'s finding; here it is a round with one step
    }
    t.stepStart[i] = at;
    if (!reading || !reading.steps.length) {
      // A round the reader cannot read has one step: the payout appears.
      t.stepState = grow(t.stepState, at + 1);
      t.stepPaid = grow(t.stepPaid, at + 1);
      t.stepLabel = grow(t.stepLabel, at + 1);
      t.stepTease = grow(t.stepTease, at + 1);
      t.stepMech = grow(t.stepMech, at + 1);
      t.stepState[at] = stateOf('\u0000end');
      t.stepPaid[at] = x[i]!;
      const label = labelOf('Result', 'Result');
      t.stepLabel[at] = label;
      // The mechanic the reader gave its own "Result" steps, when it has shown one.
      t.stepMech[at] = mechOf(label, lastMechName[label] ?? 'base');
      at++;
      t.seconds[i] = o.timing.spin;
      continue;
    }
    t.readable++;
    const steps = reading.steps;
    const need = at + steps.length;
    t.stepState = grow(t.stepState, need);
    t.stepPaid = grow(t.stepPaid, need);
    t.stepLabel = grow(t.stepLabel, need);
    t.stepTease = grow(t.stepTease, need);
    t.stepMech = grow(t.stepMech, need);
    let teaseReels = 0;
    let cascades = 0;
    for (const s of steps) {
      if (s.mechanic === 'cascade') cascades++;
      t.stepState[at] = stateOf(s.key);
      t.stepPaid[at] = Number.isFinite(s.paid) ? s.paid : 0;
      const label = labelOf(s.label, s.group ?? s.label);
      t.stepLabel[at] = label;
      const named = s.mechanic ?? s.group;
      if (named !== undefined) t.stepMech[at] = mechOf(label, named);
      else {
        // The default depends on the label alone: work it out once for each label.
        let id = defaultIds[label];
        if (id === undefined) defaultIds[label] = id = mechOf(label, defaultMechanic(s.label));
        t.stepMech[at] = id;
      }
      if (s.tease) {
        t.stepTease[at] = 1;
        teaseReels++;
      }
      at++;
    }
    t.paidEnd[i] = t.stepPaid[at - 1]!;
    const f = reading.facts;
    t.tease[i] = teaseReels > 0 ? 1 : 0;
    t.teaseReels[i] = Math.min(255, teaseReels);
    const spins = f.feature ? Math.max(0, Math.floor(f.freeSpins ?? 0)) : 0;
    if (f.feature) {
      t.feature[i] = 1;
      t.featureWin[i] = Number.isFinite(f.featureWin) ? f.featureWin! : 0;
      t.freeSpins[i] = spins;
      t.awardedSpins[i] = Math.max(0, Math.floor(f.awardedSpins ?? spins));
      t.retriggers[i] = Math.max(0, Math.floor(f.retriggers ?? 0));
      if (f.featureWinUnmultiplied !== undefined && Number.isFinite(f.featureWinUnmultiplied)) t.featureBase[i] = f.featureWinUnmultiplied;
      const wins = f.freeSpinWins;
      if (wins && wins.length) {
        let sum = 0;
        let moment = 0;
        for (let k = 0; k < wins.length; k++) {
          sum += wins[k]!;
          moment += (k + 1) * wins[k]!;
        }
        if (sum > 0) t.centroid[i] = moment / (wins.length * sum);
      }
    }
    t.seconds[i] =
      f.seconds !== undefined && Number.isFinite(f.seconds) && f.seconds > 0
        ? f.seconds
        : o.timing.spin + Math.max(0, f.respins ?? 0) * o.timing.respin + (f.feature ? o.timing.featureStart + spins * o.timing.freeSpin : 0) + cascades * (o.timing.cascade ?? 0);
  }
  t.stepStart[n] = at;
  t.stepState = t.stepState.subarray(0, at);
  t.stepPaid = t.stepPaid.subarray(0, at);
  t.stepLabel = t.stepLabel.subarray(0, at);
  t.stepTease = t.stepTease.subarray(0, at);
  t.stepMech = t.stepMech.subarray(0, at);
  t.states = stateIds.size;
  return t;
}
