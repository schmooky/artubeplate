# Design by feel

Two games with the same RTP and the same volatility can feel opposite. One pays a little on most
features and now and then a lot. The other pays nothing nine times and everything the tenth.
The difference is in the order of the round: what the player has banked at each step, what there
is still to hope for, and whether the big win is still possible. This page says how to design
for that, in the words the analyzer uses ([../ANALYZER.md](../ANALYZER.md)).

## 1. Three words for a feel

The report gives one of these words to the feature, to each step of the round and to each
mechanic.

| Word | Rule | The player feels |
|---|---|---|
| `reliable` | 60% or more of the rounds pay at least half of the mean. | A promise that is kept. |
| `swingy` | Neither of the others. | It can go either way. |
| `explosive` | The best 10% of the rounds take 60% or more of the money. | Usually nothing, sometimes everything. |
| `decided` | Nothing can change any more. | Waiting for a result that is already known. |

## 2. Three jobs for a mechanic

A mechanic adds no money: the paytable and the weights fix what a round pays. A mechanic decides
when the player finds out. The chart "Which mechanic does the work?" shows each one by its share
of the time, the money and the news.

| Job | It | Examples | A game needs it for |
|---|---|---|---|
| Floor | pays often and evenly | line wins, coins with a shown value, plain free spins | the promise that a feature pays something |
| Ceiling | carries the big wins | a growing multiplier, a collector, a jackpot cell, sticky wilds | the dream |
| Pace | brings news and no money | scatters toward a trigger, a respin counter, a retrigger | anticipation between payouts |
| Dead | takes time and brings nothing | a reveal with a long wait and no new information | nothing: shorten it or give it a result |

A game needs at least one floor and one ceiling. Two ceilings are brutal: most features give
nothing. Two floors are flat: nothing can surprise. Two mechanics that meet in a round either
**stack** (pay in the same rounds: good rounds are good twice), **add** (pay independently) or
**trade** (one pays when the other misses). Stack the ceiling, trade the floor.

## 3. Three laws no design escapes

1. **A cue cannot promise more than the result pays.** Tease rate × the chance a tease converts =
   the trigger rate. Show the tease more often and each tease means less.
2. **A mechanic moves the swings, it does not add any.** The size of the swings is set by the
   payouts and the weights. A mechanic chooses the step where they land.
3. **Good news is matched by bad news.** More steps of hope bring the same amount of letdown.
   Add a step only where it can still change the result.

## 4. From a wish to a number

Start from the sentence, find the headline number, then open the detail the report links to.

| The wish | Headline number to move | Where to look in the details |
|---|---|---|
| "Wins should feel like wins" | Real win rate | Payout: wins below the price of the round |
| "Not too streaky" | Hit rate, real win rate | Payout: rounds between two real wins |
| "Big wins should not be the whole game" | Top win (its tail share) | Payout: which win sizes pay the RTP |
| "The bonus should come often enough" | Feature frequency | Feature: rounds until the feature; Sessions: sessions without one feature |
| "The bonus should be worth the wait" | Typical feature | Feature: what one feature pays, what the wait costs |
| "Something big can still happen" | Top win, typical feature | The round: still to come at each step |
| "Teases should mean something" | Feature frequency | Feature: the tease step by step; The round: delight against letdown in teased rounds |
| "Something happens every spin" | Hit rate | The round: steps played after the result is decided, steps played with something to hope for |
| "The money should last" | Sessions that last | Sessions: how long the bankroll lasts |

## 5. What the round details warn about

The report prints these as smaller findings, each with what the player feels and the change to
try. They are worth acting on once the headline numbers are in range and there are enough books
to trust them (the coverage line says so).

| The round | The player feels | Change |
|---|---|---|
| is over before it ends (dead steps) | watching a finished round | End it when it is decided, or give the late steps something to win. |
| is decided by one step | everything before is noise | Split that step into steps that each matter. |
| peaks early in a chain | a slow letdown | Move the largest factor to the later links. |
| hangs on the last link | the links before are filler | Let earlier links bank part of the result. |
| has a feature with no floor | most features feel like nothing happened | A minimum win, or more spins with a slower multiplier. |
| has a feature with no ceiling | a payment of a known size | A rare step that multiplies what is on the board. |
| loses the big win early | the rest is bookkeeping | Let the ceiling mechanic land on any step, the late ones too. |
| tells everything half way | the round is known before it is played | Hold one factor back for a later step. |

The limits behind these are in the footer of every report. Set your own with `--feel`.

## 6. A design order that starts from feel

1. Write the feel in one sentence and the four decisions only a person can take: RTP, max win,
   bet modes, the one feature the game is about.
2. Pick one mechanic for the floor and one for the ceiling. Add a pace mechanic only in front of
   a result that is rare.
3. Write the ranges this game moves away from the defaults into a targets file.
4. Build, analyze, and fix one thing at a time ([MATH_WORKFLOW.md](MATH_WORKFLOW.md)).

## 7. What the numbers do not measure

Art, sound, animation and timing carry as much of the feel as the math. Sessions are a model: one
stake, one bankroll, a fixed clock. The words of section 1 describe the books as the reader reads
them: a game with its own events needs its own reader file first. The method is the Ludomancy
series (schmooky.dev/blog/ludomancy); its numbers belong to its one test game and are never
targets.
