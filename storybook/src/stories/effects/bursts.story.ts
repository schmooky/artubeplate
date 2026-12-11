import { Container, Graphics, Rectangle } from 'pixi.js';
import { BURST_PRESETS, CartoonFx, type BurstKind } from '@artubeplate/core/fx';
import { drawBackdrop, label } from '@artubeplate/core/ui';
import { story } from '../../story';

const KINDS: BurstKind[] = ['sparkle', 'shard', 'puff', 'confetti', 'glow'];

export default story({
  id: 'effects/bursts',
  order: 1,
  group: 'Effects',
  title: 'Particle bursts',
  summary: 'CartoonFx: sparkles, shards, dust puffs, confetti and a glow flash, one call each, on GPU particles.',
  source: 'packages/core/src/fx/bursts.ts',
  controls: {
    kind: { type: 'select', value: 'sparkle', options: KINDS, label: 'kind' },
    count: { type: 'number', value: 0, min: 0, max: 300, step: 5, label: 'count (0 = the preset’s)' },
    burst: { type: 'action', label: 'burst() in the middle' },
    shower: { type: 'action', label: 'shower() across the top' },
    all: { type: 'action', label: 'One of each' },
  },
  docs: `
## What it is

\`CartoonFx\` is the kit's particle bursts: the pop when a symbol wins, the dust when a reel
lands, the confetti over a big win. It runs on **pylinka** (GPU particles for Pixi 8), so a
hundred particles cost the same as ten.

**Click anywhere on the stage** to burst there.

| Kind | Default count | Use |
| --- | --- | --- |
| \`sparkle\` | ${BURST_PRESETS.sparkle.count} | A win, a collect, a tap. |
| \`shard\` | ${BURST_PRESETS.shard.count} | Something breaks: a block, a frame. |
| \`puff\` | ${BURST_PRESETS.puff.count} | A landing, a slam. |
| \`confetti\` | ${BURST_PRESETS.confetti.count} | A big win; falls with gravity. |
| \`glow\` | ${BURST_PRESETS.glow.count} | One soft flash behind something. |

## How to use it

\`\`\`ts
import { CartoonFx } from '@artubeplate/core/fx';

const fx = await CartoonFx.create(stage.app, {
  layer: fxLayer,                                   // a container that does not move
  textures: { sparkle: ['star-cyan', 'star-yellow'] },      // your art; the defaults are drawn in code
  presets: { confetti: { count: 160 } },
});

fx.burst('sparkle', symbol.getGlobalPosition());            // a point in SCREEN coordinates
fx.burst('confetti', { x: stage.width / 2, y: stage.height * 0.3 }, 120);
fx.shower('confetti', { x: 0, y: 0 }, { x: stage.width, y: 0 }, 5);   // 5 bursts along a line

fx.destroy();
\`\`\`

## What the artist delivers

Nothing is required: every kind has a texture drawn in code (white, tinted by the preset). For
your own look, one small PNG per kind (or several: each particle picks one), **white or light on
transparent, about 64 to 128 px, centred**. Colour comes from the art itself, so deliver each
colour you want as its own image.

## Gotchas

- \`create\` is async (it loads pylinka) and needs **WebGL2 or WebGPU**. Where it cannot start it
  still resolves, \`fx.enabled\` is false and every burst is a no-op: never wait on a burst for
  game logic.
- A burst pops **one frame after** the call. That is by design (the emitter moves first, then
  spawns from a standstill), not lag.
- The \`layer\` must be static. Sizes and speeds are in its units, so a layer inside a
  \`SmartContainer\` scales its bursts with the board.
- With \`renderOnDemand\`, hold the stage while a burst plays (\`const release = stage.hold()\`),
  or the particles freeze when nothing else asks for a frame.
- pylinka is an optional peer dependency: a game that never calls \`CartoonFx.create\` does not
  ship it.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const layer = new Container();
    const hint = label('heading', 'Click anywhere');
    hint.anchor.set(0.5);
    hint.alpha = 0.5;
    stage.app.stage.addChild(backdrop, hint, layer);
    const paint = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'midnight');
      hint.position.set(stage.width / 2, stage.height / 2);
      stage.app.stage.hitArea = new Rectangle(0, 0, stage.width, stage.height);
    };
    const off = stage.onResize(paint);
    paint();

    const fx = await CartoonFx.create(stage.app, { layer });
    ctx.log(fx.enabled ? 'CartoonFx is running (pylinka started)' : 'pylinka could not start on this device: bursts are no-ops (fx.enabled is false)');
    const count = (): number | undefined => (Number(ctx.values.count) > 0 ? Number(ctx.values.count) : undefined);
    const kind = (): BurstKind => ctx.values.kind as BurstKind;

    stage.app.stage.eventMode = 'static';
    stage.app.stage.on('pointertap', (e) => {
      fx.burst(kind(), { x: e.global.x, y: e.global.y }, count());
      ctx.log(`fx.burst('${kind()}', { x: ${Math.round(e.global.x)}, y: ${Math.round(e.global.y)} }${count() ? `, ${count()}` : ''})`);
    });
    ctx.onControl((name) => {
      const mid = { x: stage.width / 2, y: stage.height / 2 };
      if (name === 'burst') fx.burst(kind(), mid, count());
      if (name === 'shower') fx.shower(kind(), { x: stage.width * 0.1, y: stage.height * 0.15 }, { x: stage.width * 0.9, y: stage.height * 0.15 }, 5, count());
      if (name === 'all') KINDS.forEach((k, i) => fx.burst(k, { x: (stage.width * (i + 1)) / (KINDS.length + 1), y: stage.height / 2 }));
    });
    return () => {
      off();
      fx.destroy();
    };
  },
});
