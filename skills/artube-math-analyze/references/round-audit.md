# The round audit and the session archetypes

Source: Ludomancy Parts 9 to 11. The audit encodes every book as 8 numbers, groups books into
types and compares the shares of each type. Test game values are references, never targets.

## The 8 numbers of a book

Payout, travel, letdown, delight, largest step share (1: one step decided), steps with news, reels
waited with the tease on, free spins. Amounts pass through a logarithm, then each number is scaled
to an SD of 1 (kept in `model`). A property none of the 8 measures cannot form a type.

## The clustering (`audit`)

E-means with a k-means++ start and a distance test before a small cluster is removed, so rare
feature rounds keep clusters of their own. Run `--k` 6 to 16, trust the types that stay.

| Field | Read it as |
|---|---|
| `k` against `requestedK` | Fewer when the data has fewer distinct books. |
| `J`, `allJ[]` | Mean squared distance to the nearest centre, and its spread over the starts. Compare `J` only on the same data with the same `k`. More centres always give a smaller `J`: never choose `k` with it. |
| `lloydJ` | The usual k-means on the same data. It must not be much smaller than `J` (`lloyd-gap`). |
| `featurePurity` | Share of feature rounds in clusters made mostly of feature rounds (`feature-clusters`). |
| `revived`, `keptSmall`, `markov[]` | Small clusters removed, small clusters kept because they were far, and the bound of check L39: at most 1 ÷ m of the rounds are farther than √(m × J) from their centre. |

## Read a type by its shares

`audit.clusters[]` gives each type's share of the rounds, the time, the money and the news. When
the shares of one type are far apart, read some of its books. The series gives no healthy share.

| Pattern | Meaning | Change to test |
|---|---|---|
| `lacksEngagement` (finding `dead-time`) | The type takes play time and tells the player little. | Make these rounds shorter or rarer, or add steps that carry news. |
| Much news, almost no money | The round raised hope and paid nothing. | Fewer of them, or a larger chance in each. |
| Much money, little news | Wins with little build-up. No defect: a plain win is good news with almost no letdown. | None. |
| A large share of all letdown | The source of the disappointment. | Check it against tingle and the limits of the brief. |

`audit.deadTime` adds up the types that lack engagement (test game: 60% of the time, 19% of the
news). Type names are a heuristic: use `means[]`, `featureRounds`, `teaseRounds`, `ldwRounds`.

## Rules (`audit.rules[]`)

A rule is a test on one book; the audit counts failing books, their rounds, money and types.
Turn every error you find into a rule.

| Rule ids | Tests | Use |
|---|---|---|
| `ldw`, `blank-tease`, `dud-feature`, `belief-fall` | 0 < payout < price. A tease and payout < price. A feature that pays under the dud threshold (10 stakes by default). Belief falls 50 times or more from its highest value. | Pressure on the player: compare each share with the brief. |
| `feature-no-spins`, `unexplained-payout`, `above-cap` | The feature starts and has no free spins. The events do not add up to the payout. Payout above the win cap. | Errors: fix the generator or the reader before any number is discussed. |
| `at-cap` | Payout at the win cap. | The cap rate: compare it with the brief. |

## Far books (`audit.far.books[]`)

The farthest 0.1% of books from their centre: the best round of the game or a mistake. Read each
(`row` is 0-based), play it with `?force=<mode>:<row>` (`artube-math-qa`), decide whether the
design intends it. Distance misses an error that looks like an ordinary round: write a rule.

## Sessions and archetypes (`sessions`)

Each simulated session is 12 numbers (`sessions.feel[]`): minutes played, net result, largest win,
thrill per minute, letdown per minute, delight per minute, blank teases per minute, longest
drought, time to first feature, features, largest drawdown, last 3 minutes. The sessions are
clustered the same way. `k` is the largest of 3 to 7 whose mean silhouette is within 0.01 of the
best (`archetypes.byK[]`). An archetype is the centre of a group.

- Report shares of archetypes, never a mean session (test game: mean loss 16 stakes, 69% lost the whole bankroll).
- Groups touch (silhouette near 0.3): never the archetype of one session. Names are a heuristic: read `minutes`, `net`, `features`.
- Compare versions on the baseline's scale and centres (`comparison.rounds[]`, `comparison.archetypes[]`).
