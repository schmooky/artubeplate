# Books the analyzer reads as steps

The analyzer judges a round step by step: what is banked and hoped, whether a chain builds, which
mechanic holds the floor and which the ceiling. A step the reader cannot see hands its money and
news to the next one it sees, often the last: the report shows a jump (`one-jump`, `cliff-end`) and
the mechanic has no row in `prospect.channels`. Source: `packages/core/src/analyze/reader.ts`.

## The steps of the default reader

| Step label | Made from | `mechanic` | Facts in the key |
|---|---|---|---|
| `Reel 1` to `Reel N` | the first base `reveal`, column by column from the left | `reels` | scatters on screen so far |
| `Result` | the wins of the base spin | `base` | feature started, spins announced |
| `Respin k` | a `reveal` with `gameType: "respin"` | `respin` | the respin number |
| `Free spin k` | each `reveal` whose `gameType` starts with `free` | `freeSpins` | spins left, the feature state |
| `<label> k` | an event named in `stepEvents` | the spec's `mechanic` | its number in the run, its `fact` |

- No `reveal`: unreadable (`unreadable-books`). No readable book: level 0 only (`no-events`).
- Money (`winInfo.wins[].win`, else `totalWin`; `scatterWin.win`; a step event's `money` or
  `total`) pays into the step in progress. Stake wins × 100 are detected per book from its row.
- Feature start: `featureStart { totalSpins }` or the `featureEvent` events. Retrigger:
  `freeSpinTrigger { add }` or a larger `updateFreeSpin.total`. Feature state: held wilds with
  `config.freeSpins.sticky`, else `updateGlobalMult.globalMult` (`reveal.globalMult`, `reveal.multiplier`).
- A tease: scatters one short of the trigger with a reel that can show one still to stop.

## Step events

Known without a reader file (`DEFAULT_STEP_EVENTS`):

| Event | Step | `mechanic` | Fact | Money |
|---|---|---|---|---|
| `cascade`, `tumble`, `tumbleBoard` | `Cascade k` | `cascade` | `multiplier` | the `winInfo` that follows |
| `holdStart` | none | `holdAndWin` | | sum of `coins[].value` |
| `holdSpin` | `Hold spin k` | `holdAndWin` | `respins`, `landed` (its length) | sum of `landed[].value` |
| `holdEnd` | none | `holdAndWin` | | `total: "win"` |
| `collect`, `pick`, `wheel` | `Collect k`, `Pick k`, `Wheel k` | `collect`, `pick`, `wheel` | | first of `win`, `prize`, `amount`, `value` |

Fields of an entry (`StepEventSpec`):

| Field | Meaning | Default |
|---|---|---|
| `label` | Label stem. Steps are numbered, the count restarts at each `reveal`, a free spin adds "Free" ("Free cascade 2"). No label: the event only pays into the step in progress. | none |
| `mechanic` | `BookStep.mechanic` of the steps: the report adds time, money and news by it. | the label in camelCase ("Hold spin" gives `holdSpin`), else the event type |
| `group` | Row of the variance-by-step chart. | the label |
| `fact` | A field or a list of fields for the key. A number goes through `bucket`, a list counts as its length, text is cut at 24 characters. A counter, a multiplier, spins left. Never the board. | none |
| `money` | A field the event pays, × the base bet. | none: the `winInfo` and `scatterWin` that follow pay into its step |
| `total` | A field with the running total of the mechanic since the last `reveal`. The reader pays the difference. | none |

`false` turns a default off. `reveal`, `winInfo` and `scatterWin` cannot be step events. In a
JSON file an entry needs `label`, `money` or `total`.

## The reader file

```json
{
  "scatter": "S", "triggerCount": 3, "scatterReels": [0, 2, 4],
  "featureEvent": ["featureStart", "holdStart"],
  "featureState": { "field": "level" },
  "stepEvents": {
    "coinLand": { "label": "Coin", "mechanic": "holdAndWin", "fact": ["left", "coins"], "money": "value" },
    "bonusEnd": { "mechanic": "holdAndWin", "total": "win" },
    "tumbleBoard": false
  }
}
```

Keys: `scatter`, `triggerCount`, `scatterReels` (0-based), `featureEvent`, `featureState`
(`auto`, `none` or `{ "field": "<field of the free reveal>" }`), `reels`, `rows`, `stepEvents`.
An unknown key stops the run. The library takes the same options in `analyzeMath`, with
functions for `fact`, `money`, `total`, `featureState`. `featureEvent` replaces `featureStart`:
list both when the game has free spins and a hold and win. Pass the file on every run.

## What the books must hold

Each step of a mechanic as its own event (a cascade, a hold respin, a pick, a reveal), its wins
before the next step, every paid amount in an event the reader pays (anything else is
`unexplained-payout`), and the state after each change (spins left, multiplier, coins on the
board) as a field a `fact` can name.

## A reader of your own

For events no option describes: `defineBookReader({ name, facts, steps(book, info), roundFacts(book, info) })`
passed as `reader` to `analyzeMath` (library only). `steps` returns `BookStep[]` (`label`, `key`,
`paid`, `group?`, `tease?`, `mechanic?`). One step per thing seen, with its `mechanic`. A short key
of few values (`bucket`), nested from step to step, with the money won so far in `paid`, never in
the key. The last `paid` is the payout.

## Is the reader right?

| The report shows | Cause |
|---|---|
| `law-1` | A fact that changes the value is missing from the key, or the groups are too small. |
| `law-2` | A step is missing, a later key forgets an earlier fact, or the last `paid` is not the payout. |
| `small-groups` | The key is too fine. |
| `unexplained-payout` | A paying event is not read. |
| `one-step`, or `one-jump` at `Result` or the last stage | The steps of a mechanic are not read. |
| A mechanic missing from `prospect.channels` | Its events are not step events. |
| `dead-mechanic` on a mechanic that pays | Its money is paid by an event the reader does not count. |

Never compare travel between reports made with different readers or fact lists.

## Durations and reduction

Timing (library option `timing`): 2.5 s a spin or respin, 6 s a feature start, 2.5 s a free spin
or a step of a feature made of step events. Base-game step events (cascades) add no time. Use the
game's values or return `seconds` from a reader of your own; write them in the brief. One book per
payout gives level 1 to 3 numbers of the representatives only: keep several ([generator.md](generator.md)).
