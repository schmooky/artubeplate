import { Container, Graphics } from 'pixi.js';
import type { HudButtonSkin, HudButtonState } from '@artubeplate/core/hud';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

const FACE: Record<HudButtonState, number> = { idle: 0x7ee0a1, hover: 0xa6f0c0, pressed: 0x4fb878, disabled: 0x3a3d44 };

/** A skin made of plain Pixi: a hexagon whose colour is the state and whose glyph is the mode,
 *  with a ring that turns on its own ticker while a round runs. */
function hexSkin(ticker: { add(fn: () => void): unknown; remove(fn: () => void): unknown; deltaMS: number }, report: (text: string) => void): HudButtonSkin {
  const view = new Container();
  const face = new Graphics();
  const ring = new Graphics();
  view.addChild(ring, face);
  const R = 60;
  const hexagon = (r: number): number[] => Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r]).flat();
  ring.poly(hexagon(R)).stroke({ width: 6, color: 0xffffff, alpha: 0.9 });
  let busy = false;
  const turn = (): void => {
    if (busy) ring.rotation += ticker.deltaMS * 0.006;
    else ring.rotation *= 0.85;
  };
  ticker.add(turn);
  return {
    view,
    // The size the skin is drawn for. The HUD scales the view so this fits the button's slot.
    size: { width: R * 2, height: R * 2 },
    update(next) {
      busy = next.busy;
      face.clear().poly(hexagon(R - 9)).fill(FACE[next.state]);
      if (next.mode === 'stop') face.rect(-16, -16, 32, 32).fill(0x0b0e13);
      else if (next.mode === 'auto') face.circle(0, 0, 16).stroke({ width: 7, color: 0x0b0e13 });
      else face.poly([-13, -20, -13, 20, 22, 0]).fill(0x0b0e13);
      view.scale.set(next.state === 'pressed' ? 0.92 : 1);
      report(`skin.update({ state: '${next.state}', mode: '${next.mode}', busy: ${next.busy}, active: ${next.active} })`);
    },
    destroy() {
      ticker.remove(turn);
      view.destroy({ children: true });
    },
  };
}

export default story({
  id: 'hud/skins',
  order: 4,
  group: 'HUD',
  title: 'Skins: any display object as a button',
  summary: 'Replace a button of the bar with your own Pixi object. The HUD keeps the layout and the input; the skin shows the state it is told.',
  source: 'packages/core/src/hud/silk-hud.ts',
  viewport: 'desktop',
  controls: {
    skin: { type: 'boolean', value: true, label: 'setSkin("spin", skin)' },
    spin: { type: 'action', label: 'Play a round' },
  },
  docs: `
## What it is

A skin is a display object behind a four-member contract. The HUD positions and scales it into
the button's slot, and calls \`update\` whenever the pointer state or the control's face changes:

\`\`\`ts
interface HudButtonSkin {
  readonly view: Container;                          // centred on its origin
  readonly size: { width: number; height: number };  // the size it was drawn for
  update(next: { state: 'idle' | 'hover' | 'pressed' | 'disabled'; mode: string; busy: boolean; active: boolean }): void;
  destroy(): void;
}
\`\`\`

- \`state\` is the pointer state, or \`disabled\` when the control cannot be pressed now.
- \`mode\` is the control's face: \`play\`, \`stop\` or \`auto\` for the spin button, \`on\` / \`off\`
  for a toggle, \`''\` otherwise.
- \`busy\` is true while a round runs; \`active\` while the control's panel is open.

Use a skin when the button is **art that moves by itself**: a Spine lever, a sprite sheet, a
particle ring. For a different static face, a painter is less code (previous story).

Hover, press and play a round: the log shows every call the HUD makes into the skin.

## How to use it

\`\`\`ts
import type { HudButtonSkin } from '@artubeplate/core/hud';

const skin: HudButtonSkin = {
  view: myButton,
  size: { width: 120, height: 120 },
  update: ({ state, mode }) => myButton.show(state, mode),
  destroy: () => myButton.destroy(),
};

// at boot
createArtubeGame({ /* … */ paint: { skins: { spin: skin } } });
// or on a running game, and off again
game.silkHud?.setSkin('spin', skin);
game.silkHud?.setSkin('spin', null);
\`\`\`

For a Spine skeleton there is a ready adapter, \`spineButtonSkin(button)\`: see the Spine stories.

## Gotchas

- The skin never listens to the pointer. The invisible HTML button under it does, so the keyboard,
  hold-to-spin and screen readers keep working.
- Draw the view **centred on (0, 0)** and tell the truth in \`size\`: the HUD fits that size into
  the slot. A skin larger than its \`size\` overlaps its neighbours.
- \`setSkin(name, null)\` gives the stock face back and calls the old skin's \`destroy()\`.
- With \`pixi: { renderOnDemand: true }\` a skin that animates by itself must hold the frame gate
  (\`stage.hold()\`) while it moves, or it only moves when something else draws a frame.
`,
  async mount(ctx) {
    const mini = await startMiniGame(ctx);
    const silk = mini.game.silkHud;
    if (!silk) throw new Error('this story needs the Silk HUD');
    const put = (): void => silk.setSkin('spin', ctx.values.skin ? hexSkin(mini.stage.app.ticker, ctx.log) : null);
    put();
    ctx.onControl((name) => {
      if (name === 'skin') put();
      if (name === 'spin') mini.game.requestSpin();
    });
    return () => mini.destroy();
  },
});
