import { Graphics, Particle, ParticleContainer, Texture } from 'pixi.js';
import { signal } from 'pixi-silk/signal';
import { mountDevIsles, type DevIsles } from '@artubeplate/core/dev/isles';
import { story } from '../../story';

export default story({
  id: 'dev/isles',
  order: 3,
  group: 'Dev tools',
  title: 'The dev isles: stats and your own meters',
  summary: 'Islands that grow out of the canvas edge: frames per second, CPU per frame, draw calls, and any live number you hand in.',
  source: 'packages/core/src/dev/isles.ts',
  controls: {
    edge: { type: 'select', value: 'left', options: ['left', 'right', 'top', 'bottom'], label: 'stats.edge' },
    load: { type: 'number', value: 2000, min: 0, max: 60000, step: 1000, label: 'Moving sprites' },
    open: { type: 'action', label: 'Open or close the stats isle' },
    read: { type: 'action', label: 'Log renderStats' },
  },
  docs: `
## What it is

The dev tools on screen are two **isles**: pixi-silk islands that rest as a lip on an edge of the
canvas and open on a tap or a drag.

- **Stats** (left edge): frames per second, CPU time per render, draw calls per frame, plus any
  meter you add. It holds no mock code, so it can be shown on a real launch too.
- **Cheats** (right edge): the cheat catalogue. It needs the mock RGS; see the Cheats story.

They draw on the stage's overlay layer, above the HUD, and redraw only while they move or a
number changes, so an idle isle costs nothing.

This page mounts the stats isle alone on a bare stage. Raise **Moving sprites** until the frame
rate drops and watch the meters: that is the use of it, on a phone, with your real scene.

## In a game

You do not mount anything. \`createArtubeGame\` does, on the mock RGS:

\`\`\`ts
createArtubeGame({
  config, interpretBook, mountView, phases,
  dev: {
    isles: {
      stats: { edge: 'left', meters: [{ title: 'Symbols alive', value: scene.symbolCount }] },
      cheats: { edge: 'right', width: 300 },
      key: 'Backquote',     // opens and closes the cheats; false for none
      accent: 0x30d158,
    },
  },
});
\`\`\`

- \`dev: { isles: false }\` keeps the headless tools (\`game.dev\`) and shows nothing.
- \`?stats=1\` in the URL shows the stats isle on **any** launch, a real one included.
- \`game.isles\` is \`{ stats, cheats, renderStats, destroy }\`.

## On a stage of your own

\`\`\`ts
import { signal } from 'pixi-silk/signal';
import { createStage } from '@artubeplate/core/pixi';
import { mountDevIsles } from '@artubeplate/core/dev/isles';

const stage = await createStage(host);
const sprites = signal(0);
const isles = mountDevIsles(stage.app, stage.overlay, null, {
  stats: { meters: [{ title: 'Sprites', value: sprites, format: (n) => n.toLocaleString() }] },
});
sprites.value = 1200;         // the meter follows
isles.stats?.toggle();
isles.destroy();
\`\`\`

A meter is \`{ title, value, format? }\` where \`value\` is a pixi-silk signal of a number (or
\`null\` for "no reading").

## Gotchas

- The third argument is the dev tools. Pass \`null\` and there is no cheats isle, whatever the
  options say.
- Import from \`@artubeplate/core/dev/isles\`, not \`/dev\`: the isles pull in pixi-silk's island
  code, and the headless tools must stay importable in a test with no renderer.
- A tab in the background is throttled by the browser: the FPS you read there is the browser's,
  not your game's.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const { app } = stage;

    // Something to measure: sprites drifting about, in one ParticleContainer.
    const dot = new Graphics().circle(0, 0, 6).fill(0x7ee0a1);
    const texture: Texture = app.renderer.generateTexture(dot);
    dot.destroy();
    const field = new ParticleContainer({ dynamicProperties: { position: true } });
    app.stage.addChild(field);
    const speed: Array<[number, number]> = [];
    const count = signal(0);
    const setLoad = (n: number): void => {
      const want = Math.max(0, Math.min(60000, Math.round(n)));
      while (field.particleChildren.length < want) {
        field.addParticle(new Particle({ texture, x: Math.random() * stage.width, y: Math.random() * stage.height, alpha: 0.75, anchorX: 0.5, anchorY: 0.5 }));
        speed.push([(Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3]);
      }
      if (field.particleChildren.length > want) {
        field.removeParticles(want, field.particleChildren.length);
        speed.length = want;
      }
      count.value = want;
    };
    const tick = (): void => {
      const { width: w, height: h } = stage;
      const list = field.particleChildren;
      for (let i = 0; i < list.length; i++) {
        const p = list[i]!;
        const v = speed[i]!;
        p.x += v[0];
        p.y += v[1];
        if (p.x < 0 || p.x > w) v[0] = -v[0];
        if (p.y < 0 || p.y > h) v[1] = -v[1];
      }
    };
    app.ticker.add(tick);
    setLoad(Number(ctx.values.load));

    let isles: DevIsles | null = null;
    const mount = (): void => {
      isles?.destroy();
      isles = mountDevIsles(app, stage.overlay, null, {
        stats: { edge: ctx.values.edge as 'left' | 'right' | 'top' | 'bottom', meters: [{ title: 'Sprites', value: count, format: (n) => n.toLocaleString('en-US') }] },
      });
      isles.stats?.toggle();
    };
    mount();
    ctx.log('mountDevIsles(app, stage.overlay, null, { stats: { meters } }): no dev tools, so no cheats isle');

    ctx.onControl((name, value) => {
      if (name === 'edge') mount();
      if (name === 'load') setLoad(Number(value));
      if (name === 'open') isles?.stats?.toggle();
      if (name === 'read') {
        const r = isles?.renderStats;
        ctx.log(r ? `fps ${r.fps.value?.toFixed(0)}, CPU per frame ${r.frameMs.value?.toFixed(2)} ms, draw calls ${r.drawCalls.value}` : 'no stats');
      }
    });
    return () => {
      app.ticker.remove(tick);
      isles?.destroy();
      texture.destroy(true);
    };
  },
});
