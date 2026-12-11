import { BitmapText, Container, Graphics, type Text } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { SilkText, drawText, measureText } from 'pixi-silk/text';
import { drawBackdrop, label, textStyle, typography } from '@artubeplate/core/ui';
import { story } from '../../story';

const SIZE = 34;
const WEIGHT = '800';
const money = (n: number): string => `€${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Row {
  box: Container;
  /** The sample, scaled by the zoom control. */
  sample: Container;
  /** A tick at the sample's right edge: it shakes when the digits have different widths. */
  tick: Graphics;
  set(text: string): void;
  width(): number;
}

export default story({
  id: 'fonts/techniques',
  order: 1,
  group: 'Fonts',
  title: 'Text techniques side by side',
  summary: 'The same line four ways: a Pixi Text in a typography role, a SilkText, drawText inside a SilkGraphics, and a BitmapText. Zoom them and let the number count.',
  source: 'docs/FONTS.md',
  controls: {
    caption: { type: 'text', value: 'Total win', label: 'The words' },
    zoom: { type: 'number', value: 1, min: 0.5, max: 3, step: 0.25, label: 'Scale of the samples' },
    count: { type: 'boolean', value: true, label: 'Count the number' },
    tabular: { type: 'boolean', value: true, label: 'tabularNumbers (the two Silk rows)' },
  },
  docs: `
## What it shows

One line of text, drawn with each technique a game on the kit can use. All four use the same
web font (Montserrat 800, loaded before the story mounts).

