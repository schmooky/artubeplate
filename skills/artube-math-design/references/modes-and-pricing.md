# Bet modes and their prices

A bet mode is the same game at another price: one entry of `settings.gameModes` in
`math/index.json`, with its own weights table and books file. 1 to 50 modes. `cost` is an
integer in credits: price × `betCredit`.

| `type` | The client receives | Use | Price |
|---|---|---|---|
| `None` | `None` | The base game, usually one, named `base`. | 1× |
| `LuckyBet` | `LuckyBet` | An ante: a dearer spin with better odds of the feature. | above 1×, usually under 5× |
| `Purchase` | `BuyFeature` | A bought feature: the round starts in it. | tens to hundreds of × |

`math from-stake` guesses the type from the price (1× `None`, under 5× `LuckyBet`, else
`Purchase`). When you write the set, state it. Library ids that become modes: `ante-bet`,
`guaranteed-symbol-bet`, `bet-level-features` (`LuckyBet`); `bonus-buy`, `buy-menu` (one mode
per item), `max-win-buy` (`Purchase`).

## Pricing

`price = mean payout of a round of the mode ÷ target RTP`

- Buy: simulate the feature as the buy starts it (it may place exactly 3 scatters, or draw the
  count by its own weights). Pick a round price, then tune the feature until the RTP holds.
- Ante: simulate the base game with the ante's reels or weights. Scatters added to the middle
  reels raise the tease rate and leave the chance before the last reel where it was.
- The same RTP in every mode is usual. Another RTP per mode is a human decision and a rules line.
- Every mode keeps its payouts on the step of the base bet. A price of 1.25× is fine.

## What a mode does to the session numbers

| Number | Formula | Moves with |
|---|---|---|
| `lossPerMinute` | 60 × price × (1 − RTP) ÷ mean seconds of a round | price up; longer rounds down |
| `halfLife` | median minutes for 100 stakes to fall to 50 | price and volatility |
| `thrillPerMinute` | 60 × mean travel ÷ mean seconds of a round | steps with news; shorter rounds |
| `thrillPerStakeLost` | mean travel ÷ (price × (1 − RTP)) | compare each mode with the base mode |

Ludomancy test game, base 1×, ante 2×, buy 66× (sizes, never targets): loss per minute 0.87,
1.47, 4.21 stakes; thrill per stake lost 108, 134, 60; sessions in play after 30 min 31%, 17%,
5%. A mode with more thrill per minute and less per stake lost spends the bankroll faster for the
same feel (`mode-efficiency`).

## Limits to write for each paid mode

- Bought features paying under the price: a maximum share (`buy-below-price` reports it).
- `lossPerMinute` maximum, `halfLife` minimum.
- Ante: `conversion` and `tingle` not below the base mode. An ante that sells teases with no
  better chance is the pattern to avoid.
- `thrillPerStakeLost` not below a stated share of the base mode.
- The bought feature is judged in its own mode: the headline numbers "Real win rate" (purchases
  that pay their price back) and "Typical feature" (the median purchase against its price).

Ask the human: is a buy allowed in every target market (the game must be complete without it),
is the price fixed with the feature tuned to it or the other way, is each buy-menu item at the same RTP?
