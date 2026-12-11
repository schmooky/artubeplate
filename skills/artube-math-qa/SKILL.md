---
name: artube-math-qa
description: QA the math of an artubeplate game before it ships. Covers `artubeplate math validate` and `math stats`, the book-against-row check, the analyzer's checks, feel findings, rule failures and far books, playing any outcome in the game with dev cheats (`?cheat=`, the cheats island, `game.dev.play`, `?force=mode:row`), and the release rule that no math and no mock reach a production build. Use when the user says "check the math before upload", "is the math ready", "force a bonus", "show me the max win", "play row 123", "find a retrigger round", "add a cheat", "test the big win", "QA the feature", "why does this round look wrong", "what goes to Artube Hub", or before any math upload or release.
license: MIT
metadata:
  version: "3.1"
  repository: https://github.com/schmooky/artubeplate
---

# QA the math of an artubeplate game

Before a math upload or release, or to see one outcome in the game. Cheats work on the mock RGS
only: the dev server (`npm run dev`) and demo builds.

## Steps

In order: a later step is not worth running while an earlier one fails.

```bash
npm run math:check                                       # 1: artubeplate math validate math
npm run math:stats                                       # 2: artubeplate math stats math
node <artube-math-books>/scripts/check-books.mjs math    # 3
npx artubeplate math analyze math --reader math-src/reader.json --fail-on warn   # 4
npm run dev                                              # 5
```

1. Validate until `READY`. Every warning gets a written decision (`payout-step`: a Bet Factor
   agreed with Artube; `rtp-drift`: declare the computed figure; others: `artube-math-build`,
   `references/artifact-limits.md`).
2. Compare the weights-table numbers with the brief, per mode.
3. Books against rows: a mismatch is a win box that disagrees with the wins on screen.
4. Analyze (`artube-math-analyze`): every check passes, no error, each warn fixed or accepted in
   writing, audit rules `feature-no-spins`, `unexplained-payout`, `above-cap` at 0, far books read
   and played, the prospect matches the brief's target feel.
5. Play the cheats of every mode ([references/cheats.md](references/cheats.md)).
6. Run the release checklist ([references/release-checklist.md](references/release-checklist.md)).

## Rules

- A cheat selects a row of the shipped math. It never edits a board, a win or a balance (playbook SYS-2).
- No math and no mock in a build for Artube (SYS-6). `npm run build` drops both; `npm run build:demo`
  keeps both and never goes to Artube.
- Cheats prove what the client does with a book. Money rules, recovery and free rounds need a real session.
- A waived warning has a name and a date. Nobody waives an error.
- Every error found in a far book becomes a rule, a book check or a game cheat.
- `--no-books-check`, a looser tolerance and `--fail-on error` are for diagnosis, never a release.
- Test the exact folder that ships, after the last change of weights.
- Stop and ask the human when a warning needs a decision outside the code, a forced round shows
  what the design did not intend, a cheat needs an event the books lack (`artube-math-books`), the
  max win is never reached or far more often than the brief says, or a demo build may reach Artube.

## References

| File | Read it for |
|---|---|
| [references/cheats.md](references/cheats.md) | Cheat ids, the URL, the island, `game.dev`, game and network cheats, what to check in a forced round. |
| [references/release-checklist.md](references/release-checklist.md) | The gate before an upload, what ships where, the release note. |

## Answer format

- First line: ready or not, per mode: RTP declared and computed, max win and its odds, payout step.
- Then each blocker, worst first, in three lines: what failed (code, finding id or cheat id and
  row, the number with its unit), what the player would see or feel, the one change.
- Then waivers (who, when) and the path of `report.html`. No preamble, no recap, no praise, no em
  dash, no middle dot.
