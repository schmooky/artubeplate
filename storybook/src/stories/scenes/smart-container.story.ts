import { Container, Graphics } from 'pixi.js';
import { SmartContainer, SmartViewport, type Align, type VAlign } from '@artubeplate/core/scenes';
import { drawBackdrop, drawPanel, label } from '@artubeplate/core/ui';
import { story } from '../../story';

const DESIGN = { landscape: [1920, 1000] as [number, number], portrait: [1080, 1500] as [number, number] };

/** A labelled box, drawn about its origin: stands in for a logo, a board, a win box. */
function piece(text: string, w: number, h: number, color: number): Container {
  const c = new Container();
  c.addChild(new Graphics().roundRect(-w / 2, -h / 2, w, h, 24).fill({ color, alpha: 0.92 }).stroke({ color: 0xffffff, alpha: 0.5, width: 3 }));
  const t = label('heading', text);
  t.anchor.set(0.5);
  c.addChild(t);
  return c;
}

export default story({
  id: 'scenes/smart-container',
  order: 3,
  group: 'Scenes',
  title: 'SmartContainer: one layout, both orientations',
  summary: 'A container that fits a design canvas into an area of the screen and keeps its pinned children in place as the screen turns and resizes.',
  source: 'packages/core/src/scenes/SmartContainer.ts',
  controls: {
    bar: { type: 'number', value: 90, min: 0, max: 300, step: 10, label: 'Room kept at the bottom (px)' },
    align: { type: 'select', value: 'center', options: ['left', 'center', 'right'], label: 'align' },
    valign: { type: 'select', value: 'center', options: ['top', 'center', 'bottom'], label: 'valign' },
    logoY: { type: 'number', value: 130, min: 0, max: 400, step: 10, label: 'logo pin: offsetY' },
    boardScale: { type: 'number', value: 1, min: 0.4, max: 1.6, step: 0.05, label: 'board pin: scale' },
    frame: { type: 'boolean', value: true, label: 'Show the design canvas' },
  },
  docs: `
## What it is

A slot is drawn once and shown on a wide desktop, an upright phone and a phone on its side.
\`SmartContainer\` is how the kit does that without layout code per screen:

1. You name a **design canvas** per orientation, in your art's units (here 1920×1000 landscape,
   1080×1500 portrait).
2. The container **fits** that canvas into a **viewport**: the window, or any area, such as "the
   screen above the HUD bar".
3. Children are **pinned** in design units, with overrides per orientation.

Switch the viewport picker between Desktop and the two phones, and change the room at the
bottom: the dashed line is the viewport, the tinted box the design canvas, and nothing in the
story computes a position.

## How to use it

\`\`\`ts
import { SmartContainer, hudPlayArea } from '@artubeplate/core/scenes';

const playArea = hudPlayArea(host);                   // the screen above the HUD bar
const area = SmartContainer.canvas(
  { portrait: [1080, 1500], landscape: [1920, 1000] },
  { viewport: playArea, onLayout: (c) => console.log(c.orientation, c.scale.x) },
);
stage.app.stage.addChild(area);

area.pinChildAt(logo, { valign: 'top', offsetY: 130, portrait: { offsetY: 170, scale: 0.8 } });
area.pinChildAt(board, { offsetY: 40 });
area.pinChildAt(winBox, { valign: 'bottom', offsetY: -90 });

// later
area.repin(board, { offsetY: 40, scale: 1.2 });
\`\`\`

A pin is \`{ align, valign, offsetX, offsetY, scale }\`: the aligned point of the canvas, plus an
offset in design units. A child's **origin** goes there, so draw pieces about their centre.

Without \`canvas\`, a SmartContainer is an anchor: \`new SmartContainer({ data: {
correctionOffsetY: -120 } })\` puts its origin 120 design units above the centre of a 1920×1080
(or 1080×1920) frame. That is what announcers and banners sit in.

## Gotchas

- \`onLayout\` is called from **inside the constructor**. Use its argument, not a field you assign
  from the constructor's result: that field is still undefined on the first call.
- A viewport measures on demand. \`windowViewport()\` and \`hudPlayArea()\` keep themselves
  current; one of your own (\`new SmartViewport(() => rect)\`) needs \`refresh()\` when its area
  moves.
- "Portrait" is the **viewport** being taller than wide, not the device. A square counts as
  landscape.
- Pins scale with the canvas. A piece that must keep its pixel size (a 1 px hairline) does not
  belong in one.
- \`destroy()\` unsubscribes from the viewport. A container you only remove from its parent keeps
  laying out.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const guides = new Graphics();
    const frame = new Graphics();
    // The area: the stage minus the room at the bottom (where a HUD bar would be).
    const viewport = new SmartViewport(() => ({ x: 0, y: 0, width: stage.width, height: Math.max(40, stage.height - Number(ctx.values.bar)) }));

    const logo = piece('LOGO', 520, 150, 0x8957e5);
    const board = piece('BOARD', 900, 520, 0x1f6feb);
    const win = piece('WIN BOX', 460, 110, 0x238636);
    const corner = piece('i', 90, 90, 0x6e7681);

    let area: SmartContainer | null = null;
    const build = (): void => {
      area?.destroy();
      area = SmartContainer.canvas(DESIGN, {
        viewport,
        align: ctx.values.align as Align,
        valign: ctx.values.valign as VAlign,
        onLayout: (c) => {
          const [w, h] = DESIGN[c.orientation];
          frame.clear();
          drawPanel(frame, 0, 0, w, h, { fill: 0xffffff, fillAlpha: 0.05, border: 0xffffff, borderAlpha: 0.35, borderWidth: 3, radius: 0 });
          ctx.log(`onLayout: ${c.orientation}, canvas ${w}×${h}, scale ${c.scale.x.toFixed(3)}, at ${Math.round(c.x)}, ${Math.round(c.y)}`);
        },
      });
      frame.visible = !!ctx.values.frame;
      area.addChild(frame);
      area.pinChildAt(logo, { valign: 'top', offsetY: Number(ctx.values.logoY), portrait: { offsetY: Number(ctx.values.logoY) + 40, scale: 0.8 } });
      area.pinChildAt(board, { offsetY: 40, scale: Number(ctx.values.boardScale) });
      area.pinChildAt(win, { valign: 'bottom', offsetY: -90 });
      area.pinChildAt(corner, { align: 'right', valign: 'top', offsetX: -80, offsetY: 80 });
      stage.app.stage.addChild(area);
    };

    const paint = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'graphite');
      const h = viewport.height;
      guides.clear();
      for (let x = 0; x < stage.width; x += 18) guides.moveTo(x, h).lineTo(Math.min(stage.width, x + 10), h);
      guides.stroke({ color: 0xf2c94c, width: 2, alpha: 0.9 });
      guides.rect(0, h, stage.width, stage.height - h).fill({ color: 0xf2c94c, alpha: 0.08 });
    };
    stage.app.stage.addChild(backdrop, guides);
    build();
    paint();
    const off = stage.onResize(() => {
      viewport.refresh();
      paint();
    });

    ctx.onControl((name) => {
      if (name === 'bar') {
        viewport.refresh();
        paint();
      } else if (name === 'align' || name === 'valign') build();
      else if (name === 'logoY') area?.repin(logo, { valign: 'top', offsetY: Number(ctx.values.logoY), portrait: { offsetY: Number(ctx.values.logoY) + 40, scale: 0.8 } });
      else if (name === 'boardScale') area?.repin(board, { offsetY: 40, scale: Number(ctx.values.boardScale) });
      else if (name === 'frame') frame.visible = !!ctx.values.frame;
    });
    return () => {
      off();
      area?.destroy({ children: true });
    };
  },
});
