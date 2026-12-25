# {{name}}

A slot game for the Artube RGS, built on
[`@artubeplate/core`](https://github.com/schmooky/artubeplate).

```bash
npm install
npm run dev          # http://localhost:8080, on a local mock RGS that plays math/
npm run math:check   # the checks Artube Hub runs on upload
npm run build        # dist/: index.html and hashed assets, relative paths
```

This is the plain lines game: the starting point for a math that pays on lines. It reads the
board, the symbols, the paylines, the wild, the scatter and the modes from `settings.config` in
`math/index.json`, and plays each round from its book. Nothing in `src/` is written for one math.
Every symbol is a square block with its id on it. Replace the blocks with your art in
`src/scene/TypeSymbol.ts`.

Artube Rush, the other game `npm create artubeplate` gives, is the example of a game built
further: `npm create artubeplate my-game -- --template ways`.

## What it plays

| In the book | On screen |
|---|---|
| `reveal` | The reels spin and stop. The spin button or the spacebar stops them at once. |
| `reveal` with `gameType: "respin"` | The reels that changed spin again, the others hold. |
| `winInfo` | The lines are drawn on the board and the win box counts up. |
| `wilds` with `mult` | The multiplier is written on the wild. |
| `scatterWin` | The scatters light up and their pay is added. |
| `featureStart` | A card with the number of free spins. It waits for a press. |
| `freeSpinTrigger`, `freeSpinRetrigger` | A note with the spins added, and the counter goes up. |
| the last free spin | The total, on a card that waits for a press. |
| `maxWin` | The top win card. |

A win of 15 bets or more gets a card. An event the game does not know is skipped. The Stake
math-sdk dialect is read too. The formats are in
[MATH_CONTRACT.md](https://github.com/schmooky/artubeplate/blob/main/docs/MATH_CONTRACT.md).

To use other math, replace `math/` and run `npm run math:check`. A Stake Engine `publish_files`
folder goes through `npm run math:from-stake -- <folder> --out math`.

## The files

| File | What it holds |
|---|---|
| `src/main.ts` | Boot: the kit, the scene, the phases. |
| `src/config.ts` | Title, orientation (`any`), sound. |
| `src/game/model.ts` | `interpretBook`: a book becomes a round the phases can play. |
| `src/game/scenarios.ts` | Finds named rounds in the math for tests: `lineWin`, `trigger`, `respin`. |
| `src/phases/` | The round, step by step. One press skips one step ([STEPS.md](https://github.com/schmooky/artubeplate/blob/main/docs/STEPS.md)). |
| `src/scene/` | The board on pixi-reels, the symbol, the lines, the win box, the free spins counter. |
| `src/ui/` | The cards: free spins, retrigger, total, big win, top win. |
| `src/layout.ts` | Fits any board into the space the HUD leaves. |
| `src/theme.ts`, `src/timing.ts` | Colours and durations. |
| `src/locales/` | The game's words and the sample math's texts in 27 languages. |
| `src/languages.json` | The languages the game speaks. |

The game speaks a language once its file in `src/locales` translates every text, the math's
included (`math.*` keys). Scaffolded with `--math`, the game starts in English: add your math's
keys to a language's file, then its code to `src/languages.json`.
`npx artubeplate trc check` names any key still in English. See
[LANGUAGES.md](https://github.com/schmooky/artubeplate/blob/main/docs/LANGUAGES.md).

On the dev server `window.__GAME__.play('trigger')` plays a named round, and
`window.__GAME__.rounds` lists the ones found in your math.
