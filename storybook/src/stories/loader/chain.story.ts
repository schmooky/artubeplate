import { Container, Sprite, Texture } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens } from '@artubeplate/core/motion';
import { GameLoader, createStudioSplash, type LoaderScreen } from '@artubeplate/core';
import { createCanvasLoader, flatBar, textureBar, type LoaderBar, type LoaderMascot } from '@artubeplate/core/loader';
import { label } from '@artubeplate/core/ui';
import { canvasUrl, landscapeCanvas } from '../../lib/demo-art';
import { story } from '../../story';

const INK = 0xf3f6e8;
const LIME = 0xdcfa43;
const DARK = 0x14170f;

/** Stands in for the platform's screen, which only `@artube/loader`'s Vite plugin can put on a page. */
function platformScreen(host: HTMLElement): LoaderScreen {
  const el = document.createElement('div');
  el.style.cssText = 'position:absolute;inset:0;z-index:9995;display:grid;place-items:center;background:#101114;color:#fff;font:800 14px/1.4 Montserrat,system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase;transition:opacity .35s linear';
  el.innerHTML = '<div style="display:grid;gap:18px;justify-items:center"><div>Platform loader</div><div style="width:220px;height:4px;background:rgba(255,255,255,.2)"><i style="display:block;height:100%;width:0;background:#fff"></i></div></div>';
  const fill = el.querySelector('i')!;
  return {
    show: () => host.append(el),
    setProgress: (p) => (fill.style.width = `${p * 100}%`),
    async hide() {
      el.style.opacity = '0';
      await new Promise((r) => setTimeout(r, 350));
      el.remove();
    },
    remove: () => el.remove(),
  };
}

