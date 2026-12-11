import { Container, Graphics, Sprite, Texture, type Text } from 'pixi.js';
import { SdfAtlas, SilkText } from 'pixi-silk/text';
import { prebakeGlyphs } from '@artubeplate/core/silk';
import { drawBackdrop, label, typography } from '@artubeplate/core/ui';
import { story } from '../../story';

const SETS: Record<string, string> = {
  'Digits and money': '0123456789 .,:-+×%€$£¥',
  'Latin': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 .,:;!?-+×%€$£¥',
  'Latin and Cyrillic': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ абвгдежзийклмнопрстуфхцчшщъыьэюя 0123456789',
  'Arabic (whole words)': 'إجمالي الربح ربح كبير لفات مجانية اضغط للمتابعة ٠١٢٣٤٥٦٧٨٩',
};

/** The set as lines of at most `per` characters, so the sample fits a narrow stage. */
const lines = (text: string, per: number): string => {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    for (let i = 0; i < word.length; i += per) {
      const piece = word.slice(i, i + per);
      if (line && line.length + piece.length + 1 > per) {
        out.push(line);
        line = '';
      }
      line = line ? `${line} ${piece}` : piece;
    }
  }
  if (line) out.push(line);
  return out.join('\n');
};

export default story({
  id: 'fonts/sdf-atlas-bake',
  order: 3,
  group: 'Fonts',
  title: 'The SDF atlas: baking glyphs',
  summary: 'pixi-silk text bakes each glyph once, the first time it is drawn. See the atlas fill, measure the cost, and pay it under the loader instead of in front of the player.',
  source: 'docs/FONTS.md',
  controls: {
    set: { type: 'select', value: 'Latin', options: Object.keys(SETS), label: 'Characters' },
    weight: { type: 'select', value: '800', options: ['600', '800', '900'], label: 'Weight' },
    prebake: { type: 'action', label: 'Pre-bake (as under the loader)' },
    show: { type: 'action', label: 'Show the text' },
    clear: { type: 'action', label: 'Start over: clear the atlas' },
  },
  docs: `
## What it shows

Every piece of pixi-silk text (\`SilkText\`, \`drawText\`, so the Silk HUD and the canvas menu too)
takes its glyphs from one texture: \`SdfAtlas.shared\`. The picture at the top is that texture.

A glyph is not in it until some text needs it. The first time it does, the glyph is drawn on a 2D
canvas at 48 px, turned into a distance field, and written into the atlas. That is **the bake**.
It costs CPU time, once per glyph and font. After it the glyph is free at any size.

Try it:

1. Press **Show the text**. The log says how long the text took to build, and how many glyphs
   were baked for it. This is what a player gets when a scene shows new text for the first time.
2. Press **Start over**, then **Pre-bake**, then **Show the text**. The same text now builds in
   a fraction of the time, because its glyphs were already there.

The bar under the atlas is the main-thread time of the last button, against one frame at 60 Hz
(the white mark). The bake of a whole alphabet is longer than one frame on a phone. One new digit
is not.

## When the kit bakes

| Text | Bakes |
| --- | --- |
| The Silk HUD | In the first frame of the bar's fade-in, after the loader has gone. The bar paints nothing while it is hidden. A character it has not shown yet (a digit that was not in the balance) bakes when it first appears. |
| The canvas menu | When a page is first opened. |
| Your own \`SilkText\` and \`drawText\` | When first drawn. A counter or a title that appears mid round bakes mid round. |

Measured in headless Chromium on a desktop: 76 Latin glyphs in one weight take 15 to 27 ms, and
about 100 ms with the CPU slowed four times (a mid-range phone). 21 digits and signs: 5 ms and
19 ms.

## Pre-bake under the loader

\`prebakeGlyphs\` bakes a set of characters into the atlas and adds nothing to the stage:

\`\`\`ts
import { prebakeGlyphs } from '@artubeplate/core/silk';
import { ensureFonts, typography } from '@artubeplate/core/ui';

// in mountView, before ctx.loader.done()
await ensureFonts(['800 1em Montserrat', '900 1em Montserrat']);   // the font first, always

// your own canvas text
const family = typography().fontFamily;
prebakeGlyphs('0123456789.,:-+×%€$£ ABCDEFGHIJKLMNOPQRSTUVWXYZ', [
  { fontFamily: family, fontWeight: 800 },
  { fontFamily: family, fontWeight: 900 },
]);
\`\`\`

The bar needs no call: the kit paints it while it is still hidden under the loader, so its
glyphs are in the atlas before it shows.

Two rules:

- **The same family string and weight.** A glyph is stored under the CSS font it was drawn with.
  \`'Montserrat'\` and \`'Montserrat, sans-serif'\` are two fonts to the atlas. Pass the exact
  string your texts use.
- **The font is loaded first.** Glyphs baked before the web font arrived are baked in the
  fallback. When the font arrives pixi-silk bakes everything again: you pay twice and the text
  changes shape in front of the player.

## Arabic and other joined scripts

Latin, Cyrillic, Greek and CJK bake one glyph per character, so an alphabet covers every word.
Arabic letters join, so the atlas bakes each **run of joined letters** as one glyph. Pre-bake the
actual words you will show, not the alphabet. Pick **Arabic (whole words)** above: the atlas holds
words, not letters.

## Reading the atlas

\`\`\`ts
import { SdfAtlas } from 'pixi-silk/text';

SdfAtlas.shared.dimensions;   // [1024, 256] at start; the height doubles as it fills, up to 4096
SdfAtlas.shared.usage;        // 0..1, how full the largest size is
SdfAtlas.shared.version;      // +1 each time the atlas starts over
SdfAtlas.shared.size;         // 48: the font size glyphs are baked at
\`\`\`

At 4096 high and full, the atlas forgets everything and starts over: \`version\` goes up and every
text on screen bakes again in one frame. Count your glyphs:

| Set | Fills |
| --- | --- |
| 76 Latin glyphs, one weight | 11.5% |
| Latin and Cyrillic (126 characters), three weights | 42% |
| The bar of the mini game at start | 5.6% |

A CJK game with many hundred distinct characters does not fit: use one weight, or baked text
(see [Fonts and text](https://artubeplate.schmooky.dev/#fonts)).

## Gotchas

- The atlas is one byte per texel: 1024 × 256 is 256 KB of GPU memory, 1024 × 4096 is 4 MB.
- Outline, shadow, glow and size bake nothing. They are drawn from the same field.
- When the atlas starts over, \`SilkText\`, the Silk HUD and the menu draw themselves again. A
  \`drawText\` graphic of yours does not: draw it again when \`SdfAtlas.shared.version\` changes.
- When the atlas grows it moves to a new texture. The core runs a guard for its own stage
  (\`guardSilkGlyphs\`). With a Pixi application of your own (\`pixi: false\`) that draws
  \`SilkGraphics\`, call \`guardSilkGlyphs(app)\` from \`@artubeplate/core/silk\`.
- \`SdfAtlas.shared.clear()\` is for this story. A game never needs it.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const atlas = SdfAtlas.shared;
    const family = typography().fontFamily;

    const backdrop = new Graphics();
    const frame = new Graphics();
    const picture = new Sprite();
    const head: Text = label('caption', 'SdfAtlas.shared', { fontSize: 15, fill: 0xbcd0ea });
    const stats: Text = label('body', '', { fontSize: 14 });
    const bar = new Graphics();
    const barNote: Text = label('body', '', { fontSize: 13 });
    const sampleBox = new Container();
    for (const t of [head, stats, barNote]) t.anchor.set(0, 0.5);
    stage.app.stage.addChild(backdrop, frame, picture, head, stats, bar, barNote, sampleBox);

    // The atlas is an R8 buffer texture; a story wants to SEE it, so copy the bytes to a canvas.
    const canvas = document.createElement('canvas');
    const g2d = canvas.getContext('2d')!;
    let texture: Texture | null = null;
    /** Texels with something in them. `usage` moves a row at a time; this moves with every glyph. */
    let ink = 0;
    const paintAtlas = (): void => {
      atlas.flush();
      const [w, h] = atlas.dimensions;
      const bytes = atlas.source.resource as ArrayLike<number>;
      ink = 0;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        texture?.destroy(true);
        texture = null;
      }
      const image = g2d.createImageData(w, h);
      const px = image.data;
      for (let i = 0, n = w * h; i < n; i++) {
        const v = bytes[i] ?? 0;
        if (v) ink++;
        px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255;
        px[i * 4 + 3] = v;
      }
      g2d.putImageData(image, 0, 0);
      if (!texture) {
        texture = Texture.from(canvas);
        picture.texture = texture;
      } else texture.source.update();
      stats.text = `${w} × ${h} texels, ${(atlas.usage * 100).toFixed(1)}% full, version ${atlas.version}, baked at ${atlas.size} px`;
      fit();
    };

    let sample: SilkText | null = null;
    /** Main-thread time of the last button, in ms. */
    let last = 0;
    const fit = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'graphite');
      const pad = 24;
      const [w, h] = atlas.dimensions;
      const boxW = stage.width - pad * 2;
      const boxH = Math.min(stage.height * 0.42, (boxW * h) / w);
      const k = Math.min(boxW / w, boxH / h);
      head.position.set(pad, 22);
      stats.position.set(pad + head.width + 14, 22);
      picture.position.set(pad, 44);
      picture.scale.set(k);
      frame.clear().rect(pad, 44, w * k, h * k).fill({ color: 0x000000, alpha: 0.55 }).stroke({ width: 1, color: 0xffffff, alpha: 0.25 });
      const y = 44 + h * k + 26;
      barNote.position.set(pad, y);
      bar.position.set(pad, y + 18);
      sampleBox.position.set(stage.width / 2, y + 44 + (stage.height - y - 44) / 2);
      if (sample) {
        const room = Math.min((stage.width - pad * 2) / Math.max(1, sample.width / sample.scale.x), (stage.height - y - 64) / Math.max(1, sample.height / sample.scale.y), 1);
        sample.scale.set(room);
      }
    };

    const drawBar = (): void => {
      const full = Math.min(1, last / 100);
      const width = Math.min(520, stage.width - 48);
      bar.clear().roundRect(0, 0, width, 8, 4).fill({ color: 0xffffff, alpha: 0.12 });
      // One frame at 60 Hz is 16.7 ms: the mark. A bar past it is a dropped frame.
      bar.rect((16.7 / 100) * width, -3, 2, 14).fill({ color: 0xffffff, alpha: 0.6 });
      if (full > 0) bar.roundRect(0, 0, Math.max(8, width * full), 8, 4).fill(last > 16.7 ? 0xff7a59 : 0x7ee0a1);
      barNote.text = `The last button took ${last.toFixed(1)} ms of the main thread (the mark is one frame at 60 Hz: 16.7 ms)`;
    };

    const distinct = (text: string): number => new Set(text.replace(/\s/g, '')).size;
    const current = (): { name: string; text: string; weight: string } => {
      const name = String(ctx.values.set);
      return { name, text: SETS[name] ?? SETS.Latin!, weight: String(ctx.values.weight) };
    };
    const took = (ms: number): void => {
      last = ms;
      drawBar();
    };

    const dropSample = (): void => {
      sample?.destroy();
      sample = null;
    };

    const prebake = (): void => {
      const { name, text, weight } = current();
      const before = ink;
      const t0 = performance.now();
      prebakeGlyphs(text, { fontFamily: family, fontWeight: weight });
      const ms = performance.now() - t0;
      paintAtlas();
      took(ms);
      ctx.log(
        ink !== before
          ? `pre-bake "${name}" ${weight}: ${ms.toFixed(1)} ms, glyphs baked (${distinct(text)} distinct characters; atlas ${(atlas.usage * 100).toFixed(1)}% full)`
          : `pre-bake "${name}" ${weight}: ${ms.toFixed(1)} ms, nothing new to bake`,
      );
    };

    const show = (): void => {
      const { name, text, weight } = current();
      dropSample();
      const before = ink;
      const t0 = performance.now();
      sample = new SilkText({
        text: lines(text, 30),
        fontFamily: family,
        fontWeight: weight,
        fontSize: 40,
        fill: 0xffffff,
        align: 'center',
        lineHeight: 52,
        outline: { width: 3, color: 0x07090c },
        anchor: 0.5,
      });
      sample.updateText();
      const ms = performance.now() - t0;
      sampleBox.addChild(sample);
      paintAtlas();
      took(ms);
      ctx.log(
        ink !== before
          ? `show "${name}" ${weight}: ${ms.toFixed(1)} ms, glyphs baked on the spot (${distinct(text)} distinct characters). The player waits for this.`
          : `show "${name}" ${weight}: ${ms.toFixed(1)} ms, every glyph was already in the atlas`,
      );
    };

    // The page's own labels are Pixi Text, so the atlas starts with nothing of this story's in it.
    atlas.clear();
    paintAtlas();
    drawBar();
    const off = stage.onResize(() => {
      fit();
      drawBar();
    });
    ctx.log(`atlas cleared: ${atlas.dimensions.join(' × ')}, 0% full. Press "Show the text" for the cold cost, or "Pre-bake" first.`);

    ctx.onControl((name) => {
      if (name === 'prebake') prebake();
      else if (name === 'show') show();
      else if (name === 'clear') {
        dropSample();
        atlas.clear();
        paintAtlas();
        took(0);
        ctx.log(`atlas cleared (version ${atlas.version})`);
      } else {
        dropSample();
        ctx.log(name === 'weight' ? 'weight changed: a glyph is stored per character AND per font, so another weight bakes again' : 'characters changed: press "Show the text" or "Pre-bake"');
      }
    });
    return () => {
      off();
      dropSample();
      texture?.destroy(true);
    };
  },
});
