---
name: artube-math-build
description: Build the math of an artubeplate game. Write the round simulator, write every step the player sees as an event the analyzer reads as a step, turn simulated rounds into an Artube math set (index.json, weights tables, books files) with @artubeplate/core/node, pin the RTP and get the set through `artubeplate math validate`. Use when the user says "build the math", "write the generator", "simulate the game", "generate books", "make the math folder", "regenerate the math", "bring Stake Engine math into the game", "convert publish_files", or after a mechanics shortlist is approved.
license: MIT
metadata:
  version: "3.1"
  repository: https://github.com/schmooky/artubeplate
---

# Build an Artube math set

Output: `math/`, flat: `index.json` and per mode `lookUpTable_<mode>_0.csv.zst` (weights) and
`books_<mode>.jsonl.zst` (books). The platform draws a row by weight and hands the client the book
on the same line. Contract: `docs/MATH_CONTRACT.md`.

The kit writes (`writeArtifact`), validates, packs (`math pack <dir> --out math`), converts
(`math from-stake`) and seeds (`mulberry32`). It has no simulator, no reel strips, no optimiser,
no Book of Changes converter and no feature tag on a row: feature rates come from book events.
The generator is code you write in `math-src/`. The only example is the showcase generator of the
artubeplate monorepo (`math/src/`), with known shortcuts ([references/generator.md](references/generator.md)).

## Steps

1. Inputs: the approved brief with its target feel (`docs/math-brief.md`) and the mechanics
   shortlist. Missing: `artube-math-brief`, `artube-math-mechanics`.
2. Fix the events of each mechanic with `artube-math-books`. A new event type is client work:
   get it accepted first.
3. Write the round resolver `(mode, rng) => { events, credits }`: it draws, writes each event
   when it decides it, and stops at the max win ([references/generator.md](references/generator.md)).
4. Make every step the player sees a step for the analyzer: one event per cascade, respin, coin,
   pick or reveal, named in the reader's `stepEvents` with its `mechanic`, and the state after
   each change ([references/analyzable-books.md](references/analyzable-books.md)). Write the
   reader file `math-src/reader.json`.
5. Simulate each mode from its own seed. Reduce rounds to rows, several books per payout. Pin
   the RTP as a function of the multiplier only. `writeArtifact('math', ...)` replaces the folder.
6. Validate until `READY`; read every warning ([references/artifact-limits.md](references/artifact-limits.md)).
7. Run the book check of `artube-math-books` (`scripts/check-books.mjs`).
8. Analyze with the reader file (`artube-math-analyze`). Done when no finding of level data
    fires (`no-events`, `unreadable-books`, `unexplained-payout`, `law-1`, `law-2`) and each
    mechanic of the shortlist has its row in `prospect.channels`.

```bash
node math-src/generate.mjs                       # ends with writeArtifact and validateDir
npx artubeplate math validate math [--json]      # exit 1 when the Hub would reject the set
npx artubeplate math stats math [--json]         # weights-table numbers, never fails
npx artubeplate math config math                 # a starter settings.config
npx artubeplate math analyze math --reader math-src/reader.json
npm run dev                                      # validates math/ and plays it on the mock RGS
ARTUBEPLATE_MATH=../other-set npm run dev        # play another set without copying it
```

Node 22.15 or newer (zstd in `node:zlib`). A plain `.mjs` generator needs no extra dependency.

## Rules

1. Every row is a simulated round. Reweighting changes how often it is drawn, never a payout or a book.
2. A book pays exactly its row (multiplier ÷ `betCredit`). Coarsen the game's pays, never a row.
3. Stop at the cap; never clip after (the showcase clips: do not copy it).
4. Rows that share a multiplier share one weight. To favour one book, repeat its line as more rows.
5. One seed per mode, written down. No `Math.random()`.
6. The generator lives in `math-src/`, never in `math/` or imported by `src/`. Only the set in
   `math/`; reports go to `math-analysis/`.
7. Ludomancy values belong to its test game. They are never targets.

## Coming from Stake Engine

`npm run math:from-stake -- <publish_files dir> --out math` converts the folder and validates.
Options: `docs/MATH_CONTRACT.md` section 4. Use `--equalize replicate` when event numbers matter.
Books stay in the Stake dialect (`artube-math-books`, `references/dialects.md`).

## Stop and ask the human

When a Bet Factor is needed, a mode passes 10,000 distinct payouts, the natural RTP is more than
about 1 point off (`artube-math-tune`), the max win is hit more often than the brief allows or
never, or a mechanic needs strip order and the game has no strips.

## References

| File | Read it for |
|---|---|
| [references/generator.md](references/generator.md) | Skeleton, resolver rules, reduction, the RTP pin, the showcase generator. |
| [references/analyzable-books.md](references/analyzable-books.md) | Steps, `stepEvents`, `mechanic`, the reader file, how to tell the reader is wrong. |
| [references/artifact-limits.md](references/artifact-limits.md) | Every limit of the format with its validator code. |

## Answer format

- Lead with the result: what was written, `READY` or the failing codes, rounds, seeds, natural RTP and pin factor.
- A problem is three lines: what is wrong (code or finding id, the number with its unit), what the player would see, the one change.
- No preamble, no recap, no praise. No em dash, no middle dot.
