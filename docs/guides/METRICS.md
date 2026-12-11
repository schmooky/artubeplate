# Metrics: what the numbers of a slot mean

RTP and volatility describe the payout of a round. They say nothing about what the player sees on
the way to it. This guide lists the numbers that measure the way: how to read each one, what a
bad value looks like and which knob moves it. It is a working summary of the Ludomancy series
(https://schmooky.dev/blog/ludomancy, twelve parts). Each heading names the part it comes from.

`artubeplate math analyze` computes every number that has an id here. The command, the findings
and their limits are in [ANALYZER.md](../ANALYZER.md). The design rules built on the numbers are
in [FEEL.md](FEEL.md). The agent skill that runs the analyzer is `artube-math-analyze`.

Every value marked "test game" was measured on the one example game of the series: 5 reels, 3
rows, 243 ways, free spins with a growing multiplier, a feature in 1 of 151 spins, a 5,000× cap.
These values are references, never targets or norms. Targets come from your own brief.

## 1. What good means

The series gives almost no norms: a number that is right for a calm game is wrong for a volatile
one. Good metrics are a set of conditions.

1. The measurement is correct. Every test of section 8 passes. Read no number before that.
2. The numbers match the brief. Each target of the brief is a measured number with a limit.
3. The pressure numbers have limits, set before tuning: wins below the stake, blank teases, the
   dry spell, the loss per minute and the share of sessions that last.
4. No type of round has shares that are far apart without a reason (section 12).
5. No other design is better on both axes: sessions that last and travel per stake lost.
6. Every change is paid for knowingly. A game cannot add good news (section 6).
7. The feel matches the target: the feature has the feel word, the floor and the ceiling the
   brief asks for, and each chain behaves link by link as designed (section 7).

The thresholds the series states:

| Threshold | Meaning | Part |
|---|---|---|
| Tingle above or below 1 | Above 1, teases give more delight than letdown. Much below 1, most teases end in letdown. | 4 |
| News ÷ time below 0.5 for a type of round | The type lacks engagement. | 11 |
| Length elasticity of 2 or more | Long features hold most of the value: limit retriggers. | 2 |
| A mode with less travel per stake lost than the base game | The mode gives less feel for the money. | 9 |
| Win celebrations for a payout at or below the stake | Must be 0. | 5, 7 |

Every other number has a limit you set or a default of the analyzer ([ANALYZER.md](../ANALYZER.md)).

## 2. Levels of measurement (Part 1)

| Level | Reads | Gives |
|---|---|---|
| 0 | the payout of each round | RTP, volatility, hit rate, win sizes, gaps between wins |
| 1 | the events of the round, in order | trigger rate, feature share, teases, where the feature pays |
| 2 | belief: the fair value of the round after each event | travel, letdown, delight, tease quality, where the variance is released |
| Prospect | level 2, stage by stage | what the player can still expect at each stage, chains, mechanics |
| Round audit | level 2, book by book | the types of round |
| 3 | many rounds in sequence, with a bankroll and a clock | loss per minute, bankroll life, typical sessions |

Levels 0 and 1 are linear in the weights. Each metric is a weighted mean over the books,
`Σ wᵢ × fᵢ ÷ Σ wᵢ`, so a target `τ` is one linear equation, `Σ wᵢ × (fᵢ − τ) = 0`. An optimiser
can hit several such targets at once and keep the RTP. Level 2 and everything built on it are not
linear: belief is a ratio of weighted sums, so it changes when the weights change. Those numbers
are measured, changed by design and measured again. Weights alone give level 0.

## 3. Level 0: the payout (Part 2)

`X` is the payout of a round and `c` its price, in stakes. `E` and `P` are weighted by the row
weights. These numbers are exact for a weights table. Real win, win below the price, the tiers
and the blank tease compare with the price, so in a bonus buy they mean "pays less than it costs".

| Id | Number | Formula | Reading, bad value, knob | Test game |
|---|---|---|---|---|
| `rtp` | RTP | `E[X] ÷ c` | The cost of a round to the player. Set it first. Bad: it differs from the design RTP. Then the simulation or the weights are wrong and nothing else should be read. | 96.1% |
| `volatility` | Volatility | `σ = SD(X) ÷ c` | The width of the results. Frequent medium wins and rare large wins can give the same value: read it with the tiers. Knob: move RTP from rare large wins to frequent small wins to lower it. | 9.1 to 9.5 |
| | Convergence length | `(1.96 × σ ÷ ε)²` | Rounds after which the measured RTP is within `ε` of the true RTP in 95% of runs. Simulate at least this many. A session is far shorter, so no player feels the RTP. | 3.45 million rounds for 1% |
| `hitRate`, `realWinRate`, `ldwRate`, `ldwMoney` | Hit rate, real-win rate, wins below the price and their share of the RTP | `P(X > 0)`, `P(X ≥ c)`, `P(0 < X < c)` | A win below the price is a loss shown as a win. Real + below = hit. Bad: a large share below the price. Knob: raise the smallest pays to the stake, or remove them. | 54.9%, 15.0%, 39.9%, 12.7% |
| | Win tiers | Share of rounds and of RTP for wins from 1×, 2×, 5×, 20×, 100× and 1000× the price | Bad: a rare tier pays a large part of the RTP, and most players never receive it. Knob: move weight from its books to books with smaller wins. | Wins of 100× or more: 0.13% of spins, 27% of the RTP |
| `tierEntropy` | Tier entropy | `−Σ s × log(s) ÷ log(B)` over the `B` tiers that pay, `s` each tier's share of the RTP | 1 when every tier pays the same share, near 0 when one tier pays almost all. | 0.92 |
| `tail100` | Tail share | `E[X × 1(X ≥ x)] ÷ E[X]` | The part of the RTP in wins of `x` or more. A player who never gets such a win plays at RTP × (1 − tail). Give the reweighting a range for the tail at 100×. | 27.1%: such a player plays at about 70% |
| `drySpellP90` | Dry spell | `P(gap > k) = (1 − p)^(k+1)`, `p` the real-win rate | Rounds between two real wins (median, 90th, 99th percentile), from the formula of independent rounds. Bad: a 90th percentile longer than the brief allows. Knob: raise the real-win rate at the same RTP. | 4, 14, 28 spins |
| `maxWin` | Largest payout | | Reported with its odds and the books at or above the cap. | |

## 4. Level 1: the events (Parts 2 and 4)

These need books with events. They are weighted means, so they are linear in the weights, with
one caution for artubeplate: rows that share a payout share a weight, so only the number of rows
changes the mix of events inside one payout.

| Id | Number | Formula | Reading, bad value, knob | Test game |
|---|---|---|---|---|
| `triggerRate`, `featureShare` | Trigger rate, feature share | `p = P(the feature starts)`, `E[feature win] ÷ E[X]` | How long the player waits and how much of the RTP waits with it. Half of the players wait longer than about 0.69 ÷ p rounds. Base RTP + p × mean feature win = RTP. Bad: a long wait with most of the RTP behind it. Knob: a higher trigger rate with a lower mean feature win. | 1 in 151, 45% |
| `refund` | Wait cost, refund | `cost = (1 − base RTP) ÷ p`, `P(feature win ≥ cost)` | What the player loses while waiting for one feature, and how often the feature pays it back. Bad: a low refund. Knob: a higher base RTP or trigger rate. | 71.1×, 28% |
| `meanFeatureWin`, `dudRate`, `meanToMedian` | Mean feature win, dud rate, mean against median | `P(feature win < 10)`, mean ÷ median | Bad: many features under 10 stakes, or a ratio far above 1 (a few large features hold the mean up). Knob: a maximum for the dud rate, a multiplier law that grows more slowly, more spins with a smaller step. | 65 stakes, 14% to 16%, 1.84 |
| `effectiveMultiplier` | Effective multiplier | `Σ feature wins ÷ Σ the same wins at multiplier 1` | How much of the feature's value the multiplier makes. When it is high, the multiplier step is the strongest control: change it in small amounts. | 8.3 |
| `payoutCentroid` | Payout centroid | `Σ t × winₜ ÷ (n × Σ winₜ)` for each feature, then the mean | Where in the feature the money arrives: near 0 at the first free spin, 1 at the last. A growing multiplier moves it to the end. Knob to move money earlier: a higher start value of the multiplier and a smaller step. | 0.66 |
| `lengthElasticity` | Length elasticity | `d log(feature value) ÷ d log(free spins)` | How fast the value of a feature grows with its length. A flat law gives 1, an additive multiplier goes toward 2, a geometric one has no limit. From books it is an estimate: a weighted fit over the announced lengths that hold 5 books or more. | 1.91 |
| `teaseRate`, `conversion` | Tease rate, conversion | `P(a tease)`, `P(feature \| tease)` | A tease is the moment the player sees that one more scatter starts the feature. Bad: a low conversion. Knob: a minimum conversion or a lower tease rate. The tease budget ties the two (section 6). | 4.4%, 15% |
| `blankTeaseRate` | Blank teases | `P(a tease and a payout below the price)` | The near misses. A share of books, so linear: set a maximum before the reweighting starts. | 3.5% of spins, 80% of the teases |
| | Uncertainty at the tease | `4 × p × (1 − p)`, `p` the chance of the feature at that moment | Largest at a chance of 50%. Bad: a small chance before the last reel, and a chance that falls while the player waits. Knob: scatters toward the last reel. | With two scatters showing: 25% after reel 2, 17.5% after reel 3, 9.2% after reel 4 |

## 5. Level 2: belief (Parts 3, 4 and 5)

```
μₜ = E[ X | everything the player has seen up to step t ]     belief after step t
dₜ = μₜ − μₜ₋₁                                                the news of step t
```

Belief is the fair value of the round at that moment: the weighted mean payout of every book
that shows the player the same facts. Before the round it is RTP × price. After the last step it
is the payout. A step is one event the player can see: a reel stop, a cascade, a free spin. The
series argues from learning research that a player's own estimate approaches belief with
experience. The facts must be few: the scatters so far, the free spins left, the multiplier. With
the whole screen as a fact each book is alone in its group and belief becomes the payout.

Belief depends on the display. With every symbol as a fact, the reel stops release all of the
base spin's variance. With only the scatters as facts, a final "Result" step carries the line
wins. The laws hold either way, but the level of travel does not compare across displays. The
default reader uses the scatters-only display, so its travel is lower than the series' 4.25 for a
similar game. Compare versions of one game measured one way.

| Id | Number | Formula | Reading, bad value, knob | Test game |
|---|---|---|---|---|
| `travel` | Travel | `Σₜ \|dₜ\|` for each round | How much a round tells the player. Splitting one step into two never lowers it. It measures the pull and never the pleasure. Bad: low travel per minute, the game feels flat. Knob: more steps that show information. | 4.25 stakes |
| `letdown`, `delight` | Letdown, delight | `max(0, peak − X)`, `max(0, X − peak)`, with `peak` the highest belief before the end, the first belief included | Letdown is hope the round raised and did not pay. A dead spin has a letdown of about the RTP. Delight is payout beyond what the round ever promised. Bad: much letdown with little delight. | 1.31, 0.34 stakes |
| `tingle` | Tingle | `Σ delight ÷ Σ letdown` over the rounds with a tease | Whether teases pay back. Not defined with no letdown. Knob: fewer teases, or a larger chance of the feature in each. | 0.59 base, 0.46 with the ante |
| `featureVarianceShare` | Variance by step | `E[dₜ²] ÷ E[Σ dₜ²]` | Where the round releases its variance. Bad: one step releases almost everything, or nothing is released before the result. | Reel stops 35%, feature 65% |
| `form` | Form of the news | mean step up ÷ mean step down | Above 1: a few large steps up and many small steps down. Knob: show the good news in fewer steps and the bad news in more. | 2.1 |

## 6. The three budgets and the six levers (Part 5)

The payout table and the feature rate fix three quantities. A mechanic cannot enlarge them. It
decides where and when they are spent.

| Budget | Identity | Consequence |
|---|---|---|
| Variance | `E[Σ dₜ²] = Var(X)` | A mechanic adds no variance. It decides the time and shape of its release. |
| Good news | `E[Σ dₜ⁺] = E[Σ dₜ⁻]` = half the travel | No free delight: every unit of hope is paid for by a unit of letdown somewhere. |
| Teases | `P(tease) × P(feature \| tease) = P(feature)` | At a fixed feature rate, more teases means a smaller chance in each. It holds when every feature start passes through a tease. |

| Lever | What it does | Price |
|---|---|---|
| 1. Size of the budget | More variance in the paytable means more news overall. | Volatility moves. The only lever that changes the budget. |
| 2. Place of the release | Splits the variance between the base game and the feature. | The budget is fixed. |
| 3. Number of steps | More steps raise travel for the same payout. | They raise bad news by the same amount. |
| 4. Chance at the tease | Nearer 50% means more uncertainty in each tease. | Fewer teases. |
| 5. Tease rate | More teases. | A smaller chance in each. |
| 6. Form of the news | Few large steps up, many small steps down. | The mean news of every step stays 0. |

Time is a seventh lever outside the mathematics: a slow last reel stretches the wait. It changes
no belief, and it becomes a false cue when it promises more than the chance. To use a lever, move
it, restore the RTP and the feature rate and measure again. If the variance of the payout and the
tease product did not move, only the lever moved.

## 7. The prospect: the player's seat

The prospect (`modes[].prospect`) describes what the player can still expect at each moment. It is
built on belief and is `null` below level 2. A stage is a step label ("Reel 3", "Free spin 2").
Stages with numbered labels are the links of a chain. Every step belongs to a mechanic. Money is
in stakes. The limits past which a prospect number becomes a finding are in
[ANALYZER.md](../ANALYZER.md), section 4. How to design toward the numbers is in [FEEL.md](FEEL.md).

Every stage, chain, mechanic and the feature gets one `feel` word, from `spread`, `open`,
`topShare`, `blank` and `delivers`, in this order. `decided`: no spread left, or a stage open in
under 5% of its visits. `explosive`: the best 10% take 60% or more of what is still to come, or 70%
or more get nothing. `reliable`: 60% or more get at least half the mean and the best 10% take
under 35%. `swingy`: anything else. The 60% limits are the options `feel.explosiveTopShare` and
`feel.reliableDelivers`.

### A stage (`stages[]`), over the rounds that reach it

| Field | Meaning |
|---|---|
| `reach` | Share of rounds that reach the stage. |
| `next` | Chance that the chain goes on to its next link from here. `null`: not a chain. |
| `banked` | Mean money the round has paid when the stage is over: what cannot be lost any more. |
| `hope` | Mean of what the round still pays after the stage. |
| `spread` | SD of what is still to come, given what is on screen, as a multiple of `hope`. 0: decided. |
| `blank` | Chance that nothing more is paid. |
| `delivers` | Chance that the rest pays at least half of `hope`. High: the stage keeps its promise. |
| `topShare` | Share of `hope` that the best 10% of the rounds here take. High: explosive. |
| `dream` | 99th percentile of what is still to come: the win the player can still dream of. |
| `ceiling` | Largest payout of a round that passes here, as a multiple of the price. |
| `open` | Share of the visits where the facts on screen leave more than one outcome. Near 0: a dead step. |
| `foresight` | How much of the remaining variance the facts on screen already explain, 0 to 1. |
| `news` | Mean size of the news the stage brings. |
| `remaining` | Mean share of the round's steps still to come after the stage. 0: always the last step. |

### A chain (`chains[]`)

| Field | Meaning |
|---|---|
| `rounds` | Share of rounds with at least one link. |
| `meanLinks`, `medianLinks`, `p90Links` | Links played, over the rounds that have the chain. |
| `links[].reach`, `links[].next` | Share of rounds that reach the link. Chance of one more link from here. |
| `links[].hope`, `links[].pays` | Mean of what the round still pays after the link. Mean money of the link alone. |
| `links[].news`, `links[].lift` | Mean size of the news of the link. Belief after the link as a multiple of belief before it, over the rounds that go on. |
| `newsCentre`, `moneyCentre` | Where the news and the money of the chain sit: 0 is the first link, 1 the last. |
| `lastLinkNews` | Share of the chain's news that its last link brings, over the chains with 2 or more links. |
| `trend` | The size of the news from the first third of the links to the last third: `rising`, `flat`, `falling`. |

### A mechanic as a channel (`channels[]`) and a pair of mechanics (`pairs[]`)

| Field | Meaning |
|---|---|
| `rounds` | Share of rounds with at least one stage of the mechanic. |
| `time`, `money`, `news` | Shares of all the stages played, all the money paid and all the variance released. Each adds up to 1 over the channels. |
| `meanPays`, `spread` | Money of the channel in a round that has it: the mean, and the SD as a multiple of the mean. |
| `blank` | Rounds that have the channel and get nothing from it. |
| `topShare` | Share of the channel's money that its best 10% of rounds take. |
| `role` | From the channel's shares, in this order. `dead`: money and news each under 2% and under its time share. `pace`: money under 2%, news 2% or more (teases, counters). `floor`: money at least 1.5 × news. `ceiling`: news at least 1.5 × money. `both`: anything else. |
| `pairs[].together` | Share of rounds with both mechanics. |
| `pairs[].correlation` | Correlation of the money of the two, over the rounds with both. `null`: under 30 such rounds. |
| `pairs[].varianceShare` | 2 × Cov(a, b) over all rounds as a share of the variance of the payout. |
| `pairs[].verdict` | `stack` at a correlation of 0.3 or more: they pay in the same rounds (explosive). `trade` at −0.3 or less: one pays when the other does not (even). `add` otherwise, `null` included. |

### The reveal curve and the numbers of the mode

| Field | Id | Meaning |
|---|---|---|
| `reveal[].points[]` | | How the variance of a round comes out, stage by stage (`share`, `released`), for "All rounds" and for "Feature rounds". |
| `reveal[].effectiveSteps` | | 1 ÷ Σ share²: the number of stages that would release the same variance in equal parts. |
| `reveal[].evenness` | `evenness` | `effectiveSteps` ÷ the stages that release anything. 1: equal steps. Near 0: one jump. |
| `deadSteps` | `deadSteps` | Share of the stages played after the result was decided. |
| `hopeTime` | `hopeTime` | Share of the stages played with belief at 2 or more times its start value and the result still open: time spent hoping. |
| `dreamTime` | `dreamTime` | Share of the stages played while a win of 100 times the price or more is still possible. |
| `dreamCloses` | | In feature rounds: the part of the round that is over when that win stops being possible (median, 0 to 1). `null`: it never is, or always is. |
| `feature.p10`, `feature.median`, `feature.p90` | | Percentiles of the feature win. |
| `feature.topShare` | `featureTopShare` | Share of the feature's money that the best 10% of features take. |
| `feature.delivers` | `featureDelivers` | Features that pay at least half of the mean feature. |

## 8. The tests (Part 12)

A correct calculation obeys every law, so every law is a test. Read no number while one fails.

| # | Analyzer id | Test | A failure means |
|---|---|---|---|
| 1 | T1 | The price: mean payout ÷ price = the design RTP | The simulation or the weights are wrong. |
| 2 | T2 | Law 1: the mean news of every step is 0 | A fact that changes the value is missing, or a group of books is too small. |
| 3 | T3 | Law 2: the mean of `Σ dₜ²` equals `Var(X)` | A step is missing, or the last belief is not the payout. |
| 4 | T4 | Law 3: in every round, travel ≥ \|payout − first belief\| | The news of a round does not add up to its result. |
| 5 | T5 | The price of a session: mean result = −(1 − RTP) × price × mean rounds per session | The session code changes the stake or miscounts rounds. |
| 6 | T6 | The shares of rounds, time, money and news each add up to 100% | A book is in two types or in none. |
| 7 | T7 | Feature rounds have clusters of their own | The clustering dropped a small cluster. |

Tests 4 and 6 are exact. Tests 1, 2, 3 and 5 carry the error of a simulation or of small groups
of books: print that error next to the result. The series gives no numeric tolerance. The analyzer
states the one it uses, and runs further identities ([ANALYZER.md](../ANALYZER.md), section 3).

## 9. Eleven shapes of belief (Part 6)

A shape is a recurring pattern in the path of belief through a round: a schedule for releasing
the variance. A real game is a sum of shapes. In the test game the base spin is a baseline plus a
gate, and the feature is a fuse (the retrigger) plus a ratchet (the multiplier).

| Shape | What belief does | Typical mechanic |
|---|---|---|
| Baseline | One step reveals everything. | A spin against a pay table |
| Reveal | Moves at the first step, stands still, moves at the last. | Mystery symbols shown late |
| Gate | Each step toward a count enlarges the next. The last is a jump or a cliff. | Scatters that start a feature |
| Fuse | A blank step lowers it a little. A hit raises it sharply and resets the counter. | Hold and win with lives |
| Ratchet | A state that only grows makes each good step larger than the one before. | A growing multiplier |
| Chain reaction | Good steps come in runs that end with a drop. | Cascades |
| Lens | The same timing of news with larger steps. | Random win multipliers |
| Bank | Value is shown before it is paid, and part can be lost. | Coins and a collector |
| Mutation | Many small steps, none decisive. | Repeated changes of the board |
| Window | The first step changes the width of the possible results and leaves their centre. | A board size chosen first |
| Valve | A higher price lifts the start value. | An ante or a bought feature |

The series defines 13 signatures that recognise a shape from the news of many rounds: news steps
`(Σ dₜ²)² ÷ Σ dₜ⁴`, news timing, silent steps, runs, self-feeding, extension, cliff share, forfeit
and others. The analyzer does not compute them: the prospect covers the same ground with chains
and the reveal curve. [MECHANICS.md](MECHANICS.md) maps the team's library to shapes. Known moves:
a larger multiplier step raises self-feeding and the spread of results, a higher retrigger chance
makes good rounds longer, and a slow, separate stop of the last reel moves the news to the end.

## 10. Cues and feeds (Parts 7 and 8)

A cue is something the player can see or hear before the result. The analyzer does not take a
list of cues. It measures the chance at each tease moment and `stages[].foresight`.

| Number | Formula | Use |
|---|---|---|
| Rate | `P(cue)` | A maximum for each cue: a cue in every round says nothing. |
| Reliability | `P(result \| cue)` | A minimum for each cue. |
| Information | `log₂(reliability ÷ P(result))` bits | A cue with 0 bits must not be shown as good news. |
| Highest possible rate | `P(result) ÷ reliability` | A higher measured rate is a counting error. |

There are four kinds. A state cue shows a fact that changes belief (a scatter, a counter, a
multiplier). A time cue changes only the wait (a slow reel). A split cue divides one piece of news
into many steps (a count-up). A false cue makes the player expect more than the belief: a
celebration for a win below the stake, or reels weighted to stop a high symbol next to the line
more often than on it. Use none. A cue adds no variance: it moves variance to an earlier step.
Silence is news: if a cue raises belief when it appears, belief falls when it does not.

A feed is the sequence of cues in a round. A result with a chance of 1 in 151 holds 7.2 bits,
enough for seven stages of 50% each. The rules of the series: give a later stage no larger chance
than an earlier one if the steps should grow. Show the largest factor of a product last. Let no
single step tell too much. The series measures that with `Σ√vₜ ÷ √(n × Σvₜ)` over the variance
`vₜ` of each of `n` steps. The report's `evenness` (section 7) uses another formula.

## 11. Level 3: sessions and archetypes (Parts 9 and 10)

The session model: a bankroll of 100 stakes, a constant stake, a clock of 30 minutes, independent
rounds drawn by weight. It stops when the clock ends or when the bankroll cannot pay the next
round. A spin takes 2.5 seconds, the start of a feature 6 seconds, a free spin 2.5 seconds. These
are the series' values and the analyzer's defaults.

| Id | Number | Formula | Bad value and knob | Test game (base, ante, buy) |
|---|---|---|---|---|
| `lossPerMinute` | Loss per minute | `60 × c × (1 − RTP) ÷ mean seconds of a round` | Above the limit: longer rounds or a lower price. | 0.87, 1.47, 4.21 stakes |
| `halfLife` | Bankroll half-life | The median time at which the balance is first at half the bankroll or below | Too short: lower volatility or price. | 5.5, 2.0, 3.3 minutes |
| `thrillPerMinute` | Travel per minute | `60 × E[travel] ÷ mean seconds of a round` | Low: more steps with news, or shorter rounds (which raise the loss per minute). | 94, 197, 254 |
| `thrillPerStakeLost` | Travel per stake lost | `E[travel] ÷ (c × (1 − RTP))` | A mode below the base game: lower its price or add steps with news. | 108, 134, 60 |
| `lasting` | Sessions that last | Share still in play when the clock ends | Too low: lower volatility. | 31%, 17%, 5% |
| `peakEnd` | Peak-end score | Half the largest win (limited to 5 bankrolls) and half the net result, both in bankrolls | Low: test a more frequent feature. | 0.37 (base) |

Travel per stake lost is the efficiency of a design. It equals travel per minute ÷ loss per
minute. A mode with more travel per minute and less per stake lost spends the bankroll faster for
the same entertainment. The price of a session is fixed for any stop rule:
`mean result = −c × (1 − RTP) × mean number of rounds`. At a fixed RTP a design cannot change the
mean loss of a session. It changes how much feel the player gets for it, and which sessions pay it.

The feel of one session is 12 numbers: minutes played, net result, largest win, travel per
minute, letdown per minute, delight per minute, blank teases per minute, longest drought (seconds
with no real win), time to the first feature (the full clock when there is none), number of
features, largest drawdown, result of the last 3 minutes.

The mean session does not exist. In the test game the mean result is −16 stakes and almost no
session ends near it: 69% lose the whole bankroll and many of the others end ahead. So sessions
are clustered on their 12 numbers and the centres are read as typical sessions (archetypes).

| Archetype of the test game | Share | What happens |
|---|---|---|
| No feature (id `noFeatureSessions`) | 26% | The bankroll ends before a feature starts, after about 8 minutes. |
| False rescue | 36% | Features start, and the bankroll still ends. |
| Long ride | 28% | Features keep the session in play to the end. |
| Strong finish | 9% | The session ends with a large win. |

The number of archetypes is the largest count from 3 to 7 whose mean silhouette is within 0.01 of
the best. A silhouette near 0.28, as here, means the groups touch. Report shares, never the group
of one session. Your game has its own archetypes, named from the numbers of each centre.

Design toward a feel:

1. State the target as limits on measured numbers.
2. Measure the first design and keep its centres.
3. Change one knob, then restore the RTP with a second knob.
4. Assign the new sessions to the old centres and compare the shares and the efficiency.
5. Keep the designs that no other design beats on both axes, and pick the one inside the limits.

In the series' experiment of 56 designs at one RTP, a more frequent feature gave fewer sessions
with no feature. A larger multiplier step gave more travel per stake lost and fewer sessions that
last. Low volatility kept more sessions in play and gave less travel per stake lost.

## 12. The round audit: ten types of round (Part 11)

Each book becomes 8 numbers: payout, travel, letdown, delight, share of the largest step (largest
news ÷ travel; 1 means one step decided the round), steps with news, reels of a tease (how many
reels the player waits for with a tease on), free spins. Amounts go through a logarithm, each
number is scaled to the same spread, and the books are clustered.

The clustering is e-means: a k-means procedure that reaches the same objective in about two
passes, with two repairs that slot data needs. It starts from k-means++, because a random start
puts almost no centre on rare rounds. It drops a small cluster only when its centre is near
another centre, because feature rounds are under 1% of rounds and the plain rule drops them all.
The objective `J` is the mean squared distance of a book to its centre. It compares runs on the
same data with the same `k` and nothing else. Run several values of `k`: the types that matter stay.

For each type the audit gives its share of the rounds, of the play time, of the money paid and of
the news (travel).

| Reading | Means |
|---|---|
| News ÷ time below 0.5 | The type lacks engagement: dead time (id `deadTime` is the time in such types). |
| Much money, little news | Quiet money. No waste: a line win is good news with almost no letdown and buys more spins. |
| Much news, almost no money | A promise not kept. |
| The shares close together | The type gives its fair part. |

The ten types of the test game were found by the clustering and named afterwards by the author.
Three of them take 60% of the play time and give 19% of the news. Your game will have its own
types, and the series gives no healthy share for any type.

| Type | Rounds | Time | Money | News | Reading |
|---|---|---|---|---|---|
| Dead spin | 22.0% | 20.3% | 0.2% | 5.5% | Dead time |
| Dead spin, one step | 14.2% | 13.0% | 0.3% | 3.7% | Dead time |
| Small win | 28.7% | 26.4% | 8.9% | 9.6% | Dead time. Holds most wins below the stake. |
| False start | 14.9% | 13.7% | 2.1% | 14.5% | Belief rises on the first reels and falls. 22% of all letdown. |
| Line win A | 6.8% | 6.3% | 10.5% | 8.1% | A real win with news |
| Line win B | 6.6% | 6.0% | 14.4% | 3.2% | Quiet money |
| Large line win | 2.4% | 2.2% | 16.8% | 3.6% | Quiet money |
| Blank tease | 3.7% | 3.4% | 0.8% | 18.1% | A promise not kept. 23% of all letdown. |
| Feature, trigger on the last reel | 0.43% | 5.6% | 32.1% | 22.3% | |
| Feature, trigger before the last reel | 0.24% | 3.1% | 13.9% | 11.5% | |

A rule is a test on one book, such as a win below the stake or a feature that pays under 10
stakes ([ANALYZER.md](../ANALYZER.md), section 2). Count the books that fail each rule, their
money and the types that hold them. The far books are the 0.1% of books farthest from their
centre. Read them. Distance finds errors that give an impossible combination of numbers: in the
series' test with planted errors it caught every payout above the cap and 93% of payouts with no
event that explains them. It misses errors that look like an ordinary round: it caught 33% of
features that start with no free spins. Write a rule for each error you know.

To compare two versions, keep the centres and the scale of the first and assign the new books to
them. The change of the shares is the change of the game. Restore the RTP first.

## 13. From a problem to a knob (Parts 9 and 12)

Find the number that shows the problem, change one knob, restore the RTP and measure again. Every
finding of the analyzer has a row in
[issues-to-fixes.md](../../skills/artube-math-analyze/references/issues-to-fixes.md). The knobs
and their costs are in [knobs.md](../../skills/artube-math-tune/references/knobs.md).

| Someone says | The number that shows it | The change to test |
|---|---|---|
| "Long stretches where nothing happens" | Play time in types with low news ÷ time | Shorter or rarer such rounds. Steps with news in the base game. |
| "The teases are annoying" | Tingle below 1, with the blank-tease rate | Fewer teases, or a chance at the tease nearer 50%. |
| "My money ends before any feature" | The share of sessions that end with no feature | A more frequent feature. |
| "The feature starts and pays nothing" | Dud rate, `feature.delivers`, `feature.p10` | More free spins with a smaller multiplier step. A floor under the feature. |
| "Small wins feel like losses" | Rounds paying above 0 and below the stake | Move that money to payouts of 1 stake or more. |
| "I know the result too early" | Largest news of a round ÷ its travel, `stages[].foresight`, `deadSteps` | Reveal in more stages, the largest factor last. End the round when it is decided. |
| "It costs too much to play" | Loss per minute | Longer rounds or a lower price. |
| "The bonus buy is a bad deal" | Travel per stake lost against the base game | A lower price, or more steps with news in the feature. |
| "The bonus is decided in its first spins" | `chains[].newsCentre`, `chains[].trend` | Move the largest factor to the later links. |
| "There is nothing big to hope for" | `feature.topShare`, `dreamTime`, `dreamCloses` | A rare step that multiplies what is on the board, able to land late. |
| "The cascades never go anywhere" | `chains[].links[].next` | A higher chance of one more link. |
| "It all comes down to the last pick" | `chains[].lastLinkNews`, the largest share of `reveal[]` | Let earlier links carry part of the result. |

## 14. Limits

- Belief is the value of the round for a player who knows the mathematics. A real player estimates it from pictures and sounds. The numbers measure the signal the game sends.
- Travel and uncertainty measure the pull of a game. They do not measure the pleasure of it.
- The research behind the model comes from laboratories and small stakes. The formulas are simple models, and people differ.
- The session model has one stake, one bankroll, independent rounds and a fixed clock. A real player changes the stake and stops early.
- Shares from a clustering are exact for the books that were measured. They are no forecast, and they are stale after any change of weights.
- A clustering sees only its 8 (or 12) numbers. A property none of them measures cannot form a type.
- The same numbers measure pressure on the player. Blank teases, wins below the stake and a fast loss of the bankroll are in the same data as the thrill. Set limits on them first.
- The prospect reads books. It does not see art, sound or the timing of the client.
