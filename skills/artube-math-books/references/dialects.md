# Book dialects: what reads what

| | artubeplate events | Stake math-sdk | Book of Changes |
|---|---|---|---|
| Style | Explicit event list: every board, win, position, total | Explicit event list, other names and units | Packed list of what chance decided; a shared kernel derives the rest |
| Source | `docs/MATH_CONTRACT.md`, the showcase generator | a Stake `publish_files` folder | the team's mechanics library (`book-of-changes`) |
| `math validate` | yes | after `math from-stake` | yes: nothing reads inside a book |
| Template `interpretBook` | yes | yes, the common events | no |
| Analyzer, default reader | yes | yes | no: no events, level 0 only |
| Cheats by event type | yes | yes | no: no `type` field |
| Converter | | `artubeplate math from-stake` (the folder; books pass as they are) | none, in either direction |

## Stake Engine math-sdk

`npx artubeplate math from-stake <publish_files> --out math` converts the manifest, the zstd
weights, drops zero weights and gives one weight per payout. Books are not rewritten. The template
and the analyzer read the Stake names directly:

| Stake | artubeplate |
|---|---|
| `gameType: "basegame"`, `"freegame"` | `base`, `free` |
| cells `{ "name": "H1" }`, boards padded with one row above and below | symbol ids, the visible window |
| `kind`; `meta.lineIndex`, `meta.multiplier`, `meta.globalMult` | `count`; `line`, `mult` |
| `freeSpinTrigger { totalFs, positions }` starts the feature | `featureStart { totalSpins }` |
| wins × 100 | wins × the base bet. The unit is detected per round from the row. |
| `tumbleBoard` | a cascade step for the analyzer. The template client does not play it. |

- `--equalize flatten` (default) gives every row of a payout the mean weight of the group. RTP
  and payouts are kept, the choice of book inside a payout becomes uniform, so event rates change.
  Use `--equalize replicate` when event numbers matter.
- Stake events the template does not know (tumbles, global multiplier updates) play wrong until
  the client learns them.

## Book of Changes

A book is `{ "v": 1, "g": "<game>@<version>", "m": "<mode>", "p": <payout>, "s": [[code, ...args], ...] }`:
boards as strings (reels left to right, each bottom to top, one character per symbol) and money
totals in integer `unit` fractions of the bet. Win positions, counts and counters are derived by
one kernel that the client must also run.

- The package is private, unpublished, with no simulator, strips, RNG, weights or CLI. Do not
  import it. No converter exists; writing one means running its kernel.
- Use it as a design reference (`artube-math-mechanics`). Its step names (`spin`, `eval`,
  `tumble`, `enter`, `meter`, `award`, `cap`) are recipe notation, not event types.
- A game may ship packed books: it then needs the kernel in the client, its own `interpretBook`,
  phases, analyzer reader and cheat specs. That is a team decision, not a math task.

Its rules these skills keep: write the book while you simulate, one seed per mode, stop at the cap,
replay-test every book (`scripts/check-books.mjs`), real choices only as modes, report the return
by mechanic (`prospect.channels[].money`), anticipation from the book's own board.

## A format of your own

`docs/MATH_CONTRACT.md` allows it: the core hands the game `(payload, info)`. The other readers
then need help: a reader of your own (`defineBookReader`) or `stepEvents` for the analyzer, events
with a `type` or a `CheatSpec` with `where(book, x, row)` for cheats, and `PAYING` entries for the
book check.
