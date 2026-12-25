# Loading screens

From the first paint to the first spin the player sees the Artube loader, then your own screen if
you add one, then the intro cards, then the game. Each screen is put on the page under the one
that is leaving, so no frame shows the bare page.

| `loader` option | Default | What it does |
| --- | --- | --- |
| `artube` | `true` | The Artube loading screen. Turn it off only where the platform has agreed to it. |
| `studio` | none | Your own screen after it: options for the built-in splash, or a screen object of your own. |
| `manual` | `false` | `true`: the game calls `ctx.loader.done()` itself. Otherwise the core calls it once the view is mounted. |

## The Artube loader (default)

`artubePartnerLoader()`, the Vite plugin of `@artube/loader`, writes the platform's screen into
`index.html`. The core drives its progress bar across the boot and fades it. It is mandatory on
Artube. Without the plugin the boot still runs and warns in the console.

The core sets progress 0.7 before `mountView` and 0.9 after it. A game with `manual: true` maps
its own loading in between with `ctx.loader.setProgress(p)`. A value below the last one is
ignored.

## Your own screen after it

A studio logo or title over the game's backdrop, blurred, with a progress bar. When loading ends
the blur clears and the logo and the dark veil fade. It is DOM and CSS, so it is up before the
renderer exists.

```ts
createArtubeGame({
  loader: {
    manual: true,
    studio: {
      logo: '/studio.svg',              // or an element of your own, or only a `title`
      background: '/splash.webp',       // the same picture the game draws as its backdrop
      caption: (p) => `${Math.round(p * 100)}%`,
      blur: 18,
      dim: 0.45,
      accent: '#ffd36b',
      bar: { width: 280, height: 4 },   // or false for none
      minMs: 900,
      exit: 'unblur',                   // or 'fade'
      exitMs: 650,
    },
  },
});
```

| Option | Default | What it does |
| --- | --- | --- |
| `from` | `0.6` with the Artube loader, `0` without | Boot progress at which this screen takes over. `1` shows it only when everything is loaded, for `minMs`. |
| `logo` | none | An image URL, or an element of your own. |
| `title` | none | Set in type when there is no logo. |
| `background` | none | The picture behind. Without one the screen is `color` and leaves with a fade. |
| `blur`, `dim` | `18`, `0.45` | Blur of the picture in px, and the darkness over it. |
| `color` | `#0b0d10` | Behind the picture, and the whole screen without one. |
| `accent` | white | The bar and the caption. |
| `font` | the page's | Family of the title and the caption. |
| `logoWidth` | `320` | Widest the logo gets. |
| `bar` | on | The progress bar. `false` for none. |
| `caption` | none | A line under the bar: a string, or a function of the progress. |
| `minMs` | `900` | Least time on screen. |
| `exit` | `unblur` with a background, else `fade` | How it leaves. |
| `exitMs` | `650` | How long the exit takes. |
| `className` | none | Your class on the root: restyle `.ap-splash__logo`, `__bar`, `__caption`, `__title` from your own CSS. |
| `host` | `document.body` | Where it mounts. |

Players who ask for reduced motion get a short fade and no blur animation.

### The hand-over

`ctx.loader.done()` resolves when what is underneath starts to show, before the screen is gone.
For the `unblur` exit that is when the picture is sharp and the screen begins to fade. Start the
intro on it:

```ts
scene.startAfter(ctx.loader.done());   // the template does this
await ctx.loader.gone;                 // only if something must wait until the screen is off the page
```

The game must have drawn its backdrop by then, and `background` must be that same picture.

## Your own screen instead of the Artube loader

Only where the platform has agreed to it.

```ts
createArtubeGame({ loader: { artube: false, studio: { logo: '/studio.svg', background: '/splash.webp' } } });
```

Take `artubePartnerLoader()` out of `vite.config.ts` too. To have your screen on the page from the
first paint, write it into `index.html` at build time. At run time the game takes that element
over.

```ts
// vite.config.ts
import { artubeplate, studioSplash } from '@artubeplate/core/vite';

plugins: [
  studioSplash({ logo: '/studio.svg', background: '/splash.webp', accent: '#ffd36b' }),
  artubeplate(),
],
```

`logo` and `background` are paths as you would write them in `index.html`. Give `loader.studio`
the same look. The plugin also works with the Artube loader, whose screen is above yours until it
leaves.

## A loader that is entirely yours

Anything with `show`, `setProgress` and `hide` is a loading screen.

```ts
import type { LoaderScreen } from '@artubeplate/core';

const mine: LoaderScreen & { from?: number } = {
  from: 0.6,
  minMs: 1200,
  show() { /* put it on screen, possibly under a screen that is about to leave */ },
  setProgress(p) { /* 0..1 over the stretch of the boot it covers */ },
  async hide() { /* play the exit, resolve when it is off */ },
  revealAfterMs: 400,   // how long into the exit the game underneath starts to show
};

createArtubeGame({ loader: { studio: mine } });
```

`createArtubeGame` takes one studio screen. For several in a row, build a `GameLoader` yourself:

```ts
import { GameLoader, createStudioSplash } from '@artubeplate/core';

new GameLoader([
  { screen: publisherLogo, from: 0 },
  { screen: createStudioSplash({ title: 'Studio' }), from: 0.5 },
]);
```

## If the boot fails

A game that cannot start removes every loading screen at once and shows the boot's own notice. A
custom screen may give `remove()` for that. Without it `hide()` is called.
