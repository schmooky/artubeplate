import { Container, Graphics } from 'pixi.js';
import { BigWinBanner, WinBox, drawBackdrop, lineWinLabel } from '@artubeplate/core/ui';
import { story } from '../../story';

const money = (n: number): string => `€${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default story({
  id: 'ui/win-box',
  order: 3,
  group: 'UI',
  title: 'Win box, line-win label, banner',
  summary: 'The three small pieces that show money in the canvas: a box that counts up, the amount over a winning line, and a two-line banner.',
  source: 'packages/core/src/ui/components.ts',
  controls: {
    amount: { type: 'number', value: 12.5, min: 0, max: 100000, step: 0.5, label: 'amount' },
    show: { type: 'action', label: 'box.show(amount)' },
    more: { type: 'action', label: 'box.countTo(amount × 2): a free-spins total' },
    hide: { type: 'action', label: 'box.hide()' },
    caption: { type: 'text', value: 'Win', label: 'caption' },
    panel: { type: 'boolean', value: true, label: 'panel' },
    speed: { type: 'number', value: 1, min: 0.1, max: 2, step: 0.1, label: 'speed (turbo < 1)' },
    banner: { type: 'action', label: 'banner.show("Free spins", "10 spins")' },
    pill: { type: 'boolean', value: true, label: 'lineWinLabel: pill' },
  },
  docs: `
## What they are

| | |
| --- | --- |
| \`WinBox\` | The round's win: a big outlined amount that pops in and **counts up**. Optional caption and dark panel. |
| \`lineWinLabel(text)\` | The amount over one winning line or cluster. A plain container, no animation of its own. |
| \`BigWinBanner\` | Two lines of big type over a soft dark oval ("FREE SPINS" / "10 SPINS"). For tiered big wins use the announcers. |

All three are **centred on their origin** and animate an inner body, never their own scale or
position. So a layout can pin and scale them freely.

## How to use them

\`\`\`ts
import { BigWinBanner, WinBox, lineWinLabel } from '@artubeplate/core/ui';

const box = new WinBox({ caption: 'Win', format: (v) => ctx.hud.format(v), panel: true });
area.pinChildAt(box, { valign: 'bottom', offsetY: -90 });

// in the Present phase
await box.show(round.win, { speed: ctx.turbo.speed });            // pops in, counts from 0
await box.countTo(runningTotal, { duration: 0.5 });               // keeps counting (free spins)
await box.hide();

const tag = lineWinLabel(ctx.hud.format(line.win), { pill: true });
tag.position.copyFrom(centreOfLine);
board.addChild(tag);                                              // destroy it when the line show moves on

const banner = new BigWinBanner();
banner.show('Free spins', '10 spins', ctx.turbo.speed);           // no promise: it stays until hide()
await ctx.turbo.delay(1400);
await banner.hide();
\`\`\`

| \`WinBox\` option | Default | |
| --- | --- | --- |
| \`caption\` | none | Small line over the amount. \`setCaption()\` changes it. |
| \`format\` | 2 decimals | Pass the HUD's formatter: it knows the currency. |
| \`panel\` | none | \`true\` for the \`box\` panel, or a panel style. |
| \`minWidth\` | 340 | With a panel: it does not shrink under this. |

\`show(value, { from, duration, speed })\`: \`duration\` is the count's length (default 0.8 s).

## Gotchas

- **Never format money yourself.** A social-mode session shows coins, another currency has no
  decimals: \`ctx.hud.format\` knows, \`toFixed(2)\` does not.
- The box counts with an ease, so the amounts it passes through are not real values. That is
  fine on screen; never read \`box.amount\` back as the win.
- In turbo, pass \`speed\`; on a slam-stop call \`box.countTo(final, { duration: 0 })\` so the
  final amount is on screen at once.
- The panel grows with the amount and never shrinks during a count, so it does not jitter. A
  new, smaller win after a huge one keeps the wide panel until \`setCaption\` or a new box.
- \`BigWinBanner.show\` returns nothing. Hold it with \`ctx.turbo.delay\`, which a slam shortens.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const root = new Container();
    stage.app.stage.addChild(backdrop, root);

    let box: WinBox | null = null;
    let tag: Container | null = null;
    const banner = new BigWinBanner();
    root.addChild(banner);

    const build = (): void => {
      box?.destroy({ children: true });
      box = new WinBox({ format: money, ...(ctx.values.caption ? { caption: String(ctx.values.caption) } : {}), ...(ctx.values.panel ? { panel: true } : {}) });
      root.addChild(box);
      tag?.destroy({ children: true });
      tag = lineWinLabel(money(Number(ctx.values.amount) / 5), { pill: !!ctx.values.pill });
      root.addChild(tag);
      place();
    };
    const place = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'emerald');
      // Design units of a 1280×720 frame, fitted: what a SmartContainer does in a game.
      const s = Math.min(stage.width / 1280, stage.height / 720, 1.2);
      root.scale.set(s);
      root.position.set(stage.width / 2, stage.height / 2);
      box?.position.set(0, 190);
      tag?.position.set(0, -230);
      banner.position.set(0, -40);
      banner.scale.set(0.8);
    };
    const off = stage.onResize(place);
    build();

    const speed = (): number => Number(ctx.values.speed);
    const show = async (): Promise<void> => {
      const began = performance.now();
      await box!.show(Number(ctx.values.amount), { speed: speed() });
      ctx.log(`box.show(${ctx.values.amount}) resolved after ${Math.round(performance.now() - began)} ms: the count is done`);
    };
    void show();
    ctx.onControl((name) => {
      if (name === 'show') return void show();
      if (name === 'more') return void box!.countTo(Number(ctx.values.amount) * 2, { duration: 0.6, speed: speed() }).then(() => ctx.log(`countTo resolved: box.amount is ${box!.amount}`));
      if (name === 'hide') return void box!.hide(speed()).then(() => ctx.log('box.hide() resolved'));
      if (name === 'banner') {
        banner.show('Free spins', '10 spins', speed());
        window.setTimeout(() => !banner.destroyed && void banner.hide(speed()), 1600);
        return;
      }
      if (name === 'speed') return;
      build();
      if (name !== 'pill') void show();
    });
    return () => {
      off();
      root.destroy({ children: true });
    };
  },
});
