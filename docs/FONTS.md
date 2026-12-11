# Fonts and text

Five ways to put text on screen in a game on the kit, the font each one uses, and what each
costs. Stories: the **Fonts** group of the storybook.

## Which technique where

| Technique | Use it for | Font comes from | A change of text costs | Scaled up |
|---|---|---|---|---|
| **The HUD** (HTML bar, painted on the canvas by the Silk HUD) | Balance, bet, win, menus, dialogs. You do not draw this text. | The HUD theme: `config.spec.theme.type.family` | One repaint of the group it sits in | Sharp |
| **Pixi `Text` in a typography role** (`label`, `textStyle`) | Titles, prompts, announcements, the win box. Text that changes a few times a round. | `configureTypography({ fontFamily })` | The string is drawn on a 2D canvas again and uploaded as a texture | Soft: a picture at one size |
| **pixi-silk SDF text** (`SilkText`, `drawText`) | Numbers that count every frame, text that is scaled or zoomed, labels inside a shape, any script other than Latin | The `fontFamily` you pass (any CSS font) | New glyph instances. No canvas, no upload, unless a glyph is new | Sharp |
| **Pixi `BitmapText`** | Many small numbers at once | A glyph atlas Pixi builds at run time from a CSS font | New quads | Soft past the atlas size |
| **Baked localized text** (`.silk` bundles) | The game's fixed strings in every language, Arabic and other shaped scripts, a brand font without shipping the font | Baked at build time. No font at run time | Digits rewritten in place | Sharp |

Rules of thumb:

- Text of the bar is the HUD's. Never draw your own balance.
- A word or two that appears and stays: `label()`.
- Anything that counts, zooms or must not jitter: `SilkText`.
- A label on a button or a pill you draw with `SilkGraphics`: `drawText` in the same graphic.
- The same sentence in 20 languages: baked text.

## Loading order

A font must be in before the first text that uses it is made.

