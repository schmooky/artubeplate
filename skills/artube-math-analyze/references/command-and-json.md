# The command and `report.json`

Types: `packages/core/src/analyze/types.ts` (report version 2). Long form: `docs/ANALYZER.md`.
Amounts are in stakes (× the base bet), the price too: a 100× buy has price 100. Shares are 0 to
1. A missing number is `null`. A field or flag missing here: print the object's keys, run
`npx artubeplate help`.

## The command

```bash
npx artubeplate math analyze <dir> [flags]
```

| Flag | Default | Meaning |
|---|---|---|
| `--out <dir>` | `<dir>-analysis` | Where `report.html` and `report.json` go. A folder inside `<dir>` is refused (exit 2). |
| `--mode <name>` | all | This mode only. Repeatable. |
| `--k <n>` | 10 | Round clusters, at most books ÷ 5. Try 6 to 16, trust the types that stay. |
| `--sessions <n>` | 10000 | Sessions per mode. 0 skips level 3. |
| `--seed <n>` | 1 | Seed of every draw. Keep it fixed between versions. |
| `--baseline <path>` | none | The previous math folder or its `report.json`. |
| `--targets <file.json>` | none | `{ "ldwRate": { "max": 0.3 }, "base.rtp": { "min": 0.96 } }`, key `<metric>` or `<mode>.<metric>` ([metrics.md](metrics.md)). A miss is a warn `target-<metric>`. An unknown key stops the run. |
| `--reader <file.json>` | none | Reader options, `stepEvents` among them (`artube-math-build`, `references/analyzable-books.md`). |
| `--feel <file.json>` | none | Feel limits, keys of `FEEL_LIMITS` (`deadSteps`, `oneJump`, ...). Recorded in `settings.feel`. |
| `--verbose` | off | List info findings. Without it the summary prints their count. |
| `--json` | off | Print the JSON report in place of the summary. Files are still written. |
| `--no-html` | off | Write `report.json` only. |
| `--fail-on error\|warn` | none | Exit 1 when a finding of that severity or worse exists. |

Progress goes to stderr.

The summary, per mode: a header (price, books, level), the RTP line, the feature and tease line,
the belief line, `prospect:` (dead steps, hope time, dream time), `feature:` (feel word, p10 to
p90, top share), one `chain <name>:` line and one `mechanic <m>:` line each (role, feel, time,
money, news), the pairs that stack or trade, the audit and session lines, `tests: N pass, M fail
(ids)`, `note:` lines. Then the findings by severity, each `<mark> <mode> <message>`, `feels:`,
`change:`. The finding id is not printed: read it from `report.json`.

## The baseline

```bash
cp -r math math-v1                                  # before you change anything
npx artubeplate math analyze math --baseline math-v1
```

A folder is analyzed in the same run with the same options (the safe form). A saved `report.json`
must be version 2 with the same seed, `k` and sessions. New books and sessions are assigned to the
baseline's cluster centres, so share changes are game changes. Compare only with the same reader,
facts, timing and `k`.

## The library

```js
import { writeFile, mkdir } from 'node:fs/promises';
import { loadArtifactDir } from '@artubeplate/core/node';
import { analyzeMath, renderReportHtml } from '@artubeplate/core/analyze';

const report = await analyzeMath(await loadArtifactDir('math'), {
  seed: 1,
  targets: { ldwRate: { max: 0.3 }, 'base.blankTeaseRate': { max: 0.03 } },
  feel: { deadSteps: 0.1 },                         // overrides of FEEL_LIMITS
});
await mkdir('math-analysis', { recursive: true });
await writeFile('math-analysis/report.json', JSON.stringify(report, null, 2));
await writeFile('math-analysis/report.html', renderReportHtml(report));
```

- Options only the library has (defaults in brackets): `reader` (`defineBookReader`), `timing`
  (`spin` 2.5, `respin` 2.5, `featureStart` 6, `freeSpin` 2.5 seconds), `bankroll` (100),
  `sessionMinutes` (30), `archetypeK` ([3, 7]), `tiers` ([1, 2, 5, 20, 100, 1000]),
  `dudThreshold` (10), `minGroupBooks` (20), `lawTolerance` (`law1` 0.02, `law2` 0.05),
  `farBooksListed` (20), `cluster`, `feel` (`FEEL_LIMITS`: `explosiveTopShare` 0.6,
  `reliableDelivers` 0.6, `deadSteps` 0.15, `oneJump` 0.7, `evenness` 0.35, `cliff` 0.6,
  `chainNextLow` 0.1, `chainNextHigh` 0.97, `spoiler` 0.9, `hopeTime` 0.01, `dreamCloses` 0.4).
  `report.settings` does not record `feel`: write overrides down with the report.
- Also exported: `artubeBookReader`, `defineBookReader`, `bucket`, `renderSummary(report, paint?,
  { verbose }?)`, `hasIssueAtLeast`, `HEADLINE`, `ONE_PAGE`, `LIMITS`, the clustering.

## The fields of `report.json`

