# Assets

Put art and sound in `raw-assets/`. The `artubeplate()` Vite plugin runs AssetPack over the
folder, and the game loads the result through a manifest module.

```ts
import assets from 'artubeplate:assets';
import { createArtubeGame } from '@artubeplate/core';
import { loadAssets, soundsFromManifest } from '@artubeplate/core/assets';
import { Sprite, Texture } from 'pixi.js';

createArtubeGame({
  audio: { sounds: soundsFromManifest(assets), bgm: 'base' },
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

## The pipeline

| Step | Where | What |
|---|---|---|
| Source | `raw-assets/` | png, jpg, wav, mp3, flac, ttf. Folder names carry tags in braces. |
| Build | The `artubeplate()` Vite plugin. `npm run dev` watches the folder and reloads the page. `npm run build` runs it once first. | Sheets packed, images resized and recompressed, audio encoded, every name hashed |
| Output | `public/assets/`, git-ignored, with the cache folder `.assetpack/` | The files the game ships |
| Manifest | The virtual module `artubeplate:assets` | A Pixi manifest, bundled into the JS |
| Run time | `loadAssets`, `soundsFromManifest` from `@artubeplate/core/assets` | Textures through Pixi's `Assets`, sounds through zvuk |
| Baked text | `silk.config.json`, `strings.xlsx`, `theme.json` next to `vite.config.ts` | `.silk` bundles and atlas pages in `public/assets/i18n/`, listed as `assets.silk`. See [FONTS.md](./FONTS.md#baked-localized-text). |

Without a `raw-assets/` folder the module is an empty manifest. The pipeline needs
`@assetpack/core`, which is in the template's `devDependencies`. No command runs it outside Vite.

## Folder and file tags

A tag goes in the folder or file name: `symbols{tps}`, `logo{fix}.png`. Tags combine:
`game{m}/logo{fix}/`.

| Tag | Does |
|---|---|
| `{m}` | The folder is a manifest bundle of that name. Files outside any `{m}` folder go to the bundle `default`. |
| `{tps}` | The pngs inside are packed into one spritesheet named after the folder. A frame keeps its file name without the extension: `Texture.from('sym-H1')`. |
| `{fix}` | One size only (@1x), for art drawn at its pixel size. |
| `{nc}` | No recompression: a png stays a png. Still resized. |
| `{wf}` | A ttf or otf becomes woff2. `loadAssets` registers it: the family is the file name, the weight `normal`. See [FONTS.md](./FONTS.md#ship-the-font). |
| `{nomip}` | No @0.5x copy. |
| `{mIgnore}` | Processed, and left out of the manifest. |
| `{ignore}` | Skipped. |
| `{copy}` | Copied as it is, without a hash. The name is not safe for the CDN. |

`*.md`, `*.txt`, `*.psd` and `.DS_Store` files are ignored.

## What a file becomes

| Source | Output |
|---|---|
| `game{m}/bg/bg-base.jpg` | `bg-base-<hash>.webp`, `.avif`, and both at `@0.5x` |
| `game{m}/symbols{tps}/` | `symbols-<hash>.webp` + `.webp.json`, `.avif` + `.avif.json`, and both at `@0.5x` |
| `game{m}/logo{fix}/logo.png` | `logo-<hash>.webp`, `logo-<hash>.avif` |
| `game{m}/ui{nc}/keep-png.png` | `keep-png-<hash>.png`, `keep-png-<hash>@0.5x.png` |
| `game{m}/fonts/Trial{wf}.ttf` | `Trial-<hash>.woff2` |
| `audio{m}/music/base.mp3` | `base-<hash>.webm`, `base-<hash>.mp3` |

## Image formats

The game ships webp and avif. A png or jpg in `raw-assets/` is a source and does not reach
`public/assets/`.

| Format | Settings | Loaded by |
|---|---|---|
| avif | quality 80, 4:4:4 | Pixi, where the browser decodes it |
| webp | quality 90, alpha untouched | Pixi everywhere else, and every `<img>` |

For an image in the DOM take the webp:

```ts
import { imageUrl } from '@artubeplate/core/assets';

const card = imageUrl(assets, 'card-buy');   // 'assets/game/ui/card-buy-<hash>.webp', or undefined
```

## Resolutions

Every image is written at @1x, the size you drew it, and at @0.5x. `loadAssets` picks one size for
the device at the first call. Later calls load at the same size.

```ts
import { manifestResolutions, textureResolutionFor } from '@artubeplate/core/assets';

