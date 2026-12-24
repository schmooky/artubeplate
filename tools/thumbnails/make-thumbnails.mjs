// Render the Artube Hub thumbnails from a running build of the game.
//
//   node tools/thumbnails/make-thumbnails.mjs <game url> <out dir>
//   (e.g. a `npm run build:demo` served locally: http://127.0.0.1:5343/)
//
// Artube wants three variants, with the game's title on each (TRC, "Game Thumbnail Assets" and
// "Game Title on Thumbnail"):
//   301×180, JPEG ≤ 50 KB, and its PSD      400×535, JPEG ≤ 100 KB, and its PSD      56×56, PNG
// The two large ones are rendered at 4× / 2× in the matching orientation with the HUD hidden.
// Their PSD carries three layers (the title on its own, the art under it, and the flattened
// image) so a designer can swap the art and keep the title. The 56×56 icon is the middle of the
// game's art, rendered square without the logo, with the title set over it in type that still
// reads at that size (the logo itself would be a pixel high).
//
// The icon alone, from art you already have (no running game needed):
//   node tools/thumbnails/make-thumbnails.mjs --icon-from <image> --title "<Game Title>" <out dir>
//   [--icon-crop WxH+X+Y]   the square of the image to use (ImageMagick geometry; default: the
//                           middle quarter). The title covers the lower half, so aim high.
//
// Every run ends with check-thumbnails.mjs on the out dir: the tool EXITS WITH 1 when a variant
// is missing, has the wrong pixel size or format, or is over its limit.
// Needs Playwright (Chromium) and ImageMagick 7 (`magick`).

import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { reportThumbnails, THUMBNAILS } from './check-thumbnails.mjs';

// Flags first, then <game url> <out dir> (or only <out dir> with --icon-from).
const flags = {};
const positional = [];
for (let i = 2; i < process.argv.length; i += 1) {
  const a = process.argv[i];
  if (a.startsWith('--')) flags[a.slice(2)] = process.argv[(i += 1)];
  else positional.push(a);
}
const iconOnly = !!flags['icon-from'];
const [url = 'http://127.0.0.1:5343/', outArg = 'thumbnails'] = iconOnly ? [undefined, positional[0]] : positional;
const out = resolve(outArg);
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'thumbs-'));

// The sizes and limits are the checklist's (check-thumbnails.mjs); here, how each is rendered.
const spec = (name) => THUMBNAILS.find((t) => t.name === name);
const SIZES = [
  { ...spec('thumbnail-301x180'), scale: 4 },
  { ...spec('thumbnail-400x535'), scale: 2 },
].map((s) => ({ ...s, w: s.width, h: s.height }));
const ICON = { ...spec('thumbnail-56x56'), scale: 10 };

/**
 * The 56×56 icon: `art` (an image without the title) cut to a square and scaled down, with the
 * title over a dark band at its foot. The type is set by the browser, a word or more per line,
 * at the largest size at which every line fits the icon's width.
 */
