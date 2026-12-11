import { Texture, type Graphics } from 'pixi.js';
import type { IntroCardStyle } from '@artubeplate/core/scenes';
import { silkCardBack, silkPainter, silkTicket } from '@artubeplate/core/silk';
import { introDemo } from '../../lib/scenes';
import { story } from '../../story';
import { showcaseSlides } from './art';

/**
 * A card frame as an artist would deliver it for a nine-slice: 192×192 px, a gold border with
 * ornate corners 56 px deep, a plain middle. Drawn in code here; in a game it is a PNG.
 */
function frameTexture(): Texture {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const body = g.createLinearGradient(0, 0, 0, size);
  body.addColorStop(0, '#2b1d4f');
  body.addColorStop(1, '#120a26');
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(6, 6, size - 12, size - 12, 26);
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = '#f2c94c';
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(242,201,76,0.55)';
  g.beginPath();
  g.roundRect(18, 18, size - 36, size - 36, 16);
  g.stroke();
  g.fillStyle = '#f2c94c';
  for (const [x, y] of [[28, 28], [size - 28, 28], [28, size - 28], [size - 28, size - 28]] as const) {
    g.beginPath();
    g.moveTo(x, y - 14);
    g.lineTo(x + 14, y);
    g.lineTo(x, y + 14);
    g.lineTo(x - 14, y);
    g.fill();
  }
  return Texture.from(canvas);
}

/** A painter: the back drawn with plain Pixi Graphics for the size it is given. */
const blueprint = (card: { width: number; height: number; accent: number; index: number; graphics: Graphics }): void => {
  const { width: w, height: h, graphics: g } = card;
  g.rect(0, 0, w, h).fill(0x0d2a4a).stroke({ color: 0x9fd3ff, width: 3 });
  for (let x = 40; x < w; x += 40) g.moveTo(x, 0).lineTo(x, h);
  for (let y = 40; y < h; y += 40) g.moveTo(0, y).lineTo(w, y);
  g.stroke({ color: 0x9fd3ff, alpha: 0.14, width: 1 });
  g.circle(w - 34, 34, 14).fill(card.accent);
};

/** A pixi-silk painter: a squircle with a gradient in the accent, a lit top edge and a dashed inner line. */
const silkDashed = silkPainter((g, { width: w, height: h }, card) => {
  g.roundRect(0, 0, w, h, 34, 0.6).fill({ color: 0x000000, alpha: 0.5, blur: 18 });
  g.roundRect(0, 0, w, h, 34, 0.6).fill({ color: card.accent, alpha: 0.18 }).stroke({ width: 3, color: card.accent, alpha: 0.9 });
  g.roundRect(14, 14, w - 28, h - 28, 24, 0.6).stroke({ width: 2, color: card.accent, alpha: 0.5, dash: [10, 8] });
});

const BACKS = ['look (the default)', 'panel (the classic card)', 'panel, restyled', 'texture, stretched', 'texture, nine-slice', 'silk', 'silk ticket', 'silk painter', 'painter', 'none'] as const;

