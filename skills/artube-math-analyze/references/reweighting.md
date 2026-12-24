# Reweighting: move a number without changing a book

A target on a weighted average over books is one linear equation in the weights (Ludomancy Parts 1
and 2). The solver and the row-count method are this skill's own.

## A target as an equation

Book i has weight `wᵢ` and a value `fᵢ` read from the book. The metric is `Σ wᵢ fᵢ ÷ Σ wᵢ`. The
target τ holds when `Σ wᵢ × (fᵢ − τ) = 0`. `x` is the payout in stakes, `c` the price of the mode,
`μ = RTP × c` the mean payout.

| Target | `fᵢ` | τ |
|---|---|---|
| RTP | `x` | `RTP × c` |
| A rate: hit rate `x > 0`, real-win rate `x ≥ c`, rounds below the stake `0 < x < c`, a win tier `lo ≤ x < hi`, the max win `x = max`, trigger rate, tease rate, blank-tease rate (tease and `x < c`) | 1 when the condition holds, else 0 | The rate |
| A share of the RTP, with the RTP pinned: a tier, the tail at 100 times (`x ≥ 100c`), the feature | `x` when the condition holds, else 0 (for the feature: the feature win) | `share × μ` |
| Volatility σ in stakes of the mode, with the RTP pinned | `x²` | `σ²c² + μ²` |
| A conditional rate P(A given B): tease conversion (feature, tease), duds (feature win < 10, feature), bought features under the price (`x < c`, every round of the buy mode) | `1[A and B] − τ × 1[B]`, with τ the rate | 0 |

- Refund (feature win ≥ wait cost, given a feature) is linear only once the trigger rate and the base RTP are pinned: the wait cost is (1 − base RTP) ÷ trigger rate.
- A dry-spell limit becomes a real-win rate p: P(gap > k) = (1 − p)^(k+1). A 90th percentile of at most k spins needs p ≥ 1 − 0.1^(1/(k+1)). At most 14 spins needs 14.2% or more.
- Not linear: a median, a percentile of the payout, the mean-to-median ratio, tier entropy (set the tier shares), and every number that goes through belief, the prospect, the audit or a session. Reach those with a design change, or set linear proxies and measure (for tingle: the blank-tease rate and the tease conversion).

## The solver

Rows that share a multiplier share one weight, so a reweighting is a function of the payout. Give
one factor to each band of payouts (for example 0, above 0 and below 1, 1 to 5, 5 to 100, 100 and
more). Use more bands than targets: the solver changes the simulated frequencies as little as it can.

```js
// Least-change band factors for K linear targets.
// bands[b]   = { n: simulated rounds in the band, sums: [Σ f_k over those rounds, for each k] }
// targets[k] = τ_k
// Returns one factor per band (multiply every count in the band by it), or null.
export function bandFactors(bands, targets) {
  // A[k][b] = Σ over the band of (f_k − τ_k). The targets hold when A × s = 0.
  const A = targets.map((t, k) => bands.map((b) => b.sums[k] - t * b.n));
  // Smallest change from s = 1, each band weighed by its count:
  //   s = 1 − D⁻¹ Aᵀ (A D⁻¹ Aᵀ)⁻¹ A × 1,  D = diag(n_b)
  const M = A.map((ak) => A.map((aj) => ak.reduce((s, v, b) => s + (v * aj[b]) / bands[b].n, 0)));
  const r = A.map((ak) => ak.reduce((s, v) => s + v, 0));
  const y = solve(M, r);
  if (!y) return null;
  return bands.map((band, b) => 1 - A.reduce((s, ak, k) => s + ak[b] * y[k], 0) / band.n);
}

function solve(M, r) {                         // Gaussian elimination with pivoting
  const n = r.length, a = M.map((row, i) => [...row, r[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(a[i][c]) > Math.abs(a[p][c])) p = i;
    if (Math.abs(a[p][c]) < 1e-12) return null;  // the targets are dependent or the bands cannot separate them
    [a[c], a[p]] = [a[p], a[c]];
    for (let i = 0; i < n; i++) if (i !== c) { const f = a[i][c] / a[c][c]; for (let j = c; j <= n; j++) a[i][j] -= f * a[c][j]; }
  }
  return a.map((row, i) => row[n] / row[i]);
}
```

In the generator, accumulate `n` and the `sums` per band while simulating, call `bandFactors` and
multiply the count of each payout by its band's factor before rounding to integer weights. Check:

- Every factor is positive. A negative one means these bands cannot meet the targets.
- Every factor is between about 0.5 and 2. Outside that range, stop and change the game: the scaled-up rounds are the same few books drawn more often.
- A band edge sits where each target changes: 1 for the real-win rate, 100 for the tail at 100 times. `null` means two targets cannot be told apart: add an edge where they differ.
- Multiply by a resolution before rounding to integers. Read the RTP from `npx artubeplate math validate math`, never from your own arithmetic.

## Targets on events: the mix inside a payout

A feature round and a plain round that pay the same get the same weight. What you can change is
how many rows each kind of book has.

1. While simulating, group rounds by payout and by the classes that have targets (feature or not,
   tease or not). Keep a sample of books and the count for each group.
2. Solve the same linear system with one unknown per class and band.
3. For each payout choose a number of rows R. Give each group rows in proportion to its weight,
   filled by cycling through its kept books. Every row gets the weight of the payout ÷ R.
4. A larger R makes the rounding error smaller. `artubeplate math from-stake --equalize replicate`
   does the same for a converted set. A set with one book per payout has no mix to change.

## Limits and what comes after

- Reweighting cannot create a round that was not simulated, and cannot change what happens inside a book: the order of events, the number of steps, where the scatters land.
- It cannot move two numbers bound by a law apart: tease rate × conversion = trigger rate when every trigger passes through a tease.
- It changes how often every book is drawn, so the round details and the sessions change too. After the solve: write, validate, run the book check of `artube-math-build`, analyze again with `--baseline`, and read all nine headline numbers afresh.
