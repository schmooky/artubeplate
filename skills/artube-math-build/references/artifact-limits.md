# Limits of an Artube math set, with the validator's codes

Sources: `docs/MATH_CONTRACT.md` section 1, `packages/core/src/math/`. `npx artubeplate math
validate math` checks them all; `--json` prints `{ ok, manifest, modes[], issues[] }`, each issue
`{ level, code, message, mode?, file?, line? }`. An `error`: the Hub rejects the set. A `warn`:
legal, needs a decision.

## The folder

| Rule | Code |
|---|---|
| `index.json` present, plain JSON, at most 4 MiB | `manifest-missing`, `manifest-json`, `manifest-too-large` |
| `settings.betCredit` integer ≥ 1; 1 to 50 `gameModes` of `{ name, cost, type, rtp, volatility }`; `modes[]` names both files of every mode | `manifest-shape` |
| Every named file exists; nothing else in the folder (no subfolder, `.DS_Store` or report) | `file-missing`, `file-extra` |
| Each weights and books file is exactly one zstd frame | `zstd-stream` |
| At most 10 GiB compressed, 50 GiB uncompressed | `set-too-large`, `set-too-large-raw` |

Mode fields: `name` matches `[A-Za-z0-9_]{1,32}` and is unique; `cost` an integer ≥ 1 in credits;
`type` `None`, `LuckyBet` or `Purchase`; `rtp` a percent strictly between 0 and 100; `volatility`
`Very High`, `High`, `Medium`, `Low` or `Very Low` (declared by hand, never checked against data).

## The weights table: `lookUpTable_<mode>_0.csv.zst`

| Rule | Code |
|---|---|
| Rows are `id,weight,multiplier`: ASCII digits, no header, no spaces | `weights-row` |
| No byte-order mark, no blank line, LF ends, a row ≤ 128 bytes | `weights-bom`, `weights-blank-line`, `weights-line-length` |
| No leading zeros | `weights-leading-zero` (warn) |
| `weight` ≥ 1: drop a zero-weight row from both files | `weights-zero` |
| Rows that share a multiplier share one weight | `weights-same-multiplier` |
| At most 10,000 distinct multipliers; not empty | `weights-distinct`, `weights-empty` |
| No value above 2^63 − 1 | `weights-overflow` (warn) |

`multiplier` is the payout in credits: at `betCredit` 100, `116` pays 1.16×. `id` is yours. Artube
has accepted different weights for one multiplier since November 2026; artubeplate keeps the
stricter rule, which the Hub also accepts. `math from-stake --equalize` repairs a set that breaks it.

## The books file: `books_<mode>.jsonl.zst`

| Rule | Code |
|---|---|
| One JSON object or array per line | `books-json`, `books-not-object` |
| No blank line; a line ≤ 96 KiB; depth ≤ 64 | `books-blank-line`, `books-line-length`, `books-depth` |
| Not empty; line N is row N, so the counts match | `books-empty`, `books-count` |
| An optional `payoutMultiplier` equals the row's multiplier | `books-payout-mismatch` |

The platform never parses a book, so it cannot check that the events pay the row:
`artube-math-books`, `scripts/check-books.mjs`. `--no-books-check` skips the books pass: never
before an upload.

## RTP

`computed RTP = Σ(weight × multiplier) ÷ Σ weight ÷ cost × 100`, against the mode's `cost`.

| Rule | Code |
|---|---|
| Declared and computed, both rounded to 2 decimals, within 0.50 points | `rtp-mismatch` (error) |
| More than 0.1 point apart | `rtp-drift` (warn: players read the declared figure) |

## The payout step

The step of a mode is the greatest common divisor of its non-zero payouts.

| Step, × the base bet | Result |
|---|---|
| 0.10 or a multiple | fine at Bet Factor 1.0 |
| 0.05, 0.04, 0.02 | `payout-step` warn: ask Artube for Bet Factor 2.0, 2.5, 5.0 |
| 0.01 or finer | `payout-step` error |

The platform pays `floor(multiplier ÷ betCredit × bet)` to the cent on 14 bets from 0.10 to 100
EUR: a finer step costs the smallest bet 0.5 to 0.8 RTP points, and one payout off the grid sets
the step of the mode. On N lines a line pay `k` is `k ÷ N` × the bet (on 40 lines, multiples of 4).
Rounding a total to the grid breaks the book-pays-its-row rule unless the book's amounts move too.

`math stats` prints, per mode from the weights only: price, RTP declared and computed, rows,
distinct multipliers, hit rate, max win and odds, payout step, odds of 10×, 100×, 1000×. `--json`
adds `stdDev`, `actualRtpExact`, `maxWinProbability`, file sizes.
