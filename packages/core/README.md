# @artubeplate/core

The game core for the Artube RGS. A game supplies a config, a pure `interpretBook`, a scene and
its Present phase. The core does the loader, the SignalR connection, `session`, the HUD, the round
loop, free rounds, max win, reconnects, errors, autoplay, turbo, buy features, audio and
gamification.

```ts
import { createArtubeGame } from '@artubeplate/core';

const game = createArtubeGame<MyModel, MyScene, MyBook>({
  config: {
    title: 'My Slot',
    gameServerId: import.meta.env.VITE_GAME_SERVER_ID, // fallback for the hub's `game`; launches carry ?gameId=
    modes: { buyfs: { name: 'Free Spins', description: 'Buy 10 free spins.' } },
    maxWinX: 5000,
    fromSession: (session) => ({ /* config derived from session.gameSettings.config */ }),
  },
  interpretBook: (payload, info) => parseBook(payload, info), // pure: book → your model
  mountView: async (host, ctx) => new MyScene(ctx.app!, ctx),  // your scene, on the core's Pixi app
  phases: [myPresentPhase],                                   // Idle, Spin and Settle are provided
  audio: { sounds: [{ name: 'bgm', kind: 'music', loop: bgmUrl }], bgm: 'bgm' },
  hudHost: document.getElementById('hud')!,
  sceneHost: document.getElementById('scene')!,
});

await game.start();
```

