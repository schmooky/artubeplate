import { story } from '../../story';

export default story({
  id: 'start/welcome',
  order: 1,
  group: 'Start here',
  title: 'What this is',
  summary: 'Every piece of artubeplate running alone on a page, with what it is for and how to use it.',
  docs: `
## How to read a story

Each page is one piece of the kit, alive: the stage at the top is the real code from
\`packages/core/src\`, not a recording. Under it is the explanation: when to reach for the piece,
the options that matter, a snippet to paste, and for art-facing pieces what the artist or the
animator has to deliver.

- **Controls** change the story's inputs while it runs. A button is an action: replay, skip.
- **Viewport** switches between Fill, Desktop 1280×720, Phone 390×844 (upright) and Phone
  844×390 (sideways). Everything in the kit lays itself out for all of them.
- **Restart** mounts the story again from nothing: use it to replay an entrance.
- **Open alone** opens the story's own page with nothing around it.
- **Log** shows what the piece reported back (a callback, a promise that resolved).

A story runs in a **page of its own** (a frame the size of the viewport you picked). That is why
the HUD, which lays itself out from the window like any real game's, sits where it would on that
device.

## Where to start

| Group | What is in it |
| --- | --- |
| **Start here** | A whole small game that is not a slot, and the stage everything draws on. |
| **Loader** | The studio's loading screen and its hand-over from the platform's. |
| **HUD** | The bar painted on the canvas: theme, painters, skins, controls of your own. |
| **Announcers** | Big wins, feature banners, the veil, your own art, a Spine file. |
| **Transitions** | Every scene transition by name, and how to write one. |
| **Intro** | The feature cards before the game: layouts, entrances, card backs. |
| **Scenes** | The director, bonus screens, layout that follows the screen and the HUD. |
| **UI** | Text roles, panels, the win box. |
| **Spine** | A Spine button, alone and as the HUD's spin button. |
| **Effects** | Particle bursts, things that fly into a counter, win lines, stickers. |
| **Menu** | The canvas menu: sections as data, right-to-left, bound to the HUD. |
| **Dev tools** | Cheats from the shipped math, the request log, the stats isle. |
| **Math** | The analyzer's report on the showcase math, and its clustering. |

## Adding a story

One file under \`storybook/src/stories/<group>/<name>.story.ts\`. Its \`id\` is that path:

\`\`\`ts
import { story } from '../../story';

export default story({
  id: 'announcers/my-banner',              // stories/announcers/my-banner.story.ts
  group: 'Announcers',                     // one of GROUP_ORDER in story.ts
  title: 'My banner',
  summary: 'One line.',
  docs: '## What it is\\n…',
  controls: {
    amount: { type: 'number', value: 250, min: 0, max: 5000 },
    replay: { type: 'action', label: 'Replay' },
  },
  async mount(ctx) {
    const stage = await ctx.pixi();        // the kit's own stage, the size of the story's page
    // build the piece on stage.app.stage; read ctx.values; ctx.log what comes back
    ctx.onControl((name, value) => { /* a control changed, or a button was pressed */ });
    return () => {};                       // remove what the stage does not own: listeners, tickers, tweens
  },
});
\`\`\`

Run it with \`pnpm --filter artubeplate-storybook dev\` (port 5320). A story that starts a whole
game (\`createArtubeGame\`) does not call \`ctx.pixi()\`: the game makes its own stage. See
\`storybook/src/lib/mini-game.ts\`.

In the story's own page, \`window.__STORY__\` holds the stage and whatever the story passed to
\`ctx.expose(name, value)\`; \`__STORY__.control(name, value)\` drives a control from the console
or from a test.
`,
  background: '#0b0e13',
  async mount(ctx) {
    const { SilkGraphics } = await import('pixi-silk');
    const { drawText } = await import('pixi-silk/text');
    const stage = await ctx.pixi();
    const g = new SilkGraphics();
    stage.app.stage.addChild(g);
    let t = 0;
    const tick = (): void => {
      t += stage.app.ticker.deltaMS / 1000;
      const { width: w, height: h } = stage;
      g.clear();
      const n = 7;
      for (let i = 0; i < n; i++) {
        const r = Math.min(w, h) * (0.12 + 0.05 * Math.sin(t * 0.9 + i));
        const x = w * (0.12 + (0.76 * i) / (n - 1));
        const y = h * 0.5 + Math.sin(t * 0.7 + i * 0.9) * h * 0.16;
        g.circle(x, y, r).fill({ color: 0x7ee0a1, alpha: 0.1 + 0.05 * Math.cos(t + i), blur: 18 });
      }
      drawText(g, 'artubeplate', w / 2, h / 2 - 10, { fontFamily: 'Montserrat, system-ui, sans-serif', fontSize: Math.min(72, w / 8), fontWeight: 900, anchor: 0.5 }).fill(0xffffff);
      drawText(g, 'STORYBOOK', w / 2, h / 2 + Math.min(44, w / 14), { fontFamily: 'Montserrat, system-ui, sans-serif', fontSize: Math.min(18, w / 30), fontWeight: 800, letterSpacing: 6, anchor: 0.5 }).fill({ color: 0x7ee0a1 });
    };
    stage.app.ticker.add(tick);
    ctx.log('stage ready');
    return () => stage.app.ticker.remove(tick);
  },
});
