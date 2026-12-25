---
name: artube-math-design
description: Decide what the math of an artubeplate game should be before any code. Four decisions from the author, one sentence of feel, a half page brief, a targets file the analyzer checks, and a shortlist from the team library of 217 mechanics (Book of Changes) with the book events each needs. Use when the user says "new slot", "write the math brief", "what should the RTP / volatility / max win be", "we want it to feel like...", "add a bonus buy or an ante", "which mechanics fit this game", "can we do X on Artube", "add free spins / cascades / sticky wilds / hold and win", "what will this mechanic do to the volatility".
license: MIT
metadata:
  version: "4.0"
  repository: https://github.com/schmooky/artubeplate
---

# Design the math of an artubeplate game

Output: `docs/math-brief.md` (half a page), `math-src/targets.json`, a shortlist of mechanics.
Then `artube-math-build`.

## Ask the author four things, once

| Decision | Why an agent cannot take it |
|---|---|
| RTP of each mode | Commercial and regulatory. The platform allows 95% to 98%. |
| Max win, × the base bet | Sets the tail and the rules text. |
| Bet modes: an ante, a buy, neither | Some markets forbid a bought feature. |
| The one feature the game is about | Features share one RTP. One gets the budget. |

And one sentence of feel ("steady wins, a feature most sessions see"). Everything else has a
default. Never guess an RTP or a max win.

## Steps

1. Turn the sentence into ranges for the nine headline numbers (`docs/ANALYZER.md` lists them
   with their defaults). Write only the ranges this game moves away from the default
   ([references/brief-template.md](references/brief-template.md)).
2. Modes and prices: [references/modes-and-pricing.md](references/modes-and-pricing.md).
3. Mechanics. Find each candidate; refuse a `no:` status and offer the nearest variant
   ([references/umbrellas.md](references/umbrellas.md)):
   ```bash
   grep -n -i "<word or trade name>" references/catalogue.md references/notes-*.md
   ```
   For each one kept, one line: its book events ([references/events.md](references/events.md)),
   its role (pays often, carries the big wins, or sets the pace) and the headline number it
   should move ([references/metric-effects.md](references/metric-effects.md)). Check each pair
   in [references/combinations.md](references/combinations.md).
4. The RTP budget, one line for each mode: base wins + trigger rate × mean feature win = RTP.
5. Stop for approval.

## Rules

- One book is one round from a table with no memory. Refuse a mechanic that needs the next paid
  spin to remember something, or a choice inside the round.
- At least one mechanic that pays often and one that carries the big wins.
- An effect in the library is a tendency: predict the number, then measure it.
- Use library ids. A trade name never goes into code, config or rules text.
- Do not import `book-of-changes`: it is private and has no simulator.
- A new event type is client work (art, animation, sound): ask before designing around one.

## Answer

The brief, or the decisions that are missing. A mechanic is one line: id, status, events, role,
the number it should move. No em dash.
