import { startMiniGame, type MiniGame } from '../../lib/mini-game';
import { story } from '../../story';

export default story({
  id: 'hud/silk-hud',
  order: 1,
  group: 'HUD',
  title: 'The Silk HUD',
  summary: 'The whole bar, painted by pixi-silk on the game canvas. The HTML bar stays underneath as layout, input and accessibility.',
  source: 'packages/core/src/hud/silk-hud.ts',
  viewport: 'desktop',
  controls: {
    paint: { type: 'select', value: 'silk', options: ['silk', 'dom'], label: 'paint' },
    spin: { type: 'action', label: 'Play a round' },
    snapshot: { type: 'action', label: 'Log silkHud.snapshot()' },
    outline: { type: 'boolean', value: false, label: 'Show the HTML bar under it' },
  },
  docs: `
## What it is

From v3 the bar at the bottom is drawn on the game's own canvas. Three layers do it:

1. **open-slot-ui's HTML bar stays mounted.** It is the layout (desktop ribbon, phone upright,
   phone sideways), the input (pointer, keyboard, hold to spin) and the accessibility tree. A
   stylesheet makes it invisible without taking it out of layout or hit-testing.
2. **A mirror reads what the browser laid out** into a flat list of boxes, texts and glyphs.
3. **pixi-silk paints that list** on the stage's HUD layer.

So nothing about using the bar changes: CSS variables still theme it, \`config.hud\` still shows
and hides parts, tests still click \`#PlaceBetBtn\`. Switch the viewport above: the bar lays itself
out for a desktop, a phone upright and a phone sideways, and the painting follows.

Turn on **Show the HTML bar under it** to see layer 1 in red outlines under the painted bar.

## How to use it

You get it by default when the kit owns the Pixi stage:

\`\`\`ts
import { createArtubeGame } from '@artubeplate/core';

const game = createArtubeGame({
  config, interpretBook, mountView, phases,
  // paint: 'silk'   the default
  // paint: 'dom'    the HTML bar as in 2.x
  // paint: { theme, filter, painters, skins }   silk, with options
});
await game.start();
game.silkHud?.snapshot(); // { controls, texts, prims, syncs, repaints }
\`\`\`

\`?hud=dom\` in the URL forces the HTML bar for one launch. That is the quick way to tell a layout
bug (both wrong) from a paint bug (only Silk wrong).

## What it costs

- The DOM is read only after something changed (a mutation, a resize, a pointer state).
- Every painted group is kept as a texture, so an idle bar draws a few sprites.
- \`snapshot()\` reports \`syncs\` and \`repaints\` since mount: press **Log silkHud.snapshot()**,
  wait, press again. On an idle bar the numbers do not move.

## Gotchas

- The menu, the autoplay panel, the buy sheet and the dialogs stay HTML in this layer.
- The mirror reads flat colours, radii, borders, shadows, transforms and text. It does **not**
  read gradients, images, pseudo-elements or filters: keep such an element HTML with
  \`data-silk-keep\`, or paint it yourself (see the Painters story).
- The HUD lays out from the **window**, not from a box. That is why every story here runs in a
  page of its own.
`,
  async mount(ctx) {
    let mini: MiniGame | null = null;
    let token = 0;
    const style = document.createElement('style');
    style.textContent = '#open-slot-ui.sb-outline button, #open-slot-ui.sb-outline [role="button"] { outline: 1px dashed #ff5c5c !important; outline-offset: 1px; }';
    document.head.append(style);
    const outline = (): void => void document.getElementById('open-slot-ui')?.classList.toggle('sb-outline', !!ctx.values.outline);

    const start = async (): Promise<void> => {
      const mine = ++token;
      mini?.destroy();
      mini = null;
      const next = await startMiniGame(ctx, {
        paint: ctx.values.paint === 'dom' ? 'dom' : 'silk',
        onRound: (round, format) => ctx.log(`round: ×${round.data.x}, win ${format(round.totalWin)}`),
      });
      if (mine !== token) return next.destroy();
      mini = next;
      outline();
      const silk = next.game.silkHud;
      ctx.log(silk ? 'paint: silk; game.silkHud paints the bar on the canvas' : 'paint: dom; the HTML bar shows as it is, game.silkHud is null');
    };
    await start();

    ctx.onControl((name) => {
      if (name === 'paint') void start();
      if (name === 'outline') outline();
      if (name === 'spin') mini?.game.requestSpin();
      if (name === 'snapshot') {
        const s = mini?.game.silkHud?.snapshot();
        if (!s) return ctx.log('no Silk HUD (paint is "dom")');
        ctx.log(`texts: ${JSON.stringify(s.texts)}`);
        ctx.log(`controls: ${s.controls.map((c) => `${c.name}${c.mode ? `(${c.mode})` : ''}:${c.state}`).join(' ')}`);
        ctx.log(`prims ${s.prims}, syncs ${s.syncs}, repaints ${s.repaints}`);
      }
    });
    return () => {
      token++;
      mini?.destroy();
      style.remove();
    };
  },
});
