// Draw the showcase game's three Artube Hub thumbnails in code.
//
//   node tools/thumbnails/showcase-thumbnails.mjs [out dir]
//   (default: packages/create-artubeplate/template/thumbnails)
//
// The showcase has no art files: its symbols are square blocks with one character, and so are
// its thumbnails. Each is painted on a 2D canvas in Chromium at its own pixel size, in the game's
// colours and its bundled face, with the title set in type:
//   thumbnail-301x180.png and .psd      thumbnail-400x535.png and .psd      thumbnail-56x56.png
// A PSD carries the flattened picture and two layers, "Art" and "Title", so the title can be
// moved or reset without redrawing the blocks.
//
// A game with real art renders its thumbnails from a running build instead: make-thumbnails.mjs.
// Every run ends with check-thumbnails.mjs on the out dir and EXITS WITH 1 when a variant is off.
// Needs Playwright (Chromium) and ImageMagick 7 (`magick`, for the PSDs).

import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportThumbnails } from './check-thumbnails.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMPLATE = join(ROOT, 'packages/create-artubeplate/template');
const out = resolve(process.argv[2] ?? join(TEMPLATE, 'thumbnails'));
const TITLE = 'ARTUBE PRESS';

// The game's own face (SIL OFL), from the template's dependency.
const font = readFileSync(join(TEMPLATE, 'node_modules/@fontsource-variable/stack-sans-notch/files/stack-sans-notch-latin-wght-normal.woff2')).toString('base64');

// The colours and the symbols of the template's src/theme.ts. Keep the two in step by hand.
const INK = { ground: '#0c0e09', bed: '#13160e', rule: '#2b3020', paper: '#f3f6e8', lime: '#dcfa43', olive: '#2e3b00', fuchsia: '#ff3ea5', low: '#191c14' };
const SYMBOLS = {
  H1: { glyph: '&', block: '#ff5a36', ink: INK.ground, size: 0.66, weight: 700 },
  H2: { glyph: '§', block: '#ffb224', ink: INK.ground, size: 0.66, weight: 700 },
  H3: { glyph: '¶', block: '#3ddc84', ink: INK.ground, size: 0.66, weight: 700 },
  H4: { glyph: '#', block: INK.paper, ink: INK.ground, size: 0.66, weight: 700 },
  L1: { glyph: 'R', block: INK.low, ink: '#ff9d85', edge: true, size: 0.5, weight: 500 },
  L2: { glyph: 'N', block: INK.low, ink: '#ffd27a', edge: true, size: 0.5, weight: 500 },
  L3: { glyph: 'E', block: INK.low, ink: '#8fe8b6', edge: true, size: 0.5, weight: 500 },
  L4: { glyph: 'T', block: INK.low, ink: '#e9ecdf', edge: true, size: 0.5, weight: 500 },
  W: { glyph: '*', block: INK.lime, ink: INK.olive, size: 1.3, weight: 700 },
  S: { glyph: '!', block: INK.fuchsia, ink: INK.ground, size: 0.7, weight: 700 },
};

// What stands on each thumbnail, in its own pixels. A block is [symbol, x, y, side, framed?].
// The fuchsia Scatter is on each once, and small: it is the accent, not a ground.
const grid = (rows, x, y, side, gap) => rows.flatMap((row, r) => row.map((id, c) => [id.replace('+', ''), x + c * (side + gap), y + r * (side + gap), side, id.endsWith('+')]));
const SIZES = [
  {
    name: 'thumbnail-301x180',
    w: 301,
    h: 180,
    psd: true,
    // The name in two lines on the left, as the game sets it in its wide layout; a strip of reels on the right.
    title: { x: 15, y: 19, width: 156, gap: 9 },
    rule: { gap: 9, w: 40, h: 6 },
    trail: { x: 15, y: 143, w: 156, h: 22, gap: 3 },
    blocks: grid([['H1', 'L4'], ['W', 'H2+'], ['H3', 'S']], 187, 15, 48, 3),
  },
  {
    name: 'thumbnail-400x535',
    w: 400,
    h: 535,
    psd: true,
    title: { x: 22, y: 24, width: 356, gap: 14 },
    rule: { gap: 13, w: 64, h: 8 },
    blocks: grid([['H1', 'L4', 'H2', 'L1'], ['L3', 'W', 'H3+', 'H4'], ['H3', 'L2', 'S', 'H1']], 22, 248, 85, 5),
  },
  {
    name: 'thumbnail-56x56',
    w: 56,
    h: 56,
    psd: false,
    title: { x: 4, y: 26, width: 48, gap: 4 },
    blocks: grid([['H1', 'W', 'S']], 4, 5, 14, 3),
  },
];

