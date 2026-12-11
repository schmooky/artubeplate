# The math analyzer

`artubeplate math analyze` measures what a math set does to a player. `math validate` says whether
Artube Hub accepts the folder. `math analyze` says what is wrong with the game in it, what the
player feels because of it and which change to test.

The method is the Ludomancy series (https://schmooky.dev/blog/ludomancy). Every number is defined
in [guides/METRICS.md](guides/METRICS.md). The design rules the numbers test are in
[guides/FEEL.md](guides/FEEL.md).

| Level | Part of a mode in `report.json` | Reads | Gives |
|---|---|---|---|
| 0, payout | `payout` | the weights table | RTP, volatility, win tiers, wins below the price, dry spells |
| 1, events | `events` | the books | trigger rate, the feature's share, teases, duds, the wait |
| 2, belief | `belief` | the books, step by step | travel, letdown, delight, tingle, where the variance is released |
| Prospect | `prospect` | level 2, stage by stage | what the player can still expect at each stage, each chain link by link, each mechanic as a channel, how two mechanics pay together |
| Round audit | `audit` | level 2, for each book | the types of round (clusters), rules, far books |
| 3, sessions | `sessions` | a simulation on the table | how long the money lasts, the typical sessions (archetypes) |

The analyzer climbs as far as the folder allows, for each bet mode. A part is `null` when its
level was not reached. The same code is a library (`@artubeplate/core/analyze`, section 9).

## 1. The command

```bash
artubeplate math analyze <dir> [options]
```

| Option | Meaning |
|---|---|
| `<dir>` | The math folder: `index.json` and one weights and books pair for each mode. |
| `--out <dir>` | Where `report.html` and `report.json` go. Default: `<dir>-analysis`, next to the math folder (`math/` writes `math-analysis/`). A folder inside `<dir>` is refused: `math validate` rejects any extra entry in a math folder (`file-extra`), and that folder is what you upload to the Hub. |
| `--mode <name>` | Analyze this mode only. Repeatable. Default: all modes, in the order of `index.json`. |
| `--k <n>` | Types of round to look for. Default 10, limited to one type for each 5 books. |
| `--sessions <n>` | Sessions to simulate for each mode. Default 10,000. `0` skips level 3. |
| `--seed <n>` | Seed of every random draw. Default 1. The same seed and folder give the same report, byte for byte. |
| `--baseline <dir>` | The previous version: a math folder or a saved `report.json` (section 8). |
| `--targets <file.json>` | Your own limits on the numbers (section 6). |
| `--reader <file.json>` | A JSON file of reader options (section 7). |
| `--feel <file.json>` | Your own limits of the feel findings (section 4), for example `{ "deadSteps": 0.2 }`. Unknown keys and non-numbers are refused. |
| `--json` | Print the JSON report to stdout in place of the summary. |
| `--no-html` | Write `report.json` only. |
| `--verbose` | List the info findings in the summary. Without it the summary prints their count. |
| `--fail-on error\|warn` | Exit with code 1 when a finding of this severity or above exists. |

Exit codes: 0 when the analysis ran, 1 when a finding at or above `--fail-on` exists, 2 when the
input cannot be read (no such folder, an invalid `index.json`, a bad option).

The summary prints, for each mode: a header (price, books, level), the RTP line, the feature and
tease line, the belief line, `prospect:` (dead steps, hope time, dream time), `feature:` (feel
word, p10 to p90, top share), one `chain <name>:` line and one `mechanic <m>:` line each (role,
feel, time, money, news), the pairs that stack or trade, the audit and session lines, `tests: N
pass, M fail (ids)` and `note:` lines. Then the findings by severity (Errors, Warnings, To look
at; info findings only as a count unless `--verbose`), then the path of the report. Progress
lines go to stderr, and only once a run takes 1 second or more. Each finding is three lines; its
id is in `report.json`, not in the summary:

```
✕|▲|- <mode> <what is wrong, with the number>
      feels: <what the player feels or misses>
      change: <the change to test>
```

`--feel` or the library option `feel` sets the feel limits of section 4. The report records the limits it used in `settings.feel`.

`report.html` is one file with no external request: the findings, then the numbers of every mode
side by side, then each mode in detail. It follows the light or dark setting of the reader.

## 2. What the report holds

`report.json` holds `version` (2), `generator`, `title`, `betCredit`, `settings`, `modes[]`, `issues[]` and `limits[]`. Amounts are in
stakes (× the base bet). Price is what one round of the mode costs: 1 for the base game, 100 for
a bonus buy of 100×. Shares are weighted by the weights table.

### The prospect

The prospect describes the round from the player's seat. [guides/METRICS.md](guides/METRICS.md),
section 7, defines each field. [guides/FEEL.md](guides/FEEL.md) says how to design with it.

| Field | Holds |
|---|---|
| `stages[]` | One `StageProspect` for each step label ("Reel 3", "Result", "Free spin 2", "Cascade 4"), over the rounds that reach it: `reach`, `next`, `banked`, `hope`, `spread`, `blank`, `delivers`, `topShare`, `dream`, `ceiling`, `open`, `foresight`, `news`, `feel`, `remaining` (the mean share of the round's steps still to come), and the `chain`, `link` and `mechanic` it belongs to. |
| `chains[]` | One `ChainProspect` for each run of numbered stages (free spins, cascades, respins, picks): `rounds`, `meanLinks`, `medianLinks`, `p90Links`, `links[]` (`ChainLink`: `reach`, `next`, `hope`, `pays`, `news`, `lift`), `newsCentre`, `moneyCentre`, `lastLinkNews`, `trend`, `feel`. |
| `channels[]` | One `ChannelProspect` for each mechanic: its shares of the `time`, the `money` and the `news` (each adds up to 1 over the channels), `rounds`, `meanPays`, `spread`, `blank`, `topShare`, `role`, `feel`. `role`: `dead` when money and news are each under 2% and under the time share; else `pace` when money is under 2% and news 2% or more; else `floor` when money ≥ 1.5 × news; `ceiling` when news ≥ 1.5 × money; else `both`. |
| `pairs[]` | One `MechanicPair` for two mechanics in the same rounds: `together`, `correlation` (of the two payouts over the rounds with both; `null` under 30 such rounds), `varianceShare` (2 × Cov(a, b) over all rounds as a share of the variance of the payout), `verdict`: `stack` at a correlation of 0.3 or more, `trade` at −0.3 or less, else `add`. |
| `reveal[]` | One `RevealCurve` for "All rounds" and one for "Feature rounds": `points[]` (`stage`, `mechanic`, `share`, `released`), `effectiveSteps` (1 ÷ Σ share²) and `evenness` (`effectiveSteps` ÷ the stages that release anything: 1 is equal steps, near 0 is one jump). |
| `deadSteps` | Share of the stages played after the result was decided. |
| `hopeTime` | Share of the stages played with belief at 2 or more times its start value and the result still open. |
| `dreamTime` | Share of the stages played while a win of 100 times the price or more is still possible. |
| `dreamCloses` | In feature rounds: the part of the round that is over when that win stops being possible (median, 0 to 1). `null`: it never is, or always is. |
| `feature` | The feature as the player meets it: `p10`, `median` and `p90` of the feature win, `topShare`, `delivers`, `feel`. `null`: the mode has no feature. |

`feel` is one of four words, in this order. `decided`: nothing can change any more (no spread
left, or a stage open in under 5% of its visits). `explosive`: the best 10% take
`feel.explosiveTopShare` (default 0.6) or more of what is still to come, or 70% or more get
nothing. `reliable`: `feel.reliableDelivers` (default 0.6) or more get half the mean or more and
the best 10% take under 35%. `swingy`: anything else.

### The round audit and the sessions

The audit groups the books into types of round by 8 numbers and gives each type its share of the
rounds, the time, the money and the news ([guides/METRICS.md](guides/METRICS.md), section 12). A
type with low news ÷ time is marked "lacks engagement" (`dead-time`, section 4). The sum of these
types is the dead time. The names of the types are a heuristic over the members of a cluster:
read the numbers. Two types with the same name get their mean payout appended.

Rules are tests on one book. The audit says which types hold the failures.

| Rule | A book fails when |
|---|---|
| `ldw` | it pays above 0 and below the price |
| `blank-tease` | it has a tease and pays less than the price |
| `dud-feature` | its feature pays less than `dudThreshold` stakes |
| `belief-fall` | belief falls 50 stakes or more from its highest value |
| `feature-no-spins` | the feature starts and the book holds no free spin |
| `unexplained-payout` | its events do not add up to the payout of its row |
| `above-cap`, `at-cap` | it pays more than, or exactly, `settings.config.maxWin` |

Far books are the 0.1% of books farthest from the centre of their type (at least 1; 20 are listed
with the row to read). A far book is the rare round the game is built around, or an error.

A session is a bankroll, one stake and a clock (`bankroll`, `sessionMinutes` and `timing` in
section 9). It ends when the clock ends or when the bankroll cannot pay the next round. Each round
is drawn from the table by weight. The archetypes are the centres of a clustering of the 12
numbers of a session ([guides/METRICS.md](guides/METRICS.md), section 11).

## 3. The tests

| Id | Test | Kind |
|---|---|---|
| T1 | The price: mean payout ÷ price = the declared RTP (within 0.5 points, the Hub's rule) | exact |
| L7 | Real-win rate + rate of losses disguised as wins = hit rate | exact |
| L8 | Each column of the win tiers adds up to 100%; the tail at 100× is the sum of its tiers | exact |
| L12 | RTP of the base game + trigger rate × mean feature win = RTP | exact |
| T2 | Law 1: the mean news of each step is 0 | statistical |
| T3 | Law 2: the mean of the sum of the squared news = the variance of the payout | statistical |
| T4 | Law 3: in each round, travel ≥ \|payout − first belief\| | exact |
| L13 | No free delight: good news = bad news in the mean round | exact |
| L33 | Thrill per stake lost = thrill per minute ÷ loss per minute | exact |
| T6 | The shares of the rounds, the time, the money and the news each add up to 100% | exact |
| T7 | 90% or more of the feature rounds are in clusters where more than half of the rounds are feature rounds | structural |
| L38 | e-means J is not more than 10% above the J of Lloyd k-means on the same data | statistical |
| L39 | Not more than 1/m of the rounds are farther than √(m × J) from their centre | exact |
| T5 | The price of a session: mean result = −(1 − RTP) × price × mean number of rounds | statistical |
| L32 | Loss per minute two ways: from the sessions and from the formula | statistical |
| L34 | No session is longer than the clock plus one round; the survival curve never goes up | exact |

The report prints each test with its residual and a pass or fail. A failed T1 is an error of the
math. Any other failed exact test is an error of the calculation: report it. T2 and T3 say whether
to trust belief and the prospect: when they fail, a group of books is too small or a fact is missing.

## 4. The findings

A finding is `{ id, severity, mode, metric, value, expected?, message, knob, feel?, where? }`.
`message` says what is wrong, with the number. `feel` says what the player feels or misses.
`knob` is the change to test. `where` is `{ kind, name }`, the one part of the game the finding is
about, with `kind` one of `stage`, `chain`, `mechanic`, `pair`, `cluster`, `tier`, `archetype`,
`step`. `expected` is the limit, your target, or the value of the series' test game (a reference,
never a norm). An `error` means the math or the data is wrong: fix it first. A `warn` means a test
fails, a limit is crossed or a target of yours is missed. An `info` is a number to read against
your brief.

This file states each limit once: in this table, in the tests of section 3 or with the two
feel-word options of section 2. A row with several ids lists their conditions in the same order.
The last column is a key of `AnalyzeOptions`; `feel.*` keys default to `FEEL_LIMITS`. The feeling
and the change for each id: `skills/artube-math-analyze/references/issues-to-fixes.md`.

| Id | Severity | Fires when | Option |
|---|---|---|---|
| `rtp-declared` | error | Test T1 fails. | |
| `payout-above-cap` | error | A book pays more than `settings.config.maxWin`. | |
| `check-T4`, `check-T6`, `check-L13`, `check-L34`, `check-L39` | error | The exact test of that id fails. | |
| `unreadable-books`, `unexplained-payout`, `feature-no-spins` | warn | Some books have no readable events (each counts as a round with one step), or events that do not add up to their row, or a feature with no free spin. | `reader` |
| `law-1`, `law-2` | warn | Test T2 or T3 fails. | `lawTolerance` |
| `small-groups` | warn | More than 10% of the news comes from belief groups that are too small. | `minGroupBooks` |
| `length-elasticity` | warn | The length elasticity is 2 or more. | |
| `tingle` | warn with blank teases, else info | Tingle is below 1. | |
| `mode-efficiency` | warn | A mode gives less travel for each stake lost than the base mode. | |
| `dead-time` | warn | A type of round has news ÷ time below 0.5. | |
| `feature-clusters`, `lloyd-gap` | warn | Test T7 or L38 fails. | `k`, `cluster` |
| `session-price`, `loss-two-ways` | warn | Test T5 or L32 fails. | `timing` |
| `target-<metric>` | warn | A number is outside a limit you set. | `targets` |
| `no-events` | info | No book of the mode has events the reader understands. Level 0 only. | `reader` |
| `small-set` | info | The mode has fewer than 10,000 books. | |
| `payout-at-cap` | info | Some books pay exactly the cap. | |
| `ldw`, `buy-below-price` | info | Some rounds pay above 0 and below the price. The second id is for a mode where every round starts the feature and the price is above 1. | |
| `tier-entropy` | info | One win tier pays 90% or more of the RTP. | `tiers` |
| `tease-budget` | info | Tease rate × conversion differs from the feature rate by more than 1%. | |
| `dud-rate`, `feature-skew` | info | Some features pay less than the dud threshold. The mean feature win is above the median. | `dudThreshold` |
| `blank-teases` | info | Some teases pay less than the price. | |
| `one-step` | info | Every round has one step. | |
| `tail-share`, `dry-spell`, `feature-wait`, `refund`, `tease-chance`, `thrill-per-minute`, `bankroll-life`, `loss-per-minute`, `peak-end`, `no-feature-sessions` | info | The number exists for the mode. Each reports a number to read against your brief. | |
| `dead-steps` | warn | More than 15% of the steps are played after the result is decided. | `feel.deadSteps` |
| `one-jump` | warn | One stage releases more than 70% of the variance (of the feature rounds when the mode has a feature, else of all rounds; 3 stages or more). | `feel.oneJump` |
| `uneven-reveal` | info | Evenness is under 0.35, and `one-jump` did not fire. | `feel.evenness` |
| `anticlimax` | warn | A chain of 3 links or more whose news falls from link to link (`trend` falling), with its news centre under 0.35. | |
| `cliff-end` | warn | The last link brings more than 60% of a chain's news. | `feel.cliff` |
| `chain-rarely-continues` | info | A chain in 1% of the rounds or more goes on after its first link in under 10% of the cases. Chains of the mechanic `reels` are skipped. | `feel.chainNextLow` |
| `chain-always-continues` | info | Over all links, weighted by reach, one more link follows in more than 97% of the cases. `reels` chains and chains of one fixed length (a countdown on screen) are skipped. | `feel.chainNextHigh` |
| `no-floor` | warn | The feature is explosive and under 25% of features pay half the mean feature or more. | |
| `no-ceiling` | warn | The best 10% of features take under 25% of the feature money and p90 is under 3 times the median. | |
| `dream-closes-early` | info | In the features that stay under 100× the price, 100× is out of reach after under 40% of the round (median). | `feel.dreamCloses` |
| `spoiler` | info | The first stage reached in 1% of the rounds or more whose facts explain 90% or more of what remains, with half of the round's steps or more still to come. | `feel.spoiler` |
| `blind-round` | info | Two stages or more before the end (reach 1% or more, 5% or more of the steps still to come), and none explains 10% of what remains. | |
| `dead-mechanic` | warn | A mechanic other than `reels` has the role `dead` and takes 10% of the steps or more. | |
| `all-explosive` | warn | Two mechanics or more pay (2% of the money or more each) and all are explosive. | `feel.explosiveTopShare` |
| `all-reliable` | info | Two mechanics or more pay and all are reliable, and wins of 100× or more hold under 2% of the RTP. | `feel.reliableDelivers` |
| `mechanics-stack` | info | A pair with the verdict `stack` adds 20% or more of the variance of the payout. | |
| `mechanics-trade` | info | A pair with the verdict `trade` takes 10% or more off the variance of the payout (`varianceShare` of -0.1 or lower). | |
| `little-hope-time` | info | Under 1% of the steps are played with belief at 2 or more times its start value and an open result. | `feel.hopeTime` |

## 5. Small sets, and sets with one book for each payout

The analyzer never fails on a small set. It limits the types to one for each 5 books, skips the
archetypes when the bankroll pays fewer than 10 rounds of the mode, and reports level 0 only when
no book has readable events. The notes of the mode say which happened. The common small case is a
set with one book for each payout: the optimiser kept one book for each distinct payout and put the
frequency in the weights. The showcase math of the template is such a set (284, 271, 295 books).

| Such a set tells you exactly | It cannot tell you |
|---|---|
| All of level 0: the payout distribution is the weights table. | Belief and the prospect. Most belief groups hold one or two books, so belief knows the end of the round too early. The news is too large and Law 2 fails. Travel, letdown, delight, tingle and the variance by step are biased upward. |
| The event rates of level 1 and the rules: they are weighted counts over the books the player will see. | Stable types and archetypes. Ten clusters of 284 books describe single books. |
| The session numbers that use only payout and time: sessions in play, half-life, loss per minute, time to the first feature. | The variety of a round. One book stands for every path to its payout. |

The showcase set releases 25% to 38% more than the variance of the payout in its three modes and
fails Law 1 in `base` and `buyfs`: in `base`, 65 of the 117 belief groups are small and 45% of the
news comes from them. The report prints the effective number of books (Kish), about 3 for that
mode, and uses it for the error of Law 1. The fix: simulate 100,000 rounds or more, keep many
books for each payout and let the optimiser set the weights.

## 6. Your own targets

A target is a set of limits on the numbers. A number outside its limit is a `target-<metric>`
finding, so `--fail-on warn` can stop a build. A key is `<metric>` (every mode) or
`<mode>.<metric>`. Shares are fractions (0.3 is 30%).

```json
{ "ldwRate": { "max": 0.3 }, "blankTeaseRate": { "max": 0.02 }, "base.lasting": { "min": 0.25 } }
```

The metric ids, by level, are defined in [guides/METRICS.md](guides/METRICS.md). The value after
an id is that of the series' test game: a reference. An id with no unit is a share or a number.

| Level | Ids |
|---|---|
| 0 | `rtp` 0.961, `volatility` 9.1, `hitRate` 0.549, `realWinRate` 0.15, `ldwRate` 0.399, `ldwMoney` 0.127, `tail100` 0.271, `tierEntropy` 0.92, `maxWin` (stakes), `drySpellP90` 14 rounds |
| 1 | `triggerRate` 1 in 151, `featureShare` 0.45, `meanFeatureWin` 65 stakes, `dudRate` 0.16, `meanToMedian` 1.84, `refund` 0.28, `payoutCentroid` 0.66, `effectiveMultiplier` 8.3, `lengthElasticity` 1.91, `teaseRate` 0.044, `conversion` 0.15, `blankTeaseRate` 0.035 |
| 2 | `travel` 4.25 stakes, `letdown` 1.31 stakes, `delight` 0.34 stakes, `tingle` 0.59, `form` 2.1, `featureVarianceShare` 0.65, `thrillPerMinute` 94 stakes, `lossPerMinute` 0.87 stakes, `thrillPerStakeLost` 108 |
| Prospect | `deadSteps`, `hopeTime`, `dreamTime`, `evenness`, `featureTopShare`, `featureDelivers` (no reference value) |
| Audit | `deadTime` 0.6 |
| 3 | `halfLife` 5.5 minutes, `lasting` 0.31, `peakEnd` 0.37, `noFeatureSessions` 0.26 |

## 7. How the books are read

The analyzer needs three things from a book: the steps the player sees in sequence, the short
list of facts on screen after each step, and a few facts of the round (did the feature start, how
many free spins, what the feature paid). One object knows what the events mean: the book reader.

### The default reader

`artubeBookReader` reads the event contract of [MATH_CONTRACT.md](./MATH_CONTRACT.md) and the Stake
math-sdk dialect. It takes the scatter symbol, the trigger count and the board from the config.

| Step | Made from | Facts in its key |
|---|---|---|
| Reel 1 to Reel N | the base `reveal` board, column by column from the left | scatters on screen so far |
| Result | `winInfo`, `scatterWin`, `featureStart` of the base spin | whether the feature started, and the free spins it announced |
| Respin k | a `reveal` with `gameType: "respin"` | the number of the respin |
| Free spin k | each free `reveal` with its wins | free spins that remain, and the feature state |
| Cascade k, Hold spin k, Collect k, Pick k, Wheel k | the step events below | the fact the event's spec names |

The feature state is the one more fact that makes later spins worth more: the number of wilds
when `config.freeSpins.sticky` is set, else a global multiplier when the events carry one, else
nothing. A wild count or a multiplier above 4 is put in a bucket, so the groups stay large. A
tease is a reel stop after which the feature is one scatter away and a reel that can show a
scatter is still to stop. In a mode where every round starts the feature, a reel stop is no tease
and the tease numbers are 0.

### Steps, mechanics and step events

| Field of a step (`BookStep`) | Meaning |
|---|---|
| `label` | Name of the step, shared by all books. Stages with numbered labels ("Free spin 2") are the links of a chain. |
| `key` | The facts on screen after the step, as one short string. Books with the same key share one belief. The money won so far is never in a key: belief is `paid` plus the mean of what the books with the same key still pay. |
| `paid` | Money the round has paid up to and including the step, stakes. The last step should reach the payout of the row. A book that does not is counted in the rule `unexplained-payout`. |
| `group` | The row of the "variance by step" chart the step adds to. Default: the label. The group `Feature` is the feature. |
| `tease` | `true` when, after the step, the feature is one symbol away and a reel is still to stop. |
| `mechanic` | `reels`, `base`, `respin`, `freeSpins`, `cascade`, `holdAndWin`, `collect`, `pick` or a name of your own. Default: the `group`, else the label without a trailing number. The prospect adds up time, money and news by mechanic. |

`stepEvents` is a reader option that turns any event type into a numbered step: "Cascade 2",
"Hold spin 3", "Collect 1". An entry has `label`, `mechanic`, `group`, `fact`, `money` and `total`
(a running total; the reader pays the difference); `false` turns a default off. With no option the
reader knows `DEFAULT_STEP_EVENTS`: `cascade`, `tumble`, `tumbleBoard` (mechanic `cascade`, fact
`multiplier`), `holdStart`, `holdSpin`, `holdEnd` (mechanic `holdAndWin`), `collect`, `pick`,
`wheel`. The field table and a JSON example: `skills/artube-math-build/references/analyzable-books.md`.
A mechanic the reader cannot see as steps puts its news in the last step: the report then shows one
large final step for a mechanic that builds link by link.

### Options of the default reader

Pass them to `analyzeMath`, or as a JSON file with `--reader`. `stepEvents` is one of them.

| Option | Meaning |
|---|---|
| `scatter` | Scatter symbol id. Default: `config.scatter.symbol`, else the symbol of kind `scatter`, else `S`. |
| `triggerCount` | Scatters that start the feature. Default: the smallest count in `config.scatter.freeSpins`, else 3. |
| `scatterReels` | 0-based reels that can show a scatter. Default: all. |
| `featureEvent` | Event type or types that start the feature. Default: `featureStart`, and `freeSpinTrigger` when no feature runs yet. A value replaces `featureStart`: list it too when the game has free spins. |
| `featureState` | `auto`, `none`, `{ "field": "<field of the free reveal>" }` in JSON, or a function that returns the fact of a free spin (library only). |
| `reels`, `rows` | Board size when there is no config. |
| `stepEvents` | The step events above. In a JSON file an entry needs `label`, `money` or `total`; an unknown key of the file stops the run. |

### A reader of your own

A game whose events the options cannot describe supplies its own reader. Keep the list of facts
short: with the full screen as a fact, each group has one book and belief is its payout.

```ts
import { analyzeMath, defineBookReader, type BookStep } from '@artubeplate/core/analyze';

const reader = defineBookReader({
  name: 'hold and win',
  facts: ['coins on the board', 'respins that remain'],
  steps(book, info) {
    const events = (book as { events: Array<{ type: string; coins?: number; left?: number; win?: number }> }).events;
    const steps: BookStep[] = [];
    let paid = 0;
    for (const e of events.filter((x) => x.type === 'respin')) {
      paid += e.win ?? 0;
      steps.push({ label: `Hold spin ${steps.length + 1}`, mechanic: 'holdAndWin', key: `coins ${e.coins}|left ${e.left}`, paid });
    }
    return [...steps, { label: 'Result', key: 'end', paid: info.payout }];
  },
  roundFacts: () => ({ feature: false }),
});
const report = await analyzeMath(artifact, { reader });
```

Then read Law 1 and Law 2 in the report. If Law 2 fails on a large set, a later key forgets a
fact that an earlier step showed: add it.

## 8. Comparing two versions

```bash
artubeplate math analyze math --baseline ../v1/math
artubeplate math analyze math --baseline ../v1/math-analysis/report.json
```

With a baseline, the new books are encoded with the baseline's scale and assigned to its centres,
for the round types and the archetypes. Nothing is clustered again. For each mode both versions
have, the report shows the headline numbers before and after and the change of each share (rounds,
time, money, news, archetypes), and says when the versions differ in RTP, price or bankroll. A
baseline folder is analyzed with the same options. A saved `report.json` must have version 2.

## 9. The library

```ts
import { analyzeMath, renderReportHtml, renderSummary } from '@artubeplate/core/analyze';
import { loadArtifactDir } from '@artubeplate/core/node';

const artifact = await loadArtifactDir('math');
const report = await analyzeMath(artifact, { sessions: 30_000, targets: { ldwRate: { max: 0.3 } } });
const html = renderReportHtml(report);     // one self-contained page
console.log(renderSummary(report));        // the console summary, as text
```

The library has no DOM and no Node API. `analyzeMath` takes a `LoadedArtifact` from any loader
(`loadArtifact` in a browser, `loadArtifactDir` in Node). `AnalysisReport` is plain JSON data.

| Export | What it is |
|---|---|
| `analyzeMath(artifact, options?)` | The whole analysis. Returns `Promise<AnalysisReport>`. |
| `renderReportHtml(report)`, `renderSummary(report, paint?, { verbose }?)`, `hasIssueAtLeast(report, severity)` | The HTML report as one string, the console summary (info findings listed only with `verbose`), and the test behind `--fail-on`. |
| `emeans`, `lloyd`, `silhouette`, `silhouettes`, `selectK`, `kmeansPlusPlus`, `assignToCentres`, `defaultBatchSize`, `fitScale`, `applyScale` | The clustering and its encoder, usable on any rows of numbers. |
| `artubeBookReader`, `defineBookReader`, `readerSettings`, `readerOptionsFromJson`, `DEFAULT_STEP_EVENTS`, `bucket` | The book readers and their defaults. |
| `payoutMetrics`, `buildTable`, `eventMetrics`, `beliefPass`, `roundAudit`, `sessionMetrics`, `simulateSessions`, `compareMode`, `buildIssues` | The levels one by one, for a tool of your own. |
| `HEADLINE`, `ONE_PAGE`, `headline`, `headlineSpec`, `formatValue` | The metric ids of section 6 with their labels and units. |
| `FEEL_LIMITS`, `feelLimits`, `feelOf`, `FEEL_RULES`, `feelIssues` | The feel limits of section 4, the feel word, the feel findings. |
| Types | `AnalysisReport`, `ModeReport`, `Issue`, `Check`, `BookReader`, `BookStep`, `RoundFacts`, `AnalyzeOptions`, `Target`, `TimingModel`, `KeptModel` and the prospect types of section 2. |

`AnalyzeOptions` (all optional). `modes`, `k`, `sessions`, `seed`, `targets` and `baseline` are the
command options of section 1 with the same defaults. The reader options are in section 7.

| Option | Default | Meaning |
|---|---|---|
| `reader` | `artubeBookReader(settings.config, options)` | The book reader. |
| `timing` | `{ spin: 2.5, respin: 2.5, featureStart: 6, freeSpin: 2.5, cascade: 1.5 }` | Seconds of a round, the same in every mode. No time for a slow reel or a win presentation. A reader can also give `seconds` for each book. |
| `bankroll`, `sessionMinutes` | 100 stakes, 30 minutes | The session. |
| `archetypeK` | `[3, 7]` | Archetype counts to try. |
| `tiers` | `[1, 2, 5, 20, 100, 1000]` | Lower limits of the win tiers, × price. |
| `dudThreshold` | 10 | A feature below this many stakes is a dud. |
| `minGroupBooks` | 20 | Books a belief group needs before its mean is trusted. |
| `lawTolerance` | `{ law1: 0.02, law2: 0.05 }` | Pass limits. `law1`: the largest mean news of a step, as a share of the first belief. `law2`: \|released − Var(X)\| ÷ Var(X). |
| `cluster` | section 10 | `starts`, `sessionStarts`, `passes`, `batchSize`, `step`, `near`, `minShare`, `silhouetteSample`, `lloydMaxRows`. |
| `feel` | `FEEL_LIMITS` | Limits of the feel rules, by key: `explosiveTopShare` 0.6, `reliableDelivers` 0.6, `deadSteps` 0.15, `oneJump` 0.7, `evenness` 0.35, `cliff` 0.6, `chainNextLow` 0.1, `chainNextHigh` 0.97, `spoiler` 0.9, `hopeTime` 0.01, `dreamCloses` 0.4. Each is a fraction (0.15 is 15%). The command takes them as `--feel <file.json>` (an object like `{ "deadSteps": 0.2 }`), and `report.settings` records them. |
| `rtpError`, `farBooksListed`, `onProgress` | 0.01, 20, none | The accepted RTP error of the convergence length, the far books to list, a line of progress for a long run. |

A mode is read once into flat typed arrays. One million books of a simulated 5-reel slot take
about 8 seconds for all levels on a laptop. The silhouette is measured on a sample of 2,000 rows.

## 10. Choices where the series leaves a question open

Each is an option or a constant in `packages/core/src/analyze`. The choices that define a single
number (the peak of letdown, the dry spell, the half-life) are with that number in
[guides/METRICS.md](guides/METRICS.md).

| Part | Question | Choice |
|---|---|---|
| Clustering | Weights, scale, logarithm | Everything is weighted: the scale, e-means, Lloyd, J, the shares. Each number is centred and divided by its weighted SD (SD 1 when it never varies). The scale is kept with the centres. Amounts take a logarithm first. Rounds: payout, travel, letdown, delight. Sessions: net result, largest win, thrill, letdown and delight per minute, largest drawdown, last 3 minutes. `log(1 + x)`, and `−log(1 + \|x\|)` for a negative amount. |
| Clustering | Batches, passes, starts | Batch size: a power of two near n ÷ 60, not fewer than 8 rows for each centre (512 for 30,000 sessions, 16,384 for 1,000,000 books; `cluster.batchSize`). The step starts at 1 (`cluster.step`) and falls geometrically to 0.1 of that at the last batch. 2 passes. 5 starts for the rounds, 10 for the sessions, each from k-means++. The start with the smallest J is kept. The last pass sets each centre to the mean of its members. |
| Clustering | Revival | After each pass but the last, a cluster with less than 0.1 of the mean cluster weight (`cluster.minShare`) is removed and its centre given to the heaviest cluster, only when its centre is within 2 × √J of another centre (`cluster.near`). A small cluster far from every centre stays: it is a rare type of round. |
| Clustering | Lloyd cross-check | Lloyd k-means from a k-means++ start, at most 3 starts and 60 passes each. Above 100,000 books (`cluster.lloydMaxRows`) it is fitted on an even sample and scored on all books. |
| Clustering | k | Rounds: 10, limited to one type for each 5 books. The series' sweep of k = 6 to 16 is not done: run several `--k` and compare. Archetypes: the mean silhouette for k = 3 to 7, then the largest k within 0.01 of the best value. Archetypes are not calculated when the bankroll pays fewer than 10 rounds. |
| Belief | Estimator, facts, laws | Belief = money paid so far + the weighted mean of what the books with the same key still pay. The first belief is RTP × price, the last is the payout. The facts are short and current: scatters so far, then free spins that remain and one feature state (the "scatter cues only" display of the series). A key is the current state, never the whole history. When a later key forgets a fact, or a group is too small, the steps release too much variance and Law 2 fails. Law 3 and good news = bad news hold for any key. |
| Sessions | Stop rule and tests | The bankroll cannot pay the next round, or the clock has ended. The round in play when the clock ends is finished. With no feature, the time to the first feature is the full clock. T5 passes within 3 standard errors of the mean result. L32 passes within the same error for each minute plus 2% of the formula value. |

Not in this version: the 13 signatures of Part 6, the cue numbers of Part 7 (rate, reliability,
bits), exact belief from the reel strips (it needs the game model) and the sweep of k = 6 to 16.
The report holds no time or date, so two runs give the same bytes. The parts of the series print
slightly different test-game values (RTP 95.96% to 96.1%, volatility 9.1 to 9.48, dud rate 14% to
16%): the report prints one as a reference.

## 11. Limits

The report prints its limits with every run (`limits[]`). Belief is the value of the round for a
player who knows the mathematics: a real player estimates it from sounds and pictures, so the
numbers measure the signal the game sends. Travel and uncertainty measure the pull (wanting) and
never the pleasure (liking). The research behind the model comes from laboratories and small
stakes, and people differ. The session model has one stake, one bankroll, independent rounds and a
fixed clock. Belief is estimated from a short list of facts, so its level of travel is not
comparable with a display where every symbol is a fact, such as the one behind the test game's
belief values. The values of the test game are references: do not copy them as targets.

The analyzer reads books: it does not see art, sound or the timing of the client. Use the numbers
to find the round, the step or the mode to look at. Then find the number that shows the problem,
change one knob and measure the same number again.
