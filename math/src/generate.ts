// Artube Press's math → an Artube upload set in the template's math/ folder.
//
// Per mode, in one pass and in constant memory:
//   1. Simulate. Each round lands in a bucket by what it pays, and a bucket remembers a random
//      few of its rounds, with free spins and without: only the RNG state each began from.
//   2. Give every bucket a share of the mode's book budget, more to the buckets that come up more.
//      A row's weight is its bucket's count divided by the bucket's books, so the table keeps the
//      simulated distribution while the file holds many different boards for a common result.
//      Rows that pay the same are always in one bucket, so they weigh the same, as Artube asks.
//      Inside a bucket the books split between rounds with free spins and rounds without in the
//      proportion the simulation saw, so the table starts free spins as often as the game does.
//   3. Pin the weighted RTP to the declared figure: the dead rounds' weight in the base game, the
//      rounds under the mean against those over it in the bought round.
//   4. Replay each kept state with the recorder on and stream its book to disk.
// Then validate the folder with the checks the Hub runs.
//
//   pnpm --filter artubeplate-math generate                     (about 100 s, under 300 MB)
//   ROUNDS=3000000 BUYS=300000 pnpm --filter artubeplate-math generate   (a quick set while tuning)

import { resolve, dirname, join } from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { writeArtifact, validateDir, type ModeToWrite } from '@artubeplate/core/node';
import { mulberry32, BET_CREDIT, BUY_COST, WIN_CAP, WIN_CAP10 } from './game';
import { reelsOf } from './reels';
import { resolveRound, type Mode } from './resolve';
import { CLIENT_CONFIG } from './clientConfig';

/** Declared RTP of every mode, percent. */
export const TARGET_RTP = 96.2;
/** The whole folder must stay under this. */
const MAX_BYTES = 2_500_000;
const MAX_LINE = 96 * 1024;
/** Weights are integers: a round of the simulation is worth this much weight. */
const RES = 1000;

interface ModePlan {
  name: Mode;
  /** Price in tenths of the bet. */
  cost10: number;
  type: 'None' | 'Purchase';
  volatility: 'High' | 'Very High';
  rounds: number;
  seed: number;
  /** Width of a bucket as a ratio of payouts. Under 1/(step - 1) tenths every payout has its own. */
  step: number;
  /** Books for the rounds that pay nothing, that pay under `split` bets, and that pay more. */
  books: { dead: number; low: number; high: number };
  split: number;
}

const num = (name: string, fallback: number): number => (process.env[name] ? Number(process.env[name]) : fallback);
const PLANS: ModePlan[] = [
  { name: 'base', cost10: 10, type: 'None', volatility: 'High', rounds: num('ROUNDS', 24_000_000), seed: 0x9e3779b9, step: 1.02, books: { dead: num('BOOKS_DEAD', 8000), low: num('BOOKS_LOW', 8500), high: num('BOOKS_HIGH', 1600) }, split: 20 },
  { name: 'buyfs', cost10: BUY_COST * 10, type: 'Purchase', volatility: 'Very High', rounds: num('BUYS', 2_400_000), seed: 0x51ed270b, step: 1.05, books: { dead: 12, low: 0, high: num('BOOKS_BUY', 2200) }, split: 0 },
];

// A bucket: rounds that pay about the same. Small payouts get a bucket each (the step is finer
// than 0.10x there); larger ones share a bucket a few percent wide. The rounds at the cap have
// their own.
const RESERVOIR = 512;
const DEAD = -1;
const CAPPED = 1_000_000;
/** A random few rounds of one kind: the RNG state each began from and what it pays, in tenths. */
interface Kept {
  seen: number;
  states: number[];
  pays: number[];
}
interface Bucket {
  /** The smallest payout of the bucket, in tenths. */
  from10: number;
  count: number;
  /** The rounds kept without free spins, and with. */
  plain: Kept;
  feature: Kept;
  keep: number;
}
const bucketKey = (win10: number, step: number): number => (win10 === 0 ? DEAD : win10 >= WIN_CAP10 ? CAPPED : Math.floor(Math.log(win10) / Math.log(step)));

interface Row {
  pay10: number;
  weight: number;
  state: number;
}

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../../packages/create-artubeplate/template/math');
const reels = reelsOf();
const pct = (v: number, d = 3): string => `${(v * 100).toFixed(d)}%`;

