# Combining mechanics: roles, verdicts, conflicts

Give every mechanic one role, decide for every pair how it pays together, then check the
conflicts. None of it replaces a measurement. The limits of the findings named here are in the footer of every report ("Limits of the smaller
findings on the round"); set your own with `--feel`.

## Roles and verdicts

Role (`prospect.channels[].role`), from the mechanic's share of money and of news: `floor` (money
at least 1.5 × news: pays steadily), `ceiling` (news at least 1.5 × money: the big swings), `both`,
`pace` (under 2% of the money, 2% of news or more: teases, counters), `dead` (under 2% of money
and of news, and less of each than its share of the steps). Verdict (`prospect.pairs[].verdict`): correlation of the two
payouts over rounds with both, 0.3 or more `stack`, −0.3 or less `trade`, else `add`. Usual role
per family: [metric-effects.md](metric-effects.md).

| Verdict | The two mechanics | Expectation becomes | Use it when |
|---|---|---|---|
| `stack` | Pay in the same rounds. One multiplies or feeds the other. | Explosive: a good round is good twice. | The pair is the ceiling and something else holds the floor. |
| `add` | Pay independently. | Neutral: each keeps its own feel. | Each mechanic already has the feel you want. |
| `trade` | One pays when the other does not. | Even: one covers for the other. | The pair is the floor. |

## Four recipes

What each feel word means: `docs/guides/FEEL.md` of the artubeplate repository.

| Recipe | Example | Feature feels | Findings that warn when it tips over |
|---|---|---|---|
| A floor and a ceiling | Coins that always pay their value, and a rare collector or jackpot cell that pays the board many times. | `swingy`: something every time, a lot sometimes. | `no-floor`, `cliff-end`, `anticlimax` |
| Two ceilings | A growing multiplier with retriggers, or two factors that multiply each other. | `explosive`, brutal: most features give nothing. | `all-explosive`, `no-floor`, `mechanics-stack`, `dud-rate`, `feature-skew`, `length-elasticity` |
| Two floors | Line wins with scatter pays, or coins of similar value with no special. | `reliable`, flat: the game cannot surprise. | `all-reliable`, `no-ceiling`, `dream-closes-early`, `little-hope-time` |
| A pace mechanic in front of a ceiling | A scatter count, a counter or a trail that leads to a rare large prize. | Anticipation without money. | `tingle`, `blank-teases`, `spoiler`, `dead-mechanic`, `cliff-end` |

## Combinations against the feel

