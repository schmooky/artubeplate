# Languages

A game built on the kit speaks 27 languages with no work from the studio. The session's language comes from the launch URL (`?lng=de`).

| Code | Language | Code | Language | Code | Language |
| --- | --- | --- | --- | --- | --- |
| `en` | English | `ar` | Arabic | `nl` | Dutch |
| `es` | Spanish | `pl` | Polish | `bn` | Bengali |
| `pt` | Portuguese | `ko` | Korean | `ta` | Tamil |
| `de` | German | `hi` | Hindi | `te` | Telugu |
| `fr` | French | `id` | Indonesian | `mr` | Marathi |
| `ru` | Russian | `vi` | Vietnamese | `gu` | Gujarati |
| `tr` | Turkish | `fi` | Finnish | `kn` | Kannada |
| `zh` | Chinese | `it` | Italian | `ml` | Malayalam |
| `ja` | Japanese | `pa` | Punjabi (Gurmukhi) | `ur` | Urdu |

The translations are machine written. Have a native speaker check each language before a release.

## The language of a session

The launch URL names it. Nothing else is read, the browser's own language included.

| In the URL | The session is in |
| --- | --- |
| `?lng=hi` | Hindi. `lng` is Artube's name. `lang`, `language` and `locale` are read too, in that order, and the first one with a value wins. |
| `?lng=hi-IN`, `hi_IN`, `HI` | Hindi. Only the part before `-` or `_` counts, in any case. |
| no parameter, or an empty one | English |
| `?lng=sv`, a code with no texts | English everywhere, the disclaimer included |
| `?lng=ta` in a game with `languages: ['en', 'hi']` | English everywhere, the disclaimer included |

## What is translated

The bar, the menu, the rules and the paytable, the malfunction disclaimer, the intro, the dialogs, the free rounds texts and the announcers: 329 texts in `packages/core/src/i18n/`. English is `en.ts`. Every other language is one file, downloaded only by a session in that language (about 7 kB gzipped).

Names stay as they are: the game's title, `RTP`, `DEMO`. Money and numbers are formatted the same way in every language.

A language is shown only when the whole game speaks it. A session in a language the game does not claim gets English everywhere, the disclaimer included. Artube's checklist asks for exactly that (rows 48 and 67).

## Narrow the list

```ts
createArtubeGame({
  languages: ['en', 'de'], // default: all 27
});
```

## Change a text

`messages` is laid over the kit's texts key by key. The keys are in `en.ts`.

```ts
messages: {
  en: { intro_tap: 'Tap to play' },
  de: { intro_tap: 'Tippen zum Spielen' },
},
```

For more than a few texts keep one JSON file per language and load it on demand:

```ts
const files = import.meta.glob('./locales/*.json');

createArtubeGame({
  messages: { en },
  loadMessages: (language) => files[`./locales/${language}.json`]?.(),
});
```

The example game does this in `src/words.ts`.

## Your own texts

Give each text a key in `messages.en` and read it with `ctx.t` in a view, or with `say` anywhere after the game has started:

```ts
ctx.t('game.moreSpins', { count: 5 }); // "+{{count}} FREE SPINS"
```

`upper(text)` writes capitals by the rules of the session's language. Hard coded English on the canvas is not seen by any check: put it in `messages.en`.

## The math's texts

The math's config writes symbol names, feature rules and intro slides in English. Each has a stable key, so a game translates them in `messages` and the math stays as it is.

| In `settings.config` | Key |
| --- | --- |
| `symbols[].name` | `math.symbol.<id>` |
| `modes.<id>.name`, `.description` | `math.mode.<id>.name`, `math.mode.<id>.description` |
| `GameConfig.modes.<id>.volatility`, `.confirm` | `math.mode.<id>.volatility`, `math.mode.<id>.confirm` |
| `texts.<topic>` | `math.text.<topic>` |
| `features[i].title`, `.text` | `math.feature.<id>.title`, `math.feature.<id>.text` |
| `bonus.name` | `math.bonus.name` |
| `bonus.rules[i]` | `math.bonus.rule.<i + 1>` |
| `intro.subtitle` | `math.intro.subtitle` |
| `intro.slides[i].title`, `.text` | `math.intro.<i + 1>.title`, `math.intro.<i + 1>.text` |

`<id>` of a feature is its `id`, or its place in the list from 1. Keep `{{title}}` and every other `{{placeholder}}` as written. A symbol named Wild, Scatter or Free spins needs no key: the kit has those words.