/** A mascot of plain squares: a head, two eyes that follow the bar, a mouth that opens with it. */
function squareMascot(): LoaderMascot {
  const view = new Container();
  const head = new SilkGraphics();
  head.rect(-130, -130, 260, 260).fill({ color: DARK });
  head.stroke({ width: 6, color: INK, alignment: 'inside' });
  const eyes = new Container();
  for (const x of [-56, 56]) eyes.addChild(new SilkGraphics().rect(x - 22, -22, 44, 44).fill({ color: LIME }));
  eyes.y = -36;
  const mouth = new SilkGraphics();
  mouth.rect(-70, -9, 140, 18).fill({ color: INK });
  mouth.y = 62;
  mouth.scale.x = 0.15;
  view.addChild(head, eyes, mouth);
  return {
    view,
    size: { width: 260, height: 260 },
    onEnter: () => void tweens.fromTo(view.scale, { x: 0.8, y: 0.8 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(2)' }),
    onProgress(p) {
      eyes.x = -30 + 60 * p;
      mouth.scale.x = 0.15 + 0.85 * p;
    },
    onExit: () => void tweens.to(view, { y: -60, duration: 0.25, ease: 'power2.in' }),
  };
}

/** Two flat pictures painted on canvases: what a game would load as `bar-track.png` and `bar-fill.png`. */
function paintedBar(): LoaderBar {
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d')!);
    return Texture.from(c);
  };
  const track = paint(460, 44, (g) => {
    g.fillStyle = '#14170f';
    g.fillRect(0, 0, 460, 44);
    g.strokeStyle = '#f3f6e8';
    g.lineWidth = 4;
    g.strokeRect(2, 2, 456, 40);
  });
  const fill = paint(440, 24, (g) => {
    for (let x = 0; x < 440; x += 22) {
      g.fillStyle = '#dcfa43';
      g.fillRect(x, 0, 18, 24);
    }
  });
  return textureBar(track, fill);
}

export default story({
  id: 'loader/chain',
  order: 3,
  group: 'Loader',
  title: 'The chain: preloader, studio screens, intro',
  summary: 'The platform’s screen as a short preloader, a studio splash, then a screen on the canvas with a mascot, a bar and rules to read, and a hand-over with no cut.',
  source: 'packages/core/src/loader/index.ts',
  controls: {
    replay: { type: 'action', label: 'Replay the boot' },
    loadMs: { type: 'number', value: 9000, min: 1000, max: 30000, step: 500, label: 'Fake boot (ms)' },
    bar: { type: 'select', value: 'flat', options: ['flat', 'textures', 'none'], label: 'bar' },
    mascot: { type: 'boolean', value: true, label: 'mascot' },
    slides: { type: 'boolean', value: true, label: 'slides' },
    slideMs: { type: 'select', value: '2500', options: ['2500', '5000', 'false'], label: 'slideMs' },
    blur: { type: 'number', value: 12, min: 0, max: 40, step: 1, label: 'blur' },
    dim: { type: 'number', value: 0.6, min: 0, max: 1, step: 0.05, label: 'dim' },
    exitMs: { type: 'number', value: 650, min: 0, max: 3000, step: 50, label: 'exitMs' },
  },
  docs: `
## What it is

Three screens in a row over one fake boot:

1. **The platform's screen**, from 0 to 0.15: a short preloader. (A stand-in here. The real Artube
   screen comes from \`@artube/loader\`'s Vite plugin.)
2. **A DOM splash**, from 0.15: the studio's title and two slides, on the page before the
   renderer exists.
3. **A screen on the canvas**, added at 0.5: the game's own backdrop blurred, a mascot, a bar,
   slides. Press the screen for the next slide.

Then the exit: the bar, the mascot and the slides leave, the veil lifts, the blur clears. The
backdrop never moved. It is the game's own object, and the title (the "intro" here) enters over it.

## In a game

\`\`\`ts
import { createCanvasLoader, textureBar } from '@artubeplate/core/loader';

createArtubeGame({
  loader: { manual: true, studio: { title: 'Moonrise', from: 0.15, slides: [{ title: 'load.tip1' }] } },
  mountView: async (host, ctx) => {
    const backdrop = new Sprite(await Assets.load('backdrop.webp'));   // the game's own
    ctx.app.stage.addChild(backdrop);
    ctx.loader.add(createCanvasLoader({
      app: ctx.app,
      backdrop,
      mascot: { view: fox, onProgress: (p) => (fox.x = 200 * p) },
      bar: textureBar(track, fill),
      slides: [{ title: 'load.ways.title', text: 'load.ways.text' }],
    }));
    await loadAssets(rest, { onProgress: (p) => ctx.loader.setProgress(0.7 + 0.2 * p) });
    scene.startAfter(ctx.loader.done());
  },
});
\`\`\`

## The parts

- **Backdrop**: a display object the game owns. Blurred while loading, given back as it was.
- **Mascot**: any display object. \`onEnter\`, \`onProgress\`, \`onExit\` let it react. For a Spine
  skeleton, \`animations: { enter, idle, exit }\` plays them by name.
- **Bar**: \`flatBar()\` (the default), \`textureBar(track, fill)\`, \`spineBar(spine, { animation })\`,
  or \`(progress) => void\`.
- **Slides**: a title, a text, a picture. A title or a text that is a key of the game's messages is
  shown in the session's language. \`{name}\` in a text shows a picture inside the line.

Nothing moves by itself. The bar follows the progress, a slide changes on a press or on its timer.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const picture = landscapeCanvas(1280, 720, 96);
    // The game's own backdrop and its "intro": both stay the story's, the loader only borrows the first.
    const backdrop = new Sprite(Texture.from(picture));
    backdrop.anchor.set(0.5);
    const title = label('display', 'The intro');
    title.anchor.set(0.5);
    stage.app.stage.addChild(backdrop, title);
    const fit = (): void => {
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
      ctx.host.querySelectorAll('.ap-splash').forEach((el) => el.remove());
      tweens.killTweensOf(title);
      title.alpha = 0;

      const splash = createStudioSplash({
        host: ctx.host,
        title: 'Moonrise Studio',
        background: canvasUrl(picture),
        accent: '#dcfa43',
        font: 'Montserrat, system-ui, sans-serif',
        slides: [
          { title: 'Loading the game', text: 'This screen is DOM and CSS. It is up before the renderer.' },
          { title: 'Press for the next', text: 'Or wait for the timer.' },
        ],
        slideMs: 2500,
        minMs: 0,
        // Another screen follows: it fades, it does not clear its blur.
        exit: 'fade',
      });
      const mineLoader = (loader = new GameLoader([
        { screen: platformScreen(ctx.host), from: 0 },
        { screen: splash, from: 0.15 },
      ]));
      ctx.log('0: the platform screen, as a preloader');
      let joined = false;
      const join = (): void => {
        joined = true;
        const coin = (): Container => new SilkGraphics().rect(0, 0, 20, 20).fill({ color: LIME });
        const pictureOf = (color: number): Container => {
          const g = new SilkGraphics();
          for (let i = 0; i < 5; i++) g.rect(i * 62, 0, 54, 54).fill({ color: i === 2 ? color : DARK });
          return g;
        };
        const slideMs = ctx.values.slideMs === 'false' ? false : Number(ctx.values.slideMs);
        const screen = createCanvasLoader({
          app: stage.app,
          backdrop,
          blur: Number(ctx.values.blur),
          dim: Number(ctx.values.dim),
          exitMs: Number(ctx.values.exitMs),
          font: 'Montserrat, system-ui, sans-serif',
          ...(ctx.values.mascot ? { mascot: squareMascot() } : {}),
          bar: ctx.values.bar === 'none' ? false : ctx.values.bar === 'textures' ? paintedBar() : flatBar(),
          caption: (p) => `${Math.round(p * 100)}%`,
          ...(ctx.values.slides
            ? {
                slides: [
                  { title: 'Five reels, 243 ways', text: 'Matching symbols on neighbouring reels pay, from the left.', picture: pictureOf(LIME) },
                  { title: 'Free spins', text: 'Three {coin} anywhere start 10 free spins.', inlines: { coin: { object: coin, height: 'cap', margin: 3 } } },
                  { title: 'Press for the next', text: 'A slide changes on a press, or on its timer.' },
                ],
                slideMs,
              }
            : {}),
        });
        mineLoader.add(screen);
        ctx.log('0.5: loader.add(canvas screen). The DOM splash leaves over it');
      };
      const started = performance.now();
      const total = Math.max(1, Number(ctx.values.loadMs));
      let splashOn = false;
      await new Promise<void>((resolve) => {
        const step = (): void => {
          if (mine !== run) return resolve();
          const p = Math.min(1, (performance.now() - started) / total);
          mineLoader.setProgress(Math.min(0.99, p));
          if (p >= 0.15 && !splashOn) {
            splashOn = true;
            ctx.log('0.15: the DOM studio splash');
          }
          if (p >= 0.5 && !joined) join();
          if (p < 1) timer = requestAnimationFrame(step);
          else resolve();
        };
        step();
      });
      if (mine !== run) return;
      ctx.log('1: loader.done()');
      await mineLoader.done();
      if (mine !== run) return;
      ctx.log('done() resolved: the intro enters over the same backdrop');
      tweens.fromTo(title, { alpha: 0 }, { alpha: 1, duration: 0.4 });
    };
    void play();
    ctx.onControl(() => void play());
    return () => {
      run++;
      cancelAnimationFrame(timer);
      loader?.remove();
      tweens.killTweensOf(title);
      offResize();
    };
  },
});
