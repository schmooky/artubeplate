# artubeplate

A batteries-included starting point for slot games on the **Artube RGS**: bring a math folder,
get a playable, platform-compliant game.

Site: [artubeplate.schmooky.dev](https://artubeplate.schmooky.dev), with the
[docs](https://artubeplate.schmooky.dev/docs/) and the live
[examples](https://artubeplate.schmooky.dev/examples/).

A community project. It is not a product of Artube.

- **`@artubeplate/core`**: the game core. The SignalR RGS client with the platform's retry and
  recovery rules, a local mock RGS that plays your own math, the round state machine, the
  [open-slot-ui](https://github.com/schmooky/open-slot-ui) HUD built from the session, free rounds,
  max win, reconnects, errors, autoplay, turbo, buy features and lucky bets, audio, the
  `artubeplate` math CLI (validate, convert from Stake Engine, pack), and scenes: an intro screen,
  transitions (dim, GPU shader, and keep-the-background morphs on timelines), a tweener of its own, and
  `SmartContainer` for layouts per orientation in design units.
- **`create-artubeplate`**: the scaffolder, and the showcase game it copies: Artube Rush, a portrait
  first 6×5 ways slot with cascades, drawn in square blocks and type, with its own math.

Made by Dmitry Vasiliev. MIT.

## New in v4

`main` holds 4.0. npm still has 3.0.0 until the release.

- **Tests any game can run.** `conformance()` plays Artube's checklist in a browser and writes a
  report of its 68 rows. The showcase scores 61 passed, 0 failed, 7 for a person to check. A game
  with its own bar runs the same report. [docs/TESTING.md](docs/TESTING.md)
- **Timelines and an audit.** Every input, step and payment of a round is recorded in order, and
  the audit checks the timings a review looks at.
- **Video review.** `artubeplate test review` records every named round from the math, with a ring
  where the test pressed, the timeline under the video and the amount paid against the math.
- **One press skips one step.** A round is a list of steps: `await ctx.step('wins', () => ...)`.
  A press ends the step it lands in and nothing after it. [docs/STEPS.md](docs/STEPS.md)
- **No GSAP.** The kit animates with a tweener of its own on the game's clock
  (`@artubeplate/core/motion`). A game installs nothing for it.
- **Math analysis on one screen**: a verdict, one sentence per mode and a numbered list of what to
  fix. `math validate` also checks the RTP range, the buy options and what the rules need.
  [docs/ANALYZER.md](docs/ANALYZER.md)
- **A new showcase**: Artube Rush, a portrait first ways slot with cascades. Its symbols are
  square blocks with one character, animated in code. [docs/PORTRAIT.md](docs/PORTRAIT.md)
- **Square by default.** The bar, the menu, the buy sheet, the intro cards and the announcers are
  flat rects with hard strokes. Nothing moves unless the player caused it.
- **Sound and turbo buttons on the bar**, which the checklist asks for.
- pixi.js 8.24, pixi-silk 1.6, pixi-marrow 1.1, pixi-reels 7.0.2.

### Coming from 3.x

- Remove `gsap`. `gsap.to(...)` becomes `tweens.to(...)` and `gsap.core.Timeline` becomes
  `Timeline`, both from `@artubeplate/core/motion`. [What differs](packages/core/README.md).
- pixi-marrow 1 or later for Spine.
- The intro's default look is `plate`. `theme: 'framed'` brings the gold cards back, and
  `theme.idle: true` their motion at rest.
- The spin button has no glow unless `paint.theme.glow` sets one. Corner radii default to 0.
- The header shows MAX WIN only with `hud.features.maxWin: true`. The rules always state it.
- `paintDisc` is `paintPlate`.

## New in v3

- The bar and the menu are painted on the game's canvas with pixi-silk. `paint: 'dom'` and
  `menu: 'dom'` bring the HTML ones back. [docs/SILK_HUD.md](docs/SILK_HUD.md),
  [docs/MENU.md](docs/MENU.md)
- The core owns the Pixi application (`ctx.app` in `mountView`).
- Dev tools on the mock RGS: cheats built from the math, and scripted network trouble.
- Announcers and scene transitions. [docs/ANNOUNCERS.md](docs/ANNOUNCERS.md)
- A loading screen of your own after the Artube one. [docs/LOADER.md](docs/LOADER.md)
- Intro cards. [docs/INTRO.md](docs/INTRO.md)
- Spine buttons, alone or as a HUD skin. [docs/SPINE.md](docs/SPINE.md)
- Fonts and the asset pipeline. [docs/FONTS.md](docs/FONTS.md), [docs/ASSETS.md](docs/ASSETS.md)
- Agent skills for math work in [skills/](skills/).
- A storybook: every piece alone on a page. `pnpm storybook`.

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

Two games ship. A math that pays on lines gets the lines game: a plain board that reads the
reels, the symbols, the paylines and the modes from `settings.config` and plays any lines book,
with respins, wild multipliers, a scatter pay and free spins. It is the starting point for your
own game. Without `--math` you get Artube Rush, a 6×5 ways slot with cascades, a multiplier trail,
framed symbols that turn Wild, free spins and a 75× buy. It is the example of a game built
further, and its reels read its own book format only. `--template ways|lines` picks one outright.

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
- [docs/LANGUAGES.md](docs/LANGUAGES.md): the 27 languages a game speaks, nine of India and Urdu among them, the language from the launch URL, narrowing the list, your own texts, the math's texts by key.
- [docs/FONTS.md](docs/FONTS.md): every way to put text on screen, loading order, glyph bakes, baked localized text.
- [docs/ASSETS.md](docs/ASSETS.md): the asset pipeline, formats, resolutions, hashing, run-time caches, budgets.
- [docs/ANALYZER.md](docs/ANALYZER.md): the math analyzer and how to read its report.
- [docs/TESTING.md](docs/TESTING.md): the checklist as tests, timelines, the audit, video review, tests of your own.
- [docs/STEPS.md](docs/STEPS.md): a round as steps, and what one press skips.
- [docs/guides/FEEL.md](docs/guides/FEEL.md): feel-based slot design: the laws, chains, mechanics as floor and ceiling, mixing them.
- [docs/guides/MATH_WORKFLOW.md](docs/guides/MATH_WORKFLOW.md): the math workflow.
- [skills/](skills/): agent skills for building, tuning and analysing math.
- [storybook/](storybook/): the storybook site (`pnpm storybook`).
- [packages/core/README.md](packages/core/README.md): the core API.
- [packages/create-artubeplate/README.md](packages/create-artubeplate/README.md): scaffolder options.

## Repo layout

```
packages/core/                    @artubeplate/core (+ the artubeplate CLI)
packages/create-artubeplate/      the scaffolder
  template/                       the showcase game = what gets scaffolded (a workspace member)
  template-lines/                 the plain lines game, scaffolded for a math that pays on lines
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
pnpm e2e              # Playwright on the mock RGS, with the checklist report
pnpm math:check       # validate the showcase math
pnpm math:generate    # regenerate the showcase math (Monte-Carlo, RTP pinned to 96.20)
```

Play another math folder of the showcase's book format without copying it:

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
