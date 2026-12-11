# Mechanics catalogue: all 217 ids

From the team library Book of Changes (`src/library/*.ts`, commit `b23801f`, 2026-10-12), in
library order. A snapshot: regenerate it from the library, never edit rows by hand. Find a row
with `grep "^| .<id>. " references/catalogue.md`. The umbrella names the notes file of the id
(`notes-<umbrella>.md`); counts per umbrella are in [umbrellas.md](umbrellas.md).

Recipes use library step names (`spin`, `eval`, `tumble`, `enter`): a design notation, mapped to
events in [events.md](events.md). `?` optional, `*` zero or more, `+` one or more. `†`: the library
has no example round.

Status: `pre-generate` (167) fits one book; `(cosmetic pick)` only shows a drawn result, `(a mode
per level)` needs a book set per stake level. `as a bet mode` (6): one `gameModes` entry. `no: real
choice in the round` (12) and `no: state between rounds` (29) cannot be built: one spin returns one
finished book and the weights table has no memory. `context only` (3): not a round mechanic.

| Id | Name | Umbrella | Status | Also touches | Recipe |
|---|---|---|---|---|---|
| `independent-reel-stops` | Independent reel stops | reels | pre-generate | - | `spin eval?` |
| `virtual-reel-mapping` | Virtual reel mapping | reels | pre-generate | - | `spin eval?` |
| `reel-set-switching` | Reel-set switching | reels | pre-generate | flow | `spin eval enter (spin eval?)+ exit` |
| `player-hold` | Player hold | reels | no: state between rounds | flow | `spin eval? await \| choose hold spin eval?` |
| `auto-hold` | Auto hold | reels | no: state between rounds | - | `spin eval? hold spin eval?` |
| `player-nudges` | Player nudges | reels | no: real choice in the round | meters, flow | `spin meter (await \| choose nudge meter)+ eval?` |
| `auto-nudge` | Automatic nudge | reels | pre-generate | values | `spin (value? nudge)+ eval?` |
| `skill-stop` | Skill stop | reels | no: real choice in the round | - | `spin eval?` |
| `pachislot-reel-control` | Pachislot reel control | reels | pre-generate | - | `spin nudge* eval?` |
| `stop-order` | Stop-order requirement | reels | no: real choice in the round | flow | `await \| choose spin eval?` |
| `pachislot-freeze` † | Freeze | reels | pre-generate | - | `spin …` |
| `partial-respin` | Partial respin | reels | pre-generate | - | `spin eval? hold respin eval?` |
| `linked-reels` | Linked reels | reels | pre-generate | - | `link spin eval?` |
| `synced-reels` | Synced reels | reels | pre-generate | symbols | `link spin eval?` |
| `reel-transfer` | Reel transfer | reels | pre-generate | - | `spin copy eval?` |
| `stepping-stack` | Stepping stack | reels | pre-generate | symbols | `spin eval? tag (move respin eval?)+ move fill` |
| `bought-extra-spin` | Bought extra spin | reels | no: real choice in the round | flow, meters | `enter spin tag eval? await \| choose meter spin eval? exit` |
| `fixed-window` | Fixed window | frame | pre-generate | - | `spin eval?` |
| `shaped-window` | Shaped window | frame | pre-generate | - | `spin eval?` |
| `random-reel-heights` | Random reel heights | frame | pre-generate | - | `spin eval?` |
| `top-reel` | Top reel | frame | pre-generate | reels, symbols | `spin (eval tumble)* eval?` |
| `unlock-by-win-chain` | Unlock by win chain | frame | pre-generate | reels | `spin (eval frame respin)* eval?` |
| `destructible-blockers` | Destructible blockers | frame | pre-generate | symbols | `spin (eval remove tumble)* eval?` |
| `row-expansion` | Row expansion | frame | pre-generate | symbols | `spin frame fill eval? (tumble eval?)*` |
| `extending-reels` | Extending reels | frame | pre-generate | flow, symbols | `enter (spin (frame fill)? eval?)+ exit frame` |
| `appended-reels` | Appended reels | frame | pre-generate | reels | `spin (eval insert respin)* eval?` |
| `multi-symbol-cells` | Multi-symbol cells | frame | pre-generate | symbols | `spin transform split+ eval?` |
| `cell-subdivision` | Cell subdivision | frame | pre-generate | symbols | `spin (eval place)* eval?` |
| `colossal-reel-set` | Colossal reel set | frame | pre-generate | reels, symbols, wins | `spin spread? eval? award?` |
| `multiple-grids` | Multiple grids | frame | pre-generate | wins | `spin eval? award*` |
| `window-unlocking` | Window unlocking | frame | pre-generate | flow, wins | `enter place tag spin eval? remove (spin eval? award*)+ exit` |
| `mini-slots` | Mini slots | frame | pre-generate | flow | `spin enter frame (spin eval?)+ frame fill exit` |
| `side-modifier-reel` | Side modifier reel | frame | pre-generate | wins | `spin eval? multiply? jackpot?` |
| `enhancer-cells` | Enhancer cells | frame | pre-generate | symbols, multipliers | `place tag spin transform mult eval?` |
| `substitute-wild` | Substitute wild | symbols | pre-generate | wins | `spin eval` |
| `scatter-wild` | Scatter-wild | symbols | pre-generate | wins, flow | `spin eval award? enter (spin eval?)* exit` |
| `stacked-symbols` | Stacked symbols | symbols | pre-generate | reels | `spin eval` |
| `expanding-wild` | Expanding wild | symbols | pre-generate | reels, flow | `spin expand eval enter (tag respin expand* eval?)+ exit` |
| `sticky-wild` | Sticky wild | symbols | pre-generate | reels, flow | `enter (spin tag? eval?)+ exit` |
| `walking-wild` | Walking wild | symbols | pre-generate | reels | `spin eval? (tag move respin eval?)* remove fill` |
| `wild-on-wild` | Wild-on-wild | symbols | pre-generate | reels | `spin (tag move respin)+ expand eval` |
| `random-wild-reels` | Random wild reels | symbols | pre-generate | - | `spin transform eval` |
| `multiplier-wild-multiplicative` | Multiplier wild, multiplicative | symbols | pre-generate | multipliers, values | `spin eval` |
| `multiplier-wild-additive` | Multiplier wild, additive | symbols | pre-generate | multipliers, values | `spin eval` |
| `growing-multiplier-wild` | Growing-multiplier wild | symbols | pre-generate | values, multipliers | `spin (eval value remove drop fill move)* eval?` |
| `nudging-multiplier-wild` | Nudging multiplier wild | symbols | pre-generate | reels, values, multipliers | `spin (nudge value)+ eval` |
| `duel-wild-reel` | Duel wild reel | symbols | pre-generate | values, multipliers | `spin (expand transform)+ eval` |
| `collecting-wild` | Collecting wild | symbols | pre-generate | values, wins, flow | `enter (spin eval? collect award)* exit` |
| `growing-footprint-wild` | Growing-footprint wild | symbols | pre-generate | meters, flow | `enter (spin remove meter expand? fill eval?)* exit` |
| `shrinking-colossal-wild` | Shrinking colossal wild | symbols | pre-generate | wins | `spin eval (remove place drop fill eval)+ tumble` |
| `exploding-wild` | Exploding wild | symbols | pre-generate | wins | `spin (eval tumble)* remove drop fill (eval tumble)*` |
| `bomb-wild` | Bomb wild | symbols | pre-generate | multipliers, wins | `spin eval remove mult tumble (eval tumble)*` |
| `splitting-wild` | Splitting wild | symbols | pre-generate | frame | `spin split+ transform eval` |
| `area-converting-wild` | Area-converting wild | symbols | pre-generate | - | `spin transform eval` |
| `unbreakable-wild` | Unbreakable wild | symbols | pre-generate | wins | `spin (eval remove drop fill)* eval?` |
| `scatter-symbol` | Scatter | symbols | pre-generate | wins, flow | `spin eval` |
| `set-scatters` | Set scatters | symbols | pre-generate | flow | `spin enter (spin eval?)* exit` |
| `super-scatter` | Super scatter | symbols | pre-generate | wins, values, flow | `spin eval award enter (spin eval?)* exit` |
| `uniform-mystery-symbol` | Uniform mystery symbol | symbols | pre-generate | - | `spin transform eval` |
| `pre-spin-stack-fill` | Pre-spin stack fill | symbols | pre-generate | reels | `spin transform eval` |
| `moving-mystery-stack` | Moving mystery stack | symbols | pre-generate | reels | `spin transform eval? (nudge hold respin transform eval?)+` |
| `ways-adding-reveal` | Ways-adding reveal | symbols | pre-generate | frame | `spin split eval` |
| `infectious-reveal` | Infectious reveal | symbols | pre-generate | frame | `spin split split* eval` |
| `type-transform` | Type transform | symbols | pre-generate | - | `spin transform eval` |
| `neighbour-transform` | Neighbour transform | symbols | pre-generate | - | `spin spread eval` |
| `type-removal` | Type removal | symbols | pre-generate | - | `spin remove+ drop fill eval` |
| `wild-injection-destruction` | Wild injection with destruction | symbols | pre-generate | - | `spin transform remove drop fill eval` |
| `collection-driven-upgrade` | Collection-driven upgrade | symbols | pre-generate | meters, flow | `enter (spin meter? transform* eval?)* exit` |
| `row-lock-upgrade` | Row lock and upgrade | symbols | pre-generate | reels, flow | `spin enter (tag transform respin)+ eval exit` |
| `giant-symbol-win-boost` | Giant-symbol win boost | symbols | pre-generate | wins | `spin eval multiply` |
| `expanding-special-symbol` | Expanding special symbol | symbols | pre-generate | flow, wins | `enter pick (spin eval? expand* award?)* exit` |
| `giant-block-symbol` | Giant block symbol | symbols | pre-generate | - | `spin eval` |
| `losing-spin-giant-drop` | Losing-spin giant drop | symbols | pre-generate | - | `spin place eval` |
| `sticky-cluster-respin` | Sticky cluster respin | symbols | pre-generate | reels, flow | `spin enter (tag respin)+ eval exit` |
| `moving-collector` | Moving collector | symbols | pre-generate | wins | `spin (move award)+ fill` |
| `framed-cell-split` | Framed-cell split | symbols | pre-generate | frame, multipliers | `mark spin split+ mark eval` |
| `black-hole-redistribute` | Black-hole redistribute | symbols | pre-generate | frame | `spin remove place split+ fill eval` |
| `cash-symbol` | Cash symbol | values | pre-generate | reels, wins, flow | `spin enter tag respin+ award exit` |
| `jackpot-label-symbol` | Jackpot-label symbol | values | pre-generate | wins, reels, flow | `spin enter tag respin+ award jackpot+ exit` |
| `collector-symbol` | Collector | values | pre-generate | reels, wins, flow | `spin enter tag respin+ collect respin* award exit` |
| `collect-to-pot` | Collect-to-pot | values | pre-generate | wins | `spin eval? collect award` |
| `payer-symbol` | Payer | values | pre-generate | reels, wins, flow | `spin enter tag respin+ value respin* award exit` |
| `sniper-symbol` | Sniper | values | pre-generate | reels, wins, flow | `spin enter tag respin+ value+ respin* award exit` |
| `reviver-symbol` | Reviver | values | pre-generate | reels, wins, flow | `spin enter tag respin+ value respin+ value* collect* respin* award exit` |
| `persistent-modifier` | Persistent modifier | values | pre-generate | reels, wins, flow | `spin enter tag respin+ collect (respin collect)* award exit` |
| `coin-multiplier` | Coin multiplier | values | pre-generate | reels, wins, flow | `spin enter tag respin+ value respin* award exit` |
| `gather-symbol` | Gather symbol | values | pre-generate | symbols, reels, wins, flow | `spin enter tag respin+ collect respin+ award exit` |
| `value-tier-upgrade` | Tier upgrade | values | pre-generate | reels, wins, flow | `spin enter tag respin+ value+ respin* award exit` |
| `hidden-until-end-values` | Hidden values | values | pre-generate | symbols, reels, wins, flow | `spin enter tag respin+ transform+ award exit` |
| `merging-coins` | Merging coins | values | pre-generate | symbols, reels, wins, flow | `spin enter tag respin+ collect value? spread? jackpot? respin* award exit` |
| `bet-locked-values` | Bet-locked values | values | pre-generate | flow, wins | `spin enter (wheel value?)+ award exit` |
| `golden-square` | Golden square | values | pre-generate | multipliers, symbols, wins | `spin (eval mark tumble)+ place value* collect? award mark` |
| `static-feature-multiplier` | Static feature multiplier | multipliers | pre-generate | flow, wins | `spin eval enter mult (spin eval?)* exit` |
| `multiplier-symbols-summed` | Multiplier symbols summed per sequence | multipliers | pre-generate | wins, symbols | `spin (eval tumble)* multiply?` |
| `running-bonus-multiplier` | Running bonus multiplier | multipliers | pre-generate | meters, wins, flow | `enter (spin (eval tumble)* meter? multiply?)* exit` |
| `capped-cascade-ladder` | Capped cascade ladder | multipliers | pre-generate | wins, symbols | `spin (eval tumble mult)*` |
| `uncapped-cascade-multiplier` | Uncapped cascade multiplier | multipliers | pre-generate | wins, symbols, flow | `enter (spin (eval tumble mult)*)* exit` |
| `doubling-cascade-multiplier` | Doubling cascade multiplier | multipliers | pre-generate | wins, symbols | `spin (eval tumble mult)*` |
| `multiplier-spot` | Multiplier spot | multipliers | pre-generate | wins, symbols | `spin (eval mark+ tumble)*` |
| `zone-multiplier` | Zone multiplier | multipliers | pre-generate | wins | `mark+ spin eval` |
| `per-reel-multiplier` | Per-reel multiplier | multipliers | pre-generate | wins | `spin mult* eval` |
| `multiplier-wild-reel` | Multiplier wild reel | multipliers | pre-generate | symbols, wins | `spin eval` |
| `per-step-multiplier` | Per-step multiplier | multipliers | pre-generate | reels, symbols, flow | `enter spin (nudge mult)+ transform? eval exit` |
| `per-symbol-multiplier` | Per-symbol multiplier | multipliers | pre-generate | meters, flow | `enter (spin (mult meter)* eval?)* exit` |
| `level-up-multiplier` | Level-up multiplier | multipliers | pre-generate | meters, values, flow | `enter (spin collect value? award meter?)* exit` |
| `per-appended-reel-multiplier` | Per-appended-reel multiplier | multipliers | pre-generate | frame, wins | `spin (insert mult)* eval` |
| `multiplier-wheel` | Multiplier wheel | multipliers | pre-generate | flow, wins | `spin eval enter wheel multiply exit` |
| `multiplier-trail` | Multiplier trail | multipliers | pre-generate | flow, wins | `spin enter (wheel mult)* wheel award exit` |
| `post-win-multiplier-chance` | Post-win multiplier | multipliers | pre-generate | wins | `spin eval multiply?` |
| `random-per-spin-multiplier` | Random multiplier per spin | multipliers | pre-generate | flow, wins | `enter (spin mult eval?)* exit` |
| `base-to-bonus-carry-over` | Base-to-bonus carry-over | multipliers | pre-generate | values, symbols, flow | `spin eval value enter tag (spin eval? value*)* exit` |
| `spins-vs-multiplier-choice` | Spins or multiplier choice | multipliers | no: real choice in the round | flow, meters | `spin eval await choose enter (spin eval?)* exit` |
| `free-spin-retrigger` | Free-spin counter and retrigger | meters | pre-generate | flow | `enter (spin eval? meter?)+ exit` |
| `extra-spin-symbol` | Extra-spin symbol | meters | pre-generate | symbols, multipliers, flow | `enter (spin (meter mult?)? eval?)+ exit` |
| `reset-respin-counter` | Reset-to-N respin counter | meters | pre-generate | reels, flow | `spin eval? enter meter tag respin+ award exit` |
| `strike-counter` | Strike counter | meters | pre-generate | flow, wins | `enter (spin meter)+ award exit` |
| `collection-level-up` | Collection meter and level-up | meters | pre-generate | flow, multipliers | `enter (spin eval? meter? (meter meter mult)?)+ exit` |
| `charge-meter` | Charge meter | meters | pre-generate | symbols, wins | `spin (eval meter tumble)* (transform (eval meter tumble)*)*` |
| `per-character-meters` | Per-character meters | meters | pre-generate | symbols | `enter (spin transform? eval? meter*)+ exit` |
| `collect-then-deploy` | Collect, then deploy | meters | pre-generate | symbols, flow | `enter (spin remove meter)+ (spin place meter eval?)+ exit` |
| `persistent-cell-marks` | Persistent cell marks | meters | pre-generate | multipliers, symbols | `enter (spin eval? mark?)+ place award mark? exit` |
| `trigger-count-unlocks` | Unlocks by trigger count | meters | no: state between rounds | flow | `meter spin eval meter await \| choose enter … exit` |
| `world-progression` | World progression | meters | no: state between rounds | flow | `meter meter spin (eval meter tumble)* (meter meter)?` |
| `falling-bonus-price` | Falling bonus price | meters | no: state between rounds | flow | `meter spin eval? meter? (enter (spin eval?)* exit meter)?` |
| `cross-player-persistence` | Persistent cross-player state | meters | no: state between rounds | wins | `meter spin meter? (award meter)?` |
| `achievement-tokens` | Achievements and tokens | meters | no: state between rounds | flow | `meter meter spin eval? (meter meter meter)?` |
| `awp-feature-trail` | Feature trail | meters | no: state between rounds | wins, flow | `meter spin meter? award?` |
| `pachislot-stock` † | Stock (pachislot) | meters | no: state between rounds | flow | `spin eval? …` |
| `pachislot-ceiling` | Ceiling (pachislot) | meters | no: state between rounds | flow | `meter spin eval? meter meter meter` |
| `pachislot-at-counter` | Assist-time counter and add-ons | meters | no: state between rounds | wins | `meter meter spin eval? meter?` |
| `pachislot-flag-lottery` † | Internal lottery and flags | meters | pre-generate | reels, wins | `spin eval?` |
| `pachislot-flag-carry-over` | Flag carry-over | meters | no: state between rounds | flow | `spin eval? meter` |
| `pachislot-setting` † | Setting (pachislot) | meters | pre-generate | wins | `spin eval?` |
| `pachislot-internal-modes` † | Internal modes (pachislot) | meters | no: state between rounds | flow | `spin eval? …` |
| `compensated-awp` † | Compensated payout | meters | no: state between rounds | wins | `spin eval? …` |
| `central-determination` † | Central determination | meters | pre-generate | wins | `spin eval? …` |
| `historical-horse-racing` † | Historical horse racing | meters | pre-generate | wins | `spin eval? …` |
| `single-centre-line` | Single centre line | wins | pre-generate | - | `spin eval` |
| `coin-activated-lines` | Coin-activated lines | wins | pre-generate (a mode per level) | - | `spin eval` |
| `buy-a-pay` | Buy-a-pay | wins | pre-generate (a mode per level) | - | `spin eval?` |
| `symbol-class-pays` | Symbol-class and position pays | wins | pre-generate | - | `spin eval? award?` |
| `fixed-paylines` | Fixed paylines | wins | pre-generate | - | `spin eval` |
| `selectable-lines` | Selectable lines | wins | pre-generate (a mode per level) | - | `spin eval` |
| `both-ways-lines` | Both-ways lines | wins | pre-generate | - | `spin eval` |
| `ways-243` | 243 ways | wins | pre-generate | - | `spin eval` |
| `ways-1024` | 1,024 ways | wins | pre-generate | - | `spin eval` |
| `ways-larger-fixed` | Larger fixed ways | wins | pre-generate | - | `spin eval` |
| `variable-ways` | Variable ways | wins | pre-generate | frame | `spin split* eval` |
| `adjacent-pays` | Adjacent pays | wins | pre-generate | - | `spin eval` |
| `cluster-pays` | Cluster pays | wins | pre-generate | - | `spin eval` |
| `pay-anywhere` | Pay anywhere | wins | pre-generate | - | `spin eval` |
| `scatter-pays` | Scatter pays | wins | pre-generate | - | `spin eval` |
| `cascading-wins` | Cascading wins | wins | pre-generate | symbols | `spin (eval tumble)*` |
| `super-cascade` | Super cascade | wins | pre-generate | symbols | `spin (eval remove drop fill)*` |
| `cascade-refill-variants` | Sideways and partial refills | wins | pre-generate | symbols | `spin (eval remove drop fill)*` |
| `lock-and-collect-rows` | Lock-and-collect rows | wins | pre-generate | symbols, reels, flow | `spin enter (tag respin)+ tag transform? eval exit` |
| `minimum-pay-rule` | Minimum-pay rule | wins | pre-generate | - | `spin eval multiply?` |
| `multi-grid-evaluation` | Multi-grid evaluation | wins | pre-generate | frame | `spin eval` |
| `fixed-jackpot-tiers` | Fixed jackpot tiers | wins | pre-generate | - | `… jackpot` |
| `standalone-progressive` | Standalone progressive | wins | no: state between rounds | - | `… jackpot` |
| `linked-progressive` | Linked progressive | wins | no: state between rounds | - | `… jackpot` |
| `wide-area-progressive` | Wide-area progressive | wins | no: state between rounds | - | `… jackpot` |
| `network-progressive` | Network progressive | wins | no: state between rounds | - | `… jackpot` |
| `must-hit-by-jackpot` | Must-hit-by mystery jackpot | wins | no: state between rounds | - | `spin eval? jackpot` |
| `must-drop-jackpot` | Must-drop jackpot | wins | no: state between rounds | - | `spin eval? jackpot` |
| `random-jackpot-wheel` | Random trigger and jackpot wheel | wins | pre-generate | flow | `spin eval? enter wheel jackpot exit` |
| `pick-to-match-jackpot` | Pick to match | wins | pre-generate (cosmetic pick) | flow | `spin enter pick+ jackpot exit` |
| `full-board-jackpot` | Full-board jackpot | wins | pre-generate | flow, reels, meters | `spin enter meter tag respin+ award jackpot exit` |
| `bet-scaled-jackpot-eligibility` | Bet-scaled jackpot eligibility | wins | pre-generate (a mode per level) | - | `spin eval` |
| `jackpot-bonus-game` | Jackpot bonus game | wins | pre-generate | flow | `spin eval? enter spin+ jackpot exit` |
| `line-combination-progressive` | Line-combination progressive | wins | no: state between rounds | - | `spin eval? jackpot` |
| `max-coin-bonus` | Max-coin bonus | wins | pre-generate (a mode per level) | - | `spin eval` |
| `max-win-cap` | Max-win cap | wins | pre-generate | - | `spin (eval tumble)* eval cap` |
| `stake-structure` † | Stake structure | wins | context only | - | `…` |
| `rtp-variants` † | RTP variants | wins | context only | - | `…` |
| `prize-drops-and-tournaments` † | Prize drops and tournaments | wins | no: state between rounds | - | `…` |
| `regulatory-pacing-limits` † | Regulatory pacing and limits | wins | context only | - | `…` |
| `free-spins` | Free spins | flow | pre-generate | meters, reels | `spin eval enter (spin eval?)+ exit` |
| `bonus-mode-choice` | Bonus mode choice | flow | no: real choice in the round | meters, symbols | `spin eval await \| choose enter (spin tag? eval?)+ exit` |
| `spins-per-win` | Spins per win | flow | pre-generate | meters, wins | `spin eval enter (spin (eval meter)?)+ exit` |
| `spin-count-gamble` | Spin-count gamble | flow | no: real choice in the round | meters | `spin eval (await \| choose enter wheel exit)* (enter (spin eval?)+ exit)?` |
| `super-free-spins` | Super free spins | flow | pre-generate | meters, multipliers | `spin eval enter mult? (spin eval?)+ exit` |
| `pre-bonus-boost` | Pre-bonus random boost | flow | pre-generate | meters, symbols | `spin eval enter wheel exit enter place (spin eval?)+ exit` |
| `triggered-respin` | Triggered respin | flow | pre-generate | reels, symbols | `spin enter (tag respin)+ eval exit` |
| `hold-and-win` | Hold & Win | flow | pre-generate | reels, meters, values, wins | `spin enter meter tag respin+ award exit` |
| `hold-and-win-carts` | Hold & Win with modifier carts | flow | pre-generate | frame, reels, meters, values | `spin enter frame meter tag (respin value?)+ award exit frame` |
| `frozen-collectors` | Frozen base-game collectors | flow | no: state between rounds | symbols, values, meters | `place meter spin collect award meter` |
| `pick-one-bonus` | Pick one of N | flow | pre-generate (cosmetic pick) | wins | `spin enter pick award exit` |
| `pick-until-stopper` | Pick until stopper | flow | pre-generate (cosmetic pick) | wins, meters | `spin enter (pick award? meter?)+ exit` |
| `bonus-wheel` | Bonus wheel | flow | pre-generate | wins | `spin eval? enter wheel award exit` |
| `trail-bonus` | Trail bonus | flow | pre-generate | meters, wins | `spin enter (wheel meter)+ wheel award exit` |
| `community-bonus` | Community bonus | flow | no: state between rounds | wins | `spin enter pick award exit` |
| `hi-lo-ladder` | Hi-Lo cash ladder | flow | no: real choice in the round | wins | `spin eval wheel (await \| choose wheel gamble)* await \| choose` |
| `risk-ladder` | Risk ladder | flow | no: real choice in the round | wins | `spin eval (await \| choose gamble)+` |
| `card-double-up` | Card double-up | flow | no: real choice in the round | wins | `spin eval (await \| choose gamble)* await \| choose` |
| `cash-repeater` | Cash repeater | flow | no: state between rounds | wins | `spin eval? award` |
| `duel-bonus` | Duel bonus | flow | pre-generate | meters, symbols | `spin eval enter (spin (transform expand eval)?)+ exit` |
| `bonus-buy` | Bonus buy | flow | as a bet mode | meters | `enter (spin eval?)+ exit` |
| `buy-menu` | Buy menu | flow | as a bet mode | meters, multipliers | `enter mult? (spin eval?)+ exit` |
| `max-win-buy` | Max-win-capable buy | flow | as a bet mode | multipliers, wins | `enter mult (spin eval)+ exit cap` |
| `ante-bet` | Ante bet | flow | as a bet mode | reels, meters | `spin eval? (enter (spin eval?)+ exit)?` |
| `guaranteed-symbol-bet` | Guaranteed-symbol bet | flow | as a bet mode | symbols, meters | `spin place eval? (enter (spin eval?)+ exit)?` |
| `bet-level-features` | Bet-unlocked features | flow | as a bet mode | symbols | `spin place eval?` |
| `random-feature-trigger` | Random feature trigger | flow | pre-generate | meters | `spin enter (spin eval?)+ exit` |
| `dead-spin-compensation` | Dead-spin compensation | flow | pre-generate | symbols | `spin place eval?` |
| `nested-feature` | Nested sub-feature | flow | pre-generate | meters, wins | `spin eval enter (spin eval? (enter pick award exit)?)+ exit` |
| `bonus-upgrade` | Bonus upgrade | flow | pre-generate | meters, multipliers | `spin eval enter (spin eval?)+ exit enter mult? (spin eval?)+ exit` |
| `plinko-bonus` | Plinko bonus | flow | pre-generate | meters, wins | `spin enter meter (wheel award meter)+ exit` |
| `mines-pick` | Mines-style pick | flow | no: real choice in the round | meters, wins | `spin enter (pick meter await \| choose)+ award? exit` |
| `crash-bonus` | Crash-style bonus | flow | no: real choice in the round | meters, wins | `spin enter (meter await \| choose)+ award? exit` |
| `slingo` | Bingo card slot | flow | pre-generate | multipliers, meters, wins | `fill meter (spin mark? meter?)+ award` |
| `dice-edition` | Dice edition | flow | pre-generate | reels | `spin eval` |
| `pachislot-bonus` | Big and regular bonus (pachislot) | flow | no: state between rounds | meters, wins | `meter spin eval?` |
| `pachislot-replay` | Replay (pachislot) | flow | pre-generate | reels | `spin spin+ eval?` |
| `pachislot-replay-time` | Replay Time (pachislot) | flow | no: state between rounds | meters | `meter spin+ eval?` |
| `pachislot-assist-time` | Assist Time (pachislot) | flow | no: state between rounds | meters, wins | `meter spin eval` |
| `pachislot-chance-zone` | Chance Zone (pachislot) | flow | no: state between rounds | meters | `meter spin eval? meter*` |
