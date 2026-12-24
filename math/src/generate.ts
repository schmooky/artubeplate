// The showcase's math → an Artube upload set. Per mode: Monte-Carlo simulate → bucket rounds by
// payout → keep a sample of books for each bucket (weight = how often the bucket came up, shared
// by its books) → pin the weighted RTP to TARGET_RTP → write index.json +
// lookUpTable_<mode>_0.csv.zst + books_<mode>.jsonl.zst into the template's math/ folder, then
// validate it with the same checks the Hub runs and the rows of Artube's TRC.
//
// Bucketing by payout is what makes the set Artube-legal by construction: two rows with the
// same multiplier are always in the same bucket and on the same side of the pin, so "rows
// sharing a multiplier share a weight" can never be broken.
//
// The game is balanced BEFORE the pin: each mode's natural RTP is close to the target
// (`pnpm --filter artubeplate-math calibrate` prints them), so the pin moves the weights of the
// base game and the ante by about 1%, and trims the bought feature, which is worth 103 bets for
// its price of 100, by 16%. A pin that has to halve an RTP does it by piling weight on dead
// rounds, and that distorts every other number of the game: the feature becomes rarer than its
// reels say, and an ante bet stops being worth its price. The generator refuses such a pin.
//
// A bucket keeps several books, in proportion to how often it comes up, and at least MIN_KEEP,
// so a rare big win is not one book. The player of the demo sees thousands of different dead
// spins instead of one, and `math analyze` has more than one book behind each step.
//
//   pnpm math:generate                           # N=200k per mode, RTP 96.20
//   ROUNDS=500000 BOOKS=2 TARGET_RTP=0.962 pnpm math:generate   # BOOKS=2: twice the books

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeArtifact, validateDir, type ModeToWrite } from '@artubeplate/core/node';
import { volatilityClass } from '@artubeplate/core/analyze';
import { mulberry32, WIN_CAP } from './game';
import { resolveRound, type Mode } from './resolve';
import { CLIENT_CONFIG } from './clientConfig';

const BET_CREDIT = 100; // credits per base bet → multiplier = win × 100; every win is a multiple of 0.10×
const N = Number(process.env.ROUNDS ?? 200_000);
const TARGET_RTP = Number(process.env.TARGET_RTP ?? 0.962);
/** Scales the number of books each mode keeps (`books` below). */
const BOOKS = Number(process.env.BOOKS ?? 1);
/** Every payout bucket keeps at least this many books (when it came up that often). */
const MIN_KEEP = Number(process.env.MIN_KEEP ?? 3);
/** The pin may move the weights of one side by at most this factor: more means the game itself is off. */
const MAX_PIN = 1.25;

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../../packages/create-artubeplate/template/math');

// `books`: about how many books the mode keeps, shared out by how often a payout comes up. A
// round with no feature is a few dozen bytes in the compressed file and a feature round about
// 500, so the base game and the ante keep many books cheaply and the bought feature keeps fewer.
// `volatility`: stated for the purchase; for the others the class of the weights is declared.
const MODES: Array<{ name: Mode; costX: number; type: 'None' | 'LuckyBet' | 'Purchase'; books: number; volatility?: ModeToWrite['volatility'] }> = [
  { name: 'base', costX: 1, type: 'None', books: 3000 },
  { name: 'buyfs', costX: 100, type: 'Purchase', books: 600, volatility: 'Very High' },
  { name: 'luckybet', costX: 1.25, type: 'LuckyBet', books: 3000 },
];

// Snap a payout to ~2 significant figures so nearby-value rounds share one bucket (the book's
// own exact payout + events stay consistent; the pin re-nails RTP).
// A round that pays the max win has a bucket of its own: the cap is a number the rules state,
// and a book must pay exactly that.
const CAP = WIN_CAP * BET_CREDIT;
const snap = (p: number): number => {
  if (p <= 0) return 0;
  if (p >= CAP) return CAP;
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(p)) - 1);
  return Math.min(CAP - 1, Math.round(p / mag) * mag);
};

interface Kept { payout: number; events: unknown[] }
interface Bucket { count: number; books: Kept[] }

