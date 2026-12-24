# The math analyzer

One command on a math folder says whether the game is sound, what it will feel like and what to
change. You do not need to be a mathematician to read it: every number explains itself where it
is shown. artubeplate is a community kit; this is not an official Artube tool.

```bash
npx artubeplate math analyze math
```

```
Math analysis: Whisker Pharaoh (3 modes, 850 books, seed 1, 10,000 sessions)

▲ Valid, needs work  The RTP is 96.2% in all 3 modes and the sums add up. 11 things to fix. 6 of 10 coverage lines pass.
  base      High volatility, frequent hits and few real wins, the feature carries the game, a swingy feature, short sessions.
  buyfs     The feature for 100×, explosive, 9.3% of the purchases pay their price back.
  luckybet  High volatility, frequent hits and few real wins, the feature carries the game, a swingy feature, short sessions.

What to fix (first 3 of 11)
  1 ▲ `math validate` warns: base, buyfs, luckybet: Payouts move in steps of 5 credits (0.05x the bet) ...
      feels: Legal, and worth a second look before the upload.
      change: Decide each warning of `artubeplate math validate` before the upload: correct it, or have a named person accept it.
  2 ▲ Too few books to trust the step by step numbers: base has 284, buyfs has 271 and luckybet has 295. ...
  3 ▲ Money from the feature is 67.8% in base and 75% in luckybet. Above 60%. [base, luckybet]
      feels: A flat base game, then everything at once.
      change: Move RTP between the base game pays and the feature ... Then correct the total RTP.
  8 more in the report (--verbose lists them here).

Headline numbers
                          base                   buyfs                 luckybet               healthy
  RTP                     96.2% ✓                96.2% ✓               96.2% ✓                declared, within 0.1
  Money from the feature  67.8% ▲                94.7%                 75% ▲                  25% to 60%
  Hit rate                42.1% ✓                100%                  42% ✓                  20% to 50%
  Real win rate           5.9% ▲                 9.3% ▲                3.8% ▲                 10% or more (buy 20%)
  Volatility              17.8 (High) ✓          2.5                   16.8 (High) ✓          the declared class
  Top win                 2,759× at 1 in 376k ▲  4,965× at 1 in 68k ✓  2,448× at 1 in 486k ▲  under the cap, tail at most 50%
  Feature frequency       1 in 161 ✓             every round           1 in 142 ▲             1 in 80 to 1 in 250
  Typical feature         39.9× ▲                36.1× ✓               53.6× ✓                median 35% of mean, duds under 25%
  Sessions that last      16.3% ▲                n/a                   13.4% ▲                25% or more

Coverage  6 pass, 4 warn, 0 fail
  ▲ Passes the Hub upload checks (warn): No error, 1 warning from `math validate`. ...
  ▲ Max win reached and verified (warn): No book pays the stated cap of 5,000×. The largest payout is 4,965× in "buyfs" (1 in 67,943 rounds).
  ▲ Every mode worth its price (warn): One feature costs 177.5 bets in "luckybet" and 161.1 in "base": the dearer round buys no cheaper feature.
  ▲ Enough books to trust the step by step numbers (warn): base has 284 books, buyfs has 271 books, luckybet has 295 books ...

Report  math-analysis/report.html
```

That is the showcase math of the template (shortened where a line ends in `...`; under each number
the terminal also prints one line on what it means). The same content, with every explanation and
the details behind each number, is in `math-analysis/report.html`: one static file, no network.
The command also writes `report.json`. It never writes into the math folder.

## 1. Read it in this order

| Part | What it answers | What to do |
|---|---|---|
| **Verdict** | Is the math sound? | `Not sound`: the math or the data is wrong, correct the errors first. `Valid, needs work`: it can ship as data, and there are things a player will feel. `Sound`: nothing to fix. `Sound, as far as it was analysed`: nothing to fix, and a coverage line was skipped. |
| **What to fix** | What should I change, and in which order? | Take the first one. Errors come first, then data too thin to trust, then the headline numbers in their order. Each fix says what the player feels and which lever to move. |
| **Headline numbers** | What does the game feel like? | Nine numbers for each bet mode. `✓` in its healthy range, `▲` outside it, `✕` wrong, no mark where the number does not apply to that kind of mode. |
| **Coverage** | Was the math analysed completely? | Ten lines the tool fills in by itself. Lines that pass are folded. |
| **Details** | Why is that number what it is? | Folded. Open the block a headline number links to. |

