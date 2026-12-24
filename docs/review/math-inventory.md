# Math analysis: inventory of version 3 and what became of each part

Written for the review of branch `feature/v4-math-explain-39e241`. It lists everything the
analyzer of 3.0.0 put in front of a reader (measured on the report for the showcase math), and
everything the skills and the docs told people to look at, with one verdict each:

- **keep**: one of the nine headline numbers, or a line of the coverage checklist;
- **merge**: no longer shown on its own, it decides the status or the note of a headline number;
- **demote**: one row or one chart in the folded details;
- **drop**: off the page and out of the findings. The value stays in `report.json`, so no caller
  of the library loses a field.

The rule: a number nobody acts on goes.

## 1. The 42 headline metrics (`HEADLINE`, 16 of them in "The numbers on one page")

| Metric | Decision it informs | Already said by | Verdict |
|---|---|---|---|
| `rtp` | Can it ship, does it pay what it declares | | **keep**: RTP |
| `featureShare` | Is the base game worth playing without the feature | | **keep**: Money from the feature |
| `hitRate` | How often anything happens | | **keep**: Hit rate |
| `realWinRate` | How often the balance goes up | | **keep**: Real win rate |
| `volatility` | Which players the game is for | the declared class | **keep**: Volatility, judged against the declared class |
| `maxWin` | Is the advertised win real | the cap in the config | **keep**: Top win, and the coverage line "Max win reached and verified" |
| `triggerRate` | Will a session see the feature | | **keep**: Feature frequency |
| `lasting` | Does a bankroll survive a session | | **keep**: Sessions that last |
| `meanToMedian` | Is the feature a lottery | `dudRate`, `featureDelivers` | **merge**: Typical feature (as median ÷ mean) |
| `dudRate` | Same | `meanToMedian` | **merge**: Typical feature (decides its status) |
| `meanFeatureWin` | Same | | **merge**: Typical feature (the mean beside the median) |
| `featureDelivers` | Same | `dudRate`, `meanToMedian` | **merge**: the feel word of the feature, and the caption of "What does one feature pay?" |
| `featureTopShare` | Same | `meanToMedian` | **merge**: same place |
| `tail100` | Is the game only its rare wins | `volatility` | **merge**: Top win (decides its status) |
| `ldwRate` | Are the small wins real | hit rate minus real win rate | **merge**: the note of Real win rate; a row in Payout |
| `drySpellP90` | How long between real wins | a function of `realWinRate` | **merge**: the note of Real win rate; a row in Payout |
| `halfLife` | How fast the money goes | `lasting` | **merge**: the note of Sessions that last, and a mark on its chart |
| `noFeatureSessions` | Will a session see the feature | `triggerRate`, `lasting` | **merge**: the note of Sessions that last |
| `refund` | Is the feature worth the wait | Typical feature | **demote**: one row in Feature |
| `ldwMoney` | | `ldwRate` | **demote**: same row as `ldwRate` |
| `lossPerMinute` | Cost of play | price × (1 − RTP) ÷ round time | **demote**: one row in Sessions, and the last words of the note of Sessions that last |
| `teaseRate`, `conversion`, `blankTeaseRate` | Do teases mean anything | each other (rate × conversion = trigger rate) | **demote**: two rows and one table in Feature |
| `tingle` | Do teases hurt more than they thrill | `conversion` | **demote**: one row in The round; its warning stays |
| `payoutCentroid`, `effectiveMultiplier`, `lengthElasticity` | How the feature builds | | **demote**: three rows in Feature; the `length-elasticity` warning stays |
| `travel`, `letdown`, `delight` | How much the round moves | each other (letdown = delight = travel ÷ 2) | **demote**: two rows in The round |
| `featureVarianceShare` | Where the swings are decided | `featureShare` | **demote**: one row |
| `thrillPerMinute`, `thrillPerStakeLost` | Value for money between modes | `lossPerMinute` | **demote**: one row; the `mode-efficiency` warning became a note |
| `deadSteps`, `hopeTime`, `dreamTime` | Is time wasted, is there anything to hope for | | **demote**: three rows in The round; their warnings stay |
| `evenness` | Does one step decide the round | `one-jump` | **demote**: one row |
| `deadTime` | Which rounds take time and tell nothing | `deadSteps`, hit rate | **demote**: one row in Rounds to read; warning became a note |
| `tierEntropy` | None found | the win sizes chart | **drop** from the page. The `tier-entropy` note stays for the one case that matters: one size holds 90% of the RTP. |
| `form` | None found | `travel` | **drop** from the page |
| `peakEnd` | None found (a rough model of memory) | `lasting`, top win | **drop** from the page and from the findings |