## The check

`artubeplate trc check` has a row `static:languages`. For every language the game claims it lists the keys of the kit, of `src/locales/en.json` and of the math that have no text in that language. The browser conformance suite reads the same list from the running game. A failing row leaves two ways out: translate the keys, or take the language out of `languages`.

```sh
artubeplate trc check --languages en,de --locales src/locales
```

Without `--languages` the check takes the codes in `src/languages.json` when the game has that file, else all 27. Both example games have it, with all 27 codes: each translates its sample math too. A game scaffolded with `--math` starts as `["en"]` and without the example's `math.*` keys, because that math's texts are the studio's. Translate them in a language's file, add the code to the list, and the game speaks it.

## Fonts

The kit's own text uses the browser's fonts, so every script is drawn. A game that draws text in its own face needs a fallback for the scripts the face lacks: end the font stack with `system-ui, sans-serif`. The example game's face has Latin only, and its Russian, Chinese, Japanese, Korean, Arabic, Hindi and the other languages of India come from the system that way. Its Vietnamese uses the system face for whole words, because the face has only some of the letters.

Arabic and Urdu are laid out right to left: the bar and the menu mirror, and the rules align right.

## Indian languages and Urdu

Hindi and Marathi are written in Devanagari. Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam and Punjabi each have a script of their own. Urdu uses the Arabic script. All of them need shaping: letters join into conjuncts, and some vowel signs sit before or around the consonant they follow.

The browser shapes every text of the kit, on the page and on the canvas.

| Text | Drawn by | Shaping |
| --- | --- | --- |
| The HTML bar and the dialogs | The page | The browser's |
| The canvas menu, the canvas bar, the announcers, the loading screen, the example game's cards | `SilkText`, `SilkRichText`, `drawText` of pixi-silk | Each word is drawn whole through the browser's canvas, then kept as one glyph |
| The intro and the text roles of `ui` | Pixi `Text` | The browser's canvas. Letter spacing is zero for these scripts, because spacing pulls a word apart. |

Two limits of pixi-silk to know about. A word longer than 16 letter groups is cut in two glyphs, and no word of the kit's texts is that long. A style with `letterSpacing` spreads whole words, never the letters of one.

Fonts are the device's. Android, iOS, macOS and Windows 10 and later carry a face for each of these scripts. A device with none draws empty boxes, and no test of the kit covers such a device. A game that must not depend on the device ships the face itself: install the Noto face of the script from npm, load it only in a session of that language, and put its family in the stack before `system-ui`.

```ts
if (LANGUAGE === 'ta') await import('@fontsource-variable/noto-sans-tamil');
```

| Script | Package | Download for a session in it |
| --- | --- | --- |
| Devanagari (`hi`, `mr`) | `@fontsource-variable/noto-sans-devanagari` | 117 kB |
| Bengali | `@fontsource-variable/noto-sans-bengali` | 106 kB |
| Tamil | `@fontsource-variable/noto-sans-tamil` | 50 kB |
| Telugu | `@fontsource-variable/noto-sans-telugu` | 121 kB |
| Gujarati | `@fontsource-variable/noto-sans-gujarati` | 110 kB |
| Kannada | `@fontsource-variable/noto-sans-kannada` | 89 kB |
| Malayalam | `@fontsource-variable/noto-sans-malayalam` | 88 kB |
| Gurmukhi (`pa`) | `@fontsource-variable/noto-sans-gurmukhi` | 33 kB |
| Arabic (`ur`, `ar`) | `@fontsource-variable/noto-sans-arabic` | 162 kB |

Sizes are the script's own WOFF2 file of version 6.0.0. Other sessions download nothing. Wait for the face before the first text is drawn ([FONTS.md](./FONTS.md#loading-order)).

## Add a language

1. Copy `en.ts` to `<code>.ts` in `packages/core/src/i18n/` and translate the values.
2. Add the code to `KIT_LANGUAGES` and to the loaders in `index.ts`.
3. Add the disclaimer to `packages/core/src/rules/disclaimer.ts`.
4. Add the code to the game's `src/locales/` when the game has texts of its own.
5. Run `pnpm exec vitest run tests/i18n.test.ts tests/rules-disclaimer.test.ts` in `packages/core`.

A game can also bring a language the kit lacks: name it in `languages` and give all its texts in `messages`. The check then lists every kit key it still needs.
