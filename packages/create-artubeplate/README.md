# create-artubeplate

Scaffolds a slot game for the Artube RGS on
[`@artubeplate/core`](https://github.com/schmooky/artubeplate/tree/main/packages/core), with the
showcase math or your own.

```bash
npm create artubeplate@latest my-game
# or with your math:
npm create artubeplate@latest my-game -- --math ./path/to/math --game-server-id <gameServerId>

cd my-game
npm install
npm run math:check   # the checks Artube Hub runs on upload
npm run dev          # plays on a local mock RGS that draws from math/
```

`pnpm create artubeplate my-game` and `yarn create artubeplate my-game` work too.

## Options

| Option | What it does |
|---|---|
| `--math <dir>` | Uses this math instead of the showcase math. An Artube upload set (`index.json` with `settings`) is copied into `math/`, only the files `index.json` references. A Stake Engine `publish_files` folder is staged in `math-stake/`. Convert it after install with `npm run math:from-stake -- math-stake --out math`. |
| `--template <ways\|lines>` | The game to start from. Default: `lines` for a math that pays on lines or a Stake folder, `ways` (Artube Rush) with no `--math` or for a math with cascades or ways. |
| `--game-server-id <id>` | Writes `VITE_GAME_SERVER_ID` to `.env`, a fallback for the hub's `game` parameter. An Artube launch URL carries it as `?gameId=`, which wins. |
| `--core <spec>` | The `@artubeplate/core` to depend on. Default: the published `^3.0.0`. A packed `.tgz` is copied into the project's `vendor/` and written as `file:vendor/<name>.tgz`, which installs on any machine. A folder is written as an absolute `file:` path, which installs on this machine only. |
| `-y`, `--yes` | No prompts. |

## What you get

| Part | What it is |
|---|---|
| The game | Artube Rush, a portrait first 6×5 ways slot on pixi-reels: cascades, a multiplier trail, framed symbols that turn Wild, free spins with retriggers and a feature buy. Its paytable, mode cards and rules are read from the math's `settings.config`. |
| The HUD | Bet ladder, spin and slam stop, autoplay with limits, turbo, the buy feature card, sound and music, the rules window. |
| The platform | Handled by the core: the Artube loader, `session`, free rounds campaigns, the max win modal, reconnects, error codes, one connection per session, demo sessions. |
| A mock RGS | `npm run dev` plays on it. A URL parameter sets up each scenario: `?frc=10`, `?mockError=503`, `?maxWin=500`, `?currency=demo`, `?force=buyfs:12`. |
| An asset pipeline | Over `raw-assets/`: spritesheets, @1x and @0.5x, hashed names. It ships webp and avif only. The png and jpg you drop in are sources. |
| Math scripts | `math:check`, `math:stats`, `math:config`, `math:from-stake`. |
| A build for Artube | `npm ci && npm run build` gives `dist/` with relative, hashed assets. The dev server runs on port 8080, where Hub's Play on Localhost opens the game. |

## Two games

The lines game is the plain starting point for a math that pays on lines. It reads the board, the
symbols, the paylines, the wild, the scatter and the modes from `settings.config`, and plays line
wins, wild multipliers, a scatter pay, respins and free spins from any lines book. Its symbols are
square blocks with the id on them.

Artube Rush is the example of a game built further. Its reels read its own book format: cascades
on a ways board. With `--math`, the scaffolder reads `settings.config` in `index.json`. Paylines
(`paylines` or `pays.lines`) give the lines game. `cascade` or `pays.ways` give Artube Rush. A set
with none of these, or with no config, gets the lines game. The scaffolder prints which game it
chose and why.

The README of the generated project explains its files and the path to production.

## License

MIT © Dmitry Vasiliev
