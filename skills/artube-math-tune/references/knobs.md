# Knobs by finding id

Source: Ludomancy Parts 5, 10 and 12 and `docs/guides/FEEL.md`. The meaning and the limit of each
finding are in `artube-math-analyze`, `references/issues-to-fixes.md`. "Reweight": `linear-targets.md`
can hit the number with the RTP pinned. "Design": a change of the game, then a new simulation.

| Finding | Knob in the generator or the config | How | What else moves |
|---|---|---|---|
| `ldw` | Raise the smallest pays to the stake or remove them. | Reweight or pays | The hit rate falls at the same RTP, or money leaves another tier. |
| `buy-below-price` | A limit before pricing. A version of the feature with a narrower spread. | Design, then reweight | The largest bought features. |
| `tail-share`, `tier-entropy` | Move weight to books with smaller wins. Set a range for the tail share or the tier shares. | Reweight | The top of the game. Thrill per stake lost. |
| `dry-spell` | Raise the real-win rate. | Reweight | The size of the wins at the same RTP. |
| `feature-wait`, `no-feature-sessions`, `peak-end`, `refund` | Raise the trigger rate (more scatters on the first and the last reel) and lower the mean feature win. For `refund`, raising the RTP of the base game also works. | Design, then reweight | A smaller mean feature and a smaller feature share of the RTP. Slightly fewer sessions that last. More travel per stake lost. |
| `dud-rate`, `feature-skew` | More free spins with a smaller multiplier step. A multiplier law that grows more slowly. A maximum for duds. | Design. The dud rate alone: reweight | Lower volatility and tail. Less travel per stake lost. |
| `length-elasticity`, `payout-at-cap` | Cap the spins or the retriggers. Slow the growth that reaches the cap, and read the books at the cap. | Design | The longest and largest features go. The cap is reached less often and less RTP sits in the top tier. |
| `blank-teases` | A maximum for the rate, or fewer teases. | Reweight or reels | Fewer moments of hope. Travel per round falls. |
| `tease-chance`, `tingle` | Move a scatter from the first reels to the last reel. Restore the trigger rate. | Reels. Reweight only through proxies: blank-tease rate and conversion | Fewer teases, each with a larger chance. Less build-up on the first reels. |
| `one-step`, `thrill-per-minute` | Show the result in more stages, the largest factor last. Write each stage as an event. Or shorten rounds. | Design, events, timing | More steps add as much bad news as good news. Shorter rounds raise the loss per minute. |
| `mode-efficiency` | Lower the price of the mode or add steps that show information. | Price, design | The loss per minute of the mode. |
| `dead-time` | Make these rounds shorter or rarer. Add steps with news to the base game. | Design, timing | More travel with the same extra bad news. Longer rounds. |
| `bankroll-life`, `loss-per-minute` | Lower the volatility or the price. Make rounds longer. | Reweight (volatility), price, timing | Less travel per stake lost. Less thrill per minute. |
| `dead-steps`, `dead-mechanic` | End the round in the generator when no later step can change the payout (cap reached, board cannot improve), or add a late chance: a retrigger, a late special. Shorten or remove a dead mechanic, or give it a result it can change. When it does pay, add its events to `stepEvents`. | Design or reader | Shorter rounds raise the loss per minute. |
| `one-jump`, `uneven-reveal` | Split the deciding stage into stages with similar chances. Move one factor (a multiplier, a value reveal) to another stage. | Design, events | The variance stays and moves. More steps add as much bad news as good news. |
| `anticlimax` | Growth along the chain: a larger multiplier step from a lower start, values that rise per link, a special worth most on a full board. | Design | Money arrives later: `payoutCentroid`, `dudRate` and `meanToMedian` rise. |
| `cliff-end` | Pay or collect at several links. Lower the prize of the end. | Design | The top prize shrinks at the same RTP. |
| `chain-rarely-continues`, `chain-always-continues` | The chance of one more link: refill weights, hit chance per respin, retrigger chance. Or the length of the chain. | Design | Round length and loss per minute. A higher chance lengthens the tail: check `length-elasticity` and the cap. |
| `no-floor` | A guaranteed minimum, values that always pay, more spins with a slower multiplier. | Design | The money comes from the top: `featureTopShare` and the tail fall. |
| `no-ceiling` | A rare step that multiplies the board: a collector, a jackpot cell, a multiplier that can run. | Design. The tail share alone: reweight | Volatility rises, `featureDelivers` falls, fewer sessions last. |
| `dream-closes-early`, `little-hope-time` | Let the ceiling mechanic land on any step. Allow retriggers. Put a cue with real reliability ahead of the result, then a wait. | Design | The tease budget: more cues mean a smaller chance in each. Letdown rises with hope. |
| `spoiler` | Hold one factor back: draw or show the multiplier or the collect at a later stage. | Design, events | A larger late step: check `cliff-end`. |
| `blind-round` | Write the state into the events (counter, values, multiplier) and list them in `stepEvents`. | Events, reader | Nothing in the game. The numbers change because the reader sees more. |
| `all-explosive`, `all-reliable` | Change the role of one mechanic. Toward a floor: a flatter value table, a guaranteed minimum. Toward a ceiling: a wider table, a rare multiplier. | Design | Floor: the tail shrinks. Ceiling: volatility rises and fewer sessions last. |
| `mechanics-stack`, `mechanics-trade` | Stack to trade: draw one mechanic independently of the other, or let it pay when the other misses. Trade to stack: let one multiply the other. | Design | Toward trade: the top wins shrink. Toward stack: volatility rises and the floor weakens. |

## The six levers

The math cannot add delight; it moves news inside two budgets: the variance of a round and the
tease budget, P(tease) × P(feature given a tease) = P(feature). Levers: (1) size of the budget
(paytable and weights), (2) where it is released (reel stops against feature), (3) number of steps
(more travel, as much more bad news), (4) chance at the tease (nearer 50%: more uncertainty, fewer
teases), (5) tease rate, (6) form of the news (few large steps up or many small). After a move of
levers 2 to 6 the variance and the tease product must be unchanged. A slow last reel that suggests
a chance the books do not give is a false cue.

## Knobs for the RTP correction

Never restore the RTP with the knob under test, or with the trigger rate when it is a target.

| Second knob | Suits | Watch |
|---|---|---|
| Pays of the low symbols | Most experiments (the series' choice) | The payout step: pays move in whole steps. Wins below the stake move with them. |
| Weight of a low symbol on the reels | A fine correction | The hit rate. |
| Weight of a blank or low outcome inside the feature | The value of a feature | The dud rate. |
| The reweighting pin | The last fraction of a point | Everything, when it pulls hard. |
| The price of a buy or an ante | That mode only | The loss per minute of the mode. |

## The experiment protocol

Baseline (keep the folder), noise (the baseline design with four seeds: the spread is the noise),
one change plus the RTP correction, analyze against the baseline with the same reader and timing,
mark only what moved more than the noise, record and keep or revert.

Part 10 measured three knobs on 56 designs of the test game at one RTP: a more frequent feature,
more free spins or a larger multiplier step each raised thrill per stake lost and cut sessions that
last. Directions transfer, sizes do not.