const modes: ModeToWrite[] = [];
for (const plan of PLANS) {
  const t0 = Date.now();
  const rng = mulberry32(plan.seed);
  const pick = mulberry32(plan.seed ^ 0x5bd1e995);
  const buckets = new Map<number, Bucket>();
  let sum = 0;
  let hits = 0;
  let features = 0;

  // ── 1. simulate ────────────────────────────────────────────────────────────
  for (let i = 0; i < plan.rounds; i++) {
    const state = rng.getState();
    const r = resolveRound(plan.name, reels, rng);
    sum += r.win10;
    if (r.win10 > 0) hits++;
    if (r.feature) features++;
    const key = bucketKey(r.win10, plan.step);
    let b = buckets.get(key);
    if (!b) {
      b = { from10: r.win10, count: 0, plain: { seen: 0, states: [], pays: [] }, feature: { seen: 0, states: [], pays: [] }, keep: key === DEAD ? plan.books.dead : RESERVOIR };
      buckets.set(key, b);
    }
    b.count++;
    if (r.win10 < b.from10) b.from10 = r.win10;
    // Reservoir sampling: every round of the kind has the same chance to be one of the kept.
    const kept = r.feature ? b.feature : b.plain;
    kept.seen++;
    if (kept.states.length < b.keep) {
      kept.states.push(state);
      kept.pays.push(r.win10);
    } else {
      const j = Math.floor(pick() * kept.seen);
      if (j < b.keep) {
        kept.states[j] = state;
        kept.pays[j] = r.win10;
      }
    }
  }
  const natural = sum / plan.rounds / plan.cost10;

  // ── 2. books per bucket ────────────────────────────────────────────────────
  // The paying buckets under `split` bets share one budget and those over it another, so the
  // rare large rounds, which are mostly free spins, get more books than their frequency alone gives.
  const rows: Row[] = [];
  // Free spins weight owed to the buckets still to come: a bucket whose share of free spins is
  // less than one book passes it on, so the whole table carries the simulated share.
  let owed = 0;
  const fill = (b: Bucket, books: number): void => {
    const n = Math.max(1, Math.min(books, b.plain.states.length + b.feature.states.length));
    const weight = b.count / n;
    let withFeature = Math.round((b.feature.seen + owed) / weight);
    withFeature = Math.max(0, n - b.plain.states.length, Math.min(withFeature, n, b.feature.states.length));
    owed += b.feature.seen - withFeature * weight;
    for (let k = 0; k < withFeature; k++) rows.push({ pay10: b.feature.pays[k]!, weight, state: b.feature.states[k]! });
    for (let k = 0; k < n - withFeature; k++) rows.push({ pay10: b.plain.pays[k]!, weight, state: b.plain.states[k]! });
  };
  const ordered = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
  const dead = buckets.get(DEAD);
  if (dead) fill(dead, plan.books.dead);
  for (const high of [false, true]) {
    const group = ordered.filter(([key, b]) => key !== DEAD && b.from10 >= plan.split * 10 === high);
    const budget = high ? plan.books.high : plan.books.low;
    const total = group.reduce((s, [, b]) => s + Math.sqrt(b.count), 0);
    for (const [, b] of group) fill(b, Math.round((budget * Math.sqrt(b.count)) / total));
  }
  rows.sort((a, b) => a.pay10 - b.pay10);

  // ── 3. pin the RTP ─────────────────────────────────────────────────────────
  const target = (TARGET_RTP / 100) * plan.cost10; // mean payout wanted, in tenths
  let sumW = 0;
  let sumWP = 0;
  let zeroW = 0;
  for (const r of rows) {
    sumW += r.weight;
    sumWP += r.weight * r.pay10;
    if (r.pay10 === 0) zeroW += r.weight;
  }
  const sampled = sumWP / sumW / plan.cost10;
  let pinned: string;
  if (zeroW / sumW > 0.2) {
    // The base game: the rounds that pay nothing take the difference.
    const scale = (sumWP / target - (sumW - zeroW)) / zeroW;
    if (!(scale > 0)) throw new Error(`${plan.name}: the paying rounds alone return less than ${TARGET_RTP}%`);
    for (const r of rows) if (r.pay10 === 0) r.weight *= scale;
    pinned = `dead rounds x${scale.toFixed(4)}`;
  } else {
    // A bought round has almost no dead rounds: tilt the rounds under the mean against those over it.
    let loW = 0, loWP = 0, hiW = 0, hiWP = 0;
    for (const r of rows) {
      if (r.pay10 < target) { loW += r.weight; loWP += r.weight * r.pay10; }
      else { hiW += r.weight; hiWP += r.weight * r.pay10; }
    }
    // Scale the high side by k so the mean lands on the target: (loWP + k hiWP) / (loW + k hiW) = target.
    const k = (target * loW - loWP) / (hiWP - target * hiW);
    if (!(k > 0)) throw new Error(`${plan.name}: cannot reach ${TARGET_RTP}% by tilting`);
    for (const r of rows) if (r.pay10 >= target) r.weight *= k;
    pinned = `rounds at or over the mean x${k.toFixed(4)}`;
  }
  const weights = rows.map((r) => Math.max(1, Math.round(r.weight * RES)));
  if (zeroW / sumW > 0.2) {
    // Rounding moved the mean a hair: the dead rounds' shared weight takes it back, to the unit.
    let pos = 0, posP = 0, zeros = 0;
    rows.forEach((r, i) => { if (r.pay10 === 0) zeros++; else { pos += weights[i]!; posP += weights[i]! * r.pay10; } });
    const w0 = Math.max(1, Math.round((posP / target - pos) / zeros));
    rows.forEach((r, i) => { if (r.pay10 === 0) weights[i] = w0; });
  }

  const featureRate = features / plan.rounds;
  console.log(
    `[math] ${plan.name}: ${plan.rounds.toLocaleString('en-US')} rounds in ${((Date.now() - t0) / 1000).toFixed(0)} s, simulated RTP ${pct(natural)}, hit ${pct(hits / plan.rounds, 1)}` +
      (plan.name === 'base' ? `, free spins 1 in ${(1 / featureRate).toFixed(0)}` : '') +
      `\n[math] ${plan.name}: ${buckets.size} buckets → ${rows.length} books, their RTP ${pct(sampled)} before the pin (${pinned})`,
  );

  // ── 4. the books, replayed from their states as the writer asks for them ───
  const name = plan.name;
  const replay = mulberry32(0);
  function* books(): Generator<string> {
    for (let id = 0; id < rows.length; id++) {
      const row = rows[id]!;
      replay.setState(row.state);
      const r = resolveRound(name, reels, replay, true);
      if (r.win10 !== row.pay10) throw new Error(`${name}: row ${id} replayed to ${r.win10 / 10}x, expected ${row.pay10 / 10}x`);
      const line = JSON.stringify({ id, payoutMultiplier: row.pay10 * (BET_CREDIT / 10), events: r.events });
      if (Buffer.byteLength(line) > MAX_LINE) throw new Error(`${name}: row ${id} is ${Buffer.byteLength(line)} bytes, over the ${MAX_LINE} a book line may be`);
      yield line;
    }
  }
  modes.push({
    name: plan.name,
    cost: (plan.cost10 * BET_CREDIT) / 10,
    type: plan.type,
    volatility: plan.volatility,
    rtp: TARGET_RTP,
    rows: rows.map((r, id) => ({ id, weight: weights[id]!, multiplier: r.pay10 * (BET_CREDIT / 10) })),
    books: books(),
  });
}

