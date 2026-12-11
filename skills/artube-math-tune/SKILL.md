---
name: artube-math-tune
description: Move a metric of an artubeplate math set to its target without breaking the others. Says which knob to test for each analyzer finding, which targets are linear constraints on the weights (payout and event level) and which need a design change (belief, prospect and session level), the order of operations, and how to keep the RTP pinned while a metric moves. Use when the user says "tune the math", "hit 96%", "the RTP is off", "raise the hit rate", "less volatile", "fewer dead spins", "the bonus comes too rarely", "the feature has no floor", "fix what the analyzer flagged", "reweight the books", "optimize the weights", or after `artubeplate math analyze` reports findings.
license: MIT
metadata:
  version: "3.1"
  repository: https://github.com/schmooky/artubeplate
---

# Tune an Artube math set

Use it when the owner chose a finding to fix or a number must reach a target. artubeplate ships
no optimiser: reweighting is code you write in the generator (`math-src/`).

## Steps

1. Analyze and keep a copy. Every check must pass before you tune.
2. Fix the brief's limits as constraints: RTP per mode, max win, pressure limits.
3. Take one finding. Its knob, and whether reweighting can do it: [references/knobs.md](references/knobs.md).
4. Design before weights. Bring the natural RTP within about 1 point of the target, simulate again.
5. Reweight for the linear targets, the RTP among them, in one solve ([references/linear-targets.md](references/linear-targets.md)).
6. Validate, run the book check of `artube-math-books`.
7. Analyze against the copy: checks, the number under test, letdown, pressure limits, then the
   prospect (does the round still read as the brief's target feel, stage by stage).
8. Log the knob, the RTP correction, numbers before and after, rounds and seed.

```bash
npx artubeplate math analyze math && cp -r math math-v1   # step 1
npx artubeplate math validate math                         # step 6
npx artubeplate math analyze math --baseline math-v1       # step 7
```

## Two tools

| Tool | Changes | Reaches | Cost |
|---|---|---|---|
| Reweight | How often each simulated round is drawn. | Level 0 and 1 numbers (weighted averages over books). | Belief, prospect, audit and session numbers go stale. |
| Change the design | A pay, a symbol weight, a trigger rate, a feature rule, the order of stages. Then simulate. | Everything; the only way to move belief, prospect and sessions on purpose. | The RTP moves and needs a second knob. |

## Rules

- One knob per experiment. The RTP correction is the only second change. Never hit a metric
  first and pin after: the RTP is one equation of the solve.
- A buy or an ante: price = mean payout ÷ RTP. Pin every mode again after a change of the feature.
- Aim for the declared RTP: the validator fails beyond 0.50 points and warns above 0.1.
- Never invent or edit an outcome. Rows that share a multiplier share one weight: to change the
  mix inside one payout, change how many rows each kind of book has.
- Simulate the same design with several seeds; report only changes larger than that spread.
- Targets come from the brief, never the test game. Pressure limits are no tuning room.
- Stop and ask the human when two targets contradict under a law, a band factor leaves 0.5 to 2,
  the RTP cannot be restored on the payout step, a fix adds or removes a mechanic, or a finding
  survives three experiments.

## References

| File | Read it for |
|---|---|
| [references/knobs.md](references/knobs.md) | The knob per finding id, what else moves, the levers, the RTP correction, the protocol. |
| [references/linear-targets.md](references/linear-targets.md) | A target as an equation, the solver, the mix inside a payout. |

## Answer format

- Lead with the result: the knob, its two values, the RTP correction, the seed.
- Then one line per number that moved more than the noise: `id` before, after, unit, mode.
- A side effect is three lines: what moved (finding id, number with unit), what the player feels
  or misses now, the next knob. Worst first.
- Never call a change good on RTP and volatility alone: say what it did to the feature's floor and
  ceiling, each chain and each pair. No preamble, no recap, no praise, no em dash, no middle dot.