One line under the verdict describes each mode in words taken from its numbers.

## 2. The nine headline numbers

Each is shown with these four lines in the report (`--verbose` prints them in the terminal).
The healthy ranges are this tool's own, for a slot with one main feature. A game that is meant
to sit outside one sets its own range (section 4), and then that range is the one it is judged by.

| Number | Means | Healthy, and why | When it is off, the player feels | Lever |
|---|---|---|---|---|
| **RTP** | The share of all money bet that the game pays back in the long run, exact from the weights. | Within 0.1 points of the declared RTP. The Hub rejects a set more than 0.5 points off, and every mode should pay the same share. | Nothing in one session. Over months, shorter sessions for everyone. A mode that pays less than the others is a trap. | The weights: scale the paying books against the dead ones. |
| **Money from the feature** | The part of the RTP paid inside the feature. | 25% to 60%. Under 25% the feature is decoration. Over 60% the base game only exists to wait in. | Too high: long flat stretches, then everything at once. Too low: the feature arrives and changes nothing. | Move RTP between the base pays and the feature, then correct the total. |
| **Hit rate** | The share of rounds that pay anything at all. | 20% to 50% for a paid spin. Lines games sit low, ways and cluster games high. | Too low: rows of dead spins. Too high: constant small wins that mean nothing. | The low pays and how often low symbols connect. |
| **Real win rate** | The share of rounds that pay at least their price. A hit below the price is a loss with a win animation. | 10% or more of spins. For a bought feature, 20% or more of the purchases. | The balance only goes down between features. For a buy: nearly every purchase loses. | Raise the smallest pays to one bet or remove them. Give a bought feature a floor. |
| **Volatility** | The standard deviation of one round, in bets. | The class it measures as is the class the manifest declares: under 3 Very Low, 3 to 5 Low, 5 to 10 Medium, 10 to 20 High, 20 and more Very High. | Higher than declared: players who chose a calm game go broke fast. Lower: players who came for big wins find none. | The size and the weight of the rare big wins, or the declared class. |
| **Top win** | The largest payout and how often it comes, and the share of the RTP in wins of 100× and more. | At or under the stated cap, not rarer than 1 in 50 million rounds, and the tail holds at most half of the RTP. | The advertised win is a number nobody meets, and everyone else plays a much poorer game. | The weights of the top books, or the cap in the config and the books together. |
| **Feature frequency** | How many paid rounds it takes, on average, to start the feature. | 1 in 80 to 1 in 250. A dearer bet must make one feature cheaper than the base game does. | Too rare: most sessions end before the feature is seen. Too frequent: it stops being an event. | Scatter counts on the reel strips, or the trigger weights. |
| **Typical feature** | The median feature win: half of the features pay less. | The median is at least 35% of the mean, and at most 25% of the features pay under 10×. A buy: the median purchase returns at least 30% of its price. | The feature arrives and pays almost nothing, most of the time. The mean says it is fine; the player meets the median. | More free spins with a slower multiplier, a minimum feature win. |
| **Sessions that last** | The share of simulated players who still have money when the session clock ends (100 bets, 30 minutes). | 25% or more. | The money is gone in minutes, and many players never see the feature. | Volatility and the real win rate. |

Why these nine: together they answer whether the math pays what it says (RTP), where the money
comes from (money from the feature), how often anything happens (hit rate, real win rate), how
swingy it is (volatility), how big and how rare the top is (top win), whether the feature is
reachable and worth its price (feature frequency, typical feature), and how a session goes
(sessions that last). Everything else the analyzer measures explains one of them.

## 3. The coverage checklist

"Analyse the math completely" is this list. Each line is `pass`, `warn`, `fail` or skipped, with
one line of reason.

| Line | Passes when |
|---|---|
| Passes the Hub upload checks | `artubeplate math validate` has no error and no warning. The command runs it for you. |
| Every mode analysed | Every mode of the manifest was analysed and has books. |
| The RTP adds up | Each mode is within 0.5 points of its declared RTP, and base game + feature = total. |
| Lookup tables and books agree | In every book the events add up to the payout of its row. |
| Every feature seen | Every mode has enough books with the feature (30 or more) to describe it. |
| Max win reached and verified | A book pays the stated cap, and no book pays more. |
| Every mode worth its price | Every mode returns within 0.5 points of the base game, and a dearer bet makes a feature cheaper. |
| Enough books to trust the step by step numbers | Small groups of alike books carry under 10% of what the round details rest on. |
| Sessions simulated | Every mode with readable events has its sessions. |
| The analyzer's own sums hold | The identities the calculation must satisfy all pass. A failure here is an error of the tool or the data, never of taste. |

