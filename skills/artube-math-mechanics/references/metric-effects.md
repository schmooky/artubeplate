# What a mechanic does to the metrics

Source: Ludomancy Parts 4 to 6 and 10. Ids per shape and roles per family are inferred: a
hypothesis to measure. Numbers belong to the series' one test game, never targets. `dₜ` is the
news of step t: the change of belief (the mean payout of the books that agree with the screen).

## Three budgets no mechanic can beat

| Budget | Law | What it means for a choice of mechanics |
|---|---|---|
| Variance | `E[Σ dₜ²] = Var(X)` (Part 4, law 2) | The paytable and the weights set the variance of a round. A mechanic decides at which step it is released. Only a change to the payouts changes the total. |
| Good news = bad news | `E[Σ dₜ⁺] = E[Σ dₜ⁻] = E[travel] ÷ 2` (Part 5) | More steps give more travel and as much extra bad news. Hope added in one place is letdown added in another. |
| Teases | `P(tease) × P(feature \| tease) = P(feature)` (Part 5) | At a fixed feature rate, more teases means each tease converts less often. Holds when every trigger passes through a tease. |

## The eleven shapes

A shape is a pattern in the path of belief; a game is a sum of shapes (the test game: base spin a
Baseline with a Gate, feature a Fuse with a Ratchet). Read the belief paths before naming one.

| Shape | In one line | Model in the series, with the variance each step releases | Library ids expected to carry it (inferred) | Its dial | It moves |
|---|---|---|---|---|---|
| Baseline | One step shows the whole result. | One spin with a paytable. | The pay rules alone: `fixed-paylines`, `ways-243`, `cluster-pays`, `pay-anywhere` | The paytable ladder. | Hit rate, wins below the stake, volatility. |
| Reveal | Set early, shown late. Silence in between. | Mystery symbols, then the reveal: 24% at the landing, then nothing, then 76%. | `uniform-mystery-symbol`, `pre-spin-stack-fill`, `ways-adding-reveal`, `hidden-until-end-values`, `pick-one-bonus`, `bonus-wheel` | Reveal weights, number of hidden cells. | Time with no news. One late step that decides. |
| Gate | A count must reach a threshold. Ends in a jump or a cliff. | Scatters reel by reel: 3%, 8%, 13%, 23%, 52% over 5 reel stops. | `scatter-symbol`, `set-scatters`, `super-scatter`, `unlock-by-win-chain`, `full-board-jackpot`, `pick-to-match-jackpot`, `charge-meter` | Per-reel chance of the counted symbol. | Teases, blank teases, letdown, news timing toward the end. |
| Fuse | A counter of chances left. A hit resets it. A good round is a long round. | Hold and win with 3 lives: 53% at the first step, then falling. | `hold-and-win`, `reset-respin-counter`, `cash-symbol`, `sticky-cluster-respin`, `triggered-respin`, `free-spin-retrigger`, `extra-spin-symbol`, `spins-per-win`, `strike-counter` | Hit chance per step, reset size. | Length of the round, extension, tail from long rounds. |
| Ratchet | A state that only moves one way. Each good step makes later ones larger. | Free spins, multiplier +1 per winning spin: 8.6% at the first free spin, rising to 12% at the tenth. | `sticky-wild`, `uncapped-cascade-multiplier`, `running-bonus-multiplier`, `per-symbol-multiplier`, `level-up-multiplier`, `collection-level-up`, `growing-footprint-wild`, `extending-reels`, `persistent-cell-marks`, `multiplier-spot` | The step, the start value, a cap. | Self-feeding, amplitude, money late in the feature, length elasticity. |
| Chain reaction | A good step makes the next good step more likely. Runs. | Cascades, each paying more. | `cascading-wins`, `super-cascade`, `capped-cascade-ladder`, `doubling-cascade-multiplier`, `appended-reels`, `destructible-blockers`, `cell-subdivision`, `bomb-wild`, `unbreakable-wild` | Refill weights, ladder steps. | Number of steps, runs, extension. |
| Lens | A random factor independent of timing. Same steps, larger. | A random multiplier with mean 1 per win. | `multiplier-wild-multiplicative`, `multiplier-wild-additive`, `random-per-spin-multiplier`, `multiplier-wheel`, `side-modifier-reel`, `post-win-multiplier-chance`, `duel-wild-reel`, `coin-multiplier` | The spread of the factor table. | Volatility up, RTP unchanged: `Var(X) − Var(Y) = Var(M) × E[Y²]`. |
| Bank | Value shown before it is paid. Some of it can be lost. | Coins land, a collector pays them: about 4% for the first spins, rising to 30% at the last. | `collector-symbol`, `collect-to-pot`, `moving-collector`, `golden-square`, `collect-then-deploy`, `multiplier-symbols-summed` | The collect rate. | Forfeit: shown value that is never paid. |
| Mutation | Many small changes after the stop. No step decides. | 14 small changes. | Chains of `type-transform`, `neighbour-transform`, `value-tier-upgrade`. Also `trail-bonus`, `plinko-bonus` | Number and size of the changes. | News steps, evenness. Little amplitude. |
| Window | The first step sets the size of the board. Same centre, new width. | A small or a large screen, same mean. | `random-reel-heights`, `variable-ways`, `row-expansion`, `multi-symbol-cells` | The height or size table. | Volatility through the frame, with the pays unchanged. |
| Valve | A bet mode: higher price, different odds, same RTP. | An ante of 2 stakes. | `ante-bet`, `bonus-buy`, `buy-menu`, `guaranteed-symbol-bet`, `bet-level-features`, `max-win-buy` | The price and what it changes. | Start value, loss per minute, thrill per stake lost. |

