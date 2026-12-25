# @artubeplate/core

The batteries-included game core for the **Artube RGS**. A game supplies a config, a pure
`interpretBook`, a scene and its Present phase. The core does the rest: the Artube loader, the
SignalR connection, `session`, the HUD, the round loop, free rounds, max win, reconnects, errors,
autoplay, turbo, buy features, lucky bets, audio and gamification.

Docs: [artubeplate.schmooky.dev/docs](https://artubeplate.schmooky.dev/docs/). Storybook:
[artubeplate.schmooky.dev/storybook](https://artubeplate.schmooky.dev/storybook/).

Built on [open-slot-ui](https://github.com/schmooky/open-slot-ui) (`@open-slot-ui/dom` ≥ 0.18.12, the DOM HUD),
[`@microsoft/signalr`](https://www.npmjs.com/package/@microsoft/signalr),
[`@artube/loader`](https://www.npmjs.com/package/@artube/loader) and
[`@schmooky/zvuk`](https://github.com/schmooky/zvuk) (audio).

The fastest way in is `npm create artubeplate@latest`, which sets all of this up
([create-artubeplate](../create-artubeplate/README.md)).

## Install

```bash
npm i @artubeplate/core @open-slot-ui/core @open-slot-ui/dom @artube/loader @schmooky/zvuk
npm i pixi.js   # for @artubeplate/core/scenes, /ui, /fx and /motion
```

Node ≥ 22.15 for the CLI (it uses `node:zlib` zstd). The browser code has no such requirement.

## The one call

```ts
import { createArtubeGame } from '@artubeplate/core';

const game = createArtubeGame<MyModel, MyScene, MyBook>({
  config: {
    title: 'My Slot',
    gameServerId: import.meta.env.VITE_GAME_SERVER_ID, // fallback for the hub's `game`; launches carry ?gameId=
    modes: { buyfs: { name: 'Free Spins', description: 'Buy 10 free spins.' } },
    maxWinX: 5000,
    rules: (session) => buildMyRules(session),
    fromSession: (session) => ({ /* config derived from session.gameSettings.config */ }),
  },
  interpretBook: (payload, info) => parseBook(payload, info), // pure: book → your model
  mountView: async (host, ctx) => new MyScene(ctx.app!, ctx),  // your scene, on the core's Pixi app
  phases: [myPresentPhase],                                   // Idle, Spin and Settle are provided
  audio: { sounds: [{ name: 'bgm', kind: 'music', loop: bgmUrl }], bgm: 'bgm' }, // import bgmUrl from './bgm.webm' (hashed)
  hudHost: document.getElementById('hud')!,
  sceneHost: document.getElementById('scene')!,
  // v3, all optional:
  // font: 'Montserrat, system-ui, sans-serif'                   one family for the bar, the menu and canvas text
  // dir: 'auto'                                                 the bar mirrors for Arabic, Hebrew, Persian, Urdu
  // pixi: { renderOnDemand: true, maxResolution: 2 } | false   the core's Pixi application
  // paint: 'silk' | 'dom' | { theme, filter, painters, skins } how the bar is painted (default 'silk')
  // menu: 'silk' | 'dom' | { theme, sections, freeze }         the menu on the canvas (default 'silk')
  // loader: { artube, studio }                                 the loading screens before the intro
  // dev: { tiers, events, custom, isles } | false              cheats and isles on the mock RGS
});

await game.start();
```

### What `start()` does

1. Shows the Artube loader and drives its progress; then your own screen if the game has one
   (`loader.studio`: a logo over the blurred backdrop that clears into the intro; docs/LOADER.md).
2. Connects: the real hub when the launch URL carries a `sessionId`, otherwise the mock RGS on
   your `math/` folder.
3. Calls `session` and builds the HUD from it: currency (demo = `null`), the bet ladder from
   `allowedBets`, one card per `BuyFeature` / `LuckyBet` mode with its price, RTPs for the rules.
4. Calls your `mountView`. Its return value is `ctx.view` in the phases.
5. Goes idle, then offers a round the player did not see (after a reload) and the operator's
   free-rounds campaign.

After that the core owns the platform rules for the whole session. The full mapping is in
[docs/ARTUBE_RGS.md](../../docs/ARTUBE_RGS.md).

### The round

`Idle → Spin → Present → Settle`. The core ships Idle, Spin and Settle:

- **Spin** sends `spin { gameMode, betIndex }` (`betIndex: null` in free rounds), debits the price
  optimistically, and calls your view's `onSpinStart()` so the reels move before the answer. On a
  refused spin it restores the balance and shows the error. On an unknown outcome it never retries:
  it reconnects and replaces state from `session`.
- **Present** is yours. `ctx.round` holds the platform's money (`bet`, `stake`, `totalWin`,
  `multiplier`, `maxWinReached`, `freeRound`) and your model in `ctx.round.data`. Write it as
  steps, `await ctx.step('reels', () => scene.land(board))`: one press of STOP or the spacebar
  ends the step in play, and the next one plays at its own pace ([docs/STEPS.md](../../docs/STEPS.md)).
  Use `ctx.turbo.delay(ms)` for animation timing: turbo shortens it and a slam-stop resolves it.
  Call `ctx.turbo.feature(true)` when the bonus starts and `feature(false)` when it ends: the bonus
  then takes the BONUS GAME turbo switch, the core ignores slams in it (unless `bonusSkip`), and
  a slam of the spin that landed the bonus is cleared, so the bonus never plays at slam speed.
  `feature(true)` is also where the core ends an autoplay run whose player asked it to stop on a
  special feature win, so a game needs no check of its own.
  Call `ctx.turbo.spin()` at the start of every free spin or respin: a speed the player switched
  during the last one counts from there (the round's pace is held otherwise, so a change made in a
  bonus would only count after it).
  `ctx.turbo.beat(ms, floorMs)` is the same delay with a floor of real time, for what must be read at any pace: a word on screen, a summed win box.
- **Settle** lands the authoritative balance and win, reports the round to the HUD (autoplay
  limits, net position), enforces `minRoundMs`, and shows the blocking max-win modal when the
  platform capped the win. There is no in-game HISTORY: Artube keeps the rounds on the platform.

A view may implement `ViewHooks`: `onSpinStart()`, `onSpinAbort()`, `slamStop()`, and
`whenPlayable()`. With `whenPlayable()`, the core keeps the HUD transparent, inert and
click-through, and holds the first idle and the free-rounds offer until it resolves; an intro
screen uses this.

### `GameConfig`

| Field | |
|---|---|
| `title`, `version` | |
| `gameServerId` | A fallback for the hub's `game` parameter. Artube launch URLs carry it as `?gameId=` (the publicGameId; `<publicGameId>-stage` on Stage), which wins. |
| `modes` | Card copy per mode id: `name`, `description`, `image`, `volatility`, `confirm`. |
| `buyOrder` | The buy sheet's card order: `'session'` (the default) keeps the session's gameModes order; `'price'` lists the cards cheapest first by `priceMultiplier` (a boost at its full price per round, the price its card shows). Equal prices keep the session's order. |
| `rules` | The INFO window: an open-slot-ui `MenuSpec`, blocks, or `(session, kit) => …`. The `RulesKit` gives `kit.price(modeId)` (what one round of a mode costs, e.g. "2×": a boost's full price, not the surcharge `{{cost.<id>}}` names) and `kit.money(x)` (x × the default bet in the session's currency, for worked examples). Leave it out and the core writes the rules itself (`buildSlotRules` on the session and the math's `settings.config`): the paytable with an example in money, the modes and prices, the RTP, the maximum multiplier, the free spins trigger, every control that is on and the disclaimer in the session's language when the game has `messages` for it (else in English, like the rest of the game); on the mock the console names, with its TRC row, what it could not write (no max win, no RTP, free spins with no trigger text). `kit.extras` (what the game has switched on) and `kit.language` go to `buildSlotRules({ extras, language })` when you write your own. Rules you give are shown as given and not checked. |
| `maxWinX` | The math's cap as × bet, for the HUD and rules. |
| `freeSpins` | `{ count, retrigger }` or `false`, for the rules audit. |
| `autoplay` | `{ lossLimits, winLimits, requireLimits, stopOnAnyWin }` in × bet. |
| `turboSpeeds`, `autoplayGapMs`, `minRoundMs` | Feel and compliance timing. |
| `barButtons` | The bar's own SOUND and TURBO buttons, beside ☰ in both HUDs (Artube's TRC asks for both in the interface as well as in the settings). On by default; `{ sound: false }` or `{ turbo: false }` removes one, `false` both, for a studio that places its own. The rules stop describing a button that is removed. |
| `bonusSkip` | Let the player skip inside a bonus (Space, the spin button's STOP, a tap on the game). Default `false`: a bonus has no spin button and plays out at its own pace. The bonus starts at `ctx.turbo.feature(true)`, before its first screen hides the bar. |
| `featureCounter` | The counter beside TOTAL WIN in a feature: `{ label: 'Respins', lives: 3 }` for a Hold & Win shows RESPINS with three pips, lit up to `hud.setFreeSpins(n)`. Default: FREE SPINS and a number. |
| `jurisdiction`, `hud`, `spec`, `messages` | Passed to open-slot-ui. |
| `fromSession(session, kit)` | Derive any of the above from the session (for example from the math's `settings.config`). Merged over the static config; `kit` is the same `RulesKit`. |

### What the core takes care of for Artube's TRC checklist

Every game on the core gets these without a line of its own:

- **Launch.** `sessionId`, `gameId` (the hub's `game`; `<publicGameId>-stage` on Stage) and `lng` are read from the URL. A deployed build never falls back to the mock RGS: opened without a session it says "No game session". The mock is not even in that build: `createArtubeGame` loads it with a dynamic import that only `vite dev` and demo builds keep, so MockRgs, the math loader and fzstd stay out of the bundle you upload (tests/treeshake.test.ts checks it).
- **Money rules.** The stake is sent as a bet index. An unaffordable spin is blocked before any request, with "Insufficient funds", but only after the wallet's balance is read again (a deposit made in the lobby counts). Autoplay stops when the balance cannot pay the next round (a boosted mode's price included, see `nextRoundPrice`) and says why, once. A refused spin refunds its optimistic debit; one refused for funds shows the wallet's balance.
- **Autoplay.** A tap on a number of rounds starts the run, with the limits set above it. The run ends at its count; once its net loss reaches the loss limit (in bets); on a single win of the single-win limit or more; on any win when STOP ON ANY WIN is on; at `ctx.turbo.feature(true)` when STOP ON SPECIAL FEATURE WIN is on; when the next round costs more than the balance ("Insufficient funds"); on a notice, and when the session ends. The autoplay button ends it at any moment; the spin button and the spacebar only fast-forward the round in play. Without STOP ON SPECIAL FEATURE WIN the bonus plays by itself and the run goes on after it. `tests/autoplay.test.ts` drives each of these on the mock RGS.
- **Money on screen.** BALANCE, WIN and TOTAL WIN, and every amount a game formats with `ctx.hud.format` (a win on the canvas, a paytable), read at the currency's minimal unit, rounded down: never more than the player has. 1449.987 KRW reads ₩1,449, 12.3459 KWD reads KD12.345. The core keeps money exact and never rounds it to the nearest unit (`exactMoney`; `roundMoney` is not for amounts on screen): a wallet can hold more decimals than its currency shows. The bar drops by the stake at the press (99,998.6455 KWD minus a 0.4 bet reads 99,998.245, never .246), keeps that while the win plays, never above the server's balance, and then shows the server's. A losing round does not move it again.
- **The wallet between rounds.** Besides `NotifyBalanceChanged`, the core reads `balance` when the game comes back into view and every 30 s while it sits idle, so a top-up or a withdrawal elsewhere shows without a reload. A notification the client cannot read is ignored, never shown as 0.
- **Connecting.** The hub connection is a WebSocket opened directly, with no negotiate request. Artube's hub runs on more than one server with no sticky routing: a negotiated connection id lived on the server that answered the negotiate, and the next request often reached another one ("No Connection with that ID: Status code '404'", 5 of 8 connects on DEV). `artube: { negotiate: true }` brings SignalR's negotiated transports back for a host that routes a connection to one server. A first connection that fails is tried 5 times over about 4 s behind the loader (no spinner over it), then the dialog says "No connection" with RELOAD. A session the hub refuses is not retried.
- **Errors.** A server 500 or a lost answer never retries: the session is re-read, and a 500 is reported to the player. Every dialog that stops the game has RELOAD, and the screens before the HUD exists wear the HUD's own dialog. A session the platform no longer accepts (taken over by another tab, expired; an RGS 501/507, an HTTP 401/403/501 from the hub, or the hub closing the connection with "…error code 501…") says "Session ended" with RELOAD: at once at launch, and in play instead of reconnecting. A reload of an ended session says the same again, never "cannot reach the server". A second connection to the session stops this one ("Opened elsewhere", RELOAD plays here).
- **A lost connection.** Autoplay stops and a blocking spinner covers the game (the spacebar too) while SignalR's automatic reconnect makes its 5 attempts (0, 0.5, 1, 2 and 4 s; Artube's reconnect spec: a spinner while it tries, the popup when that fails). Then the "Connection lost" popup with RELOAD takes its place, and the client keeps starting the connection in the background (2 s, 5 s, 10 s, 15 s, then every 30 s, and at once on the browser's `online` event). When the connection is back the spinner or the popup goes by itself, `session` replaces the state (the balance, a round the server played while the answer was lost, free rounds) and the game plays on. A spin in flight is never sent again. `MockRgs.simulateOutage(ms, { at, lost, giveUpAfter })` loses the connection the same way in `vite dev`.
- **A spin with no answer.** SignalR waits for an invocation's answer forever while the hub's pings arrive. A spin unanswered for 5 s shows "Waiting for the server…", a blocking spinner; if the answer comes, it goes and the round plays on, an autoplay run with it. After 20 s the client gives the spin up as unknown, makes the connection again ("Reconnecting…") and reads `session`: a round the server played is offered as "Your last round", and the balance is the server's either way. The spin is never sent again (Artube: no idempotency key, a repeat is a new round). Any other call unanswered for 20 s is given up the same way. `artube: { answer: { slowMs, timeoutMs } }` changes the waits; `MockRgs.simulateNoAnswer({ played })` and `simulateSlowAnswer(ms)` reproduce both in `vite dev`.
- **When a spin fails**, by what the server says (tests/spin-answers.test.ts, e2e/spin.spec.ts):

  | The server | The player sees | The stake |
  |---|---|---|
  | 503 insufficient funds | the HUD's Insufficient funds | back; the wallet is read again |
  | 502 invalid bet | Bet unavailable | back; `session` is read again |
  | 601 unknown mode | Mode unavailable | back; `session` is read again |
  | 622 buy unavailable | Feature buy unavailable | back |
  | 429 rate limited, after the client's 3 retries | Slow down | back |
  | 500 server error | Something went wrong, once `session` is read again | as `session` says |
  | 501 / 507 session over | Session ended, RELOAD | back |
  | 600 game settings | Game unavailable, RELOAD | back |
  | the connection drops | Reconnecting… (spinner), then Connection lost with RELOAD | as `session` says; the round offered |
  | no answer | Waiting for the server… at 5 s, Reconnecting… at 20 s | as `session` says; the round offered |

- **State recovery.** After a reconnect or a reload, the session is the truth. A round the player did not see to the end (Artube's `session.round.spinResults`) is offered as "Your last round… Watch it now?". It is offered once per device and per game, and never while free rounds play.
- **Free rounds.**
  - Every new session opens with the offer, before any "Your last round". It shows the count, the bet and the expiry (read as UTC).
  - A campaign started in an earlier session is offered again with the rounds left and the win so far.
  - After "Play now", the rounds play by themselves at the campaign's bet with the bet locked. Auto-play waits for an open notice to close instead of stopping.
  - While they play, TOTAL WIN | FREE ROUNDS stand in the spin button's place and the stake shows among the readouts (the HUD's `hud.freeRounds: 'takeover'`, on by default; a game may set `'inline'`).
  - The player's choice is kept per session. A reload after accepting shows the rounds left with one "Continue" and carries on. "Later" is not asked again in the same session.
  - A reconnect re-activates the campaign silently (Artube's activation is per connection).
  - The summary shows the total.
- **HUD.** Most of these are open-slot-ui's own (≥ 0.18.2); the core turns them on and feeds them.
  - In a demo session (`currency: null`), "DEMO" stands where the currency would: 1.00 DEMO in the balance, win and bet.
  - SPACEBAR TO SPIN in the ☰ menu wherever there is a keyboard, however small the window (a lobby's iframe on a laptop); not on a touch-only phone or when the operator says `channel=mobile`. A press on the bar in a lobby's iframe hands the keyboard to the game.
  - Sound, music, the mute, TURBO / SUPER TURBO and spacebar survive a reload, per game (`mountDomHud(spec, { persist })`).
  - Turbo switched mid-round counts from the next round, and in a bonus from the next bonus spin (`ctx.turbo.spin()`).
  - Phones held sideways: the autoplay sheet scrolls as a whole, and BONUS BUY sets the BET box beside a row of compact cards that scrolls sideways. The cards are as tall as the room above the strip at every height, and the picture gives way, so every card shows its name, words, price and button (sized from the room, never from `vh`, which in Safari is the screen with its toolbars hidden).
  - Any window: under 260px of height (a phone held sideways in a browser whose bars take a third of the screen) − and + stand beside SPIN and the buy button beside ☰; BONUS BUY's cards drop their picture under 260px and the confirm step's picture shrinks under 290px; on an upright screen narrower than 329px SPIN shrinks with the width. Under 280px of width, 160px of height or 460×260 the screen asks to be turned or made bigger. At the sizes above those the HUD looks as it did.
  - During a round, autoplay or free rounds the bet, the buy button and the autoplay button are disabled, while SPIN (slam-stop) and STOP stay live.
  - SOUND and TURBO buttons on the bar (`barButtons`, the core's own: open-slot-ui's bar has neither). SOUND mutes and unmutes and is the menu's SOUND switch; TURBO steps off, TURBO, SUPER TURBO, off, is lit while a speed is on, and moves the menu's switches (never two speeds on together). Both are saved with the other settings, and neither shows where a jurisdiction bans turbo or the HUD has no speeds.
  - Autoplay: tapping a number of rounds starts the run, with the limits set above it; the CUSTOM limit fields take a number only. Through the run the autoplay button wears a stop square over the count, is named "Stop autoplay, N left" for a screen reader, and is the only stop; the spin button and the spacebar only fast-forward the round in play (open-slot-ui's `autoplay.startOnSelect` and `autoplay.stopControl: 'autoplay-button'`, ≥ 0.18.4).
  - Opening TURBO / SUPER TURBO in the menu shows their switches without turning them on (`hud.speedRow: 'expand'`), and a tap on the game closes the ☰ menu and the autoplay panel (`hud.closeOnOutsideTap`). A game may set either back through `hud`.
- **Phones.** No pinch-zoom (iOS ignores `user-scalable=no`): the HUD refuses it, and the core the page. Panning still works.

- **Rules.** A game that gives no `rules` gets them written by the core (see `rules` above): paytable, example in money, modes and prices, RTP, maximum multiplier, free spins trigger, the Controls, and the malfunction disclaimer, in the session's language when the game has `messages` for that language and in English otherwise (an English-only game stays English whatever `?lng=` says). The Controls describe every extra that is switched on and none that is off: the slam stop, hold to spin, the speeds and their bonus switch, autoplay with the limits its panel offers, the buy menu, the bar's SOUND and TURBO buttons, the bonus skip, the promotions widget, HOME, and round history or the fullscreen switch where a game turns them on (`RulesExtras`, read off the spec the HUD is mounted with, jurisdiction bans included). The spacebar is a desktop control: on a touch device, by the rule the menu drops its SPACEBAR TO SPIN row by (`channel=mobile`, a portrait only game, or `(hover: none) and (pointer: coarse)`), the rules leave out the SPACEBAR entry, the option in MENU and the key in How to play. The disclaimer exists in the HUD's 18 languages (en, es, pt, de, fr, ru, tr, zh, ja, ar, pl, ko, hi, id, vi, fi, it, nl; English for any other); the translations were written with the kit and need a native speaker's review before a release in that language.

What stays the game's: rules it writes itself and anything they must add (`extraRules`), the three thumbnails (301×180 and 400×535 with their PSD, 56×56 PNG; `tools/thumbnails/` renders and checks them), and its own art and sound.

### The game handle

```ts
game.inspect();          // { phase, balance, bet, betIndex, lastWin, currency, spinning, freeRounds, … }
game.requestSpin();      // spin as the spin button does (idle only)
game.requestBuy('buyfs');
game.network;            // the transport; the MockRgs instance in local dev
game.hud;                // the mounted open-slot-ui DomHud
game.stage;              // the core's Pixi stage: { app, hud, modal, overlay, hold(), invalidate() }
game.silkHud;            // the bar on the canvas: snapshot(), setTheme(), setSkin('spin', skin)
game.dev;                // mock only: await game.dev.play('base:win:max'), game.dev.network
game.isles;              // mock only: the stats and cheats isles
game.dispose();
```

### Styling

The HUD is open-slot-ui's DOM HUD in one built-in look, the classic slot bar: the dark plate
with BALANCE / WIN, the boxed BET / SPIN / autoplay panel and the BUY BONUS button (open-slot-ui's buy colour unless the game's theme sets `featureBuy`) on
desktop; SPIN between − and + over a readout strip on phones; white bonus cards, the black ☰
menu, and TOTAL WIN | FREE SPINS during free spins. It mounts automatically and there is nothing
to pick. The stylesheet (`artubeplateSkinCss`) and its SVG glyphs are drawn in this package, so
the HUD ships no third-party CSS, fonts or images. `hudOptions` passes through to `mountDomHud`.

On a phone held sideways the HUD's controls stand over the play area: the SPIN lane at the right
edge, ☰ and the buy button at the left. `measureHudKeepOut(host)` (from `@artubeplate/core/scenes`)
gives their boxes, `inCanvasUnits` turns them into a canvas's design units, and `clearOfHud` moves a
logo out of them (`pinClearOfHud` does the same to a pin). `slideClearOf` moves a board the SPIN lane
laps across into the free middle beside the lane, and shrinks it only as far as sliding does not
clear it (`shrinkClearOf` shrinks a board about a point instead). Where nothing overlaps, nothing
moves. `hudPlayArea` lays its containers out again when those controls change. New games from
`create-artubeplate` start with all of it (`Scene.pins()` in the template).

## Subpaths

| Import | Contents |
|---|---|
| `@artubeplate/core` | `createArtubeGame`, the engine (FSM, phases, turbo, beats), stores, currency, the skin CSS, and everything in `/rgs`. |
| `@artubeplate/core/rgs` | Wire types and tolerant normalizers, `RGS_ERRORS` / `RgsError`, `readRuntime` / `isArtubeLaunch` / `hubUrl`, `ArtubeRgsClient`, `MockRgs`, `loadNetwork` (the transport for this launch; the mock only in dev and demo builds) and `createNetwork` (its synchronous form, which ships the mock in every build). |
| `@artubeplate/core/math` | The artifact rules as code: `validateArtifact` (isomorphic, streaming), `parseManifest`, exact RTP, the zstd one-frame check, `loadArtifact` for the mock, `inferSlotConfig`. |
| `@artubeplate/core/rules` | The `artubeplate/slot@1` schema (`parseSlotConfig`), `buildSlotRules` (paytable, specials, paylines or ways, per-mode sections, RTP grid, the Controls from `RulesExtras`, the disclaimer by `language`), `rulesGaps` (what Artube's TRC asks of the rules and is missing, with the row), `disclaimerFor(language)` / `ARTUBE_DISCLAIMERS`, `buildIntroSlides` (intro cards from the config and the modes), `symbolTile`. |
| `@artubeplate/core/scenes` | Scenes and transitions for pixi v8: `SceneDirector` (persistent backdrop and foreground layers), `SceneContainer` (a scene that is a pixi Container, laid out in a design frame), `SmartContainer` (per-orientation layout data in design units, `pinChildAt`, a `SmartViewport` such as `hudPlayArea(host)`, the screen above the HUD bar that follows the bar by itself; `measureHudPlayArea` measures it once; `measureHudKeepOut` / `clearOfHud` / `slideClearOf` / `pinClearOfHud` keep a logo, a board and a side column clear of the HUD's controls), `slamReels` (a slam-stop that waits for a reel still pushing off, so it never jumps), transitions `cut`, `dim`, `shader` (dissolve, wipe, iris, burst, halftone, peel, pixelate, fade, or your own GLSL) and `morph` (keep the background, swap objects on timelines), the timeline helpers `popIn` / `dropIn` / `fadeIn` / `fadeOut` / `scaleIn`, `IntroScene`, and `stickerSlap` (a snapshot of any container presses onto the scene like a bowed sticker; `StickerQuad` is the sheet with movable corners and a `bow`). See [docs/SCENES.md](../../docs/SCENES.md). |
| `@artubeplate/core/ui` | In-canvas UI that looks finished out of the box: `configureTypography` + text roles (`label`, `textStyle`: white, outlined, readable), `ensureFonts`, `WinBox` (count-up), `WinAnnouncer` (BIG → MEGA → EPIC WIN, counted up, text or art titles, FX hooks), `lineWinLabel`, `BigWinBanner`, `drawPanel`, `drawBackdrop`. See [docs/SCENES.md](../../docs/SCENES.md#type-and-win-ui-artubeplatecoreui). |
| `@artubeplate/core/fx` | Cartoon effects: `Blitter` (sprites burst out of a point and streak into a counter, calling back on every arrival) and `CartoonFx` (GPU particle bursts on pylinka: sparkle, shard, puff, confetti, glow; pooled emitters, presets as data, your art or the drawn defaults). `CartoonFx.create()` loads `@pylinka/core` and `@pylinka/graph` when called, so they are needed only by games that use it. `StickerBakery` bakes the sticker look (an ink line hugging the shape, a white border around it, measured against the piece) onto flat art at load, so every piece and anything drawn in code share one line weight; `ink: 0` gives a white edge alone, `wobble` a hand-cut border that swells and thins along the outline, `shadow` a soft halo baked under the whole sticker. `LineShow` draws a line slot's win lines, white and simple: the round's overview (every line at once, every winning symbol woken) and the idle cycle's snake (a thick head tapering to a thin tail racing the zigzag into the last symbol, with an optional thin trail), every fade a group fade through one `AlphaFilter`, so crossing lines and joins never show while they fade; `SilhouetteMask` keeps those lines behind the winning symbols, holes included (a Q's counter), by masking the line layer with the symbols' hole-filled silhouettes re-posed every frame; `silhouetteOf` makes such a silhouette for any texture. See [docs/SCENES.md](../../docs/SCENES.md#effects-artubeplatecorefx). |
| `@artubeplate/core/motion` | The kit's tweener (`tweens.to/from/fromTo/set/timeline/delayedCall`, on a `clock` the stage's ticker drives) and the studio motion style as data and code (pixi v8): `motion.rig` wraps a piece in a `root` for layout and `move` / `body` layers for motion; `motion.play(rig, name, { variant, dir, speed, on })` plays a primitive from the spec (`appear`, `popIn`, `land`, `slam`, `exit`, `wow` S/M/L, `pulse`, `float`, `tease`, `shake`, `hop`, `roll`, `tumble`, `turn`, `swap`, `flip`); `motion.fly` / `motion.count` / `motion.cascade` / `motion.prism` for groups, counters and cubes; `motion.skip` / `motion.stop`; `motion.settled(animation)` (a promise that also settles when the animation is cut short, for cleanup after it); `motion.seconds` / `motion.ease` for the tokens; and `motion.spec`, the playbook's `motion-style.json`. See [Motion](#motion). |
| `@artubeplate/core/audio` | `GameAudio` / `createGameAudio`: the slot mix on zvuk (below). Loaded lazily by the core when a game passes `audio`. |
| `@artubeplate/core/assets` | The game side of the asset pipeline: `loadAssets` (the manifest's texture bundles through Pixi's Assets, with progress), `imageUrl` (an image's webp for an `<img>`: a HUD card, the rules window), `soundsFromManifest` (its audio as zvuk entries: folder = bus, `.N` = variants, music stems), `textureManifest`, `loadBakedText` (the baked localized text of the session's language, by a fallback chain such as `ar-EG`, `ar`, `en`). |
| `@artubeplate/core/pixi` | `createStage`: the Pixi application the core makes for a game (pixi-silk's DPR-exact canvas), with the `hud`, `modal` and `overlay` layers above the game, `renderOnDemand`, `lowEnd`, `hold()` / `invalidate()`. A frame that throws is reported (`onFrameError`) and the next one still comes; `keepFramesComing(ticker)` does the same for a game's own application. The core calls it; a game reaches for it to run a piece outside `createArtubeGame`. |
| `@artubeplate/core/hud` | The Silk HUD: `mountSilkHud` (the bar painted with pixi-silk from the HTML bar's layout), its theme, `filter`, `painters` and `skins`, the `HudButtonSkin` contract, and `pressable` / `watchSignal` for canvas controls of your own on open-slot-ui's logic blocks. See [docs/SILK_HUD.md](../../docs/SILK_HUD.md). |
| `@artubeplate/core/menu` | The canvas menu: `createSilkMenu` (sections as data, rich text in any direction, scrolling), `freezeGame` (the game as a still picture behind a modal), `mountSilkMenu` (bound to the HUD's logic). See [docs/MENU.md](../../docs/MENU.md). |
| `@artubeplate/core/spine` | `SpineButton` (states, modes, transitions on a pixi-marrow skeleton), `spineButtonSkin` (the same button as a HUD skin), `loadSpine`. pixi-marrow is needed only by games that use it. See [docs/SPINE.md](../../docs/SPINE.md). |
| `@artubeplate/core/silk` | pixi-silk looks for the kit's own pieces: `silkCardBack` and `silkTicket` for the intro cards. Also `prebakeGlyphs` (bake text glyphs under the loader, see [docs/FONTS.md](../../docs/FONTS.md)) and `guardSilkGlyphs`. |
| `@artubeplate/core/dev` | The dev tools on the mock RGS, headless: `buildCheats` (a catalogue of outcomes from the shipped math: win tiers with odds, the books' events, your own), `createDevTools` (`play(cheat)`, `arm(cheat)`, the scripted network trouble). `@artubeplate/core/dev/isles` shows them as pixi-silk isles (`mountDevIsles`: frame stats and cheats). The core mounts both on a mock launch. A build for Artube has no mock, no math and no cheats; it keeps only a small lazy chunk for the stats isle, which loads with `?stats=1`. |
| `@artubeplate/core/analyze` | The math analyzer as a library: `analyzeMath`, `renderReportHtml`, `emeans`. It reads a round as a sequence and reports feel per stage, chain and mechanic. The CLI's `math analyze` is the usual way in. See [docs/ANALYZER.md](../../docs/ANALYZER.md) and [docs/guides/FEEL.md](../../docs/guides/FEEL.md). |
| `@artubeplate/core/testing` | The round timeline and its TRC audit, cases picked from static math, `createScenario` to play whole rounds headless, the skip matrix; `MockRgs`, `InstantTicker`, `mockHud()`. See [docs/TESTING.md](../../docs/TESTING.md). |
| `@artubeplate/core/testing/playwright` | A Playwright `test` with a `game` driver that works on any UI, and the conformance suites (`conformance()`). |
| `@artubeplate/core/vite` | `artubeplate()`: serves `math/` to the mock during `vite dev` and validates it on start; proxies `/api/rgs` to `$ARTUBE_HOST`; runs the asset pipeline over `raw-assets/` (AssetPack: spritesheets, @0.5x, webp + avif and no png or jpg, webm + mp3, content-hashed names) and serves its manifest as `import assets from 'artubeplate:assets'`. `@assetpack/core` is needed only when the folder exists. With a `silk.config.json` it also compiles baked localized text (`@pixi-silk/compiler`) into hashed `.silk` bundles and atlas pages, listed as `assets.silk`. `studioSplash(look)`: writes the studio loading screen into index.html so it is on screen from the first paint. |
| `@artubeplate/core/node` | `validateDir`, `loadArtifactDir`, `writeArtifact`, `convertStake`, `packDir`, `ensureConfig`: the Node half of the math tooling. |

## Sound

Pass `audio: { sounds, bgm }` to `createArtubeGame` and the core builds the mix on
[zvuk](https://www.npmjs.com/package/@schmooky/zvuk):

```
master (headroom −3 dB → limiter at −1 dBFS)
├── MUSIC group (the HUD's MUSIC row) → music, ambience           each: compressor → ducker
└── EFFECTS group (the SOUND row) → reels, symbols, anticipation, wins, voiceover, ui, reverb
                                                                  each: compressor, 8-voice cap
```

- A compressor tuned per bus (`BUS_COMPRESSION`: gentle on music, punchy on reels and wins) and a
  limiter on the master, out of the box. `compression: { wins: { ratio: 6 }, ui: false }` tunes a
  bus, `compression: false` / `limiter: false` turn them off.
- The music ducks under `wins` (`duckMusicFrom`, `duckAmount`); every one-shot is loudness
  normalized on load; effects buses cap at 8 voices; everything is suspended while the tab is
  hidden (`pauseWhenHidden`).
- Sounds: one file or a codec ladder (`['x.webm', 'x.mp3']`), `kind: 'variants'` (a different take
  on every play, shuffle-bag by default), or `kind: 'music'` (intro → loop → outro, or a plain loop
  with a seamless crossfade).
- `audio.play(name, { volume, pitch })` (jitter with `{ base, jitter }`; an unknown name warns once
  and never throws), `audio.loop(name)` → `{ stop }`, `audio.music(name)` (crossfades from the
  playing track), `audio.stopMusic({ outro: true })`, `audio.ambience(name)` (a bed under the
  music, never crossfaded).
- The HUD's SOUND / MUSIC rows and mute drive the groups (the HUD saves them); `inputSounds` clicks
  the HUD's buttons (`betUp` / `betDown` tell the bet's direction, `skip` sounds once for every
  slam, by the spin button, the spacebar or a tap); `bgm` and the `ambience` beds start on the
  first tap.

With the asset pipeline, `soundsFromManifest(assets)` writes `sounds` for you from
`raw-assets/audio{m}/<bus>/…`.

## Motion

`@artubeplate/core/motion` plays the Lowres Labs studio motion on pixi v8. The numbers
come from one JSON (`motion.spec`, the playbook's `motion-style.json`): a frame scale (5, 8, 13, 21,
34, 55, 89 frames at 60 fps), six eases by intent (out, in, glide, pop, wobble, linear) and every
primitive as steps: appear, popIn, land, slam, exit, wow (S, M, L), pulse, float, tease, shake, hop,
roll, tumble, turn, swap, flip, fly, count, cascade. `motion.rig(sprite)` wraps a piece in three
layers: `root` (layout's: pin it), `move` (x, y, angle, alpha) and `body` (scale, squash). Steps
marked `scaled` follow the turbo clock; contacts and accents keep their frames. Every play can
`skip()` to its end pose, and the contacts call back on their frame (`impact`, `pop`, `swap`,
`advance`, `arrive`) for sounds. `motion.seconds('quick')` and `motion.ease('pop')` hand the tokens
to a tween of your own.

```ts
import { motion } from '@artubeplate/core/motion';

motion.speed = () => ctx.turbo.speed;                 // 1, 0.4 or 0.12
const coin = motion.rig(Sprite.from('coin-cyan'));
scene.pinChildAt(coin.root, PINS.coin);                // layout owns root
await motion.play(coin, 'land', { on: { impact: () => sfx.play('coin-land') } });
motion.play(coin, 'wow', { variant: 'M' });
```

### The tweener

Every animation in the kit (scenes, transitions, announcers, the studio motion) runs on a tweener
the kit owns, and a game uses the same one:

```ts
import { tweens } from '@artubeplate/core/motion';

tweens.to(sprite, { alpha: 0, duration: 0.3, ease: 'power2.in' });
const tl = tweens.timeline({ paused: true });
tl.fromTo(card.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(1.7)' })
  .to(card, { y: 120, duration: 0.2 }, '<0.1')
  .call(() => sfx.play('card'));
await tl.play();
```

- `tweens.to`, `from`, `fromTo`, `set`, `timeline`, `delayedCall`, `killTweensOf`, `getTweensOf`,
  `isTweening`. A timeline places its children by seconds, a label, `'<'`, `'>'`, `'+=n'` or
  `'-=n'`, and has `to`, `from`, `fromTo`, `set`, `call`, `add` and `addLabel`.
- Settings: `duration` (0.5), `delay`, `ease` (`power1.out`), `repeat`, `repeatDelay`, `yoyo`,
  `stagger`, `paused`, `immediateRender`, `overwrite: true`, `onStart`, `onUpdate`, `onComplete`,
  `onInterrupt`. Every other key is a number property of the target, or `'+=n'` / `'-=n'`.
- Eases by name: `none`, `power1` to `power4`, `sine`, `expo`, `circ`, `back`, `elastic`, `bounce`
  with `.in`, `.out`, `.inOut`, `steps(n)`, or your own function.
- An animation can `pause()`, `resume()`, `play(from)`, `kill()`, be moved with `time()`,
  `progress()`, `totalProgress()`, sped up with `timeScale()`, and awaited. A killed animation
  never settles its promise unless it is then moved to its end by hand (`progress(1)`): give it
  an `onInterrupt` if something waits on it.
- A setting it does not take, a property that is not a number or an ease it cannot read throws
  when the tween is made. A callback that throws, or a target that can no longer be written (a
  destroyed sprite), stops its own tween and is reported; the frame and the other tweens go on.

Tweens move on a `clock`, not on wall time. The stage the core makes drives the clock from its
ticker, so tweens, reels and the frame that draws them share one beat; without a stage the clock
runs on animation frames while it has something to play, and where there are none (Node) on a
16 ms timer, so an awaited tween always ends. A frame that comes more than half a second late (a
hidden tab) counts as one 33 ms frame. A test moves it by hand, or lets every frame play with no
wait between them:

```ts
import { clock } from '@artubeplate/core/motion';
import { fastClock } from '@artubeplate/core/testing';

const release = clock.drive(null);   // nothing ticks it but the test
clock.tick(300);                     // exactly 300 ms pass
release();                           // back to whatever drove it before

const stop = fastClock();            // 60 frames a second of clock time, as fast as the machine plays them
await scene.playBigWin();            // 4 s of animation, a few milliseconds of test
stop();
```

Before 4.0 the kit animated with GSAP, which a game had to install. The calls, the settings, the
ease names and the timing are the same, so moving a game over is a change of import:
`gsap.to(...)` becomes `tweens.to(...)`, `gsap.core.Timeline` becomes `Timeline`. What the
tweener leaves out is listed at the top of `motion/tween.ts` (plugins, keyframes, function
values, playing in reverse, timeline positions below 0), with the few places where it departs
from GSAP on purpose; a game that needs what is left out can keep GSAP for its own animations.

## Real RGS or mock

| Launch | Transport |
|---|---|
| `?sessionId=…&gameId=…&lng=…` (an operator launch) | The real hub at `/api/rgs/slot?sessionId=…&game=<gameId>`, relative to the page (Artube's address since 2026-11-09; the old `/api-rgs/api/slot` does not work on every domain Artube serves games from); `lng` picks the language. |
| No `sessionId`, or `?mock=1` | `MockRgs`, drawing from the math the Vite plugin serves. |

The mock takes URL knobs (`?balance=`, `?currency=demo`, `?frc=10`, `?maxWin=`, `?seed=`,
`?latency=`, `?mockError=503`, `?force=buyfs:12`, `?mockBoot=session-over|offline|flaky` for the first
connection) and a scripting API (`forceRow`, `failNext`,
`simulateReconnect`, `simulateOutage`, `closeSession`, `replaceConnection`, `rowsWhere`…). See
[docs/ARTUBE_RGS.md](../../docs/ARTUBE_RGS.md#the-local-mock).

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { artubePartnerLoader } from '@artube/loader';
import { artubeplate } from '@artubeplate/core/vite';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [artubePartnerLoader(), artubeplate()],
}));
```

`artubeplate({ mathDir, validate, demoBuild, rgsHost })`: `mathDir` defaults to `$ARTUBEPLATE_MATH`, then
`math`. `rgsHost` (default `$ARTUBE_HOST`) proxies `/api/rgs`, HTTP and WebSocket, to a real Artube
environment during `vite dev`, so `http://localhost:8080/?sessionId=…&gameId=…` (Artube Hub's Play on Localhost) plays a real session. `demoBuild: true` copies the math into the build for a mock-only demo site. Never upload
that build to Artube. The plugin also decides whether the mock may run: in `vite dev` and a demo
build it may; a plain build never runs it, so a deployed game opened without a session shows
"No game session" instead of looking for math.

### Images: webp and avif, nothing else

Every png and jpg in `raw-assets/` is a source. The pipeline writes each one as **webp and avif**
(at @1x and @0.5x, spritesheets included) and ships no png or jpg. Pixi loads avif where the
browser decodes it and webp everywhere else; the DOM takes the webp:

```ts
import assets from 'artubeplate:assets';
import { imageUrl } from '@artubeplate/core/assets';

const card = imageUrl(assets, 'card-buy');   // 'assets/game/ui/card-buy-<hash>.webp', for an <img>
```

Each texture is written at @1x and @0.5x, and `loadAssets` takes the size the device needs: the
smallest one that fills its screen at its pixel ratio (capped at the renderer's 2x), measured against
the 2560×1440 our backgrounds are drawn for. A phone and a small desktop load @0.5x, less than half
the bytes; a full HD monitor and anything denser load @1x. `loadAssets(assets, { reference, resolution })`
changes the rule for a game whose art is drawn for another screen.

Ours are webp at quality 90 with its alpha untouched and avif at quality 80 in 4:4:4. A game changes
them per format with sharp's options, drops one, or asks for png / jpg as well (written in full
colour, never a palette) for a host that needs them:

```ts
artubeplate({ assets: { images: { avif: { quality: 70 }, png: true } } })
```

## The `artubeplate` CLI

```bash
artubeplate math validate <dir> [--json] [--no-books-check]   # every Hub rule; exit 1 on failure
artubeplate math stats <dir>                                   # the same report, never fails
artubeplate math from-stake <publish_files> --out <dir> [--type m=Purchase] [--volatility High]
                                                               # [--config f.json] [--equalize flatten|replicate]
artubeplate math pack <dir> --out <dir>                        # compress and re-frame a hand-made set
artubeplate math config <dir> [--force] [--title <name>]       # infer a starter settings.config
artubeplate math analyze <dir> [--mode m]... [--out dir] [--baseline dir] [--fail-on error|warn]
                                                               # what a player feels: report.html + report.json
```

The report shows, per mode: price, declared vs computed RTP (exact), rows, distinct multipliers,
hit rate, max win and its odds, and the tail. The rules are listed in
[docs/MATH_CONTRACT.md](../../docs/MATH_CONTRACT.md).

## Testing a game headless

```ts
import { MockRgs, InstantTicker, mockHud } from '@artubeplate/core/testing';
import { loadArtifactDir } from '@artubeplate/core/node';

const rgs = new MockRgs({ math: await loadArtifactDir('math'), seed: 1, latency: 0 });
await rgs.connect();
const session = await rgs.session();
rgs.forceRow('base', 12); // the next base round lands on book row 12
const round = await rgs.spin({ gameMode: 'base', betIndex: session.sessionSettings.defaultBetIndex });
rgs.failNext(503); // the spin after that is refused with errorId 503
```

`mockHud()` records every HUD call and answers notices from a queue, and `InstantTicker` makes
waits free, so a test can drive the FSM through complete rounds without a browser (the core's own
`tests/engine.test.ts` does exactly this).

## License

MIT © Dmitry Vasiliev