async function makeIcon({ art, title, crop }) {
  const px = ICON.width;
  const square = join(tmp, 'icon-art.png');
  // The middle quarter of the art by default: at 56 px a whole board is noise, a few symbols read.
  const cut = crop ? ['-crop', crop, '+repage'] : ['-gravity', 'center', '-crop', '1:1', '+repage', '-gravity', 'center', '-crop', '25%x25%+0+0', '+repage'];
  execFileSync('magick', [art, ...cut, '-filter', 'Lanczos', '-resize', `${px}x${px}!`, '-colorspace', 'sRGB', '-strip', square]);
  // A browser of its own, with no GL flags: after the game's WebGL pages the software renderer
  // of the first one can refuse to capture a new page, and type needs none of it.
  const plain = await chromium.launch();
  try {
    const context = await plain.newContext({ viewport: { width: px, height: px }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.setContent(
      `<body style="margin:0;width:${px}px;height:${px}px;overflow:hidden;background:#000">
        <img src="data:image/png;base64,${readFileSync(square).toString('base64')}" style="position:absolute;left:0;top:0;width:${px}px;height:${px}px">
        <div id="t" style="position:absolute;left:0;right:0;bottom:0;padding:2px 0 3px;background:rgba(8,10,14,0.84);color:#fff;text-align:center;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-weight:800;line-height:1.02;white-space:nowrap"></div>
      </body>`,
    );
    const fit = await page.evaluate(
      ({ title, px }) => {
        const band = document.getElementById('t');
        const words = title.trim().toUpperCase().split(/\s+/);
        const ctx = document.createElement('canvas').getContext('2d');
        const family = getComputedStyle(band).fontFamily;
        const room = px - 3;
        for (let size = 12; size >= 5; size -= 0.5) {
          ctx.font = `800 ${size}px ${family}`;
          if (words.some((w) => ctx.measureText(w).width > room)) continue;
          const lines = [];
          for (const w of words) {
            const last = lines[lines.length - 1];
            if (last && ctx.measureText(`${last} ${w}`).width <= room) lines[lines.length - 1] = `${last} ${w}`;
            else lines.push(w);
          }
          // The band keeps to the lower half, so the art still shows.
          if (lines.length * size * 1.02 + 5 > px * 0.55) continue;
          band.style.fontSize = `${size}px`;
          band.replaceChildren(...lines.map((l) => Object.assign(document.createElement('div'), { textContent: l })));
          return { size, lines };
        }
        return null;
      },
      { title, px },
    );
    if (!fit) throw new Error(`the title "${title}" does not fit a ${px}×${px} icon at a readable size: make this one by hand`);
    const file = join(out, `${ICON.name}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: px, height: px } });
    console.log(`${ICON.name}: "${fit.lines.join(' / ')}" at ${fit.size}px`);
    return file;
  } finally {
    await plain.close();
  }
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
try {
  if (iconOnly) {
    if (!flags.title) throw new Error('--icon-from needs --title "<Game Title>"');
    await makeIcon({ art: resolve(flags['icon-from']), title: flags.title, crop: flags['icon-crop'] });
  }
  for (const s of iconOnly ? [] : [...SIZES, { ...ICON, w: ICON.width, h: ICON.height, icon: true }]) {
    const context = await browser.newContext({ viewport: { width: s.w * s.scale, height: s.h * s.scale }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      window.__PIXI_APP_INIT__ = (app) => (window.__APP__ = app);
    });
    const page = await context.newPage();
    await page.goto(new URL('?intro=0', url).href);
    await page.waitForFunction(() => window.__GAME__?.inspect?.().phase === 'idle' && window.__APP__, null, { timeout: 60_000 });
    // No HUD on a thumbnail; let the play area take the whole frame.
    await page.evaluate(() => {
      const hud = document.getElementById('hud');
      if (hud) hud.style.display = 'none';
      window.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(1500);

    const layer = (mode) =>
      page.evaluate((m) => {
        const app = window.__APP__;
        const find = (c) => (c.label === 'logo' ? c : (c.children ?? []).map(find).find(Boolean));
        const logo = find(app.stage);
        const path = new Set();
        for (let p = logo; p; p = p.parent) path.add(p);
        const walk = (c) => {
          for (const k of c.children ?? []) {
            if (m === 'all') k.visible = k.__thumbVisible ?? k.visible;
            else {
              k.__thumbVisible ??= k.visible;
              if (m === 'title') k.visible = path.has(k) || isInside(k);
              if (m === 'art') k.visible = k === logo ? false : k.__thumbVisible;
            }
            walk(k);
          }
        };
        const isInside = (k) => {
          for (let p = k; p; p = p.parent) if (p === logo) return true;
          return false;
        };
        walk(app.stage);
        app.renderer.background.alpha = m === 'title' ? 0 : 1;
        document.body.style.background = m === 'title' ? 'transparent' : '';
        document.documentElement.style.background = m === 'title' ? 'transparent' : '';
      }, mode);

    const shot = async (mode, file) => {
      await layer(mode);
      await page.waitForTimeout(300);
      await page.screenshot({ path: file, omitBackground: mode === 'title' });
    };
    const full = join(tmp, `${s.name}-full.png`);
    const art = join(tmp, `${s.name}-art.png`);
    const title = join(tmp, `${s.name}-title.png`);
    if (s.icon) {
      // The icon: the art alone, square; the title is set in type over it (makeIcon).
      const name = flags.title ?? (await page.title());
      await shot('art', art);
      await layer('all');
      await context.close();
      await makeIcon({ art, title: name, crop: flags['icon-crop'] });
      continue;
    }
    await shot('all', full);
    await shot('art', art);
    await shot('title', title);
    await shot('all', full);
    await context.close();

    const size = `${s.w}x${s.h}!`;
    const small = (f) => {
      const o = f.replace('.png', `-${s.w}.png`);
      execFileSync('magick', [f, '-filter', 'Lanczos', '-resize', size, '-colorspace', 'sRGB', o]);
      return o;
    };
    const [fullS, artS, titleS] = [small(full), small(art), small(title)];
    const jpg = join(out, `${s.name}.jpg`);
    execFileSync('magick', [fullS, '-strip', '-sampling-factor', '4:2:0', '-define', `jpeg:extent=${s.maxKB - 2}kb`, jpg]);
    // PSD: the first image is the flattened composite; the rest become layers, named by label.
    const psd = join(out, `${s.name}.psd`);
    execFileSync('magick', [fullS, '(', artS, '-set', 'label', 'Art', ')', '(', titleS, '-set', 'label', 'Title', ')', '-compress', 'Zip', psd]);
    const kb = (f) => Math.round(statSync(f).size / 102.4) / 10;
    console.log(`${s.name}: jpg ${kb(jpg)} KB (limit ${s.maxKB}), psd ${kb(psd)} KB`);
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}

// The checklist's own numbers, read back from the files: a wrong pixel size, a wrong format, a
// file over its limit or a missing variant fails the run.
process.exitCode = reportThumbnails(out);