## The nine axes of a target feel

Pace (`thrillPerMinute`), tease (`teaseRate`, `meanTeaseReels`), tingle, compounding
(`lengthElasticity`), back-loading (`payoutCentroid`), tail (`tail100`), blank exposure, drain
(`lossPerMinute`, `halfLife`), rhythm (steps per round, chain length).

## Effect and usual role by family

Role: the usual channel role (`prospect.channels[].role`) from `docs/guides/FEEL.md`, section 7, of
the artubeplate repository. A dash: none assigned, read the report. Watch: the first number that shows a problem.

| Family | Usual role | Variance goes to | Teases | Level 0 effect | Watch |
|---|---|---|---|---|---|
| Pay rule alone | floor | The reel stops. | None. | Sets hit rate, the share of wins below the stake, the lower tiers. | Wins above 0 and below the stake. Tier entropy. |
| Scatter trigger into a feature | pace | The last reel and the feature (test game: 35% at the reels, 65% in the feature). A slow, separate stop of the last reel is a step of its own: cliff share up, news later. | Owns the tease budget of the game. A scatter moved from the first reel to the last at the same feature rate: fewer teases, a larger chance in each. | Moves RTP from the base game into a rare event. A more frequent feature: fewer sessions end before any feature (35% to 16% across the grid of Part 10), slightly fewer last 30 minutes, more thrill per stake lost. | Wait cost and refund. Blank teases. Tingle. |
| Retriggers, extra spins | pace | Later in the feature. A higher retrigger chance raises extension. | Inside the feature only. | The tail grows fast as `p × k` nears 1. | `length-elasticity` (limit retriggers). Spins played. |
| Growing multiplier | ceiling | The last spins (test game: the last 3 of 10 free spins release 54%, against 29% with no growth). A larger step raises self-feeding and amplitude. | None. | Tail share up. Mean far above median. More features that pay little. More free spins or a larger step: more thrill per stake lost, fewer sessions that last, higher volatility. | Effective multiplier. Payout centroid. Dud rate. |
| Sticky or growing wilds | ceiling | Late spins. The first spins decide which feature you get. | None. | Features split into runaways and duds. | Dud rate. Mean-to-median ratio. |
| Random multipliers | ceiling | The same steps, larger. | None. | Volatility up at the same RTP. Products are much worse than sums. | Tail share at 100×. Rate of capped rounds. |
| Cascades, and cascade ladders | none without a ladder, ceiling with one | Many steps. The round is longer when it goes well. A ladder moves the variance to the late links. | None of their own. | The RTP lives in the chains. Hit rate counts the whole chain. Doubling makes a few long chains carry a large share. | RTP by chain length. Wins below the stake. The cap. |
| Hold and win | floor (the coins), pace (the counter) | Spread over the respins, front-loaded. | The coin count that triggers it is a second gate. | A full board sits far in the tail. | Respins played. Full-board rate. Forfeit if coins can be lost. |
| Collectors, payers | ceiling | The step where the collector lands. | None. | A late collector on a crowded board is the tail. | Collect rate × mean pot. Forfeit. |
| Mystery reveals | pace at the reveal, dead in the wait | The reveal step. | None, but the wait is time with no news. | The top symbol on many cells is the tail. | Time share against news share of these rounds. |
| Variable frame | pace | Step 1 changes the width, later steps the centre. | None. | Volatility follows the height table. | Distribution of ways. RTP by ways band. |
| Modifiers after the stop | - | Small steps after the reels. | None. | `random-wild-reels` is pure volatility. | RTP share and rate of each modifier. |
| Wheels and picks | - | One step (wheel, single pick) or a fuse (pick until a stopper). | None. | Prize weights set the volatility. | Mean prize × trigger rate. Odds the art suggests. |
| Ante | - | Same shapes, more often. | More teases. Scatters added on the middle reels only do not raise the chance at the tease (test game: tingle 0.59 base, 0.46 ante). | Same RTP at a higher price. | Tease conversion per mode. Loss per minute. |
| Bought feature | - | All in the feature, no base steps. | None. | Every round pays, most below the price (test game: 71% of bought features paid less than the price). | Dud rate at the price. Thrill per stake lost against the base mode. |
| Fixed jackpots | ceiling | The last pick or coin. | A pick-to-match order shows near misses. | Much RTP on a very rare event. | Tier rates. Tier entropy. Tail share. |
| Compensation on losing spins, minimum-pay rule | floor | Compensation: the stop. Minimum pay: unchanged. | None. | Compensation: hit rate up, sessions smoother. Minimum pay: fewer wins below the stake, lower hit rate, higher volatility. | Wins below the stake. Hit rate. Dry-spell 90th percentile. |
| Round cap | - | Removes the far tail. | None. | Volatility down a lot, RTP down a little. | Rate of capped rounds. RTP with and without the cap. |
