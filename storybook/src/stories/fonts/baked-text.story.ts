import { Assets, Container, Graphics, extensions } from 'pixi.js';
import type { SilkBundle, ThemeData } from 'pixi-silk/i18n';
import { Silk, SilkMessage, SilkMessageLayer, loadAtlasPage, silkBundleLoader, type PreparedSet, type SilkTheme } from 'pixi-silk/i18n/pixi';
import { drawBackdrop } from '@artubeplate/core/ui';
import { story } from '../../story';
import themeJson from './baked/theme.json';

// The compiler's output sits in the source tree and is imported as URLs, so the bundler gives
// every file a content-hashed name (the Artube CDN caches by name; see docs/ASSETS.md).
// `no-inline`: without it Vite turns a file under 4 KB into a data: URL, which the .silk loader
// does not recognise.
const BUNDLES = import.meta.glob<string>('./baked/*.silk', { query: '?url&no-inline', import: 'default', eager: true });
const PAGES = import.meta.glob<string>('./baked/atlas/*.{webp,png}', { query: '?url&no-inline', import: 'default', eager: true });

const NAMES = ['big', 'total', 'title', 'left', 'rules', 'prompt'] as const;
type Name = (typeof NAMES)[number];

/** What one locale has on screen. */
interface Shown {
  layer: SilkMessageLayer;
  set: PreparedSet<Name>;
  messages: Map<Name, SilkMessage>;
}

let loaderAdded = false;

