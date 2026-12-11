# Math brief template

Copy into `docs/math-brief.md` and fill every field. A field you cannot fill is a question for
the human. Amounts are × the base bet. Angle brackets show the form of an answer, never a value
to use. The example feel is a hold and win with coins of shown value and a rare collector.

```markdown
# Math brief: <game title>

Version <n>, <date>. Approved by <name>.

## 1. Target feel

### Stages, in play order

| Stage | Feel | What is banked | What is hoped | Is the dream open |
|---|---|---|---|---|
| Base spin | <reliable> | <line wins> | <a trigger> | <yes, through the trigger> |
| Trigger | <swingy> | <the coins that start it> | <the whole feature> | <yes> |
| Hold and win respins | <swingy> | <coins collected so far> | <more coins, the collector> | <until the last respin> |
| End | <decided> | <the total> | <nothing> | <no> |

### Mechanics

| Mechanic (library id) | Role | Feel | Share of the RTP |
|---|---|---|---|
| <cash-symbol> | <floor> | <reliable> | <...%> |
| <collector-symbol> | <ceiling> | <explosive> | <...%> |
| <scatter-symbol> | <pace> | <none: pays nothing> | <0%> |

- Floor: at least <...>% of features pay half the mean feature (`feature.delivers`).
- Ceiling: the best 10% of features take <...>% to <...>% of the feature money (`feature.topShare`);
  a win of 100× the price stays possible until <...>% of the feature (`dreamCloses`).
- Time: at least <...>% of steps played with hope (`hopeTime`), at most <...>% after the result
  is decided (`deadSteps`).

### Chains, link by link

| Chain | One more link (`next`) | News from link to link (`trend`) | Largest step | Banked against hoped |
|---|---|---|---|---|
| <Hold spin> | <high after a hit, falling with each empty respin> | <flat to rising: the collector can land on any respin> | <a late collector> | <coins bank on landing, the collector doubles the board> |

### Pairs

| Pair | Verdict | Why |
|---|---|---|
| <cash-symbol + collector-symbol> | <stack> | <the collector is worth more on a fuller board; the coins hold the floor> |

## 2. Game

- Board: <5 reels × 3 rows>. Pay rule: <20 paylines | 243 ways | clusters of 5+>.
- Mechanics (library ids): <...>. The feature the game is about: <...>.
- Decisions inside a round: none (required on Artube). Max win: <...>×. A round stops at the cap.

## 3. Modes

| Mode | Type | Price | RTP | Declared volatility | What it changes |
|---|---|---|---|---|---|
| base | None | 1× | <96.2%> | <High> | |
| <ante> | LuckyBet | <1.25×> | <96.2%> | <High> | <feature chance ×2.5> |
| <buy> | Purchase | <100×> | <96.2%> | <Very High> | <starts the feature> |

Names match `[A-Za-z0-9_]{1,32}`. The client sends the name to `spin`.

## 4. RTP budget, per mode

| Source | Share of the RTP |
|---|---|
| Base game wins | <...> |
| <feature>: trigger rate <1 in ...> × mean win <...×> | <...> |
| Total | <equals the RTP of the mode> |

## 5. Hard limits

- RTP <95% to 98%>; declared = computed within 0.50 points. Payout step <0.10×> (Bet Factor <1.0>).
- At most 10,000 distinct payouts per mode. Markets: <...>; rules that follow: <...>.

## 6. Pressure limits (never relaxed without the approver)

| Number (id) | Mode | Limit |
|---|---|---|
| Wins above 0 and below the stake (`ldwRate`) | base | at most <...>% |
| Blank teases, share of spins (`blankTeaseRate`) | base, <ante> | at most <...>% |
| Loss per minute (`lossPerMinute`) | each | at most <...>× |
| Bankroll half-life (`halfLife`) | each | at least <...> min |
| Features under 10× (`dudRate`) | base | at most <...>% |
| Bought features paying under the price | <buy> | at most <...>% |
| Rounds at the max win | each | at most 1 in <...> |

## 7. Measured targets

| Metric (id) | Mode | Target | Linear |
|---|---|---|---|
| <`hitRate`> | base | <...>% ± <...> | yes |
| <`triggerRate`> | base | 1 in <...> | yes |
| <`featureDelivers`> | base | at least <...>% | no |
| <`featureTopShare`> | base | <...>% to <...>% | no |
| <`tingle`> | base | at least <...> | no |
| <`noFeatureSessions`> | base | at most <...>% | no |

Source of the targets: <baseline v<n> | measured game <...> | decision of <name>>.

## 8. How it is measured

- Steps: <each reel stop; each respin; each free spin; each hold spin; each cascade>.
- Facts on screen: <scatter count, spins or respins left, coins on the board, multiplier>.
- Reader file: <`math-src/reader.json` with the `stepEvents` of the game's own events>.
- A tease is: <2 scatters before the last reel stops>.
- Sessions: bankroll <100> stakes, <30> minutes, <2.5> s a spin, <6> s a feature start, <2.5> s a free spin.
- Rounds simulated before reduction: at least <...> per mode.

## 9. Open questions

- <...>
```

## Filling it in

Order: section 1, then 4 (it adds up before code), 6, 7. A target against a pressure limit is a
conflict to raise. Section 8 is part of the target: reports made with other readers or durations
do not compare. A target with no source is a guess: say so. Rounds: the RTP is within ε in 95% of
runs after `(1.96 × volatility ÷ ε)²` rounds (volatility 10, ε = 1%: about 3.8 million).

## From the brief to the analyzer

Limits of sections 6 and 7 become a `--targets` file. A key is `<metric>` or `<mode>.<metric>`,
the value `{ "min"?, "max"? }`, shares as 0 to 1. A value outside its limit is a
`target-<metric>` warning. The ids are `HEADLINE` in `@artubeplate/core/analyze`
(`docs/ANALYZER.md`, section 6).

```json
{ "base.ldwRate": { "max": 0.30 }, "base.blankTeaseRate": { "max": 0.03 },
  "lossPerMinute": { "max": 1.2 }, "base.featureDelivers": { "min": 0.3 } }
```

Section 1 rows with no id (feel words, roles, chains, pairs, `dreamCloses`) are checked by
reading `prospect` and the feel findings.
