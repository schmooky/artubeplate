# artubeplate

A batteries-included starting point for slot games on the **Artube RGS**: bring a math folder,
get a playable, platform-compliant game.

Site: [artubeplate.schmooky.dev](https://artubeplate.schmooky.dev), with the
[docs](https://artubeplate.schmooky.dev/docs/) and the
[storybook](https://artubeplate.schmooky.dev/storybook/).

- **`@artubeplate/core`**: the game core. The SignalR RGS client with the platform's retry and
  recovery rules, a local mock RGS that plays your own math, the round state machine, the
  [open-slot-ui](https://github.com/schmooky/open-slot-ui) HUD built from the session, free rounds,
  max win, reconnects, errors, autoplay, turbo, buy features and lucky bets, audio, the
  `artubeplate` math CLI (validate, convert from Stake Engine, pack), and scenes: an intro screen,
  transitions (dim, GPU shader, and keep-the-background morphs on timelines), a tweener of its own, and
  `SmartContainer` for layouts per orientation in design units.
- **`create-artubeplate`**: the scaffolder, and the showcase game it copies: Artube Press, a portrait
  first 6×5 ways slot with cascades, drawn in square blocks and type, with its own math.

Made by Dmitry Vasiliev. MIT.

## New in v3

- **The bar is painted with pixi-silk** on the game's canvas, by default. The HTML bar stays as
  the invisible layout, input and accessibility layer, so nothing about its logic changes; the
  picture is exact vector shapes and text in a handful of draw calls, repainted only when
  something changed. Theme it, recolour any part, give a control a custom painter or a whole
  Spine skin. `paint: 'dom'` (or `?hud=dom`) brings the HTML bar back.
  [docs/SILK_HUD.md](docs/SILK_HUD.md)
- **The menu on the canvas too**, by default: settings, paytable and rules as data, rich text in
  any script (right-to-left included), with the game frozen into one picture behind it. A tap
  during a round opens it when the round ends, and autoplay waits while it is open.
  `menu: 'dom'` (or `?menu=dom`) brings the HTML menu back. [docs/MENU.md](docs/MENU.md)
- **The core owns the Pixi application** (`ctx.app` in `mountView`), with layers for the HUD, the
  menu and the dev isles above whatever the game draws.
- **Dev tools on the mock RGS**: cheats built from the math the game ships with (win tiers, the
  books' events, your own), and the mock's scripted network trouble. They show as pixi-silk
  isles: frame stats on the left edge, cheats on the right. Tap one and the next round is that
  outcome, through the same code path as a server answer. `?cheat=base:win:max` arms one at
  launch. None of it exists in a build for Artube.
- **Announcers and transitions**: a veil that darkens the game, show → hold → hide as one call,
  tiered big wins, feature banners, a Spine announcer an animator can deliver to a contract, and a
  library of scene transitions. [docs/ANNOUNCERS.md](docs/ANNOUNCERS.md)
- **Your own loading screen**, after the Artube one or (where the platform agrees) instead of it:
  a logo over the blurred backdrop, a progress bar, and an exit that clears into the intro with
  no cut. [docs/LOADER.md](docs/LOADER.md)
- **Intro cards, opt in**: a framed default that looks finished, two more looks, and card
  classes for your own design (a texture, a nine-slice, a pixi-silk shape). Logo, picture and
  text stay the content. [docs/INTRO.md](docs/INTRO.md)
- **Spine buttons** with states, modes and transitions, usable alone or as a HUD skin.
  [docs/SPINE.md](docs/SPINE.md)
- **A math analyzer that reads feel**: `artubeplate math analyze math/` reads the books and
  writes a report on what a player feels, step by step: what is banked and what is still hoped
  for at each reel stop, cascade or respin, which mechanic is the floor and which the ceiling,
  round types found by e-means clustering. Every finding says what is wrong, what the player
  feels and what to change, and marks the chart it is about in red.
  [docs/ANALYZER.md](docs/ANALYZER.md), [docs/guides/FEEL.md](docs/guides/FEEL.md)
- **Fonts and assets, covered**: one `font` option for every text, pixi-silk text with a glyph
  pre-bake under the loader, baked localized text, and the AssetPack pipeline with its formats,
  resolutions and run-time caches. [docs/FONTS.md](docs/FONTS.md), [docs/ASSETS.md](docs/ASSETS.md)
- **Agent skills for math work** in [skills/](skills/), and guides on what the numbers mean in
  [docs/guides/](docs/guides/).
- **A storybook**: every piece above alone on a page, running, with its explanation.
  `pnpm storybook`.
- Latest pixi-reels, pixi-silk, pixi-marrow, zvuk and pylinka. A game with no buy modes and no
  activations has no buy button. Non-slot games use the same core: see the storybook's
  "A non-slot game" story.

### Coming from 2.x

- `mountView(host, ctx)` gets `ctx.app`: draw on it instead of making an `Application`. To keep
  your own renderer, pass `pixi: false` (the bar is then HTML and the isles are off).
- `pixi-silk` is a required peer dependency now.
- The menu is drawn on the canvas (`menu: 'dom'` keeps the HTML one). A view may implement
  `onFreeze(frozen)` to pause idle motion while the menu is open.
- `game.dispose()` destroys the Pixi stage last, after everything that draws on it.
- Everything else is additive: `paint`, `dev`, `loader`, the new entries (`/hud`, `/menu`,
  `/spine`, `/silk`, `/dev`, `/analyze`, `/pixi`).

## New game in four commands

```bash
npm create artubeplate@latest my-game -- --math ./the-math-we-provide
cd my-game
npm install
npm run dev
```

`--math` takes either an **Artube upload set** (`index.json` + `lookUpTable_*.csv.zst` +
`books_*.jsonl.zst`), copied into `math/`, or a **Stake Engine `publish_files` folder**, staged for
conversion:

```bash
npm run math:from-stake -- math-stake --out math   # only for Stake math
npm run math:check                                 # the checks Artube Hub runs on upload
npm run dev                                        # plays on a local mock RGS that draws from math/
npm run build                                      # dist/ for the Artube CDN
```

Without a session in the URL, `npm run dev` runs on the **mock RGS**, which draws outcomes from
`math/` with the same rules as the platform: bets by index, prices, free rounds, the max-win cap,
error codes, reconnects. Opened by an operator (`?sessionId=…`), the same build talks to the real
hub at `/api-rgs/api/slot`.

Without `--math`, the game starts with the showcase math: a 6×5 ways slot with cascades, a
multiplier trail, framed symbols that turn Wild, free spins and a 75× buy. The showcase's reels read
that book format only (`src/game/model.ts`): math of another game needs a `model.ts` and phases for
its own events.

> **Not on npm yet.** Until the packages are published, pack the core and point the scaffolder at
> it (see [Working from this repo](#working-from-this-repo)).

## What a game supplies

The core owns the platform. A game supplies four things, and the template has all four ready:

| | Template file | What it does |
|---|---|---|
| Config | `src/config.ts` | Title, gameServerId, autoplay limits. Everything else is read from the session and the math. |
| `interpretBook` | `src/game/model.ts` | Pure: book payload → a round model. Reads the event contract in [docs/MATH_CONTRACT.md](docs/MATH_CONTRACT.md) and the Stake math-sdk dialect. |
| The scene | `src/scene/Scene.ts` | A pixi-reels board built from `settings.config`. Swap the placeholder tiles for art. |
| Present phases | `src/phases/present.ts` | Walks the model: wins, respins, scatter, free spins, big-win beats. |

```ts
import { createArtubeGame } from '@artubeplate/core';

const game = createArtubeGame({
  config: GAME_CONFIG,
  interpretBook: (payload, info) => interpretBook(payload, info, rows),
  mountView: async (host, ctx) => new Scene(host, slotFromSession(ctx.gameConfig), ctx.turbo),
  phases: makePresentPhases(deps),
  audio: AUDIO,
});
await game.start();
```

`start()` shows the Artube loader, connects, calls `session`, builds the HUD from it (currency,
bet ladder, modes, prices, RTP), mounts the scene, waits for the player to get past the intro
screen, then offers any free-rounds campaign. From then
on the core runs every round and every platform rule. See
[docs/ARTUBE_RGS.md](docs/ARTUBE_RGS.md).

## Docs

- [docs/MATH_CONTRACT.md](docs/MATH_CONTRACT.md): the Artube artifact rules, the `settings.config`
  slot description, the book events the template animates, converting Stake math, shipping math.
- [docs/ARTUBE_RGS.md](docs/ARTUBE_RGS.md): every RGS rule and where the core implements it, the
  mock RGS and its URL knobs, and what the public docs leave open.
- [docs/SCENES.md](docs/SCENES.md): scenes as pixi Containers, the transitions, the intro screen
  and its cards, the handoff to the game, and SmartContainer layouts.
- [docs/INTRO.md](docs/INTRO.md): the intro screen's look: the default, the presets, the theme, card backs, card classes, switching it off.
- [docs/LOADER.md](docs/LOADER.md): loading screens: the Artube loader, a studio screen, the hand-over to the intro.
- [docs/PORTRAIT.md](docs/PORTRAIT.md): a portrait-only game: the column on a desktop, the blurred sides, the turn prompt.
- [docs/SILK_HUD.md](docs/SILK_HUD.md): the bar on the canvas: how it works, theme, painters, skins, right to left.
- [docs/LAYOUT.md](docs/LAYOUT.md): a bar of your own: ready blocks, rows and columns per orientation, safe areas, the stock bar off.
- [docs/MENU.md](docs/MENU.md): the canvas menu, its sections, the game freeze.
- [docs/ANNOUNCERS.md](docs/ANNOUNCERS.md): announcers, big wins, the Spine announcer contract.
- [docs/SPINE.md](docs/SPINE.md): Spine buttons.
- [docs/NON_SLOT.md](docs/NON_SLOT.md): games that are not slots: what the core needs from one.
- [docs/FONTS.md](docs/FONTS.md): every way to put text on screen, loading order, glyph bakes, baked localized text.
- [docs/ASSETS.md](docs/ASSETS.md): the asset pipeline, formats, resolutions, hashing, run-time caches, budgets.
- [docs/ANALYZER.md](docs/ANALYZER.md): the math analyzer and how to read its report.
- [docs/guides/FEEL.md](docs/guides/FEEL.md): feel-based slot design: the laws, chains, mechanics as floor and ceiling, mixing them.
- [docs/guides/](docs/guides/): what the metrics mean, the mechanics catalogue, the math workflow.
- [skills/](skills/): agent skills for building, tuning and analysing math.
- [storybook/](storybook/): the storybook site (`pnpm storybook`).
- [packages/core/README.md](packages/core/README.md): the core API.
- [packages/create-artubeplate/README.md](packages/create-artubeplate/README.md): scaffolder options.

## Repo layout

```
packages/core/                    @artubeplate/core (+ the artubeplate CLI)
packages/create-artubeplate/      the scaffolder
  template/                       the showcase game = what gets scaffolded (a workspace member)
math/                             dev-only generator of the showcase math (writes template/math/)
e2e/                              Playwright tests against the showcase on the mock RGS
storybook/                        every piece of the kit alone on a page, with its docs (a static site)
skills/                           agent skills for math work
docs/                             the math contract, the RGS mapping, the guides
```

## Working from this repo

Requires Node ≥ 22.15 (for `node:zlib` zstd) and pnpm 10.

```bash
pnpm install
pnpm build            # builds @artubeplate/core
pnpm dev              # the showcase at http://localhost:8080 (mock RGS)
pnpm storybook        # the storybook at http://localhost:5320
pnpm test             # core unit tests + scaffolder tests
pnpm typecheck
pnpm e2e              # Playwright: 31 scenarios on the mock RGS, 16 of them autoplay
pnpm math:check       # validate the showcase math
pnpm math:generate    # regenerate the showcase math (Monte-Carlo, RTP pinned to 96.20)
```

Play any math folder in the showcase without copying it:

```bash
ARTUBEPLATE_MATH=/path/to/math pnpm dev
```

Scaffold a standalone game against a local build of the core (before it is published):

```bash
pnpm --filter @artubeplate/core build
pnpm --filter @artubeplate/core exec pnpm pack --pack-destination ../../.packs
node packages/create-artubeplate/index.js ../my-game --math ./the-math --core ./.packs/artubeplate-core-0.1.0.tgz
```

`--core` writes an absolute `file:` dependency, so `npm install` in the new game works from
anywhere on the machine.

## Releasing

`.github/workflows/release.yml` publishes `@artubeplate/core` and `create-artubeplate` to npm on a
`v*` tag, with npm trusted publishing (no token). The one-time npm and GitHub setup is described at
the top of that file.

## License

MIT © Dmitry Vasiliev
