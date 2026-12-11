# Loading screens

What the player sees from the first paint to the first spin, in order:

```
Artube loader  →  your own screen (optional)  →  intro cards (optional)  →  the game, idle
```

Each hand-over is one movement: the next screen is put on the page **under** the one that is
leaving, so there is never a frame of bare page, and the last screen does not pop off, it
dissolves into what the game drew underneath.

## The Artube loader (default)

`@artube/loader`'s Vite plugin (`artubePartnerLoader()`) writes the platform's screen into
`index.html`; the core drives its progress bar across the boot (connect, session, art) and fades
it. It is mandatory on Artube and you get it by doing nothing.

```ts
createArtubeGame({
  loader: { manual: true },   // the game reports its own art: ctx.loader.setProgress(0.7 + 0.2 * p), then ctx.loader.done()
});
```

## Your own screen after it

A studio logo over the game's backdrop, blurred, with a progress bar. When loading ends the blur
clears, the logo and the dark veil fade, and the screen fades off the same backdrop drawn by the
game: the intro seems to grow out of the loader.

```ts
createArtubeGame({
  loader: {
    manual: true,
    studio: {
      logo: '/studio.svg',              // or an element of your own (inline SVG, a Lottie host); or just `title`
      background: '/splash.webp',       // the same picture the game draws as its backdrop
      caption: (p) => `${Math.round(p * 100)}%`,
      blur: 18,                         // px; 0 leaves the picture sharp
      dim: 0.45,                        // darkness over the picture
      accent: '#ffd36b',                // the bar and the caption
      bar: { width: 280, height: 4 },   // or false for none
      minMs: 900,                       // least time on screen, so a fast load does not flash it
      exit: 'unblur',                   // or 'fade'
      exitMs: 650,
    },
  },
});
```

| Option | Default | What it does |
| --- | --- | --- |
| `from` | `0.6` with the Artube loader, `0` without | Boot progress at which this screen takes over. The Artube loader covers connecting, this one the art. `1` shows it only when everything is loaded: a logo beat of `minMs` before the intro. |
| `logo` / `title` | none | An image URL or an element; without a logo the title is set in type. |
| `background` | none | The picture behind. Without one the screen is `color` and leaves with a fade. |
| `blur`, `dim`, `color`, `accent`, `font`, `logoWidth`, `bar` | 18, 0.45, `#0b0d10`, white, the page's, 320, on | The look. |
| `caption` | none | A line under the bar; a function gets the progress. |
| `minMs` | 900 | Least time on screen. |
| `exit`, `exitMs` | `unblur` with a background, 650 | How and how fast it leaves. |
| `className` | none | Your class on the root: restyle `.ap-splash__logo`, `__bar`, `__caption`, `__title` from your own CSS. |

It is DOM and CSS on purpose: it must be up before the renderer exists, it must not compete with
the game for the GPU while textures decode, and the blur is one CSS filter. Players who ask for
reduced motion get a short fade and no blur animation.

### Why the hand-over has no seam

`ctx.loader.done()` resolves at the moment what is underneath starts to show (for the `unblur`
exit: when the picture is sharp and the screen begins to fade), not when the screen is gone. Start
the intro on it and the cards enter while the last of the loader fades:

```ts
scene.startAfter(ctx.loader.done());   // the showcase does exactly this
await ctx.loader.gone;                 // only if something must wait until the screen is off the page
```

For the seam to vanish, the game must already have drawn its backdrop by then (the showcase draws
the board once off-screen while the loader is up), and `background` must be that same picture.

## Your own screen instead of the Artube loader

Only where the platform has agreed to it: the Artube loader is a platform requirement.

```ts
createArtubeGame({ loader: { artube: false, studio: { … } } });
```

Take `artubePartnerLoader()` out of `vite.config` too. Then put your screen on the page from the
first paint, before any script has loaded, with the plugin that writes the same markup into
`index.html`; at run time the game takes that element over (progress, the exit) and builds none:

```ts
// vite.config.ts
import { artubeplate, studioSplash } from '@artubeplate/core/vite';

plugins: [
  studioSplash({ logo: '/studio.svg', background: '/splash.webp', accent: '#ffd36b' }),
  artubeplate(),
],
```

`logo` and `background` are paths as you would write them in `index.html`. Give
`loader.studio` the same look. The plugin also works together with the Artube loader (its screen
sits above yours until it leaves).

## A loader that is entirely yours

Anything with `show`, `setProgress` and `hide` is a loading screen: a Spine logo, a Lottie, a
Pixi scene on the core's stage.

```ts
import type { LoaderScreen } from '@artubeplate/core';

const mine: LoaderScreen & { from?: number } = {
  from: 0.6,
  minMs: 1200,
  show() { /* put it on screen (it may be under a screen that is about to leave) */ },
  setProgress(p) { /* 0..1 over the stretch of the boot it covers */ },
  async hide() { /* play the exit; resolve when it is off */ },
  revealAfterMs: 400,   // how long into the exit the game underneath starts to show
};

createArtubeGame({ loader: { studio: mine } });
```

Several screens in a row (a publisher logo, then the studio's) are stages of one `GameLoader`:

```ts
import { GameLoader, createStudioSplash } from '@artubeplate/core';

new GameLoader([
  { screen: publisherLogo, from: 0 },
  { screen: createStudioSplash({ … }), from: 0.5 },
]);
```

## If the boot fails

A game that cannot start (no session, no connection) removes every loading screen at once and
shows the boot's own notice. A custom screen may give `remove()` for that; without it `hide()` is
called.
