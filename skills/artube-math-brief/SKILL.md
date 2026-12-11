---
name: artube-math-brief
description: Turn a game idea into a math brief for an artubeplate game on the Artube RGS. The brief starts with the target feel (for each stage and each mechanic the feel word, the role, the floor, the ceiling, how each chain behaves link by link, which pairs stack, add or trade) and only then sets bet modes and prices, RTP, max win, an RTP budget, pressure limits and targets the analyzer can check. Use at the start of any math work, or when the user says "new slot", "write the math brief", "what should the RTP / volatility / max win be", "we want it to feel like...", "add a bonus buy or an ante", "set targets for the math", or asks for math changes when no written targets exist.
license: MIT
metadata:
  version: "3.1"
  repository: https://github.com/schmooky/artubeplate
---

# Math brief for an artubeplate game

The brief is `docs/math-brief.md` (a convention of these skills), written from
[references/brief-template.md](references/brief-template.md). Every later step is judged against
it. RTP and volatility come last in it: two games with the same pair can feel opposite.

## Steps

1. Read what exists: `npx artubeplate math stats math` when a set exists, `src/game/model.ts`
   for the events the client plays, the design notes the user names.
2. Write the target feel before any number (`docs/guides/FEEL.md`, section 9). One row per stage
   (base spin, trigger, each chain, the end) and per mechanic:

   | Write | Words | Read later from |
   |---|---|---|
   | Feel | `reliable`, `swingy` or `explosive` | `feature.feel`, `chains[].feel`, `channels[].feel`, `stages[].feel` |
   | Role | `floor`, `ceiling` or `pace`. At least one floor and one ceiling, at most one owner of the tease. | `channels[].role` |
   | Floor | Share of features that pay half the mean feature or more | `feature.delivers`, `feature.p10` |
   | Ceiling | Share of feature money the best 10% take; the dream, and how late it stays open | `feature.topShare`, `dreamCloses`, `stages[].dream` |
   | Each chain, link by link | Chance of one more link, news rising or falling, where the largest step sits, what is banked and what is hoped | `chains[].links[].next`, `lift`, `trend`, `newsCentre`, `lastLinkNews` |
   | Each pair of mechanics | `stack`, `add` or `trade`, and why | `pairs[].verdict` |
   | Time | Steps played with hope; steps after the result is decided | `hopeTime`, `deadSteps` |

3. Ask the human the decisions below, together, once. Never guess an RTP or a max win.
4. Choose the modes and prices: [references/modes-and-pricing.md](references/modes-and-pricing.md).
5. Write the RTP budget per mode: base RTP + Σ (trigger rate × mean feature win) = RTP. It closes
   before any code is written.
6. Write the pressure limits, then the measured targets. Mark each target linear (level 0 and 1:
   reweighting can hit it) or not (belief, prospect, sessions: checked after each change).
7. Write the display the game is measured with: steps, facts, what a tease is, durations.
8. Stop for approval. Then `artube-math-mechanics`.

## Decisions for the human

| Decision | Why an agent cannot take it |
|---|---|
| RTP of each mode | Commercial and regulatory. The platform checklist allows 95% to 98%. |
| Max win (× base bet) | Sets the tail, the cap rate and the rules text. Operators set their own cap too. |
| Bet modes, and whether a buy is allowed | Some markets forbid bought features. |
| Markets and their rules | Near misses, celebrations of wins at or below the stake, minimum round time. |
| Pressure limits | A duty of the designer, not a result of tuning. |
| The one feature the game is about | Features share one RTP. One of them gets the budget. |

## From a wish to a number

| Wish | Number (id for `--targets`) | Linear |
|---|---|---|
| "Wins should feel like wins" | wins above 0 and below the stake (`ldwRate`) | yes |
| "Not too streaky" | dry spell, 90th percentile (`drySpellP90`) | through `realWinRate` |
| "Big wins should not be the whole game" | `tail100`; `tierEntropy` | tail yes, entropy no |
| "The bonus should come often enough" | `triggerRate`; `noFeatureSessions` | rate yes, sessions no |
| "The bonus should be worth the wait" | `refund`; `dudRate`; `featureDelivers` | first two yes |
| "Something big can still happen" | `featureTopShare`; `dreamTime` | no |
| "Teases should mean something" | `conversion`; `blankTeaseRate`; `tingle` | first two yes |
| "Something happens every spin" | `thrillPerMinute`; `deadTime`; `hopeTime`; `deadSteps` | no |
| "The money should last" | `lasting`; `halfLife` | no |
| "Value for money" | `thrillPerStakeLost` | no |

Chains and pairs have no target id: read them in `prospect`. Definitions: `docs/guides/METRICS.md`.

## Rules

1. Feel first, numbers second. A brief with numbers and no target feel goes back to step 2.
2. Never copy a reference value as a target. Values quoted in these skills (tingle 0.59, travel
   4.25) belong to the one test game of the Ludomancy series. A target comes from the human, a
   baseline version of this game, or a game the team measured with the same tool.
3. Every target names its metric, mode, direction and unit: "blank teases, base, at most 3.0% of spins".
4. Pressure limits come before pleasure targets and no agent relaxes them.
5. Amounts in × the base bet: prices, payouts, max win, limits.

Platform facts (RTP window, payout step, mode types): template section 5 and
[references/modes-and-pricing.md](references/modes-and-pricing.md).

## Stop and ask the human

- A decision above is missing, or the target feel is adjectives with no stage or mechanic.
- A target breaks a law: more teases and a higher conversion at the same trigger rate; more
  delight with no more letdown; lower volatility with a larger tail share.
- A target needs a mechanic Artube cannot run (state between rounds, a choice inside the round).
- The target is "like game X" and nobody has measured game X.

## References

| File | Read it for |
|---|---|
| [references/brief-template.md](references/brief-template.md) | The template, target feel first. |
| [references/modes-and-pricing.md](references/modes-and-pricing.md) | Modes, prices, what a mode does to the session numbers. |

## Answer format

- Lead with the brief or the missing decisions. No preamble, no recap, no praise.
- Target feel first, one line per stage or mechanic: feel word, role, floor, ceiling, chain, pairs.
- Every number has a unit and a mode. A gap is three lines: what is missing, what the player
  would feel, the question to ask. No em dash, no middle dot.
