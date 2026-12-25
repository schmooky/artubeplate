# The math contract

A game's `math/` folder has two readers. Artube Hub accepts it only if it follows the platform's
artifact rules (section 1). The game client reads the slot description in `settings.config`
(section 2) and animates each round from its book line (section 3).

```bash
npx artubeplate math validate math   # the Hub's checks, locally
```

The platform pays from the weights table. The client shows the win the RGS credited and uses the
book only to animate the round.

Platform source: the Artube docs,
[Preparing Maths](https://docs-review.artube-888.live/en/backend/rgs/preparing-math/) and
[Publishing Maths](https://docs-review.artube-888.live/en/backend/rgs/publishing-math/).

## 1. The artifact (what Artube Hub accepts)

A flat folder: one uncompressed manifest, and one weights table and one books file per mode.

```
math/
  index.json                      the manifest (plain JSON, ≤ 4 MiB)
  lookUpTable_base_0.csv.zst      weights: id,weight,multiplier (zstd CSV)
  books_base.jsonl.zst            books: one JSON value per line (zstd JSONL)
  lookUpTable_buyfs_0.csv.zst
  books_buyfs.jsonl.zst
```

The file names are the ones `index.json` references. artubeplate's writers use the names above.
The folder must hold nothing else: a stray `.DS_Store` fails the upload.

### index.json

```json
{
  "settings": {
    "betCredit": 100,
    "gameModes": [
      { "name": "base",  "cost": 100,  "type": "None",     "rtp": 96.2, "volatility": "High" },
      { "name": "buyfs", "cost": 7500, "type": "Purchase", "rtp": 96.2, "volatility": "Very High" }
    ],
    "config": { "schema": "artubeplate/slot@1", "board": { "reels": 6, "rows": 5 }, "symbols": [] }
  },
  "modes": [
    { "name": "base",  "events": "books_base.jsonl.zst",  "weights": "lookUpTable_base_0.csv.zst" },
    { "name": "buyfs", "events": "books_buyfs.jsonl.zst", "weights": "lookUpTable_buyfs_0.csv.zst" }
  ]
}
```

| Field | Rule |
|---|---|
| `settings.betCredit` | Integer ≥ 1. How many credits make one base bet. At 100, payouts step in 0.01× of the bet. |
| `gameModes[].name` | `[A-Za-z0-9_]{1,32}`, unique. It is the `gameMode` string the client sends to `spin` (case-sensitive). |
| `gameModes[].cost` | Integer ≥ 1, in credits. The client sees `priceMultiplier = cost / betCredit`. |
| `gameModes[].type` | `None`, `LuckyBet` or `Purchase` (case-sensitive). The client receives `Purchase` as `BuyFeature`. |
| `gameModes[].rtp` | The declared RTP in percent, strictly between 0 and 100. |
| `gameModes[].volatility` | `Very High`, `High`, `Medium`, `Low` or `Very Low`. |
| `settings.config` | Anything. It reaches the client unchanged as `session.gameSettings.config`. The platform does not read it. |
| `modes[]` | `{ name, events, weights }` for every declared mode. Bare file names (no paths), each file used once. |

A game has 1 to 50 modes.

### The weights table

```
0,217638304,0
1,29525956,10
2,10431457,15
```

| Rule | Detail |
|---|---|
| Row format | Exactly `id,weight,multiplier`: ASCII digits, no header, no spaces, LF line endings, no blank lines, at most one trailing newline, no byte order mark, each row ≤ 128 bytes. |
| `id` | For you. The platform does not use it to pick an outcome. |
| `weight` | ≥ 1. A zero weight is rejected: drop the row from both files. |
| `multiplier` | The payout in credits (0 is a loss). The win is `multiplier / betCredit` times the base bet: at `betCredit: 100`, `116` pays 1.16× the bet. |
| Same multiplier | Rows that pay the same multiplier must have the same weight. Artube's page has accepted different weights since November 2026. artubeplate keeps the stricter rule. |
| Distinct multipliers | At most 10,000 per mode. |
| Payout step | Keep every multiplier a multiple of `betCredit / 10` (10 credits at `betCredit: 100`). |

The Games API pays `floor(multiplier / betCredit × bet)` to the cent on Artube's 14-bet ladder
(0.10 to 100 EUR at Bet Factor 1.0). A finer step is floored on some bets: the smallest bet loses
0.5-0.8 RTP points and the game fails Artube's math acceptance. For a finer step, ask your Artube
AM for a Bet Factor before Live Ready (0.05× → 2.0, 0.04× → 2.5, 0.02× → 5.0). A step of 0.01× or
finer is not allowed. `math validate` warns with the Bet Factor to ask for, or fails the set.

### The books file

- One JSON object or array per line (not `null`, a number or a string), no blank lines.
- Each line ≤ 96 KiB, nesting depth ≤ 64.
- Row N of the weights describes the outcome on line N of the books. The line counts must match.
- The platform does not parse the line. It hands it to the client as `spinResult.payload`.

### Compression

Every weights and books file is exactly one zstd frame: no concatenated streams, no trailing
bytes. `index.json` is not compressed. The whole set may be up to 10 GiB compressed and 50 GiB
uncompressed.

### RTP

```
computed RTP = Σ(weight × multiplier) / Σ weight / cost × 100
```

The computed RTP must match the declared `rtp` within ±0.50 percentage points (both rounded to 2
decimals). RTP is taken against the mode's `cost`, not `betCredit`.

Example: `cost: 100`, rows `0,1,0` and `1,1,192` give 192 / 2 / 100 × 100 = 96%.

### How the platform plays it

The platform charges `allowedBets[betIndex] × priceMultiplier`, draws one row by `weight` with its
own RNG, and credits `multiplier / betCredit × bet` (capped by the operator's max win, if one is
set). It returns the book line of that row as `spinResult.payload`, with
`winMultiplier = multiplier / betCredit`.

### Checking a set

```bash
npx artubeplate math validate math
```

`math validate` runs every rule above, streaming, and exits with code 1 when the Hub would reject
the set. `math stats` prints the same report and does not fail. `--json` prints it as JSON. In a
game project these are `npm run math:check` and `npm run math:stats`. The dev server also
validates `math/` when it starts.

`math validate` also checks the rows of Artube's TRC (Checklist #2) that a math folder can prove.
Each is `pass`, `warn`, `fail` or `skip` with one line of reason. A `fail` exits with code 1.

| Id | TRC row | Passes when |
|---|---|---|
| `rtp-range` | 68 | Every mode's RTP is inside 95% to 98%, computed and declared. More than 0.5 points between the two fails (the Hub's limit), more than 0.1 warns. |
| `feature-buy` | 39 | Every bonus feature the books show has a mode of type `Purchase` in which more than half of the rounds start it. |
| `rules-inputs` | 43, 44 | `settings.config` carries what the paytable and the rules print: symbol payouts, winning lines, modes and their costs, the max win, the RTP, the free spins trigger and retrigger. A missing input warns. |

`feature-buy` reads the book events. `--no-books-check` skips it, and `--reader reader.json` names
a game's own events. In `--json` the rows are `trc`: `{ id, rows, label, status, reason, items }`.
From the library: `(await validateDir('math')).trc`, with `trcCheck` and `trcFailed` from
`@artubeplate/core/math`.

## 2. `settings.config`: the slot description (`artubeplate/slot@1`)

The template reads the board, the symbols and the paytable from `settings.config`. A new math
folder changes the reels, the paytable and the rules with no code change.

```json
{
  "schema": "artubeplate/slot@1",
  "title": "Artube Rush",
  "board": { "reels": 6, "rows": 5 },
  "symbols": [
    { "id": "H1", "name": "Ampersand", "kind": "high",    "label": "&", "color": "#ff5a36" },
    { "id": "L1", "name": "Type R",    "kind": "low",     "label": "R", "color": "#ff9d85" },
    { "id": "W",  "name": "Wild",      "kind": "wild",    "label": "*", "color": "#dcfa43" },
    { "id": "S",  "name": "Scatter",   "kind": "scatter", "label": "!", "color": "#ff3ea5" }
  ],
  "pays": { "unit": "totalBet", "ways": 15625, "table": { "H1": { "3": 0.5, "4": 1, "5": 2, "6": 5 } } },
  "wild": { "symbol": "W", "reels": [1, 2, 3, 4, 5] },
  "scatter": { "symbol": "S", "freeSpins": { "4": 10, "5": 12, "6": 14 } },
  "freeSpins": { "retrigger": 5, "retriggers": { "3": 5, "4": 7, "5": 9, "6": 11 } },
  "features": [
    { "id": "cascade", "title": "Cascades", "text": "The symbols of every win leave the board. The symbols above fall into the gaps and new ones drop in from the top." },
    { "id": "frames", "title": "Framed symbols", "text": "A framed symbol that is part of a win turns into a Wild where it stands.", "symbol": "W" }
  ],
  "maxWin": 5000,
  "modes": { "buyfs": { "name": "Free Spins", "description": "Buy the free spins." } },
  "texts": { "about": "{{title}} is a 6x5 slot with 15,625 ways." }
}
```

This is the showcase's config, shortened. A lines game sets `pays.unit: "lineBet"` with
`pays.lines` and `paylines` in place of `pays.ways`.

| Field | Required | Meaning |
|---|---|---|
| `board` | yes | `{ reels, rows }`, positive integers. |
| `symbols` | yes | `{ id, name?, kind?, label?, color?, image? }`. `kind` is `high`, `mid`, `low`, `wild`, `scatter` or `special`. `image` is a URL of the symbol's art. A relative path resolves against the game's page (keep the files in `public/`). Without it, the client draws a tile from `color` (or a default for the kind) and `label`. |
| `title` | no | The game's name (window title, rules). |
| `pays` | no | `table[symbol][count] = pay`. `unit: "lineBet"`: the pay multiplies one line's bet (total ÷ `lines`). `"totalBet"`: it multiplies the total bet. The rules show every pay as × total bet. `ways` (such as `3125`) without `paylines` makes it a ways game: a pay is that of one way. |
| `paylines` | no | `[line][reel] = row`, 0-based. Drawn in the rules. |
| `wild` | no | The wild's id, the reels it lands on, its multipliers and whether several on one line add up. |
| `scatter` | no | The scatter's id, its pays by count and the free spins it awards by count. |
| `freeSpins` | no | `retrigger`: spins added by a retrigger. `retriggers`: spins added by scatter count (`{ "3": 5, "4": 7 }`), listed in the rules in place of the single number. `sticky`: wilds stay for the rest of the round. |
| `features` | no | `[{ id?, title, text, symbol? }]`: a heading and a paragraph for each mechanic the other fields do not describe. The rules show them after the paytable. `symbol` puts that symbol's tile beside the text. |
| `bonus` | no | The bonus screens: `name` (default "Free spins") and `rules`, a paragraph each (default `texts.freeSpins`, else derived from `wild` and `freeSpins`). |
| `maxWin` | no | The round cap as × total bet. Shown in the rules. The HUD's top strip shows it only when the game sets `hud.features.maxWin: true`. |
| `modes` | no | Card copy per mode id: `name`, `description`, `image`. |
| `texts` | no | Your own copy by topic: `about`, `wild`, `scatter`, `freeSpins`, `respin`. `{{title}}` interpolates. |
| `intro` | no | The intro screen: `show: false` turns it off. `subtitle`. `slides: [{ title, text, image?, symbol?, badge? }]`, up to three. Without `slides`, cards are derived from the wild, the free spins, the max win and the modes. |

`buildSlotRules` (in `@artubeplate/core/rules`) turns this and the session's modes into the INFO
window. `rulesGaps` lists what Artube's review asks of the rules and the config does not give.

The core ignores fields the schema does not name, and they reach the client like the rest. The
showcase carries three for its own scene: `cascade.trail` (the multiplier trail of the base game
and of the free spins), `frames` (the reels a framed symbol lands on and what it becomes) and
`awards` (the scatter counts that trigger and retrigger).

Without a valid config the template falls back to an empty 6×5 board description and warns in the
console. `npm run math:config` (`artubeplate math config math`) writes a starter config into
`index.json`. It reads the base mode's books to infer the board size and the symbol set, and names
symbols by convention (`H1` high, `M1` mid, `L1` and card ranks low, `W` wild, `S` scatter). It
cannot infer the paytable: add `pays` and `paylines` (or `pays.ways`) by hand. Editing
`index.json` does not touch the weights or books.


## 3. The book: what the template animates

The template's `interpretBook` (`src/game/model.ts`) folds the book line into a round model: the
opening spin, its cascades and the free spins, with every board the player sees worked out in
advance. It reads this event list:

```json
{
  "id": 8037,
  "payoutMultiplier": 10,
  "events": [
    { "type": "reveal", "gameType": "base",
      "board": [["L2","L5","H3","H3","H3"], ["L3","L3","L4","L4","L2"], ["L5","S","L2","L1","L4"], …],
      "frames": [{ "reel": 2, "row": 2 }] },
    { "type": "winInfo", "step": 1, "multiplier": 1, "totalWin": 0.1,
      "wins": [{ "symbol": "L2", "count": 3, "ways": 1, "win": 0.1, "mult": 1,
                 "positions": [{ "reel": 0, "row": 0 }, { "reel": 1, "row": 4 }, { "reel": 2, "row": 2 }] }] },
    { "type": "cascade", "multiplier": 2, "toWild": [{ "reel": 2, "row": 2 }],
      "drops": [["L5"], ["L3"], [], [], [], []] },
    { "type": "finalWin", "amount": 0.1 }
  ]
}
```

A round with free spins goes on after the opening spin's last cascade:

```json
    { "type": "featureStart", "totalSpins": 10, "count": 4, "positions": [{ "reel": 0, "row": 1 }, …] },
    { "type": "reveal", "gameType": "free", "board": […], "frames": […] },
    { "type": "winInfo", "step": 1, "multiplier": 2, "totalWin": 1.2, "wins": […] },
    { "type": "cascade", "multiplier": 4, "drops": […] },
    { "type": "freeSpinTrigger", "add": 5, "total": 15, "count": 3, "positions": […] },
    { "type": "freeSpinEnd", "total": 31.4 },
    { "type": "finalWin", "amount": 31.5 }
```

| Event | Fields | What the client does |
|---|---|---|
| `reveal` | `gameType` (`base` or `free`), `board` (`[reel][row]` symbol ids, row 0 on top), `frames?` (`[{ reel, row }]`) | Lands a spin. The `base` reveal is the opening spin, each `free` one adds a free spin. `frames` are the framed cells. |
| `winInfo` | `step` (1 to 4), `multiplier`, `totalWin`, `wins[]`: `{ symbol, count, ways, win, mult, positions[] }` | Shows the wins on the board in view. `step` is the step of the multiplier trail and `multiplier` its value, already inside every `win`. `count` is the reels in the run, from reel 1. |
| `cascade` | `multiplier`, `toWild?`, `drops` (`[reel]`, top to bottom), `frames?` | Follows a `winInfo`. Every cell of its wins leaves, except the framed ones in `toWild`, which turn Wild where they are and lose the frame. The columns fall, and `drops` fill each from the top. `frames` are the framed cells among the new symbols, as cells of the board after the fall. `multiplier` is the trail value the next win is paid at. |
| `featureStart` | `totalSpins`, `count`, `positions[]` | Starts free spins: `count` scatters at `positions` give `totalSpins` spins. |
| `freeSpinTrigger` | `add`, `total`, `count`, `positions[]` | A retrigger, credited to the free spin before it: `count` scatters add `add` spins. |
| `maxWin` | `amount` | The round reached the cap and ended there. |
| anything else | | Ignored (`freeSpinEnd`, `finalWin`, your own events). |

Rules:

- `win` values are × the base bet, before any mode price multiplier. A `win` of 0.5 at a 2.00
  bet shows 1.00.
- The book stores the board of each spin once. After a cascade `interpretBook` works the next
  board out from the cells that leave, the fall and the `drops`.
- A `winInfo` with no `cascade` after it ends the round: that is the cap. The wins are written in
  full, a `maxWin` event follows, and the row pays the cap.
- The line may be `{ "events": [...] }`, a bare array of events, or `{ "state": [...] }`.
  Extra top-level fields are fine.
- If a book carries `payoutMultiplier`, the validator checks it against the row's multiplier and
  warns on a mismatch. It is not a Hub rule.
- The book must agree with its row: its wins add up to `multiplier / betCredit` (before any cap).
  The platform does not check this. The client shows the platform's credited win either way.
- A book whose feature holds more spins than it announced still plays every spin.

`src/game/scenarios.ts` names rounds to ask the mock for (`dead`, `chain3`, `framedToWild`,
`retrigger`, `cap` and more), each as a predicate over a row's payout and book line.

This is Artube Rush's book, and its `interpretBook` reads these events only. The lines game
(`--template lines`) reads a lines book instead: `reveal` (`gameType` `base`, `free` or `respin`,
with `wilds: [{ reel, row, mult }]`), `winInfo` with a `line` on each win, `scatterWin`,
`featureStart`, `freeSpinTrigger`, `maxWin`, and the Stake math-sdk dialect of the same. Math in another format needs its own `interpretBook` and Present phase. The core hands you
`(payload, info)`.


## 4. Bringing math into a game

| You have | Do |
|---|---|
| An Artube set (`index.json` with `settings` + `.csv.zst` + `.jsonl.zst`) | Put it in `math/` (or scaffold with `--math <dir>`), then `npm run math:check`. |
| A Stake Engine `publish_files` folder | `npm run math:from-stake -- <dir> --out math` |
| Plain `.csv` / `.jsonl`, or multi-frame `.zst` files | `npx artubeplate math pack <dir> --out math` |
| A set without `settings.config` | `npm run math:config` |
| A set elsewhere on disk | `ARTUBEPLATE_MATH=../other-set npm run dev` plays it without copying. |

`npm create artubeplate my-game -- --math <dir>` picks the game from the set. A config with
`paylines` or `pays.lines` gets the lines game, which plays a lines book on any board.
A config with `cascade` or `pays.ways` gets Artube Rush, which reads its own events only. A set
with neither, a set with no config and a Stake folder get the lines game. `--template rush|lines`
overrides the choice.

### From Stake Engine

Both formats use the same file names and `id,weight,payout` rows, with payouts as integers × 100.
A Stake manifest has `modes[]` with a float `cost`, plain `.csv` weights, zero weights, and any
weights on rows sharing a payout. Artube rejects all four.

What `math from-stake` does:

| Step | Detail |
|---|---|
| `betCredit` | Defaults to 100, so `cost 1.0` becomes 100 credits. `--bet-credit <n>` changes it. |
| Mode types | Default by price: 1× `None`, below 5× `LuckyBet`, otherwise `Purchase`. Override with `--type bonus=Purchase` (repeatable). |
| Zero weights | The rows are dropped from both files. |
| Rows sharing a payout | Get one weight. `--equalize flatten` (default) gives every row in a group the group's mean weight: the payout distribution and RTP are kept, and the choice of book inside the group becomes uniform. `--equalize replicate` duplicates book lines in proportion to their weights (exact, up to `--max-copies`, default 32 per row, bigger files). |
| RTP | The declared RTP is recomputed from the converted table. |
| Volatility | `--volatility High`, or per mode `--volatility bonus="Very High"`. |
| `settings.config` | From `--config <file.json>`, else a starter config inferred from the books. |

The result is validated at once and can be uploaded. To play it, write the game's own
`interpretBook` for its events (section 3).


## 5. Shipping the math

The math is not in the build for Artube: `math/` sits outside `public/`, and the Vite plugin serves
it to the local mock RGS during `vite dev`.

1. `npm run math:check` prints `READY`.
2. In Artube Hub (the game must be in `Dev Ready`), open the game card, click Upload Math, select
   the `math/` folder, then Start Math Verification. The Hub reports declared and actual RTP per
   mode.
3. The Artube team promotes and publishes it per environment (DEV, Stage, Production). A rollback
   is publishing the previous version again.

When the math changes the game's modes, prices or config, the client reads them from the next
`session`. A client release is needed only when the book format changed.
