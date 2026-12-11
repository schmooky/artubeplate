---
name: artube-math-books
description: Design, change and check the books of an artubeplate game. A book is the event list the math writes for one round and the client plays (reveal, winInfo, scatterWin, featureStart, freeSpinTrigger and the game's own events). The skill keeps each book paying exactly its weights row, playable by the template's interpretBook, readable by the analyzer as steps and findable by dev cheats. Use when the user says "add an event", "the book format", "what goes in a book", "the client shows the wrong win", "books don't match the weights", "new mechanic needs events", "write interpretBook for", "Stake books", "Book of Changes books", "check the books", or when a mechanic is added to the math.
license: MIT
metadata:
  version: "3.1"
  repository: https://github.com/schmooky/artubeplate
---

# Books: the contract between the math and the client

A book is one line of `books_<mode>.jsonl.zst`: one round. The platform draws a row by weight,
pays its multiplier and hands the client the book on the same line (`spinResult.payload`),
never opening it. Four readers do:

| Reader | Where | Needs from a book |
|---|---|---|
| Client | `src/game/model.ts` (`interpretBook`), `src/phases/present.ts` | Every board, win, position and count it shows. It runs no evaluator. |
| Analyzer | `artubeplate math analyze` (the book reader) | The steps in display order, the money of each step, the feature facts. |
| Dev cheats | the mock RGS | A stable `type` on every event: event cheats are `<mode>:event:<type>`. |
| Validator | `artubeplate math validate` | One JSON object or array per line. An optional `payoutMultiplier` equal to the row. |

## The contract

A line is `{ "events": [...] }`, a bare array or `{ "state": [...] }`. Extra top-level fields
(`id`, `payoutMultiplier`) are allowed.

| Event | Fields | The template |
|---|---|---|
| `reveal` | `board[reel][row]` of symbol ids, `gameType` (`base`, `respin`, `free...`), `wilds?: [{ reel, row, mult }]` | plays it |
| `winInfo` | `wins[]: { line, symbol, count, win, mult, positions[] }`, `totalWin?` | plays it |
| `scatterWin` | `count`, `win`, `positions[]` | plays it |
| `featureStart` | `totalSpins` | plays it |
| `freeSpinTrigger` | `add` | plays it as a retrigger |
| `updateFreeSpin`, `freeSpinEnd`, `finalWin`, any other `type` | | ignores it |

Every `win` is × the base bet (the whole bet, before any mode price). Fields, config and the
round model: [references/event-contract.md](references/event-contract.md).

## Steps: a mechanic needs a new event

1. Check `artube-math-mechanics` (`references/events.md`): the present events may carry it.
2. Stop and ask the human. A new event type is a new Present phase: art, animation, sound.
3. Design the event: [references/new-event.md](references/new-event.md).
4. Write it in the generator at the moment the simulator decides it.
5. Read it in `interpretBook` and play it in a phase.
6. Make it a step for the analyzer: a `stepEvents` entry in the `--reader` file
   (`artube-math-build`, `references/analyzable-books.md`). The default reader already reads
   `cascade`, `tumble`, `tumbleBoard`, `holdStart`, `holdSpin`, `holdEnd`, `collect`, `pick`, `wheel`.
7. Add each paying event to `PAYING` at the top of `scripts/check-books.mjs`.
8. Check: validate, run the book check, play `?cheat=<mode>:event:<type>`, analyze. Done when
   `law-1` and `law-2` do not fire and the mechanic has its own row in `prospect.channels`.

## Steps: check the books of a set

```bash
npx artubeplate math validate math
node <this skill>/scripts/check-books.mjs math [--limit <n>]
npm run dev   # then ?cheat=base:event:featureStart or ?force=base:12
```

`check-books.mjs` sums the paying events of each book (`winInfo`, `scatterWin`, your `PAYING`
entries; default step events such as `holdEnd` are not in it), compares with the row (multiplier ÷
`betCredit`, capped at `maxWin`, half a credit of tolerance), prints the first disagreements and the
count of each event type, exits 1 on a disagreement. It writes nothing.

## Rules

1. A book pays exactly its row: its wins add up to multiplier ÷ `betCredit`. Else the win box
   disagrees with the wins on screen.
2. One event per thing the player sees, in display order, written when the generator decides it.
   Three cascades are three events. A step's wins follow it and come before the next step.
3. Results, not rules: the cells that changed, the new counter, the multiplier in force. The
   client never computes a win, counts a meter or decides a trigger (playbook SYS-2).
4. Money × the base bet, on the payout grid. No amount needs rounding to fit the row.
5. Stable camelCase `type` names (`cascade`, `coinLand`): a rename breaks client, reader and cheat links.
6. A book is complete: no reference to another round, the player, the bet or the balance.
7. The generator draws anything random and writes it down. A cosmetic choice only decides where a
   drawn result shows. Never write a board whose only purpose is to look close to a win.
8. Under 96 KiB and 64 levels a line: changes, not whole boards, in long features.
9. Do not import `book-of-changes`: [references/dialects.md](references/dialects.md).

## Stop and ask the human

- A new event type is needed, or an existing event must change shape.
- Books disagree with rows and the cause is a rounding or a cap decision.
- The team wants compact books read by a shared evaluator in the client. That is another architecture.

## References

| File | Read it for |
|---|---|
| [references/event-contract.md](references/event-contract.md) | The fields of each event, the config fields that go with them, the round model. |
| [references/new-event.md](references/new-event.md) | Designing an event, with examples that the default reader already reads. |
| [references/dialects.md](references/dialects.md) | Stake math-sdk books, Book of Changes books, a format of your own. |

## Answer format

- Lead with the result: the events, the fields, the file to change. No preamble, no recap, no praise.
- A problem is three lines: what is wrong (row, event, amount with its unit), what the player sees, the one change.
- Name the reader option or `PAYING` entry each new event needs. No em dash, no middle dot.
