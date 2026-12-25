# How artubeplate talks to the Artube RGS

Each rule of the Artube RGS client contract, and the place in `@artubeplate/core` that implements
it. Platform source:
[SignalR Contract](https://docs-review.artube-888.live/en/backend/rgs/signalr-contract/),
[Session and Spin Lifecycle](https://docs-review.artube-888.live/en/backend/rgs/session-spin-lifecycle/),
[Errors and Retries](https://docs-review.artube-888.live/en/backend/rgs/errors-and-retries/),
[Free Rounds in RGS](https://docs-review.artube-888.live/en/backend/rgs/free-rounds-campaign/),
[Max Win](https://docs-review.artube-888.live/en/features/max-win/).

## The connection

```
wss://<same host as the game>/api/rgs/slot?sessionId=<uuid>&game=<the launch URL's gameId>
```

| Rule | Where |
|---|---|
| The operator creates the session and puts `sessionId` in the launch URL. The game does not create one. | `readRuntime()` reads `sessionId` (also `sessionID`, `session_id`, `session`). |
| `game` comes from the launch URL's `gameId`: the publicGameId on DEV and production, `<publicGameId>-stage` on Stage. Do not hardcode it. | `readRuntime()` reads `?gameId=` (also `?game=`, `?gameServerId=`). `GameConfig.gameServerId` (the template's `VITE_GAME_SERVER_ID`) is a fallback. A real launch without one fails at boot with a message. |
| `lng` is the interface language. Fall back to English. | `readRuntime()` reads `?lng=` (also `lang`, `language`, `locale`). |
| The hub path is relative to the page. | `DEFAULT_RGS_PATH = '/api/rgs/slot'`. `?rgs=` overrides it for local testing. |
| Register notification handlers before `start()`. | `ArtubeRgsClient` registers all three in its constructor. |
| SignalR's automatic reconnect does not cover the first `start()`. | `connect()` tries the first start 5 times over about 4 s, behind the loader. |
| One connection per session. A second one replaces the first. | `NotifyNewConnectionHasOpened` stops the connection, so the automatic reconnect does not take the session back, and shows a blocking "Opened elsewhere" notice. |

Without a `sessionId` (a bare `npm run dev`), or with `?mock=1`, the core runs
[the local mock](#the-local-mock) in `vite dev` and demo builds. A build for Artube has no math in
it. Opened without a session, it shows a "No game session" screen.

## Hub methods

| Method | Request | Used by |
|---|---|---|
| `session` | none | Boot, and after every reconnect or unknown spin outcome (`recover()`). |
| `spin` | `{ gameMode, betIndex }` | `SpinPhase`. `betIndex` is the HUD bet stepper's index into `allowedBets`, `null` during free rounds. |
| `balance` | none | On the transport. The core recovers with `session`: a demo session can drop restored round state on `balance`. |
| `activateFreeRoundCampaign` | `{ campaignId }` | When the player accepts the offer, and again after a reconnect. |

Every response goes through a normalizer (`normalizeSession`, `normalizeRound`,
`normalizeCampaign`, `normalizeBalance` in `rgs/protocol.ts`). It accepts camelCase or snake_case,
numbers or numeric strings, and a payload as nested JSON or as a JSON string.

## Money

| Rule | Where |
|---|---|
| The bet is sent as an index. Price = `allowedBets[i] × priceMultiplier`. | The HUD's bet ladder is built from `allowedBets` / `defaultBetIndex`. `SpinPhase` sends the index and debits the price on screen until the answer comes. |
| The platform computes the money. Show what it returns. | Settle shows `RoundResponse.balance` and `totalWin`. The book does not pay. |
| The returned balance already contains the win. | During the round the bar keeps the lower of its own balance and the server's, then lands the real balance when Settle presents the win. |
| `NotifyBalanceChanged` may arrive out of order. | Applied only while idle. |
| A refused spin (502, 503, 601, 622) did not happen. | The debit on screen is put back and the error is shown. |
| Demo session: `currency: null`. | Amounts show "DEMO" in place of a currency (1.00 DEMO). |

## Game modes

`gameSettings.gameModes` is an array of `{ id, rtp, volatility, priceMultiplier, type }`. The core
looks modes up by `id` and builds the HUD from them:

| `type` | In the HUD |
|---|---|
| `None` | The base game. The default mode is the one named `base`, else the first `None` mode. |
| `BuyFeature` (manifest `Purchase`) | A Buy card in the feature sheet, priced `bet × priceMultiplier`, with the confirm step. Plays that mode once. |
| `LuckyBet` | An Activate card. While on, every spin plays that mode and the bet readout shows the effective stake. |

Card copy comes from `GameConfig.modes[id]` (the template takes it from `settings.config.modes`).
The cards come in the session's order. `GameConfig.buyOrder: 'price'` lists them cheapest first by
`priceMultiplier`, equal prices in the session's order. `nextAvailableGameModes` is a UI hint: the
server does not enforce it and the core does not depend on it.

## Errors

The client branches on `errorId` only. `rgsErrorFrom()` accepts a SignalR `HubException`, an error
object the call resolves to, or a transport failure (no `errorId`: the outcome is unknown).

| errorId | Retry | What the player sees |
|---|---|---|
| 429 rate limited | Yes: 3 times with backoff, any method (the call was refused before it ran). | "Slow down" if it persists. |
| 500 technical | `session`/`balance`: 2 times. `spin`: no. A 500 or a transport failure on `spin` means the outcome is unknown: block input, reconnect, call `session`, replace state. | Whatever the platform reports after recovery. |
| 501, 507 session over | No. | Blocking "Session ended". Nothing else is sent. |
| 502 invalid bet | No. | Notice, then a `session` refresh. |
| 503 insufficient funds | No. | The HUD's funds message. |
| 600 invalid game settings | No. | Blocking "Game unavailable" (the artifact or the platform is at fault). |
| 601 unknown mode | No. | Notice, then a `session` refresh. |
| 622 buy unavailable | No. | Notice. |
| 631, 637 campaign not found / unavailable | No. | Notice, campaign cleared, back to paid play. |
| 634 campaign played out | No. | Notice, campaign cleared, back to paid play. |
| 638 campaign already active | No. | Nothing: keep spinning. |

## Reconnects

SignalR reconnects automatically (5 attempts: 0, 0.5, 1, 2 and 4 seconds). Meanwhile autoplay
stops and a blocking "Reconnecting" notice is shown. When it is back, the core calls `session` and
replaces its state: balance, bet ladder (keeping the player's bet if it is still offered), modes,
campaign. It does not repeat a spin. If all attempts fail, a blocking "Connection lost" notice
offers a reload.

`session.round` is the round the runtime still holds. When it names a round this browser session
has not shown, for example after a reload during the animation, the player is offered to watch
it. A replay moves no money and is not added to history, net position or autoplay counts.

## Free rounds

| Step | What the core does |
|---|---|
| Offer | `session` carries `freeRoundCampaign`. After the game is on screen, and before any replay offer, the player is offered "N free rounds at X per round" (Play now / Later). A campaign started in an earlier session is offered as "N of M free rounds left" with the win so far (Continue / Later). Every new session gets the offer (TRC "FRC Acceptance"). |
| The choice | Kept per `sessionId` (`game/frc.ts`). A reload after accepting shows the rounds left with one "Continue" (TRC "Refresh During FRC"). "Later" is not offered again in the same session (TRC "FRC Decline"). |
| Activation | Play now calls `activateFreeRoundCampaign { campaignId }`. A campaign whose bet is not in `allowedBets` is not activated. The activation is per connection, so the core activates again after a reconnect. |
| Play | `spin { gameMode: <base mode>, betIndex: null }`. The bet ladder and the buy button are disabled and a queued buy is dropped. The HUD shows rounds left and the campaign win from the `freeRoundCampaign` block on each `RoundResponse`. The rounds play by themselves (TRC "FRC Auto-play"): each starts once the last has settled and no notice is open. No replay offer is shown. |
| End | A summary notice with the total, then back to the player's own bet. |

## Max win

`sessionSettings.platformMaxWin` is the operator's cap in the session currency. When it cut a
round's credited win, the presentation plays in full, then Settle shows a blocking "Maximum win
reached" modal with the credited amount. `GameConfig.maxWinX` (the math's own cap, × bet) is shown
separately in the rules, and in the HUD with `hud.features.maxWin: true`.

## Other platform pieces

| Piece | Where |
|---|---|
| Loader | `@artube/loader` is mandatory on the platform. The template adds `artubePartnerLoader()` to Vite, and the core drives its progress bar through boot. With `loader: { manual: true }` the game calls `ctx.loader.done()` once its art is on screen. |
| Lobby | `?lobbyUrl=` adds a Home row to the menu. |
| Device | `?channel=desktop|mobile` is passed to the HUD layout. |
| Gamification | When `session.gamificationToken` is present on a real launch, the core starts the platform's widget ([Artube's frontend integration](https://docs.artube-888.live/en/features/gamification-integration/frontend-integration/)). It does not block the game and is skipped on the mock. `gamification: false` turns it off. |

The core loads the launcher script into `<head>`, adds the `<div id="wagercraft">` the launcher
mounts into, and calls `init` with the token, the session id, the language, a position and the
environment.

| `gamification` option | Default | What it does |
|---|---|---|
| `env` | by host | `demo` on Artube Dev, `prod` on Artube Prod. A wrong one fails authorisation. Artube's docs give no rule, so the core reads the host: a `dev`, `stage`, `test`, `qa` or `local` label, `localhost` or a bare IP is `demo`, every other host is `prod`. Stage as `demo` is not confirmed by the docs. `?gamificationEnv=prod` also sets it. |
| `position` | `top: 8px, right: 8px` | Fixed, or a function of the screen (`{ orientation, touch, width, height }`). The core asks again on every resize and orientation change and sends `wagercraft:update-position` when the answer changes. |

## The local mock

`MockRgs` implements the same four methods and three notifications over the game's own artifact.
It loads `index.json`, the weights and the books (served by the Vite plugin at
`/__artubeplate/math/`), draws a row by weight, and pays `multiplier / betCredit × bet`. It follows
the platform rules: bets by index, `betIndex: null` during free rounds, 622 on a buy during free
rounds, activation per connection, the max win cap, demo sessions.

| Parameter | Effect |
|---|---|
| `?balance=250` | Starting balance. |
| `?currency=USD`, `?currency=demo` | Session currency. `demo` makes `currency: null`. |
| `?frc=10&frcBet=1` | Offer a 10-round campaign at bet 1. |
| `?maxWin=500` | A platform max-win cap of 500. |
| `?seed=42` | Deterministic draws. |
| `?latency=400` | Round-trip in ms. |
| `?mockError=503` | The next spin fails with this errorId (a comma list is a sequence). |
| `?force=buyfs:12` | The next round of `buyfs` lands on book row 12 (a comma list). |
| `?cheat=base:win:max` | Arm a cheat for the next round (a comma list). See [Cheats](#cheats-from-the-shipped-math). |
| `?stats=1` | Show the stats isle (frames, draw calls) on any launch, a real one included. |
| `?hud=dom` | Show the HTML bar for this launch instead of the Silk HUD. |
| `?gamification=1` | Hand out a dummy gamification token. The widget starts on a real launch only. |
| `?mock=1` | Use the mock even when the URL carries a `sessionId` (dev and demo builds only). |

From the console (`window.__GAME__` in the template):

```js
__GAME__.inspect()                           // phase, balance, bet, last win, free rounds
__GAME__.requestSpin(); __GAME__.requestBuy('buyfs')
__GAME__.network.forceRow('base', 12)        // next base round = book row 12
await __GAME__.network.rowsWhere('base', (credits, book) => book.includes('featureStart'))
__GAME__.network.failNext(503)               // next spin refused
__GAME__.network.simulateReconnect()         // drop + restore the connection
__GAME__.network.externalBalanceChange(500)  // a deposit → NotifyBalanceChanged
__GAME__.network.closeSession()              // NotifySessionClosed
__GAME__.network.replaceConnection()         // NotifyNewConnectionHasOpened
```

### Cheats from the shipped math

On the mock the core builds a catalogue of outcomes from the math folder, per mode: win tiers with
their odds, every event type the books carry, and what the game adds. Playing a cheat forces a
book row of that kind and starts the round.

```js
await __GAME__.dev.cheats()                  // the catalogue: [{ mode, cheats: [{ id, label, probability, rows }] }]
await __GAME__.dev.play('base:win:max')      // force a max win row and spin (buys and boosts go through their own flow)
await __GAME__.dev.arm('buyfs:win:x100')     // only force it: the next round of that mode lands there
__GAME__.dev.network                         // scripted trouble: 503, slow answer, no answer, outage, deposit, session over
```

A game adds its own in `createArtubeGame({ dev: { custom: [{ id: 'two-wilds', label: 'Two wilds', where: (book, x) => ... }] } })`.
`where` gets the parsed book and its payout as a multiple of the bet. The cheat's id is
`<mode>:custom:two-wilds`.

On the core's stage the tools show as two pixi-silk isles: frame stats on the left edge, cheats on
the right (the key under Esc opens them). The mock, the math loader and the dev tools are compiled
out of a build for Artube.

### A real session on the dev server

With a launch URL from the Artube team, `ARTUBE_HOST=https://<launch URL host> npm run dev`
proxies `/api/rgs` (HTTP and WebSocket) to that environment, and
`http://localhost:8080/?sessionId=...&gameId=...` connects to the real hub. Artube Hub's Play on
Localhost opens that URL.

## Open questions in the public docs

The docs name these fields but not their exact shape. Confirm them with the Artube team before
launch.

| Open | What the core does |
|---|---|
| How errors arrive: a rejected `invoke` (`HubException` with the `errorId` in the message or an inner object) or a resolved `{ errorId, message }` object | Handles both. |
| The fields of the restored `round` in `SessionResponse` (`roundId`, `gameMode`, `bet`, `totalWin`, `spinResult`) | Reads them tolerantly, keeps the raw object, and offers a replay only when it finds a payload. |
| `freeRoundCampaign` / `FrcResponse` fields | Reads `campaignId` (or `id`), `bet`, `roundsTotal`, `roundsLeft`, `totalWin`, `validFrom`, `validTo` and `isComplete`, in camelCase or snake_case. A campaign without `isComplete` counts as complete when no rounds are left. |
| `platformMaxWin`: the feature page names `platform_max_win`, the contract `platformMaxWin` | Accepts a number or an object (`{ isVisible, baseCurrencyValue, playerCurrencyValue }`). |
| How a capped round is flagged in `RoundResponse` | Reads `isPlatformMaxWinReached` / `maxWinReached`, and otherwise infers the cap when `totalWin < bet × winMultiplier`. |
| Which `gameMode` to send during free rounds ("a campaign-allowed mode") | Sends the base mode. |
| `securityHash`: "pass through unchanged", but not to which call | Keeps it on the session and sends nothing extra. |
| Whether operator launch URLs carry `game=` | Takes it from the URL when present and from the build otherwise. |