const sizes = manifestResolutions(assets);       // [0.5, 1]
const picked = textureResolutionFor(sizes);      // 0.5 or 1 on this device
```

The rule: take the device's screen in device pixels, with the pixel ratio capped at `maxDpr`.
Compare it with `reference`, long side with long side and short side with short side, and keep the
smaller ratio. Pick the smallest size that is at least `tolerance` times that ratio.

| Device | Ratio | Picked |
|---|---|---|
| Phone, 390×844 at 3x | 0.54 | @0.5x |
| Laptop, 1366×768 at 1x | 0.53 | @0.5x |
| Tablet, 768×1024 at 2x | 0.80 | @1x |
| Monitor, 1920×1080 at 1x | 0.75 | @1x |

| Option of `loadAssets` | Default | What it does |
|---|---|---|
| `reference` | `[2560, 1440]` | The screen your @1x art fills, either way up. |
| `maxDpr` | 2 | Keep it equal to the stage's `maxResolution`. |
| `tolerance` | 0.8 | 0.8 lets art be drawn up to a quarter larger than its pixels. |
| `resolution` | the pick | Force a size. |

A texture keeps its size in stage units at both sizes, so layout code does not change. GPU memory
is width × height × 4 bytes: a 2560×1440 background is 14 MB at @1x and 3.5 MB at @0.5x.

## Hashing and the CDN

The Artube CDN serves every file with a year-long immutable cache. A changed file must have a new
name, or players keep the old one.

| File | Hashed by |
|---|---|
| Anything in `raw-assets/` | AssetPack (`bg-base-TQ55kQ.webp`) |
| Baked text from `silk.config.json` | The plugin (`en-3f9a0c1b2d.silk`) |
| Anything you `import` (CSS, fonts from `@fontsource`, `?url` imports) | Vite |
| The manifest | It is inside the hashed JS |
| Files in `public/` other than `assets/` | Nobody. Give each new version a new name. |
| A `{copy}` file | Nobody |

All URLs are relative to the page (`assets/...`, Vite `base: './'`), because the game is served
from `/<publicGameId>/` on the CDN. Do not start a path with `/`. Do not override Vite's
`assetFileNames` or `entryFileNames`.

## The manifest module

```ts
import assets from 'artubeplate:assets';
```

The type comes from `src/vite-env.d.ts` in the template. One entry:

```json
{
  "alias": ["game/bg/bg-base.jpg", "game/bg/bg-base", "bg-base.jpg", "bg-base"],
  "src": ["game/bg/bg-base-TQ55kQ.webp", "game/bg/bg-base-g2n7rw.avif", "game/bg/bg-base-d8PnPQ@0.5x.webp", "game/bg/bg-base-7b8XHw@0.5x.avif"]
}
```

- The short alias (`bg-base`) is the file name without folders and extension. Give every file a
  name of its own, or use the long alias (`game/bg/bg-base`).
- A sheet's alias is its folder (`symbols`). Its frames are reached by their own names.
- With a `silk.config.json` the module has one more key, `silk`, beside `bundles`
  ([FONTS.md](./FONTS.md#build)). `loadAssets` does not load it.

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

| Kind | Opus (webm) | mp3 | Channels |
|---|---|---|---|
| Effects | 64 kbps | 96 kbps | mono |
| Anything under a `music/` folder | 64 kbps | 128 kbps | stereo |

The folder is the bus. `name.1.wav` and `name.2.wav` are variants. `base.intro`, `base.loop` and
`base.outro` are stems. See the
[Sound](../packages/create-artubeplate/template/README.md#sound) section of the template README.

- Every sound in the manifest starts downloading at boot. Audio has no bundle split.
- Sounds do not hold the loader and do not go through `loadAssets`.
- A sound that is not loaded yet is skipped with one warning. The music starts on the first tap,
  when it is loaded.
- Do not import a sound as a `data:` URL: the engine picks the codec by the file extension. The
  template's `assetsInlineLimit` guards this.

## Loading

| Fact | Value |
|---|---|
| `bundles` omitted | Every bundle that has textures or data loads. |
| `onProgress` | 0 to 1 over the bundles of this call. |
| The loader | The core moves it to 0.7 before `mountView` and to 0.9 after. Map your progress in between. See [LOADER.md](./LOADER.md). |
| `loader: { manual: true }` | You call `ctx.loader.done()`. Without it the core calls it when `mountView` resolves. |
| Base path | `assets`, relative to the page. If you change `output` in the plugin, pass the same `basePath` to `loadAssets`, `soundsFromManifest` and `imageUrl`. |

### Load a bundle later

Put the art of a bonus in a folder of its own, `bonus{m}/`, and leave it out of the first call.

```ts
await loadAssets(assets, { bundles: ['game'] });                 // at boot
const bonusReady = loadAssets(assets, { bundles: ['bonus'] });   // after the loader has gone
await bonusReady;                                                // before the bonus scene is built
```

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

| Option | Default | What it does |
|---|---|---|
| `entry` | `raw-assets` | The source folder, relative to the Vite root |
| `output` | `assets` | Inside Vite's public folder |
| `resolutions` | `{ default: 1, low: 0.5 }` | The sizes written |
| `images` | webp and avif | Per format: `true`, `false`, or sharp's options merged over the kit's. `png: true` or `jpg: true` ships that format as well. |
| `audio` | see [Audio](#audio) | Bitrates in kbps, for `effects` and `music` |
| `pipes` | none | AssetPack pipes that run after the kit's own |
| `assetpack` | none | AssetPack config spread over the kit's. A `pipes` array here replaces the kit's pipes. |
| `assets: false` | | No pipeline |

Baked text has its own key, `silk`. It runs when its config file exists.

```ts
artubeplate({ silk: { strings: 'i18n/strings.xlsx', theme: 'i18n/theme.json' } })
```

| `silk` option | Default | What it does |
|---|---|---|
| `config` | `silk.config.json` | Relative to the Vite root. No file, no step. |
| `strings` | `strings.xlsx` next to the config | |
| `theme` | `theme.json` next to the config | It ships in the manifest too |
| `allowCsv` | `false` | Accept a UTF-8 CSV with a byte order mark |
| `output` | `i18n` | Inside the assets output. Do not give a `raw-assets/` folder the same name. |
| `dts` | `src/silk-messages.d.ts` | The typed keys. `false`: not written. |
| `silk: false` | | No step |

The step owns its folder. It removes a file there named like `name-<10 hex digits>.silk` (or
`.webp`, `.png`) that the last compile did not write.

## Run-time optimisations

| Optimisation | Where | On by default | You do |
|---|---|---|---|
| The right texture size per device | `loadAssets` | Yes | Nothing |
| The painted bar kept as textures | Silk HUD, `paint.theme.cache` ([SILK_HUD.md](./SILK_HUD.md#what-it-costs)) | Yes | Nothing |
| The game frozen under the menu | `freezeGame`, `@artubeplate/core/menu` ([MENU.md](./MENU.md#the-freeze)) | Yes, for the canvas menu | Use it for a modal of your own |
| The blurred backdrop of a prompt screen baked once | `BonusIntroScene`, `TotalWinScene` | Yes | Nothing |
| Sticker outlines baked into the art | `StickerBakery`, `@artubeplate/core/fx` | No | Bake under the loader |
| Glyphs in one shared atlas | pixi-silk text | Yes | Pre-bake under the loader ([FONTS.md](./FONTS.md#pre-bake-under-the-loader)) |
| Renderer resolution capped | `pixi: { maxResolution }`, default 2 | Yes | Nothing |
| Frames drawn only when something changed | `pixi: { renderOnDemand: true }` | No | Hold the stage while you animate between rounds |
| Preset for weak devices | `pixi: { lowEnd: true }` | No | Decide when to turn it on |
| WebGL1 and Canvas 2D where there is no WebGL2 | The renderer ladder ([RENDERERS.md](./RENDERERS.md)) | Yes | Read `ctx.renderer.lowEnd` and drop heavy effects |
| A container kept as a texture | Pixi's `cacheAsTexture` | No | Your own static groups |

### Keep a static group as a texture

Measured in the story **Assets / Texture caches and bakes**, in draw calls:

| Board | Live | `cacheAsTexture` | One baked picture |
|---|---|---|---|
| 24 pieces, each with a blurred glow | 217 | 1 | 1 |
| 24 pieces, no filters | 50 | 2 | 1 |
| 60 pieces, each with a blurred glow | 541 | 3 | 1 |

```ts
import { Rectangle } from 'pixi.js';

