# {{name}}

A slot game for the Artube RGS, built on
[`@artubeplate/core`](https://github.com/schmooky/artubeplate).

Docs: [artubeplate.schmooky.dev/docs](https://artubeplate.schmooky.dev/docs/). Storybook:
[artubeplate.schmooky.dev/storybook](https://artubeplate.schmooky.dev/storybook/).

```bash
npm install
npm run dev          # http://localhost:8080, on a local mock RGS that plays math/
npm run math:check   # the checks Artube Hub runs on upload
npm run build        # dist/: index.html + content-hashed assets, relative paths
```

Out of the box it is a complete, playable game: Artube Rush, a 6x5 ways slot with cascades, a
multiplier trail, framed symbols that turn Wild, free spins with retriggers and a feature buy.
Every symbol is a rectangle with one character, drawn and animated in code, so there is no art to
replace before you start. Colours and fonts are in `src/theme.ts`, timings in `src/timing.ts`, the
math in `math/`. Every Artube TRC requirement the client owns is handled (see
[The Artube TRC checklist](#the-artube-trc-checklist)).

The name is the example's own. It is a community example for the Artube platform, not a game made
or published by Artube. Your game takes its name from your math (`title` in `settings.config`).

## Portrait first

The game is a portrait column on every screen. A desktop window shows it in the middle with the
backdrop at its sides; a phone held sideways is asked to turn. One line in `src/config.ts` changes
that:

```ts
const SHAPE: 'portrait' | 'any' = 'any';   // a wide screen gets the wide layout
```

On the dev server `?orientation=any` or `?orientation=portrait` picks one for a launch. Both
layouts come from `arrange()` in `src/layout.ts`. The column stacks the name, the multiplier steps and
the board. The wide layout puts the board in the middle and the name in a panel at its left. The
win box takes no room: it comes up over the board's bottom edge when a round wins. See [docs/PORTRAIT.md](https://github.com/schmooky/artubeplate/blob/main/docs/PORTRAIT.md).

## The math

`math/` is the game's Artube upload set: `index.json` plus a weights table and a books file per
mode. It drives everything:

- **The platform** draws outcomes from it: prices, RTPs and payouts all come from here.
- **This client** reads `settings.config` from `index.json` to build the reels, the symbols, the
  paytable, the mode cards and the rules, and animates each round from its book line.

To use different math, replace `math/` and run `npm run math:check`.

| You have | Run |
|---|---|
| An Artube set | Copy it into `math/`. |
| A Stake Engine `publish_files` folder | `npm run math:from-stake -- <folder> --out math` |
| A set with no `settings.config` | `npm run math:config` (infers the board and symbols; add the paytable by hand) |
| A set somewhere else | `ARTUBEPLATE_MATH=/path/to/set npm run dev` |

`npm run math:stats` prints RTP, hit rate, max win and win odds per mode. The formats are described
in [docs/MATH_CONTRACT.md](https://github.com/schmooky/artubeplate/blob/main/docs/MATH_CONTRACT.md).

`math/` is outside `public/`, so it never ends up in `dist/`. In `npm run dev` the artubeplate Vite
plugin serves it to the mock and validates it on start.

## The files

| File | What it is |
|---|---|
| `src/main.ts` | The boot: one `createArtubeGame` call wiring the pieces below. |
| `src/config.ts` | Static config: the game's shape (`SHAPE`), autoplay limits, the bar's colours, audio. Title, modes, max win and rules are read from the session. |
| `src/theme.ts` | Every colour, stroke width and font, and each symbol's character and block. Swap the font here. |
| `src/timing.ts` | Every duration, delay and ease. |
| `src/layout.ts` | Where each part sits, upright and wide: one pure function, `arrange()`. |
| `src/pace.ts` | The game's speed: turbo, and the skip that ends the step in play. One press, one step: the steps are listed in `src/phases/round.ts`. |
| `src/game/model.ts` | `interpretBook`: the book's events to a round model (spin, cascades, free spins). Pure. |
| `src/game/scenarios.ts` | Named rounds to ask the mock for: `dead`, `chain3`, `retrigger`, `cap` and the rest. |
| `src/game/slot.ts`, `progress.ts`, `intro.ts` | Reads `settings.config`; the free spin a reload picks up at; the intro's cards. |
| `src/scene/TypeSymbol.ts` | The symbol class: a block of type and its animations in code (`land`, `win`, `pop`, `toWild`, `tease`, `dim`, `celebrate`). |
| `src/scene/Board.ts` | The reel set and the verbs of a cascade: `spin`, `land`, `light`, `leave`, `refill`. |
| `src/scene/` (the rest) | One part per file: `Trail`, `WinBox`, `SpinsCounter`, `Masthead`, `Backdrop`, `Stamp`, and `Scene.ts`, which puts them together. |
| `src/phases/` | The round, a stage per file: `round.ts`, `spin.ts`, `cascade.ts`, `wins.ts`, `freeSpins.ts`, `finish.ts`. |
| `src/ui/` | The cards on the kit's announcer stage: `FreeSpinsCard.ts`, `TotalScreen.ts` (total and big win), and `Shows.ts`, the one door that shows and skips them. `tiles.ts` draws the paytable's pictures. |
| `src/dev.ts` | `window.__GAME__` on the dev server. |
| `raw-assets/` | The source sounds: the asset pipeline turns them into `public/assets/` on every `npm run dev` / `build`. See [Sound and art](#sound-and-art-the-asset-pipeline). |
| `thumbnails/` | The three Artube Hub thumbnails, with the title on each: 301×180 and 400×535 as PNG (within the 50 / 100 KB limits) and layered PSD, and the 56×56 icon as PNG. They are drawn in code, like the symbols (`tools/thumbnails/showcase-thumbnails.mjs` in the artubeplate repository). Replace them with your art. `tools/thumbnails/make-thumbnails.mjs` there renders all three from a running build and fails when one has the wrong pixel size or is over its limit; `check-thumbnails.mjs` beside it checks a folder you made by hand. |

The core owns the rest: the RGS connection and its recovery rules, the HUD, free rounds, max win,
errors, autoplay, turbo and slam-stop, buy features and lucky bets, and the Artube loader.

## Sound and art: the asset pipeline

The game ships no pictures: the symbols, the board and the cards are pixi-silk rectangles and
text. `raw-assets/` holds the sounds. `npm run dev` watches it and `npm run build` runs it first
(AssetPack, through the artubeplate Vite plugin), writing `public/assets/` with a content hash in
every file name, so the Artube CDN's year-long cache never serves an old file. The game reads the
result as a module:

```ts
import assets from 'artubeplate:assets';                         // the manifest
import { loadAssets, soundsFromManifest } from '@artubeplate/core/assets';

await loadAssets(assets, { onProgress: (p) => ctx.loader.setProgress?.(p) });
const AUDIO = { sounds: soundsFromManifest(assets), bgm: 'base' }; // sounds, routed by folder
```

| In `raw-assets/` | Becomes |
|---|---|
| `audio{m}/<bus>/name.wav` | webm (Opus) + mp3; plays as `name` on that bus |
| `audio{m}/reels/reel-stop.1.wav`, `.2`, `.3` | variants: a different take on every `play('reel-stop')` |
| `audio{m}/music/base.mp3`, `bonus.mp3` | the music tracks (`base.intro` / `base.loop` / `base.outro` for stems) |
| `game{m}/bg/bg-base.jpg`, when you add art | a bundle `game`: webp and avif, @1x and @0.5x; Pixi picks per device |

A new sound is a new file and one `ctx.audio?.play('its-name')`. A picture behind the game goes
under `game{m}/` and is drawn in `src/scene/Backdrop.ts`, which also hands the portrait column its
sides.

## Sound

The core mixes every sound through [zvuk](https://www.npmjs.com/package/@schmooky/zvuk), set up
for a slot:

- **Buses** by folder: `reels`, `symbols`, `anticipation`, `wins`, `voiceover`, `ui` (the SOUND
  row) and `music`, `ambience` (the MUSIC row). The HUD's rows and its mute drive them, and are
  saved across reloads.
- **A compressor on every bus** (gentle on music, punchy on reels and wins) and a **limiter** on
  the master: loud, even, never clipping. Tune it with `AUDIO.compression` / `AUDIO.limiter`.
- **Ducking**: the music dips under the `wins` bus. **Voice caps**: no machine-gunning.
  **Loudness normalisation** on load. **Paused while the tab is hidden.**
- `ctx.audio.play(name)` (a variants set plays its next take; an unknown name warns once and
  never breaks a round), `ctx.audio.loop(name)` → `.stop()` (the reel-spin bed),
  `ctx.audio.music('bonus')` (a crossfade from the playing track), `stopMusic({ outro: true })`.
- HUD buttons click (`AUDIO.inputSounds`); the base track starts on the first tap.

## The intro

After the loader the player sees an info screen: three cards from the math's
`settings.config.intro.slides`, in the game's own hard edged look (`src/game/intro.ts`). A click
hands over to the game through a short dim. It is `@artubeplate/core/scenes`: see
[docs/SCENES.md](https://github.com/schmooky/artubeplate/blob/main/docs/SCENES.md).

## Testing scenarios locally

The mock reads knobs from the URL:

| URL | Scenario |
|---|---|
| `/?frc=10` | A 10-round free-rounds campaign is offered. |
| `/?maxWin=50` | The operator caps wins at 50 per round (the blocking max-win modal). |
| `/?currency=demo` | A demo session. |
| `/?balance=5` | A small balance (insufficient funds). |
| `/?mockError=503` | The next spin is refused with errorId 503 (comma list for a sequence). |
| `/?orientation=any` | The wide layout on a wide window. |
| `/?seed=7&latency=400` | Deterministic draws, slow network. |
| `/?intro=0`, `/?intro=1` | Skip the intro, or show it even after "Don't show this again". |

In the browser console, `__GAME__` is the game (`src/dev.ts`). Ask for a round by name
(`src/game/scenarios.ts`), never by row: the rows move every time the math is generated.

```js
await __GAME__.play('retrigger');        // dead, oneWin, chain3, trailTop, framedToWild, nearMiss,
await __GAME__.play('fsBig', 'buyfs');   // tease, trigger, retrigger, fsBig, bigWin, cap
__GAME__.inspect();                      // phase, balance, mode, cascade, trailStep, freeSpins, overlay, rest
__GAME__.network.simulateReconnect();
```

## Playing a real Artube session locally

Artube Hub's **Play on Localhost** opens the game URL, session included, on `http://localhost:8080`:
the port `npm run dev` uses. Point the dev server at the DEV host first, so `/api/rgs` reaches the
real RGS:

```bash
ARTUBE_HOST=https://<host of the DEV launch URL> npm run dev
```

The dev server forwards `/api/rgs`, HTTP and WebSocket, to that host. A launch URL from anywhere
else works the same way: open `http://localhost:8080/?sessionId=…&gameId=…` with its values. One
session allows one connection: opening it here takes it over from any other tab.

## Going live

1. **Game id.** Nothing to set: Artube's launch URL carries `sessionId`, `gameId` and `lng`, and
   the hub's `game` is read from `gameId` (your publicGameId on DEV and production,
   `<publicGameId>-stage` on Stage). `VITE_GAME_SERVER_ID` in `.env` is only a fallback for local
   URLs without one.
2. **Math.** `npm run math:check` must say `READY`. In Artube Hub, open the game card, click
   Upload Math, select the `math/` folder, then Start Math Verification. The Artube team promotes
   and publishes it per environment.
3. **Client.** Your game has a `client` repository in Artube's GitLab
   (`<studio group>/<publicGameId>/client`; the game card's Git Repository button opens it). Push
   this project there. The pipeline is Artube's: it lives in your studio's `ci` repository, so this
   project carries no `.gitlab-ci.yml`. It runs `npm ci` and `npm run build` on Node 22 and uploads
   `dist/` to the CDN under `/<publicGameId>/`. `develop` deploys to DEV, `prod` to Stage, and a
   `vX.Y.Z` tag on `prod` (the platform creates it at go-live) to Production. Commit
   `package-lock.json` (`npm ci` needs it), plus `vendor/` if `@artubeplate/core` came from a
   tarball. `npm run lint`, `npm run test:unit` and `npm run analyze:circular` run too, when those
   scripts exist.
4. **Test session.** Open the game from its card in Artube Hub: PLAY or Play in New Tab (with a
   test player), or DEMO. Hub creates the session and puts it in the game URL; the build connects
   to the real RGS at `/api/rgs/slot` on the page's own host. A deployed build opened without
   a session shows "No game session"; only `npm run dev` and demo builds play on the mock.

Content-hashed file names are required (the CDN caches assets for a year). The asset pipeline and
Vite do this for everything in `raw-assets/` and everything you import; do not override the output
file names. Other files in `public/` keep their names, so the CDN would keep serving an old copy
after an update: give each new version of such a file a new name.

## The Artube TRC checklist

What Artube's review checks, and who does it. The core and this template handle everything the
client owns, and the testable rows are exercised against every change to artubeplate.

| Checklist section | Handled by | You |
|---|---|---|
| PreChecks: unique name, no brands, clean assets | Not automated | Search the title (it must be unique and trademark-free); keep logos and brands out of the art. |
| Game thumbnails | `thumbnails/`: 301×180 ≤ 50 KB and 400×535 ≤ 100 KB as PNG (JPEG is allowed too) + PSD, and 56×56 as PNG only; the title on all three | Replace with your art, keep the title exact on every one, the 56×56 icon included. |
| Auto play: start, counter on STOP, manual stop, low-balance stop with a message | core + HUD: through a run the autoplay button is the stop, a stop square over the rounds left, named "Stop autoplay, N left" | Nothing. |
| Bet: display, ± buttons, limits, locked mid-round, currency | core + HUD | Nothing. |
| Environment: iOS Safari, Android Chrome, desktop, iframe, DEMO indicator | core + HUD (DEMO as the currency in demo sessions) | Test on devices before go-live. |
| Errors: insufficient funds (no request sent), connection loss, 5xx | core | Nothing. |
| Free rounds: offer, decline, auto-play, counter, turbo, total, refresh | core (the FREE ROUNDS box takes the round button's place) | Nothing. |
| Free spins: announcer, counter, total win, retrigger, bet lock, refresh | this template (`src/phases/freeSpins.ts`, `src/game/progress.ts`) + core round recovery | Keep the beats when you restyle, and the bonus's edges: `ctx.turbo.feature(true)` at the trigger (where the core also ends autoplay for a player who asked it to stop on a feature), `ctx.turbo.spin()` at the start of every free spin (a speed switched during one counts from the next), `feature(false)` after the bonus. |
| Loader: Artube logo, studio logo | `@artube/loader` (mandatory); the core's studio screen comes after it | Want your own screen (a logo over the blurred backdrop, a bar, a clear into the intro)? `loader: { studio: { … } }` in `src/main.ts`. |
| Menu: paytable with a money example, rules with modes/prices/RTP/max win/free spins trigger, extras described, spacebar setting (not on a touch device, in the menu or in the rules), saved settings, disclaimer in each language the game has | core: with no `rules` in `src/config.ts` it writes them (`buildSlotRules`) and warns in the dev console, with the checklist row, about a piece it could not write; + HUD | Keep the rules' copy in your math's `settings.config` (`maxWin`, `scatter.freeSpins`, `texts`). Describe anything you add yourself (a button, a mode, a feature) in `extraRules`. Give `messages` for each language you release in: the disclaimer then follows the player's language (18 are written; have each translation checked by a native speaker), and stays English otherwise. |
| Performance, responsive (pinch, rotation, small windows) | core + HUD; `arrange()` in `src/layout.ts` keeps the parts clear of the HUD's controls and its top strip | Profile your own art. Give a new part a box in `arrange()`. |
| Sound: toggle in the interface and in the settings, sounds on spin / win / free spins start and end | core (the SOUND button on the bar and the menu's SOUND switch are one switch) + this template | Replace the sounds. Placing your own sound button? `barButtons: { sound: false }` removes the bar's. |
| Speed mode: button, state, applies from the next round, saved | core (the TURBO button on the bar steps off, TURBO, SUPER TURBO and is lit while a speed is on) + HUD (the menu's switches) | Nothing. Placing your own turbo button? `barButtons: { turbo: false }` removes the bar's. |
| Spin, state recovery, win details, English, RTP 95 to 98 % | core; `npm run math:check` checks that the declared RTP matches the weights, not the range | Keep the RTP between 95 and 98 % and upload math that passes. |

