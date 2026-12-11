# Feel-based slot design

How to design a slot from the feeling of each step, and how to check the design with
`artubeplate math analyze`. The ideas come from the Ludomancy series
(https://schmooky.dev/blog/ludomancy). The report fields are defined in [METRICS.md](METRICS.md)
and [../ANALYZER.md](../ANALYZER.md). The catalogue of mechanics is in [MECHANICS.md](MECHANICS.md).

## 1. The claim

Two games can have the same RTP and the same volatility and feel opposite.
RTP and volatility describe the payout of a finished round.
The player meets that payout one step at a time: a reel stops, a cascade refills, a coin lands.
Feel is the path of what the round seems worth, from the first step to the last.
Design that path first, then choose the paytable and the weights that pay for it.

## 2. Terms

| Term | Meaning |
|---|---|
| Belief | The fair value of the round after a step: the weighted mean payout of all books that agree with what the player has seen. |
| News | The change of belief at a step. Good news raises belief, bad news lowers it. |
| Travel | The sum of the sizes of the news over the round. |
| Letdown, delight | How far the payout ends below (letdown) or above (delight) the highest belief before the end. |
| Stage | One kind of step: "Reel 5", "Cascade 2", "Hold spin 3", "Collect 1". |
| Chain, link | Stages that share a name and differ by a number are a chain. Each of them is a link. |
| Mechanic | The rule a step belongs to (`BookStep.mechanic`): `reels`, `cascade`, `freeSpins`, `holdAndWin`, `collect`, `pick` or a name of your own. |
| Price | What one round of the mode costs, in stakes. |
| Prospect | The part of the report that describes each stage, chain and mechanic from the player's seat (`modes.<mode>.prospect`). |

The analyzer gives every stage, chain, mechanic and the feature one of four feel words.

| Feel | Who gets the value that is still to come | The player says |
|---|---|---|
| `reliable` | Most rounds get a fair part of it. | "I know roughly what I get." |
| `explosive` | A few rounds take most of it. Most rounds get little. | "Usually little, sometimes a lot." |
| `swingy` | Between the two. | "It can go either way." |
| `decided` | Nothing can change any more. | "It is over." |

## 3. The feel laws

Laws 1 to 3 are the laws of the series. A true set of books cannot break them, so their row says
what the player feels when a design ignores them. Laws 4 to 17 are rules the analyzer tests. The
limit of each finding is in section 4.

| # | Law | Broken or ignored, the player feels | Number in the report | Change to test | Finding |
|---|---|---|---|---|---|
| 1 | No step is good news on average. A cue cannot promise more than the result pays: rate × reliability is at most the chance of the result. | A cue that promises too much is paid back later as letdown of the same size. | `conversion`, `blankTeaseRate`, test T2 | Show the cue less often, or where it converts more often. If the test fails, fix the reader or the books. | `law-1`, `tease-budget` |
| 2 | The paytable and the weights fix the variance of a round. A mechanic only decides at which step it is released. | A mechanic added for excitement only moves it: one step gets louder and another goes quiet. | `reveal[].points[].share` (the shares add up to 1), test T3 | Change payouts or weights to change the size of the swings. Change the mechanic or the order of its stages to change when they come. | `law-2` |
| 3 | More steps give the same or more travel, and all good news is matched by the same amount of bad news. | Extra steps with nothing to win feel like teasing: the extra hope arrives with the same extra letdown. | `travel`, `letdown`, `delight`, `tingle`, tests T4 and L13 | Add a step only where it can still change the result. Read letdown after each change. | `tingle` |
| 4 | Every step can still change the result. | The player watches steps of a round that is already over. | `deadSteps`, `stages[].open` | End the round when it is decided, or give the late steps something to win: a retrigger, a late special. | `dead-steps` |
| 5 | No single stage decides the round. | Everything before the jump is noise. Everything after it is paperwork. | The largest `reveal[].points[].share` | Split the stage into stages that each multiply belief. Move one factor to another stage. | `one-jump` |
| 6 | The variance comes out in steps of similar size. Equal steps move belief the most. | Long flat stretches and one spike. | `reveal[].evenness`, `reveal[].effectiveSteps` | Make the chances of the stages similar. A stage that almost always passes carries no news. A stage that almost never passes carries all of it. | `uneven-reveal` |
| 7 | A chain builds. The largest step belongs at the end. | The peak comes first and the rest of the chain is a slow letdown. | `chains[].newsCentre`, `chains[].trend` | Move the largest factor to the later links: a multiplier that grows, values that rise, a special worth most on a full board. | `anticlimax` |
| 8 | The last link does not carry everything. | The links before the last are filler. The chain is one coin flip with a long wait. | `chains[].lastLinkNews` | Let earlier links bank part of the result, or show progress whose odds change with each link. | `cliff-end` |
| 9 | A chain goes on often enough to be expected and seldom enough to matter. | Too seldom: the second link never comes and the chain is decoration. Too sure: the next link is a countdown and no news. | `chains[].links[].next` | Change the chance of one more link: refill weights, hit chance per respin, retrigger chance. | `chain-rarely-continues`, `chain-always-continues` |
| 10 | An explosive feature has a floor. | Most features feel as if nothing happened. The trigger stops being good news. | `feature.delivers`, `feature.p10`, `feature.feel` | Add a floor: values that always pay, a guaranteed minimum, more spins with a slower multiplier. | `no-floor` |
| 11 | A feature has a ceiling. | The feature is a payment of a known size. There is nothing to dream about. | `feature.topShare`, `feature.p90` against `feature.median` | Add a rare step that multiplies what is on the board: a collector, a jackpot cell, a multiplier that can run. | `no-ceiling` |
| 12 | The dream stays open for most of the round. | The player sees early that the large win is gone. The rest is bookkeeping. | `dreamCloses`, `dreamTime`, `stages[].ceiling` | Let the ceiling mechanic land on any step, the late ones included. Allow retriggers. | `dream-closes-early` |
| 13 | Some of the round is played with raised belief and an open result. | Nothing ever feels close. | `hopeTime` | Put a cue with real reliability ahead of the result, then a wait before the result. | `little-hope-time` |
| 14 | The screen tells part of what comes next: never all of it early, never nothing. | All of it early: the round is known half way through. Nothing: the result drops from nowhere and no step means anything. | `stages[].foresight` | Spoiler: hold one factor back for a later stage. Blind: put the state on screen (counter, values, multiplier) and write it into the events. | `spoiler`, `blind-round` |
| 15 | Every mechanic earns its time with money or with news. | A pause. | `channels[].role` is `dead`, `channels[].time` | Give the mechanic a result it can change, shorten it or remove it. | `dead-mechanic` |
| 16 | The mechanics of a game hold a floor and a ceiling between them. | All explosive: brutal, most sessions see nothing. All reliable: flat, nothing can surprise. | `channels[].feel`, `channels[].role` | Change the role of one mechanic (section 8). | `all-explosive`, `all-reliable` |
| 17 | Two mechanics that meet in a round stack, add or trade. Choose which. | Stack: the good rounds are good twice and the others get nothing. Trade: every round gets something and none stands out. | `pairs[].verdict`, `pairs[].correlation`, `pairs[].varianceShare` | From stack to trade: let one mechanic pay when the other misses. From trade to stack: let one multiply the other. | `mechanics-stack`, `mechanics-trade` |

## 4. Limits

Defaults of the analyzer. Set the ones that have an option with `AnalyzeOptions.feel` or `--feel <file.json>`. This is the
only place in this guide that states them.

| Finding | Severity | Fires when | Option |
|---|---|---|---|
| `dead-steps` | warn | More than 15% of the steps are played after the result is decided. | `deadSteps` |
| `one-jump` | warn | One stage releases more than 70% of the variance (of the feature rounds when the mode has a feature, else of all rounds; 3 stages or more). | `oneJump` |
| `uneven-reveal` | info | Evenness is under 0.35, and `one-jump` did not fire. | `evenness` |
| `anticlimax` | warn | A chain of 3 links or more whose news falls (`trend` falling), with its news centre under 0.35. | none |
| `cliff-end` | warn | The last link brings more than 60% of a chain's news. | `cliff` |
| `chain-rarely-continues` | info | A chain in 1% of the rounds or more goes on after its first link in under 10% of the cases. `reels` chains are skipped. | `chainNextLow` |
| `chain-always-continues` | info | Weighted by reach over its links, one more link follows in more than 97% of the cases. `reels` chains and chains of one fixed length are skipped: a countdown on screen is no chance. | `chainNextHigh` |
| `no-floor` | warn | The feature is explosive and under 25% of features pay half the mean feature or more. | none |
| `no-ceiling` | warn | The best 10% of features take under 25% of the feature money and p90 is under 3 times the median. | none |
| `dream-closes-early` | info | In the features that stay under 100× the price, 100× is out of reach after under 40% of the round (median). | `dreamCloses` |
| `spoiler` | info | A stage reached in 1% of the rounds or more explains 90% of what remains with half of the round's steps or more still to come. | `spoiler` |
| `blind-round` | info | Two stages or more before the end, and none explains 10% of what remains. | none |
| `dead-mechanic` | warn | A mechanic other than `reels` has the role `dead` (section 7) and takes 10% of the steps or more. | none |
| `all-explosive` | warn | Two mechanics or more pay (2% of the money or more each) and all are explosive. | none |
| `all-reliable` | info | Two mechanics or more pay, all are reliable, and wins of 100 times or more hold under 2% of the RTP. | none |
| `mechanics-stack` | info | A pair with the verdict `stack` (section 8) adds 20% or more of the variance of the payout. | none |
| `mechanics-trade` | info | A pair with the verdict `trade` moves 10% or more of the variance of the payout. | none |
| `little-hope-time` | info | Under 1% of the steps are played with belief at 2 or more times its start value and an open result. | `hopeTime` |

The feel word, in this order: `decided` when nothing can vary (or a stage is open in under 5% of
its visits); `explosive` when the best 10% take `explosiveTopShare` (0.6) or more, or 70% or more
get nothing; `reliable` when `reliableDelivers` (0.6) or more get at least half the mean and the
best 10% take under 35%; else `swingy`. Change the limits with `--feel <file.json>` on the command
line, or the `feel` option in the library call.

Every finding in `report.json` carries `message` (what is wrong, with the number), `feel` (what
the player feels or misses), `knob` (what to change) and `where` (the stage, chain, mechanic or
pair it is about).

## 5. Read a round as a sequence

Every stage of a round is a cue, a wait or a result. A stage that is none of them is a dead step.

| Part | What it is | What makes it work | Number |
|---|---|---|---|
| Cue | A fact on screen that changes belief: a second scatter, a coin, a multiplier that went up. | The result can pay for it (law 1). The absence of a common cue is bad news, so a cue that shows often costs belief every time it stays away. | `stages[].news`, `stages[].foresight`, `teaseRate`, `conversion` |
| Wait | The steps between a cue and its result, while belief is raised and the result is open. | Good news comes first, then the wait. The wait is where the player holds the raised belief. | `hopeTime`, `stages[].open` |
| Result | The step that settles what was open. | It is the largest step, and the steps before it have told part of it. | `chains[].lastLinkNews`, `letdown`, `delight` |

A sequence of cues is a feed. Each stage the round passes multiplies belief by 1 ÷ (the chance
to pass it). Put the largest factor last: a factor releases more variance the later it is shown.

### The five questions at every stage

The player asks them at every stage. `prospect.stages[]` answers them over the rounds that reach
the stage (`reach` is the share of rounds that do). Money is in stakes.

| Question | Fields of `StageProspect` | How to read them |
|---|---|---|
| What is banked? | `banked` | Mean money the round has paid when the stage is over. It cannot be lost any more. |
| What do I hope for? | `hope`, `blank`, `delivers` | `hope`: mean of what the round still pays. `blank`: chance that nothing more is paid. `delivers`: chance that the rest pays at least half of `hope`. |
| How wide is it? | `spread`, `topShare`, `feel` | `spread`: SD of what is to come as a multiple of `hope` (0 is decided). `topShare`: share of `hope` that the best 10% of rounds take. |
| Is the dream still open? | `dream`, `ceiling`, `open` | `dream`: 99th percentile of what is still to come. `ceiling`: largest payout of a round that passes here, in prices. `open`: share of visits where more than one outcome is left. |
| Does the screen tell what comes next? | `foresight`, `next`, `news` | `foresight`: share of the remaining variance that the facts on screen explain. `next`: chance that the chain goes on. `news`: mean size of the news the stage brings. |

| Pattern at a stage | It feels like | Check |
|---|---|---|
| `banked` high, `hope` low | Cashing out. The good part is behind. | Right at the end of a chain. Early in a chain it is `anticlimax`. |
| `banked` low, `hope` high, `spread` large | Everything rides on what comes. | Needs a floor later, or `delivers` falls. |
| `delivers` high, `topShare` low | A promise that is kept. | Right for a floor. A whole feature like this is `no-ceiling`. |
| `open` near 0 | A step of a finished round. | `dead-steps` |
| `foresight` near 1 with stages left | The answer is on screen. | `spoiler` |
| `foresight` 0 before the last stage | A draw with a delay. | `blind-round` |
| `ceiling` under 100 early in the round | The large win is gone. | `dream-closes-early` |

## 6. Chains: what each link should feel like

A chain is healthy when the player at link k can form an expectation and the next link can still
change it. `prospect.chains[]` holds one entry per chain.

| Number | Meaning |
|---|---|
| `links[].reach` | Share of rounds that reach the link. |
| `links[].next` | Chance of one more link from here. |
| `links[].hope` | Mean of what the round still pays after the link, stakes. |
| `links[].pays` | Mean money of the link alone, stakes. |
| `links[].news` | Mean size of the news of the link, stakes. |
| `links[].lift` | Belief after the link as a multiple of belief before it, over the rounds that go on. |
| `newsCentre`, `moneyCentre` | Where the news and the money of the chain sit: 0 is the first link, 1 the last. |
| `lastLinkNews` | Share of the chain's news in its last link, over chains with 2 or more links. |
| `trend` | The size of the news from the first third of the links to the last third: `rising`, `flat` or `falling`. |
| `meanLinks`, `medianLinks`, `p90Links` | Links played, over the rounds that have the chain. |

| Chain | At link k the player expects | Numbers that show it | Healthy | Failure and finding |
|---|---|---|---|---|
| Cascades and refills | "I have k wins. A refill can bring one more, and each is worth more than the last." The refill is the cue, the evaluation is the result. | `next`, `lift`, `trend` | `next` holds or rises along the chain, so a run feeds itself. With a ladder, `lift` is above 1 and `trend` is `rising`. | The second cascade almost never comes: `chain-rarely-continues`. The first cascade pays the most and the rest are crumbs: `anticlimax`. The ladder pays only at its top step: `cliff-end`. |
| Free spins that count down | "N spins are left. Each is worth what the state is worth now." The count is known, so the news comes from what a spin pays and from the state that grows (multiplier, sticky wilds). | `hope` by link, `trend`, `newsCentre`, `lastLinkNews` | `trend` is `rising` and `newsCentre` is above 0.5: the late spins are worth more. A retrigger keeps the result open to the end. | The first spins decide which feature it is: `anticlimax`. Spins are played after the cap or with nothing left to win: `dead-steps`. The large win is out after a few spins: `dream-closes-early`. |
| Hold and win respins that reset | "The board is worth this much. I have lives left. A coin pays its value and resets the lives." A hit is good news twice: money and time. An empty respin costs a life. | `next`, `lift`, `hope`, `newsCentre` | `next` is high after a hit and falls with each empty respin. `lift` is above 1 on a hit. A late special (collector, multiplier, full board prize) pulls `newsCentre` toward the middle. | A plain counter releases most of its variance in the first respins: `anticlimax`. Everything rides on the full board: `cliff-end`. Respins run when no cell can improve: `dead-steps`. |
| Collect steps | "This value is on screen. It is mine when the collector lands." Shown value is hope until it is collected, then it is banked. | `pays`, `lift`, `hope` against `banked` of the stage | Each collect pays, and the pot refills, so `lift` stays at 1 or above. Collects happen at several links. | One collect at the end pays everything: `cliff-end`. The values are not written as events: `blind-round`. Collect steps move no money and no belief: `dead-mechanic`. |
| Picks and wheels | "These prizes are left. This pick takes one of them." A pick with the remaining prizes on screen is a cue for the next pick. A single wheel stop is one result. | `news` by link, `lastLinkNews`, `next` | Every pick changes what is left. The picks before the last carry part of the news. | One stop holds the feature: `one-jump`. Only the last pick counts: `cliff-end`. Picks are shown after the prize is fixed: `dead-steps`. |

Two rules apply to every chain. A link the books do not write as its own event cannot be seen: its
news lands in the last step (see `skills/artube-math-build/references/analyzable-books.md`). The
largest step belongs at the end, but one link that holds most of the news is a cliff: aim for news
that rises link by link.

## 7. Mechanics as channels

`prospect.channels[]` treats each mechanic as a channel and reports its shares of the time, the
money and the news. The shares of each kind add up to 1 over the channels.

| Role | Rule, from the channel's shares of money and news | The game needs it for |
|---|---|---|
| `dead` | Money and news each under 2% and each under its share of the time. | Nothing. |
| `pace` | Money under 2%, news 2% or more: teases, counters. | Anticipation between payouts. |
| `floor` | Money at least 1.5 × news: it pays more than it moves belief. | The promise that a feature pays something. |
| `ceiling` | News at least 1.5 × money: it moves belief more than it pays, the big swings. | The dream. |
| `both` | Anything else. | A game with one paying mechanic. |

The role says where the money and the news of a mechanic go. Its feel word (`channels[].feel`)
says how evenly it pays: a floor should also be `reliable` or `swingy`, a ceiling `explosive`.

The roles below are tendencies of the catalogue families. The report gives the role your books
measure.

| Family (examples from the catalogue) | Usual role | Why |
|---|---|---|
| Pay rule alone: `fixed-paylines`, `ways-243`, `cluster-pays` | floor | Many small wins on most paying spins. |
| Cash symbols with shown values: `cash-symbol`, `hold-and-win` | floor | Every coin pays its value. The total is a sum of many small draws. |
| Compensation and minimum pays: `minimum-pay-rule` | floor | They move money to the rounds that would get little. |
| Free spins with no growing state: `free-spins` | floor | Each spin is an independent small draw. |
| Growing multipliers and ladders: `running-bonus-multiplier`, `uncapped-cascade-multiplier`, `doubling-cascade-multiplier` | ceiling | Length and size multiply, so a few long runs take most of the money. |
| Random factors: `random-per-spin-multiplier`, `multiplier-wild-multiplicative`, `multiplier-wheel` | ceiling | Same steps, larger. They widen the result and leave the RTP alone. |
| Specials that act on the whole board: `collector-symbol`, `payer-symbol`, `persistent-modifier` | ceiling | Worth most late, on a crowded board. |
| Jackpots and full boards: `fixed-jackpot-tiers`, `full-board-jackpot` | ceiling | Much RTP on a rare event. |
| Sticky and growing wilds: `sticky-wild`, `growing-footprint-wild` | ceiling | An early wild makes a runaway feature, a late one a dud. |
| Counts toward a trigger: `scatter-symbol`, `charge-meter`, `collection-level-up` | pace | They change belief and pay nothing themselves. |
| Counters and extensions: `reset-respin-counter`, `free-spin-retrigger`, `extra-spin-symbol` | pace | They buy time. The money comes through another channel. |
| Frame set before the symbols land: `random-reel-heights`, `variable-ways` | pace | The frame changes the width of the result and pays nothing itself. |
| Reveals with a wait: `uniform-mystery-symbol`, a wheel with a build-up | pace at the reveal, dead in the wait | The result is set at the landing. The steps before the reveal carry no news. |

## 8. Mixing mechanics

`prospect.pairs[]` compares the money of two mechanics. `correlation` is taken over the rounds
that have both (`null` under 30 of them); `varianceShare` is 2 × Cov(a, b) over all rounds as a
share of the variance of the payout. The verdict: `stack` at a correlation of 0.3 or more, `trade`
at −0.3 or less, else `add`.

| Verdict | The two mechanics | Expectation becomes | Use it when |
|---|---|---|---|
| `stack` | Pay in the same rounds. One multiplies or feeds the other. | Explosive. A good round is good twice. | The pair is the ceiling of the game and something else holds the floor. |
| `add` | Pay independently. | Neutral. Each keeps its own feel. | Each mechanic already has the feel you want. |
| `trade` | One pays when the other does not. | Even. One covers for the other. | The pair is the floor: a miss in one is softened by the other. |

| Recipe | Example | Expect in the report | It tips over into |
|---|---|---|---|
| A floor and a ceiling | Coins that always pay their value, and a rare collector or jackpot cell that pays the board many times. | One channel `floor`, one `ceiling`. The pair is `stack`, because the special is worth more on a fuller board. `feature.feel` is `swingy`, `feature.delivers` is above the `no-floor` limit and `feature.topShare` is above the `no-ceiling` limit. `dreamCloses` is late: the special can land on any respin. | `no-floor` when coin values shrink to pay for the special. `cliff-end` when the special lands only at the end. `anticlimax` when the special is so rare that the coins alone shape the chain. |
| Two ceilings | A growing multiplier with retriggers, or two factors that multiply each other. | Both channels `ceiling`, the pair `stack`, `feature.feel` `explosive`. `feature.delivers` is low and the mean feature is far above `feature.median`. | `all-explosive`, `no-floor`, `mechanics-stack`. Also `dud-rate`, `feature-skew` and `length-elasticity`. Brutal: most features give nothing. |
| Two floors | Line wins with scatter pays, or coins of similar value with no special. | Both channels `floor`, the pair `add` or `trade`, `feature.feel` `reliable`. `feature.p90` is close to `feature.median`. `hopeTime` and `dreamTime` are low. | `all-reliable`, `no-ceiling`, `dream-closes-early`, `little-hope-time`. Flat: the game cannot surprise. |
| A pace mechanic in front of a ceiling | A scatter count, a counter or a trail that leads to a rare large prize. | A `pace` channel with a share of the news and no money, ahead of a `ceiling` channel. `hopeTime` rises. `tingle` follows the reliability of the cue. | `tingle` below 1 and `blank-teases` when the cue shows too often. `spoiler` when the cue tells everything. `dead-mechanic` when the count stops moving belief. `cliff-end` when only the last count matters. |

One paying mechanic can do the whole job when its role is `both`. With two or more, give each one
role and let one result own the tease: every rare result has its own tease budget (law 1), and
most teases of a rare result are blank.

## 9. A design order that starts from feel

1. Write the target feel before any number. For each stage (base spin, trigger, each chain, the
   end) and each mechanic, write the feel word, the role, the floor (the share of features that
   should pay half the mean), the ceiling (what the best 10% should take, and the dream) and how
   each chain should behave link by link. The template is in
   `skills/artube-math-brief/references/brief-template.md`.
2. Choose mechanics by role: a floor, a ceiling, at most one owner of the tease. Decide for each
   pair whether it should stack, add or trade.
3. Order the stages. Good news first, then a wait. Stages of similar size. The largest factor last.
4. Choose the paytable and the weights. They set the RTP and the total variance (law 2). They do
   not set the order.
5. Write the books so that every mechanic shows up as steps (`stepEvents`, see
   [../ANALYZER.md](../ANALYZER.md)).
6. Run the analyzer and read the prospect before the RTP table.

   ```bash
   artubeplate math analyze <dir> --mode <mode>
   ```

7. Take the worst finding. Change one knob. Simulate with the same seed. Compare.

   ```bash
   artubeplate math analyze <dir> --baseline <previous report.json>
   ```

8. Stop when every row of the target is met or the owner accepts the gap in writing.

The whole workflow, from brief to release, is in [MATH_WORKFLOW.md](MATH_WORKFLOW.md).

## 10. What the numbers do not measure

The analyzer reads books. It does not see art, sound or animation.
A cue the client does not show is no cue for the player, and a wait the client skips is no wait.
Time in the report comes from fixed step durations (`AnalyzeOptions.timing`), never from the client.
The limits in section 4 are defaults: confirm a target feel with players.
