# The metrics an agent reads

Definitions: `docs/guides/METRICS.md`. "Id" is the `--targets` key (`<id>` or `<mode>.<id>`),
"Field" the path under the mode in `report.json`. X is the payout of a round, money in stakes.
Test game values are references, never targets. Limits: [issues-to-fixes.md](issues-to-fixes.md).

| Id | Field | What it is | Bad when | Test game |
|---|---|---|---|---|
| `rtp` | `payout.rtp` | E[X] ÷ price | It differs from the design RTP: the simulation or the weights are wrong. | 96.1% |
| `volatility` | `payout.volatility` | SD(X) ÷ price | Above the brief. Move RTP from rare large wins to frequent small ones. | 9.1 |
| `hitRate` | `payout.hitRate` | P(X > 0) | Read it with `realWinRate`. | 54.9% |
| `realWinRate` | `payout.realWinRate` | P(X ≥ price) | Low, with long dry spells. | 15.0% |
| `ldwRate`, `ldwMoney` | `payout.ldwRate`, `payout.ldwMoney` | P(0 < X < price), and the share of the RTP those rounds pay | Large: the screen shows a win while the balance falls. | 39.9%, 12.7% |
| `tail100` | `payout.tail[]` at x = 100, `payout.rtpWithoutTail` | Share of the RTP from wins of 100 times the price or more | Outside the range of the brief. Most players never get that part. | 27.1% |
| `tierEntropy` | `payout.tierEntropy`, `payout.tiers[]` | −Σ s × log(s) ÷ log(B) over the paying tiers | Near 0: one tier pays almost everything. | 0.92 |
| `maxWin` | `payout.maxWin`, `maxWinProbability`, `winCap` | Largest payout | Above the cap, or never reached. | none |
| `drySpellP90` | `payout.drySpell` | Rounds between two real wins, 90th percentile | Above the brief. | 14 (median 4) |
| none | `payout.convergenceRounds`, `rtpError` | Rounds needed for that RTP error | More rounds than were simulated. | 3.45 million for 1% |
| `triggerRate` | `events.triggerRate`, `waitMedian`, `waitP90` | P(feature starts) | Long waits, sessions with no feature. | 1 in 151 |
| `featureShare` | `events.featureShare`, `events.baseRtp` | Share of the RTP from the feature | The base game returns too little between features. | 45% |
| `meanFeatureWin` | `events.meanFeatureWin`, `medianFeatureWin` | Mean feature win | Read it with `meanToMedian`. | 65 |
| `dudRate` | `events.dudRate`, `dudThreshold` | Features that pay less than the dud threshold | Above the brief. | 16% |
| `meanToMedian` | `events.meanToMedian`, `belowMeanRate` | Mean feature ÷ median feature | Far above 1: a few large features hold the mean up. | 1.84 |
| `refund` | `events.refund`, `events.waitCost` | P(feature win ≥ wait cost). Wait cost = (1 − base RTP) ÷ trigger rate | Low: a feature seldom pays back the wait. | 28%, wait cost 71.1 |
| `payoutCentroid` | `events.payoutCentroid` | When the money arrives in the feature: 0 at the start, 1 at the end | Near 1: the money comes at the very end. | 0.66 |
| `effectiveMultiplier` | `events.effectiveMultiplier` | Feature wins ÷ the same wins at multiplier 1 | High: the multiplier step is the strongest control. Change it in small amounts. | 8.3 |
| `lengthElasticity` | `events.lengthElasticity`, `lengths[]` | d log(feature value) ÷ d log(free spins), estimated from the books | Finding `length-elasticity`. | 1.91 |
| `teaseRate` | `events.teaseRate` | P(tease) | High with a low `conversion`. | 4.4% |
| `conversion` | `events.conversion`, `teaseProduct`, `teaseMoments[]` | P(feature given a tease). `teaseMoments[]` gives the chance p and the uncertainty 4 × p × (1 − p) after each reel | Low. A small chance before the last reel is a weak tease. | 15% (9.2% before the last reel) |
| `blankTeaseRate` | `events.blankTeaseRate`, `blankTeaseShare` | Teases that pay less than the price: share of all rounds, and of the teases | Above the brief. | 3.5% |
| `travel` | `belief.travel` | Σ of the sizes of the news in a round | Low per minute: the game is flat. | 4.25 |
| `letdown` | `belief.letdown` | max(0, highest belief before the end − X) | Much letdown with little delight: promises are not kept. | 1.31 |
| `delight` | `belief.delight` | max(0, X − highest belief before the end) | Read it with `letdown`. | 0.34 |
| `tingle` | `belief.tingle` | Σ delight ÷ Σ letdown over the rounds with a tease | Finding `tingle`. | 0.59 |
| `form` | `belief.form` | Mean step up ÷ mean step down | Below 1: many small steps up, few large steps down. | 2.1 |
| `featureVarianceShare` | `belief.featureVarianceShare`, `steps[]`, `byGroup[]` | Share of the variance released in the feature, and by each step | One step releases almost everything. | 65% |
| `thrillPerMinute` | `belief.thrillPerMinute` | 60 × E[travel] ÷ E[seconds] | Low. | 94 |
| `lossPerMinute` | `belief.lossPerMinute` | 60 × price × (1 − RTP) ÷ E[seconds] | Above the brief. | 0.87 |
| `thrillPerStakeLost` | `belief.thrillPerStakeLost` | E[travel] ÷ (price × (1 − RTP)) | A mode below the base mode (`mode-efficiency`). | 108 |
| none | `belief.budget`, `released`, `goodNews`, `badNews` | Var(X) against E[Σ news²], and good news against bad news | A pair differs: the record is wrong. Fix the reader. | 88.0 and 89.2 |
| none | `belief.largestStepShare`, `oneStepRounds` | Largest news ÷ travel | Near 1: the result is known in one step (`one-step`). | none |
| `deadSteps` | `prospect.deadSteps` | Share of the stages played after the result is decided | Finding `dead-steps`. | not given |
| `hopeTime` | `prospect.hopeTime` | Share of the stages played with belief at 2 or more times its start value and an open result | Finding `little-hope-time`. | not given |
| `dreamTime` | `prospect.dreamTime`, `prospect.dreamCloses` | Share of the stages played while a win of 100 times the price is still possible | Finding `dream-closes-early`. | not given |
| `evenness` | `prospect.reveal[].evenness`, `effectiveSteps` | `effectiveSteps` (1 ÷ Σ share²) ÷ the stages that release anything. 1: equal steps. Near 0: one jump | Findings `uneven-reveal`, `one-jump`. | not given |
| `featureTopShare` | `prospect.feature.topShare` | Share of the feature's money that the best 10% of features take | Low: `no-ceiling`. High with low `featureDelivers`: `no-floor`. | not given |
| `featureDelivers` | `prospect.feature.delivers` | Features that pay at least half of the mean feature | Finding `no-floor`. | not given |
| `deadTime` | `audit.deadTime.time` | Play time in the types of round with little news | Finding `dead-time`. | 60% |
| `halfLife` | `sessions.halfLife` | Median minutes for the bankroll to fall to half | Shorter than the brief. | 5.5 |
| `lasting` | `sessions.lasting`, `survival[]` | Sessions in play when the clock ends | Too low for the brief. | 31% |
| `peakEnd` | `sessions.peakEnd` | ½ × min(largest win, 5 × bankroll) ÷ bankroll + ½ × net ÷ bankroll | Low. | 0.37 |
| `noFeatureSessions` | `sessions.archetypes.list[]` | Sessions in the archetype "No feature" | A large share. | 26% |

Identities to check by hand:

- `realWinRate` + `ldwRate` = `hitRate`.
- Base RTP + trigger rate × mean feature win = RTP.
- Mean session result = −price × (1 − RTP) × mean number of rounds. At a fixed RTP a design cannot change the mean loss of a session, only how much feel the player gets for it.

Travel measures how much the round tells the player: pull, not pleasure.
