# Math workflow: from an idea to an upload

Seven steps. Each has one command or one decision, and one way to know it is done. The agent
skills in [`skills/`](../../skills/README.md) follow the same steps.

| # | Step | Do | Done when |
|---|---|---|---|
| 1 | Decide | Four decisions and one sentence of feel: RTP of each mode, max win, bet modes, the one feature the game is about. Pick a mechanic for the floor and one for the ceiling ([FEEL.md](FEEL.md)). | Half a page, approved. |
| 2 | Build | Write the generator in `math-src/`: a seeded round resolver that writes each event as it decides it, a simulation for each mode, a reduction to rows, an RTP pin, `writeArtifact('math', ...)`. | `math/` exists. |
| 3 | Analyze | `npx artubeplate math analyze math`. It validates the folder first, then analyses it. | The verdict is not `Not sound`. |
| 4 | Fix one thing | Take the first fix of the report. Change one lever, bring the RTP back, analyze with `--baseline`. | The number is in its range and no other left its own. |
| 5 | Repeat 4 | Until the verdict is `Sound`, or a person has accepted each thing that is left. | The coverage checklist has no `fail`, and each `warn` has a decision. |
| 6 | Play it | `npm run dev`, then force the rounds that matter. | The top win, a feature of every mode and the odd books of the report were played. |
| 7 | Ship | Upload `math/` in Artube Hub. Build the client with `npm run build`. | The Hub has verified the math. |

## Build

```js
import { writeArtifact } from '@artubeplate/core/node';
import { mulberry32 } from '@artubeplate/core/math';
await writeArtifact('math', { betCredit: 100, config, modes });   // replaces the folder
```

```bash
node math-src/generate.mjs
npm run math:from-stake -- <publish_files> --out math   # from Stake Engine instead
npm run math:config                                     # a set with no client config
```

Every row is a round the simulator produced. The events of a book add up to its row. Rows that
share a multiplier share one weight. Payouts stay on the payout step (0.10× at Bet Factor 1).
The kit has no simulator and no optimiser: the generator is yours. The format is in
[../MATH_CONTRACT.md](../MATH_CONTRACT.md).

## Analyze and fix

```bash
npx artubeplate math analyze math                      # the verdict, what to fix, nine numbers, coverage
cp -r math math-v1                                     # before a change
npx artubeplate math analyze math --baseline math-v1   # after it: what moved
```

Read the first screen in order: verdict, what to fix, headline numbers, coverage
([../ANALYZER.md](../ANALYZER.md)). Two kinds of change:

| Change | Reaches | Cost |
|---|---|---|
| Reweight: how often each simulated round is drawn | RTP, hit rate, real win rate, volatility, top win, feature frequency, money from the feature | No book changes, but every book is drawn more or less often: read all nine numbers again. |
| Change the design: a pay, a symbol count, a feature rule, the order of the steps. Then simulate again. | Everything, and the only way to move the typical feature, the sessions and the round details on purpose | The RTP moves and has to be brought back. |

One lever for each run. Never invent or edit an outcome.

## Play it

`npm run dev` runs the game on a mock RGS that draws from `math/`. A cheat plays a real row with
its real payout.

| Want | Open |
|---|---|
| The largest win of a mode | `http://localhost:8080/?cheat=base:win:max`, then SPIN |
| A round with a given event | `?cheat=base:event:featureStart` |
| A bought feature of a given size | `?cheat=buyfs:win:x100`, then buy the feature |
| One exact row, such as an odd book of the report | `?force=base:412` |
| The list | The island on the right edge of the game, or the key under Esc |

Check that the win box agrees with the wins shown and that nothing is celebrated at or below the
stake.

## Ship

1. The coverage line "Passes the Hub upload checks" passes, the three lines that name a TRC row
   pass (RTP inside 95% to 98%, every bonus feature can be bought, the rules have their inputs),
   and the report is kept with the set.
2. In Artube Hub (the game in `Dev Ready`): Upload Math, select the `math/` folder, Start Math
   Verification. The Hub reports declared against actual RTP for each mode.
3. The Artube team publishes the math for each environment.
4. The client: `npm run build` (no math, no mock). `npm run build:demo` holds both and never
   goes to Artube.

The math and the client ship separately. A change of the book format needs a client release first.

## Stop and ask a person

- One of the four decisions is missing.
- A mechanic needs a new event, a choice inside the round, or state between rounds.
- The validator warns about the payout step or the declared RTP.
- "The analyzer's own sums hold" fails and the cause is not the reader or the generator.
- A fix adds or removes a mechanic, or a forced round shows something the design did not intend.