const { modes: written } = await writeArtifact(outDir, { betCredit: BET_CREDIT, config: CLIENT_CONFIG, modes });
for (const m of written) console.log(`[math] wrote ${m.name}: ${m.rows} rows, declared RTP ${m.rtp}`);

let bytes = 0;
for (const f of await readdir(outDir)) {
  const size = (await stat(join(outDir, f))).size;
  bytes += size;
  console.log(`[math]   ${f.padEnd(32)} ${(size / 1024).toFixed(0).padStart(6)} KiB`);
}
console.log(`[math]   ${'total'.padEnd(32)} ${(bytes / 1024).toFixed(0).padStart(6)} KiB (${(bytes / 1e6).toFixed(2)} MB of ${(MAX_BYTES / 1e6).toFixed(1)})`);

const report = await validateDir(outDir);
for (const m of report.modes)
  console.log(`[math] ${m.name}: RTP ${m.actualRtpExact.toFixed(4)} (declared ${m.declaredRtp}) hit ${(m.hitRate * 100).toFixed(1)}% max ${m.maxWinX}x of ${WIN_CAP}x ${m.passed ? 'PASS' : 'FAIL'}`);
for (const i of report.issues) console.log(`[math] ${i.level}: ${i.message}`);
if (!report.ok) {
  console.error('[math] the generated set FAILS validation');
  process.exit(1);
}
if (bytes > MAX_BYTES) {
  console.error(`[math] the set is ${(bytes / 1e6).toFixed(2)} MB, over the ${(MAX_BYTES / 1e6).toFixed(1)} MB budget: lower the book counts`);
  process.exit(1);
}
console.log(`[math] ${outDir} is a valid Artube upload set.`);
