# Languages

A game built on the kit speaks 18 languages with no work from the studio. The session's language comes from the launch URL (`?lng=de`, also `lang`, `language`, `locale`).

| Code | Language | Code | Language | Code | Language |
| --- | --- | --- | --- | --- | --- |
| `en` | English | `tr` | Turkish | `hi` | Hindi |
| `es` | Spanish | `zh` | Chinese | `id` | Indonesian |
| `pt` | Portuguese | `ja` | Japanese | `vi` | Vietnamese |
| `de` | German | `ar` | Arabic | `fi` | Finnish |
| `fr` | French | `pl` | Polish | `it` | Italian |
| `ru` | Russian | `ko` | Korean | `nl` | Dutch |

The translations are machine written. Have a native speaker check each language before a release.

## What is translated

The bar, the menu, the rules and the paytable, the malfunction disclaimer, the intro, the dialogs, the free rounds texts and the announcers: 328 texts in `packages/core/src/i18n/`. English is `en.ts`. Every other language is one file, downloaded only by a session in that language (about 7 kB gzipped).

Names stay as they are: the game's title, `RTP`, `DEMO`. Money and numbers are formatted the same way in every language.

A language is shown only when the whole game speaks it. A session in a language the game does not claim gets English everywhere, the disclaimer included. Artube's checklist asks for exactly that (rows 48 and 67).

## Narrow the list

```ts
createArtubeGame({
  languages: ['en', 'de'], // default: all 18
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

## Fonts

The kit's own text uses the browser's fonts, so every script is drawn. A game that draws text in its own face needs a fallback for the scripts the face lacks: end the font stack with `system-ui, sans-serif`. The example game's face has Latin only, and its Russian, Chinese, Japanese, Korean, Arabic and Hindi come from the system that way. Its Vietnamese uses the system face for whole words, because the face has only some of the letters.

Arabic is laid out right to left: the bar and the menu mirror, and the rules align right.

## Add a language

1. Copy `en.ts` to `<code>.ts` in `packages/core/src/i18n/` and translate the values.
2. Add the code to `KIT_LANGUAGES` and to the loaders in `index.ts`.
3. Add the disclaimer to `packages/core/src/rules/disclaimer.ts`.
4. Run `pnpm exec vitest run tests/i18n.test.ts` in `packages/core`.

A game can also bring a language the kit lacks: name it in `languages` and give all its texts in `messages`. The check then lists every kit key it still needs.
