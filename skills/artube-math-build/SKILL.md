---
name: artube-math-build
description: Build the math folder of an artubeplate game. Write the round simulator, write every step the player sees as a book event the client plays and the analyzer reads, turn simulated rounds into an Artube math set with @artubeplate/core/node, pin the RTP and pass `artubeplate math validate`. Use when the user says "build the math", "write the generator", "generate books", "make the math folder", "add an event", "what goes in a book", "books don't match the weights", "the client shows the wrong win", "write interpretBook for", "convert publish_files", or when `math validate` prints an error code.
license: MIT
metadata:
  version: "4.0"
  repository: https://github.com/schmooky/artubeplate
---

# Build an Artube math set

Output: `math/`, flat: `index.json` and, for each mode, `lookUpTable_<mode>_0.csv.zst` (weights)
and `books_<mode>.jsonl.zst` (books). The platform draws a row by weight and hands the client the
book on the same line (`docs/MATH_CONTRACT.md`). The kit writes, validates, packs and converts a
set. It has no simulator and no optimiser: the generator is code you write in `math-src/`
([references/generator.md](references/generator.md)).

## Steps

1. Write the round resolver `(mode, rng) => { events, credits }`. It draws, writes each event
   when it decides it, and stops at the max win.
2. One event for each thing the player sees, in display order: each cascade, respin, coin, pick.
   The template plays `reveal`, `winInfo`, `scatterWin`, `featureStart`, `freeSpinTrigger`
   ([references/event-contract.md](references/event-contract.md)). A new type is client work:
   ask first, then [references/new-event.md](references/new-event.md).
3. Name the game's own events in `math-src/reader.json` so the analyzer reads them as steps
   ([references/analyzable-books.md](references/analyzable-books.md)).
4. Simulate each mode from its own seed. Reduce rounds to rows, several books for each payout.
   Pin the RTP as a function of the multiplier only. `writeArtifact('math', ...)`.
5. Check, in this order:
   ```bash
   npx artubeplate math validate math                              # until READY, TRC rows included
   node <this skill>/scripts/check-books.mjs math                  # each book pays its row
   npx artubeplate math analyze math --reader math-src/reader.json
   ```
   Done when the coverage lines on the upload checks, the RTP and its range, the books, the
   features and their purchase modes pass.
   A validator code: [references/artifact-limits.md](references/artifact-limits.md).

## Rules

1. Every row is a simulated round. Reweighting changes how often it is drawn, never a payout or a book.
2. A book pays exactly its row (multiplier ÷ `betCredit`), or the win box disagrees with the screen.
3. Results, not rules: the cells that changed, the counter, the multiplier in force. The client
   never computes a win.
4. Every `win` is × the base bet, on the payout grid. Coarsen the pays of the game, never a row.
5. Stop at the cap. Never clip after.
6. Rows that share a multiplier share one weight. To favour one book, repeat its line.
7. One seed for each mode, written down. No `Math.random()`.
8. `math/` holds the set and nothing else. Reports go to `math-analysis/`.

From Stake Engine: `npm run math:from-stake -- <publish_files dir> --out math`
([references/dialects.md](references/dialects.md)).

## Ask the author only

A new event type or a changed one; a Bet Factor; a mode past 10,000 distinct payouts; a natural
RTP more than about 1 point from the target (a design change, not a pin).

## Answer

What was written, `READY` or the failing codes, rounds, seeds, the RTP before the pin. A problem
is one line: what is wrong and the one change. No em dash.
