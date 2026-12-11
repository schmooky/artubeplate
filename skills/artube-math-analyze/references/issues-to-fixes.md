# Findings: what is wrong, what the player feels, what to change

One row per id of `issues[]` in `report.json` (source: `packages/core/src/analyze/issues.ts`,
`feel.ts`). Each finding carries `message`, `feel`, `knob` and `where`: for an id not listed here,
use those. This table is the only place in the skills that states the limits.

Sev: E error, W warn, I info. Level: data (the numbers cannot be trusted yet), 0 payouts, 1 events,
2 belief, audit, 3 sessions, prospect. Law: the feel law of `docs/guides/FEEL.md` section 3. An I row
that starts with "Reports" is a number to read against the brief, a defect only when the brief or a
baseline says so. Prospect limits are library options (`feel` in `analyzeMath`, `FEEL_LIMITS`); the
CLI has no flag for them.

| Id | Sev | Level | Law | What is wrong | The player feels | Change to test |
|---|---|---|---|---|---|---|
| `rtp-declared` | E | data | | Mean payout ÷ price is more than 0.5 points from the declared RTP. | Another RTP than stated. | Reweight to the target, or correct the declared RTP (`artube-math-build`). |
| `payout-above-cap` | E | data | | A book pays more than `settings.config.maxWin`. | The set breaks the rules. | Stop the round at the cap in the generator. |
| `check-T4`, `check-T6`, `check-L13`, `check-L34`, `check-L39` | E | data | | An exact test of the calculation fails. | Nothing: the kit is at fault. | Report it with the folder. |
| `no-events` | I | data | | No book has events the reader understands: level 0 only. | Unknown. | Write each step as an event (`artube-math-build`, `references/analyzable-books.md`). |
| `unreadable-books` | W | data | | Some books have no readable events: they count as one step. | Unknown. | The same. |
| `unexplained-payout` | W | data | | The events of a book do not add up to its row. | Money no step shows. | Correct the generator or add the paying event to `stepEvents`. |
| `feature-no-spins` | W | data | | A feature starts with no free spins. | Unknown. | Correct the generator. |
| `small-set` | I | data | | Fewer than 10,000 books. | Levels 1 to 3 describe few books. | Simulate more, keep more books per payout. |
| `law-1` | W | data | 1 | Test T2 fails: a step is good news on average. | Belief numbers cannot be trusted. | Add the missing fact (multiplier, counter, sticky symbol) to the key, or more books. |
| `law-2` | W | data | 2 | Test T3 fails: the step shares do not add up. | The same. | A step is missing or the last `paid` is not the payout: fix the reader. |
| `small-groups` | W | data | | Over 10% of the news comes from belief groups under `minGroupBooks` books. | Belief is noisy. | Fewer facts, or more books per payout. |
| `feature-clusters` | W | data | | Under 90% of feature rounds sit in clusters of their own (T7). | The audit mixes round types. | Raise `--k`, or `cluster.starts` in the library. |
| `lloyd-gap` | W | data | | The clustering is over 10% worse than Lloyd k-means (L38). | The same. | The same. |
| `session-price`, `loss-two-ways` | W | data | | A session identity fails (T5, L32). | Session numbers cannot be trusted. | Correct the durations or session settings. |
| `target-<metric>` | W | any | | A `--targets` limit is missed. | See that metric's row. | One knob, RTP corrected with a second, measure again. |
| `ldw` | I | 0 | | Reports rounds paying above 0 and below the price. | A loss shown as a win. | Raise the smallest pays to the stake or remove them. |
| `buy-below-price` | I | 0 | | Reports bought rounds paying less than their price. | Paid for the feature, got less back. | A narrower feature: more spins, a slower multiplier. |
| `tail-share` | I | 0 | | Reports the RTP share of wins of 100× or more. | Large: a few rounds carry the game. Small: nothing to chase. | Move weight between the tail and smaller wins. |
| `tier-entropy` | I | 0 | | One win tier pays 90% or more of the RTP. | Every win is the same size. | Move RTP to the other tiers. |
| `dry-spell` | I | 0 | | Reports the gaps between real wins. | Long runs with no real win. | Raise the real-win rate, keep the RTP. |
| `payout-at-cap` | I | 0 | | Reports books paying exactly the cap. | The largest wins are cut short. | Read those books. |
| `feature-wait` | I | 1 | | Reports the trigger rate and the median wait. | Many sessions never see the feature. | Raise the trigger rate, lower the mean feature win. |
| `refund` | I | 1 | | Reports the features that pay back the cost of the wait. | The feature does not cover what it cost to reach. | Raise the base RTP or the trigger rate. |
| `tease-budget` | I | 1 | 1 | Tease rate × conversion differs from the feature rate by over 1%. | Some features start with no tease. | Nothing: read the tease numbers with this in mind. |
| `dud-rate` | I | 1 | | Reports features paying under `dudThreshold` (10× the price). | The feature came and paid nothing. | More spins, a smaller multiplier step. |
| `feature-skew` | I | 1 | | Reports a mean feature win above the median. | Most features fall short of the average. | A slower multiplier law. |
| `length-elasticity` | W | 1 | | Feature value grows with its length at elasticity 2 or more. | Only long features count. | Limit retriggers. |
| `blank-teases` | I | 1 | | Reports teases paying under the price. | The reels promise and pay nothing. | Fewer teases, or a maximum. |
| `tease-chance` | I | 1 | | Reports the chance and uncertainty before the last reel. | Small: the tease is noise. | Move a scatter to the last reel. |
| `tingle` | W if blank teases exist, else I | 2 | 3 | Tingle under 1: letdown beats delight in tease rounds. | Teases annoy. | Fewer teases, or a chance nearer 50%. |
| `thrill-per-minute` | I | 2 | | Reports travel per minute. | Low: flat. | More steps with news, or shorter rounds. |
| `one-step` | I | 2 | | 99.9% or more of rounds have one step. | The result at once; nothing builds. | Show the result in stages, largest factor last. Check the reader first. |
| `mode-efficiency` | W | 2 | | A mode gives less travel per stake lost than the base mode. | The dearer mode buys less excitement. | Lower its price or add steps with news. |
| `dead-time` | W | audit | | Round types with news ÷ time under 0.5. | Time passes, nothing is learned. | Shorten or thin those rounds, or add news to them. |
| `bankroll-life`, `loss-per-minute`, `peak-end`, `no-feature-sessions` | I | 3 | | Reports sessions in play, cost per minute, peak-end score, sessions with no feature. | Short, draining, forgettable, never saw the feature. | Volatility, price, round length, trigger rate. |
| `dead-steps` | W | prospect | 4 | Over 15% of steps play after the result is decided. | The round is over and still plays. | End the round when decided, or give late steps a chance. |
| `one-jump` | W | prospect | 5 | One stage releases over 70% of the variance. | One moment decides, the rest is noise. | Split that stage, move one factor elsewhere. |
| `uneven-reveal` | I | prospect | 6 | Evenness under 0.35 (only when `one-jump` did not fire). | Flat stretches and one spike. | Make stage chances similar. |
| `anticlimax` | W | prospect | 7 | A chain of 3 or more links whose news falls, news centre under 0.35. | The peak comes first, then a slow letdown. | Largest factor to later links: a growing multiplier, rising values. |
| `cliff-end` | W | prospect | 8 | The last link brings over 60% of a chain's news. | Earlier links are filler. | Bank part of the result at earlier links. |
| `chain-rarely-continues` | I | prospect | 9 | A chain in 1% or more of rounds goes past link 1 under 10% of the time. Reel chains are skipped. | The second link never comes. | Raise the chance of one more link. |
| `chain-always-continues` | I | prospect | 9 | Reach-weighted chance of one more link over 97%. Fixed-length chains skipped. | The next link is a countdown. | Lower the chance or shorten the chain. |
| `no-floor` | W | prospect | 10 | The feature is explosive and under 25% of features pay half the mean. | Most features feel like nothing. | Values that always pay, a minimum, more spins. |
| `no-ceiling` | W | prospect | 11 | Best 10% of features take under 25% of the money and p90 is under 3× the median. | Nothing to dream about. | A rare step that multiplies the board: a collector, a jackpot cell. |
| `dream-closes-early` | I | prospect | 12 | In features under 100× the price, 100× is out of reach before 40% of the round (median). | The big win is gone early. | Let the ceiling land on any step; allow retriggers. |
| `little-hope-time` | I | prospect | 13 | Under 1% of steps are played with belief at 2× its start or more and the result open. | Nothing ever feels close. | A reliable cue ahead of the result, then a wait. |
| `spoiler` | I | prospect | 14 | A stage reached in 1% or more of rounds explains 90% of what remains with half the round left. | Known half way through. | Hold one factor back. |
| `blind-round` | I | prospect | 14 | Two or more stages before the end, none explaining 10% of what remains. | The result drops from nowhere. | Put the state on screen and in the events. |
| `dead-mechanic` | W | prospect | 15 | A mechanic other than `reels` takes 10% of the steps or more with under 2% of the money and of the news. | A pause. | Give it a result it can change, or cut it. If it pays, add its events to `stepEvents`. |
| `all-explosive` | W | prospect | 16 | Two or more paying mechanics (2% of money each), all explosive. | Brutal: most sessions see nothing. | Turn one into a floor. |
| `all-reliable` | I | prospect | 16 | Two or more paying mechanics, all reliable, wins of 100× under 2% of the RTP. | Flat: nothing surprises. | Turn one into a ceiling. |
| `mechanics-stack` | I | prospect | 17 | A pair with correlation 0.3 or more holds 20% or more of the variance. | Good rounds twice as good, others nothing. | Keep if it is the ceiling and a floor exists; else pay one when the other misses. |
| `mechanics-trade` | I | prospect | 17 | A pair with correlation −0.3 or less moves 10% or more of the variance. | Every round gets something, none stands out. | Keep if it is the floor; else let one multiply the other. |

Knobs, side effects, and whether reweighting can do it: `artube-math-tune`, `references/knobs.md`.
