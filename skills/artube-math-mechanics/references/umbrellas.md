# The eight umbrellas

A mechanic is filed under the part of the round's state it changes most (its umbrella) and lists
the other parts it changes ("Also touches" in [catalogue.md](catalogue.md)). The effects below are
tendencies inferred from the shape definitions of the Ludomancy series: predict with them, then
measure. Shapes, channel roles and metric names are in [metric-effects.md](metric-effects.md).

## What each umbrella changes

| Umbrella | Count by status | Changes | Lever | Watch for |
|---|---|---|---|---|
| Reels | 17: 11 pre-generate, 4 real choice, 2 stateful | How the reels stop: strips, linked or held reels, respins of some reels, nudges. | The strips or per-reel symbol weights, the stops, which reels respin. | Linked reels and holds change the hit rate far more than they look. |
| Frame | 17: all pre-generate | The window: its shape, reel heights, extra reels, split cells, several boards. | How many cells, ways or reels exist. | Ways multiply. One more row on six reels is a lot of extra ways. |
| Symbols | 43: all pre-generate | The board after the stop: wilds of every kind, scatters, mystery symbols, transforms, removals, giant symbols. | Where wilds and specials land, what a mystery reveals, what is removed. | Removing low symbols and placing wilds are strong. Give each its own RTP budget. |
| Values | 15: all pre-generate | Symbols that carry money or a factor on the piece: coins, collectors, payers, coin multipliers. | The value table and how values grow. | Long tails when payers, collectors and multipliers stack on one board. |
| Multipliers | 20: 19 pre-generate, 1 real choice | Factors on wins, by scope: the round, the feature, the spin, the cascade, a reel, a cell. | The growth per cascade, spin or feature, and whether it resets. | Growth with no cap is most of a feature's volatility. Simulate long. |
| Meters | 25: 13 pre-generate, 12 stateful | Counters: spins left, respins left, collections, levels, charge. | Retrigger chance and size, counter resets, level thresholds. | Retrigger chains. Cap the spins or the retriggers. |
| Wins | 40: 29 pre-generate, 8 stateful, 3 context | The pay rule: lines, ways, clusters, pay anywhere, scatter pays, cascades, jackpots, the cap. | The pay rule and the paytable. | The cap clips the tail. Report the RTP with and without it and the rate of capped rounds. |
| Flow | 40: 20 pre-generate, 6 as a bet mode, 7 real choice, 7 stateful | The structure of the round: features, bonuses, wheels, picks, trails, the bet modes. | Trigger rates, feature structure, buy prices. | A bought feature returns what the triggered one returns per unit of price, or the rules say why not. |

## Usual effect, book events, what Artube cannot run

