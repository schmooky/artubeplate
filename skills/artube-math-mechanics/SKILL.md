---
name: artube-math-mechanics
description: Choose and combine slot mechanics for an artubeplate game from the team library of 217 mechanics (Book of Changes). Says which mechanics fit Artube's pre-generated books, which book events each needs, which role each plays (floor, ceiling, pace), how its steps feel link by link, what it tends to do to the numbers, and whether a pair stacks, adds or trades. Use when the user asks "which mechanics fit this game", "can we do X on Artube", "add free spins / cascades / sticky wilds / hold and win / a multiplier ladder / a bonus buy to the math", "what will this mechanic do to the volatility or the feel", names a mechanic by a trade name, or hands over a feature list nobody has checked for conflicts.
license: MIT
metadata:
  version: "3.1"
  repository: https://github.com/schmooky/artubeplate
---

# Mechanics for artubeplate math

A mechanic adds no variance: the paytable and the weights fix it. A mechanic decides at which
step it is shown, so it decides what the player banks, hopes for and expects next. Choose each
mechanic for a role and for the feel of its steps.

## Steps

1. Read the brief and its target feel. No target feel per stage and mechanic: `artube-math-brief` first.
2. Find each candidate by id, name or trade name. The catalogue row gives status and umbrella;
   the umbrella names the notes file.

   ```bash
   grep -n -i "<word or trade name>" references/catalogue.md references/notes-*.md
   grep "^| .<id>. " references/catalogue.md references/notes-<umbrella>.md
   ```

3. Refuse a `no:` status early and offer the nearest variant ([references/umbrellas.md](references/umbrellas.md)).
   Read the Math column of the notes row: what is drawn, in which order, what to report.
4. Map it to book events ([references/events.md](references/events.md)). A new event type costs a
   Present phase in the client and a `stepEvents` entry in the analyzer's reader.
5. Give it a role (floor, ceiling, pace) and say how its steps feel: what each link banks, what
   it leaves to hope for, whether the dream stays open. Write the expected effect as a hypothesis
   with the number that will confirm it ([references/metric-effects.md](references/metric-effects.md)).
6. For each pair decide stack, add or trade, and check the conflicts ([references/combinations.md](references/combinations.md)).
7. Give each mechanic a line in the RTP budget: its share, its rate, the number its entry names.
8. Hand over the shortlist and stop for approval. Then `artube-math-build`.

## Rules

1. Every effect here is a tendency and every number of the series a reference of its one test
   game. Predict, then measure with `artube-math-analyze`. Copy no such number into a brief.
2. Do not import `book-of-changes`: private, no simulator, strips, RNG or CLI. Its recipes are notation.
3. Use library ids. Trade names are lookup keys: nothing generated (code, config, rules text,
   reports) carries one.
4. One book is one round from a table with no memory. A mechanic that needs the next paid spin to
   remember something is stateful: refuse it.
5. Stop and ask the human when a new event type is needed, the nearest variant changes the idea,
   two features compete for one RTP, more than one mechanic has an uncapped tail, or near a market
   rule: near misses in the reels (`virtual-reel-mapping`, `set-scatters`), wheels that look even
   and are not (`bonus-wheel`, `multiplier-wheel`), wins below the stake shown as wins.

## References

| File | Read it for |
|---|---|
| [references/catalogue.md](references/catalogue.md) | All 217 ids: name, umbrella, status, recipe. |
| `references/notes-<umbrella>.md` | One row per buildable id: what the player sees, the math. |
| [references/umbrellas.md](references/umbrellas.md) | Lever and usual effect per umbrella, refused requests and what to offer. |
| [references/events.md](references/events.md) | Which book events carry which mechanic today. |
| [references/metric-effects.md](references/metric-effects.md) | Budgets, shapes, usual role and effect per family. |
| [references/combinations.md](references/combinations.md) | Verdicts, recipes, conflicts with the feel and the platform. |

## Answer format

- Lead with the shortlist, one row per mechanic: id, status, events, role, feel of its steps, conflicts.
- A conflict is three lines: what fights (with the number that will show it), what the player
  feels or misses, the one change. Worst first.
- Never judge a mix by RTP and volatility alone: say which mechanic holds the floor, which the
  ceiling, how each pair pays together. No preamble, no recap, no praise, no em dash, no middle dot.
