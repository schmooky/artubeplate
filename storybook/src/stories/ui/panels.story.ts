import { Container, Graphics } from 'pixi.js';
import { BACKDROPS, PANEL_STYLES, drawBackdrop, drawPanel, label, type BackdropName, type PanelName } from '@artubeplate/core/ui';
import { story } from '../../story';

const PANELS = Object.keys(PANEL_STYLES) as PanelName[];
const LOOKS = Object.keys(BACKDROPS) as BackdropName[];
const hex = (v: unknown): number => Number.parseInt(String(v).replace('#', ''), 16) || 0;

export default story({
  id: 'ui/panels',
  order: 2,
  group: 'UI',
  title: 'Panels and backdrops',
  summary: 'drawPanel and drawBackdrop: the dark plates and the lit background every built-in screen is made of, drawn into a Graphics you own.',
  source: 'packages/core/src/ui/components.ts',
  controls: {
    backdrop: { type: 'select', value: 'graphite', options: [...LOOKS, 'custom'], label: 'backdrop' },
    base: { type: 'color', value: '#101820', label: 'custom: base' },
    glow: { type: 'color', value: '#c2410c', label: 'custom: glow' },
    glowRadius: { type: 'number', value: 0.72, min: 0.2, max: 1.2, step: 0.02, label: 'custom: glowRadius' },
    vignette: { type: 'number', value: 0.62, min: 0, max: 1, step: 0.02, label: 'custom: vignetteAlpha' },
    radius: { type: 'number', value: 28, min: 0, max: 80, step: 2, label: 'your panel: radius' },
    border: { type: 'color', value: '#f2c94c', label: 'your panel: border' },
    sheen: { type: 'number', value: 0.07, min: 0, max: 0.4, step: 0.01, label: 'your panel: sheen' },
  },
  docs: `
## What it is

Two drawing functions. They do not create objects or own anything: you pass a \`Graphics\`, they
draw into it, you redraw on resize.

- **\`drawPanel(g, x, y, w, h, style)\`**: a dark plate with a light border, a soft sheen at the
  top and a shadow under it. Four named styles, or your own fields over \`card\`.
- **\`drawBackdrop(g, width, height, style)\`**: a full-screen background: a base colour, a
  radial glow behind the play area, a vignette. Five named looks, or your own.

| Panel | For |
| --- | --- |
| \`card\` | An info card (the intro's cards). |
| \`box\` | A win box, a dialog: darker, translucent. |
| \`inset\` | A recessed area inside a card, behind art. |
| \`pill\` | Labels, strips, plaques (radius 999). |

A game with painted backgrounds uses neither backdrop; they are what makes a prototype look
finished on day one, and what the built-in screens fall back to.

## How to use it

\`\`\`ts
import { Graphics } from 'pixi.js';
import { drawBackdrop, drawPanel } from '@artubeplate/core/ui';

const bg = new Graphics();
const plate = new Graphics();
stage.app.stage.addChild(bg, plate);

const paint = () => {
  drawBackdrop(bg, stage.width, stage.height, 'midnight');           // clears and redraws
  // your own look: every field of the style
  // drawBackdrop(bg, w, h, { base: 0x101820, glow: 0xc2410c, glowAlpha: 0.8, glowRadius: 0.72, vignetteAlpha: 0.62 });
};
stage.onResize(paint);
paint();

drawPanel(plate, -200, -60, 400, 120, 'box');
drawPanel(plate, -200, 80, 400, 120, { border: 0xf2c94c, borderAlpha: 0.9, radius: 12 });   // over 'card'
\`\`\`

\`PanelStyle\`: \`fill\`, \`fillAlpha\`, \`border\`, \`borderAlpha\`, \`borderWidth\`, \`radius\`,
\`sheen\`, \`shadowAlpha\`, \`shadowOffset\`. The same object is accepted wherever the kit takes a
panel: the intro's \`card.back\`, the win box's \`panel\`.

## Gotchas

- \`drawBackdrop\` **clears** the Graphics; \`drawPanel\` does **not** (so several panels can share
  one). Call \`g.clear()\` yourself before redrawing panels.
- A partial panel style is merged over \`card\`, not over the style you may have had in mind.
  Spread the base yourself for another: \`{ ...PANEL_STYLES.box, radius: 8 }\`.
- The backdrop is drawn in screen pixels at the size you give: redraw it on every resize, or it
  leaves bars.
- The backdrop's gradients are cached per style object. Reuse one object rather than building a
  new literal every frame.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const sheet = new Container();
    const plates = new Graphics();
    sheet.addChild(plates);
    stage.app.stage.addChild(backdrop, sheet);

    const names = [...PANELS, 'yours'] as const;
    const W = 300;
    const H = 200;
    const GAP = 40;
    names.forEach((name, i) => {
      const t = label('heading', name);
      t.anchor.set(0.5);
      t.position.set(i * (W + GAP) + W / 2, H / 2);
      sheet.addChild(t);
    });

    const paint = (): void => {
      const v = ctx.values;
      if (v.backdrop === 'custom') {
        drawBackdrop(backdrop, stage.width, stage.height, { base: hex(v.base), glow: hex(v.glow), glowAlpha: 0.8, glowRadius: Number(v.glowRadius), vignetteAlpha: Number(v.vignette) });
      } else drawBackdrop(backdrop, stage.width, stage.height, v.backdrop as BackdropName);
      plates.clear();
      names.forEach((name, i) => {
        const x = i * (W + GAP);
        if (name === 'yours') drawPanel(plates, x, 0, W, H, { radius: Number(v.radius), border: hex(v.border), borderAlpha: 0.9, borderWidth: 3, sheen: Number(v.sheen) });
        else drawPanel(plates, x, name === 'pill' ? 50 : 0, W, name === 'pill' ? 100 : H, name);
      });
      // A row on a wide screen; scaled down to fit a narrow one.
      const total = names.length * (W + GAP) - GAP;
      const s = Math.min(1, (stage.width * 0.94) / total);
      sheet.scale.set(s);
      sheet.position.set((stage.width - total * s) / 2, (stage.height - H * s) / 2);
    };
    const off = stage.onResize(paint);
    paint();
    ctx.onControl((name) => {
      paint();
      if (name === 'backdrop') ctx.log(`drawBackdrop(g, ${stage.width}, ${stage.height}, ${ctx.values.backdrop === 'custom' ? '{ base, glow, glowAlpha, glowRadius, vignetteAlpha }' : `'${ctx.values.backdrop}'`})`);
    });
    return () => off();
  },
});
