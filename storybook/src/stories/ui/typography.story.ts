import { Container, Graphics, type Text } from 'pixi.js';
import { DEFAULT_TYPOGRAPHY, TEXT_ROLES, configureTypography, drawBackdrop, label, typography, type TextRole } from '@artubeplate/core/ui';
import { story } from '../../story';

const ROLES = Object.keys(TEXT_ROLES) as TextRole[];
const SAMPLE: Partial<Record<TextRole, string>> = {
  display: 'Storybook Slot',
  title: 'Free spins',
  heading: 'Sticky wilds',
  body: 'Wilds stay in place for the whole feature.',
  caption: 'Malfunction voids all pays',
  prompt: 'Click to continue',
  badge: '5,000×',
  plaque: 'Bonus',
  lineWin: '€12.50',
  winLabel: 'Total win',
  winAmount: '€248.50',
  bigWin: 'Mega win',
  bigWinAmount: '€1,250.00',
  counter: '7 / 10',
};
const hex = (v: unknown): number => Number.parseInt(String(v).replace('#', ''), 16) || 0;

export default story({
  id: 'ui/typography',
  order: 1,
  group: 'UI',
  title: 'Typography: text roles',
  summary: 'Every piece of text in the canvas is a role (title, body, winAmount…). One configuration sets the font and the colours for all of them.',
  source: 'packages/core/src/ui/typography.ts',
  controls: {
    font: { type: 'select', value: 'Montserrat', options: ['Montserrat', 'Georgia', 'Impact', 'Courier New'], label: 'fontFamily' },
    fill: { type: 'color', value: '#ffffff', label: 'fill' },
    win: { type: 'color', value: '#ffffff', label: 'win (amounts)' },
    outline: { type: 'color', value: '#07090c', label: 'outline' },
    shadow: { type: 'boolean', value: true, label: 'shadow' },
    light: { type: 'boolean', value: false, label: 'Over a light picture' },
  },
  docs: `
## What it is

The kit never asks for a font size. Text in the canvas is created with a **role**, and the role
decides size, weight, case, outline and shadow:

\`\`\`ts
const title = label('title', 'Free spins');
\`\`\`

The stage lists every role at its design size with its name. All of them are white with a dark
outline by default, because a slot's text sits over art you do not control: turn on "Over a
light picture" and it still reads.

\`configureTypography\` changes the font and the colours for **everything created afterwards**:
the kit's own screens (intro, bonus screens, announcers, the win box) and yours.

## How to use it

\`\`\`ts
import { configureTypography, ensureFonts, label, setLabel, textStyle } from '@artubeplate/core/ui';
import '@fontsource/montserrat/800.css';
import '@fontsource/montserrat/900.css';

// once, before any scene is built
configureTypography({ fontFamily: 'Montserrat, system-ui, sans-serif', win: 0xffd23f });
await ensureFonts(['800 1em Montserrat', '900 1em Montserrat']);

const title = label('title', 'Free spins');                    // a Pixi Text, centred on its origin
const note = label('body', 'Three scatters…', { wordWrap: true, wordWrapWidth: 600 });
setLabel(title, 'title', 'Super free spins');                  // change the text (keeps the role's case)

const style = textStyle('winAmount', { fill: 0xffd23f });       // the raw style, for a BitmapText or your own Text
\`\`\`

| Field | Default | |
| --- | --- | --- |
| \`fontFamily\` | Montserrat, then system fonts | One stack for every role. |
| \`fill\` | white | Main text. |
| \`muted\` | 0xd5dae2 | Card bodies, captions. |
| \`win\` | white | Win amounts. |
| \`outline\` | 0x07090c | Its width is a share of the font size, per role. |
| \`shadow\` | black 55 %, blur 10 | \`false\` turns every shadow off. |

## Gotchas

- **Load the font first.** Canvas text is rasterized once: created before the font is in, it is
  measured in the fallback font and comes out cut or mis-sized. \`await ensureFonts([...])\`
  before building any scene.
- A change of configuration does not touch text that already exists. Configure once at boot; for
  a theme switch, rebuild the texts (this story does).
- Sizes are **design units**: put the text in a scene or a \`SmartContainer\` and let the layout
  scale it. Do not set \`fontSize\` to fit a phone.
- Some roles are upper case by design (\`title\`, \`prompt\`, \`bigWin\`…). Use \`setLabel\`, which
  applies the role's case; assigning \`text\` directly skips it.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const sheet = new Container();
    stage.app.stage.addChild(backdrop, sheet);

    let rows: Array<{ name: Text; sample: Text; h: number }> = [];

    const build = (): void => {
      const v = ctx.values;
      configureTypography({
        fontFamily: `${v.font}, system-ui, sans-serif`,
        fill: hex(v.fill),
        win: hex(v.win),
        outline: hex(v.outline),
        shadow: v.shadow ? DEFAULT_TYPOGRAPHY.shadow : false,
      });
      for (const c of sheet.removeChildren()) c.destroy({ children: true });
      // Rows: the role's name (caption) and a sample in that role.
      rows = ROLES.map((role) => {
        const name = label('caption', `${role}, ${TEXT_ROLES[role].size}`, { fill: 0x9fb0c8 });
        const sample = label(role, SAMPLE[role] ?? role);
        name.anchor.set(0, 0.5);
        sample.anchor.set(0, 0.5);
        sheet.addChild(name, sample);
        return { name, sample, h: Math.max(46, sample.height + 14) };
      });
      fit();
      ctx.log(`configureTypography(${JSON.stringify({ fontFamily: typography().fontFamily, fill: typography().fill, win: typography().win })})`);
    };
    const fit = (): void => {
      if (ctx.values.light) backdrop.clear().rect(0, 0, stage.width, stage.height).fill(0xe9d8a6);
      else drawBackdrop(backdrop, stage.width, stage.height, 'graphite');
      if (!rows.length) return;
      // Two columns on a wide screen, one on an upright phone. A column is as wide as its widest sample.
      const half = stage.width >= stage.height ? Math.ceil(rows.length / 2) : rows.length;
      const names = Math.max(...rows.map((r) => r.name.width)) + 40;
      let x = 0;
      for (const col of [rows.slice(0, half), rows.slice(half)]) {
        let y = 0;
        for (const r of col) {
          r.name.position.set(x, y + r.h / 2);
          r.sample.position.set(x + names, y + r.h / 2);
          y += r.h;
        }
        x += names + Math.max(0, ...col.map((r) => r.sample.width)) + 90;
      }
      sheet.scale.set(1);
      const b = sheet.getLocalBounds();
      if (!(b.width > 0)) return;
      const s = Math.min((stage.width * 0.94) / b.width, (stage.height * 0.92) / b.height);
      sheet.scale.set(s);
      sheet.position.set((stage.width - b.width * s) / 2 - b.x * s, (stage.height - b.height * s) / 2 - b.y * s);
    };
    const off = stage.onResize(fit);
    build();
    ctx.onControl((name) => (name === 'light' ? fit() : build()));
    return () => {
      off();
      // The configuration is global to the page: put it back for whatever runs next.
      configureTypography({ ...DEFAULT_TYPOGRAPHY });
    };
  },
});
