import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { StickerBakery } from '@artubeplate/core/fx';
import { stickerSlap } from '@artubeplate/core/scenes';
import { drawBackdrop } from '@artubeplate/core/ui';
import { GEMS, gemCanvas } from '../../lib/demo-art';
import { story } from '../../story';

export default story({
  id: 'effects/stickers',
  order: 4,
  group: 'Effects',
  title: 'Stickers: the baked outline and the slap',
  summary: 'StickerBakery gives flat art an ink line and a die-cut border at load; stickerSlap presses a piece of the scene on like a sticker.',
  source: 'packages/core/src/fx/sticker-bake.ts',
  controls: {
    baked: { type: 'boolean', value: true, label: 'Baked (off: the art as delivered)' },
    ink: { type: 'number', value: 0.03, min: 0, max: 0.1, step: 0.005, label: 'ink (share of the longest side)' },
    border: { type: 'number', value: 0.05, min: 0, max: 0.15, step: 0.005, label: 'border' },
    wobble: { type: 'number', value: 0, min: 0, max: 0.6, step: 0.05, label: 'wobble' },
    shadow: { type: 'number', value: 0.025, min: 0, max: 0.08, step: 0.005, label: 'shadow' },
    borderColor: { type: 'color', value: '#ffffff', label: 'borderColor' },
    slap: { type: 'action', label: 'stickerSlap(the row)' },
    tilt: { type: 'number', value: 0.22, min: 0, max: 0.6, step: 0.02, label: 'slap: tilt' },
    bow: { type: 'number', value: 0.28, min: -0.4, max: 0.8, step: 0.02, label: 'slap: bow' },
  },
  docs: `
## What they are

Two halves of the kit's sticker look.

**\`StickerBakery\`** takes flat art (no contour, no border) and adds both when the game loads:
an ink line hugging the shape and a white die-cut border around it, each a share of the piece's
size. Every symbol gets the same line weight, including pieces drawn in code, and a change of
style is one number instead of a re-export of forty PNGs.

**\`stickerSlap\`** makes a piece of the scene arrive like a sticker pressed onto a wall: it
comes in large and tilted, hits, presses flat with a short overshoot and settles with a wobble.
The piece is snapshotted onto a flexible sheet for the move and shown again at the end.

## How to use them

\`\`\`ts
import { StickerBakery } from '@artubeplate/core/fx';
import { stickerSlap } from '@artubeplate/core/scenes';
import { Assets, Sprite } from 'pixi.js';

const bakery = new StickerBakery(stage.app.renderer, { ink: 0.03, border: 0.05, shadow: 0.025 });
const sprite = new Sprite(bakery.bake(Assets.get('sym-H1')));          // cached per texture and options
const capTinted = bakery.bake(Assets.get('cap'), { tint: 0xff4fa3 });  // the border stays white

await stickerSlap(board, {
  renderer: stage.app.renderer,
  speed: ctx.turbo.speed,
  onImpact: () => sounds.play('slap'),
});

bakery.clear();          // frees every baked texture
\`\`\`

| Bake option | Default | |
| --- | --- | --- |
| \`ink\` | 0.03 | The line's width. 0: no line, the border meets the art. |
| \`border\` | 0.05 | The white border beyond the ink. |
| \`wobble\` | 0 | The border swells and thins by this share, like a hand cut. |
| \`shadow\` | 0 | A soft halo baked under the piece (0.025 is a good start). |
| \`smooth\` | 0.6 % | Softens the art's edge before measuring, so stair-steps do not print through. |
| \`tint\` | none | Multiplies the art, not the border. |

## What the artist delivers

- **Flat art on transparency**: no outline, no white border, no drop shadow. Those are baked.
- A clean alpha edge. The shape is the art's alpha at 50 %: soft glows and feathered edges
  become part of the outline, so leave them out.
- **Margin is not needed**: the baked texture grows by its own padding.
- All symbols at the same scale relative to their cell: the line weight is a share of each
  piece's longest side, so a piece drawn half as big gets a line half as thick.

## Gotchas

- Baking is CPU work (an exact distance transform): a few milliseconds for a 512 px piece. Bake
  at load, not during a spin.
- The baked texture is larger than the source by twice the padding. Fit it into its cell by
  size, not by the source's dimensions.
- \`stickerSlap\` needs the target **in the scene graph and with a size**. It hides the target
  while the sheet plays; do not tween the target meanwhile.
- The impact and the settle keep their length in turbo; only the approach shortens.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const row = new Container();
    stage.app.stage.addChild(backdrop, row);
    const art = GEMS.map(([shape, color]) => Texture.from(gemCanvas(shape, color)));
    const bakery = new StickerBakery(stage.app.renderer);
    const sprites = art.map((texture, i) => {
      const s = new Sprite(texture);
      s.anchor.set(0.5);
      s.position.set(i * 230, 0);
      row.addChild(s);
      return s;
    });

    const bake = (): void => {
      const v = ctx.values;
      const began = performance.now();
      sprites.forEach((s, i) => (s.texture = art[i]!)); // nothing may still show a texture `clear()` frees
      bakery.clear();
      sprites.forEach((s, i) => {
        s.texture = v.baked
          ? bakery.bake(art[i]!, {
              ink: Number(v.ink),
              border: Number(v.border),
              wobble: Number(v.wobble),
              shadow: Number(v.shadow),
              borderColor: Number.parseInt(String(v.borderColor).replace('#', ''), 16),
            })
          : art[i]!;
        s.scale.set(200 / 256); // by the SOURCE's size: the baked padding then hangs outside the cell, as it should
      });
      ctx.log(v.baked ? `baked ${sprites.length} pieces in ${(performance.now() - began).toFixed(1)} ms (256 px art → ${sprites[0]!.texture.width} px sticker)` : 'the art as delivered: flat, no line, no border');
    };
    const fit = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'violet');
      const s = Math.min(1, (stage.width * 0.9) / (230 * sprites.length));
      row.scale.set(s);
      row.position.set(stage.width / 2 - ((sprites.length - 1) * 230 * s) / 2, stage.height / 2);
    };
    const off = stage.onResize(fit);
    bake();
    fit();

    let slapping = false;
    const slap = async (): Promise<void> => {
      if (slapping) return;
      slapping = true;
      const began = performance.now();
      await stickerSlap(row, {
        renderer: stage.app.renderer,
        tilt: Number(ctx.values.tilt),
        bow: Number(ctx.values.bow),
        onImpact: () => ctx.log(`onImpact after ${Math.round(performance.now() - began)} ms`),
      });
      slapping = false;
      ctx.log(`stickerSlap resolved after ${Math.round(performance.now() - began)} ms: the real row is showing again`);
    };
    void slap();
    ctx.onControl((name) => {
      if (name === 'slap') return void slap();
      if (name !== 'tilt' && name !== 'bow') bake();
    });
    return () => {
      off();
      bakery.clear();
      for (const t of art) t.destroy(true);
    };
  },
});
