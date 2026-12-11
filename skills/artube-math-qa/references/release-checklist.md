# The gate before a math upload

Run it on the exact folder that will be uploaded, after the last change of weights. Nothing here
changes the set.

```bash
ls math && git status --short math                              # 1
npm run math:check                                               # 2: artubeplate math validate math
npm run math:stats                                               # 3: artubeplate math stats math
node <artube-math-books>/scripts/check-books.mjs math            # 4
npx artubeplate math analyze math --out math-analysis --fail-on warn   # 5
npm run dev                                                      # 6
npm run build                                                    # 7
find dist -name '*.zst' -o -name 'lookUpTable*' -o -name 'books_*'     # 7: prints nothing
grep -rl "__artubeplate/math" dist | head                              # 7: prints nothing
```

1. The folder
   - [ ] It holds `index.json`, one `lookUpTable_<mode>_0.csv.zst` and one `books_<mode>.jsonl.zst` per mode, and nothing else. No subfolder: the analyzer's output stays outside.
   - [ ] The files are the ones the generator wrote. Nobody edited a weights table by hand. The seed and the settings that produced them are committed.
2. The validator
   - [ ] It prints `READY` and exits 0, without `--no-books-check`. Every warning has a written decision (first table below).
3. The weights table. Record per mode and compare with the brief:
   - [ ] Price, declared and computed RTP, hit rate, the payout step, the odds of a win of 10, 100 and 1000 times or more, the max win and its odds. `settings.config.maxWin` and the rules agree with the max win.
   - [ ] The RTP is within 95% to 98% (the platform's technical requirements). The validator does not check this window. A difference between the declared RTP of two modes is a market question: ask the human.
4. Books against rows
   - [ ] The script prints `Every book pays what its row pays.` The count of each event type per mode is plausible: features in the base mode, a feature in every book of a bought mode, retrigger and respin events when the game has them.
5. The analyzer
   - [ ] Every check passes. For a check with `pass: null`, say why it could not run (no events, no sessions).
   - [ ] No finding of severity `error`. Each `warn` is fixed, or accepted in writing by the owner of the brief.
   - [ ] The audit rules `feature-no-spins`, `unexplained-payout` and `above-cap` count 0. The far books are read: each is a correct, intended round, and each error found became a rule, a book check or a game cheat.
   - [ ] The pressure limits of the brief hold: losses shown as wins, blank teases, dry spell, loss per minute, sessions that last.
   - [ ] The target feel of the brief holds: the feel of the feature, its floor and ceiling, each chain, each pair of mechanics. `math-analysis/report.html` is kept with the release. With a previous release, compare with `--baseline`.
6. The game with the mock
   - [ ] The dev server starts with no math error (it validates the folder on start). Every cheat of every mode plays correctly: win tiers, events, game cheats, far books ([cheats.md](cheats.md)).
   - [ ] The INFO window agrees with the math: paytable, lines or ways, max win, RTP and price of each mode, free spins awarded. 200 autoplay rounds at each speed finish with no stuck round and no console error.
7. What ships where (second table below)
   - [ ] The client build was made with `npm run build`. It holds no `index.json` of the math, no `.zst` file and no dev island: the two commands above print nothing. `math/` is outside `public/`.
   - [ ] The Hub's verification shows the same RTP per mode as `math stats`. After the Artube team publishes the math to an environment, one real session plays a base round, a feature and each extra mode.

| Warning | Decision to record |
|---|---|
| `payout-step` | The Bet Factor the validator names, agreed with the Artube team. Until then the game cannot go Live Ready with a base bet of 0.10. |
| `rtp-drift` | Declare the computed RTP in `index.json`. The Hub fails beyond 0.50 points. The warning starts at 0.1 points. |
| `books-payout-mismatch`, `weights-leading-zero`, `weights-overflow` | None: fix the generator. The `payoutMultiplier` of a book must equal its row. |
| Any other | Read the message. Every code is in `artube-math-build`, `references/artifact-limits.md`. |

| Thing | Goes to | How |
|---|---|---|
| `math/` | Artube Hub | The game card (game in `Dev Ready`): Upload Math, select the folder, Start Math Verification. The Hub validates and compiles it and reports declared against actual RTP per mode. |
| The client | The client release | `npm run build`. No math and no mock inside: opened without a session it shows "No game session". |
| A demo | Anywhere except Artube | `npm run build:demo`. It holds the math and the mock, and the build warns about it. |

A change of modes, prices or config reaches the client with the next session. A change of the book
format needs a client release first. A rollback of the math is the Artube team publishing the
previous version again: keep the previous `math/` and its report reachable (a tag or a release asset).

## The release note

```
Math release <game> <version>, <date>
Folder: math/ at commit <hash>, generator seed <n>
Validator: READY, warnings: <none | list with decisions>
Per mode: price, RTP declared / computed, hit rate, max win and odds, payout step
Feel: feature <reliable | swingy | explosive>, floor <delivers>, ceiling <top share>, chains, pairs
Books: every book pays its row (<n> books)
Analyzer: checks <n>/<n> pass; findings: <errors> / <warnings> / <notes>; report: math-analysis/report.html
Far books read: <n>, findings: <none | list>. Cheats played: <modes>, findings: <none | list>
Waived: <item, who, when>
```
