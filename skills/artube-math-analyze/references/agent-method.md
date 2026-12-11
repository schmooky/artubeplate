# The agent method

Source: Ludomancy Part 12. The person decides what the game must feel like. The agent simulates,
measures, checks and reports. Code that runs can still give wrong numbers: the checks protect.

## The work loop

1. Simulate: the generator in `math-src/` writes `math/` (`artube-math-build`).
2. Analyze with the game's reader file. Read `checks[]` first: no number of a level whose check fails.
3. Change one knob, restore the RTP with a second one (`artube-math-tune`).
4. Compare with `--baseline`: same reader, timing, seed and `k`.

## Read the round as a sequence

RTP and volatility say how much and how wide. They say nothing about when. Walk `prospect.stages`
in order and answer at each stage:

| Question | Field | Law |
|---|---|---|
| What is banked, what is still hoped for? | `banked`, `hope`, `blank`, `delivers` | 10 |
| Can this step still change the result? | `open`, `deadSteps` | 4 |
| Is the dream still open? | `ceiling`, `dream`, `dreamCloses`, `dreamTime` | 12 |
| Does the screen tell part of what comes next, not all of it? | `foresight`, `remaining` | 14 |
| Does each chain build, link by link? | `chains[].links[]` (`next`, `lift`, `news`, `pays`), `trend`, `lastLinkNews` | 7, 8, 9 |
| Who holds the floor, who the ceiling, how do pairs pay together? | `channels[].role`, `feel`, `pairs[].verdict` | 15, 16, 17 |
| Is one stage deciding everything? | `reveal[].points[].share`, `evenness` | 5, 6 |

## Rank the findings

1. Errors first. With any error the fix list has one item.
2. Then the measurement: failed checks and findings of level data. Fix the reader or the books
   before ranking anything they touch.
3. Then the pressure limits of the brief (losses shown as wins, blank teases, dry spell, loss per
   minute). A broken pressure limit outranks every feel target.
4. Then the other warns and the infos that miss the brief: by value ÷ limit, then by the share of
   rounds or time concerned, then by level (lower first: cheaper and it moves the levels above).
5. Merge by knob: `tingle`, many blank teases and a small chance at the tease are one problem.
6. Name what else each fix moves (`artube-math-tune`, `references/knobs.md`). At most seven.

## When a check fails

| Check | Look at |
|---|---|
| T2 (law 1), T3 (law 2) | The reader: a missing fact, small groups (`belief.smallGroupShare`), an unread paying event (`events.unexplainedBooks`). `artube-math-build`, `references/analyzable-books.md`. |
| T1 | The weights or the declared RTP. |
| T7, L38 | `audit.featurePurity`, then another `--k`. |
| T5, L32 | Durations and session settings. Any other exact check: a kit error, report it. |

- A statistical check near its `tolerance` needs a second seed. Never loosen a tolerance.
- Read letdown after each change: hope added in one place is letdown added in another.
- Never use the whole screen as a fact, never copy test-game values as targets, never present a
  cluster name as a finding. Repeat `limits[]` in one line.
