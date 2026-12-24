# Assets

How art and sound get from `raw-assets/` to the player, what the kit does to make them small and
cheap to draw, and how to check it. The short version is in the template README
([Art and sound: the asset pipeline](../packages/create-artubeplate/template/README.md#art-and-sound-the-asset-pipeline)).
Stories: the **Assets** group of the storybook.

## The pipeline

| Step | Where | What |
|---|---|---|
| Source | `raw-assets/` | png, jpg, wav, mp3, flac, ttf. Folder names carry tags in braces. |
| Build | The `artubeplate()` Vite plugin runs AssetPack. `npm run dev` watches the folder and reloads the page. `npm run build` runs it once first. | Sheets packed, images resized and recompressed, audio encoded, every name hashed |
| Output | `public/assets/` (git-ignored, with the cache folder `.assetpack/`) | Files the game ships |
| Manifest | The virtual module `artubeplate:assets` | A Pixi manifest, bundled into the JS. Not a file the game fetches. |
| Run time | `loadAssets`, `soundsFromManifest` from `@artubeplate/core/assets` | Textures through Pixi's `Assets`, sounds through zvuk |
| Baked text | `silk.config.json`, `strings.xlsx`, `theme.json` next to `vite.config.ts`, compiled by the same plugin into `public/assets/i18n/` | `.silk` bundles and atlas pages, every name hashed, listed as `assets.silk`. Loaded with `loadBakedText`. See [FONTS.md](./FONTS.md#baked-localized-text). |

No `raw-assets/` folder: no pipeline, and the module is an empty manifest. The pipeline needs the
`@assetpack/core` package (in the template's `devDependencies`). There is no command that runs it
outside Vite. No `silk.config.json`: no baked text step, and `@pixi-silk/compiler` is not loaded.

## Folder and file tags

A tag goes in the folder or file name: `symbols{tps}`, `logo{fix}.png`. Tags combine:
`game{m}/logo{fix}/`.

| Tag | Does | Checked |
|---|---|---|
| `{m}` | The folder is a manifest bundle of that name. Files outside any `{m}` folder go to the bundle `default`. | Run here |
| `{tps}` | The pngs inside are packed into one spritesheet named after the folder. A frame keeps its file name without the extension: `Texture.from('sym-H1')`. | Run here |
| `{fix}` | One size only (@1x). For art drawn at its pixel size, a logo for instance. | Run here |
| `{nc}` | No recompression: a png stays a png, with no webp and no avif. Still resized. | Run here |
| `{wf}` | A ttf or otf becomes woff2. `loadAssets` registers it: the family is the file name, the weight `normal`. See [FONTS.md](./FONTS.md#ship-the-font). | Run here (ttf) |
| `{nomip}` | No @0.5x copy is made by the resize step. | Read in AssetPack's source |
| `{mIgnore}` | Processed, and left out of the manifest. | Read in AssetPack's source |
| `{ignore}` | Skipped. | Read in AssetPack's source |
| `{copy}` | Copied as it is. Every pipe is skipped, the hash too: the name is not safe for the CDN. | Read in AssetPack's source |

`*.md`, `*.txt`, `*.psd` and `.DS_Store` files are ignored: keep notes and sources next to the art.

## What a file becomes

Measured on a trial run of the kit's own configuration.

| Source | Output | Size |
|---|---|---|
| `game{m}/bg/bg-base.jpg`, 2560×1600, 78 KB | `bg-base-<hash>.webp` | 47 KB |
| | `bg-base-<hash>.avif` | 29 KB |
| | `bg-base-<hash>@0.5x.webp` | 17 KB |
| | `bg-base-<hash>@0.5x.avif` | 12 KB |
| `game{m}/symbols{tps}/` (three pngs, 91 KB) | `symbols-<hash>.webp` + `.webp.json` | 26 KB |
| | `symbols-<hash>.avif` + `.avif.json` | 16 KB |
| | the same two at `@0.5x` | 12 KB, 9 KB |
| `game{m}/logo{fix}/logo.png`, 4.6 KB | `logo-<hash>.webp`, `logo-<hash>.avif` | 2.7 KB, 1.8 KB |
| `game{m}/ui{nc}/keep-png.png` | `keep-png-<hash>.png`, `keep-png-<hash>@0.5x.png` | |
| `game{m}/fonts/Trial{wf}.ttf`, 751 KB | `Trial-<hash>.woff2` | 313 KB |
| `audio{m}/music/base.mp3`, 2.3 MB | `base-<hash>.webm`, `base-<hash>.mp3` | 926 KB, 1.55 MB |
| `audio{m}/reels/reel-stop.1.wav`, 14 KB | `reel-stop.1-<hash>.webm`, `.mp3` | 2.4 KB, 2.9 KB |

## Image formats

The game ships webp and avif. A png or jpg in `raw-assets/` is a source and does not reach
`public/assets/`.

| Format | Settings | Loaded by |
|---|---|---|
| avif | quality 80, 4:4:4 | Pixi, where the browser decodes it |
| webp | quality 90, alpha untouched | Pixi everywhere else, and every `<img>` |

Pixi's order of preference is avif, webp, png, jpg. For an image in the DOM (a HUD card, the
rules window) take the webp:

```ts
import assets from 'artubeplate:assets';
import { imageUrl } from '@artubeplate/core/assets';

const card = imageUrl(assets, 'card-buy');   // 'assets/game/ui/card-buy-<hash>.webp', or undefined
```

## Resolutions

Every image is written at @1x (the size you drew it) and @0.5x. `{fix}` keeps @1x only.

`loadAssets` picks one size for the device, once, at the first call:

```ts
import assets from 'artubeplate:assets';
import { manifestResolutions, textureResolutionFor } from '@artubeplate/core/assets';

const sizes = manifestResolutions(assets);       // [0.5, 1]
const picked = textureResolutionFor(sizes);      // 0.5 or 1 on this device
```

The rule: take the device's **screen** (not the window) in device pixels, with the pixel ratio
capped at `maxDpr`. Compare it with the screen the @1x art is drawn for (`reference`), long side
with long side, short side with short side, and keep the smaller ratio. Pick the smallest size
that is at least `tolerance` times that ratio.

| Device | Ratio | Picked |
|---|---|---|
| Phone, 390×844 at 3x | 0.54 | @0.5x |
| Phone, 430×932 at 3x | 0.60 | @0.5x |
| Laptop, 1366×768 at 1x | 0.53 | @0.5x |
| Tablet, 768×1024 at 2x | 0.80 | @1x |
| Monitor, 1920×1080 at 1x | 0.75 | @1x |
| Laptop, 1440×900 at 2x | 1.13 | @1x |

| Option of `loadAssets` | Default | |
|---|---|---|
| `reference` | `[2560, 1440]` | The screen your @1x art fills, either way up. Set it if you draw for another size. |
| `maxDpr` | 2 | Keep it equal to the stage's `maxResolution`. |
| `tolerance` | 0.8 | 0.8 lets art be drawn up to a quarter larger than its pixels. 1 never stretches. |
| `resolution` | the pick | Force a size: `1` for a screenshot build, `0.5` to test the small art. |

Facts, checked on a phone profile (390×844 at 3x):

- Images were requested as `@0.5x` avif. A `{fix}` image came at @1x.
- A texture keeps its size in stage units: `bg-base` is 2560×1600 at both sizes (1280×800 pixels
  at @0.5x). Layout code does not change.
- A 2560×1440 background is 14 MB of GPU memory at @1x and 3.5 MB at @0.5x (width × height × 4
  bytes).
- The pick is made once. A later `loadAssets` call loads at the same size.

## Hashing and the CDN

The Artube CDN serves every file with a year-long immutable cache. A changed file must have a new
name, or players keep the old one.

| File | Hashed by | Safe |
|---|---|---|
| Anything in `raw-assets/` | AssetPack (`bg-base-TQ55kQ.webp`) | Yes |
| Baked text from `silk.config.json` | The plugin (`en-3f9a0c1b2d.silk`, `atlas/latin-0-ce6cb816e5.webp`) | Yes |
| Anything you `import` (CSS, fonts from `@fontsource`, `?url` imports) | Vite | Yes |
| The manifest | It is inside the hashed JS | Yes |
| Files in `public/` other than `assets/` | Nobody | No: give each new version a new name |
| A `{copy}` file | Nobody | No |

All URLs are relative to the page (`assets/...`, Vite `base: './'`), because the game is served
from `/<publicGameId>/` on the CDN. Do not start a path with `/`. Do not override Vite's
`assetFileNames` or `entryFileNames`.

## The manifest module

```ts
import assets from 'artubeplate:assets';
```

The type comes from `src/vite-env.d.ts` in the template (`AssetsManifest` of Pixi). One entry:

```json
{
  "alias": ["game/bg/bg-base.jpg", "game/bg/bg-base", "bg-base.jpg", "bg-base"],
  "src": ["game/bg/bg-base-TQ55kQ.webp", "game/bg/bg-base-g2n7rw.avif", "game/bg/bg-base-d8PnPQ@0.5x.webp", "game/bg/bg-base-7b8XHw@0.5x.avif"]
}
```

- The short alias (`bg-base`) is the file name without folders and extension. Give every file a
  name of its own, or use the long alias (`game/bg/bg-base`). Two files of one name in two
  folders were not run here.
- A sheet's alias is its folder (`symbols`). Its frames are reached by their own names.
- In dev, a change under `raw-assets/` rebuilds the manifest and reloads the page.
- With a `silk.config.json` the module has one more key, `silk`, beside `bundles`: the baked
  text's bundles, pages and theme ([FONTS.md](./FONTS.md#build)). Code that reads `bundles` sees
  no change, and `loadAssets` never loads them.

| Helper (`@artubeplate/core/assets`) | Gives |
|---|---|
| `loadAssets(manifest, options)` | Loads texture bundles |
| `soundsFromManifest(manifest)` | The sounds as zvuk entries |
| `imageUrl(manifest, alias)` | A URL for the DOM |
| `textureManifest(manifest)` | The manifest without its audio |
| `manifestResolutions(manifest)` | The sizes it holds |
| `textureResolutionFor(sizes, options)` | The size a device needs |
| `loadBakedText(manifest, options)` | The baked text of one locale, with its fallback chain |
| `localeChain(wanted, available, fallback)` | The codes to try, best first |

## Audio

Every sound is written twice. The game plays the Opus where the browser can, the mp3 elsewhere.

| | Opus (webm) | mp3 | Channels |
|---|---|---|---|
| Effects | 64 kbps | 96 kbps | mono |
| Anything under a `music/` folder | 64 kbps | 128 kbps | stereo |

```ts
import assets from 'artubeplate:assets';
import { soundsFromManifest } from '@artubeplate/core/assets';

createArtubeGame({
  audio: { sounds: soundsFromManifest(assets), bgm: 'base' },
  // ...
});
```

Naming (the folder is the bus, `name.1.wav` and `name.2.wav` are variants, `base.intro`,
`base.loop`, `base.outro` are stems): the [Sound](../packages/create-artubeplate/template/README.md#sound)
section of the template README.

- Every sound in the manifest starts downloading at boot. There is no bundle split for audio.
- Sounds do not hold the loader, and they do not go through `loadAssets`.
- A sound that is not loaded yet is skipped with one warning. The music starts on the first tap,
  when it is loaded.
- Music is most of the download. The showcase's two tracks are 1.8 MB as Opus and 2.9 MB as mp3.
  Its 16 effects are 164 KB.
- Do not import a sound as a `data:` URL: the engine picks the codec by the file extension. The
  template's `assetsInlineLimit` guards this.

## Loading

```ts
// main.ts
import assets from 'artubeplate:assets';
import { createArtubeGame } from '@artubeplate/core';
import { loadAssets } from '@artubeplate/core/assets';
import { Sprite, Texture } from 'pixi.js';

createArtubeGame({
  // config, interpretBook, phases, audio
  loader: { manual: true },
  mountView: async (host, ctx) => {
    await loadAssets(assets, {
      bundles: ['game'],
      onProgress: (p) => ctx.loader.setProgress?.(0.7 + 0.2 * p),
    });
    const bg = new Sprite(Texture.from('bg-base'));
    // build the scene, then:
    void ctx.loader.done();
  },
});
```

| Fact | Value |
|---|---|
| `bundles` omitted | Every bundle that has textures or data loads. Name the bundles to keep one for later. |
| `onProgress` | 0 to 1 over the bundles of this call. In the trial the first report was 0.14, the last 1. |
| The loader | The core moves it to 0.7 before `mountView` and to 0.9 after. Map your progress in between. See [LOADER.md](./LOADER.md). |
| `loader: { manual: true }` | You call `ctx.loader.done()`. Without it the core calls it when `mountView` resolves. |
| Base path | `assets`, relative to the page. If you change `output` in the plugin, pass the same `basePath` to `loadAssets`, `soundsFromManifest` and `imageUrl`. |

### Load a bundle later

Put the art of a bonus in a folder of its own, `bonus{m}/`, and leave it out of the first call.

```ts
// at boot
await loadAssets(assets, { bundles: ['game'] });

// in the background, after the loader has gone
const bonusReady = loadAssets(assets, { bundles: ['bonus'] });

// before the bonus scene is built
await bonusReady;
```

The second call uses the size and the format of the first.

## Plugin options

```ts
// vite.config.ts
import { artubeplate } from '@artubeplate/core/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    artubeplate({
      assets: {
        resolutions: { default: 1, low: 0.5 },
        images: { avif: { quality: 70 }, png: true },
        audio: { music: { opus: 96, mp3: 160 } },
      },
    }),
  ],
});
```

| Option | Default | |
|---|---|---|
| `entry` | `raw-assets` | The source folder, relative to the Vite root |
| `output` | `assets` | Inside Vite's public folder |
| `resolutions` | `{ default: 1, low: 0.5 }` | The sizes written |
| `images` | webp and avif | Per format: `true`, `false`, or sharp's options merged over the kit's. `png: true` or `jpg: true` ships that format as well. |
| `audio` | see [Audio](#audio) | Bitrates in kbps, for `effects` and `music` |
| `pipes` | none | AssetPack pipes that run after the kit's own, for a file type the kit does not handle (a bitmap-font pipe, a packer of yours). |
| `assetpack` | none | AssetPack config spread over the kit's. A `pipes` array here **replaces** the kit's pipes: to add one, use `pipes`. |
| `assets: false` | | No pipeline |

Baked text has its own key, `silk`. It runs when its config file exists.

```ts
artubeplate({ silk: { strings: 'i18n/strings.xlsx', theme: 'i18n/theme.json' } })
```

| `silk` option | Default | |
|---|---|---|
| `config` | `silk.config.json` | Relative to the Vite root. No file, no step. |
| `strings` | `strings.xlsx` next to the config | |
| `theme` | `theme.json` next to the config | It ships in the manifest too |
| `allowCsv` | `false` | Accept a UTF-8 CSV with a byte order mark, as `silk compile --allow-csv` |
| `output` | `i18n` | Inside the assets output: `public/assets/i18n`. Do not name a `raw-assets/` folder the same. |
| `dts` | `src/silk-messages.d.ts` | The typed keys. `false`: not written. |
| `silk: false` | | No step |

The step owns its folder: a file there named like `name-<10 hex digits>.silk` (or `.webp`, `.png`)
that the last compile did not write is removed.

## Run-time optimisations

| Optimisation | Where | On by default | You do |
|---|---|---|---|
| The right texture size per device | `loadAssets` | Yes | Nothing |
| The painted bar kept as textures | Silk HUD, `paint.theme.cache` | Yes | Nothing |
| The game frozen under the menu | `freezeGame`, `@artubeplate/core/menu` | Yes, for the canvas menu | Use it for a modal of your own |
| The blurred backdrop of a prompt screen baked once | `BonusIntroScene`, `TotalWinScene`, `@artubeplate/core/scenes` | Yes | Nothing |
| Sticker outlines baked into the art | `StickerBakery`, `@artubeplate/core/fx` | No | Bake under the loader |
| Glyphs in one shared atlas | pixi-silk text | Yes | Pre-bake under the loader ([FONTS.md](./FONTS.md#pre-bake-under-the-loader)) |
| Renderer resolution capped | `pixi: { maxResolution }`, default 2 | Yes | Nothing |
| Frames drawn only when something changed | `pixi: { renderOnDemand: true }` | No | Hold the stage while you animate between rounds |
| Preset for weak devices | `pixi: { lowEnd: true }` | No | Decide when to turn it on |
| A container kept as a texture | Pixi's `cacheAsTexture` | No | Your own static groups |

### Keep a static group as a texture

A group that does not change between frames can be drawn once. Measured in the story
**Assets / Texture caches and bakes**:

| Board | Live | `cacheAsTexture` | One baked picture |
|---|---|---|---|
| 24 pieces, each with a blurred glow | 217 draw calls | 1 | 1 |
| 24 pieces, no filters | 50 | 2 | 1 |
| 60 pieces, each with a blurred glow | 541 | 3 | 1 |

```ts
import { Rectangle } from 'pixi.js';

// a paytable, a frame, a board at rest
panel.boundsArea = new Rectangle(-w / 2 - 40, -h / 2 - 40, w + 80, h + 80);   // room for glows
panel.cacheAsTexture({ resolution: ctx.stage!.resolution, antialias: true });

// after a change inside it
panel.updateCacheTexture();

// before it animates piece by piece
panel.cacheAsTexture(false);
```

| Use | When |
|---|---|
| `cacheAsTexture` | The group changes now and then. Filters inside it run only on an update. |
| `renderer.generateTexture` into one `Sprite` | The group never changes. Destroy the texture yourself. |
| Neither | The group changes every frame: you would pay the update each frame. |

- A filter that reaches outside the group's bounds is cut square without `boundsArea`.
- A cached group is a texture of its size at the given resolution. A full-screen one at 2x on a
  1440×900 laptop is 20 MB.
- The cache keeps the resolution it was made at. The Silk HUD caches again when the canvas
  resolution changes (`ctx.stage.onResize` reports it). Do the same for a group that must stay
  sharp.

### Bakes in the kit

| Bake | Does | Cost |
|---|---|---|
| `StickerBakery.bake(texture, options)` | Ink line and white border around flat art, remembered per texture and setting | A few milliseconds per 512 px piece on the CPU. Do them under the loader, a frame apart. |
| `director.snapshot()` | The screen in a new texture, for transitions and freeze frames | One render. Destroy the texture when done. |
| The backdrop of `BonusIntroScene` and `TotalWinScene` | The director's picture, greyed and blurred, baked once | The blur runs once, not every frame |
| `stickerSlap(target, options)` | The target drawn once into a texture for the slap | One render |

```ts
import { StickerBakery } from '@artubeplate/core/fx';
import { Texture } from 'pixi.js';

// in mountView, after loadAssets, before ctx.loader.done()
const bakery = new StickerBakery(ctx.stage!.app.renderer);
const stickers = new Map<string, Texture>();
for (const id of ['H1', 'H2', 'H3', 'L1', 'L2']) {
  stickers.set(id, bakery.bake(Texture.from(`sym-${id}`)));
  await new Promise(requestAnimationFrame);     // let the loader breathe
}
```

More on stickers: [SCENES.md](./SCENES.md#baked-stickers-artubeplatecorefx).

### The Silk HUD cache

Each painted group of the bar is kept as a texture and painted again only when what it shows
changed. A frame in which nothing changed draws a few sprites. Turn it off to compare:
`paint: { theme: { cache: false } }`. Figures and the rest: [SILK_HUD.md](./SILK_HUD.md#what-it-costs).

### The freeze under a modal

```ts
import { freezeGame } from '@artubeplate/core/menu';

const frozen = freezeGame(ctx.stage!, { onFreeze: (on) => scene.setIdle(!on) });
await showMyDialog();
await frozen.release();
```

The game and the bar are rendered once into a picture and stop rendering until `release()`. An
open menu holds one small blurred texture and runs no filter. Options and the order of events:
[MENU.md](./MENU.md#the-freeze).

### Draw only frames that change

```ts
createArtubeGame({
  pixi: { renderOnDemand: true },
  // ...
});
```

With the gate on, Pixi draws a frame only after a request. The ticker keeps running.

| Who asks for frames | How |
|---|---|
| The Silk HUD, the canvas menu, the dev isles, any `SilkGraphics` that is redrawn | By themselves |
| A resize, pointer and key input on the canvas | By themselves |
| Everything that moves during a round | The core: it holds the gate from the spin press to the end of the round |
| Everything that moves between rounds: an idle loop, a tween of `x` or `alpha`, a Pixi `Text` you change, Spine, particles | You |

```ts
// around anything you animate between rounds
const release = ctx.stage!.hold();
await logo.playIdle();
release();

// after a single change
title.text = 'Free spins';
ctx.stage!.invalidate();
```

- `hold()` and `invalidate()` do nothing when the gate is off, so the calls can stay in the code.
- The core holds the gate while `ui.spinning` is true, so the phases of a round need no call.
  A game that animates all the time between rounds (an idle loop on the symbols, a moving
  background) gains nothing: leave it off.
- `lowEnd: true` is pixi-silk's preset: resolution capped at 1.5, flat blocks, the gate on. The
  kit does not detect a weak device. You decide.

## Budgets and how to measure

The kit sets no budgets. These are the showcase's own figures (the template's `public/assets/`),
as a reference:

| What | Showcase |
|---|---|
| Images a phone downloads (avif, @0.5x) | 102 KB |
| Images a desktop downloads (avif, @1x) | 187 KB |
| The same as webp | 136 KB, 283 KB |
| Music, two tracks (Opus) | 1.8 MB |
| Effects, 16 sounds (Opus) | 164 KB |

### The stats isle

Open the game with `?stats=1` (any build, a real session too). On the mock RGS it is
there by default. The isle on the left edge shows:

| Meter | Is | Watch for |
|---|---|---|
| `FPS` | Frames per second | A drop during a spin or a big win |
| `MS` | CPU time of one render | A rise when a scene opens: too many objects or filters |
| `DRAWS` | Draw calls per frame | A jump: a broken batch, a filter per sprite, a mask |
| `HUD/S` | Repaints of the bar per second | Anything but 0 while nothing on the bar changes |

From code or a test:

```ts
const game = createArtubeGame({ /* ... */ });

// once the game has booted
game.isles?.renderStats?.drawCalls.value;   // per frame, averaged over half a second. null when not counted.
game.isles?.renderStats?.frameMs.value;
game.silkHud?.snapshot().repaints;
```

### What else to measure

| Question | How |
|---|---|
| What does a phone download? | DevTools, Network, a phone profile, cache off. Image names should end in `@0.5x.avif` (`{fix}` art has no `@0.5x`). |
| How big is the upload? | `npm run build`, then the size of `dist/` |
| Which texture is the largest? | The `@1x` files in `public/assets/`, by size. Width × height × 4 bytes is its GPU memory. |
| Does the first text hitch? | DevTools, Performance, CPU 4x slowdown, record from the loader's fade to the first spin |
| Is a frame drawn at rest? | With `renderOnDemand`: `ctx.stage.gate?.stats` counts rendered and skipped frames |

## Checklist before upload

- [ ] All art and sound is in `raw-assets/`. Nothing a player loads sits in `public/` under a
      name that will be reused.
- [ ] No `{copy}` tag on a file the game loads.
- [ ] Backgrounds are drawn for the `reference` screen (2560×1440 by default), or `reference` is set.
- [ ] Sprites that share a scene are in one `{tps}` folder.
- [ ] Art that must stay at its pixel size has `{fix}`.
- [ ] No two files share a short name, or the code uses the long alias.
- [ ] `loadAssets` is awaited before the first `Texture.from`.
- [ ] Bundles the first screen does not need are named in a later `loadAssets` call.
- [ ] Fonts are loaded before the first text ([FONTS.md](./FONTS.md#loading-order)).
- [ ] Bakes and glyph pre-bakes run before `ctx.loader.done()`.
- [ ] On a phone profile only `@0.5x` images load (and `{fix}` art).
- [ ] `?stats=1`: `DRAWS` and `MS` are steady at rest and through a spin, and `HUD/S` is 0 at rest.
- [ ] `npm run build` output has a hash in every file name, and `index.html` uses relative paths.
- [ ] With baked text: `npm run build` logs every locale and no warning you did not expect. With
      `?lng=ar`, `ar-<hash>.silk` and its pages load, and the default locale's bundle only if `ar`
      lacks keys (DevTools, Network).
- [ ] The build is a plain build, not `build:demo`.
- [ ] The three thumbnails are in `thumbnails/`, each with the game's exact title on it: 301×180
      (PNG or JPEG, at most 50 KB) and 400×535 (PNG or JPEG, at most 100 KB), both with their
      source PSD, and 56×56 as PNG. `node tools/thumbnails/check-thumbnails.mjs <dir>` (in the
      artubeplate repository) reads the pixel size, the format and the weight of each file and
      exits with 1 when one is off; `make-thumbnails.mjs` beside it renders all three from a
      running build, or the icon alone from art you have (`--icon-from <image> --title "…"`).

## Stories

| Story | Shows |
|---|---|
| Assets / Which texture size a device loads | `textureResolutionFor` for a device, with the reference screen, the cap and the tolerance as controls |
| Assets / Texture caches and bakes | The same board live, cached and baked, with draw calls and render time |
