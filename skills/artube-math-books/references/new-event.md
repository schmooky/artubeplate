# Designing a new event

The contract carries lines, wilds with multipliers, a scatter pay, free spins with retriggers,
sticky wilds and a respin. Anything else needs its own event; the template ignores unknown types.
Before you design: tell the human (a new Present phase), read the library row
(`artube-math-mechanics`), check what pixi-reels already animates (cascades, hold and win).

## Design rules

The rules of `SKILL.md` hold. Two more for a new event: decide which events pay and tell both
`PAYING` in `scripts/check-books.mjs` and the reader (`money` or `total` of a `stepEvents` entry);
after each change write what later steps depend on (spins left, multiplier, coins on the board,
lives left), which the client shows and the analyzer uses as a fact.

## Examples the default reader already reads

With these names and fields the analyzer sees each event as a numbered step ("Cascade 2", "Hold
spin 3") with no reader file. What each one reads: `DEFAULT_STEP_EVENTS` in `artube-math-build`,
`references/analyzable-books.md`.

```json
{ "type": "winInfo", "wins": [{ "symbol": "H2", "count": 8, "win": 0.8, "mult": 1, "positions": [{ "reel": 0, "row": 1 }] }] },
{ "type": "cascade", "index": 1, "removed": [{ "reel": 0, "row": 1 }], "fill": [["K"], [], [], [], []], "multiplier": 2 }
```

- Cascade: `removed` leave, `fill` enters per reel, the rest falls. `multiplier` is the value for
  the next evaluation, written, never derived. A cascade with no win after it ends the chain.

```json
{ "type": "holdStart", "respins": 3, "coins": [{ "reel": 1, "row": 0, "value": 2 }] },
{ "type": "holdSpin", "landed": [{ "reel": 3, "row": 2, "value": 5 }], "respins": 3 },
{ "type": "holdSpin", "landed": [], "respins": 2 },
{ "type": "holdEnd", "win": 7 }
```

- Hold and win: `respins` is the count after the spin (reset on a hit). `value` is × the base bet.
  In `PAYING` list `holdEnd` only, or the coins count twice. Coins shown and not paid are the
  forfeit: record them. To count the hold as the feature, set `featureEvent` to `holdStart` (with
  `featureStart` too when the game also has free spins).

```json
{ "type": "wheel", "segments": [5, 10, 25, 100], "landed": 2, "win": 25 }
```

- Wheel or pick: the generator draws the result, the client spins to `landed`. Segments drawn as
  equal with unequal odds need a line in the rules. A pick writes the prize and, when the game
  shows them, the unpicked prizes. The tap chooses a position, never a prize.

## Examples that need a reader entry

```json
{ "type": "transform", "reason": "mystery", "cells": [{ "reel": 2, "row": 0, "to": "H1" }] }
{ "type": "multiplierUp", "scope": "feature", "value": 4 }
```

- `transform` comes after the `reveal` it changes and before the `winInfo` of the changed board.
  One per visible stage. As a step: `"transform": { "label": "Reveal", "mechanic": "mystery" }`.
- `multiplierUp.value` is the multiplier in force; later `wins[].mult` agree with it. As a step:
  `"multiplierUp": { "label": "Multiplier", "fact": "value" }`. The default reader already uses
  `updateGlobalMult { globalMult }` as the state of a free spin: name the event that way if it is
  state, not a step.

`stepEvents` fields and the `--reader` file: `artube-math-build`, `references/analyzable-books.md`.

## The client side

1. `src/game/model.ts`: a `case` for the `type` in `interpretBook` and a place in `SpinModel`.
   Keep the Stake-dialect tolerance of the existing cases if converted math may load.
2. `src/phases/present.ts` or a phase of its own: animate, never credit. Money comes from the platform.
3. Read the turbo state as the existing steps do, so turbo, skip and autoplay behave.
4. Rules copy: `settings.config.texts`, `bonus.rules`.

## Done when

- [ ] `npx artubeplate math validate math` prints `READY`.
- [ ] `scripts/check-books.mjs` reports no disagreement, with the new paying events in `PAYING`.
- [ ] `?cheat=<mode>:event:<type>` plays the event and the win box agrees with the events.
- [ ] The event plays at turbo, super turbo and skipped, and every win still shows.
- [ ] The analyzer shows the mechanic in `prospect.channels`, and `law-1` and `law-2` do not fire.
- [ ] The event and its fields are written in the brief.
