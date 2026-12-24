---
name: artube-math-analyze
description: The entry skill for the math of an artubeplate game on the Artube RGS. Runs `artubeplate math analyze`, reads its first screen (verdict, what to fix, nine headline numbers, coverage checklist), fixes one thing at a time and checks the set before a release. Routes design to artube-math-design and generator or book work to artube-math-build. Use when the user says "analyze the math", "is this math any good", "why does the game feel flat / dead / stingy", "tune the math", "the RTP is off", "raise the hit rate", "less volatile", "fix what the analyzer flagged", "compare with the previous math", "is the math ready", "force a bonus", "show me the max win".
license: MIT
metadata:
  version: "4.0"
  repository: https://github.com/schmooky/artubeplate
---

# Analyze, fix and release an Artube math set

```bash
npx artubeplate math analyze math     # validates, analyses, writes math-analysis/report.html
```

The report explains every number where it shows it. Read it, do not restate it. Flags:
`--reader math-src/reader.json` (the game's own events), `--targets math-src/targets.json` (the
design's own ranges), `--verbose`, `--json` (`overview.verdict`, `.fixes`, `.core`, `.coverage`).

No math folder yet, or a question about modes and mechanics: `artube-math-design`. The generator,
book events, a `math validate` code: `artube-math-build`.

## Read the first screen in order

1. **Verdict.** `Not sound`: correct the errors, nothing else. `Valid, needs work`: take fix 1.
   `Sound`: release.
2. **What to fix.** Already ordered. Each fix names what the player feels and the lever.
3. **Headline numbers.** Nine, each with its meaning, healthy range, feeling and lever. The
   ranges are the tool's own: a game meant to sit outside one says so in the targets file.
4. **Coverage.** Thirteen lines, three of them rows of Artube's TRC (RTP inside 95% to 98%,
   every bonus feature can be bought, the rules have their inputs). A `fail` or `warn` there
   outranks any opinion about feel.

Open the folded details only for the number you are changing.

## Fix one thing

1. `cp -r math math-v1`.
2. Change one lever in `math-src/`. Bring the RTP back as the only second change.
3. Regenerate, then `npx artubeplate math analyze math --baseline math-v1`.
4. Keep it if the number is in range and no other headline number left its own.

Reweighting reaches sums over the weights: RTP, hit rate, real win rate, volatility, top win,
feature frequency, money from the feature ([references/reweighting.md](references/reweighting.md)).
Typical feature, sessions and the round details need a design change and a new simulation.
Never invent or edit an outcome.

## Before a release

1. Coverage has no `fail`, and each `warn` has a decision by a named person.
2. Play the top win, a feature of every mode and the odd books of the report:
   `?cheat=base:win:max`, `?force=base:<row>` ([references/cheats.md](references/cheats.md)).
3. `npm run build` ships no math and no mock. `npm run build:demo` never goes to Artube.

## Ask the author only

Which fix to take when it is a matter of taste; the decision on a coverage warning; and stop
when a fix adds or removes a mechanic or survives three tries.

## Answer

At most six lines: the verdict as printed, the one fix worked on with its number before and
after, what left its range, the next fix, the path of `report.html`. No em dash.
