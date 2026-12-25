import { SmartContainer } from '@artubeplate/core/scenes';
import { label } from '@artubeplate/core/ui';
import type { PortraitFrame } from '@artubeplate/core';
import { canvasUrl } from '../../lib/demo-art';
import { blockWall, showcaseFont } from '../../lib/showcase-art';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

const ASPECTS: Record<string, number> = { '9:16': 9 / 16, '9:19.5': 9 / 19.5, '3:4': 3 / 4 };

export default story({
  id: 'scenes/portrait-only',
  order: 5,
  group: 'Scenes',
  title: 'A portrait-only game',
  summary: 'An upright game on any screen: a column on desktop with blurred art at the sides, and a turn prompt on a sideways phone.',
  source: 'packages/core/src/game/portrait.ts',
  viewport: 'desktop',
  controls: {
    blur: { type: 'number', value: 32, min: 0, max: 80, step: 2, label: 'Side blur (px)' },
    dim: { type: 'number', value: 0.35, min: 0, max: 0.9, step: 0.05, label: 'Side dim' },
    picture: { type: 'boolean', value: true, label: 'Game art at the sides (off: colour only)' },
    aspect: { type: 'select', value: '9:16', options: Object.keys(ASPECTS), label: 'Column aspect, wide screen' },
    turn: { type: 'boolean', value: false, label: 'Preview the turn prompt' },
  },
  docs: `
## What it is

One option makes a game upright only:

\`\`\`ts
createArtubeGame({
  config, interpretBook, mountView, phases,
  orientation: 'portrait',
  portrait: { backdrop: '/art/backdrop.jpg', blur: 32, dim: 0.35 },
});
\`\`\`

| Screen | What shows |
| --- | --- |
| Desktop, tablet held sideways | The game in a 9:16 column at full height. The sides show \`backdrop\`, scaled to cover, blurred and dimmed. |
| Upright phone, tablet held upright | The game fills the screen. |
| Phone held sideways | A prompt: a turning phone and "Turn your phone upright". The game waits under it. |

The whole game is in the column: the canvas, the bar (the upright phone bar on every device),
its dialogs, the canvas menu, the loading screens. Switch the viewport to Portrait to see it fill
the screen. Turn a phone, or use the control, to see the prompt.

## The backdrop

CSS only: one layer behind the column with \`background-size: cover\` and \`filter: blur()\`. No
second renderer. Without \`backdrop\` the studio loading screen's \`background\` is used; without
either, the sides are \`color\`. To change it at run time (a bonus with its own art):
\`ctx.portrait.update({ backdrop: bonusArt })\`.

## The prompt

Shows on a touch screen held sideways and at most 600 px tall (\`turn.phoneMax\`). While it is up
no tap or key reaches the game, autoplay and free rounds wait, and sound is off. The game keeps
its upright size, so turning back needs no relayout. Copy comes from \`config.messages\`:
\`portrait_turn_title\`, \`portrait_turn_note\`.

## What the game does

Lay out for portrait only, in the play area: \`hudPlayArea(host)\`. Never \`windowViewport()\`
(the default viewport of a \`SmartContainer\`): it reads the window, which is wide on desktop.

See [Portrait-only games](https://artubeplate.schmooky.dev/docs/#portrait).
`,
  async mount(ctx) {
    // The showcase ships no picture: a wall of its blocks is the game's art here. The game draws
    // it, the sides show it blurred.
    await showcaseFont;
    const wall = canvasUrl(blockWall());
    const look = (): { blur: number; dim: number; backdrop: string | false; aspect: number } => ({
      blur: Number(ctx.values.blur),
      dim: Number(ctx.values.dim),
      backdrop: ctx.values.picture ? wall : false,
      aspect: ASPECTS[String(ctx.values.aspect)] ?? 9 / 16,
    });
    const mini = await startMiniGame(ctx, {
      orientation: 'portrait',
      portrait: look(),
      picture: wall,
      loader: { studio: { title: 'Artube Press', background: wall, caption: (p) => `${Math.round(p * 100)}%`, minMs: 1200 } },
    });
    const frame = mini.game.portrait as PortraitFrame;
    ctx.expose('portrait', frame);

    // The game's title at the top of the play area: laid out for portrait only.
    const top = SmartContainer.canvas({ portrait: [1080, 1500] }, { viewport: mini.view.area, valign: 'top' });
    const title = label('display', 'ARTUBE PRESS', { fontSize: 110 });
    title.anchor.set(0.5, 0);
    top.pinChildAt(title, { valign: 'top', offsetY: 120 });
    mini.stage.app.stage.addChild(top);

    const report = (): void => {
      const { mode, column: c } = frame.layout;
      ctx.log(`${mode}${frame.turned ? ', prompt up' : ''}: column ${c.width}×${c.height} at ${c.x}, ${c.y} in a ${innerWidth}×${innerHeight} window`);
    };
    const off = frame.onChange(report);
    report();
    if (ctx.values.turn) frame.previewTurn(true);
    ctx.onControl((name, value) => {
      if (name === 'turn') frame.previewTurn(Boolean(value));
      else frame.update(look());
    });
    return () => {
      off();
      if (!top.destroyed) top.destroy({ children: true });
      mini.destroy();
    };
  },
});