| Row | What it is | A change of text | Scaled up |
| --- | --- | --- | --- |
| \`label('winAmount', …)\` | Pixi \`Text\` in a typography role | The whole string is drawn on a 2D canvas again and uploaded as a texture. | Soft: it is a picture at one size. |
| \`new SilkText({ … })\` | pixi-silk, glyphs from the shared SDF atlas | New glyph instances. No canvas, no upload (unless a glyph is new). | Sharp at any scale. |
| \`drawText(g, …)\` | The same glyphs, as shapes inside a \`SilkGraphics\` | The graphic is redrawn. Text and panel are one draw call. | Sharp at any scale. |
| \`new BitmapText({ … })\` | Pixi's glyph atlas, made at run time from the web font | New quads. Cheap. | Soft past the size the atlas was drawn at. |

Set **Scale of the samples** to 3: the two Silk rows keep their edge, the other two blur.

Turn **Count the number** on and watch the green tick at the end of each row. Montserrat's digits
have different widths, so the tick of the Pixi \`Text\` and the \`BitmapText\` rows shakes. The Silk
rows give every digit the width of the widest one (\`tabularNumbers\`): the tick stands still. Turn
**tabularNumbers** off to see them shake too.

## When to use which

- **A typography role** (\`label\`): titles, prompts, announcements, the win box. Outline and
  shadow come with the role. Text that changes a few times a round.
- **\`SilkText\`**: a number that counts every frame, text that is scaled or zoomed, any script
  other than Latin, text that must look the same on the HUD and in the scene.
- **\`drawText\`**: a label that belongs to a shape (a pill, a button, a meter). It costs no draw
  call of its own. The Silk HUD and the canvas menu draw all their text this way.
- **\`BitmapText\`**: many small numbers at once (a value on every symbol of a board).

## The code

\`\`\`ts
import { BitmapText } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { SilkText, drawText } from 'pixi-silk/text';
import { ensureFonts, label, typography } from '@artubeplate/core/ui';

await ensureFonts(['800 1em Montserrat']);          // before any of them is made

// 1. Pixi Text in a role
const win = label('winAmount', '€1,234.56');

// 2. SilkText
const silk = new SilkText({
  text: '€1,234.56',
  fontFamily: typography().fontFamily,
  fontSize: 34,
  fontWeight: 800,
  fill: 0xffffff,
  tabularNumbers: true,
  outline: { width: 3, color: 0x07090c },
  shadow: { color: 0x000000, alpha: 0.55, blur: 6, offsetY: 3 },
});

// 3. drawText: text and panel in one SilkGraphics
const pill = new SilkGraphics();
pill.roundRect(0, 0, 320, 64, 32).fill({ color: 0x08090c, alpha: 0.8 });
drawText(pill, '€1,234.56', 160, 32, { fontFamily: typography().fontFamily, fontSize: 34, fontWeight: 800, anchor: 0.5, tabularNumbers: true }).fill(0xffffff);

// 4. BitmapText: Pixi builds the glyph atlas from the web font on first use
const bitmap = new BitmapText({ text: '€1,234.56', style: { fontFamily: 'Montserrat', fontSize: 34, fontWeight: '800', fill: 0xffffff } });
\`\`\`

## Gotchas

- \`SilkText\` and \`drawText\` come from \`pixi-silk/text\`, not from \`pixi-silk\`.
- A \`drawText\` outline is a stroke with \`alignment: 'outside'\`, then a second \`drawText\` filled
  on top. An inside stroke eats the letters.
- A role's size is in design units. Scale the container the text sits in, not the font size.
- \`tabularNumbers\` does nothing for a Pixi \`Text\` or a \`BitmapText\`: there is no such switch
  there. For a counting number in those, use a font whose digits share one width.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const rows = new Container();
    stage.app.stage.addChild(backdrop, rows);
    const family = typography().fontFamily;
    let built: Row[] = [];
    let amount = 1234.56;

    const makeRow = (title: string, note: string, sample: Container, set: (text: string) => void, width: () => number): Row => {
      const box = new Container();
      const name: Text = label('caption', title, { fontSize: 15, fill: 0xbcd0ea });
      const sub: Text = label('body', note, { fontSize: 13 });
      name.anchor.set(0, 0.5);
      sub.anchor.set(0, 0.5);
      name.position.set(0, -12);
      sub.position.set(0, 10);
      const tick = new Graphics().rect(0, -22, 3, 44).fill(0x7ee0a1);
      sample.position.set(330, 0);
      box.addChild(name, sub, sample, tick);
      rows.addChild(box);
      return { box, sample, tick, set, width };
    };

    const build = (): void => {
      for (const c of rows.removeChildren()) c.destroy({ children: true });
      const tabular = !!ctx.values.tabular;

      // 1. A Pixi Text in a typography role (the role's size is overridden to match the others).
      const role = label('winAmount', '', { fontSize: SIZE });
      role.anchor.set(0, 0.5);

      // 2. A SilkText: the role's look, said in SilkText's own options.
      const silk = new SilkText({
        text: '',
        fontFamily: family,
        fontSize: SIZE,
        fontWeight: WEIGHT,
        fill: typography().win,
        letterSpacing: 1.5,
        tabularNumbers: tabular,
        outline: { width: 3, color: typography().outline },
        shadow: { color: 0x000000, alpha: 0.55, blur: 6, offsetY: 3 },
        anchor: { x: 0, y: 0.5 },
      });

      // 3. drawText: the glyphs are shapes of the same SilkGraphics as the pill behind them.
      const pill = new SilkGraphics();
      const style = { fontFamily: family, fontSize: SIZE, fontWeight: WEIGHT, tabularNumbers: tabular, letterSpacing: 1.5 };
      let pillWidth = 0;
      const drawPill = (text: string): void => {
        const m = measureText(text, style);
        pillWidth = m.width + 44;
        pill.clear();
        pill.roundRect(0, -30, pillWidth, 60, 30).fill({ color: 0x08090c, alpha: 0.78 }).stroke({ width: 2, color: 0xffffff, alpha: 0.22, alignment: 'inside' });
        drawText(pill, text, 22, 0, { ...style, anchor: [0, 0.5] }).fill(0xffffff);
      };

      // 4. A BitmapText: Pixi makes the glyph atlas from the web font the first time it is used.
      const bitmap = new BitmapText({ text: '', style: { ...textStyle('winAmount', { fontSize: SIZE }), dropShadow: false } });
      bitmap.anchor.set(0, 0.5);

      built = [
        makeRow("label('winAmount', …)", 'Pixi Text in a role', role, (t) => void (role.text = t), () => role.width),
        makeRow('new SilkText({ … })', 'pixi-silk SDF glyphs', silk, (t) => void (silk.text = t), () => silk.width),
        makeRow('drawText(g, …)', 'glyphs inside a SilkGraphics', pill, drawPill, () => pillWidth),
        makeRow('new BitmapText({ … })', 'Pixi glyph atlas', bitmap, (t) => void (bitmap.text = t), () => bitmap.width),
      ];
      write();
      fit();
    };

    const write = (): void => {
      const text = `${String(ctx.values.caption)} ${money(amount)}`.trim();
      for (const r of built) {
        r.set(text);
        r.tick.x = r.sample.x + r.width() * r.sample.scale.x + 6;
      }
    };

    const fit = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'midnight');
      const zoom = Number(ctx.values.zoom) || 1;
      const rowH = stage.height / (built.length + 0.4);
      // Narrow viewports (a phone upright) shrink the whole sheet; the zoom control still applies.
      const k = Math.min(1, stage.width / 900);
      rows.scale.set(k);
      built.forEach((r, i) => {
        r.box.position.set(28, (rowH * (i + 0.7)) / k);
        r.sample.scale.set(zoom);
        r.tick.scale.y = zoom;
      });
      write();
    };

    const tick = (t: { deltaMS: number }): void => {
      if (!ctx.values.count) return;
      amount += t.deltaMS * 0.37;
      if (amount > 99999) amount = 0;
      write();
    };
    stage.app.ticker.add(tick);
    const off = stage.onResize(fit);
    build();
    ctx.log('four samples built after ensureFonts: Pixi Text, SilkText, drawText, BitmapText');

    ctx.onControl((name, value) => {
      if (name === 'zoom') {
        fit();
        ctx.log(`scale ${value}: Text and BitmapText are pictures at one size, the Silk rows are distance fields`);
      } else if (name === 'count') {
        ctx.log(value ? 'counting: the Pixi Text is drawn and uploaded again on every change; SilkText only moves glyph instances' : 'stopped');
      } else {
        build();
        if (name === 'tabular') ctx.log(`tabularNumbers ${value ? 'on: every digit takes the widest digit’s width' : 'off: the Silk rows shake like the other two'}`);
      }
    });
    return () => {
      stage.app.ticker.remove(tick);
      off();
    };
  },
});
