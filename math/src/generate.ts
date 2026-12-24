// Press Run's math → an Artube upload set in the template's math/ folder.
//
// Per mode, in one pass and in constant memory:
//   1. Simulate. Each round lands in a bucket by what it pays (and by whether free spins started),
//      and a bucket remembers a random few of its rounds: only the RNG state each began from.
//   2. Give every bucket a share of the mode's book budget, more to the buckets that come up more.
//      A row's weight is its bucket's count divided by the bucket's books, so the table keeps the
//      simulated distribution while the file holds many different boards for a common result.
//   3. Pin the weighted RTP to the declared figure: the dead rounds' weight in the base game, the
//      rounds under the mean against those over it in the bought round.
//   4. Replay each kept state with the recorder on and stream its book to disk.
// Then validate the folder with the checks the Hub runs.
//
//   pnpm --filter artubeplate-math generate
//   ROUNDS=6000000 BUYS=500000 pnpm --filter artubeplate-math generate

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
const MAX_BYTES = 2.5 * 1024 * 1024;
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
  /** Books for the rounds that pay nothing, that pay without free spins, and with free spins. */
  books: { dead: number; plain: number; feature: number };
}

const num = (name: string, fallback: number): number => (process.env[name] ? Number(process.env[name]) : fallback);
const PLANS: ModePlan[] = [
  { name: 'base', cost10: 10, type: 'None', volatility: 'High', rounds: num('ROUNDS', 4_000_000), seed: 0x9e3779b9, books: { dead: num('BOOKS_DEAD', 4000), plain: num('BOOKS_PLAIN', 3500), feature: num('BOOKS_FEATURE', 500) } },
  { name: 'buyfs', cost10: BUY_COST * 10, type: 'Purchase', volatility: 'Very High', rounds: num('BUYS', 300_000), seed: 0x51ed270b, books: { dead: 12, plain: 0, feature: num('BOOKS_BUY', 1200) } },
];

// A bucket: rounds of one kind that pay about the same. Small payouts get a bucket each (the
// step is finer than 0.10x there); larger ones share a bucket a few percent wide.
const STEP = { plain: 1.02, feature: 1.05 };
const RESERVOIR = 256;
interface Bucket {
  feature: boolean;
  count: number;
  /** RNG state and payout (tenths) of the rounds kept. */
  states: number[];
  pays: number[];
  keep: number;
}
const bucketKey = (win10: number, feature: boolean): number => {
  if (win10 === 0) return feature ? -2 : -1;
  if (win10 >= WIN_CAP10) return feature ? 1_999_999 : 999_999;
  return (feature ? 1_000_000 : 0) + Math.floor(Math.log(win10) / Math.log(feature ? STEP.feature : STEP.plain));
};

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
    const key = bucketKey(r.win10, r.feature);
    let b = buckets.get(key);
    if (!b) {
      const dead = r.win10 === 0 && !r.feature;
      b = { feature: r.feature, count: 0, states: [], pays: [], keep: dead ? plan.books.dead : RESERVOIR };
      buckets.set(key, b);
    }
    b.count++;
    if (b.states.length < b.keep) {
      b.states.push(state);
      b.pays.push(r.win10);
    } else {
      const j = Math.floor(pick() * b.count);
      if (j < b.keep) {
        b.states[j] = state;
        b.pays[j] = r.win10;
      }
    }
  }
  const natural = sum / plan.rounds / plan.cost10;

  // ── 2. books per bucket ────────────────────────────────────────────────────
  const rows: Row[] = [];
  for (const feature of [false, true]) {
    const group = [...buckets.entries()].filter(([key, b]) => b.feature === feature && !(key === -1));
    const budget = feature ? plan.books.feature : plan.books.plain;
    const total = group.reduce((s, [, b]) => s + Math.sqrt(b.count), 0);
    for (const [, b] of group) {
      const n = Math.max(1, Math.min(b.states.length, Math.round((budget * Math.sqrt(b.count)) / total)));
      for (let k = 0; k < n; k++) rows.push({ pay10: b.pays[k]!, weight: b.count / n, state: b.states[k]! });
    }
  }
  const dead = buckets.get(-1);
  if (dead) for (let k = 0; k < dead.states.length; k++) rows.push({ pay10: 0, weight: dead.count / dead.states.length, state: dead.states[k]! });
  rows.sort((a, b) => a.pay10 - b.pay10);

  // Rows that pay the same must weigh the same: each takes the mean of its group, which keeps
  // the payout distribution as it is.
  for (let i = 0; i < rows.length; ) {
    let j = i;
    let w = 0;
    while (j < rows.length && rows[j]!.pay10 === rows[i]!.pay10) w += rows[j++]!.weight;
    for (let k = i; k < j; k++) rows[k]!.weight = w / (j - i);
    i = j;
  }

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
console.log(`[math]   ${'total'.padEnd(32)} ${(bytes / 1024).toFixed(0).padStart(6)} KiB of ${(MAX_BYTES / 1024).toFixed(0)}`);

const report = await validateDir(outDir);
for (const m of report.modes)
  console.log(`[math] ${m.name}: RTP ${m.actualRtpExact.toFixed(4)} (declared ${m.declaredRtp}) hit ${(m.hitRate * 100).toFixed(1)}% max ${m.maxWinX}x of ${WIN_CAP}x ${m.passed ? 'PASS' : 'FAIL'}`);
for (const i of report.issues) console.log(`[math] ${i.level}: ${i.message}`);
if (!report.ok) {
  console.error('[math] the generated set FAILS validation');
  process.exit(1);
}
if (bytes > MAX_BYTES) {
  console.error(`[math] the set is ${(bytes / 1024 / 1024).toFixed(2)} MiB, over the ${(MAX_BYTES / 1024 / 1024).toFixed(1)} MiB budget: lower the book counts`);
  process.exit(1);
}
console.log(`[math] ${outDir} is a valid Artube upload set.`);
