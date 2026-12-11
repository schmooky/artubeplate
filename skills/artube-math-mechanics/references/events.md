# Mechanics and artubeplate book events

The contract (`reveal`, `winInfo`, `scatterWin`, `featureStart`, `freeSpinTrigger` and their config
fields) is in `artube-math-books`, `references/event-contract.md`. The platform never parses a book,
so any event type may be added; the client runs no evaluator, so every win, position and count the
player sees is in the book. The showcase config also carries `respin { reel, symbols, max }`.

## Coverage by family

Covered: done end to end. Data fits: events hold it, the client needs work. New event: nothing carries it.

| Family (library ids) | Status | How |
|---|---|---|
| Paylines and substitute wilds: `fixed-paylines`, `single-centre-line`, `substitute-wild`, `stacked-symbols` | covered | `reveal` and `winInfo` with `line` and `positions`. `settings.config.paylines`. Wilds are symbols on the board (`config.wild`). |
| Wild with a factor: `multiplier-wild-additive`, `multiplier-wild-multiplicative` | summed: covered. Multiplied: data fits | `reveal.wilds[].mult`, `wins[].mult`, `config.wild.multipliersAdd: true`. Multiplied: write the product in `wins[].mult` and check the rules text built from `config.wild`. |
| Scatter pay, trigger, free spins, sticky wilds: `scatter-symbol`, `scatter-pays`, `free-spins`, `reel-set-switching`, `free-spin-retrigger`, `sticky-wild` | covered | `scatterWin`, then `featureStart { totalSpins }`, `reveal` with `gameType: "free"`, `freeSpinTrigger { add }`. Sticky wilds: `config.freeSpins.sticky: true`, and each free `reveal.wilds` lists every wild held. |
| Respin with reels held: `partial-respin`, `triggered-respin` | covered for the first reel only | `reveal` with `gameType: "respin"`. The template holds reel index 0 (`scene.spinTo(stage.board, [0])` in `src/phases/present.ts`). Other hold patterns: change the phase. |
| Bought feature, ante: `bonus-buy`, `buy-menu`, `ante-bet`, `guaranteed-symbol-bet` | covered | One `gameModes` entry each (`Purchase`, `LuckyBet`), copy in `config.modes`. |
| Round cap: `max-win-cap` | covered as a number | `config.maxWin`. The generator stops the round at the cap. No cap event. |
| Ways, both ways, adjacent pays, clusters, pay anywhere: `ways-243`, `ways-1024`, `ways-larger-fixed`, `both-ways-lines`, `adjacent-pays`, `cluster-pays`, `pay-anywhere` | data fits, client work | `pays.ways` builds the rules for ways. Write each win in `winInfo.wins[]` with its `positions` (clusters and pay anywhere: no line). The template win show draws lines: make it highlight cells. Other rules text: `config.texts`. |
| Feature multiplier per win: `static-feature-multiplier`, `random-per-spin-multiplier` | data fits | `wins[].mult`. A badge the player watches needs a new event. |
| Cascades: `cascading-wins`, `super-cascade`, cascade multipliers | new event | Removed cells and the refill per step. pixi-reels, the template's reel engine, has a cascade API (`runCascade`). |
| Board changes after the stop: `expanding-wild`, `walking-wild`, `uniform-mystery-symbol`, `type-transform`, `random-wild-reels` | new event | What changed, where, into what, before the `winInfo` it affects. |
| Variable frames: `random-reel-heights`, `variable-ways`, `row-expansion`, `appended-reels` | new event and new config | `config.board` is one fixed size. |
| Hold and win, coins, collectors: `hold-and-win`, `cash-symbol`, `collector-symbol` | new events and a scene | Coin values, sticking, respins left, collections, the final award. pixi-reels has a `HoldAndWinBuilder`. |
| Counters and levels: `collection-level-up`, `charge-meter`, `strike-counter` | new event | Write the counter in the book. The client must not count. |
| Wheels, picks, trails: `bonus-wheel`, `pick-one-bonus`, `trail-bonus`, `plinko-bonus` | new events and a scene | The drawn segment or prize, then the award. |
| Fixed jackpots: `fixed-jackpot-tiers`, `pick-to-match-jackpot` | new event | The tier and its amount. Amounts in `settings.config`. |
| Real choices in the round, stateful mechanics | not possible | A book is finished before the player sees it. |

## From library recipe to events

| Library step | artubeplate event today | Detail |
|---|---|---|
| `spin`, `respin` | `reveal` with `gameType` `"base"`, `"free"` or `"respin"` | The board is `[reel][row]`, top row first, ids of several characters. |
| `eval` | `winInfo`, `scatterWin` | Every win with its cells, never only the total. |
| `enter` (free spins), `meter` on the spin count, `exit` | `featureStart { totalSpins }`, `freeSpinTrigger { add }`, `freeSpinEnd` | The template ignores `freeSpinEnd`. |
| `tag` (sticky) on a wild, a wild's value | The wild stays listed in each later `reveal.wilds`. Its value is `reveal.wilds[].mult`. | |
| `cap` | none | The generator ends the round. The row pays the cap. |
| `tumble`, `remove`, `drop`, `fill`, `transform`, `expand`, `place`, `spread`, `move`, `split`, `merge`, `copy`, `nudge`, `hold`, `link`, `frame`, `insert`, `value`, `collect`, `mult`, `mark`, `award`, `multiply`, `jackpot`, `pick`, `wheel`, other `meter` and `enter` uses | none | Define an event. |
| `await`, `choose`, `gamble` | cannot exist | |

## When a mechanic needs a new event

1. Tell the human first: a new event type is a new Present phase in the client.
2. Design it with `artube-math-books`, `references/new-event.md`. Names the analyzer already reads
   as steps: `cascade`, `tumble`, `tumbleBoard`, `holdStart`, `holdSpin`, `holdEnd`, `collect`,
   `pick`, `wheel`.
3. Any other name goes in the reader's `stepEvents` with its `mechanic`, or the mechanic hides its
   news in the last step (`artube-math-build`, `references/analyzable-books.md`).