| Umbrella | Usual effect on the numbers | Book events today | Not on Artube |
|---|---|---|---|
| Reels | The base spin stays a Baseline unless reels stop one by one with a readable count, which adds a Gate. A respin or a nudge adds steps after the stop: more travel, and as much more bad news. `linked-reels` and `synced-reels` gather wins into fewer, larger spins: hit rate down, volatility up at the same RTP. | `reveal` with `gameType: "respin"` carries a respin of the board. Nudges, links and copies: define an event. | `player-hold`, `player-nudges`, `skill-stop`, `stop-order`, `bought-extra-spin` (real choices), `auto-hold` (state for the next paid game). |
| Frame | A frame decided before the symbols land (`random-reel-heights`, `variable-ways`) is a Window: the first step changes the width of the results and hardly moves their centre, so volatility rises with little change in the mean. Frames that grow with wins (`unlock-by-win-chain`, `appended-reels`, `cell-subdivision`, `destructible-blockers`) are Chain reactions: the tail lengthens, so cap the round. | None. `settings.config.board` is one fixed `{ reels, rows }`. A variable frame needs its own config fields, its own events and a scene that can resize. | Nothing. |
| Symbols | Scatters that count toward a trigger (`scatter-symbol`, `set-scatters`) are the Gate and own the tease budget. Mystery reveals (`uniform-mystery-symbol`, `ways-adding-reveal`) are the Reveal: the steps between the stop and the reveal carry no news. Wilds that stay or grow (`sticky-wild`, `growing-footprint-wild`) are Ratchets: an early wild is worth more than a late one. Wilds with a random factor (`multiplier-wild-multiplicative`, `duel-wild-reel`) are Lenses: same timing, larger steps. Wilds that walk or respin (`walking-wild`, `expanding-wild`) add a short chain. | Covered: a substitute wild, a wild with a multiplier (`reveal.wilds[].mult`), scatter pays (`scatterWin`), sticky wilds in free spins. A change of the board after the stop (expand, walk, transform, reveal, remove, split) needs a new event. | Nothing. |
| Values | Values are on screen before they are paid: the Bank. Watch the share of shown value that is never paid (forfeit). Most entries run inside `hold-and-win` and take its Fuse shape. Specials that act on everything on the board (`collector-symbol`, `payer-symbol`, `persistent-modifier`) are worth most late: the money arrives late (high payout centroid) and the tail is long. | None. Coin values, collections and awards need events and a hold-style scene. | Nothing. |
| Multipliers | A factor that only grows inside the feature (`uncapped-cascade-multiplier`, `running-bonus-multiplier`, `level-up-multiplier`) is the Ratchet: money moves to the end of the feature, and its value grows faster than its length. A factor drawn independently of the win (`random-per-spin-multiplier`, `multiplier-wheel`, `post-win-multiplier-chance`) is the Lens: same RTP, wider results. A sum of multiplier symbols keeps the tail bounded, a product does not (`multiplier-symbols-summed` against `doubling-cascade-multiplier`). | A per-win factor fits `winInfo.wins[].mult`. A multiplier the player watches grow (a badge, a ladder, a spot on a cell) needs its own event. | `spins-vs-multiplier-choice`. |
| Meters | A counter that a hit resets (`reset-respin-counter`, `free-spin-retrigger`, `extra-spin-symbol`) is the Fuse: a good round is a long round. A threshold that upgrades the rest of the feature (`collection-level-up`, `charge-meter`) adds a Gate inside the feature and a Ratchet after it. | Free-spin retriggers are covered (`freeSpinTrigger { add }`). Every other counter needs an event: the client must not count. | All 12 stateful entries: every counter that survives the round. |
| Wins | The pay rule sets the level 0 picture. Lines share cells, so wins come together. Ways pay small amounts per way and jump when stacks land. Clusters and pay-anywhere have no closed form and usually need cascades to reach the top of the table. Cascades (`cascading-wins`, `super-cascade`) are the Chain reaction. `minimum-pay-rule` gives fewer wins below the stake, a lower hit rate and higher volatility. | Line wins are covered (`winInfo.wins[]` with `line` and `positions`). Ways have rules support (`pays.ways`) and the same win shape. Cascades, clusters, jackpots and the cap have no event. | The 8 stateful entries (progressive jackpots among them) and the 3 context entries. |
| Flow | The level 1 numbers are set here: `base RTP + trigger rate × mean feature win = RTP`, so every feature takes its share from the base game. Bet modes are the Valve: same RTP, higher price, higher start value, faster loss per minute. `hold-and-win` is the Fuse. Wheels and picks drawn at the trigger are Reveals. | Free spins and retriggers are covered (`featureStart`, `freeSpinTrigger`). Buys and antes are `gameModes`. Hold and win, wheels, picks, trails and nested features need events and scenes. | The 7 real choices that are not modes and the 7 stateful entries. |

## Facts that fit no row

- Retriggers: N starting spins, retrigger chance p per spin, k spins each: a feature lasts
  `N ÷ (1 − p × k)` spins on average, and the tail grows fast as `p × k` nears 1.
- Strip order and the platform's pay limits: [combinations.md](combinations.md), entries 11 to 14.

## Refused requests and the nearest variant

| Asked for | Offer |
|---|---|
| `bonus-mode-choice`, `spins-vs-multiplier-choice` (choose a bonus after the trigger) | One buy mode per version (`buy-menu`), each balanced to its own RTP. The triggered feature picks a version by weight (`pre-bonus-boost`). |
| `card-double-up`, `risk-ladder`, `hi-lo-ladder`, `mines-pick`, `crash-bonus` | Nothing equivalent: a gamble needs a draw after the choice. |
| Progressive jackpots, `must-drop-jackpot` | `fixed-jackpot-tiers`, `pick-to-match-jackpot`, `random-jackpot-wheel`: fixed amounts, cosmetic picks. |
| `frozen-collectors`, `cash-repeater`, `world-progression` | The form inside one round: `collect-to-pot`, `collection-level-up`, `persistent-cell-marks`. |
| `falling-bonus-price` | A fixed buy price (`bonus-buy`). |