| Text made before its font arrived | What happens |
|---|---|
| Pixi `Text`, `BitmapText` | Drawn in the fallback font. It stays that way: nothing redraws it. |
| `SilkText` (font not loaded at all) | Drawn in the fallback, then baked and drawn again when the font arrives. Correct in the end, paid twice, the text changes shape on screen. |
| `drawText` in a graphic of yours (font not loaded at all) | The glyphs are baked again, the graphic is not drawn again: see [Redraw on a new atlas](#redraw-on-a-new-atlas). |
| `SilkText`, `drawText` (font loaded, but not the subset the character is in) | The fallback glyph stays in the atlas for good. See [Subsets](#subsets). |
| The HUD's HTML | The browser swaps it. The Silk HUD repaints on `document.fonts` `loadingdone`. |

### Ship the font

| Way | How | Weights |
|---|---|---|
| `@fontsource/<name>` | `import '@fontsource/montserrat/800.css'` in `main.ts`. Vite gives the files content-hashed names. | One import per weight |
| Your own `@font-face` | A CSS file imported from `main.ts`, with `src: url('./fonts/brand-800.woff2')`. Vite hashes the file. | One rule per weight |
| A `{wf}` file in `raw-assets/` | `raw-assets/game{m}/fonts/Bangers{wf}.ttf` becomes `Bangers-<hash>.woff2`, and `loadAssets` registers it. The family is the file name. | One file is one family at weight `normal` |

Do not put a font in `public/`: files there keep their names, and the CDN caches by name for a
year.

### Wait for it

```ts
// main.ts
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/montserrat/900.css';
import assets from 'artubeplate:assets';
import { createArtubeGame } from '@artubeplate/core';
import { loadAssets } from '@artubeplate/core/assets';
import { ensureFonts } from '@artubeplate/core/ui';

createArtubeGame({
  // config, interpretBook, phases
  loader: { manual: true },
  mountView: async (host, ctx) => {
    await Promise.all([
      ensureFonts(['600 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat']),
      loadAssets(assets, { onProgress: (p) => ctx.loader.setProgress?.(0.7 + 0.2 * p) }),
    ]);
    // build the scene here: every Text made from now on has its font
  },
});
```

`ensureFonts(fonts, timeoutMs = 3000)` takes CSS font shorthands (`'<weight> 1em <family>'`) and
resolves when all are loaded or the timeout passes. A font that never arrives does not block the
game: text falls back to the next family of the stack.

A `{wf}` font needs no `ensureFonts`: it is loaded when `loadAssets` resolves.

### Subsets

`@fontsource` splits a family into files by `unicode-range` (latin, latin-ext, cyrillic,
vietnamese). `ensureFonts(['800 1em Montserrat'])` with no `text` loads the basic Latin file
only. The others load when a character first needs them, which is after your text was drawn.

Measured here with Montserrat 800 and the string `Жизнь Wygrana ł`: the Cyrillic letters and
`ł` came out in the system font in a `Text` and in a `SilkText`, and neither corrected itself
when the subset arrived. A `SilkText` made later still showed the fallback glyphs.

Load the subsets the session needs, by text:

```ts
// the letters of the session's language and its currency sign, beyond basic Latin
await ensureFonts(['600 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat'], {
  text: 'ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż zł',
});
```

Or load every file of the family (five files per weight for Montserrat):

```ts
await Promise.all([...document.fonts].filter((face) => face.family.replace(/["']/g, '') === 'Montserrat').map((face) => face.load()));
```

Currency signs are a common miss: `€` is in the basic Latin file; `zł`, `Kč`, `₺`, `₴`, `₹` and
`₽` belong to the `latin-ext` file.

## The HUD's font

The bar is open-slot-ui's HTML. The Silk HUD mirrors it and paints each text with `drawText`,
in the family and weight the browser computed for that element.

```ts
const FONT = 'Montserrat, system-ui, sans-serif';

createArtubeGame({
  config: {
    title: 'My game',
    version: '1.0.0',
    spec: { theme: { type: { family: FONT } } },
  },
  // ...
});
```

| Fact | Value |
|---|---|
| Default family | `system-ui, sans-serif`: a different font on every platform |
| Weights the bar uses | 400 (labels), 700 (values), 500 (one toggle). Load them. |
| Digits | One width (`tabularNumbers` in the painted bar, `tabular-nums` in the HTML) |
| Follows the theme's family by itself | The painted bar, the boot error screen, the canvas menu ([MENU.md](./MENU.md)) |
| Translations | `config.messages` per locale, language from `?lng=`. Not baked text. |

`paint: { theme: { font } }` (or `game.silkHud.setTheme({ font })`) replaces the family of every
text the Silk HUD paints. The layout still comes from the HTML, measured in the HTML's font, so
use it only for a family with the same metrics. To change the font, set the theme.

More on the painted bar: [SILK_HUD.md](./SILK_HUD.md).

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

- The roles and their looks: the table in [SCENES.md](./SCENES.md#type-and-win-ui-artubeplatecoreui).
- Default stack: `Montserrat, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif`.
- Weights the roles ask for: 600 (`body`), 700 (`caption`), 800, 900. A weight that is not loaded
  is replaced by the nearest one that is.
- `configureTypography` changes text made **afterwards**.
- Sizes are design units. Scale the container, not the font size.
- Roles marked upper case (`title`, `heading`, `caption`, `prompt`, `plaque`, `winLabel`,
  `bigWin`, `display`) capitalise in `label()` and `setLabel()`, not in `textStyle()`.
- Every `Text` is a texture of its own. Every change of `.text` draws and uploads it again.

## pixi-silk text: SilkText and drawText

Both come from `pixi-silk/text`. Glyphs are distance fields in one shared atlas, so text is
sharp at any scale and a change of text uploads nothing.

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
  shadow: { color: 0x000000, alpha: 0.55, blur: 6, offsetY: 3 },
  anchor: 0.5,
});
amount.text = '€1,234.56';     // glyph instances move; nothing is rasterised
```

```ts
import { SilkGraphics } from 'pixi-silk';
import { drawText, measureText } from 'pixi-silk/text';

// a pill and its label in one graphic: one draw call
const style = { fontFamily: 'Montserrat, system-ui, sans-serif', fontSize: 28, fontWeight: 800, tabularNumbers: true };
const width = measureText('€1,234.56', style).width + 44;
const pill = new SilkGraphics();
pill.roundRect(0, 0, width, 56, 28).fill({ color: 0x08090c, alpha: 0.8 });
drawText(pill, '€1,234.56', width / 2, 28, { ...style, anchor: 0.5 }).fill(0xffffff);
```

| Fact | Value |
|---|---|
| Used by the kit for | The Silk HUD and the canvas menu |
| Outline, shadow, glow reach | About a quarter of the font size. Wider ones are cut. |
| A `drawText` outline | Stroke one `drawText` with `alignment: 'outside'`, fill a second one on top |
| Direction | `direction: 'auto'` (default) reads it from the first strong character. Arabic letters join. |
| Emoji | `SilkText` draws them in colour. `drawText` draws them in one colour. |
| Role helper | None: map a role by hand as above |

## The SDF atlas: run-time glyph bakes

`SdfAtlas.shared` is one texture for every `SilkText` and `drawText`. A glyph is drawn into it
the first time a text needs it: rasterised on a 2D canvas at 48 px, turned into a distance field.
That is the bake. It is paid once per character **and** font (family string, weight, style).

| Fact | Value |
|---|---|
| Size | 1024 wide, 256 high at start. The height doubles as it fills, up to 4096. |
| Memory | One byte per texel: 256 KB to 4 MB |
| Full | It forgets everything and starts over. `version` goes up, every text bakes again in one frame. |
| Latin, Cyrillic, Greek, CJK | One glyph per character |
| Arabic and other joined scripts | One glyph per run of joined letters: words, not an alphabet |
| Key | The CSS font. `'Montserrat'` and `'Montserrat, sans-serif'` are two fonts to the atlas. |

Measured (headless Chromium, desktop; "slow" is the CPU slowed four times):

| Baked | Time | Slow | Atlas filled |
|---|---|---|---|
| 21 digits and signs, one weight | 5 ms | 19 ms | |
| 76 Latin glyphs, one weight | 15 to 27 ms | 101 ms | 11.5% |
| Latin and Cyrillic, 126 characters, three weights | | | 42% |
| Eight Arabic words and ten digits | 41 ms | 169 ms | |
| The same text again | under 1 ms | | 0 |

### When the kit bakes

| Text | Bakes |
|---|---|
| The Silk HUD | While the bar is still hidden under the loader or the intro: the kit paints it at opacity 0, so the fade-in costs no bake. A digit the balance has not shown yet bakes when it first appears. |
| The canvas menu | When a page is first opened |
| Your `SilkText` and `drawText` | When first drawn |

### Pre-bake under the loader

`prebakeGlyphs` bakes a set of characters into the atlas and adds nothing to the stage:

```ts
import { prebakeGlyphs } from '@artubeplate/core/silk';
import { ensureFonts, typography } from '@artubeplate/core/ui';

// in mountView, before ctx.loader.done()
await ensureFonts(['800 1em Montserrat', '900 1em Montserrat']);

// your own canvas text
const family = typography().fontFamily;
prebakeGlyphs('0123456789.,:-+×%€$£ ABCDEFGHIJKLMNOPQRSTUVWXYZ', [
  { fontFamily: family, fontWeight: 800 },
  { fontFamily: family, fontWeight: 900 },
]);
```

The bar needs no call. The kit paints it while it is still hidden under the loader or the intro,
so its glyphs are in the atlas before it shows.

- Pass the exact family string and weight the text will use. Checked on the bar: the computed
  family and weight hit the baked glyphs, the same family with `, serif` appended baked again.
- Load the font first.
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
loading arrives. Shapes drawn before that show wrong letters.

| Text | Redrawn |
|---|---|
| `SilkText` | By itself |
| The Silk HUD, the canvas menu | By themselves |
| `drawText` in a `SilkGraphics` of yours | By you |

```ts
import { SdfAtlas } from 'pixi-silk/text';

let seen = SdfAtlas.shared.version;
ctx.stage!.app.ticker.add(() => {
  if (SdfAtlas.shared.version === seen) return;
  seen = SdfAtlas.shared.version;
  drawPill();        // your function: clear the graphic, draw the shapes and the text again
});
```

When the atlas grows it moves to a new texture. The core runs a guard for its own stage. With a
Pixi application of your own (`pixi: false`) that draws `SilkGraphics`, start it yourself:

```ts
import { guardSilkGlyphs } from '@artubeplate/core/silk';

const stopGuard = guardSilkGlyphs(app);
```

## Bitmap fonts

| | |
|---|---|
| Supported | Pixi's `BitmapText` with a CSS font. Pixi builds the glyph atlas at run time, on first use or with `BitmapFont.install`. |
| Opt in | Generating a bitmap font in the pipeline. AssetPack's `sdfFont` and `msdfFont` pipes are not in the kit's list: add one with the plugin's `assets.pipes` option ([ASSETS.md](ASSETS.md#plugin-options)). Not run here. |
| Not tested | A hand-made `.fnt` or `.xml` font placed in `raw-assets/` |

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

No tabular switch: digits keep the font's own widths. For text that scales, `SilkText` does the
same job and stays sharp.

## Baked localized text

`@pixi-silk/compiler` turns a spreadsheet of strings, your font files and a theme into `.silk`
bundles and atlas pages at build time. At run time the browser loads no font and shapes nothing.

| Use it for | Not for |
|---|---|
| Fixed strings of the scene in every language | Text made at run time (`label`, `SilkText`) |
| Arabic, Hebrew, Thai, Hindi | The bar: it has `config.messages` |
| A brand font in many languages without the font files | Money amounts (see below) |

### The files

The artubeplate Vite plugin compiles them. Put three files next to `vite.config.ts` and install
the compiler:

```bash
npm install -D @pixi-silk/compiler sharp     # run here with 0.1.0. Node 22.12 or newer. Without sharp the pages are png.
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
| The typed keys | `src/silk-messages.d.ts`: `prepare` checks keys and values |
| The manifest entry | `assets.silk` in `artubeplate:assets` |

The hash is of the file's bytes, so the CDN's year-long cache is safe. A compile removes the files
of the one before. The manifest entry:

```json
{
  "defaultLocale": "en",
  "locales": { "ar": "i18n/ar-<hash>.silk", "en": "i18n/en-<hash>.silk" },
  "pages": { "atlas/arabic-0.webp": "i18n/atlas/arabic-0-<hash>.webp", "atlas/latin-0.webp": "i18n/atlas/latin-0-<hash>.webp" },
  "incomplete": ["ar"],
  "theme": { "$silk": 2, "base": {}, "styles": {} }
}
```

`incomplete` lists locales with keys missing in the sheet (a warning, not an error). The command
line still works for a check without Vite, and finds the three files by itself:

```bash
npx silk lint
npx silk size --out public/assets/i18n
```

Output of the storybook's bundle (six keys, two locales): `en.silk` 4.3 KB, `ar.silk` 5.9 KB,
`atlas/latin-0.webp` 35 KB, `atlas/arabic-0.webp` 29 KB.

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

`loadBakedText` downloads one bundle and its pages. It finds the locale by a chain: the code asked
for, then shorter codes, then the default locale (`sourceLocale`).

| Asked | Bundles | Loaded |
|---|---|---|
| `ar-EG` | en, ar | ar |
| `zh-Hant-TW` | en, zh, zh-Hant | zh-Hant |
| `fr` | en, ar | en |
| nothing | en, ar | en |

| Option | Default | |
|---|---|---|
| `locale` | the launch URL's `?lng=` | A code, or the HUD's locale signal `ctx.hud.ui.locale` (read once). Both give the bar's language. |
| `renderer` | none | For the Silk it makes. Silk checks it for WebGL2 or WebGPU. |
| `create` | none | More `Silk.create` options, such as `dynamicText` for player names |
| `silk` | a new Silk | A Silk you have. A bundle it already uses is not fetched again. |
| `fallback` | `true` for a locale in `incomplete` | Also load the default locale, for the keys the chosen one lacks |
| `basePath` | `assets` | The same as for `loadAssets` |

| It returns | |
|---|---|
| `locale` | The code loaded. `text.prepare` passes it to Silk. |
| `fallbackLocale` | The default locale when it was loaded too, else undefined |
| `chain`, `rtl`, `bundle` | The codes that had a bundle, the direction, the bundle |
| `theme` | `theme.json` from the manifest, made for this Silk. `theme.set` works on it. |
| `silk` | The Silk |
| `prepare(options)` | `silk.prepare` with `locale`, `fallbackLocale` and `theme` filled in |
| `release()` | Stops using the bundles this call added. Release the prepared sets first. |

`ctx.hud.ui.locale` keeps the first part of the code (`ar` for `?lng=ar-EG`). Without `locale` the
helper reads the URL as written, so a `pt-BR` bundle is found before `pt`.

### Without the plugin

Another bundler, or files compiled by hand: put the compiler's output under `src/` and import every
file with `?url&no-inline`, so the bundler hashes the names. `no-inline` is required: without it
Vite turns a file under 4 KB into a `data:` URL, and the loader only knows a URL that ends in
`.silk`. Then map the pages, as the plugin's manifest does:

```ts
const bundles = import.meta.glob<string>('./i18n/*.silk', { query: '?url&no-inline', import: 'default', eager: true });
const pages = import.meta.glob<string>('./i18n/atlas/*.{webp,png}', { query: '?url&no-inline', import: 'default', eager: true });

extensions.add(silkBundleLoader);                                  // once
const bundle = await Assets.load(bundles['./i18n/en.silk']!);
await silk.addBundle(bundle, (_url, page) => loadAtlasPage(pages[`./i18n/${page.file}`]!));
```

The storybook story does this.

| Fact | Value |
|---|---|
| Run here | Compiler 0.1.0: two locales built in 0.4 s; an edit of the sheet in dev gave new names and a reload; a lint error kept the last files; `?lng=de-AT` drew the `de` bundle on WebGL |
| A `.silk` under 4 KB | A plain path in the manifest, never a `data:` URL. The bundles of that trial were 2.2 KB. |
| Atlas pages in `raw-assets/` | No. AssetPack would resize and recompress them. They hold distances, not a picture. |
| Renderer | WebGL2 or WebGPU |
| Several messages | Children of one `SilkMessageLayer` draw in one call |
| Right to left | Baked in. `bundle.dir` is 1, `align: 'start'` follows it. |
| Plurals | Baked per form. `set({ count })` picks the form. |
| Number slots | Digits, `, . - − % +`. No currency signs, no currency format. |
| Money | A baked caption next to a `SilkText` or a `WinBox` that shows the formatted amount |
| `theme.set(name, patch)` | Paint only (fill, outline, shadow, glow). Family and weight need a new compile. |
| Seams in big text | A font whose outlines overlap shows thin seams in the default `msdf` pages. `"kind": "sdf"` has fewer. Look at 80 px text after the first compile. |
| Licence | The font must allow baking. Montserrat and Noto Sans Arabic do (SIL OFL). |

## Changing the font everywhere

One option covers every text.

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
  mountView: async (host, ctx) => {
    await ensureFonts(['400', '600', '700', '800', '900'].map((weight) => `${weight} 1em Montserrat`));
    // ...
  },
  // ...
});
```

`font` sets the HUD theme's family and calls `configureTypography({ fontFamily })`. To give the
bar another family than the canvas, set `config.spec.theme.type.family`: it wins for the bar.

| Text | Follows |
|---|---|
| The bar, its menus and dialogs, the painted bar, the canvas menu, the boot error screen | `font`, or the HUD theme's family |
| `label`, `textStyle`, `WinBox`, the intro, announcers | `font`, or `configureTypography` |
| Your `SilkText` and `drawText` | The `fontFamily` you pass: pass `typography().fontFamily` |
| Baked text | The font files in `silk.config.json`: a new compile |

The showcase template sets `font` to Montserrat and loads the five weights above.

## Numbers that must not jitter

| Text | Digits of one width |
|---|---|
| The bar | Yes, by default |
| `SilkText`, `drawText` | `tabularNumbers: true` |
| Baked number slots | Yes, by default |
| Pixi `Text` (`label`, `WinBox`), `BitmapText` | No switch. A centred amount shifts as it counts when the font's digits differ in width (Montserrat's do). |

For a counting amount in a `Text`: use a font with tabular digits, or anchor it at the left, or
draw the number with a `SilkText`.

## Scripts other than Latin

| Script | What works |
|---|---|
| Latin with accents, Cyrillic, Greek, Vietnamese | Everything, once the subset is loaded ([Subsets](#subsets)) |
| Arabic, Hebrew | `SilkText`, `drawText`, the canvas menu (`dir`, mirrored layout: [MENU.md](./MENU.md#direction)), baked text. The bar mirrors for these languages ([SILK_HUD.md](./SILK_HUD.md#right-to-left)). |
| Thai, Hindi and other shaped scripts | Baked text. `SilkText` bakes each word as one glyph: pre-bake the words. |
| Chinese, Japanese, Korean | `Text` for short strings. For `SilkText` count the atlas: 76 Latin glyphs fill 11.5% of it (CJK was not measured here). Baked text for the fixed strings. |

A character the first family lacks is drawn from the next family of the stack that has it, in
`Text` and in `SilkText` alike. End every stack with `sans-serif`.

## Performance

| Action | Cost |
|---|---|
| Change a `Text` | Canvas draw and texture upload of the whole string |
| Scale a `Text` | Free, and soft |
| Change a `SilkText` | Layout. A bake only for a glyph not yet in the atlas. |
| Scale, outline, recolour a `SilkText` | Free |
| A text the Silk HUD shows changes | One group of the bar is painted again and cached |
| `message.set({ count })` on baked text | A few glyph instances |
| First use of a glyph | 0.2 to 0.35 ms on a desktop, about 1.3 ms slowed four times |

## Common mistakes

- Making text before `ensureFonts` resolved. A `Text` keeps the fallback.
- Loading weight 800 and asking for 700. The browser substitutes or fakes it.
- `ensureFonts` for a language beyond basic Latin without loading its subset by text.
- Two spellings of one family (`'Montserrat'` here, `'Montserrat, sans-serif'` there) for silk
  text: every glyph is baked twice.
- Setting `paint.theme.font` to restyle the bar. Set the HUD theme's family.
- `configureTypography` after the scene was built.
- Changing `fontSize` to resize a role. Scale the container.
- A counting `Text` with a centred anchor and proportional digits.
- A `SilkText` outline or glow wider than a quarter of the font size.
- A `drawText` graphic that is not drawn again after `SdfAtlas.shared.version` changed.
- A font file in `public/`: its name is not hashed.
- A `.silk` file imported by hand with `?url` and no `no-inline`. The plugin needs no import.
- Atlas pages of baked text in `raw-assets/`.

## Stories

| Story | Shows |
|---|---|
| Fonts / Text techniques side by side | `label`, `SilkText`, `drawText`, `BitmapText` with the same line, zoomed and counting |
| Fonts / Changing the font everywhere | The HUD theme, `configureTypography` and `paint.theme.font` on a running game |
| Fonts / The SDF atlas: baking glyphs | The atlas filling, the cost of a cold text, pre-baking |
| Fonts / Baked localized text | English and Arabic from one bundle, plurals, update tiers |
