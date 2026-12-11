# Math workflow: from a brief to a shipped set

The steps, the commands and what "done" means at each. One agent skill per step:
[skills/README.md](../../skills/README.md). The kit writes, validates, converts, measures and plays
a math set. It has no slot simulator and no optimiser: the generator of a game is code you write.
The showcase generator in this repository's `math/` workspace is an example to read.

| # | Step | What to do | Skill and guide | Done when |
|---|---|---|---|---|
| 1 | Write the brief | Start from the target feel, per stage and per mechanic: reliable, swingy or explosive, the role (floor, ceiling, pace), the floor and the ceiling of the feature, how each chain should behave link by link. Then the frame (board, pay rule, max win, bet modes and prices, RTP per mode), an RTP budget per source (base game, each feature), targets as measured numbers with a limit (hit rate, trigger rate, volatility, the tail) and the pressure limits, set first: wins below the stake, blank teases, the dry spell, loss per minute, sessions that last. | `artube-math-brief`. [FEEL.md](FEEL.md), section 9. [METRICS.md](METRICS.md). | A person has approved it. |
| 2 | Pick the mechanics | For each candidate: can Artube run it, does the client already play it, which role does it take, what does it do to the numbers, does each pair stack, add or trade. Give each mechanic a line in the RTP budget. | `artube-math-mechanics`. [MECHANICS.md](MECHANICS.md). | The shortlist is approved. |
| 3 | Fix the book contract | A book is the event list of one round. The client plays it and runs no evaluator, so every board, win and count is written in it. List the events each mechanic writes. A new event type means a new Present phase in the client: get that accepted now. The reader already reads `cascade`, `tumble`, `tumbleBoard`, `holdStart`, `holdSpin`, `holdEnd`, `collect`, `pick` and `wheel` as steps; name any other new event type in the reader's `stepEvents`, which turns it into a numbered step ("Cascade 2", "Hold spin 3", "Collect 1"). A mechanic the analyzer cannot see hides its news in the last step. | `artube-math-books`. [MATH_CONTRACT.md](../MATH_CONTRACT.md), section 3. | Every mechanic maps to events, and every event to a step. |
| 4 | Generate | Section 4. | `artube-math-build`. | The set is written. |
| 5 | Validate | Section 5. | `artube-math-build`. | The validator prints `READY` and every warning has a decision. |
| 6 | Analyze | Section 6. | `artube-math-analyze`. [ANALYZER.md](../ANALYZER.md). | The worst findings are named: what is wrong, what the player feels, what to change. |
| 7 | Tune | Section 7. Then back to step 4, one knob at a time. | `artube-math-tune`. | The targets and limits of the brief hold, or a person has accepted the trade. |
| 8 | QA with cheats | Section 8. | `artube-math-qa`. | Every win tier, event and far book of every mode is played. |
| 9 | Ship | Section 9. | `artube-math-qa`. | The Hub has verified the math. |

Folders of a game repository: `math/` holds the set (`index.json` and two files per mode, nothing
else, no subfolders, written by the generator, never by hand). `math-src/` holds your generator,
outside `src/` so no math reaches the client. `math-analysis/` holds the analyzer's report, always
outside `math/`. `docs/math-brief.md` is the brief. The last three are conventions of the skills.

## 4. Generate

Write the generator in `math-src/`: a seeded round resolver that writes each event as it decides
it and stops at the max win, a simulation per mode, a reduction of rounds to rows that keeps
several books per payout, a pin of the RTP, and a call that writes the set.

```js
import { writeArtifact, validateDir } from '@artubeplate/core/node';
import { mulberry32 } from '@artubeplate/core/math';
await writeArtifact('math', { betCredit: 100, config, modes });   // replaces the folder
```

```bash
node math-src/generate.mjs
npm run math:from-stake -- <publish_files> --out math   # from Stake Engine instead
npx artubeplate math pack <dir> --out math              # plain or multi-frame files
npm run math:config                                     # a set with no client config
```

Every row is a round the simulator produced. The events of a book add up to its row. Rows that
share a multiplier share one weight. Payouts stay on the payout step (0.10× at Bet Factor 1).

