# Fonts and text

One option sets the font of every text. Load the font before the first text is made.

```ts
import '@fontsource/montserrat/400.css';   // bar labels
import '@fontsource/montserrat/600.css';   // roles
import '@fontsource/montserrat/700.css';   // bar values, the caption role
import '@fontsource/montserrat/800.css';   // roles
import '@fontsource/montserrat/900.css';   // roles
import { createArtubeGame } from '@artubeplate/core';
import { ensureFonts } from '@artubeplate/core/ui';

createArtubeGame({
  font: 'Montserrat, system-ui, sans-serif',
  loader: { manual: true },
  mountView: async (host, ctx) => {
    await ensureFonts(['400', '600', '700', '800', '900'].map((weight) => `${weight} 1em Montserrat`));
    // build the scene here: every text made from now on has its font
  },
});
```

## Which technique where

| Technique | Use it for | Font comes from | A change of text costs | Scaled up |
|---|---|---|---|---|
| The HUD | Balance, bet, win, menus, dialogs. You do not draw this text. | The HUD theme: `config.spec.theme.type.family` | One repaint of its group | Sharp |
| Pixi `Text` in a typography role (`label`, `textStyle`) | Titles, prompts, the win box. Text that changes a few times a round. | `configureTypography({ fontFamily })` | The string is drawn on a 2D canvas and uploaded as a texture | Soft |
| pixi-silk SDF text (`SilkText`, `drawText`) | Numbers that count every frame, text that is scaled, labels inside a shape, scripts other than Latin | The `fontFamily` you pass | New glyph instances. No upload unless a glyph is new. | Sharp |
| Pixi `BitmapText` | Many small numbers at once | A glyph atlas Pixi builds at run time from a CSS font | New quads | Soft past the atlas size |
| Baked localized text (`.silk` bundles) | Fixed strings in every language, shaped scripts, a brand font without shipping the font | Baked at build time | Digits rewritten in place | Sharp |

## Loading order

A font must be loaded before the first text that uses it is made.

