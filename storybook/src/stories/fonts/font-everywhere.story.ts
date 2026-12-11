import { DEFAULT_TYPOGRAPHY, configureTypography, typography } from '@artubeplate/core/ui';
import { startMiniGame, type MiniGame } from '../../lib/mini-game';
import { story } from '../../story';

const stackOf = (family: string): string => `${family}, system-ui, sans-serif`;

export default story({
  id: 'fonts/font-everywhere',
  order: 2,
  group: 'Fonts',
  title: 'Changing the font everywhere',
  summary: 'A game has text in three places: the HUD, the canvas, and the painted bar. One family, set in the right two places, covers all of them.',
  source: 'docs/FONTS.md',
  viewport: 'desktop',
  controls: {
    family: { type: 'select', value: 'Montserrat', options: ['Montserrat', 'Georgia', 'Courier New', 'Impact'], label: 'The family' },
    hud: { type: 'boolean', value: true, label: 'HUD theme: config.spec.theme.type.family' },
    canvas: { type: 'boolean', value: true, label: 'Canvas text: configureTypography' },
    force: { type: 'boolean', value: false, label: 'Painted bar only: paint.theme.font' },
    spin: { type: 'action', label: 'Play a round' },
  },
  docs: `
## What it shows

The mini game above has text in the three places every game on the kit has:

| Where | What draws it | What sets its font |
| --- | --- | --- |
| The bar (balance, bet, win, the menus and dialogs) | open-slot-ui's HTML, laid out by the browser | The HUD theme: \`config.spec.theme.type.family\`. It becomes the CSS variable \`--ohm-font\`. |
| The picture of the bar on the canvas | The Silk HUD, with pixi-silk | Nothing: it takes each text's family from the HTML it mirrors. \`paint.theme.font\` overrides it. |
| Text in the scene (the readout here; in a game the intro, the win box, announcers) | Pixi \`Text\` in typography roles | \`configureTypography({ fontFamily })\` |

Pick a family and turn the switches. With the first two on, every piece of text changes. The story
restarts the game on each change, because all three are boot settings.

The storybook only bundles Montserrat. The other families in the list are system fonts, so they
need no loading; on a machine without one the browser falls back to the next name in the stack.

## How to use it

\`\`\`ts
// main.ts
import '@fontsource/montserrat/600.css';   // the weights the typography roles use
import '@fontsource/montserrat/800.css';
import '@fontsource/montserrat/900.css';
import '@fontsource/montserrat/400.css';   // the bar's labels
import '@fontsource/montserrat/700.css';   // the bar's values
import { createArtubeGame } from '@artubeplate/core';
import { configureTypography, ensureFonts } from '@artubeplate/core/ui';

const FONT = 'Montserrat, system-ui, sans-serif';

configureTypography({ fontFamily: FONT });                // canvas text, before any scene is built

createArtubeGame({
  config: {
    title: 'My game',
    version: '1.0.0',
    spec: { theme: { type: { family: FONT } } },          // the HUD, and with it the painted bar
  },
  mountView: async (host, ctx) => {
    await ensureFonts(['400 1em Montserrat', '600 1em Montserrat', '700 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat']);
    // … build the scene
  },
  // …
});
\`\`\`

The boot error screen and the canvas menu (\`mountSilkMenu\`) read the HUD theme's family too, so
they follow without a setting of their own.

## The third switch, and why it is off

\`paint: { theme: { font } }\` replaces the family of every text **the Silk HUD paints**. The
layout still comes from the HTML bar, which measured its boxes in the HTML font. Turn the HUD
theme off and the third switch on: the painted words no longer fit the boxes they were measured
for. Use it only for a family with the same metrics as the HTML one, or to compare.

## Gotchas

- \`configureTypography\` changes text created **afterwards**. Call it once, at boot.
- The HUD's default family is \`system-ui, sans-serif\`: a different font on every platform. Set
  the theme's family if the bar must look the same everywhere.
- Load every weight you use. The bar uses 400 and 700, the typography roles 600, 700 (\`caption\`),
  800 and 900. A weight that is not loaded is replaced by the nearest one that is.
- \`ensureFonts\` loads the basic Latin file of a split font. For Polish, Czech, Turkish or
  Cyrillic text load the subset by text: \`document.fonts.load('800 1em Montserrat', 'ąęł zł')\`
  (see [Fonts and text](https://artubeplate.schmooky.dev/#fonts)).
- A family name with a space needs quotes inside the string: \`'"Noto Sans", sans-serif'\`.
`,
  async mount(ctx) {
    let mini: MiniGame | null = null;
    let token = 0;

    const start = async (): Promise<void> => {
      const mine = ++token;
      mini?.destroy();
      mini = null;
      const v = ctx.values;
      const stack = stackOf(String(v.family));
      configureTypography({ fontFamily: v.canvas ? stack : DEFAULT_TYPOGRAPHY.fontFamily });
      const made = await startMiniGame(ctx, {
        ...(v.hud ? { config: { spec: { theme: { type: { family: stack } } } } } : {}),
        ...(v.force ? { paint: { theme: { font: stack } } } : {}),
      });
      if (mine !== token) return made.destroy();
      mini = made;
      const bar = made.hudHost.querySelector<HTMLElement>('#BalanceValue');
      ctx.log(
        [
          `HUD (CSS): ${bar ? getComputedStyle(bar).fontFamily : 'no bar'}`,
          `painted bar: ${made.game.silkHud?.theme.font ?? 'the HTML’s own'}`,
          `canvas roles: ${typography().fontFamily}`,
        ].join('  |  '),
      );
    };
    await start();

    ctx.onControl((name) => {
      if (name === 'spin') return void mini?.game.requestSpin();
      void start().catch((e) => ctx.log(`restart failed: ${e instanceof Error ? e.message : String(e)}`));
    });
    return () => {
      token++;
      mini?.destroy();
      // The configuration is global to the page: put it back for whatever runs next.
      configureTypography({ ...DEFAULT_TYPOGRAPHY });
    };
  },
});
