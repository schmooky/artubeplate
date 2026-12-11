import { Container, Graphics } from 'pixi.js';
import { createStage, type GameStage } from '@artubeplate/core/pixi';
import { label } from '@artubeplate/core/ui';
import { story } from '../../story';

/** A labelled plate, to show which layer is above which. */
function plate(text: string, color: number): Container {
  const c = new Container();
  const g = new Graphics().roundRect(0, 0, PLATE.w, PLATE.h, 16).fill({ color, alpha: 0.94 }).stroke({ color: 0xffffff, alpha: 0.5, width: 2 });
  const t = label('caption', text, { fontSize: 17 });
  t.anchor.set(0, 0); // a label is centred on its origin; this one starts at the plate's corner
  t.position.set(18, 14);
  c.addChild(g, t);
  return c;
}
/** A plate's size, and how far the next one is shifted so that each one's name stays readable. */
const PLATE = { w: 330, h: 150, dx: 70, dy: 46 };

export default story({
  id: 'start/stage',
  order: 3,
  group: 'Start here',
  title: 'The stage',
  summary: 'The one Pixi application of a game: made by the core, with layers for the HUD, a modal and the dev tools above whatever the game draws.',
  source: 'packages/core/src/pixi/stage.ts',
  controls: {
    renderOnDemand: { type: 'boolean', value: false, label: 'renderOnDemand' },
    lowEnd: { type: 'boolean', value: false, label: 'lowEnd' },
    hold: { type: 'boolean', value: false, label: 'stage.hold() (keep drawing)' },
    invalidate: { type: 'action', label: 'stage.invalidate() (one frame)' },
  },
  docs: `
## What it is

Before v3 every game made its own Pixi \`Application\`. Now the HUD is drawn in Pixi too, and so
are the dev isles, so the core makes the application **once** and everything draws on it:

\`\`\`
app.stage
  …the game's own children   (zIndex 0)
  stage.hud       (1000)     the pixi-silk HUD
  stage.modal     (1500)     the canvas menu, anything that covers the game and its HUD
  stage.overlay   (2000)     dev isles, anything that must cover even a modal
\`\`\`

The four plates above are one per layer, added in the *wrong* order on purpose: the layers sort
them. The dial turns on the ticker.

In a game you get the stage in \`mountView\`:

\`\`\`ts
createArtubeGame({
  // …
  pixi: { renderOnDemand: true, maxResolution: 2 },   // Pixi's own options go here too
  mountView: (host, ctx) => {
    ctx.app!.stage.addChild(myScene);        // under the HUD, always
    ctx.stage!.modal.addChild(myPanel);      // over the HUD
    return myView;
  },
});
\`\`\`

Outside a game (a tool, a test page, this storybook):

\`\`\`ts
import { createStage } from '@artubeplate/core/pixi';

const stage = await createStage(host, { renderOnDemand: false });
stage.app.stage.addChild(scene);
const off = stage.onResize((width, height, resolution) => layout(width, height));
// later
off();
stage.destroy();
\`\`\`

## Options

| Option | Default | |
| --- | --- | --- |
| \`maxResolution\` | \`2\` | Upper bound when the resolution follows \`devicePixelRatio\`. |
| \`renderOnDemand\` | \`false\` | Draw a frame only when something asks for one. |
| \`lowEnd\` | \`false\` | Weak-device preset: resolution capped at 1.5, flat blocks, the frame gate on. |
| \`touchAction\` | \`'none'\` | CSS \`touch-action\` of the canvas. |

Anything else is passed to Pixi (\`backgroundColor\`, \`preference: 'webgpu'\`…).

## renderOnDemand, and the two calls that go with it

Turn **renderOnDemand** on and watch the log: the frames per second drop to zero and the dial
stops, although the ticker still runs. An idle slot draws nothing, and a phone stays cool.

- The HUD and the isles ask for their own frames; the core keeps the gate open while a round runs.
- Anything **you** animate between rounds must say so: \`const release = stage.hold()\` before,
  \`release()\` after. Turn the **hold** control on: the dial moves again.
- After a change the gate cannot see (you set a property once), call \`stage.invalidate()\`.

Both calls do nothing when the gate is off, so a game calls them without asking which mode is on.

## Gotchas

- \`stage.width\` and \`stage.height\` are **CSS pixels**. The canvas's backing store follows the
  device pixels by itself; never size the canvas yourself.
- Do not add to \`stage.hud\`: it is the HUD's. Game overlays that must cover the bar go in
  \`stage.modal\`.
- \`pixi: false\` gives the game its own renderer back (a 2.x game). The HUD then stays HTML.
`,
  async mount(ctx) {
    let stage: GameStage | null = null;
    let release: (() => void) | null = null;
    let frames = 0;
    let timer = 0;
    let token = 0;
    const counter = { postrender: (): void => void frames++ };

    const build = async (): Promise<void> => {
      const mine = ++token;
      release?.();
      release = null;
      stage?.destroy();
      stage = null;
      const made = await createStage(ctx.host, { renderOnDemand: !!ctx.values.renderOnDemand, lowEnd: !!ctx.values.lowEnd, backgroundColor: 0x0b0e13, backgroundAlpha: 1 });
      if (mine !== token) return made.destroy();
      stage = made;
      // Added top layer first: the layers' zIndex puts them right.
      const plates = [
        made.overlay.addChild(plate('stage.overlay, z 2000', 0x8a3ffc)),
        made.modal.addChild(plate('stage.modal, z 1500', 0x1f6feb)),
        made.hud.addChild(plate('stage.hud, z 1000', 0x238636)),
        made.app.stage.addChild(plate('app.stage, the game', 0x6e7681)),
      ].reverse(); // bottom layer first: each next plate is shifted down and to the right
      const dial = new Graphics().circle(0, 0, 44).stroke({ color: 0xffffff, alpha: 0.35, width: 6 }).moveTo(0, 0).lineTo(0, -40).stroke({ color: 0x7ee0a1, width: 6, cap: 'round' });
      made.app.stage.addChild(dial);
      const place = (): void => {
        const steps = plates.length - 1;
        const w = PLATE.w + PLATE.dx * steps;
        const h = PLATE.h + PLATE.dy * steps;
        const k = Math.min(1.5, (made.width * 0.86) / w, (made.height * 0.7) / h);
        plates.forEach((p, i) => {
          p.scale.set(k);
          p.position.set((made.width - w * k) / 2 + PLATE.dx * i * k, (made.height - h * k) / 2 + PLATE.dy * i * k);
        });
        dial.position.set(made.width - 80, made.height - 80);
      };
      made.onResize(place);
      place();
      made.app.ticker.add((t) => void (dial.rotation += t.deltaMS * 0.003));
      made.app.renderer.runners.postrender.add(counter);
      if (ctx.values.hold) release = made.hold();
      ctx.expose('stage', made);
      ctx.log(`createStage → ${made.width}×${made.height} CSS px at resolution ${made.resolution}; frame gate ${made.gate ? 'ON' : 'off'}`);
    };
    await build();

    let last = -1;
    timer = window.setInterval(() => {
      if (frames !== last) ctx.log(`${frames} frames drawn in the last second`);
      last = frames;
      frames = 0;
    }, 1000);

    ctx.onControl((name, value) => {
      if (name === 'renderOnDemand' || name === 'lowEnd') void build();
      if (name === 'hold') {
        release?.();
        release = value && stage ? stage.hold() : null;
        ctx.log(value ? (stage?.gate ? 'hold(): drawing every frame until released' : 'hold(): nothing to hold, the gate is off') : 'released');
      }
      if (name === 'invalidate') stage?.invalidate();
    });
    return () => {
      token++;
      clearInterval(timer);
      release?.();
      stage?.destroy();
    };
  },
});