const modes: ModeToWrite[] = [];
let capBooks = 0;
for (const { name, costX, type, books, volatility } of MODES) {
  const cost = Math.round(costX * BET_CREDIT);
  const rng = mulberry32(0x9e3779b9 ^ name.length ^ (name.charCodeAt(0) << 8));
  const buckets = new Map<number, Bucket>();
  let natural = 0;
  for (let i = 0; i < N; i++) {
    const r = resolveRound(name, rng);
    const p = r.payoutMultiplier; // credits at betCredit 100, capped at WIN_CAP × 100
    natural += p;
    const k = snap(p);
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = { count: 0, books: [] }));
    b.count++;
    // Keep a book each time the bucket has earned one more: its share of the mode's books, and never fewer than MIN_KEEP.
    if (b.books.length < Math.max(MIN_KEEP, (BOOKS * books * b.count) / N)) b.books.push({ payout: p, events: r.events });
  }
  // One row for each kept book: the books of a bucket share its count.
  const rows = [...buckets.values()].flatMap((b) => b.books.map((book) => ({ payout: book.payout, count: b.count / b.books.length, events: book.events }))).sort((a, b) => a.payout - b.payout);

  // PIN the weighted RTP by scaling the weight of below-target books (dilute) or above-target
  // books (boost), proportionally across each group (keeps variety). A bought feature has no
  // losing rounds, so it trims via its low-pay books instead.
  const targetMean = TARGET_RTP * cost; // credits per weighted row
  let tW = 0, tWP = 0, loW = 0, loWP = 0, hiW = 0, hiWP = 0;
  for (const r of rows) {
    tW += r.count;
    tWP += r.count * r.payout;
    if (r.payout < targetMean) { loW += r.count; loWP += r.count * r.payout; }
    else if (r.payout > targetMean) { hiW += r.count; hiWP += r.count * r.payout; }
  }
  const mean = tWP / tW;
  let loScale = 1, hiScale = 1;
  if (mean > targetMean && loW > 0) loScale = 1 + (tWP - targetMean * tW) / (targetMean - loWP / loW) / loW;
  else if (mean < targetMean && hiW > 0) hiScale = 1 + (targetMean * tW - tWP) / (hiWP / hiW - targetMean) / hiW;
  const pin = Math.max(loScale, hiScale);
  if (pin > MAX_PIN && !process.env.ALLOW_PIN)
    throw new Error(`[math] ${name}: the natural RTP is ${((natural / N / cost) * 100).toFixed(1)}%, and the pin would scale one side of the weights by ${pin.toFixed(2)}. Balance the game first (pnpm --filter artubeplate-math calibrate), or set ALLOW_PIN=1.`);
  // Weights are integers: scale everything up first so the pin survives the rounding. The scale
  // is large because many rare books share one small weight: rounded at 1 in 1,000 they would all
  // round the same way, and a pin of a few parts in 10,000 would be lost.
  const RES = 1_000_000;
  const weightOf = (r: (typeof rows)[number]): number =>
    Math.max(1, Math.round(r.count * RES * (r.payout < targetMean ? loScale : r.payout > targetMean ? hiScale : 1)));
  const weights = rows.map(weightOf);

  // The class `math analyze` gives the weights (SD of one round ÷ its price), so the declared
  // class cannot drift from the set.
  let sumW = 0, sumWP = 0, sumWP2 = 0;
  rows.forEach((r, i) => { sumW += weights[i]!; sumWP += weights[i]! * r.payout; sumWP2 += weights[i]! * r.payout * r.payout; });
  const sd = Math.sqrt(Math.max(0, sumWP2 / sumW - (sumWP / sumW) ** 2)) / cost;

  modes.push({
    name,
    cost,
    type,
    volatility: volatility ?? volatilityClass(sd),
    rows: rows.map((r, id) => ({ id, weight: weights[id]!, multiplier: r.payout })),
    books: rows.map((r, id) => ({ id, payoutMultiplier: r.payout, events: r.events })),
  });
  const atCap = buckets.get(CAP);
  capBooks += atCap?.books.length ?? 0;
  console.log(
    `[math] ${name}: ${N.toLocaleString()} rounds, natural RTP ${((natural / N / cost) * 100).toFixed(2)}%, pin ×${pin.toFixed(3)}, volatility ${sd.toFixed(1)} → ${buckets.size} payout buckets, ${rows.length} books (max ${(rows[rows.length - 1]!.payout / BET_CREDIT).toFixed(0)}× of ${WIN_CAP}×, ${atCap?.count ?? 0} rounds at the cap)`,
  );
}
if (!capBooks) console.warn(`[math] no book pays the max win of ${WIN_CAP}×: the rules would state a win the set cannot pay. Simulate more rounds (ROUNDS), or lower WIN_CAP in game.ts.`);

const { modes: written } = await writeArtifact(process.env.OUT ? resolve(process.env.OUT) : outDir, { betCredit: BET_CREDIT, config: CLIENT_CONFIG, modes });
for (const m of written) console.log(`[math] wrote ${m.name}: ${m.rows} rows, declared RTP ${m.rtp}`);

const report = await validateDir(process.env.OUT ? resolve(process.env.OUT) : outDir);
for (const m of report.modes)
  console.log(`[math] ${m.name}: RTP ${m.actualRtpExact.toFixed(3)} (declared ${m.declaredRtp}) hit ${(m.hitRate * 100).toFixed(1)}% max ${m.maxWinX}× ${m.passed ? 'PASS' : 'FAIL'}`);
for (const i of report.issues) console.log(`[math] ${i.level}: ${i.message}`);
for (const c of report.trc ?? []) console.log(`[math] TRC ${c.id} (row ${c.rows.join(', ')}): ${c.status}. ${c.reason}`);
if (!report.ok || report.trc?.some((c) => c.status === 'fail')) {
  console.error('[math] the generated set FAILS validation');
  process.exit(1);
}
console.log(`[math] ${process.env.OUT ? resolve(process.env.OUT) : outDir} is a valid Artube upload set.`);