A few hundred books give exact payout numbers (RTP, hit rate, volatility, top win) and a sketch
of everything else. The line on trust says so, and the fix is more books.

## 4. Going deeper

- **The details.** In the report each mode has seven folded blocks: Payout (win sizes and the
  tail), Feature (the wait, the size, the teases), The round step by step (what the player can
  still hope for at each step, which mechanic does the work), Sessions (how long the money
  lasts), Rounds to read (kinds of round and the odd books to open by hand), Checks of the
  calculation, and Baseline. Six charts, each titled with the question it answers.
- **Your own ranges.** `--targets targets.json` with `{ "base.hitRate": { "min": 0.15, "max": 0.3 } }`.
  A key is `<id>` or `<mode>.<id>`, shares are 0 to 1. Ids of the nine: `rtp`, `featureShare`,
  `hitRate`, `realWinRate`, `volatility`, `tail100` and `maxWinProbability` (top win),
  `triggerRate`, `dudRate` and `meanToMedian` (typical feature), `lasting`. Any other id of
  `HEADLINE` (`lossPerMinute`, `blankTeaseRate`, ...) becomes a warning of its own.
- **What changed since the last version.** `--baseline ../v1/math`, or a saved `report.json`
  (version 2 or 3). Each mode gets a table of the numbers before and after.
- **A game with its own events.** The default reader knows the template's events (`reveal`,
  `winInfo`, `scatterWin`, `featureStart`, `freeSpinTrigger`) and `cascade`, `tumble`,
  `holdSpin`, `collect`, `pick`, `wheel`. Name anything else in `--reader reader.json`:
  `{ "stepEvents": { "respin": { "label": "Respin", "mechanic": "holdAndWin", "fact": "left", "money": "win" } } }`.
  Other keys: `scatter`, `triggerCount`, `scatterReels`, `featureEvent`, `featureState`. A game
  the options cannot describe passes its own reader to the library (`defineBookReader`).
- **Other flags.** `--mode <name>` (repeatable), `--sessions <n>` (0 skips them), `--seed <n>`
  (same seed, same report), `--verbose`, `--json`, `--no-html`, `--no-validate`,
  `--fail-on error|warn` for CI, `--feel limits.json` for the limits of the smaller findings on
  the round. How to design by feel: [guides/FEEL.md](guides/FEEL.md). The whole loop from an
  idea to an upload: [guides/MATH_WORKFLOW.md](guides/MATH_WORKFLOW.md).

As a library (no DOM, no Node API: it runs in a browser, a worker or Node):

```ts
import { analyzeMath, renderReportHtml, renderSummary } from '@artubeplate/core/analyze';
import { loadArtifactDir } from '@artubeplate/core/node';

const report = await analyzeMath(await loadArtifactDir('math'), { sessions: 10_000 });
report.overview.verdict;   // { status, title, summary, profile }
report.overview.fixes;     // what to fix, in order
report.overview.core;      // the nine numbers: label, question, means, healthy, feels, lever, values
report.overview.coverage;  // the ten lines: id, label, status, reason
console.log(renderSummary(report));
```

## 5. What it does not measure

Emotion, art, sound and pacing of the animation: the report measures the math. Sessions are a
model (one stake, one bankroll, a fixed clock), not player data. The feel of a round depends on
how the books are read: with the wrong reader the round details are wrong and the payout numbers
are still exact. The method behind the round details is the Ludomancy series
(schmooky.dev/blog/ludomancy); its reference values belong to its one test game and are never
targets.

## 6. Coming from version 3

- The report opens with a verdict, a short fix list and nine headline numbers instead of 42
  metrics and 54 finding cards. Nothing measured was removed from `report.json`.
- Findings that only restated a number are gone (`ldw`, `dry-spell`, `feature-wait`, `refund`,
  `tease-budget`, `blank-teases`, `tease-chance`, `thrill-per-minute`, `loss-per-minute`,
  `peak-end`, `no-feature-sessions`). The numbers are in the details. `no-events` is now a
  warning; `dead-time` and `mode-efficiency` are notes.
- New: the command runs `math validate` first (`--no-validate` skips it), `report.overview`,
  report version 3. A version 2 report still works as a baseline.
- `ONE_PAGE` is deprecated: use `CORE_IDS` and `coreNumbers`.
