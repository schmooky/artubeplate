# The studio theme

One file, `artubeplate.theme.json` next to `vite.config.ts`, holds a studio's colours, font, shape
and motion. The Vite plugin compiles it and `createArtubeGame({ theme })` lays the result under
the bar, the menu, the intro, the announcers and the loading screens.

```json
{
  "$schema": "./node_modules/@artubeplate/core/theme.schema.json",
  "color": { "accent": "#dcfa43", "onAccent": "#2e3b00" },
  "font": { "family": "Montserrat", "package": "@fontsource/montserrat" }
}
```

```ts
import theme from 'artubeplate:theme';

createArtubeGame({ config, theme, interpretBook, mountView, phases });
```

For the module's type, add `/// <reference types="@artubeplate/core/client" />` to
`src/vite-env.d.ts`. In `vite dev` a save of the file reloads the page.

A key left out keeps the kit's default: an empty file changes nothing. What the game sets itself
wins, key by key: `config.spec.theme`, `paint.theme`, a menu theme, an intro theme, the `font` option.

## Keys

| Key | What it changes |
|---|---|
| `color.ground` | Loading screens, the bar's plate, the menu's veil, the sides of a portrait game |
| `color.surface` | The menu's panel, the bar's sheets, an intro card. Raised parts mix it toward `text` |
| `color.line` | The menu's dividers, an intro card's stroke, the edge of the bar's buttons |
| `color.text` | Text of the bar, the menu, the intro, the loading screen and the canvas roles |
| `color.muted` | Captions of the bar and the menu |
| `color.accent` | What is on or selected, the intro's accent, the loading bar |
| `color.onAccent` | Text on the accent |
| `color.feature` | The buy button and the free spins colour |
| `color.onFeature` | Text on the buy button |
| `color.danger` | Destructive actions |
| `font.family` | The family of every text |
| `font.package` | An npm font package. Importing `artubeplate:theme` imports its CSS |
| `font.files` | Your own files: `{ "path", "weight", "style" }`, each emitted with a hashed name and an `@font-face` rule. `weight` is `700`, or `"200 700"` for a variable font |
| `font.weights` | `body`, `strong`, `heading`: the menu. `display`: announcers and baked text |
| `font.extraWeights` | Weights your own canvas text uses, loaded with the others |
| `font.fallback` | The rest of the stack. Default `system-ui, sans-serif` |
| `font.glyphs` | Characters beyond basic Latin: loaded and checked |
| `shape.radius` | Corners of the bar, the menu, the intro cards, the loading bar |
| `shape.stroke` | An intro card's stroke |
| `motion.press`, `hover`, `spinRate` | The painted bar ([SILK_HUD.md](./SILK_HUD.md)) |
| `motion.menuOpen`, `menuClose`, `menuSlide`, `toggle` | The canvas menu ([MENU.md](./MENU.md)) |

Colours are `#rgb` or `#rrggbb`. The page gets each as a custom property for your own CSS:
`--ap-accent`, `--ap-on-accent`, `--ap-radius`, `--ap-font`.

## What the game still does

`createArtubeGame` awaits the theme's font faces before it lays out the bar. Two things stay in
the game's code:

```ts
prebakeGlyphs(theme.fonts.glyphs, theme.fonts.styles);   // in mountView, see FONTS.md
director.go('game', { transition: transition('swipe', theme.transition) });
```

An intro look other than `plate` takes the accent and the font only. Announcers keep their colour
ramps. With `silk.config.json` and no `theme.json` of your own, baked text takes the theme's
family, display weight and text colour, and the styles `<accent>`, `<feature>` and `<muted>`.

Fonts are not subset: a package ships its own subsets, your own files ship whole.

## Checks

| Check | Severity |
|---|---|
| Text on its surface under a contrast of 4.5, or 3 for the accent and the danger colour | warning |
| A key nothing reads | warning |
| A value that is not a colour, a number out of range | error |
| A font file that does not exist, a package that is not installed | error |
| A weight the font files do not hold | warning |
| A character of `font.glyphs` or basic Latin the font files do not hold | warning |

The font checks read `.woff2`, `.woff`, `.ttf` and `.otf`. The plugin logs every issue. An error
fails `vite build`.

## CLI

```bash
npx artubeplate theme check                       # artubeplate.theme.json in this folder
npx artubeplate theme check look/studio.json --json
npx artubeplate theme build --out src/theme.gen.ts
```

`check` exits with 1 on an error. `build` writes the compiled object as a TypeScript module for a
game without the Vite plugin. Such a game imports its font files itself.

The plugin option `theme: 'look/studio.json'` names another file. `theme: false` turns the step off.
