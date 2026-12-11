# The event contract of the template

Sources: `docs/MATH_CONTRACT.md` section 3, the template's `src/game/model.ts` (`interpretBook`)
and `src/phases/present.ts`. This is what a scaffolded game plays with no code change.

```json
{
  "id": 40,
  "payoutMultiplier": 900,
  "events": [
    { "type": "reveal", "gameType": "base", "board": [["T","S","S","J"], ["K","M2","W","S"]],
      "wilds": [{ "reel": 1, "row": 2, "mult": 2 }] },
    { "type": "winInfo", "totalWin": 0.7,
      "wins": [{ "line": 32, "symbol": "T", "count": 3, "win": 0.5, "mult": 5,
                 "positions": [{ "reel": 0, "row": 0 }, { "reel": 1, "row": 2 }, { "reel": 2, "row": 0 }] }] },
    { "type": "scatterWin", "count": 4, "win": 5, "positions": [{ "reel": 0, "row": 1 }] },
    { "type": "featureStart", "totalSpins": 12 },
    { "type": "reveal", "gameType": "free", "board": [], "wilds": [] },
    { "type": "winInfo", "wins": [] },
    { "type": "freeSpinTrigger", "add": 2 },
    { "type": "freeSpinEnd", "total": 3.3 },
    { "type": "finalWin", "amount": 9 }
  ]
}
```

Boards are shortened. `payoutMultiplier` is optional: the row's multiplier in credits, compared
by the validator (`books-payout-mismatch`). Keep it as a cheap guard. `id` is yours.

## Events

| Event | Field | Meaning |
|---|---|---|
| `reveal` | `board` | `string[][]`, `[reel][row]`, reel 0 on the left, row 0 at the top, ids of `settings.config.symbols`. One `reveal` per landing. |
| | `gameType` | `base`; `respin`; anything that starts with `free` is a free spin. |
| | `wilds` | Optional `[{ reel, row, mult }]`: the wilds on this board and their multipliers. With `config.freeSpins.sticky`, list every held wild in each later free `reveal`. |
| `winInfo` | `wins[]` | One entry per win of the stage revealed last: `line` (index into `config.paylines`), `symbol`, `count`, `win` (× the base bet), `mult`, `positions[] { reel, row }`. |
| | `totalWin` | Optional sum of `wins[].win`. Read when `wins` is empty. |
| `scatterWin` | `count`, `win`, `positions[]` | A scatter pay, shown after the line wins of the base stage. |
| `featureStart` | `totalSpins` | Free spins awarded. The client shows the announcer and the bonus rules, then plays the free reveals. |
| `freeSpinTrigger` | `add` | Spins added by a retrigger, credited to the free spin before it. In the Stake dialect `freeSpinTrigger { totalFs }` starts the feature. |
| `updateFreeSpin`, `freeSpinEnd`, `finalWin` | `total`, `total`, `amount` | Ignored by the template. The analyzer reads a larger `updateFreeSpin.total` as a retrigger. |

`win` of 0.5 at a bet of 2.00 shows 1.00: it is never a line bet. The template's respin holds
reel 0 (`scene.spinTo(stage.board, [0])` in `src/phases/present.ts`). Another hold pattern needs
a field in the event and a change to that phase.

## The round model

`interpretBook(payload, info, rows)` returns a `SpinModel`:
`{ base: Stage, respins: Stage[], scatter, free: { totalSpins, spins: FreeSpin[] }, totalWin, multiplier }`.
`src/phases/present.ts` plays the base landing and its wins, each respin, the scatter pay, then
the free spins (`present-free`). The win shown at the end is the platform's credited win.

## Config fields that go with the events

`settings.config` (schema `artubeplate/slot@1`) reaches the client with the session. Build it
from the same tables as the simulator.

| Field | Effect |
|---|---|
| `board { reels, rows }` | The size of every `reveal.board`. One fixed size. |
| `symbols[] { id, kind }` | Allowed ids. `kind`: `high`, `mid`, `low`, `wild`, `scatter`, `special`. |
| `pays { unit, lines, ways?, table }` | Paytable of the rules. `unit`: `lineBet` or `totalBet`. `ways` makes it a ways game when there are no `paylines`. |
| `paylines[line][reel] = row` | What `wins[].line` points into. |
| `wild { symbol, reels, multipliers, multipliersAdd }` | Rules text of the wild. `multipliersAdd`: several on a line add up. |
| `scatter { symbol, pays, freeSpins }` | Scatter pays and spins by count. The analyzer takes the scatter id and the trigger count from here. |
| `freeSpins { retrigger, sticky }` | Spins of a retrigger. Sticky wilds. |
| `bonus { name, rules }`, `texts { about, wild, scatter, freeSpins, respin }` | Rules copy. |
| `maxWin` | Round cap, × the base bet. The HUD, the rules, the book check and the analyzer read it. |
| `modes { <id>: { name, description, image } }` | The card of each extra mode. |

No config: the client shows a 5×3 board of placeholder tiles. `npx artubeplate math config math`
writes a starter (board and symbols, no paytable).

A feature that plays more spins than it announced still plays every spin. Book amounts may be
decimals while rows are integer credits: keep amounts on the payout grid.