export default story({
  id: 'intro/card-backs',
  order: 3,
  group: 'Intro',
  title: 'Intro cards: the card’s design',
  summary: 'The back of a card: the theme`s look, a panel, a texture, a nine-slice, a pixi-silk shape, a painter of your own. Plus its size and where the art and the text sit.',
  source: 'packages/core/src/scenes/intro-card.ts',
  controls: {
    back: { type: 'select', value: 'look (the default)', options: BACKS, label: 'card.back' },
    accent: { type: 'color', value: '#f2c94c', label: 'theme.accent' },
    glow: { type: 'boolean', value: false, label: 'silk: glow' },
    tall: { type: 'boolean', value: false, label: 'A taller card (480×640), art as a circle' },
    replay: { type: 'action', label: 'Replay' },
  },
  docs: `
## What it is

\`card\` is the design of the intro's cards: the **back**, the size, the box the art sits in, and
how the title and the text are set. One \`card\` for the scene; a slide may carry its own on top
(\`slide.card\`), and either may differ per orientation (\`card.portrait\`).

| \`back\` | |
| --- | --- |
| \`'look'\` | The default: the theme's look (\`framed\`, \`glass\`, \`minimal\`), with its light and shine. |
| \`'card'\`, \`'box'\`, \`'inset'\`, \`'pill'\` | A built-in panel. \`'card'\` with \`image: { frame: true }\` is the classic card. |
| \`{ fill, border, radius, … }\` | The \`card\` panel with changes. |
| \`{ texture }\` | A texture stretched to the card. |
| \`{ texture, slice }\` | A nine-slice: the corners keep their size, the rest stretches. |
| \`silkCardBack({ … })\` | A pixi-silk shape: squircle corners, a gradient, a soft shadow, a glow. |
| \`silkPainter((g, size, card) => …)\` | Your own pixi-silk shape, drawn on a \`SilkGraphics\` for each card. |
| \`(card) => …\` | A painter: draw into \`card.graphics\`, or return any display object. |
| a \`Container\` | Any display object, for one card (a slide's own \`card.back\`). |
| \`false\` | No back: the art and the text alone. |

## How to use it

\`\`\`ts
import { IntroScene } from '@artubeplate/core/scenes';
import { silkCardBack, silkTicket } from '@artubeplate/core/silk';

new IntroScene({
  cards,
  theme: { accent: 0xf2c94c },
  card: {
    // a nine-slice from the atlas: 56 px corners, drawn at 2× for sharp edges
    back: { texture: 'intro-frame', slice: 56, resolution: 2, outset: 12 },
    width: 480, height: 640,
    image: { height: 300, fit: 'cover', mask: 'circle', frame: false },
    title: { role: 'heading', style: { fill: 0xf2c94c } },
    portrait: { width: 760, height: 940 },
  },
});

// or drawn, no art needed
const back = silkCardBack({
  radius: 30,
  gradient: [0x262a33, 0x0d0f13],
  stroke: { width: 2, color: 0xffffff, alpha: 0.3 },
  shadow: { alpha: 0.5, blur: 18, y: 12 },
  glow: true,                           // in the card's accent
  shape: silkTicket({ notch: 22, at: 0.56 }),   // a ticket outline in place of the rounded box
});
\`\`\`

## What the artist delivers

For a **nine-slice** back, one PNG with alpha:

- The four corners carry all the ornament; the edges between them and the middle must tile or
  stretch without showing (flat colour, or a gradient along the stretch).
- Tell the developer the corner depth in pixels: that is \`slice\` (one number, or
  \`{ left, top, right, bottom }\`).
- Draw at 2× the size it shows (\`resolution: 2\`) so the corners stay sharp on a phone.
- A baked shadow or glow that reaches past the card's edge is fine: its reach is \`outset\`.
- Leave the art box and the text area clear: the text is set by the game, in the game's font.

For a **stretched** texture: draw it at the card's proportions (480×560 landscape, 760×900
portrait), or it will distort.

## Gotchas

- A painter is called again when the orientation changes, with the new size. Draw from
  \`(0, 0)\` to \`(width, height)\`.
- A texture that cannot be loaded falls back to the theme's look (\`fallback\` changes that);
  the intro never fails over a missing file.
- A back of your own (a texture, a painter) brings its own light: the glow and the rays behind
  the picture come with the look only. A card class keeps them (see "Intro cards: looks and card
  classes").
- \`silkCardBack\` needs the kit's stage (pixi-silk's renderer plug-in). On a 2.x game with its
  own \`Application\`, use a texture or a plain painter.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const demo = introDemo(stage, ctx.log);
    const frame = frameTexture();
    const accent = (): number => Number.parseInt(String(ctx.values.accent).replace('#', ''), 16) || 0xffffff;

    const cardOf = (): IntroCardStyle => {
      const tall: IntroCardStyle = ctx.values.tall ? { width: 480, height: 640, image: { height: 300, fit: 'cover', mask: 'circle', frame: false } } : {};
      const glow = !!ctx.values.glow;
      switch (String(ctx.values.back)) {
        case 'panel (the classic card)':
          return { ...tall, back: 'card', image: { frame: true, ...tall.image } };
        case 'panel, restyled':
          return { ...tall, back: { fill: 0x1d1033, border: accent(), borderAlpha: 0.9, borderWidth: 4, radius: 12, sheen: 0.12 } };
        case 'texture, stretched':
          return { ...tall, back: { texture: frame } };
        case 'texture, nine-slice':
          return { ...tall, back: { texture: frame, slice: 56 }, padding: 40 };
        case 'silk':
          return { ...tall, back: silkCardBack({ radius: 30, gradient: [0x262a33, 0x0d0f13], stroke: { width: 2, color: 0xffffff, alpha: 0.3 }, shadow: { alpha: 0.5, blur: 18, y: 12 }, glow }) };
        case 'silk ticket':
          return { ...tall, back: silkCardBack({ shape: silkTicket({ radius: 26, notch: 22, at: 0.56 }), gradient: [0x3a2a12, 0x120c04], stroke: { width: 2, color: accent(), alpha: 0.8 }, glow }) };
        case 'silk painter':
          return { ...tall, back: silkDashed };
        case 'painter':
          return { ...tall, back: blueprint };
        case 'none':
          return { ...tall, back: false };
        default:
          return tall;
      }
    };
    const play = (): void => {
      void demo.play({ cards: showcaseSlides(3), title: 'Storybook Slot', subtitle: 'How it plays', theme: { accent: accent() }, card: cardOf(), entrance: 'rise' });
      ctx.log(`card.back: ${ctx.values.back}`);
    };
    play();
    ctx.onControl(() => play());
    return () => {
      demo.destroy();
      frame.destroy(true);
    };
  },
});