Count: 8 kept as headline numbers, and "Typical feature" is new (the median feature win, with
four old metrics merged into it): 9. 10 merged, 21 demoted, 3 dropped.

## 2. The 20 kinds of chart (59 figures for three modes)

| Chart of version 3 | Question | Already said by | Verdict |
|---|---|---|---|
| Win tiers: which wins carry the RTP? | Where the money is | | **keep** as "Which win sizes pay the RTP?" |
| The tail: how rare are the large wins? | | the tiers chart, Top win | **merge**: three rows under the tiers chart |
| How many wins pay less than the price of the round? | | Real win rate | **merge**: one row |
| How long does a player wait for the feature? | | Feature frequency | **merge**: its note and one row (median and 9 in 10) |
| What does a feature pay? | Is the feature a lottery | | **keep** as "What does one feature pay?", one bar from the 10th to the 90th percentile with the median, the mean and the cost of the wait |
| Does a longer feature pay more? | | `lengthElasticity` | **demote**: a table by announced length |
| The tease funnel | | `conversion` | **demote**: one row |
| How likely is the feature while the tease is on? | | | **demote**: a small table |
| Which step tells the player the result? | Where the round is decided | the stages chart | **merge**: the column "Tells" of the stages chart |
| Good news against bad news | | `tingle`, `letdown` | **drop**: a scatter nobody could read; two rows keep the numbers |
| At each stage: what is won, hoped for, dreamed of? | What is left to hope for | | **keep** as "What can the player still hope for at each step?" with fewer columns |
| When does the round give its result away? | | the stages chart | **merge**: same column "Tells" |
| The chain X: does each link earn the next? (one for each chain) | | the stages chart | **demote**: one table of chains, the links folded |
| What does each mechanic give for the time it takes? | Which mechanic to change | | **keep** as "Which mechanic does the work?" |
| Do two mechanics pay in the same rounds? | | | **demote**: a table |
| The round audit: which types of round take time and tell nothing? | | | **demote**: a table |
| Which types of round hold the books that fail a rule? | | the rules table | **drop**: the rules table already counts them |
| Which books sit far from every type? | Which books to open by hand | | **demote**: a table |
| How long does the money last? | How a session goes | | **keep** as "How long does the bankroll last?" |
| Session types: what do the typical sessions look like? | | the survival chart | **demote**: a table of the kinds of session |
| (with a baseline) three charts of change | | | **merge**: one table, "What moved since the baseline?" |

New: "Where does the RTP come from?", one bar for each mode split into base game and feature,
on the first screen. After: 6 kinds of chart (7 with a baseline), 16 figures for three modes.

## 3. Sections and blocks

| Part of the version 3 report | Verdict |
|---|---|
| Verdict: a count of errors, warnings and notes for each mode | **keep**, rewritten: one status, one sentence, one line of feel for each mode |
| Finding cards (54 for the showcase: 15 warnings, 39 notes), one for each mode and finding | **merge**: "What to fix", one entry for each problem with the modes it applies to (11 for the showcase), errors first; notes folded under "Also noted" (9) |
| The numbers on one page: 16 rows × modes, with the value of the series' test game beside each | **keep** as nine cards with their explanations. The reference values of the test game are **dropped** from the page: they read as targets and are not. |
| Tiles (89 for three modes) | **drop**: each repeated a row of a table |
| Mode: Payout, Events, Belief, Prospect, The round audit, Sessions | **demote**: folded, renamed after the question each answers (Payout, Feature, The round step by step, Sessions, Rounds to read) |
| Tests (16 rows for each mode, always open) | **merge** into the coverage lines "The RTP adds up", "Enough books to trust the step by step numbers" and "The analyzer's own sums hold"; the rows are folded under "Checks of the calculation" |
| Limits, limits of the feel rules, settings | **demote**: folded in the footer |
| Chart parts marked in the colour of a finding, with a link from each card | **drop**: with six charts and a fix list it was no longer needed |