## 5. Validate

```bash
npm run math:check          # artubeplate math validate math
npm run math:stats          # the same table, never fails
node <skills>/artube-math-books/scripts/check-books.mjs math
```

The validator runs the checks Artube Hub runs on upload. A payout step finer than 0.10× needs a
Bet Factor agreed with Artube. `check-books.mjs` checks what the platform cannot: that each book
pays what its row pays. A set that validates is well formed. Step 6 says whether it is good.

## 6. Analyze

```bash
npx artubeplate math analyze math --out math-analysis --reader <file.json>
```

It writes `math-analysis/report.html` (charts) and `report.json` (report version 2) and prints a
summary. That sibling folder is the default without `--out`. A folder inside `math/` is refused:
a set must be flat. `--reader <file.json>` passes reader options such as `stepEvents`. Read in this order:

1. The checks: the laws of the method, used as tests. Read no number while one fails.
2. The prospect of each mode, before the RTP table: the feel of the feature, its floor and its
   ceiling, each chain link by link, the role of each mechanic, how each pair mixes.
3. The findings, errors first. Each is three lines: what is wrong, `feels:`, `change:`. Info
   findings print as a count unless you pass `--verbose`. The summary leaves out the finding id:
   read it in `report.json` (`issues[].id`).
4. The levels per mode: payout, events, belief, round audit (types of round with their shares of
   rounds, time, money and news, rule failures, far books), sessions.
5. The limits the report states. Compare with the brief: the printed reference values belong to the series' test game.

## 7. Tune

| Tool | Moves | How |
|---|---|---|
| Reweight | The payout and event numbers (RTP, hit rate, tiers, tail, trigger rate, blank-tease rate). Each is linear in the weights. | Solve the targets together with the RTP, in your generator. Belief is not linear in the weights: after any change of weights the belief, prospect and session numbers are stale, so analyze again. |
| Change the design | Everything. The only way to move belief, prospect and session numbers on purpose. | Change one knob, restore the RTP with a second, simulate again. |

```bash
cp -r math math-v1                                  # keep the version you are changing
node math-src/generate.mjs
npm run math:check
npx artubeplate math analyze math --out math-analysis --baseline math-v1
```

`--baseline` takes a set folder or a `report.json` of the same report version. It keeps the earlier
version's types of round and session archetypes: the change of their shares is the change of the game.

## 8. QA with cheats

`npm run dev` runs the game on a mock RGS that draws from `math/`. It builds a catalogue of cheats
from the math, and each cheat plays a real row with its real payout.

| Want | Open |
|---|---|
| A win tier of a mode | `http://localhost:8080/?cheat=base:win:max` (the largest win), then SPIN. `?cheat=buyfs:win:x100` (100× to 1000×), then buy the feature. |
| A round with a given event | `?cheat=base:event:featureStart` |
| One exact row, such as a far book from the report | `?force=base:412` |
| The list | The island on the right edge of the game, or the key under Esc. A tap plays the round. From the console: `await __GAME__.dev.play('base:win:max')`. |

Play every win tier, every event and every far book of every mode, at each speed. Check that the
win box agrees with the wins shown and that nothing is celebrated at or below the stake.

## 9. Ship

1. `npm run math:check` prints `READY`, the analyzer shows no error, the report is kept.
2. In Artube Hub (the game in `Dev Ready`): Upload Math, select the `math/` folder, Start Math
   Verification. The Hub reports declared against actual RTP per mode.
3. The Artube team publishes the math per environment. A rollback publishes the previous version again.
4. The client: `npm run build` (no math, no mock). `npm run build:demo` holds both and never goes to Artube.

The math and the client ship separately. A change of modes, prices or config reaches the client
with the next session. A change of the book format needs a client release first.

## Stop and ask a person

- The brief has adjectives where it needs numbers.
- A mechanic needs a new event, a real choice inside the round, or state between rounds.
- The validator warns about the payout step or the declared RTP.
- A check of the analyzer fails and the cause is not the reader or the generator.
- A target can only be met by breaking a pressure limit.
- A far book or a forced round shows something the design did not intend.
