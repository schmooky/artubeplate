---
name: artube-math-analyze
description: Analyze the math of an artubeplate game with one command and say what is wrong with it and which feeling is missing. Runs `artubeplate math analyze`, reads report.json (checks, findings, payout, events, belief, prospect, round audit, sessions), ranks the findings into a fix list and compares against a baseline. Use when the user says "analyze the math", "check the metrics", "is this math any good", "what's wrong with the math", "why does the game feel flat / dead / stingy", "how does the feature feel", "run the metrics analyzer", "audit the books", "compare with the previous math", "did the change help", or hands over a math folder and asks for an opinion.
license: MIT
metadata:
  version: "3.1"
  repository: https://github.com/schmooky/artubeplate
---

# Analyze an Artube math set

Analyze, rank, present, ask. Fixes belong to `artube-math-tune`.

Never judge math by RTP and volatility alone. Two games with the same RTP and volatility can feel
opposite. Read the round as a sequence, step by step: what is banked, what is still hoped for,
whether the dream (the large win) is still open, whether each chain builds link by link. Then
name the feel law of `docs/guides/FEEL.md` section 3 that is broken.

## Steps

1. Validate: `npx artubeplate math validate math`. An invalid set is not worth analyzing.
2. Analyze. Writes `math-analysis/report.html` and `report.json`; an `--out` inside `math/` is
   refused. Add `--reader <file.json>` (the game's step events), `--targets <file.json>` (the
   brief's limits), `--baseline <previous folder or report.json>` as needed.
   ```bash
   npx artubeplate math analyze math --reader math-src/reader.json --verbose
   ```
3. Read `report.json` in this order. Every name, id and number comes from the file.
   1. `settings`, per mode `level`, `books`, `effectiveBooks`, `notes`: what was measured.
   2. Per mode `checks`. With `pass: false`, ignore the numbers it guards and fix the cause in
      `failureMeans`. `pass: null`: the test does not apply.
   3. Per mode `prospect`: `stages` (what is banked, `open`, `ceiling`, `foresight`), `feature`
      (feel, floor, ceiling), each chain link by link, `channels` (role and feel of each mechanic),
      `pairs` (stack, add, trade), `reveal`, `hopeTime`, `dreamCloses`.
   4. `issues`: error, warn, info.
   5. `payout`, `events`, `belief`, `audit`, `sessions`, then `comparison` and `limits`.
4. Rank the findings ([references/agent-method.md](references/agent-method.md)). Look up each id
   in [references/issues-to-fixes.md](references/issues-to-fixes.md).
5. Answer in the format below, then ask which fix to test first. Stop.
6. On a decision: `cp -r math math-v1`, hand the fix to `artube-math-tune`, run again with
   `--baseline math-v1`.

## Rules

- Judge against the brief's target feel (`docs/math-brief.md`) or a baseline. Values of the test
  game in the report are references, never norms. An info finding is a number to look at.
- Give every number with its mode, its unit and the books behind it. 0.4% of 300 books is one book.
- After a change of weights, belief, prospect, audit and session numbers describe the old set.
- Compare like with like: same reader and facts, timing, seed and `k`.
- Report shares of round types and archetypes, never the type of one round.
- Stop and ask the human when a check fails because of the books or the reader, when the set
  reaches only level 0 and the question needs more, when a pressure limit of the brief breaks,
  when a finding needs a design change, or when there is no brief and no baseline.

## References

| File | Read it for |
|---|---|
| [references/command-and-json.md](references/command-and-json.md) | Flags, the summary, the library call, every field of `report.json`. |
| [references/issues-to-fixes.md](references/issues-to-fixes.md) | Every finding id: severity, limit, feel law, what the player feels, the change. |
| [references/agent-method.md](references/agent-method.md) | The work loop, ranking, what a failed check means. |
| [references/metrics.md](references/metrics.md) | Metric ids and how to read them. |
| [references/round-audit.md](references/round-audit.md) | Round types, rules, far books, session archetypes. |

## Answer format

- First line: mode, books, level, checks passed. No preamble, no recap, no method, no praise.
- Then the problems, worst first, at most seven. Each is three lines:
  1. `<finding id>` (law N): what is wrong with the number, with its unit (`one-jump` (law 5):
     stage "Result" releases 82% of the variance).
  2. Feels: what the player feels or misses at that step.
  3. Change: the one knob to turn.
- Then one line on the feel: the feature's feel word, floor (`delivers`), ceiling (`topShare`),
  each chain in one phrase, how the pairs mix.
- Last: one line of limits, the path of `report.html`, the question. No em dash, no middle dot.