New: the coverage checklist. Ten lines at first; thirteen since three rows of Artube's TRC
(Checklist #2) joined it: RTP inside 95% to 98% (row 68), every bonus feature can be bought
(row 39), the rules have their inputs (rows 43 and 44).

## 4. Findings

| Finding of version 3 | Verdict |
|---|---|
| `rtp-declared`, `payout-above-cap`, `unreadable-books`, `unexplained-payout`, `feature-no-spins` | **keep** as errors or warnings; they also decide coverage lines |
| `law-1`, `law-2`, `small-groups` | **merge** into one fix, "Too few books to trust the step by step numbers" |
| `ldw`, `dry-spell`, `feature-wait`, `refund`, `tease-budget`, `blank-teases`, `tease-chance`, `thrill-per-minute`, `loss-per-minute`, `peak-end`, `no-feature-sessions`, `payout-at-cap` | **drop**: each printed a number with no limit and no action |
| `tail-share`, `dud-rate`, `feature-skew`, `bankroll-life`, `buy-below-price` (always-on notes) | **merge**: they fire only when a headline number leaves its healthy range |
| `dead-time`, `mode-efficiency` (warnings) | **demote** to notes: the headline numbers already say what to change |
| `no-events` (a note) | **keep**, now a warning: without events most of the analysis is missing |
| `length-elasticity`, `tingle`, `one-step`, `feature-clusters`, `lloyd-gap`, `session-price`, `loss-two-ways`, `small-set`, `tier-entropy`, `target-<id>`, and the 18 feel rules | **keep** |

## 5. What the skills and the docs told people to look at

| Source | Told people to | Verdict |
|---|---|---|
| `artube-math-analyze`: read `report.json` in five passes (settings, checks, prospect, issues, then every level), rank by a method in a reference file, look up each id in another | | **drop**: the report orders the fixes and states the lever |
| `artube-math-analyze/references/metrics.md`, `issues-to-fixes.md`, `round-audit.md`, `agent-method.md`, `command-and-json.md` | definitions of every metric and finding | **drop**: every number explains itself where it is shown |
| `artube-math-tune/references/knobs.md` | a knob for each finding | **drop**: the lever is in the report |
| `artube-math-tune/references/linear-targets.md` | which numbers reweighting can reach, and a solver | **keep** as `artube-math-analyze/references/reweighting.md` |
| `artube-math-qa/references/release-checklist.md` | a gate before an upload | **merge** into the coverage checklist and three lines of the entry skill |
| `artube-math-qa/references/cheats.md` | how to play any outcome | **keep** |
| `artube-math-brief`: a brief of nine sections, a feel word, a role, a floor and a ceiling for every stage and mechanic, pressure limits, measured targets marked linear or not, six decisions | | **merge**: four decisions, one sentence, a targets file with only the ranges that differ from the defaults |
| `artube-math-mechanics`: the library of 217 mechanics | | **keep** as references of `artube-math-design` |
| `artube-math-books`, `artube-math-build` | the event contract, the generator | **merge** into one skill |
| "Answer format" of all seven skills: three lines for each problem, up to seven problems, a feel line, a limits line | | **drop**: six lines at most, quoting the report |
| `docs/guides/METRICS.md` (6,789 words): every metric by level, with formulas | | **drop**; the formulas that matter are one line each in the report |
| `docs/guides/MECHANICS.md` (2,064 words) | | **merge** into `FEEL.md` section 2 and the skill references |
| `docs/guides/FEEL.md`: 17 feel laws with fields of `report.json` | | **merge**: three laws, eight things the round details warn about |

## 6. Before and after

| | Version 3 | This branch |
|---|---|---|
| Headline metrics | 42 (16 on "one page") | 9 |
| Kinds of chart | 20 (23 with a baseline) | 6 (7 with a baseline) |
| Figures, showcase math | 59 | 16 |
| Parts of the page | Verdict, the numbers on one page, a mode section × 3 (each 6 subsections and a tests block), Limits | Verdict, What to fix, Headline numbers, Coverage, Details (3 folded modes, each 6 folded blocks) |
| Finding cards, showcase math | 54 | 11 fixes, 9 folded notes |
| Tiles | 89 | 0 (9 number cards) |
| Words on the page | about 23,700 | 12,000 in all, 2,700 before a click |
| Size of `report.html` | 601 KB | 204 KB |
| Skills | 7 | 3 |
| Words in `SKILL.md` files | 5,729 | 1,572 |
| Words in skill references | 45,868 | 37,195 (31,000 of them the mechanics library) |
| Math docs in `docs/` | 5 pages, 21,424 words | 3 pages, 4,520 words |
