# {{name}}

A slot game for the Artube RGS, built on
[`@artubeplate/core`](https://github.com/schmooky/artubeplate).

```bash
npm install
npm run dev          # http://localhost:8080, on a local mock RGS that plays math/
npm run math:check   # the checks Artube Hub runs on upload
npm run build        # dist/: index.html and hashed assets, relative paths
```

It starts as Artube Rush, a playable 6x5 ways slot with cascades, a multiplier trail, framed
symbols that turn Wild, free spins with retriggers and a feature buy. Every symbol is a rectangle
with one character, drawn and animated in code. Artube Rush is a community example for the Artube
platform, not a game made or published by Artube. Your game takes its name from your math (`title`
in `settings.config`).

Docs: [artubeplate.schmooky.dev/docs](https://artubeplate.schmooky.dev/docs/). Storybook:
[artubeplate.schmooky.dev/storybook](https://artubeplate.schmooky.dev/storybook/).

## Portrait first

The game is a portrait column on every screen. A desktop window shows it in the middle with the
backdrop at its sides, and a phone held sideways is asked to turn. One line in `src/config.ts`
sets that:

```ts
const SHAPE: 'portrait' | 'any' = 'portrait';   // 'any': a wide screen gets the wide layout
```

On the dev server `?orientation=any` or `?orientation=portrait` picks one for a launch. Both
layouts come from `arrange()` in `src/layout.ts`. The column stacks the name, the multiplier steps
and the board. The wide layout puts the board in the middle and the name in a panel at its left.
See [PORTRAIT.md](https://github.com/schmooky/artubeplate/blob/main/docs/PORTRAIT.md).

## The math

`math/` is the game's Artube upload set: `index.json`, and a weights table and a books file per
mode. The platform draws outcomes from it. The client reads `settings.config` from `index.json`
to build the reels, the symbols, the paytable, the mode cards and the rules, and animates each
round from its book line.

To use other math, replace `math/` and run `npm run math:check`.

| You have | Run |
|---|---|
| An Artube set | Copy it into `math/`. |
| A Stake Engine `publish_files` folder | `npm run math:from-stake -- <folder> --out math` |
| A set with no `settings.config` | `npm run math:config` (infers the board and symbols, add the paytable by hand) |
| A set somewhere else | `ARTUBEPLATE_MATH=/path/to/set npm run dev` |

`npm run math:stats` prints RTP, hit rate, max win and win odds per mode. The formats are in
[MATH_CONTRACT.md](https://github.com/schmooky/artubeplate/blob/main/docs/MATH_CONTRACT.md).
The reels read the book events of Artube Rush. For a math that pays on lines, start from the lines
game: `npm create artubeplate my-game -- --math <folder>`. Math with other events needs its own
`src/game/model.ts` and phases.

`math/` is outside `public/`, so it is not in `dist/`. In `npm run dev` the artubeplate Vite
plugin serves it to the mock and validates it on start.

## The files

| File | What it is |
|---|---|
| `src/main.ts` | The boot: one `createArtubeGame` call. |
| `src/config.ts` | Static config: the game's shape (`SHAPE`), autoplay limits, audio. Title, modes, max win and rules are read from the session. |
| `artubeplate.theme.json` | The studio theme: the bar's colours and corners, and the font ([THEME.md](https://github.com/schmooky/artubeplate/blob/main/docs/THEME.md)). |
| `src/theme.ts` | The game's own look: every ink, stroke width and weight of the board, and each symbol's character and block. |
| `src/timing.ts` | Every duration, delay and ease. |
| `src/layout.ts` | Where each part sits, upright and wide: one pure function, `arrange()`. |
| `src/pace.ts` | The game's speed: turbo, and the skip that ends the step in play. One press skips one step. The steps are listed in `src/phases/round.ts`. |
| `src/words.ts`, `src/locales/`, `src/languages.json` | The game's words in 27 languages ([LANGUAGES.md](https://github.com/schmooky/artubeplate/blob/main/docs/LANGUAGES.md)). |
| `src/game/model.ts` | `interpretBook`: the book's events to a round model (spin, cascades, free spins). Pure. |
| `src/game/scenarios.ts` | Named rounds to ask the mock for: `dead`, `chain3`, `retrigger`, `cap` and the rest. |
| `src/game/slot.ts`, `progress.ts`, `intro.ts` | Reads `settings.config`. The free spin a reload picks up at. The intro's cards. |
| `src/scene/TypeSymbol.ts` | The symbol class: a block of type and its animations in code (`land`, `win`, `pop`, `toWild`, `tease`, `dim`, `celebrate`). |
| `src/scene/Board.ts` | The reel set and the verbs of a cascade: `spin`, `land`, `light`, `leave`, `refill`. |
| `src/scene/` (the rest) | One part per file: `Trail`, `WinBox`, `SpinsCounter`, `Masthead`, `Backdrop`, `Stamp`, and `Scene.ts`, which puts them together. |
| `src/phases/` | The round, a stage per file: `round.ts`, `spin.ts`, `cascade.ts`, `wins.ts`, `freeSpins.ts`, `finish.ts`. |
| `src/ui/` | The cards on the kit's announcer stage: `FreeSpinsCard.ts`, `TotalScreen.ts` (total and big win), and `Shows.ts`, which shows and skips them. `tiles.ts` draws the paytable's pictures. |
| `src/dev.ts` | `window.__GAME__` on the dev server. |
| `raw-assets/` | The source sounds. See [Art and sound](#art-and-sound-the-asset-pipeline). |
| `thumbnails/` | The three Artube Hub thumbnails, with the title on each: 301×180 and 400×535 as PNG (within the 50 / 100 KB limits) and layered PSD, and the 56×56 icon as PNG. Replace them with your art. In the artubeplate repository, `tools/thumbnails/make-thumbnails.mjs` renders all three from a running build and `check-thumbnails.mjs` checks a folder made by hand. |

The core owns the rest: the RGS connection and its recovery, the HUD, free rounds, max win,
errors, autoplay, turbo and slam stop, buy features and the Artube loader.

## Art and sound: the asset pipeline

The game has no pictures: the symbols, the board and the cards are pixi-silk rectangles and text.
`raw-assets/` holds the sounds. `npm run dev` watches it and `npm run build` runs it first,
writing `public/assets/` with a hash in every file name. The game reads the result as a module:

```ts
import assets from 'artubeplate:assets';                         // the manifest
import { loadAssets, soundsFromManifest } from '@artubeplate/core/assets';

await loadAssets(assets, { onProgress: (p) => ctx.loader.setProgress?.(p) });
const AUDIO = { sounds: soundsFromManifest(assets), bgm: 'base' }; // sounds, routed by folder
```

| In `raw-assets/` | Becomes |
|---|---|
| `audio{m}/<bus>/name.wav` | webm (Opus) and mp3. Plays as `name` on that bus. |
| `audio{m}/reels/reel-stop.1.wav`, `.2`, `.3` | Variants: a different take on every `play('reel-stop')`. |
| `audio{m}/music/base.mp3`, `bonus.mp3` | The music tracks (`base.intro` / `base.loop` / `base.outro` for stems). |
| `game{m}/bg/bg-base.jpg`, when you add art | A bundle `game`: webp and avif, @1x and @0.5x. Pixi picks per device. |

A new sound is a new file and one `ctx.audio?.play('its-name')`. A picture behind the game goes
under `game{m}/` and is drawn in `src/scene/Backdrop.ts`, which also hands the portrait column its
sides. More: [ASSETS.md](https://github.com/schmooky/artubeplate/blob/main/docs/ASSETS.md).

## Sound

The core mixes every sound through [zvuk](https://www.npmjs.com/package/@schmooky/zvuk).

- The folder is the bus: `reels`, `symbols`, `anticipation`, `wins`, `voiceover`, `ui` (the HUD's
  SOUND row) and `music`, `ambience` (the MUSIC row). The rows and the mute are saved across
  reloads.
- Every bus has a compressor and the master a limiter (`AUDIO.compression`, `AUDIO.limiter`). The
  music ducks under the `wins` bus.
- `ctx.audio.play(name)`, `ctx.audio.loop(name)` (returns `{ stop }`), `ctx.audio.music('bonus')`,
  `stopMusic({ outro: true })`. An unknown name warns once.
- The HUD's buttons click (`AUDIO.inputSounds`). The base track starts on the first tap.

## The intro

After the loader the player sees three cards from the math's `settings.config.intro.slides`
(`src/game/intro.ts`). A click hands over to the game. See
[SCENES.md](https://github.com/schmooky/artubeplate/blob/main/docs/SCENES.md).

## Testing scenarios locally

The mock reads the URL:

| URL | Scenario |
|---|---|
| `/?frc=10` | A free rounds campaign of 10 rounds is offered. |
| `/?maxWin=50` | The operator caps wins at 50 per round (the blocking max win modal). |
| `/?currency=demo` | A demo session. |
| `/?balance=5` | A small balance (insufficient funds). |
| `/?mockError=503` | The next spin is refused with errorId 503 (comma list for a sequence). |
| `/?orientation=any` | The wide layout on a wide window. |
| `/?seed=7&latency=400` | Deterministic draws, slow network. |
| `/?intro=0`, `/?intro=1` | Skip the intro, or show it even after "Don't show this again". |

In the browser console, `__GAME__` is the game (`src/dev.ts`). Ask for a round by name
(`src/game/scenarios.ts`), not by row: the rows move every time the math is generated.

```js
await __GAME__.play('retrigger');        // dead, oneWin, chain3, trailTop, framedToWild, nearMiss,
await __GAME__.play('fsBig', 'buyfs');   // tease, trigger, retrigger, fsBig, bigWin, cap
__GAME__.inspect();                      // the core's snapshot and the scene's
__GAME__.network.simulateReconnect();
```

## Playing a real Artube session locally

Artube Hub's Play on Localhost opens the game URL, session included, on `http://localhost:8080`,
the port `npm run dev` uses. Point the dev server at the DEV host first:

```bash
ARTUBE_HOST=https://<host of the DEV launch URL> npm run dev
```

The dev server forwards `/api/rgs`, HTTP and WebSocket, to that host. Any other launch URL works
the same way: open `http://localhost:8080/?sessionId=...&gameId=...` with its values. One session
allows one connection: opening it here takes it over from any other tab.

## Going live

1. Game id. Artube's launch URL carries `sessionId`, `gameId` and `lng`, and the hub's `game` is
   read from `gameId` (your publicGameId on DEV and production, `<publicGameId>-stage` on Stage).
   `VITE_GAME_SERVER_ID` in `.env` is a fallback for local URLs without one.
2. Math. `npm run math:check` must say `READY`. In Artube Hub, open the game card, click Upload
   Math, select the `math/` folder, then Start Math Verification. The Artube team promotes and
   publishes it per environment.
3. Client. Your game has a `client` repository in Artube's GitLab
   (`<studio group>/<publicGameId>/client`, opened by the game card's Git Repository button). Push
   this project there. The pipeline is Artube's and lives in your studio's `ci` repository, so
   this project carries no `.gitlab-ci.yml`. It runs `npm ci` and `npm run build` on Node 22 and
   uploads `dist/` to the CDN under `/<publicGameId>/`. `develop` deploys to DEV, `prod` to Stage,
   and a `vX.Y.Z` tag on `prod` (the platform creates it at go-live) to Production. Commit
   `package-lock.json`, and `vendor/` if `@artubeplate/core` came from a tarball. `npm run lint`,
   `npm run test:unit` and `npm run analyze:circular` run too, when those scripts exist.
4. Test session. Open the game from its card in Artube Hub: PLAY or Play in New Tab (with a test
   player), or DEMO. Hub creates the session and puts it in the game URL. The build connects to
   the real RGS at `/api/rgs/slot` on the page's own host. A deployed build opened without a
   session shows "No game session".

The CDN caches assets for a year, so hashed file names are required. The asset pipeline and Vite
hash everything in `raw-assets/` and everything you import. Do not override the output file names.
Other files in `public/` keep their names: give each new version of such a file a new name.

## The Artube TRC checklist

What Artube's review checks, and who does it.

| Checklist section | Handled by | You |
|---|---|---|
| PreChecks: unique name, no brands, clean assets | Not automated | Search the title (it must be unique and free of trademarks). Keep logos and brands out of the art. |
| Game thumbnails | `thumbnails/`: 301×180 ≤ 50 KB and 400×535 ≤ 100 KB as PNG (JPEG is allowed too) with PSD, and 56×56 as PNG only, the title on all three | Replace with your art. Keep the title exact on every one. |
| Auto play: start, counter on STOP, manual stop, low balance stop with a message | Core and HUD. Through a run the autoplay button is the stop, named "Stop autoplay, N left". | Nothing. |
| Bet: display, ± buttons, limits, locked during a round, currency | Core and HUD | Nothing. |
| Environment: iOS Safari, Android Chrome, desktop, iframe, DEMO indicator | Core and HUD (DEMO as the currency in demo sessions) | Test on devices before go-live. |
| Errors: insufficient funds (no request sent), connection loss, 5xx | Core | Nothing. |
| Free rounds: offer, decline, auto play, counter, turbo, total, refresh | Core | Nothing. |
| Free spins: announcer, counter, total win, retrigger, bet lock, refresh | This template (`src/phases/freeSpins.ts`, `src/game/progress.ts`) and the core's round recovery | Keep the bonus's edges when you restyle: `ctx.turbo.feature(true)` at the trigger, `ctx.turbo.spin()` at the start of every free spin, `feature(false)` after the bonus. |
| Loader: Artube logo, studio logo | `@artube/loader` (mandatory). The core's studio screen comes after it. | For your own screen: `loader: { studio: { ... } }` in `src/main.ts`. |
| Menu: paytable with a money example, rules with modes, prices, RTP, max win and free spins trigger, extras described, spacebar setting (not on a touch device), saved settings, disclaimer in each language the game has | Core and HUD. With no `rules` in `src/config.ts` the core writes them (`buildSlotRules`) and warns in the dev console, with the checklist row, about a piece it could not write. | Keep the rules' copy in your math's `settings.config` (`maxWin`, `scatter.freeSpins`, `texts`). Describe anything you add (a button, a mode, a feature) in `extraRules`. Have each of the 26 translations checked by a native speaker before a release in that language. |
| Performance, responsive (pinch, rotation, small windows) | Core and HUD. `arrange()` in `src/layout.ts` keeps the parts clear of the HUD's controls and its top strip. | Profile your own art. Give a new part a box in `arrange()`. |
| Sound: toggle in the interface and in the settings, sounds on spin, win, free spins start and end | Core (the SOUND button on the bar and the menu's SOUND switch are one switch) and this template | Replace the sounds. For your own sound button, `barButtons: { sound: false }` removes the bar's. |
| Speed mode: button, state, applies from the next round, saved | Core (the TURBO button on the bar steps off, TURBO, SUPER TURBO) and the menu's switches | Nothing. For your own turbo button, `barButtons: { turbo: false }` removes the bar's. |
| Spin, state recovery, win details, English, RTP 95 to 98 % | Core. `npm run math:check` fails a mode whose RTP is outside 95 to 98 % (TRC row 68). | Upload math that passes. |