/** Runs in the page: paint one layer of one thumbnail and return it as a PNG data URL. */
function paint({ spec, layer, title, INK, SYMBOLS }) {
  const canvas = document.createElement('canvas');
  canvas.width = spec.w;
  canvas.height = spec.h;
  const g = canvas.getContext('2d');
  const FACE = '"Stack Sans Notch Variable"';
  const ink = (m) => ({ left: m.actualBoundingBoxLeft, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, up: m.actualBoundingBoxAscent, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent });

  // The title: one word a line, the longest sized to the width it is given, the ink from x, y.
  // Set as the game's masthead sets it: tight, and without the face's kerning pairs.
  const words = title.split(' ');
  const face = (size) => {
    g.font = `700 ${size}px ${FACE}`;
    g.letterSpacing = `${-size / 60}px`;
    g.fontKerning = 'none';
  };
  face(100);
  const size = (100 * spec.title.width) / Math.max(...words.map((word) => ink(g.measureText(word)).w));
  face(size);
  let foot = spec.title.y;
  const lines = words.map((word) => {
    const m = ink(g.measureText(word));
    const line = { word, x: spec.title.x + m.left, y: foot + m.up };
    foot += m.h + spec.title.gap;
    return line;
  });
  foot -= spec.title.gap;

  if (layer !== 'title') {
    g.fillStyle = INK.ground;
    g.fillRect(0, 0, spec.w, spec.h);
    for (const [id, x, y, side, framed] of spec.blocks) {
      const look = SYMBOLS[id];
      const k = side / 170;
      g.fillStyle = look.block;
      g.fillRect(x, y, side, side);
      g.strokeStyle = look.ink;
      if (look.edge) {
        g.lineWidth = Math.max(1, Math.round(4 * k));
        g.strokeRect(x + g.lineWidth / 2, y + g.lineWidth / 2, side - g.lineWidth, side - g.lineWidth);
      }
      if (framed) {
        const inset = Math.round(13 * k);
        g.lineWidth = Math.max(1, Math.round(5 * k));
        g.strokeRect(x + inset + g.lineWidth / 2, y + inset + g.lineWidth / 2, side - 2 * inset - g.lineWidth, side - 2 * inset - g.lineWidth);
      }
      // The character's own ink in the middle of the block, a size smaller inside a frame.
      g.font = `${look.weight} ${side * look.size * (framed ? 0.8 : 1)}px ${FACE}`;
      g.letterSpacing = '0px';
      g.fontKerning = 'auto';
      const m = ink(g.measureText(look.glyph));
      g.fillStyle = look.ink;
      g.fillText(look.glyph, x + (side - m.w) / 2 + m.left, y + (side - m.h) / 2 + m.up);
    }
    if (spec.rule) {
      // The lime rule under the name, as in the game's wide layout.
      g.fillStyle = INK.lime;
      g.fillRect(spec.title.x, Math.round(foot + spec.rule.gap), spec.rule.w, spec.rule.h);
    }
    if (spec.trail) {
      // The multiplier trail, on its first step.
      const t = spec.trail;
      const steps = ['×1', '×2', '×3', '×5'];
      const w = (t.w - t.gap * (steps.length - 1)) / steps.length;
      steps.forEach((step, i) => {
        const x = Math.round(t.x + i * (w + t.gap));
        g.fillStyle = i === 0 ? INK.lime : INK.bed;
        g.fillRect(x, t.y, Math.round(w), t.h);
        if (i > 0) {
          g.strokeStyle = INK.rule;
          g.lineWidth = 1;
          g.strokeRect(x + 0.5, t.y + 0.5, Math.round(w) - 1, t.h - 1);
        }
        g.font = `700 ${t.h * 0.56}px ${FACE}`;
        const m = ink(g.measureText(step));
        g.fillStyle = i === 0 ? INK.olive : '#8a917a';
        g.fillText(step, x + (Math.round(w) - m.w) / 2 + m.left, t.y + (t.h - m.h) / 2 + m.up);
      });
    }
  }

  if (layer !== 'art') {
    face(size);
    g.fillStyle = INK.paper;
    for (const line of lines) g.fillText(line.word, line.x, line.y);
  }
  return canvas.toDataURL('image/png');
}

mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'thumbs-'));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(`<style>@font-face{font-family:"Stack Sans Notch Variable";font-weight:200 700;src:url(data:font/woff2;base64,${font}) format("woff2")}</style>`);
  // A canvas draws a face that is not loaded yet in the fallback, without a word: load it first.
  const loaded = await page.evaluate(async (glyphs) => {
    const faces = await Promise.all([500, 700].map((weight) => document.fonts.load(`${weight} 40px "Stack Sans Notch Variable"`, glyphs)));
    return faces.every((f) => f.length > 0);
  }, `${TITLE}×12345${Object.values(SYMBOLS).map((s) => s.glyph).join('')}`);
  if (!loaded) throw new Error('the game face did not load: the thumbnails would be set in a fallback');

  const kb = (file) => (statSync(file).size / 1024).toFixed(1);
  for (const spec of SIZES) {
    const layer = async (name, file) => {
      const url = await page.evaluate(paint, { spec, layer: name, title: TITLE, INK, SYMBOLS });
      writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      return file;
    };
    const png = await layer('all', join(out, `${spec.name}.png`));
    if (!spec.psd) {
      console.log(`${spec.name}: png ${kb(png)} KB`);
      continue;
    }
    const art = await layer('art', join(tmp, `${spec.name}-art.png`));
    const title = await layer('title', join(tmp, `${spec.name}-title.png`));
    // PSD: the first image is the flattened picture; the rest become layers, named by label.
    const psd = join(out, `${spec.name}.psd`);
    execFileSync('magick', [png, '(', art, '-set', 'label', 'Art', ')', '(', title, '-set', 'label', 'Title', ')', '-compress', 'Zip', psd]);
    console.log(`${spec.name}: png ${kb(png)} KB, psd ${kb(psd)} KB`);
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}

// The checklist's own numbers, read back from the files.
process.exitCode = reportThumbnails(out);
