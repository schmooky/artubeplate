# The math brief: half a page and a targets file

Two files. The brief holds the decisions only a person can take. The targets file holds what the
analyzer checks on every run. Nothing else is written up front: the report says the rest.

## `docs/math-brief.md`

Angle brackets show the form of an answer, never a value to use. Amounts are × the base bet.

```markdown
# Math brief: <game title>

Version <n>, <date>. Approved by <name>.

Feel, in one sentence: <long dry runs, a feature that can pay the max win>.

| Mode | Type | Price | RTP | Declared volatility |
|---|---|---|---|---|
| base | None | 1× | <96.2%> | <High> |
| <ante> | LuckyBet | <1.25×> | <96.2%> | <High> |
| <buy> | Purchase | <100×> | <96.2%> | <Very High> |

- Max win: <5,000>×. A round stops at the cap.
- The feature the game is about: <free spins with a growing multiplier>.
- Board and pay rule: <5 reels × 3 rows, 20 paylines>.
- Mechanics (library ids): <scatter-symbol, free-spins, running-bonus-multiplier>.
- RTP budget, base: <32%> base wins + <1 in 160> × <103×> feature = <96.2%>.
- Markets and the rules that follow: <...>.
- Open questions: <...>
```

A field you cannot fill is a question for the author. Mode names match `[A-Za-z0-9_]{1,32}`.

## `math-src/targets.json`

Every headline number has a healthy range built in, for a slot with one main feature. Write a
line only where this game is meant to sit somewhere else. A key is `<id>` or `<mode>.<id>`, the
value `{ "min"?, "max"? }`, shares as 0 to 1. Your range replaces the built-in one, and a value
outside it is a warning in "What to fix".

| Headline number | Built-in healthy range | Id |
|---|---|---|
| RTP | the declared RTP, within 0.1 points | `rtp` |
| Money from the feature | 25% to 60% | `featureShare` |
| Hit rate | 20% to 50% | `hitRate` |
| Real win rate | 10% or more; a buy 20% or more | `realWinRate` |
| Volatility | the class the manifest declares | `volatility` |
| Top win | at or under the cap, wins of 100× and more hold at most 50% of the RTP | `tail100`, `maxWinProbability` |
| Feature frequency | 1 in 80 to 1 in 250 | `triggerRate` |
| Typical feature | median at least 35% of the mean, duds under 25% | `dudRate`, `meanToMedian` |
| Sessions that last | 25% or more | `lasting` |

```json
{
  "base.hitRate": { "min": 0.15, "max": 0.3 },
  "base.triggerRate": { "min": 0.0025, "max": 0.005 },
  "base.tail100": { "max": 0.65 },
  "lasting": { "min": 0.15 }
}
```

This example is a game that is dry on purpose: fewer hits, a rarer feature, more of the RTP in
the tail, shorter sessions. Any other id of `HEADLINE` in `@artubeplate/core/analyze` works as a
limit too (`dudRate`, `lossPerMinute`, `blankTeaseRate`): it becomes a `target-<id>` warning.

```bash
npx artubeplate math analyze math --targets math-src/targets.json
```