| Text made before its font arrived | What happens |
|---|---|
| Pixi `Text`, `BitmapText` | Drawn in the fallback font. It stays that way. |
| `SilkText`, font not loaded at all | Drawn in the fallback, then baked and drawn again when the font arrives. |
| `drawText` in a graphic of yours, font not loaded at all | The glyphs are baked again, the graphic is not drawn again. See [Redraw on a new atlas](#redraw-on-a-new-atlas). |
| `SilkText`, `drawText`, font loaded but not the subset of the character | The fallback glyph stays in the atlas. See [Subsets](#subsets). |
| The HUD's HTML | The browser swaps it. The Silk HUD repaints on `document.fonts` `loadingdone`. |

### Ship the font

| Way | How | Weights |
|---|---|---|
| `@fontsource/<name>` | `import '@fontsource/montserrat/800.css'` in `main.ts`. Vite hashes the files. | One import per weight |
| Your own `@font-face` | A CSS file imported from `main.ts`, with `src: url('./fonts/brand-800.woff2')`. Vite hashes the file. | One rule per weight |
| A `{wf}` file in `raw-assets/` | `raw-assets/game{m}/fonts/Bangers{wf}.ttf` becomes `Bangers-<hash>.woff2`, and `loadAssets` registers it. The family is the file name. | One family at weight `normal` |

Do not put a font in `public/`. Files there keep their names, and the CDN caches by name for a
year.

### Wait for it

`ensureFonts(fonts, options)` takes CSS font shorthands (`'<weight> 1em <family>'`) and resolves
when all are loaded or the timeout passes. `options` is `{ timeoutMs, text }`, or a number for the
timeout. The timeout is 3000 ms by default. A font that does not arrive does not block the game:
text falls back to the next family of the stack.

A `{wf}` font needs no `ensureFonts`. It is loaded when `loadAssets` resolves.

### Subsets

`@fontsource` splits a family into files by `unicode-range`: latin, latin-ext, cyrillic,
vietnamese. `ensureFonts` with no `text` loads the basic Latin file only. A `Text` or `SilkText`
drawn before another subset arrives keeps the fallback glyphs.

Load the subsets the session needs, by text:

```ts
await ensureFonts(['600 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat'], {
  text: 'ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż zł',
});
```

`€` is in the basic Latin file. `zł`, `Kč`, `₺`, `₴`, `₹` and `₽` are in the `latin-ext` file.

## The HUD's font

The Silk HUD paints each text of the bar in the family and weight the browser computed for the
HTML element.

```ts
createArtubeGame({
  config: {
    title: 'My game',
    version: '1.0.0',
    spec: { theme: { type: { family: 'Montserrat, system-ui, sans-serif' } } },
  },
});
```

| Fact | Value |
|---|---|
| Default family | `system-ui, sans-serif` |
| Weights the bar uses | 400 (labels), 700 (values), 500 (one toggle) |
| Digits | One width |
| Follows the theme's family | The painted bar, the boot error screen, the canvas menu ([MENU.md](./MENU.md)) |
| Translations | `config.messages` per locale, language from `?lng=` |

`paint: { theme: { font } }` or `game.silkHud.setTheme({ font })` replaces the family of every text
the Silk HUD paints. The layout is still measured in the HTML's font, so use it only for a family
with the same metrics. See [SILK_HUD.md](./SILK_HUD.md).

## Pixi Text and the typography roles

```ts
import { configureTypography, label, setLabel, textStyle } from '@artubeplate/core/ui';
import { Text } from 'pixi.js';

configureTypography({ fontFamily: 'Montserrat, system-ui, sans-serif' });   // once, at boot

const title = label('title', 'Free spins');           // a Text, anchored at its centre
setLabel(title, 'title', 'Super free spins');         // new content, same role
const small = label('body', 'Wins are doubled', { fontSize: 20 });
const own = new Text({ text: '×3', style: textStyle('counter') });
```

- The roles: the table in [SCENES.md](./SCENES.md#type-and-win-ui-artubeplatecoreui).
- Default stack: `Montserrat, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif`.
- The roles ask for weights 600 (`body`), 700 (`caption`), 800 and 900.
- `configureTypography` changes text made afterwards.
- Sizes are design units. Scale the container, not the font size.
- Upper case roles (`title`, `heading`, `caption`, `prompt`, `plaque`, `winLabel`, `bigWin`,
  `display`) capitalise in `label()` and `setLabel()`, not in `textStyle()`.
- Every `Text` is a texture of its own. A change of `.text` draws and uploads it again.

## pixi-silk text: SilkText and drawText

Both come from `pixi-silk/text`. Glyphs are distance fields in one shared atlas.

```ts
import { SilkText } from 'pixi-silk/text';
import { TEXT_ROLES, typography } from '@artubeplate/core/ui';

// the look of the `winAmount` role, as a SilkText
const role = TEXT_ROLES.winAmount;
const amount = new SilkText({
  text: '€0.00',
  fontFamily: typography().fontFamily,
  fontSize: role.size,
  fontWeight: role.weight,
  fill: typography().win,
  letterSpacing: role.letterSpacing ?? 0,
  tabularNumbers: true,
  outline: { width: Math.round(role.size * role.outline), color: typography().outline },
  anchor: 0.5,
});
amount.text = '€1,234.56';
```

```ts
import { SilkGraphics } from 'pixi-silk';
import { drawText, measureText } from 'pixi-silk/text';

// a plate and its label in one graphic: one draw call
const style = { fontFamily: 'Montserrat, system-ui, sans-serif', fontSize: 28, fontWeight: 800, tabularNumbers: true };
const width = measureText('€1,234.56', style).width + 44;
const plate = new SilkGraphics();
plate.rect(0, 0, width, 56).fill({ color: 0x08090c, alpha: 0.8 });
drawText(plate, '€1,234.56', width / 2, 28, { ...style, anchor: 0.5 }).fill(0xffffff);
```

| Fact | Value |
|---|---|
| Outline, shadow, glow reach | About a quarter of the font size. Wider ones are cut. |
| A `drawText` outline | Stroke one `drawText` with `alignment: 'outside'`, fill a second one on top |
| Direction | `direction: 'auto'` (default) reads it from the first strong character. Arabic letters join. |
| Emoji | `SilkText` draws them in colour. `drawText` draws them in one colour. |

## The SDF atlas: run-time glyph bakes

`SdfAtlas.shared` is one texture for every `SilkText` and `drawText`. A glyph is rasterised at 48
px and turned into a distance field the first time a text needs it. That bake is paid once per
character and font (family string, weight, style).

| Fact | Value |
|---|---|
| Size | 1024 wide, 256 high at start. The height doubles as it fills, up to 4096. |
| Memory | One byte per texel: 256 KB to 4 MB |
| Full | It starts over. `version` goes up, and every text bakes again in one frame. |
| Latin, Cyrillic, Greek, CJK | One glyph per character |
| Arabic and other joined scripts | One glyph per run of joined letters |
| Key | The CSS font. `'Montserrat'` and `'Montserrat, sans-serif'` are two fonts to the atlas. |

Measured in headless Chromium on a desktop. "Slow" is the CPU slowed four times.

| Baked | Time | Slow | Atlas filled |
|---|---|---|---|
| 21 digits and signs, one weight | 5 ms | 19 ms | |
| 76 Latin glyphs, one weight | 15 to 27 ms | 101 ms | 11.5% |
| Latin and Cyrillic, 126 characters, three weights | | | 42% |
| Eight Arabic words and ten digits | 41 ms | 169 ms | |
| The same text again | under 1 ms | | 0 |
| First use of one glyph | 0.2 to 0.35 ms | about 1.3 ms | |

The Silk HUD bakes while the bar is hidden under the loader or the intro. The canvas menu bakes
when a page is first opened. Your `SilkText` and `drawText` bake when first drawn.

### Pre-bake under the loader

`prebakeGlyphs` bakes a set of characters into the atlas and adds nothing to the stage:

```ts
import { prebakeGlyphs } from '@artubeplate/core/silk';
import { ensureFonts, typography } from '@artubeplate/core/ui';

// in mountView, before ctx.loader.done()
await ensureFonts(['800 1em Montserrat', '900 1em Montserrat']);

const family = typography().fontFamily;
prebakeGlyphs('0123456789.,:-+×%€$£ ABCDEFGHIJKLMNOPQRSTUVWXYZ', [
  { fontFamily: family, fontWeight: 800 },
  { fontFamily: family, fontWeight: 900 },
]);
```

- Pass the exact family string and weight the text will use.
- Load the font first. A glyph baked from a fallback font stays in the atlas.
- For Arabic, pre-bake the words you will show.

### Reading the atlas

```ts
import { SdfAtlas } from 'pixi-silk/text';

SdfAtlas.shared.dimensions;   // [1024, 256] at start
SdfAtlas.shared.usage;        // 0..1 of the largest size
SdfAtlas.shared.version;      // +1 each time it starts over
```

### Redraw on a new atlas

`version` goes up when the atlas starts over: when it is full, and when a font that was still
loading arrives. `SilkText`, the Silk HUD and the canvas menu redraw by themselves. A `drawText`
in a `SilkGraphics` of yours is redrawn by you:

```ts
import { SdfAtlas } from 'pixi-silk/text';

let seen = SdfAtlas.shared.version;
ctx.stage!.app.ticker.add(() => {
  if (SdfAtlas.shared.version === seen) return;
  seen = SdfAtlas.shared.version;
  drawPlate();       // your function: clear the graphic, draw the shapes and the text again
});
```

When the atlas grows it moves to a new texture. The core runs a guard for its own stage. With a
Pixi application of your own (`pixi: false`) that draws `SilkGraphics`, start it yourself:

```ts
import { guardSilkGlyphs } from '@artubeplate/core/silk';

const stopGuard = guardSilkGlyphs(app);
```

## Bitmap fonts

Pixi's `BitmapText` works with a CSS font. Pixi builds the glyph atlas at run time, on first use
or with `BitmapFont.install`. The pipeline generates no bitmap fonts. To add a pipe for it, use
the plugin's `assets.pipes` option ([ASSETS.md](ASSETS.md#plugin-options)).

```ts
import { BitmapFont, BitmapText } from 'pixi.js';
import { ensureFonts } from '@artubeplate/core/ui';

await ensureFonts(['800 1em Montserrat']);
BitmapFont.install({
  name: 'BoardNumbers',
  style: { fontFamily: 'Montserrat', fontSize: 48, fontWeight: '800', fill: 0xffffff },
  chars: [['0', '9'], '.,×'],
  resolution: 2,
});
const value = new BitmapText({ text: '×25', style: { fontFamily: 'BoardNumbers', fontSize: 32 } });
```

Digits keep the font's own widths.

## Baked localized text

`@pixi-silk/compiler` turns a spreadsheet of strings, your font files and a theme into `.silk`
bundles and atlas pages at build time. At run time the browser loads no font for them.

| Use it for | Not for |
|---|---|
| Fixed strings of the scene in every language | Text made at run time (`label`, `SilkText`) |
| Arabic, Hebrew, Thai, Hindi | The bar: it has `config.messages` |
| A brand font in many languages without the font files | Money amounts |

### The files

Put three files next to `vite.config.ts` and install the compiler. The Vite plugin compiles them.

```bash
npm install -D @pixi-silk/compiler sharp     # Node 22.12 or newer. Without sharp the pages are png.
```

```
silk.config.json     locales, and the .ttf files to bake from
strings.xlsx         one row per key, one column per locale (and per plural form)
theme.json           the look: family, weight, fill, outline, shadow, tag styles
```

`silk.config.json`:

```json
{
  "sourceLocale": "en",
  "locales": { "en": {}, "ar": { "families": ["Noto Sans Arabic"] } },
  "fonts": [
    { "file": "fonts/Montserrat-ExtraBold.ttf", "family": "Montserrat", "weight": 800 },
    { "file": "fonts/NotoSansArabic-ExtraBold.ttf", "family": "Noto Sans Arabic", "weight": 800 }
  ],
  "atlas": { "kind": "sdf", "emSize": 56 }
}
```

`theme.json`:

```json
{
  "$silk": 2,
  "base": { "family": "Montserrat", "weight": 800, "fill": "#ffffff", "outline": { "width": 2, "color": "#07090c" } },
  "styles": { "gold": { "fill": "#ffd36b" } }
}
```

`strings.xlsx`, one row per key:

| key | context | slots | maxLen | en.one | en.other | ar.zero, ar.one, ar.two, ar.few, ar.many, ar.other |
|---|---|---|---|---|---|---|
| `bonus.title` | Name of the bonus | | | | FREE SPINS | `ar.other`: لفات مجانية |
| `bonus.left` | Spins left | `count:number:plural` | | `<gold>{count}</gold> free spin left` | `<gold>{count}</gold> free spins left` | One column per plural form, each with `{count}` |
| `rules.line` | A rules sentence | `x:number(maxDigits=6,tabular)` | | | `Wins up to <gold>{x}×</gold> the bet.` | `ar.other`: the sentence |

A string without a plural goes in the `.other` column. `<gold>` is a style of the theme. Other
paths: the plugin's `silk` option ([ASSETS.md](./ASSETS.md#plugin-options)).

### Build

| When | What the plugin does |
|---|---|
| `npm run dev` starts | Compiles once, after AssetPack's first build |
| The config, the strings, the theme or a font file changes | Compiles again and reloads the page. A compile with errors logs them and keeps the last good files. |
| `npm run build` | Compiles once. An error stops the build. |
| No `silk.config.json` | Nothing. The compiler is not loaded. |

| Output | Name |
|---|---|
| A bundle per locale | `public/assets/i18n/en-<hash>.silk` |
| An atlas page | `public/assets/i18n/atlas/latin-0-<hash>.webp` |
| The typed keys | `src/silk-messages.d.ts` |
| The manifest entry | `assets.silk` in `artubeplate:assets` |

The hash is of the file's bytes. A compile removes the files of the one before. The manifest
entry:

```json
{
  "defaultLocale": "en",
  "locales": { "ar": "i18n/ar-<hash>.silk", "en": "i18n/en-<hash>.silk" },
  "pages": { "atlas/arabic-0.webp": "i18n/atlas/arabic-0-<hash>.webp", "atlas/latin-0.webp": "i18n/atlas/latin-0-<hash>.webp" },
  "incomplete": ["ar"],
  "theme": { "$silk": 2, "base": {}, "styles": {} }
}
```

`incomplete` lists locales with keys missing in the sheet. That is a warning. To check without
Vite:

```bash
npx silk lint
npx silk size --out public/assets/i18n
```

### Load

```ts
import assets from 'artubeplate:assets';
import { loadAssets, loadBakedText } from '@artubeplate/core/assets';
import { SilkMessage } from 'pixi-silk/i18n/pixi';

// in mountView, while the loader is up
const [text] = await Promise.all([
  loadBakedText(assets, { locale: ctx.hud.ui.locale, renderer: ctx.app?.renderer }),
  loadAssets(assets),
]);
const set = await text.prepare({
  defaults: { size: 28, align: 'center' },
  messages: {
    title: { key: 'bonus.title', size: 44 },
    left: { key: 'bonus.left', values: { count: 10 } },
  },
});
const left = new SilkMessage(set.get('left'));
left.position.set(-left.layout.width / 2, 0);                      // the origin is the top left corner
left.set({ count: 9 });                                            // only the digits are rewritten
```

`loadBakedText` downloads one bundle and its pages. It tries the code asked for, then shorter
codes, then the default locale (`sourceLocale`).

| Option | Default | What it does |
|---|---|---|
| `locale` | the launch URL's `?lng=` | A code, or the HUD's locale signal `ctx.hud.ui.locale`, read once |
| `renderer` | none | For the Silk it makes. Silk checks it for WebGL2 or WebGPU. |
| `create` | none | More `Silk.create` options, such as `dynamicText` for player names |
| `silk` | a new Silk | A Silk you have. A bundle it already uses is not fetched again. |
| `fallback` | `true` for a locale in `incomplete` | Also load the default locale, for the keys the chosen one lacks |
| `basePath` | `assets` | The same as for `loadAssets` |

| It returns | What it is |
|---|---|
| `locale` | The code loaded |
| `fallbackLocale` | The default locale when it was loaded too, else undefined |
| `chain`, `rtl`, `bundle` | The codes that had a bundle, the direction, the bundle |
| `theme` | `theme.json` from the manifest, made for this Silk, or null |
| `silk` | The Silk |
| `prepare(options)` | `silk.prepare` with `locale`, `fallbackLocale` and `theme` filled in |
| `release()` | Stops using the bundles this call added. Release the prepared sets first. |

`ctx.hud.ui.locale` keeps the first part of the code (`ar` for `?lng=ar-EG`). Without `locale` the
helper reads the URL as written, so a `pt-BR` bundle is found before `pt`.

### Without the plugin

With another bundler, or files compiled by hand, put the compiler's output under `src/` and import
every file with `?url&no-inline`. Without `no-inline` Vite turns a file under 4 KB into a `data:`
URL, and the loader only knows a URL that ends in `.silk`. Then map the pages:

```ts
const bundles = import.meta.glob<string>('./i18n/*.silk', { query: '?url&no-inline', import: 'default', eager: true });
const pages = import.meta.glob<string>('./i18n/atlas/*.{webp,png}', { query: '?url&no-inline', import: 'default', eager: true });

extensions.add(silkBundleLoader);                                  // once
const bundle = await Assets.load(bundles['./i18n/en.silk']!);
await silk.addBundle(bundle, (_url, page) => loadAtlasPage(pages[`./i18n/${page.file}`]!));
```

| Fact | Value |
|---|---|
| Atlas pages in `raw-assets/` | No. AssetPack would resize and recompress them. |
| Renderer | WebGL2 or WebGPU |
| Several messages | Children of one `SilkMessageLayer` draw in one call |
| Right to left | Baked in. `bundle.dir` is 1, `align: 'start'` follows it. |
| Plurals | Baked per form. `set({ count })` picks the form. |
| Number slots | Digits, `, . - − % +`. No currency signs, no currency format. |
| Money | A baked caption next to a `SilkText` or a `WinBox` that shows the formatted amount |
| `theme.set(name, patch)` | Paint only: fill, outline, shadow, glow. Family and weight need a new compile. |
| Seams in big text | A font whose outlines overlap shows thin seams in the default `msdf` pages. `"kind": "sdf"` has fewer. |
| Licence | The font must allow baking. Montserrat and Noto Sans Arabic do (SIL OFL). |

## Changing the font everywhere

The studio theme file names the family, loads its files and checks its glyphs: [THEME.md](./THEME.md).

`font` sets the HUD theme's family and calls `configureTypography({ fontFamily })`. To give the
bar another family than the canvas, set `config.spec.theme.type.family`. It wins for the bar.

| Text | Follows |
|---|---|
| The bar, its menus and dialogs, the painted bar, the canvas menu, the boot error screen | `font`, or the HUD theme's family |
| `label`, `textStyle`, `WinBox`, the intro, announcers | `font`, or `configureTypography` |
| Your `SilkText` and `drawText` | The `fontFamily` you pass: pass `typography().fontFamily` |
| Baked text | The font files in `silk.config.json`: a new compile |

## Numbers that must not jitter

| Text | Digits of one width |
|---|---|
| The bar | Yes, by default |
| `SilkText`, `drawText` | `tabularNumbers: true` |
| Baked number slots | Yes, by default |
| Pixi `Text` (`label`, `WinBox`), `BitmapText` | No switch. A centred amount shifts as it counts when the font's digits differ in width. |

For a counting amount in a `Text`, use a font with tabular digits, anchor it at the left, or draw
the number with a `SilkText`.

## Scripts other than Latin

The languages the kit ships are in [LANGUAGES.md](./LANGUAGES.md).

| Script | What works |
|---|---|
| Latin with accents, Cyrillic, Greek, Vietnamese | Everything, once the subset is loaded ([Subsets](#subsets)) |
| Arabic, Hebrew | `SilkText`, `drawText`, the canvas menu ([MENU.md](./MENU.md#direction)), baked text. The bar mirrors for these languages ([SILK_HUD.md](./SILK_HUD.md#right-to-left)). |
| Thai, Hindi and other shaped scripts | Baked text. `SilkText` bakes each word as one glyph: pre-bake the words. |
| Chinese, Japanese, Korean | `Text` for short strings, baked text for the fixed strings. For `SilkText`, watch the atlas fill. |

A character the first family lacks is drawn from the next family of the stack that has it. End
every stack with `sans-serif`.

## Stories

The **Fonts** group of the storybook: text techniques side by side, changing the font everywhere, the SDF atlas, baked localized text.
