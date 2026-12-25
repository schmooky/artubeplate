# Loading screens

The player sees the Artube loader, then your studio screens in order, then the intro. Each screen
is shown under the one that leaves, so no frame shows the bare page.

```ts
import { createArtubeGame } from '@artubeplate/core';
import { createCanvasLoader, textureBar } from '@artubeplate/core/loader';

createArtubeGame({
  loader: {
    manual: true,
    // On the page before the renderer exists. One screen, or a list.
    studio: { title: 'Moonrise', background: '/splash.webp', from: 0.15, exit: 'fade' },
  },
  mountView: async (host, ctx) => {
    const art = await Assets.load(['backdrop.webp', 'bar-track.png', 'bar-fill.png']);
    const backdrop = new Sprite(art['backdrop.webp']);      // the game's own backdrop
    ctx.app.stage.addChild(backdrop);
    ctx.loader.add(createCanvasLoader({                     // takes over from here
      app: ctx.app,
      backdrop,
      mascot: { view: fox, animations: { enter: 'wave', idle: 'idle', exit: 'jump' } },
      bar: textureBar(art['bar-track.png'], art['bar-fill.png']),
      slides: [{ title: 'load.ways.title', text: 'load.ways.text' }],
    }));
    await loadAssets(assets, { onProgress: (p) => ctx.loader.setProgress(0.7 + 0.2 * p) });
    const scene = new Scene(host, ctx, { backdrop });
    scene.startAfter(ctx.loader.done());                    // the intro enters as the screen leaves
    return scene;
  },
});
```

## `loader`

| Option | Default | What it does |
| --- | --- | --- |
| `artube` | `true` | The Artube loading screen, first. It is mandatory on Artube. Turn it off only where the platform has agreed. |
| `studio` | none | Your screens after it: one or a list. Each is options for the DOM splash, or a screen object of your own. |
| `manual` | `false` | `true`: the game calls `ctx.loader.done()`. Otherwise the core calls it once the view is mounted. |

`artubePartnerLoader()` from `@artube/loader` writes the Artube screen into `index.html`. Without
the plugin the boot still runs and warns in the console.

## The chain

Every screen has `from`: the boot progress, 0 to 1, at which it takes over. The core reports 0.05
at the start, 0.15 with the sound set up, 0.35 connected, 0.55 with a session, 0.7 before `mountView` and 0.9 after it. A
screen gets its own progress, 0 to 1 over its stretch.

Without `from` the first studio screen starts at 0.6 next to the Artube loader and at 0 without
it, and later ones share the rest evenly. `from: 0.15` makes the Artube loader a short preloader.
`from: 1` is a logo beat, shown for `minMs` when everything is loaded.

`ctx.loader.add(screen, from?)` joins a screen while the boot runs. Without `from` it takes over
now. `ctx.loader.done()` resolves when the last screen starts to show what is under it.
`ctx.loader.gone` resolves when it is off the page.

## The DOM splash

A logo or title over a blurred picture, a bar and slides. It is DOM and CSS, so it is up before
the renderer.

| Option | Default | What it does |
| --- | --- | --- |
| `logo`, `title` | none | An image URL or an element. The title is set in type when there is no logo. |
| `background` | none | The picture behind. Without one the screen is `color`. |
| `blur`, `dim`, `color` | `18`, `0.45`, `#0b0d10` | Blur in px, the darkness over the picture, the colour behind it. |
| `accent`, `font`, `logoWidth` | white, the page's, `320` | Bar and caption colour, font family, widest logo. |
| `bar` | on | `false` for none, or `{ width, height, radius, track }`. Square by default. |
| `caption` | none | A line under the bar: a string, or a function of the progress. |
| `slides`, `slideMs` | none, `4000` | Slides of `{ title, text, picture }`. A press shows the next, and so does the timer. `false` turns the timer off. |
| `minMs` | `900` | Least time on screen. |
| `exit`, `exitMs` | `unblur` with a background, `650` | `unblur` clears the blur into the game's picture. Use `fade` when another loading screen follows. In a list, every screen but the last fades by default. |
| `className`, `host` | none, `document.body` | Your class on the root (`.ap-splash__logo`, `__bar`, `__caption`, `__title`, `__slides`), and where it mounts. |

`studioSplash(look)` from `@artubeplate/core/vite` writes the same screen into `index.html`, on the
page from the first paint. Give `loader.studio` the same look. With `artube: false`, also take
`artubePartnerLoader()` out of `vite.config.ts`.

## The canvas screen

`createCanvasLoader` from `@artubeplate/core/loader` draws on the game's canvas. Make it in
`mountView` once its few pictures are loaded. A game that does not import the entry ships none of
it. It needs `pixi-silk`.

| Option | Default | What it does |
| --- | --- | --- |
| `app` | required | `ctx.app`. |
| `backdrop` | none | A display object the game owns. Blurred while loading, sharp again when the screen leaves. It stays where the game put it. One with no parent is added under the screen and left there. |
| `blur`, `dim`, `color` | `12`, `0.6`, `#0b0d10` | Blur of the backdrop, and the veil over it. With no backdrop `dim` is `1`. |
| `accent`, `ink`, `font` | `#dcfa43`, `#f3f6e8`, the kit's typography | Colours and the font family. |
| `mascot` | none | A display object, or `{ view, animations, onEnter, onProgress, onExit, keep, size }`. |
| `bar` | `flatBar()` | A bar, a function `(progress) => void`, options for the flat bar, or `false`. |
| `caption` | none | A text or message key, or a function of the progress. |
| `slides`, `slideMs` | none, `4000` | Slides of `{ title, text, picture, inlines }`. A press anywhere shows the next. |
| `minMs`, `exitMs` | `900`, `650` | Least time on screen, and the exit's length. |
| `layout` | `canvasLoaderLayout` | `(parts, size) => void` to place the parts yourself. |

| Bar | What it is |
| --- | --- |
| `flatBar({ width, height, color, track, stroke })` | A flat square bar. |
| `textureBar(track, fill)` | Two textures. The fill is revealed from its left edge. |
| `spineBar(spine, { animation, duration })` | One Spine animation held at the progress's place in it. |
| `spineBar(spine, { steps: ['a', 'b', 'c'] })` | One animation per stretch of the progress. |
| `{ view, update(progress) }` | Your own. |

A mascot's `animations` are Spine animation names: `enter` plays once, `idle` loops, `exit` plays
as the screen leaves. The hooks work for any display object. The screen destroys the mascot, the
bar and the slide pictures when it leaves. `keep: true` gives the mascot back.

A slide's `title` and `text` go through the game's messages: a key is shown in the session's
language, any other string as written ([LANGUAGES.md](./LANGUAGES.md)). `{coin}` in a `text` shows
`inlines.coin.object` inside the line.

On the exit the parts fade, the veil lifts and the blur clears over `exitMs`. Then `done()`
resolves. Players who ask for reduced motion get a bar that jumps and a short fade.

## A screen of your own

Any object with `show()`, `setProgress(p)` and `hide()` is a screen (`LoaderScreen`). Optional:
`from`, `minMs`, `remove()` for a boot error, and `revealAfterMs`, how long into the exit the game
underneath shows. Give it to `loader.studio` or to `ctx.loader.add()`.

A game that cannot start removes every screen at once and shows the boot's own notice.