export default story({
  id: 'fonts/baked-text',
  order: 4,
  group: 'Fonts',
  title: 'Baked localized text',
  summary: 'Translated text compiled at build time into .silk bundles: no font download, no shaping in the browser, Arabic included. English and Arabic from the same six keys.',
  source: 'docs/FONTS.md',
  controls: {
    locale: { type: 'select', value: 'en', options: ['en', 'ar'], label: 'Locale' },
    count: { type: 'number', value: 5, min: 0, max: 12, step: 1, label: 'Free spins left ({count}, plural)' },
    x: { type: 'number', value: 5000, min: 0, max: 999999, step: 1111, label: 'Max win ({x})' },
    width: { type: 'number', value: 520, min: 220, max: 900, step: 20, label: 'Width of the rules line' },
    gold: { type: 'color', value: '#ffd36b', label: 'Theme: the <gold> style' },
  },
  docs: `
## What it shows

Six messages, in English and in Arabic, drawn from files that \`@pixi-silk/compiler\` made at build
time. The browser downloads **no font** for them and does **no shaping**: the letters, the line
breaks, the right-to-left order and the plural forms are already in the bundle. All six are one
draw call.

- Switch **Locale** to \`ar\`: the text reads right to left and the letters join. No Arabic font is
  loaded in this page.
- Move **Free spins left**: the digits change in place. At 1 the English sentence changes to the
  singular; Arabic has six plural forms and picks the right one.
- Move **Width of the rules line**: the lines break again, without shaping.
- Change the **gold** colour: one style row is rewritten. No glyph moves.

The log names the update tier of every change: \`value-fast\` (digits rewritten in place),
\`value\`, \`variant\` (another plural form), \`layout\`, \`paint\`.

## When to use it

| Use baked text for | Keep using |
| --- | --- |
| Fixed strings of the game in every language: titles, prompts, rules, feature names | \`label()\` / \`SilkText\` for text made at run time |
| Arabic, Hebrew, Thai, Hindi: scripts the browser would need a font and a shaper for | The HUD's own \`messages\` for the bar: it is HTML and has its own translations |
| A brand font in 30 languages without shipping the font files | A formatted money amount (see below) |

It does not replace the HUD's translations. The bar, its menus and its dialogs are open-slot-ui:
they take \`config.messages\`. Baked text is for the words your scene draws.

## The files

\`\`\`
silk.config.json     locales, and the .ttf files to bake from
strings.xlsx         one row per key, one column per locale (and per plural form)
src/i18n/theme.json  the look: family, weight, fill, outline, shadow, tag styles (the game imports it too)
\`\`\`

\`\`\`bash
npm install -D @pixi-silk/compiler sharp      # Node 22.12 or newer; sharp writes WebP pages
npx silk lint    --config silk.config.json --strings strings.xlsx --theme src/i18n/theme.json
npx silk compile --config silk.config.json --strings strings.xlsx --theme src/i18n/theme.json --out src/i18n
\`\`\`

It writes \`en.silk\`, \`ar.silk\`, \`atlas/latin-0.webp\`, \`atlas/arabic-0.webp\` and \`messages.d.ts\`
(the keys and their values, typed). This story's bundle: 4.3 KB and 5.9 KB for the two locales,
35 KB and 29 KB for the two atlas pages (512 × 512 each).

The sheet of this story:

| key | slots | en.one | en.other | ar.* |
| --- | --- | --- | --- | --- |
| \`win.total\` | | | TOTAL WIN | إجمالي الربح |
| \`win.big\` | | | \`<gold>BIG WIN</gold>\` | \`<gold>ربح كبير</gold>\` |
| \`bonus.left\` | \`count:number:plural\` | \`<gold>{count}</gold> free spin left\` | \`<gold>{count}</gold> free spins left\` | six columns: zero, one, two, few, many, other |
| \`rules.line\` | \`x:number(maxDigits=6,tabular)\` | | \`Wins up to <gold>{x}×</gold> the bet. …\` | … |

## Loading it in a game

Put the compiler's output under \`src/\`, not under \`public/\`. Imported as URLs, the files get
content-hashed names from the bundler, which is what the Artube CDN needs. The bundle refers to
its pages by their plain names, so hand \`addBundle\` a function that maps them:

\`\`\`ts
import { Assets, extensions } from 'pixi.js';
import type { ThemeData } from 'pixi-silk/i18n';
import { Silk, SilkMessage, loadAtlasPage, silkBundleLoader } from 'pixi-silk/i18n/pixi';
import theme from './i18n/theme.json';

const bundles = import.meta.glob<string>('./i18n/*.silk', { query: '?url&no-inline', import: 'default', eager: true });
const pages = import.meta.glob<string>('./i18n/atlas/*.{webp,png}', { query: '?url&no-inline', import: 'default', eager: true });

// in mountView, while the loader is up
extensions.add(silkBundleLoader);                                // once
const silk = await Silk.create({ renderer: ctx.stage!.app.renderer });
const wanted = ctx.hud.ui.locale.get();
const locale = \`./i18n/\${wanted}.silk\` in bundles ? wanted : 'en';
const bundle = await Assets.load(bundles[\`./i18n/\${locale}.silk\`]!);
await silk.addBundle(bundle, (_url, page) => loadAtlasPage(pages[\`./i18n/\${page.file}\`]!));

const set = await silk.prepare({
  locale,
  theme: silk.createTheme(theme as unknown as ThemeData),
  defaults: { size: 28, align: 'center' },
  messages: {
    title: { key: 'bonus.title', size: 44 },
    left: { key: 'bonus.left', values: { count: 10 } },
  },
});
const left = new SilkMessage(set.get('left'));
left.set({ count: 9 });                                          // only the digits are rewritten
\`\`\`

\`ctx.hud.ui.locale\` is the language the session asked for (\`?lng=\`), the same one the HUD uses.
Only that locale's bundle and pages are downloaded.

## Money

A number slot bakes digits, separators, a minus and a percent sign: \`0123456789,.-−%+\`. It does
not bake currency signs, and it does not know the session's currency format. For an amount, put
the baked caption next to a \`SilkText\` (or a win box) that shows the string the game already
formats (\`ctx.hud.format(amount)\` in a phase).

## Gotchas

- \`extensions.add(silkBundleLoader)\` before the first \`Assets.load\` of a \`.silk\` file. Nothing
  registers itself.
- Keep \`no-inline\` in the query. Without it Vite turns a file under 4 KB into a \`data:\` URL, and
  the loader only knows a URL that ends in \`.silk\`. A locale with a few strings is that small.
- Baked text needs WebGL2 or WebGPU. Pass the renderer to \`Silk.create\` and it tells you.
- Do not put the atlas pages in \`raw-assets/\`. AssetPack would resize and recompress them, and
  they hold distances, not a picture.
- Family and weight are baked. \`theme.set\` changes paint (fill, outline, shadow, glow) only. A
  new font is a new compile.
- A message's origin is its top left corner. Its size is \`message.layout.width\` and \`.height\`.
- Look at big text closely after the first compile. A font whose outlines overlap (many static
  files cut from a variable font do, this Montserrat included) shows thin seams in the default
  \`msdf\` pages. \`"atlas": { "kind": "sdf", "emSize": 56 }\` in \`silk.config.json\` is what this
  story uses: fewer seams, smaller pages, slightly rounder corners.
- The fonts you bake from need a licence that allows it. This story's bundle is baked from
  Montserrat and Noto Sans Arabic (both SIL Open Font License).
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const column = new Container();
    stage.app.stage.addChild(backdrop, column);

    if (!loaderAdded) {
      extensions.add(silkBundleLoader);
      loaderAdded = true;
    }
    const silk = await Silk.create({ renderer: stage.app.renderer });
    const loaded: SilkBundle[] = [];
    for (const locale of ['en', 'ar']) {
      const url = BUNDLES[`./baked/${locale}.silk`];
      if (!url) throw new Error(`no bundle for "${locale}"`);
      const bundle = await Assets.load<SilkBundle>(url);
      await silk.addBundle(bundle, (_url, page) => {
        const hashed = PAGES[`./baked/${page.file}`];
        if (!hashed) throw new Error(`no atlas page "${page.file}"`);
        return loadAtlasPage(hashed);
      });
      loaded.push(bundle);
      ctx.log(`${locale}.silk: ${bundle.dir === 1 ? 'right to left' : 'left to right'}, pages ${bundle.pages().map((p) => p.file).join(', ')}`);
    }
    const theme: SilkTheme = silk.createTheme(themeJson as unknown as ThemeData);
    const stats = silk.stats();
    ctx.log(`in use: ${stats.bundles} bundles, ${stats.pages} atlas pages, ${(stats.atlasBytes / 1024).toFixed(0)} KB of GPU memory for the pages`);

    // One set of messages per locale, made the first time the locale is picked and kept: a game
    // has one locale per session, so it never takes messages down in the middle of play.
    const shown = new Map<string, Shown>();
    let current: Shown | null = null;
    let token = 0;

    const place = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'violet');
      if (!current) return;
      let y = 0;
      const gap: Record<Name, number> = { big: 6, total: 34, title: 10, left: 34, rules: 34, prompt: 0 };
      for (const name of NAMES) {
        const m = current.messages.get(name);
        if (!m) continue;
        m.position.set(-m.layout.width / 2, y);
        y += m.layout.height + gap[name];
      }
      const k = Math.min(1, (stage.width - 40) / 900, (stage.height - 40) / Math.max(1, y));
      column.scale.set(k);
      column.position.set(stage.width / 2, (stage.height - y * k) / 2);
    };

    /** The controls' values, written into the messages on screen. */
    const apply = (): void => {
      if (!current) return;
      current.messages.get('left')?.set({ count: Number(ctx.values.count) });
      const rules = current.messages.get('rules');
      if (rules) {
        rules.set({ x: Number(ctx.values.x) });
        rules.maxWidth = Number(ctx.values.width);
      }
    };

    const build = async (): Promise<void> => {
      const mine = ++token;
      const locale = String(ctx.values.locale);
      let entry = shown.get(locale);
      if (!entry) {
        const set = await silk.prepare<Name>({
          locale,
          fallbackLocale: 'en',
          theme,
          defaults: { size: 30, align: 'center' },
          messages: {
            big: { key: 'win.big', size: 84 },
            total: { key: 'win.total', size: 26 },
            title: { key: 'bonus.title', size: 52 },
            left: { key: 'bonus.left', size: 30, values: { count: Number(ctx.values.count) } },
            rules: { key: 'rules.line', size: 24, maxWidth: Number(ctx.values.width), values: { x: Number(ctx.values.x) } },
            prompt: { key: 'prompt.continue', size: 22 },
          },
        });
        // A layer draws every message it holds in one call.
        const layer = new SilkMessageLayer();
        const messages = new Map<Name, SilkMessage>();
        for (const name of NAMES) {
          const m = new SilkMessage(set.get(name));
          messages.set(name, m);
          layer.addChild(m);
        }
        column.addChild(layer);
        entry = { layer, set, messages };
        shown.set(locale, entry);
      }
      if (mine !== token) return;
      for (const other of shown.values()) other.layer.visible = other === entry;
      current = entry;
      apply();
      place();
      // The layer counts its draws when it has drawn once.
      stage.app.render();
      ctx.log(`locale "${locale}": ${NAMES.length} messages, ${[...entry.messages.values()].reduce((n, m) => n + m.instanceCount, 0)} glyph instances, ${entry.layer.drawCount} draw call(s)`);
    };

    const offUpdate = silk.on('update', (e) => ctx.log(`update: ${e.tier}${e.key ? ` (${e.key})` : ''} in ${e.ms.toFixed(2)} ms`));
    await build();
    const offResize = stage.onResize(place);

    ctx.onControl((name, value) => {
      if (name === 'locale') void build().catch((e) => ctx.log(`could not prepare: ${e instanceof Error ? e.message : String(e)}`));
      else if (name === 'gold') theme.set('gold', { fill: String(value) });
      else apply();
      place();
    });

    return () => {
      token++;
      offUpdate();
      offResize();
      for (const entry of shown.values()) {
        entry.layer.destroy({ children: true });
        entry.set.release();
      }
      for (const bundle of loaded) silk.releaseBundle(bundle);
    };
  },
});