`npm create artubeplate@latest` sets a whole game up
([create-artubeplate](../create-artubeplate/README.md)). Docs:
[artubeplate.schmooky.dev/docs](https://artubeplate.schmooky.dev/docs/). Storybook:
[artubeplate.schmooky.dev/storybook](https://artubeplate.schmooky.dev/storybook/).

## Install

```bash
npm i @artubeplate/core @open-slot-ui/core @open-slot-ui/dom @artube/loader @schmooky/zvuk
npm i pixi.js pixi-silk   # the core's stage, the painted bar, /scenes, /ui, /fx and /motion
```

The CLI needs Node ≥ 22.15 (`node:zlib` zstd).

## Options of `createArtubeGame`

All optional.

| Option | Default | What it does |
|---|---|---|
| `font` | | One family for the bar, the menu and canvas text ([FONTS.md](../../docs/FONTS.md)). |
| `dir` | `'auto'` | `'ltr'`, `'rtl'` or `'auto'`: the bar mirrors for Arabic, Hebrew, Persian, Urdu. |
| `pixi` | on | `{ renderOnDemand, maxResolution, renderer, canvasFps }`, or `false` for no Pixi application of the core's. It starts on WebGL2, WebGL1 or Canvas 2D ([RENDERERS.md](../../docs/RENDERERS.md)). |
| `paint` | `'silk'` | `'silk'`, `'dom'` or `{ theme, filter, painters, skins }`: how the bar is painted ([SILK_HUD.md](../../docs/SILK_HUD.md)). |
| `bar` | `'stock'` | `'own'`: the game lays out its own bar ([LAYOUT.md](../../docs/LAYOUT.md)). |
| `menu` | `'silk'` | `'silk'`, `'dom'` or `{ theme, sections, freeze }` ([MENU.md](../../docs/MENU.md)). |
| `orientation`, `portrait` | | `'portrait'` makes the game upright only ([PORTRAIT.md](../../docs/PORTRAIT.md)). |
| `loader` | | `{ artube, studio }`: the loading screens before the intro ([LOADER.md](../../docs/LOADER.md)). |
| `gamification` | on | `{ env, position }` or `false`. |
| `artube` | | `{ negotiate, answer }`: the connection to the hub. |
| `dev` | on | `{ tiers, events, custom, isles }` or `false`: cheats and isles on the mock RGS. |
| `hudOptions` | | Passed to open-slot-ui's `mountDomHud`. |

## What `start()` does

1. Shows the Artube loader and drives its progress, then your own screen if the game has one
   (`loader.studio`).
2. Connects: the real hub when the launch URL carries a `sessionId`, otherwise the mock RGS on
   your `math/` folder.
3. Calls `session` and builds the HUD from it: currency (`null` is demo), the bet ladder from
   `allowedBets`, one card per `BuyFeature` / `LuckyBet` mode with its price, RTPs for the rules.
4. Calls your `mountView`. Its return value is `ctx.view` in the phases.
5. Goes idle, then offers a round the player did not see (after a reload) and the operator's
   free rounds campaign.

## The round

`Idle → Spin → Present → Settle`. The core ships Idle, Spin and Settle.

| Phase | What it does |
|---|---|
| Spin | Sends `spin { gameMode, betIndex }` (`betIndex: null` in free rounds), debits the price on screen, and calls your view's `onSpinStart()` so the reels move before the answer. A refused spin restores the balance and shows the error. An unknown outcome is not retried: the core reconnects and replaces state from `session`. |
| Present | Yours. `ctx.round` holds the platform's money (`bet`, `stake`, `totalWin`, `multiplier`, `maxWinReached`, `freeRound`) and your model in `ctx.round.data`. |
| Settle | Lands the server's balance and win, reports the round to the HUD (autoplay limits, net position), enforces `minRoundMs`, and shows the blocking max win modal when the platform capped the win. |

Write Present as steps. One press of STOP or the spacebar ends the step in play, and the next one
plays at its own pace ([STEPS.md](../../docs/STEPS.md)):

```ts
await ctx.step('reels', () => scene.land(board));
```

| `ctx.turbo` | Use |
|---|---|
| `delay(ms)` | Animation timing. Turbo shortens it and a slam stop resolves it. |
| `beat(ms, floorMs)` | The same delay with a floor of real time, for what must be read at any pace. |
| `feature(true)`, `feature(false)` | Call at the start and the end of a bonus. The bonus takes the BONUS GAME turbo switch, the core ignores slams in it (unless `bonusSkip`), and a slam of the spin that landed the bonus is cleared. An autoplay run set to stop on a special feature win ends here. |
| `spin()` | Call at the start of every free spin or respin. A speed the player switched during the last one counts from there. |

A view may implement `ViewHooks`: `onSpinStart()`, `onSpinAbort()`, `slamStop()` and
`whenPlayable()`. With `whenPlayable()` the core keeps the HUD transparent and inert, and holds the
first idle and the free rounds offer until it resolves. An intro screen uses this.

## `GameConfig`

| Field | What it is |
|---|---|
| `title`, `version` | The game's name and version. |
| `gameServerId` | A fallback for the hub's `game` parameter. An Artube launch URL carries it as `?gameId=`, which wins. |
| `modes` | Card copy per mode id: `name`, `description`, `image`, `volatility`, `confirm`. |
| `buyOrder` | `'session'` (default) keeps the session's order. `'price'` lists the cards cheapest first by `priceMultiplier`. |
| `rules` | The INFO window: an open-slot-ui `MenuSpec`, blocks, or `(session, kit) => ...`. Leave it out and the core writes the rules from the session and the math's `settings.config` (`buildSlotRules`). `kit.price(modeId)` is what one round of a mode costs, `kit.money(x)` is x × the default bet in the session's currency. Rules you give are shown as given and not checked. |
| `maxWinX` | The math's cap as × bet, for the rules. The header shows MAX WIN only with `hud.features.maxWin: true`. |
| `freeSpins` | `{ count, retrigger }` or `false`, for the rules audit. |
| `autoplay` | `{ lossLimits, winLimits, requireLimits, stopOnAnyWin }` in × bet. |
| `turboSpeeds`, `autoplayGapMs`, `minRoundMs` | Timing. |
| `barButtons` | The bar's SOUND and TURBO buttons. On by default. `{ sound: false }` or `{ turbo: false }` removes one, `false` both. The rules stop describing a removed button. |
| `bonusSkip` | Lets the player skip inside a bonus (Space, the spin button's STOP, a tap on the game). Default `false`. |
| `featureCounter` | The counter beside TOTAL WIN in a feature. `{ label: 'Respins', lives: 3 }` shows RESPINS with three pips, lit up to `hud.setFreeSpins(n)`. Default: FREE SPINS and a number. |
| `languages`, `messages`, `loadMessages` | The languages the game has and its words ([LANGUAGES.md](../../docs/LANGUAGES.md)). |
| `jurisdiction`, `hud`, `spec` | Passed to open-slot-ui. |
| `fromSession(session, kit)` | Derives any of the above from the session, for example from the math's `settings.config`. Merged over the static config. |

## What the core handles for Artube's TRC

The rule by rule mapping, with free rounds, recovery, demo sessions and session errors, is in
[ARTUBE_RGS.md](../../docs/ARTUBE_RGS.md). The rest:

| Area | What the core does |
|---|---|
| Launch | Reads `sessionId`, `gameId` and `lng` from the URL. A build for Artube opened without a session says "No game session". The mock, the math loader and fzstd are not in that build (`tests/treeshake.test.ts`). |
| Stake | Sent as a bet index. An unaffordable spin is blocked before any request with "Insufficient funds", after the wallet's balance is read again. |
| Money on screen | BALANCE, WIN, TOTAL WIN and every amount formatted with `ctx.hud.format` read at the currency's minimal unit, rounded down: 1449.987 KRW reads ₩1,449, 12.3459 KWD reads KD12.345. The core keeps money exact (`exactMoney`). |
| The wallet between rounds | Besides `NotifyBalanceChanged`, the core reads `balance` when the game comes back into view and every 30 s while idle. |
| Autoplay | A tap on a number of rounds starts the run. It ends at its count, at the loss limit, on a single win at the win limit, on any win with STOP ON ANY WIN, at `ctx.turbo.feature(true)` with STOP ON SPECIAL FEATURE WIN, when the next round costs more than the balance, on a notice, and when the session ends. The autoplay button ends it. The spin button and the spacebar skip a step of the round in play. `tests/autoplay.test.ts` covers each. |
| Connecting | The hub connection is a WebSocket opened directly, with no negotiate request. `artube: { negotiate: true }` brings SignalR's negotiated transports back. A first connection that fails is tried 5 times over about 4 s behind the loader, then the dialog says "No connection" with RELOAD. |
| A lost connection | Autoplay stops and a blocking spinner covers the game while SignalR makes its 5 attempts (0, 0.5, 1, 2 and 4 s). Then "Connection lost" with RELOAD shows, and the client keeps trying in the background (2 s, 5 s, 10 s, 15 s, then every 30 s, and at once on the browser's `online` event). When the connection is back, `session` replaces the state and the game plays on. |
| A spin with no answer | At 5 s "Waiting for the server" shows. At 20 s the client gives the spin up as unknown, reconnects and reads `session`. The spin is not sent again. `artube: { answer: { slowMs, timeoutMs } }` changes the waits. |
| Settings | Sound, music, the mute, TURBO / SUPER TURBO and spacebar survive a reload, per game. |
| Rules | A game that gives no `rules` gets the paytable, an example in money, modes and prices, RTP, maximum multiplier, free spins trigger, the controls that are switched on and the malfunction disclaimer, in the session's language when the game has `messages` for it and in English otherwise. |

When a spin fails (`tests/spin-answers.test.ts`):

| The server | The player sees | The stake |
|---|---|---|
| 503 insufficient funds | the HUD's Insufficient funds | back, the wallet is read again |
| 502 invalid bet | Bet unavailable | back, `session` is read again |
| 601 unknown mode | Mode unavailable | back, `session` is read again |
| 622 buy unavailable | Feature buy unavailable | back |
| 429 rate limited, after the client's 3 retries | Slow down | back |
| 500 server error | Something went wrong, once `session` is read again | as `session` says |
| 501 / 507 session over | Session ended, RELOAD | back |
| 600 game settings | Game unavailable, RELOAD | back |
| the connection drops | Reconnecting (spinner), then Connection lost with RELOAD | as `session` says, the round offered |
| no answer | Waiting for the server at 5 s, Reconnecting at 20 s | as `session` says, the round offered |

`MockRgs.simulateOutage(ms, { at, lost, giveUpAfter })`, `simulateNoAnswer({ played })` and
`simulateSlowAnswer(ms)` reproduce these in `vite dev`.

The game keeps: rules it writes itself, the three thumbnails (301×180 and 400×535 with their PSD,
56×56 PNG, rendered and checked by `tools/thumbnails/`), and its art and sound.

## The game handle

```ts
game.inspect();          // { phase, balance, bet, betIndex, lastWin, currency, spinning, freeRounds, ... }
game.requestSpin();      // spin as the spin button does (idle only)
game.requestBuy('buyfs');
game.network;            // the transport; the MockRgs instance in local dev
game.hud;                // the mounted open-slot-ui DomHud
game.stage;              // the core's Pixi stage: { app, hud, modal, overlay, hold(), invalidate() }
game.silkHud;            // the bar on the canvas: snapshot(), setTheme(), setSkin('spin', skin)
game.silkMenu;           // the canvas menu
game.portrait;           // the portrait frame, null without orientation: 'portrait'
game.dev;                // mock only: await game.dev.play('base:win:max'), game.dev.network
game.isles;              // mock only: the stats and cheats isles
game.dispose();
```

## Keeping clear of the HUD

On a phone held sideways the HUD's controls stand over the play area: the SPIN lane at the right
edge, the menu button and the buy button at the left. `hudPlayArea(host)` is a viewport of the
screen above the bar. `measureHudKeepOut(host)` gives the boxes of the controls, and `clearOfHud`,
`pinClearOfHud`, `slideClearOf` and `shrinkClearOf` move or shrink a logo, a pin or a board out of
them. All are in `@artubeplate/core/scenes`.

## Subpaths

| Import | Contents |
|---|---|
| `@artubeplate/core` | `createArtubeGame`, the engine (FSM, phases, turbo, beats), stores, currency, the skin CSS, and everything in `/rgs`. |
| `/rgs` | Wire types and normalizers, `RGS_ERRORS` / `RgsError`, `readRuntime` / `isArtubeLaunch` / `hubUrl`, `ArtubeRgsClient`, `MockRgs`, `loadNetwork` (the transport for this launch, the mock only in dev and demo builds) and `createNetwork` (synchronous, ships the mock in every build). |
| `/math` | The artifact rules as code: `validateArtifact` (streaming), `parseManifest`, exact RTP, the zstd one frame check, `loadArtifact` for the mock, `inferSlotConfig`. [MATH_CONTRACT.md](../../docs/MATH_CONTRACT.md) |
| `/rules` | The `artubeplate/slot@1` schema (`parseSlotConfig`), `buildSlotRules`, `rulesGaps`, `disclaimerFor(language)` / `ARTUBE_DISCLAIMERS`, `buildIntroSlides`, `symbolTile`. |
| `/scenes` | `SceneDirector`, `SceneContainer`, `SmartContainer`, `SmartViewport`, the HUD helpers above, `slamReels`, the transitions `cut`, `dim`, `shader` and `morph`, the timeline helpers `popIn` / `dropIn` / `fadeIn` / `fadeOut` / `scaleIn`, `IntroScene`, `stickerSlap`, the safe area. [SCENES.md](../../docs/SCENES.md) |
| `/ui` | Canvas UI: `configureTypography` and text roles (`label`, `textStyle`), `ensureFonts`, `WinBox`, `WinAnnouncer`, `lineWinLabel`, `BigWinBanner`, `drawPanel`, `drawBackdrop`. [SCENES.md](../../docs/SCENES.md#type-and-win-ui-artubeplatecoreui) |
| `/fx` | `Blitter` (sprites fly from a point into a counter), `CartoonFx` (GPU particle bursts on pylinka, which loads only when `CartoonFx.create()` is called), `StickerBakery`, `LineShow` (a line slot's win lines), `SilhouetteMask`, `silhouetteOf`. [SCENES.md](../../docs/SCENES.md#effects-artubeplatecorefx) |
| `/motion` | The tweener (`tweens`, `Timeline`, `clock`) and the studio motion (`motion`). See [Motion](#motion). |
| `/audio` | `GameAudio` / `createGameAudio`. Loaded by the core when a game passes `audio`. |
| `/assets` | `loadAssets`, `imageUrl`, `soundsFromManifest`, `textureManifest`, `loadBakedText`. [ASSETS.md](../../docs/ASSETS.md) |
| `/pixi` | `createStage`: the Pixi application the core makes, with the `hud`, `modal` and `overlay` layers, `renderOnDemand`, `lowEnd`, `hold()` / `invalidate()`. A frame that throws is reported (`onFrameError`) and the next one still comes. `keepFramesComing(ticker)` does the same for a game's own application. |
| `/hud` | `mountSilkHud`, its theme, `filter`, `painters` and `skins`, the `HudButtonSkin` contract, `pressable` / `watchSignal`, the blocks and `BlockLayout`. [SILK_HUD.md](../../docs/SILK_HUD.md), [LAYOUT.md](../../docs/LAYOUT.md) |
| `/menu` | `createSilkMenu`, `freezeGame`, `mountSilkMenu`. [MENU.md](../../docs/MENU.md) |
| `/spine` | `SpineButton`, `spineButtonSkin`, `loadSpine`. pixi-marrow is needed only by games that use it. [SPINE.md](../../docs/SPINE.md) |
| `/silk` | `silkCardBack` and `silkTicket` for the intro cards, `prebakeGlyphs` ([FONTS.md](../../docs/FONTS.md)), `guardSilkGlyphs`. |
| `/dev`, `/dev/isles` | `buildCheats`, `createDevTools` (`play(cheat)`, `arm(cheat)`, scripted network trouble), `mountDevIsles` (frame stats and cheats). The core mounts both on a mock launch. A build for Artube keeps only a lazy chunk for the stats isle, which loads with `?stats=1`. |
| `/analyze` | `analyzeMath`, `renderReportHtml`, `emeans`. The CLI's `math analyze` is the usual way in. [ANALYZER.md](../../docs/ANALYZER.md), [FEEL.md](../../docs/guides/FEEL.md) |
| `/testing`, `/testing/playwright` | The round timeline and its TRC audit, `createScenario`, `MockRgs`, `InstantTicker`, `mockHud()`, a Playwright `test` with a `game` driver and `conformance()`. [TESTING.md](../../docs/TESTING.md) |
| `/vite` | `artubeplate()` and `studioSplash(look)`. See [Real RGS or mock](#real-rgs-or-mock). |
| `/node` | `validateDir`, `loadArtifactDir`, `writeArtifact`, `convertStake`, `packDir`, `ensureConfig`. |

## Sound

Pass `audio: { sounds, bgm }` to `createArtubeGame`. The core builds the mix on
[zvuk](https://www.npmjs.com/package/@schmooky/zvuk):

```
master (headroom −3 dB → limiter at −1 dBFS)
├── MUSIC group (the HUD's MUSIC row) → music, ambience           each: compressor → ducker
└── EFFECTS group (the SOUND row) → reels, symbols, anticipation, wins, voiceover, ui, reverb
                                                                  each: compressor, 8-voice cap
```

- Each bus has a compressor (`BUS_COMPRESSION`) and the master a limiter.
  `compression: { wins: { ratio: 6 }, ui: false }` tunes a bus. `compression: false` /
  `limiter: false` turn them off.
- The music ducks under `wins` (`duckMusicFrom`, `duckAmount`). Every one-shot is loudness
  normalized on load. Everything is suspended while the tab is hidden (`pauseWhenHidden`).
- A sound is one file or a codec ladder (`['x.webm', 'x.mp3']`), `kind: 'variants'` (a different
  take on every play), or `kind: 'music'` (intro, loop, outro, or a plain loop with a crossfade).
- `audio.play(name, { volume, pitch })`, `audio.loop(name)` (returns `{ stop }`),
  `audio.music(name)`, `audio.stopMusic({ outro: true })`, `audio.ambience(name)`. An unknown name
  warns once.
- The HUD's SOUND / MUSIC rows and mute drive the groups. `inputSounds` clicks the HUD's buttons.
  `bgm` and the `ambience` beds start on the first tap.

With the asset pipeline, `soundsFromManifest(assets)` writes `sounds` from
`raw-assets/audio{m}/<bus>/`.

## Motion

Every animation in the kit runs on the kit's own tweener, and a game uses the same one. There is
no GSAP in the kit.

```ts
import { tweens } from '@artubeplate/core/motion';

tweens.to(sprite, { alpha: 0, duration: 0.3, ease: 'power2.in' });
const tl = tweens.timeline({ paused: true });
tl.fromTo(card.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(1.7)' })
  .to(card, { y: 120, duration: 0.2 }, '<0.1')
  .call(() => sfx.play('card'));
await tl.play();
```

| Part | Detail |
|---|---|
| Calls | `tweens.to`, `from`, `fromTo`, `set`, `timeline`, `delayedCall`, `killTweensOf`, `getTweensOf`, `isTweening`. |
| A timeline | Places its children by seconds, a label, `'<'`, `'>'`, `'+=n'` or `'-=n'`. It has `to`, `from`, `fromTo`, `set`, `call`, `add` and `addLabel`. |
| Settings | `duration` (0.5), `delay`, `ease` (`power1.out`), `repeat`, `repeatDelay`, `yoyo`, `stagger`, `paused`, `immediateRender`, `overwrite: true`, `onStart`, `onUpdate`, `onComplete`, `onInterrupt`. Every other key is a number property of the target, or `'+=n'` / `'-=n'`. |
| Eases | `none`, `power1` to `power4`, `sine`, `expo`, `circ`, `back`, `elastic`, `bounce` with `.in`, `.out`, `.inOut`, `steps(n)`, or your own function. |
| An animation | `pause()`, `resume()`, `play(from)`, `kill()`, `time()`, `progress()`, `totalProgress()`, `timeScale()`, and it can be awaited. A killed animation does not settle its promise unless it is moved to its end by hand (`progress(1)`). Give it an `onInterrupt` if something waits on it. |
| Errors | A setting it does not take, a property that is not a number or an ease it cannot read throws when the tween is made. A callback that throws, or a destroyed target, stops its own tween and is reported. |

### What differs from GSAP

The calls, the settings, the ease names and the timing are GSAP's: `gsap.to(...)` becomes
`tweens.to(...)`, `gsap.core.Timeline` becomes `Timeline`. The full list is at the top of
`motion/tween.ts`.

Left out:

- Plugins and CSS.
- Keyframes.
- Function values.
- Playing in reverse. A move back in time shows the earlier pose and fires nothing.
- Timeline positions below 0.

Different on purpose (pinned in `tests/tween.test.ts`):

- A timeline that repeats starts every play clean. A frame or a `totalProgress(1)` that jumps over
  the end of a play plays each play it crosses, and the timeline completes.
- A timeline with no length that repeats completes too.
- A target killed out of a tween of several is no longer tweening, and one target of a stagger can
  be killed.

### The clock

Tweens move on a `clock`, not on wall time. The core's stage drives it from its ticker. Without a
stage it runs on animation frames, and in Node on a 16 ms timer. A frame that comes more than half
a second late (a hidden tab) counts as one 33 ms frame. A test moves it by hand:

```ts
import { clock } from '@artubeplate/core/motion';
import { fastClock } from '@artubeplate/core/testing';

const release = clock.drive(null);   // nothing ticks it but the test
clock.tick(300);                     // exactly 300 ms pass
release();                           // back to whatever drove it before

const stop = fastClock();            // 60 frames a second of clock time, as fast as the machine plays them
await scene.playBigWin();
stop();
```

### The studio motion

`motion` plays primitives from one JSON (`motion.spec`): a frame scale (5, 8, 13, 21, 34, 55, 89
frames at 60 fps), six eases by intent (out, in, glide, pop, wobble, linear) and every primitive
as steps.

```ts
import { motion } from '@artubeplate/core/motion';

motion.speed = () => ctx.turbo.speed;                 // 1, 0.4 or 0.12
const piece = motion.rig(Sprite.from('piece-cyan'));
scene.pinChildAt(piece.root, PINS.piece);              // layout owns root
await motion.play(piece, 'land', { on: { impact: () => sfx.play('piece-land') } });
motion.play(piece, 'wow', { variant: 'M' });
```

| Part | Detail |
|---|---|
| `motion.rig(sprite)` | Wraps a piece in three layers: `root` (layout's), `move` (x, y, angle, alpha) and `body` (scale, squash). |
| `motion.play(rig, name, { variant, dir, speed, on })` | Primitives: `appear`, `popIn`, `land`, `slam`, `exit`, `wow` (S, M, L), `pulse`, `float`, `tease`, `shake`, `hop`, `roll`, `tumble`, `turn`, `swap`, `flip`. |
| `motion.fly`, `motion.count`, `motion.cascade`, `motion.prism` | Groups, counters and cubes. |
| `motion.skip`, `motion.stop` | End a play at its end pose, or stop it. |
| `motion.settled(animation)` | A promise that also settles when the animation is cut short. |
| `motion.seconds('quick')`, `motion.ease('pop')` | The tokens, for a tween of your own. |
| `on` | Contacts call back on their frame: `impact`, `pop`, `swap`, `advance`, `arrive`. |

## Real RGS or mock

| Launch | Transport |
|---|---|
| `?sessionId=...&gameId=...&lng=...` (an operator launch) | The real hub at `/api/rgs/slot?sessionId=...&game=<gameId>`, relative to the page. `lng` picks the language. |
| No `sessionId`, or `?mock=1` | `MockRgs`, drawing from the math the Vite plugin serves. |

The mock's URL parameters and its scripting API are in
[ARTUBE_RGS.md](../../docs/ARTUBE_RGS.md#the-local-mock).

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

| `artubeplate()` option | Default | What it does |
|---|---|---|
| `mathDir` | `$ARTUBEPLATE_MATH`, then `math` | The math folder served to the mock in `vite dev` and validated on start. |
| `rgsHost` | `$ARTUBE_HOST` | Proxies `/api/rgs`, HTTP and WebSocket, to a real Artube environment in `vite dev`. `http://localhost:8080/?sessionId=...&gameId=...` (Artube Hub's Play on Localhost) then plays a real session. |
| `demoBuild` | `false` | Copies the math into the build for a demo site on the mock. Do not upload that build to Artube. |
| `assets` | | The asset pipeline over `raw-assets/`, served as `import assets from 'artubeplate:assets'` ([ASSETS.md](../../docs/ASSETS.md)). `@assetpack/core` is needed only when the folder exists. |

The mock runs in `vite dev` and in a demo build only.

### Images: webp and avif

Every png and jpg in `raw-assets/` is a source. The pipeline writes each one as webp and avif, at
@1x and @0.5x, and ships no png or jpg. `loadAssets` takes the size the device needs, and
`imageUrl(assets, 'card-buy')` gives the webp for an `<img>`. Formats, qualities and the size rule
are in [ASSETS.md](../../docs/ASSETS.md).

## The `artubeplate` CLI

```bash
artubeplate math validate <dir> [--json] [--no-books-check]   # every Hub rule; exit 1 on failure
artubeplate math stats <dir>                                   # the same report, does not fail
artubeplate math from-stake <publish_files> --out <dir> [--type m=Purchase] [--volatility High]
                                                               # [--config f.json] [--equalize flatten|replicate]
artubeplate math pack <dir> --out <dir>                        # compress and re-frame a hand-made set
artubeplate math config <dir> [--force] [--title <name>]       # infer a starter settings.config
artubeplate math analyze <dir> [--mode m]... [--out dir] [--baseline dir] [--fail-on error|warn]
                                                               # report.html + report.json
```

The rules are in [MATH_CONTRACT.md](../../docs/MATH_CONTRACT.md), the analyzer in
[ANALYZER.md](../../docs/ANALYZER.md).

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

`mockHud()` records every HUD call and answers notices from a queue. `InstantTicker` makes waits
free. The testing kit is in [TESTING.md](../../docs/TESTING.md).

## License

MIT © Dmitry Vasiliev
