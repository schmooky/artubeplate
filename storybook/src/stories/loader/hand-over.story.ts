import { Sprite, Texture } from 'pixi.js';
import { gsap } from 'gsap';
import { GameLoader, createStudioSplash, type LoaderScreen } from '@artubeplate/core';
import { label } from '@artubeplate/core/ui';
import { canvasUrl, landscapeCanvas } from '../../lib/demo-art';
import { story } from '../../story';

/**
 * A loading screen written by hand: any object with show / setProgress / hide is one. This one
 * stands in for the platform's screen (the real Artube loader is injected into index.html by
 * `@artube/loader`'s Vite plugin and cannot be shown in a story).
 */
function platformScreen(host: HTMLElement, report: (text: string) => void): LoaderScreen {
  const el = document.createElement('div');
  el.style.cssText = 'position:absolute;inset:0;z-index:9995;display:grid;place-items:center;background:#101114;color:#fff;font:800 14px/1.4 Montserrat,system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase;transition:opacity .35s ease';
  el.innerHTML = '<div style="display:grid;gap:18px;justify-items:center"><div>Platform loader</div><div style="width:220px;height:4px;background:rgba(255,255,255,.2)"><i style="display:block;height:100%;width:0;background:#fff"></i></div><div data-pct style="opacity:.7">0%</div></div>';
  const fill = el.querySelector('i')!;
  const pct = el.querySelector<HTMLElement>('[data-pct]')!;
  return {
    show() {
      host.append(el);
      report('platform screen: show()');
    },
    setProgress(p) {
      fill.style.width = `${p * 100}%`;
      pct.textContent = `${Math.round(p * 100)}%`;
    },
    async hide() {
      report('platform screen: hide(); it fades off the studio screen already under it');
      el.style.opacity = '0';
      await new Promise((r) => setTimeout(r, 350));
      el.remove();
    },
    remove: () => el.remove(),
  };
}

export default story({
  id: 'loader/hand-over',
  order: 2,
  group: 'Loader',
  title: 'Two screens: the hand-over',
  summary: 'The platform’s screen first, then the studio’s, then the game. Each owns a stretch of the boot; no bare page between them.',
  source: 'packages/core/src/game/loader.ts',
  controls: {
    replay: { type: 'action', label: 'Replay the boot' },
    from: { type: 'select', value: '0.6', options: ['0.3', '0.6', '1 (a logo beat)'], label: 'studio.from' },
    loadMs: { type: 'number', value: 4000, min: 500, max: 12000, step: 250, label: 'Fake boot (ms)' },
    minMs: { type: 'number', value: 900, min: 0, max: 5000, step: 100, label: 'studio.minMs' },
  },
  docs: `
## What it is

A boot has stretches: connecting to the server (roughly the first 55% of the progress), then
loading the art. \`GameLoader\` lets each stretch have its own screen:

\`\`\`ts
new GameLoader([
  { screen: artubeScreen, from: 0 },     // the platform's, from the first frame
  { screen: studioSplash, from: 0.6 },   // the studio's, once the session is open
]);
\`\`\`

Where one stretch ends, **the next screen is shown under the one that leaves**, and only then
does the earlier one fade: there is never a frame of bare page. Each screen is told its *own*
progress, 0..1 over its stretch, so both bars run from empty to full.

Three settings of \`from\` for the studio screen, on the control:

- **0.6** (the default next to the Artube loader): Artube covers connecting, the studio the art.
- **0.3**: the studio screen takes over earlier.
- **1**: a **logo beat**. The studio screen shows only once everything is loaded, stays for
  \`minMs\`, and leaves. Nothing is delayed by it except that beat.

The first screen on this page is a stand-in written in the story (a plain object with \`show\`,
\`setProgress\`, \`hide\`). The real Artube screen is injected into index.html by
\`@artube/loader\`'s Vite plugin.

## In a game

You do not build the list. \`createArtubeGame\` does:

\`\`\`ts
createArtubeGame({
  config, interpretBook, mountView, phases,
  loader: {
    // artube: true      the default: the platform requires its screen
    studio: { logo, background, from: 0.6 },
    manual: true,
  },
});
// in mountView, when the art is in:
await ctx.loader.done();   // resolves as the last screen starts to show what is under it
\`\`\`

\`studio\` also takes a screen of your own (Pixi, Spine, Lottie): any object with
\`show()\`, \`setProgress(p)\`, \`hide()\`, and optionally \`remove()\`, \`minMs\`, \`revealAfterMs\`
and \`from\`.

## Rules

- **Artube's loading screen is mandatory on Artube.** \`loader: { artube: false }\` removes it,
  and is for a deployment where the platform has agreed in writing that the game shows its own.
  Do not ship it otherwise: the build fails the platform's checklist.
- Without the Artube plugin in vite.config the boot still runs and warns in the console. That
  warning is expected in this storybook.
- Progress never moves backwards: a late milestone with a smaller number is ignored.
- A boot error calls \`remove()\` on the active screen, at once, so the error dialog is not hidden
  behind a loader. Implement \`remove\` if your \`hide\` takes time.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const picture = landscapeCanvas(1280, 720, 200);
    const backdrop = new Sprite(Texture.from(picture));
    backdrop.anchor.set(0.5);
    const title = label('display', 'The game');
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
      gsap.killTweensOf(title);
      title.alpha = 0;
      const from = Number.parseFloat(String(ctx.values.from));
      const studio = createStudioSplash({
        host: ctx.host,
        title: 'Moonrise Studio',
        background: canvasUrl(picture),
        caption: (p) => `Loading art ${Math.round(p * 100)}%`,
        minMs: Number(ctx.values.minMs),
        font: 'Montserrat, system-ui, sans-serif',
      });
      // The studio screen, wrapped only to log when the loader calls it.
      const logged: LoaderScreen = {
        ...studio,
        show: () => (ctx.log(`studio screen: show() at boot progress ${from}`), studio.show()),
        hide: () => (ctx.log('studio screen: hide()'), studio.hide()),
      };
      const mineLoader = (loader = new GameLoader([
        { screen: platformScreen(ctx.host, ctx.log), from: 0 },
        { screen: logged, from },
      ]));
      const started = performance.now();
      const total = Math.max(1, Number(ctx.values.loadMs));
      await new Promise<void>((resolve) => {
        const step = (): void => {
          if (mine !== run) return resolve();
          const p = Math.min(1, (performance.now() - started) / total);
          // A boot reports milestones, not a smooth ramp; under 1 here so that `done()` is the one to finish.
          mineLoader.setProgress(Math.min(0.99, p));
          if (p < 1) timer = requestAnimationFrame(step);
          else resolve();
        };
        step();
      });
      if (mine !== run) return;
      ctx.log('boot finished: loader.done()');
      await mineLoader.done();
      if (mine !== run) return;
      ctx.log('done() resolved: the intro enters');
      gsap.fromTo(title, { alpha: 0 }, { alpha: 1, duration: 0.5 });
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
