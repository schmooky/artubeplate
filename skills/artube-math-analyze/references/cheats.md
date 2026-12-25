# Dev cheats: play any outcome of the shipped math

Source: `packages/core/src/dev/`. A cheat is a named set of rows of the game's own math; it forces
one of them on the mock RGS for the next round of that mode: the real book, the real payout.
`game.dev` is `null` on a real launch and in a build for Artube.

| Build | Mock RGS | Cheats and isles | `window.__GAME__` |
|---|---|---|---|
| `npm run dev` with no `sessionId`, or `?mock=1` | yes | yes | yes |
| `npm run dev` proxied to a real session | no | no (the stats isle with `?stats=1`) | yes |
| `npm run build:demo` | yes | yes | no |
| `npm run build` (the build for Artube) | no | no (the stats isle with `?stats=1`) | no |

## The catalogue

Ids have the form `<mode>:<group>:<key>`. Short ids work for the base mode: `win:max`.

| `<mode>:win:<key>` | `none` | `below` | `x1` | `x5` | `x20` | `x100` | `x1000` | `max` |
|---|---|---|---|---|---|---|---|---|
| Payout, × the base bet | 0 | above 0, below 1 | 1 to 5 | 5 to 20 | 20 to 100 | 100 to 1000 | 1000 and up | the largest of the mode |
| Label in the island | No win | Win below 1× | Win | Good win | Big win | Mega win | Epic win | Max win |

- Win cheats come from the weights alone. A tier with no rows is not listed. The bounds are the option `tiers` (default `[1, 5, 20, 100, 1000]`). With other bounds the keys are `x<bound>`.
- `<mode>:event:<type>`: one cheat per event `type` in the books of the mode, for example `base:event:featureStart`. An event that every book of the mode has is left out. A mechanic you want to force needs an event of its own. An event no kept book carries has no cheat: a set reduced to one book per payout may have lost its respins and retriggers.
- `<mode>:custom:<id>`: declared by the game, for outcomes no event names.

```ts
import type { CheatSpec } from '@artubeplate/core/dev';
const cheats: CheatSpec[] = [
  { id: 'near-cap', label: 'Within 10% of the max win', modes: ['base', 'buyfs'], where: (_book, x) => x >= 4500 },
];
const game = createArtubeGame({ /* your options */ dev: { custom: cheats } });
```

In `src/main.ts`. `where(book, x, row)` gets the parsed book line, its payout × the base bet and
the row. A `where` that throws counts as no match. `modes` defaults to every mode. Other `dev`
options: `tiers`, `events: false`, `maxRows` (default 60,000: a larger mode is sampled and its
catalogue marked `partial`), `pick`, `isles`. `dev: false` leaves the tools out of a mock launch.

## Use a cheat

| You want | Do |
|---|---|
| The largest win of a mode | `http://localhost:8080/?cheat=base:win:max` |
| No win, a win below the bet, a win tier | `?cheat=base:win:none`, `?cheat=base:win:below`, `?cheat=base:win:x20` |
| A round whose book has an event, or several cheats armed | `?cheat=base:event:featureStart,base:win:none` |
| A bought feature of a given size | `?cheat=buyfs:win:x100`, then buy the feature |
| One exact row (a far book of the report) | `?force=base:412` |
| A list in the game | The island: the lip on the right edge of the canvas, or the key under Esc (backquote) |
| A seed, a balance, an operator cap, latency, free rounds | `?seed=42`, `?balance=250`, `?maxWin=500`, `?latency=400`, `?frc=10&frcBet=1` |

The URL arms the round: press SPIN or buy. The island and `dev.play` also start it as a player
would. An unknown id logs a warning. The island lists one mode and group at a time (Wins, Events,
Game, Network) with odds. `?stats=1` shows frames per second and draw calls on any launch.

```js
await __GAME__.dev.cheats()               // every mode: [{ mode, cheats, rows, partial }]
await __GAME__.dev.find('base:win:max')   // { id, mode, group, label, rows, probability, minX, maxX }
await __GAME__.dev.play('base:win:max')   // arm and start now: { cheat, row, started }, or null mid-round
await __GAME__.dev.play('base:win:x20', 'first')    // pick: 'random' (default) | 'first' | 'last' | 'weighted'
await __GAME__.dev.arm('base:event:featureStart')   // arm only
__GAME__.dev.last                         // the last cheat armed or played, with its row
__GAME__.dev.mock.forceRow('base', 412)   // the mock itself
```

- Pick: `random` is uniform over the rows of the cheat, `weighted` draws as the platform would, `first` and `last` are the lowest and highest row.
- `__GAME__.dev.network` (the Network group) scripts trouble that is no math: an insufficient-funds refusal (503), a server error (500), a slow answer, no answer with the round played or not played, a lost connection of 8 or 30 seconds, a deposit from outside, a wallet at 0, a session ended (501), the platform closing the session, the game opened in another tab. Each has `id`, `label`, `hint` and `run()`.

## A QA pass

- For each mode play `none`, `below`, every win tier and `max`, every event cheat (a feature at natural speed, at turbo, skipped and in autoplay), every game cheat, the far books by `?force=<mode>:<row>`, and a buy and a lucky bet through their own cheats. In every round check the points below.
- The win box and the final win equal the payout of the row × the bet.
- Every win in the book is shown, and nothing is shown that the book does not hold.
- The feature announces the spins the book gives and plays all of them. Turbo, super turbo, a skip and autoplay still show every win.
- A win at or below the bet is not celebrated. Anticipation appears only when the board warrants it.
- At the max win the round stops and the rules text agrees with the amount. After a reload in the middle of a feature the round is settled, never replayed.
- Record the id and the row (`__GAME__.dev.last`) of anything wrong: the row reproduces it. A cheat cannot produce a round the math does not contain.