panel.boundsArea = new Rectangle(-w / 2 - 40, -h / 2 - 40, w + 80, h + 80);   // room for glows
panel.cacheAsTexture({ resolution: ctx.stage!.resolution, antialias: true });

panel.updateCacheTexture();     // after a change inside it
panel.cacheAsTexture(false);    // before it animates piece by piece
```

| Use | When |
|---|---|
| `cacheAsTexture` | The group changes now and then. Filters inside it run only on an update. |
| `renderer.generateTexture` into one `Sprite` | The group does not change. Destroy the texture yourself. |
| Neither | The group changes every frame. |

- Without `boundsArea`, a filter that reaches outside the group's bounds is cut square.
- A full-screen cached group at 2x on a 1440×900 laptop is 20 MB.
- The cache keeps the resolution it was made at. `ctx.stage.onResize` reports a change. Cache
  again then.

### Bakes in the kit

| Bake | Does | Cost |
|---|---|---|
| `StickerBakery.bake(texture, options)` | Ink line and white border around flat art, remembered per texture and setting | CPU work per piece. Do them under the loader, a frame apart. |
| `director.snapshot()` | The screen in a new texture | One render. Destroy the texture when done. |
| The backdrop of `BonusIntroScene` and `TotalWinScene` | The director's picture, greyed and blurred | The blur runs once |
| `stickerSlap(target, options)` | The target drawn once into a texture | One render |

```ts
import { StickerBakery } from '@artubeplate/core/fx';
import { Texture } from 'pixi.js';

