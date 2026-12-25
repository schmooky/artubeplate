import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/700.css';
import '@fontsource-variable/geist';
import { SmartViewport } from '@artubeplate/core/scenes';
import { compileTheme, formatThemeIssues, type StudioTheme } from '@artubeplate/core/theme';
import { AnnouncerStage, tieredBigWin } from '@artubeplate/core/ui';
import { money } from '../../lib/announce';
import { startMiniGame, type MiniGame } from '../../lib/mini-game';
import { demoSlides, introDemo, type IntroDemo } from '../../lib/scenes';
import { story } from '../../story';

const FAMILIES = ['none (the kit`s own)', 'Montserrat', 'Geist Variable', 'Georgia'];

export default story({
  id: 'start/studio-theme',
  order: 4,
  group: 'Start here',
  title: 'The studio theme',
  summary: 'One theme file for the bar, the menu, the intro and the announcers. The controls are the file, compiled in this page on every change.',
  source: 'packages/core/src/theme/compile.ts',
  viewport: 'desktop',
  controls: {
    show: { type: 'select', value: 'the bar', options: ['the bar', 'the menu', 'an intro card', 'an announcer'], label: 'show' },
    colors: { type: 'boolean', value: true, label: 'color (off: the kit`s own)' },
    ground: { type: 'color', value: '#0c0e09', label: 'color.ground' },
    surface: { type: 'color', value: '#13160e', label: 'color.surface' },
    line: { type: 'color', value: '#2b3020', label: 'color.line' },
    text: { type: 'color', value: '#f3f6e8', label: 'color.text' },
    muted: { type: 'color', value: '#8a917a', label: 'color.muted' },
    accent: { type: 'color', value: '#dcfa43', label: 'color.accent' },
    onAccent: { type: 'color', value: '#2e3b00', label: 'color.onAccent' },
    feature: { type: 'color', value: '#ff3ea5', label: 'color.feature' },
    onFeature: { type: 'color', value: '#0c0e09', label: 'color.onFeature' },
    danger: { type: 'color', value: '#ff5a36', label: 'color.danger' },
    family: { type: 'select', value: FAMILIES[0]!, options: FAMILIES, label: 'font.family' },
    display: { type: 'number', value: 700, min: 100, max: 900, step: 100, label: 'font.weights.display' },
    radius: { type: 'number', value: 0, min: 0, max: 24, step: 1, label: 'shape.radius' },
    stroke: { type: 'number', value: 2, min: 0, max: 8, step: 1, label: 'shape.stroke' },
    press: { type: 'number', value: 0.94, min: 0.7, max: 1, step: 0.01, label: 'motion.press' },
    hover: { type: 'number', value: 0.08, min: 0, max: 0.5, step: 0.02, label: 'motion.hover' },
    menuOpen: { type: 'number', value: 240, min: 0, max: 1200, step: 20, label: 'motion.menuOpen' },
    replay: { type: 'action', label: 'Show it again' },
  },
  docs: `
## What it is

A studio sets its look in one file, \`artubeplate.theme.json\`, next to \`vite.config.ts\`. The
Vite plugin compiles it and the game passes the result to \`createArtubeGame\`:

\`\`\`json
{
  "color": { "accent": "#dcfa43", "onAccent": "#2e3b00" },
  "font": { "family": "Montserrat", "package": "@fontsource/montserrat" }
}
\`\`\`

\`\`\`ts
import theme from 'artubeplate:theme';

createArtubeGame({ config, theme, interpretBook, mountView, phases });
\`\`\`

The controls here are the keys of that file. Each change compiles the file again in this page
with \`compileTheme\` and starts the game with the result. The log shows the file and what the
checks say about it.

## What follows the theme

| Part | Takes |
| --- | --- |
| The bar | Colours, corner radius, font, press and hover |
| The menu | Colours, dividers, corner radius, font, weights, how fast it opens |
| The intro (\`plate\`) | Accent, card colours, corner radius, stroke, font |
| Announcers | Font, the display weight, the shade behind |
| Loading screens | Ground, accent, text colour, font |

Anything the game sets itself wins, key by key: \`config.spec.theme\`, \`paint.theme\`, a menu
theme, an intro theme, the \`font\` option.

## The checks

Pick a grey text on a grey surface and read the log: the compiler measures the contrast of text
on its surface and warns under 4.5 (3 for large text and marks). With the Vite plugin and the
CLI it also checks the font files: that they exist, hold the weights the theme asks for and
hold the glyphs it lists. A browser cannot read font files, so this page skips those.

The full table of keys is in docs/THEME.md.
`,
  async mount(ctx) {
    let mini: MiniGame | null = null;
    let demo: IntroDemo | null = null;
    let announcer: AnnouncerStage | null = null;
    let offResize: (() => void) | null = null;
    let token = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const fileOf = (): StudioTheme => {
      const v = ctx.values;
      const family = String(v.family);
      return {
        ...(v.colors
          ? {
              color: {
                ground: String(v.ground),
                surface: String(v.surface),
                line: String(v.line),
                text: String(v.text),
                muted: String(v.muted),
                accent: String(v.accent),
                onAccent: String(v.onAccent),
                feature: String(v.feature),
                onFeature: String(v.onFeature),
                danger: String(v.danger),
              },
            }
          : {}),
        ...(family.startsWith('none') ? {} : { font: { family, weights: { body: 400, strong: 700, display: Number(v.display) } } }),
        shape: { radius: Number(v.radius), stroke: Number(v.stroke) },
        motion: { press: Number(v.press), hover: Number(v.hover), menuOpen: Number(v.menuOpen) },
      };
    };

    const clearOverlay = (): void => {
      demo?.destroy();
      demo = null;
      offResize?.();
      offResize = null;
      if (announcer && !announcer.destroyed) announcer.destroy({ children: true });
      announcer = null;
      if (mini?.game.silkMenu?.isOpen.value) mini.game.silkMenu.close();
    };

    /** Put the chosen part over the running game. */
    const show = (): void => {
      if (!mini) return;
      clearOverlay();
      const stage = mini.stage;
      const what = String(ctx.values.show);
      if (what === 'the menu') mini.game.silkMenu?.open();
      if (what === 'an intro card') {
        demo = introDemo(stage, () => {});
        // the director puts itself under everything: here it goes over the running game
        stage.app.stage.addChild(demo.director.root);
        void demo.play({ cards: demoSlides(3), title: 'Storybook Slot', entrance: 'rise' }).catch((err: unknown) => ctx.log(`intro: ${String(err)}`));
      }
      if (what === 'an announcer') {
        const viewport = new SmartViewport(() => ({ x: 0, y: 0, width: stage.width, height: stage.height }));
        const made = (announcer = new AnnouncerStage({ viewport }));
        stage.app.stage.addChild(made);
        offResize = stage.onResize(() => viewport.refresh());
        void made.announce(tieredBigWin({ amount: 2500, x: 250, format: money }));
      }
    };

    /** Compile the controls as a theme file and start the game with the result. */
    const build = async (): Promise<void> => {
      const mine = ++token;
      const file = fileOf();
      const { theme, issues } = compileTheme(file);
      ctx.log(`artubeplate.theme.json: ${JSON.stringify(file)}`);
      for (const line of formatThemeIssues(issues)) ctx.log(line);
      if (!issues.length) ctx.log('no issues');
      clearOverlay();
      mini?.destroy();
      mini = null;
      const made = await startMiniGame(ctx, { theme, modes: 'all', backdrop: 'graphite' });
      if (mine !== token) return void made.destroy();
      mini = made;
      show();
    };

    await build();
    ctx.onControl((name) => {
      if (name === 'show' || name === 'replay') return show();
      // a colour picker fires on every move of the pointer: one build after it rests
      clearTimeout(timer);
      timer = setTimeout(() => void build(), 250);
    });
    return () => {
      token++;
      clearTimeout(timer);
      clearOverlay();
      mini?.destroy();
    };
  },
});
