import { Container, Graphics } from 'pixi.js';
import { clearOfHud, inCanvasUnits, measureHudKeepOut, measureHudPlayArea, type ViewportRect } from '@artubeplate/core/scenes';
import { label } from '@artubeplate/core/ui';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

export default story({
  id: 'scenes/hud-area',
  order: 4,
  group: 'Scenes',
  title: 'The play area and the HUD’s keep-out boxes',
  summary: 'Where the game may draw: the room above the HUD bar, and the controls that stand over it on a phone held sideways.',
  source: 'packages/core/src/scenes/hud-area.ts',
  viewport: 'landscape',
  controls: {
    margin: { type: 'number', value: 8, min: 0, max: 40, step: 1, label: 'keep-out margin (px)' },
    messageGap: { type: 'number', value: 36, min: 0, max: 80, step: 2, label: 'messageGap (px)' },
    side: { type: 'select', value: 'right', options: ['right', 'left', 'centre'], label: 'Where the badge is pinned' },
    dodge: { type: 'boolean', value: true, label: 'clearOfHud: let the badge move out of the way' },
  },
  docs: `
## What it is

The HUD is DOM over the canvas, and it does not sit in the same place on every screen:

- **Desktop, upright phone**: a bar at the bottom. The game draws above it.
- **Phone held sideways** (this story's default viewport): a thin strip at the bottom, the SPIN
  lane **over the game** at the right edge, the menu and the buy coin at the left.

Three functions tell a game where it may draw:

| | |
| --- | --- |
| \`hudPlayArea(host)\` | The room above the bar, as a viewport for \`SmartContainer\`. Yellow here. |
| \`measureHudKeepOut(host)\` | The boxes of the controls standing over that room. Red here. Empty on a desktop. |
| \`clearOfHud(box, keepOut, room)\` | Where a piece goes to stay clear: it moves the shortest way out, and shrinks (to 60 % at most) only when no move works. |

The green badge is pinned at the side you choose; with the dodge on, it steps out of the SPIN
lane. Switch the viewport to Desktop: the red boxes go, and the badge stays where it was pinned.

## How to use it

\`\`\`ts
import { SmartContainer, clearOfHud, hudPlayArea, inCanvasUnits, measureHudKeepOut } from '@artubeplate/core/scenes';

const DESIGN: [number, number] = [1920, 1000];
const playArea = hudPlayArea(host);
const canvas = SmartContainer.canvas({ landscape: DESIGN, portrait: [1080, 1500] }, { viewport: playArea, onLayout: place });

function place(c: SmartContainer) {
  // the controls' boxes, in the canvas's own design units
  const keepOut = inCanvasUnits(measureHudKeepOut(host), playArea, DESIGN);
  const box = { x: 1500, y: 380, width: 360, height: 240 };          // the logo, where it is pinned
  const room = { x: 0, y: 0, width: DESIGN[0], height: DESIGN[1] };
  const at = clearOfHud(box, keepOut, room, { ways: ['left', 'up'], slack: 8 });
  logo.position.set(at.x, at.y);
  logo.scale.set(at.scale);
}

// when the game goes away (the play area watches the bar and the controls by itself)
playArea.dispose();
\`\`\`

For a board, use \`slideClearOf\` (move across into the free middle, shrink last) or
\`shrinkClearOf\` (stay centred, shrink). For a pin, \`pinClearOfHud\` returns the pin moved.

## Gotchas

- The HUD lays out after the game's first frame, and again when the bar changes (free spins
  replace SPIN with a counter). \`hudPlayArea\` watches for both and lays its containers out
  again, so measure the keep-out boxes in \`onLayout\`, never once at start-up.
- Everything is in the **host's** CSS pixels. Use \`inCanvasUnits\` before you compare with
  positions inside a fitted canvas.
- A control the HUD hides for a moment (a bonus screen fades the bar) still counts, so the layout
  does not jump when it returns.
- \`messageGap\` (default 36 px) is the room for the "PRESS PLAY TO SPIN!" line. A game with no
  message line can pass 0 and take the room.
- With no bar on screen at all, the play area is the top 84 % of the host.
`,
  async mount(ctx) {
    const mini = await startMiniGame(ctx);
    const { stage, sceneHost } = mini;
    const marks = new Graphics();
    const badge = new Container();
    badge.addChild(new Graphics().roundRect(-70, -45, 140, 90, 16).fill({ color: 0x238636, alpha: 0.95 }).stroke({ color: 0xffffff, alpha: 0.7, width: 2 }));
    const text = label('caption', 'LOGO');
    text.anchor.set(0.5);
    badge.addChild(text);
    stage.hud.addChild(marks, badge);

    let last = '';
    const measure = (): void => {
      const area = measureHudPlayArea(sceneHost, { messageGap: Number(ctx.values.messageGap) });
      const keepOut: ViewportRect[] = measureHudKeepOut(sceneHost, { margin: Number(ctx.values.margin), messageGap: Number(ctx.values.messageGap) });
      marks.clear();
      marks.rect(area.x + 1, area.y + 1, area.width - 2, area.height - 2).stroke({ color: 0xf2c94c, width: 2, alpha: 0.9 });
      for (const k of keepOut) marks.rect(k.x, k.y, k.width, k.height).fill({ color: 0xff4d4f, alpha: 0.22 }).stroke({ color: 0xff4d4f, width: 2 });

      // The badge, pinned at a side of the play area, 140×90 px.
      const side = String(ctx.values.side);
      const cx = side === 'right' ? area.width - 90 : side === 'left' ? 90 : area.width / 2;
      const cy = area.height / 2;
      const box = { x: cx - 70, y: cy - 45, width: 140, height: 90 };
      const at = ctx.values.dodge ? clearOfHud(box, keepOut, area, { slack: 2 }) : { x: cx, y: cy, scale: 1 };
      badge.position.set(at.x, at.y);
      badge.scale.set(at.scale);

      // Shown in the design units of a 1920×1000 canvas too: what a game's layout code compares with.
      const units = inCanvasUnits(keepOut, area, [1920, 1000]);
      const line = `play area ${area.width}×${area.height}, ${keepOut.length} keep-out box${keepOut.length === 1 ? '' : 'es'}${units[0] ? ` (first, in 1920×1000 units: x ${Math.round(units[0].x)}, y ${Math.round(units[0].y)}, ${Math.round(units[0].width)}×${Math.round(units[0].height)})` : ''}; badge at ${Math.round(at.x)}, ${Math.round(at.y)} × ${at.scale.toFixed(2)}${at.x !== cx || at.y !== cy || at.scale !== 1 ? ' (moved by clearOfHud)' : ''}`;
      if (line !== last) ctx.log((last = line));
    };

    // The bar lays out after the first frames and changes with the game's state: measure on a
    // slow beat, as well as on resize. (A game measures in its SmartContainer's onLayout.)
    const beat = window.setInterval(measure, 400);
    const off = stage.onResize(measure);
    measure();
    ctx.onControl(() => measure());
    return () => {
      window.clearInterval(beat);
      off();
      mini.destroy();
    };
  },
});
