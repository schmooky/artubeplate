import { Sprite, Texture } from 'pixi.js';
import { gsap } from 'gsap';
import { GameLoader, createStudioSplash, type StudioSplashOptions } from '@artubeplate/core';
import { label } from '@artubeplate/core/ui';
import { canvasUrl, landscapeCanvas } from '../../lib/demo-art';
import { story } from '../../story';

export default story({
  id: 'loader/studio-splash',
  order: 1,
  group: 'Loader',
  title: 'Studio splash',
  summary: 'A studio’s own loading screen: a title or logo over a blurred picture, a progress bar, and an exit that clears into the game.',
  source: 'packages/core/src/game/splash.ts',
  controls: {
    replay: { type: 'action', label: 'Replay the load' },
    loadMs: { type: 'number', value: 2500, min: 200, max: 10000, step: 100, label: 'Fake load (ms)' },
    blur: { type: 'number', value: 18, min: 0, max: 60, step: 1, label: 'blur (px)' },
    dim: { type: 'number', value: 0.45, min: 0, max: 1, step: 0.05, label: 'dim' },
    exit: { type: 'select', value: 'unblur', options: ['unblur', 'fade'], label: 'exit' },
    exitMs: { type: 'number', value: 650, min: 0, max: 3000, step: 50, label: 'exitMs' },
    accent: { type: 'color', value: '#ffffff', label: 'accent' },
    bar: { type: 'boolean', value: true, label: 'bar' },
    minMs: { type: 'number', value: 900, min: 0, max: 5000, step: 100, label: 'minMs' },
  },
  docs: `
## What it is

A loading screen that belongs to the studio, not the platform: a logo (or a title) over a blurred
picture, a progress bar and a caption. It is **DOM and CSS on purpose**: it has to be on screen
before the renderer exists, and it must not compete with the game for the GPU while the art
loads.

The part to look at is the **exit**. Give it the same picture the game draws as its backdrop,
and when loading ends the blur clears, the veil and the logo fade, and what is left is the game's
own picture underneath. The intro seems to grow out of the loader instead of cutting to it.

**Artube's loading screen is the platform's and stays the default.** This screen comes *after*
it, for the stretch where the art loads (see the next story). Showing it *instead* needs
\`artube: false\`, and that only where the platform has agreed to it.

## How to use it

In a game, one option:

\`\`\`ts
import { createArtubeGame } from '@artubeplate/core';
import backdrop from './assets/backdrop.jpg';
import logo from './assets/studio-logo.svg';

createArtubeGame({
  config, interpretBook, mountView, phases,
  loader: {
    manual: true,                       // the game calls ctx.loader.done() when its art is in
    studio: {
      logo,
      background: backdrop,             // the picture the game itself draws underneath
      caption: (p) => \`\${Math.round(p * 100)}%\`,
      blur: 18, dim: 0.45, accent: '#ffffff',
      minMs: 900,                       // a fast load does not flash it
      exit: 'unblur', exitMs: 650,
    },
  },
});
\`\`\`

To have it on screen from the **first paint**, before any script has loaded, write the same look
into index.html at build time; the runtime adopts that element (\`#ap-splash\`) and does not build
a second one:

\`\`\`ts
// vite.config.ts
import { studioSplash } from '@artubeplate/core/vite';
export default defineConfig({ plugins: [studioSplash({ logo: '/studio-logo.svg', background: '/backdrop.jpg' })] });
\`\`\`

## Options that matter

| Option | Default | |
| --- | --- | --- |
| \`logo\` | none | An image URL, or an element of your own (inline SVG, a Lottie host). |
| \`title\` | none | Shown when there is no logo; also the screen's accessible name. |
| \`background\` | none | Image URL. Without one the screen is \`color\` (\`#0b0d10\`). |
| \`blur\` / \`dim\` | \`18\` / \`0.45\` | Blur of the picture in px; darkness over it, 0..1. |
| \`bar\` | \`true\` | \`false\` for none, or \`{ width, height, radius, track }\`. |
| \`caption\` | none | A string, or \`(progress) => string\`. |
| \`minMs\` | \`900\` | Least time on screen. |
| \`exit\` | \`unblur\` with a background, else \`fade\` | How it leaves, over \`exitMs\` (650). |
| \`host\` | \`document.body\` | Where it mounts. In another element it fills that element. |

## What the artist delivers

- The **backdrop** at the size the game draws it (a JPEG is fine), with nothing in it that must be
  read: it is seen blurred and dimmed.
- The **logo** as SVG or a PNG with alpha, at least 640 px wide (it is shown at up to 320 CSS px).

## Gotchas

- \`done()\` resolves when what is underneath **starts to show** (after \`exitMs\` with
  \`unblur\`), not when the screen is gone: start the intro then. \`loader.gone\` is the end.
- The picture must really be the one underneath, at the same fit, or the hand-over is a jump.
- With \`prefers-reduced-motion\` the exit is a short fade.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    // The game's backdrop, and the very same picture for the splash.
    const picture = landscapeCanvas();
    const url = canvasUrl(picture);
    const backdrop = new Sprite(Texture.from(picture));
    backdrop.anchor.set(0.5);
    const title = label('display', 'The game');
    title.anchor.set(0.5);
    stage.app.stage.addChild(backdrop, title);
    const fit = (): void => {
      // "cover", as the splash's CSS does (`background: center / cover`).
      backdrop.scale.set(Math.max(stage.width / picture.width, stage.height / picture.height));
      backdrop.position.set(stage.width / 2, stage.height / 2);
      title.position.set(stage.width / 2, stage.height / 2);
      title.scale.set(Math.min(1, stage.width / 700));
    };
    const offResize = stage.onResize(fit);
    fit();

    let loader: GameLoader | null = null;
    let timer = 0;
    let run = 0;
    const play = async (): Promise<void> => {
      const mine = ++run;
      cancelAnimationFrame(timer);
      loader?.remove();
      gsap.killTweensOf(title);
      title.alpha = 0;
      const v = ctx.values;
      const options: StudioSplashOptions = {
        host: ctx.host, // fill the story's box; a game leaves this out and it covers the page
        title: 'Moonrise Studio',
        background: url,
        caption: (p) => `${Math.round(p * 100)}%`,
        blur: Number(v.blur),
        dim: Number(v.dim),
        accent: String(v.accent),
        bar: !!v.bar,
        exit: v.exit === 'fade' ? 'fade' : 'unblur',
        exitMs: Number(v.exitMs),
        minMs: Number(v.minMs),
        font: 'Montserrat, system-ui, sans-serif',
      };
      const mineLoader = (loader = new GameLoader([{ screen: createStudioSplash(options), from: 0 }]));
      ctx.log('new GameLoader([{ screen: createStudioSplash(options), from: 0 }]): the screen is shown');
      // The fake load: progress from 0 to 1 over `loadMs`.
      const started = performance.now();
      const total = Math.max(1, Number(v.loadMs));
      await new Promise<void>((resolve) => {
        const step = (): void => {
          if (mine !== run) return resolve();
          const p = Math.min(1, (performance.now() - started) / total);
          mineLoader.setProgress(p);
          if (p < 1) timer = requestAnimationFrame(step);
          else resolve();
        };
        step();
      });
      if (mine !== run) return;
      ctx.log('loaded: calling loader.done()');
      const t0 = performance.now();
      await mineLoader.done();
      if (mine !== run) return;
      ctx.log(`done() resolved after ${Math.round(performance.now() - t0)} ms: the picture is sharp, the intro enters now`);
      gsap.fromTo(title, { alpha: 0, y: stage.height / 2 + 24 }, { alpha: 1, y: stage.height / 2, duration: 0.5, ease: 'power2.out' });
      await mineLoader.gone;
      if (mine === run) ctx.log(`loader.gone resolved after ${Math.round(performance.now() - t0)} ms: the screen is off the page`);
    };
    void play();
    ctx.onControl(() => void play());

    return () => {
      run++;
      cancelAnimationFrame(timer);
      loader?.remove();
      gsap.killTweensOf(title);
      offResize();
    };
  },
});