| # | Combination | What happens and why | Shows as | Do |
|---|---|---|---|---|
| 1 | Several count-to-threshold mechanics in the base game: scatters for free spins, coins for hold and win, symbols for a jackpot pick. | Several pace channels. Each rare result has its own tease budget, `P(tease) × P(result \| tease) = P(result)`, and most teases of a rare result are blank. | `tingle`, `blank-teases`. Blank teases as a share of spins. A round type with much news and almost no money. | Let one result own the tease. Trigger the others with no visible count (`random-feature-trigger`), or count them where a tease converts often (fewer reels left to wait for). |
| 2 | A growing multiplier with retriggers: `uncapped-cascade-multiplier`, `running-bonus-multiplier` or `per-symbol-multiplier` with `free-spin-retrigger` or `extra-spin-symbol`. | Two ceilings that stack: a Ratchet inside a Fuse. Long features are the ones with high multipliers. An additive multiplier alone makes the feature value grow almost with the square of its length. A geometric one has no limit. | `length-elasticity`, `feature-skew`, `dud-rate`, `tail-share`, `all-explosive`, `no-floor`, `mechanics-stack`. | Cap the spins or the retriggers, or slow the multiplier. Cap the feature win, and leave the multiplier free, when the multiplier is the idea of the game. |
| 3 | Two multipliers that multiply each other: `multiplier-wild-multiplicative` with `per-reel-multiplier`, a cascade ladder with multiplier symbols, a coin multiplier on top of payers and collectors. | A stack of ceilings: a Lens on a Ratchet or on another Lens. The variance added is `Var(M) × E[Y²]`, and a product has a much wider spread than a sum. | `mechanics-stack`, `tail-share`, `payout-at-cap`. Volatility jumps at the same RTP. Distinct payouts per mode approach 10,000. | Make one of them a sum. Weight the factor table hard toward small values. Check the largest product against `maxWin`. |
| 4 | A feature with a wide spread, sold as a buy (`bonus-buy`). | An explosive feature with no floor, at a price of `mean ÷ RTP`. A few large features hold the mean up, so most bought features pay less than the price. Test game: 71% did, and the buy gave the least thrill per stake lost of the three modes (60, against 108 for the base game). | `buy-below-price`, `mode-efficiency`, `no-floor`. Bankroll half-life in the buy mode. | Set a limit on duds before pricing. Consider a buy version with a narrower spread (more spins, slower multiplier). Report the number in the rules review. |
| 5 | An ante that adds teases and no chance: `ante-bet` built by adding scatters to the middle reels. | More pace, no more ceiling. The tease rate rises with the price and the chance before the last reel stays. Test game: tease rate 4.4% to 11.4%, chance before the last reel 9.2% in both, tingle 0.59 to 0.46. | `tingle`, `tease-chance`. Conversion per mode. | Add the scatters where they raise the chance at the tease (the last reels). Report the reliability of the tease for each mode. |
| 6 | Shown value that is rarely collected: coins or multiplier symbols that land often with a collector that lands rarely (`collect-to-pot`, `collector-symbol`, `multiplier-symbols-summed` on losing sequences). | A floor that is shown and never paid: the Bank. Value the player saw and did not get is letdown by definition. | Forfeit (value shown and never paid ÷ value shown), from your generator. Letdown high with delight low. `cliff-end` on the collect chain. | Raise the collect rate and lower the values, or show values only where they will pay. |
| 7 | A reveal with a long wait: `uniform-mystery-symbol` or a wheel with a slow build-up, in a game that already has dead spins. | A dead stretch in front of one result. Between the landing and the reveal nothing changes the value of the round. | `dead-time`, `dead-mechanic`, `one-jump`. | Shorten the wait, or split the reveal into stages that each carry part of the result, the largest factor last. |
| 8 | More steps to fix a flat game that already disappoints: cascades, respins or a walking wild added because travel per minute is low. | More pace and no more payoff. Splitting one step into two never lowers travel, and good news equals bad news. | Travel and letdown rise together. Tingle is unchanged or lower. | Decide first which is missing, pace or payoff. Read letdown after every change. |
| 9 | Two features that share one RTP: free spins and hold and win, both triggered from the base game. | `base RTP + Σ (trigger rate × mean feature win) = RTP`. Each feature takes its share from the base game or from the other: one becomes rare or small, or the base game dries up. | `refund`, `no-feature-sessions`. The base game's own RTP far below the mode's. | Give each feature a budget line before simulating. Ask the human which feature is the game. |
| 10 | Small wins that make the hit rate look good: low symbols on many lines, cascades that pay a few hundredths. | A floor made of losses shown as wins. Test game: 40% of rounds were such wins and they used 13% of the money. | `ldw`, `dry-spell`. Real-win rate far below the hit rate. | Move that money to payouts of 1 stake or more, or apply `minimum-pay-rule` and accept the lower hit rate. |

## Combinations against the platform

| # | Combination | Why | Shows as | Do |
|---|---|---|---|---|
| 11 | Fine-grained pays against the payout step: many lines with small line pays, or per-way pays on a large ways grid. | Artube pays whole cents on a 0.10× step at Bet Factor 1.0. A pay of 6 line bets on 40 lines is 0.15× and puts the whole mode on a 0.05× step. The showcase set does this and gets a `payout-step` warning with Bet Factor 2.0. | `payout-step` in `artubeplate math validate`. | Choose pays so that every total is a multiple of 0.10× (on 40 lines: line pays in multiples of 4), or have the human ask the Artube account manager for the Bet Factor. |
| 12 | Any product of win sizes and factors against the multiplier limit. | A mode may have at most 10,000 distinct multipliers, and rows that share a multiplier share one weight. | `distinctMultipliers` in `artubeplate math stats <dir> --json`. The `weights-distinct` error of `artubeplate math validate`. | Design payouts on a coarse grid. If you snap payouts when reducing rounds to rows, the book must still add up to its row: `artube-math-build`. |
| 13 | Growth with no cap (entries 2 and 3) with `maxWin` set. | The cap clips the tail and takes RTP with it. Stop the round at the cap and never clip the payout afterwards, so the events of the book still add up. | `payout-at-cap`. RTP measured with and without the cap. | Keep enough capped books in the set to match the measured rate. A cap reached often is a design error. A cap never reached is a rules-text problem. |
| 14 | Strip-order mechanics on the showcase generator: `stacked-symbols`, `stepping-stack`, `auto-nudge`, `nudging-multiplier-wild`, `virtual-reel-mapping`. | The generator samples each cell from a weight table. It has no strips, so nothing "comes into view next". | The mechanic cannot be simulated. | Write a strip model for the game before you promise these. |
