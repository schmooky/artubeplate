# Writing the generator

Four parts: a round resolver, a simulation loop, a reduction from rounds to rows, the write.

- `writeArtifact(dir, { betCredit, config, modes, clean?, level? })` from `@artubeplate/core/node`
  writes `index.json` and two one-frame zstd files per mode. A mode is `{ name, cost, type?,
  volatility?, rtp?, rows, books }`: `rows` are integer `{ id, weight, multiplier }`, `books` one
  string or object per row in the same order. It declares the computed RTP unless you pass `rtp`
  (a percent: 96.2). It throws on a weight below 1 or unequal counts. `clean` defaults to true:
  the folder is deleted first.
- `validateDir(dir)` returns `{ ok, modes, issues }`. `mulberry32(seed)` from
  `@artubeplate/core/math` returns uniform numbers in `[0, 1)`.

## Skeleton

```js
// math-src/generate.mjs: node math-src/generate.mjs
import { writeArtifact, validateDir } from '@artubeplate/core/node';
import { mulberry32 } from '@artubeplate/core/math';
import { resolveRound } from './resolve.mjs';   // yours: (mode, rng) => { events, credits }
import { CLIENT_CONFIG } from './config.mjs';   // yours: settings.config from the same tables

const BET_CREDIT = 100;
const ROUNDS = Number(process.env.ROUNDS ?? 2_000_000);
const KEEP = 32;                 // books kept per payout
const RES = 1000;                // weight resolution
const MODES = [{ name: 'base', price: 1, type: 'None', volatility: 'High', rtp: 0.962, seed: 101 }];

const modes = [];
for (const m of MODES) {
  const rng = mulberry32(m.seed);
  const pick = mulberry32(m.seed ^ 0x5bd1e995);   // a separate stream for the reduction
  const groups = new Map();                       // credits -> { count, books[] }
  for (let i = 0; i < ROUNDS; i++) {
    const r = resolveRound(m.name, rng);
    let g = groups.get(r.credits);
    if (!g) groups.set(r.credits, (g = { count: 0, books: [] }));
    g.count++;
    // Reservoir sample: every round of this payout is kept with the same chance.
    if (g.books.length < KEEP) g.books.push(r.events);
    else { const j = Math.floor(pick() * g.count); if (j < KEEP) g.books[j] = r.events; }
  }
  const payouts = [...groups.keys()].sort((a, b) => a - b);
  const scale = pinRtp(payouts, groups, m.rtp * m.price * BET_CREDIT);
  const rows = [], books = [];
  for (const credits of payouts) {
    const g = groups.get(credits);
    // One weight for every row of this multiplier: the Hub requires it.
    const weight = Math.max(1, Math.round((g.count * RES * scale(credits)) / g.books.length));
    for (const events of g.books) {
      rows.push({ id: rows.length, weight, multiplier: credits });
      books.push({ id: books.length, payoutMultiplier: credits, events });
    }
  }
  modes.push({ name: m.name, cost: Math.round(m.price * BET_CREDIT), type: m.type, volatility: m.volatility, rows, books });
  console.log(`${m.name}: ${ROUNDS} rounds, seed ${m.seed}, ${payouts.length} payouts, ${rows.length} rows`);
}

await writeArtifact('math', { betCredit: BET_CREDIT, config: CLIENT_CONFIG, modes });
const report = await validateDir('math');
for (const i of report.issues) console.log(`${i.level} ${i.code}: ${i.message}`);
process.exitCode = report.ok ? 0 : 1;
```

## The round resolver

```js
// math-src/resolve.mjs
export function resolveRound(mode, rng) {
  const events = [];
  let win = 0;                       // × base bet, on the pay grid
  // 1. draw the board; push { type: 'reveal', gameType: 'base', board, wilds }
  // 2. evaluate; push { type: 'winInfo', wins: [...] }; add each win
  // 3. each further step the player sees: its own event (cascade, holdSpin, a free reveal),
  //    then its wins, with the state after the change (multiplier, respins left, coins)
  // 4. at every addition: if win >= MAX_WIN, write the last event so the events add up to
  //    MAX_WIN, set win = MAX_WIN and return
  return { events, credits: Math.round(win * 100) };
}
```

- Events in display order add up to the payout, × the base bet, on the grid of the payout step.
  Add in integer credits to avoid float drift. The cap ends the round.
- One resolver for all modes: a buy writes the same feature events as a trigger. Build
  `settings.config` from the same tables (paytable, paylines, wild rules, spin awards).

## Reducing rounds to rows

One book per payout (the showcase) keeps the payout distribution and loses event rates. K books
per payout, sampled uniformly (the skeleton), keeps event rates in expectation. The shipped showcase set has no book with a respin or a retrigger although its simulator makes
both. An event with share `q` of the rounds of a payout needs about `3 ÷ q` kept books: keep
hundreds to thousands for the zero payout (`KEEP` as a function of the payout). More than 10,000
distinct payouts fails `weights-distinct`: coarsen the pays.

## Pinning the RTP

The pin is a function of the multiplier only, so rows of one multiplier keep one weight.

```js
// credits -> factor: scales the payouts below the target mean (RTP too high) or above it (too low).
function pinRtp(payouts, groups, targetMean) {
  let W = 0, WP = 0, loW = 0, loWP = 0, hiW = 0, hiWP = 0;
  for (const p of payouts) {
    const n = groups.get(p).count;
    W += n; WP += n * p;
    if (p < targetMean) { loW += n; loWP += n * p; } else if (p > targetMean) { hiW += n; hiWP += n * p; }
  }
  let lo = 1, hi = 1;
  if (WP / W > targetMean && loW > 0) lo = 1 + (WP - targetMean * W) / (targetMean - loWP / loW) / loW;
  else if (WP / W < targetMean && hiW > 0) hi = 1 + (targetMean * W - WP) / (hiWP / hiW - targetMean) / hiW;
  return (p) => (p < targetMean ? lo : p > targetMean ? hi : 1);
}
```

One free parameter that moves everything: scaling low payouts adds dead and small rounds, scaling
high ones fattens the tail. Use it for the last fraction of a point; more than about 1 point away,
change the design (`artube-math-tune`). Several targets at once: one factor per payout band
(`artube-math-tune`, `references/linear-targets.md`). Read the RTP from the validator. After any
reweighting, belief and prospect numbers are stale: analyze again.

## The showcase generator

Monorepo `math/src/`: `game.ts`, `resolve.ts`, `generate.ts`, `clientConfig.ts`, `calibrate.ts`.
Not copied into a scaffolded game. Take: `writeArtifact` then `validateDir`, one `mulberry32` per
mode, config from its own tables, forced scatters for the buy. Leave: one book per payout bucket
(`snap` to two significant figures), clipping at the cap after the round, line pays on 40 lines
(a 0.05× step and a Bet Factor 2.0 warning). Cells are sampled from per-reel weights with no
strips: fine only when no mechanic needs strip order. `calibrate.ts` is a manual sweep, no search.

Hand-over per mode: rounds, seed, distinct payouts, rows, natural RTP before the pin, pin factor.