// in mountView, after loadAssets, before ctx.loader.done()
const bakery = new StickerBakery(ctx.stage!.app.renderer);
const stickers = new Map<string, Texture>();
for (const id of ['H1', 'H2', 'H3', 'L1', 'L2']) {
  stickers.set(id, bakery.bake(Texture.from(`sym-${id}`)));
  await new Promise(requestAnimationFrame);
}
```

More on stickers: [SCENES.md](./SCENES.md#baked-stickers-artubeplatecorefx).

### Draw only frames that change

```ts
createArtubeGame({ pixi: { renderOnDemand: true } });
```

With the gate on, Pixi draws a frame only after a request. The ticker keeps running.

| Who asks for frames | How |
|---|---|
| The Silk HUD, the canvas menu, the dev isles, any `SilkGraphics` that is redrawn | By themselves |
| A resize, pointer and key input on the canvas | By themselves |
| Everything that moves during a round | The core holds the gate while `ui.spinning` is true |
| Everything that moves between rounds: an idle loop, a tween, a Pixi `Text` you change, Spine, particles | You |

```ts
const release = ctx.stage!.hold();    // around anything you animate between rounds
await logo.playIdle();
release();

title.text = 'Free spins';            // after a single change
ctx.stage!.invalidate();
```

- `hold()` and `invalidate()` do nothing when the gate is off.
- A game that animates all the time between rounds gains nothing. Leave the gate off.
- `lowEnd: true` is pixi-silk's preset, with the gate on. The kit does not detect a weak device.

## Budgets and how to measure

The kit sets no budgets.

### The stats isle

Open the game with `?stats=1`. On the mock RGS it is there by default.

| Meter | Is | Watch for |
|---|---|---|
| `FPS` | Frames per second | A drop during a spin or a big win |
| `MS` | CPU time of one render | A rise when a scene opens |
| `DRAWS` | Draw calls per frame | A jump: a broken batch, a filter per sprite, a mask |
| `HUD/S` | Repaints of the bar per second | Anything but 0 while nothing on the bar changes |

From code or a test, once the game has booted:

```ts
game.isles?.renderStats?.drawCalls.value;   // null when not counted
game.isles?.renderStats?.frameMs.value;
game.silkHud?.snapshot().repaints;
```

### What else to measure

| Question | How |
|---|---|
| What does a phone download? | DevTools, Network, a phone profile, cache off. Image names should end in `@0.5x.avif`, except `{fix}` art. |
| How big is the upload? | `npm run build`, then the size of `dist/` |
| Which texture is the largest? | The `@1x` files in `public/assets/`, by size |
| Does the first text hitch? | DevTools, Performance, CPU 4x slowdown, record from the loader's fade to the first spin |
| Is a frame drawn at rest? | With `renderOnDemand`: `ctx.stage.gate?.stats` counts rendered and skipped frames |

## Checklist before upload

- [ ] All art and sound is in `raw-assets/`. No file a player loads is in `public/` under a name
      that will be reused.
- [ ] Fonts are loaded before the first text ([FONTS.md](./FONTS.md#loading-order)).
- [ ] Bakes and glyph pre-bakes run before `ctx.loader.done()`.
- [ ] On a phone profile only `@0.5x` images load, and `{fix}` art.
- [ ] `?stats=1`: `DRAWS` and `MS` are steady at rest and through a spin, and `HUD/S` is 0 at rest.
- [ ] `npm run build` output has a hash in every file name, and `index.html` uses relative paths.
- [ ] The build is a plain build, not `build:demo`.
- [ ] The three thumbnails are in `thumbnails/`, each with the game's exact title on it: 301×180
      (PNG or JPEG, at most 50 KB) and 400×535 (PNG or JPEG, at most 100 KB), both with their
      source PSD, and 56×56 as PNG. `node tools/thumbnails/check-thumbnails.mjs <dir>` checks
      the pixel size, the format and the weight of each file.