| Object | Fields |
|---|---|
| Top level | `version` (2), `generator`, `title`, `betCredit`, `settings { seed, k, sessions, bankroll, sessionMinutes, timing, reader, facts[], tiers[], dudThreshold, minGroupBooks }`, `modes[]`, `issues[]`, `limits[]` |
| `issues[]` | `id`, `severity`, `mode`, `metric`, `value`, `expected`, `message`, `feel`, `knob`, `where { kind, name }`, `kind` one of `stage`, `chain`, `mechanic`, `pair`, `cluster`, `tier`, `archetype`, `step` |
| `modes[]` | `name`, `type`, `price`, `books`, `effectiveBooks`, `level`, `notes[]`, `payout`, `events`, `belief`, `prospect`, `audit`, `sessions`, `checks[]`, `comparison`, `model` |
| `checks[]` | `id`, `name`, `kind` (`exact`, `statistical`, `structural`), `pass` (`null`: does not apply), `residual`, `tolerance`, `error`, `unit`, `detail`, `failureMeans` |
| `payout` (level 0) | `rtp`, `declaredRtp`, `meanPayout`, `variance`, `volatility`, `convergenceRounds`, `rtpError`, `hitRate`, `realWinRate`, `ldwRate`, `ldwMoney`, `tiers[] { label, from, to, rounds, rtp }`, `tierEntropy`, `tail[] { x, share, probability }`, `rtpWithoutTail`, `maxWin`, `maxWinProbability`, `winCap`, `booksAtCap`, `booksAboveCap`, `drySpell { median, p90, p99, mean }` |
| `events` (level 1) | `reader`, `facts[]`, `unreadableBooks`, `unexplainedBooks`, `featureWithoutSpins`, `featureBooks`, `teaseBooks`, `meanSeconds`, `triggerRate`, `waitMedian`, `waitP90`, `featureShare`, `baseRtp`, `meanFeatureWin`, `medianFeatureWin`, `meanToMedian`, `dudRate`, `dudThreshold`, `belowMeanRate`, `waitCost`, `refund`, `effectiveMultiplier`, `payoutCentroid`, `meanFreeSpins`, `retriggerRate`, `lengths[] { spins, share, meanWin, books }`, `lengthElasticity`, `teaseRate`, `conversion`, `blankTeaseRate` (of all rounds), `blankTeaseShare` (of teases), `teaseProduct`, `teaseMoments[] { step, rate, chance, uncertainty }`, `meanTeaseReels` |
| `belief` (level 2) | `startValue`, `groups`, `minGroupBooks`, `smallGroupShare`, `travel`, `letdown`, `delight`, `tingle`, `blankTeaseRate`, `budget`, `released`, `steps[] { step, group, rounds, meanNews, meanSize, variance, share }`, `byGroup[] { group, variance, share }`, `featureVarianceShare`, `goodNews`, `badNews`, `stepsUp`, `stepsDown`, `meanStepUp`, `meanStepDown`, `form`, `largestStepShare`, `oneStepRounds`, `thrillPerMinute`, `lossPerMinute`, `thrillPerStakeLost` |
| `prospect` (`null` below level 2) | `stages[] { stage, chain, link, mechanic, reach, next, banked, hope, spread, blank, delivers, topShare, dream, ceiling, open, foresight, news, feel, remaining }`, `chains[] { name, mechanic, rounds, meanLinks, medianLinks, p90Links, links[] { link, reach, next, hope, pays, news, lift }, newsCentre, moneyCentre, lastLinkNews, trend, feel }`, `channels[] { mechanic, rounds, time, money, news, meanPays, spread, blank, topShare, role, feel }`, `pairs[] { a, b, together, correlation, varianceShare, verdict }`, `reveal[] { rounds, points[] { stage, mechanic, share, released }, effectiveSteps, evenness }`, `deadSteps`, `hopeTime`, `dreamTime`, `dreamCloses`, `feature { p10, median, p90, topShare, delivers, feel }` |
| `audit` | `columns[]`, `requestedK`, `k`, `J`, `allJ[]`, `lloydJ`, `lloydPasses`, `lloydSampled`, `silhouette`, `starts`, `passes`, `batchSize`, `revived`, `keptSmall`, `featurePurity`, `markov[] { m, limit, share }`, `clusters[] { name, books, rounds, time, money, news, meanPayout, newsPerTime, newsPerMoney, lacksEngagement, featureRounds, teaseRounds, ldwRounds, letdown, delight, centre[], means[] }`, `deadTime { time, news, rounds, clusters[] }`, `rules[] { id, rule, books, rounds, money, clusters[] }`, `far { count, featureShare, retriggerShare, holdsMaxPayout, books[] { row, cluster, distance, payout, values[], feature, rules[] } }` |
| `sessions` (level 3) | `sessions`, `bankroll`, `minutes`, `meanRounds`, `meanMinutes`, `meanNet`, `lossPerMinute`, `lossPerMinuteFormula`, `halfLife`, `lasting`, `survival[]`, `peakEnd`, `feel[] { name, unit, mean, p10, median, p90 }`, `archetypes { k, byK[], J, lloydJ, silhouette, list[] { name, share, minutes, net, features, centre[] } }` |
| `comparison` | `metrics[] { id, label, unit, before, after }`, `rounds[] { name, rounds, time, money, news }`, `archetypes[] { name, share }` (shares as `[before, after]`), `notes[]` |

- `effectiveBooks` far below `books`: a few rows carry the weight; event and belief numbers rest on little evidence.
- `level`: 0 payout, 1 events, 2 belief, 3 sessions. An object above the level is `null`.
- Feel words: `reliable`, `swingy`, `explosive`, `decided`. Roles: `floor`, `ceiling`, `both`, `pace`, `dead`. Verdicts: `stack`, `add`, `trade` (`docs/guides/FEEL.md`).
- `audit.far.books[].row` is the 0-based row: the book to read and the row to force (`?force=<mode>:<row>`).
- `sessions.halfLife` is `null` when more than half the sessions never fall to half the bankroll.
