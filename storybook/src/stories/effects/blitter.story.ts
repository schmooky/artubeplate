import { Container, Graphics, Texture, type Text } from 'pixi.js';
import { gsap } from 'gsap';
import { Blitter, sparkleCanvas } from '@artubeplate/core/fx';
import { drawBackdrop, drawPanel, label } from '@artubeplate/core/ui';
import { gemCanvas } from '../../lib/demo-art';
import { story } from '../../story';

export default story({
  id: 'effects/blitter',
  order: 2,
  group: 'Effects',
  title: 'Blitter: things that fly into a counter',
  summary: 'Sprites burst out of a point, hang, then streak into a target; each arrival calls back, so the counter ticks exactly as they land.',
  source: 'packages/core/src/fx/blitter.ts',
  controls: {
    blast: { type: 'action', label: 'blast()' },
    art: { type: 'select', value: 'coins', options: ['coins', 'sparkles'], label: 'textures' },
    count: { type: 'number', value: 12, min: 1, max: 60, step: 1, label: 'count' },
    gain: { type: 'number', value: 250, min: 1, max: 100000, step: 1, label: 'What they are worth' },
    hang: { type: 'number', value: 0.26, min: 0, max: 1, step: 0.02, label: 'hang (s, middle of the range)' },
    flight: { type: 'number', value: 0.38, min: 0.1, max: 1.5, step: 0.02, label: 'flight (s, middle of the range)' },
    up: { type: 'boolean', value: false, label: 'Fan upwards only (angle, spread)' },
    speedScale: { type: 'number', value: 1, min: 0.2, max: 2, step: 0.1, label: 'speedScale (turbo < 1)' },
  },
  docs: `
## What it is

The move every collect feature needs: coins leave a symbol and fly into the total, sparks fly
into a jackpot meter, paint into a collector. The \`Blitter\` does the flight and tells you **when
each one lands**, so the number on the meter goes up in step with what the player sees.

Press **blast()**, or click the stage to blast from there.

It is CPU sprites on purpose: a few dozen at a time, exact arrival callbacks. For hundreds of
particles with no callbacks, use the particle bursts.

## How to use it

\`\`\`ts
import { Blitter } from '@artubeplate/core/fx';

const blitter = new Blitter(fxLayer, stage.app.ticker);

const start = meter.value;
await blitter.blast({
  from: symbol.getGlobalPosition(),            // SCREEN coordinates
  to: () => meter.getGlobalPosition(),         // a function follows a target that moves
  textures: [coinA, coinB],
  count: 12,
  speedScale: ctx.turbo.speed,                 // shorter in turbo
  onArrive: (i, n) => meter.show(start + (gain * (i + 1)) / n),
});
// here every sprite has landed: the meter shows start + gain

blitter.flush();     // a slam-stop: land everything now (the callbacks still run)
blitter.destroy();
\`\`\`

| Option | Default | |
| --- | --- | --- |
| \`count\` | 8 | Sprites. |
| \`speed\` | [500, 1100] | Burst speed, px/s. |
| \`angle\`, \`spread\` | all round | The burst's fan, radians (\`-Math.PI / 2\` is up). |
| \`hang\` | [0.18, 0.34] | Seconds drifting out before homing. |
| \`flight\` | [0.3, 0.45] | Seconds of the flight in. |
| \`size\` | [34, 54] | A sprite's longest side, px. |
| \`spin\`, \`stretch\` | 7, 0.9 | Spin while bursting; speed-line stretch in flight. |

## What the artist delivers

One or a few small sprites (a coin, a spark, a gem), **64 to 128 px, centred, facing the
viewer**. They are scaled to \`size\` and stretched along the flight, so keep the shape simple.

## Gotchas

- Count the meter from \`onArrive\`, never from a timer of your own: the flight times are random
  within their range.
- The final amount must not depend on rounding in the callbacks. Set the exact total after the
  \`await\`.
- \`from\` and \`to\` are global points; the blitter converts them to its layer. Put the layer
  **above** the HUD (\`stage.overlay\`) when the target is a HUD field.
- On a slam-stop call \`flush()\`, or the promise holds the round for up to a second.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const source = new Container();
    source.addChild(new Graphics().circle(0, 0, 46).fill({ color: 0x1f6feb, alpha: 0.9 }).stroke({ color: 0xffffff, alpha: 0.6, width: 3 }));
    const meter = new Container();
    const plate = new Graphics();
    drawPanel(plate, -170, -48, 340, 96, 'pill');
    const amount: Text = label('counter', '0');
    amount.anchor.set(0.5);
    meter.addChild(plate, amount);
    const layer = new Container();
    stage.app.stage.addChild(backdrop, source, meter, layer);

    const coin = Texture.from(gemCanvas('coin', '#ffd23f', 128));
    const sparks = [Texture.from(sparkleCanvas(96, '#7ce8ff')), Texture.from(sparkleCanvas(96, '#ffe066'))];
    const blitter = new Blitter(layer, stage.app.ticker);

    const paint = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'emerald');
      const upright = stage.height > stage.width;
      source.position.set(upright ? stage.width / 2 : stage.width * 0.25, upright ? stage.height * 0.7 : stage.height * 0.6);
      meter.position.set(upright ? stage.width / 2 : stage.width * 0.72, upright ? stage.height * 0.2 : stage.height * 0.3);
    };
    const off = stage.onResize(paint);
    paint();

    let total = 0;
    const show = (v: number): void => void (amount.text = Math.round(v).toLocaleString('en-US'));
    const blast = async (from: { x: number; y: number }): Promise<void> => {
      const v = ctx.values;
      const start = total;
      const gain = Number(v.gain);
      total += gain;
      const hang = Number(v.hang);
      const flight = Number(v.flight);
      const began = performance.now();
      let landed = 0;
      await blitter.blast({
        from,
        to: () => meter.getGlobalPosition(),
        textures: v.art === 'coins' ? coin : sparks,
        count: Number(v.count),
        hang: [Math.max(0, hang - 0.08), hang + 0.08],
        flight: [Math.max(0.05, flight - 0.08), flight + 0.08],
        speedScale: Number(v.speedScale),
        ...(v.up ? { angle: -Math.PI / 2, spread: Math.PI / 2 } : {}),
        onArrive: (i, n) => {
          landed++;
          show(start + (gain * (i + 1)) / n);
          gsap.fromTo(meter.scale, { x: 1.12, y: 1.12 }, { x: 1, y: 1, duration: 0.18, overwrite: true });
        },
      });
      show(total);
      ctx.log(`blast() resolved after ${((performance.now() - began) / 1000).toFixed(2)} s: onArrive ran ${landed} times, the meter shows ${total.toLocaleString('en-US')}`);
    };

    stage.app.stage.eventMode = 'static';
    backdrop.eventMode = 'static';
    backdrop.on('pointertap', (e) => void blast({ x: e.global.x, y: e.global.y }));
    ctx.onControl((name) => {
      if (name === 'blast') void blast(source.getGlobalPosition());
    });
    return () => {
      off();
      gsap.killTweensOf(meter.scale);
      blitter.destroy();
      coin.destroy(true);
      for (const t of sparks) t.destroy(true);
    };
  },
});
