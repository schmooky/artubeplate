import type { SilkHudTheme } from '@artubeplate/core/hud';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

const hex = (css: string): number => Number.parseInt(css.replace('#', ''), 16) || 0;

export default story({
  id: 'hud/theme',
  order: 2,
  group: 'HUD',
  title: 'Theme: press, hover, glow, lift',
  summary: 'The feel of the painted bar: how a button squashes, lights up and lifts. Changed live with setTheme.',
  source: 'packages/core/src/hud/silk-hud.ts',
  viewport: 'desktop',
  controls: {
    press: { type: 'number', value: 0.94, min: 0.7, max: 1, step: 0.01, label: 'press (scale)' },
    hover: { type: 'number', value: 0.08, min: 0, max: 0.5, step: 0.02, label: 'hover (white)' },
    spinRate: { type: 'number', value: 0.8, min: 0, max: 3, step: 0.1, label: 'spinRate (turns/s)' },
    glow: { type: 'boolean', value: true, label: 'glow' },
    glowColor: { type: 'color', value: '#ffc529', label: 'glow.color' },
    glowAlpha: { type: 'number', value: 0.35, min: 0, max: 1, step: 0.05, label: 'glow.alpha' },
    lift: { type: 'boolean', value: true, label: 'lift (shadow)' },
    font: { type: 'select', value: 'the DOM’s own', options: ['the DOM’s own', 'Georgia, serif', 'ui-monospace, monospace'], label: 'font' },
    spin: { type: 'action', label: 'Play a round' },
  },
  docs: `
## What it is

The theme is the part of the bar's look that is **not** in the DOM: motion and light. Colours,
sizes and fonts come from the HTML bar's CSS (the \`--ohm-*\` variables); the theme adds what CSS
cannot give a canvas.

| Key | Default | What it does |
| --- | --- | --- |
| \`press\` | \`0.94\` | Scale of a button while it is pressed. \`1\` turns the squash off. |
| \`hover\` | \`0.08\` | White laid over a hovered button, 0..1. |
| \`spinRate\` | \`0.8\` | Turns per second of the spin glyph while a round runs. \`0\` keeps it still. |
| \`glow\` | white, 0.16 | The soft light behind the spin button while it can be pressed. \`null\` for none. |
| \`lift\` | black, 0.35 | The soft shadow under every button with a face. \`null\` for none. |
| \`font\` | the DOM's | Replaces every font family the DOM reports. |
| \`tabularNumbers\` | \`true\` | Digits of equal width, so a counting number does not shake. |
| \`cache\` | \`true\` | Keep painted groups as textures (see The Silk HUD). |

Hover and press the buttons in the bar while you move the controls. Play a round to see
\`spinRate\`.

## How to use it

At boot:

\`\`\`ts
import { createArtubeGame } from '@artubeplate/core';

createArtubeGame({
  config, interpretBook, mountView, phases,
  paint: {
    theme: {
      press: 0.9,
      glow: { color: 0xffc529, alpha: 0.35, blur: 16, spread: 4, breathe: 0.35 },
      lift: null,
    },
  },
});
\`\`\`

Or later, for a bonus that changes the mood:

\`\`\`ts
game.silkHud?.setTheme({ glow: { color: 0x7ee0a1, alpha: 0.4, blur: 18, spread: 6, breathe: 0.5 } });
\`\`\`

## Gotchas

- \`setTheme\` takes a partial theme, but \`glow\` and \`lift\` are replaced whole: pass every field.
- \`glow.breathe\` is the share of the alpha that pulses. Keep it under 0.5 or the button looks
  like it is asking for attention all the time.
- The theme does not recolour the bar. For colours use the HUD's CSS variables, or \`filter\`
  (next story).
`,
  async mount(ctx) {
    const mini = await startMiniGame(ctx);
    const apply = (): void => {
      const v = ctx.values;
      const theme: Partial<SilkHudTheme> = {
        press: Number(v.press),
        hover: Number(v.hover),
        spinRate: Number(v.spinRate),
        glow: v.glow ? { color: hex(String(v.glowColor)), alpha: Number(v.glowAlpha), blur: 16, spread: 4, breathe: 0.35 } : null,
        lift: v.lift ? { color: 0x000000, alpha: 0.35, blur: 6, y: 3 } : null,
      };
      const font = String(v.font);
      mini.game.silkHud?.setTheme(font.startsWith('the DOM') ? theme : { ...theme, font });
    };
    apply();
    ctx.log('theme applied with game.silkHud.setTheme(…)');
    ctx.onControl((name) => {
      if (name === 'spin') return void mini.game.requestSpin();
      apply();
      if (name === 'font' && String(ctx.values.font).startsWith('the DOM')) ctx.log('font: Restart the story to go back to the DOM’s own font (setTheme cannot unset a key)');
    });
    return () => mini.destroy();
  },
});
