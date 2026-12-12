# Mechanics: choosing what goes into the math

How to choose from the team library of 217 slot mechanics (Book of Changes) for a game on the
Artube RGS. The full tables are in the `artube-math-mechanics` skill, linked from each section.
The numbers a mechanic moves are in [METRICS.md](METRICS.md). The feel rules are in [FEEL.md](FEEL.md).

## 1. The idea and the library

A mechanic schedules excitement. The paytable and the weights fix the variance of a round, and a
mechanic decides at which step that variance is shown. Three budgets hold for every game
([METRICS.md](METRICS.md)): the steps release the variance of the payout and no more, good news
equals bad news in the mean round, and at a fixed feature rate more teases means a smaller chance
in each. Choose a mechanic for the round you want: every gain in one number costs another.

The library describes each mechanic as a recipe: the steps of a round, what chance decides at
each, what the player sees, what the math must report. It is a design reference, published with playable rounds in the
[mechanics library](https://artubeplate.schmooky.dev/docs/#mechanics), with no simulator, no reel strips, no random generator and no command line. Do not
add it as a dependency. Its books are another format and no converter exists. It files a mechanic
by the part of the round's state it changes most, in eight umbrellas: Reels (17), Frame (17),
Symbols (43), Values (15), Multipliers (20), Meters (25), Wins (40), Flow (40). Every id with its
status and recipe is in [catalogue.md](../../skills/artube-math-mechanics/references/catalogue.md),
each entry in the `notes-<umbrella>.md` files next to it, the lever and usual effect of each
umbrella in [umbrellas.md](../../skills/artube-math-mechanics/references/umbrellas.md).

## 2. What Artube can run

One `spin` call returns one finished book, drawn by weight from a table that has no memory.

| Status | Count | Meaning |
|---|---|---|
| Pre-generate | 167 | Build it. A pick that only decides where a drawn result is shown is fine. |
| As a bet mode | 6 | A bought feature, an ante and their variants: one bet mode each, with its own weights and books. |
| No: a real choice inside the round | 12 | The book is finished before the player sees it, so nothing can be drawn after a choice. |
| No: state between rounds | 29 | The weights table cannot remember a player. |
| Context only | 3 | Not a round mechanic. |

| Asked for | Offer |
|---|---|
| Choose the bonus after the trigger | One bought mode per version, each balanced to its own RTP. The triggered feature picks a version by weight. |
| A gamble, a ladder, a crash, a mines pick | Nothing equivalent: a gamble needs a draw after the choice. |
| A progressive or must-drop jackpot | Fixed jackpot tiers with a pick or a wheel that only reveals the drawn tier. |
| Collections or progress kept across spins, a bonus price that falls over time | The same idea inside one round (collect and level up within the feature). A fixed price. |

## 3. What the template client already plays

The client runs no evaluator. Every win, position and count the player sees is written in the book
as events ([MATH_CONTRACT.md](../MATH_CONTRACT.md), section 3). The table by family is in
[events.md](../../skills/artube-math-mechanics/references/events.md).

| Cost | Mechanics |
|---|---|
| Covered: plays with no client change | Paylines. Substitute wilds. Wilds with a multiplier that add up on a line. Scatter pays. Free spins with retriggers. Sticky wilds in free spins. A respin that holds the first reel. A bought feature and an ante as bet modes. A round cap. |
| The data fits, the client needs work | Ways. Both-ways and adjacent pays. Clusters and pay-anywhere (the win display draws lines). Wild multipliers that multiply. A feature multiplier per win. |
| A new event and a new Present phase | Cascades and cascade multipliers. Anything that changes the board after the stop (expanding and walking wilds, mystery reveals, transforms). Variable frames. Hold and win, coins and collectors. Counters and levels. Wheels, picks and trails. Fixed jackpots. |

A new event costs art, animation and sound in the client. The reader already reads `cascade`,
`tumble`, `tumbleBoard`, `holdStart`, `holdSpin`, `holdEnd`, `collect`, `pick` and `wheel` as
steps. Name any other new event type in the reader's `stepEvents`, or the analyzer cannot see the
mechanic as steps and its news lands in the last step ([../ANALYZER.md](../ANALYZER.md), section 7). The starter generator has no reel strips: mechanics that depend
on strip order (stacked symbols, nudges, mapped virtual reels) need a strip model.

## 4. What each family does to the numbers

Tendencies, inferred from the shape definitions of the Ludomancy series: predict, then measure with
`artubeplate math analyze`. Shapes: [METRICS.md](METRICS.md). Roles: section 5. Ids per shape:
[metric-effects.md](../../skills/artube-math-mechanics/references/metric-effects.md).

| Family | Shape | Usual role | Where the variance goes | First number that shows trouble |
|---|---|---|---|---|
| The pay rule alone | Baseline | floor | The reel stops. | Wins above 0 and below the stake. |
| Scatters that trigger a feature | Gate | pace | The last reel and the feature. Owns the game's teases. | Blank teases. Tingle. The refund of the wait. |
| Retriggers and extra spins | Fuse | pace | Later in the feature. Good rounds are long rounds. | `length-elasticity` |
| A growing multiplier, sticky or growing wilds | Ratchet | ceiling | The last spins of the feature. With wilds, the first spins decide which feature you get. | Features that pay little. Mean far above median. |
| Random multipliers | Lens | ceiling | The same steps, larger. | Tail share at 100×. Rounds at the cap. |
| Cascades | Chain reaction | measure it | Many steps. A good round is a long one. | RTP by chain length. Wins below the stake. |
| Hold and win | Fuse | floor (coins), pace (counter) | Spread over the respins. | The full-board rate. Respins played. |
| Coins with collectors | Bank | ceiling (the collector) | The step where the collector lands. | Value shown and never paid. |
| Mystery reveals | Reveal | pace at the reveal, dead in the wait | The reveal step. The wait before it is time with no news. | The time share of those rounds against their news share. |
| A variable frame | Window | pace | The first step sets the width of the results. | The distribution of ways. |
| An ante, a bought feature | Valve | a bet mode, no channel | Ante: the same shapes, more often. Buy: all in the feature. | Ante: tease conversion per mode, loss per minute. Buy: rounds paying less than the price, travel per stake lost against the base mode. |
| Fixed jackpots | Gate | ceiling | The last pick or coin. | Tier rates. Tail share. |

## 5. Roles and mixing

The analyzer reports each mechanic as a channel with a role, from its shares of the money and the
news: `floor` pays more than it moves belief, `ceiling` moves belief more than it pays (the big
swings), `both` does both, `pace` brings news and almost no money, `dead` takes time and brings
neither. Each pair gets a verdict from the correlation of the two payouts. Exact rules and recipes:
[FEEL.md](FEEL.md), sections 7 and 8.

| Verdict | The two mechanics | Expectation becomes |
|---|---|---|
| `stack` | Pay in the same rounds. One multiplies or feeds the other. | Explosive. Right for the ceiling when something else holds the floor. |
| `add` | Pay independently. | Neutral. Each keeps its own feel. |
| `trade` | One pays when the other does not. | Even. Right for the floor. |

## 6. Combinations that work against each other

Each entry with its reason, the number that shows it and the finding that warns:
[combinations.md](../../skills/artube-math-mechanics/references/combinations.md).

| # | Combination | Why it fights | Do |
|---|---|---|---|
| 1 | Several count-to-a-threshold mechanics in the base game | Each rare result has its own tease budget, so each adds teases that mostly end with nothing. | Let one result own the tease. |
| 2 | A growing multiplier with retriggers | Two ceilings that stack: long features are also the ones with high multipliers. | Cap the spins, the retriggers or the feature win. |
| 3 | Two multipliers that multiply each other | A product has a far wider spread than a sum. Volatility and the tail jump at the same RTP. | Make one of them a sum. |
| 4 | A feature with a wide spread, sold as a buy | The price follows the mean, and a few large features hold the mean up. Most bought features pay less than the price. | Set a limit on such rounds before pricing. |
| 5 | An ante that adds teases and no chance | Scatters on the middle reels raise the tease rate and leave the chance at the last reel where it was. | Add them where they raise the chance. |
| 6 | Value shown and rarely collected | What the player saw and did not get is letdown by definition. | Raise the collect rate and lower the values. |
| 7 | A reveal with a long wait, in a game that already has dead spins | The wait is play time with no news. | Shorten the wait or split the reveal into stages. |
| 8 | More steps to fix a flat game that already disappoints | The extra travel arrives with the same amount of extra bad news. | Decide first whether pace or payoff is missing. |
| 9 | Two features that share one RTP | Each takes its share from the base game or from the other. | Give each a budget before simulating. Decide which feature is the game. |
| 10 | Small wins that make the hit rate look good | A win below the stake is a loss shown as a win. | Move that money to payouts of 1 stake or more. |
| 11 | Pays off the platform grid | Artube pays on a 0.10× step at Bet Factor 1: one pay of 0.15× puts the whole mode on a finer step. A mode may have at most 10,000 distinct multipliers, and products create a great many. | Choose pays on a coarse grid, or agree a Bet Factor with Artube. |
| 12 | Growth with no limit against the win cap | The cap removes the far tail and RTP with it. Measure the rate of capped rounds. | Stop the round at the cap in the simulator. Never clip a payout afterwards. |
| 13 | Strip-order mechanics on a generator with no strips | Nothing "comes into view next" without a strip. | Write a strip model first. |

## 7. How to choose

1. Start from the brief: target feel, targets as numbers with limits, an RTP budget, pressure limits.
2. Check the status of each candidate (section 2), read its library entry and check the cost in
   the client (section 3). Refuse early and offer the nearest variant.
3. Give it a role and write its expected effect as a hypothesis with the number that will confirm it.
4. Check each pair and the combinations (sections 5 and 6).
5. Give each mechanic a line in the RTP budget. A mechanic you cannot price is one you cannot ship.
6. Get the shortlist approved before anyone writes a simulator. Then build, analyze and compare.

Ask a person first when a mechanic needs a new event, a refusal changes the idea, two features
compete for the same RTP, more than one mechanic has a tail with no cap, or the mechanic sits near
a market rule (near misses built into the reels, wheels whose segments look even and are not, wins
below the stake shown as wins). Use the library's ids (`sticky-wild`). Trade names are lookup keys:
nothing generated for a game (code, config, rules text, reports) carries a third-party name.
