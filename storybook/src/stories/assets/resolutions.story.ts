import { Container, Graphics, type Text } from 'pixi.js';
import { textureResolutionFor } from '@artubeplate/core/assets';
import { drawBackdrop, label } from '@artubeplate/core/ui';
import { story } from '../../story';

interface Device {
  width: number;
  height: number;
  dpr: number;
}

const DEVICES: Record<string, Device | null> = {
  'This device': null,
  'Phone 390 × 844 @3x': { width: 390, height: 844, dpr: 3 },
  'Large phone 430 × 932 @3x': { width: 430, height: 932, dpr: 3 },
  'Small phone 360 × 640 @2x': { width: 360, height: 640, dpr: 2 },
  'Tablet 768 × 1024 @2x': { width: 768, height: 1024, dpr: 2 },
  'Laptop 1366 × 768 @1x': { width: 1366, height: 768, dpr: 1 },
  'Retina laptop 1512 × 982 @2x': { width: 1512, height: 982, dpr: 2 },
  'Monitor 1920 × 1080 @1x': { width: 1920, height: 1080, dpr: 1 },
  '4K monitor 3840 × 2160 @1x': { width: 3840, height: 2160, dpr: 1 },
};

const SIZES: Record<string, number[]> = {
  '1 and 0.5 (the kit writes these)': [1, 0.5],
  '1, 0.5 and 0.25': [1, 0.5, 0.25],
  '1 only': [1],
};

const REFERENCES: Record<string, [number, number]> = {
  '2560 × 1440 (default)': [2560, 1440],
  '1920 × 1080': [1920, 1080],
  '3840 × 2160': [3840, 2160],
};

const mb = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
const here = (): Device => ({ width: window.screen?.width || window.innerWidth, height: window.screen?.height || window.innerHeight, dpr: window.devicePixelRatio || 1 });

export default story({
  id: 'assets/resolutions',
  order: 1,
  group: 'Assets',
  title: 'Which texture size a device loads',
  summary: 'The pipeline writes every picture at full size and at half size. loadAssets downloads one of them. This is the rule that picks, with a device to try it on.',
  source: 'packages/core/src/assets/index.ts',
  controls: {
    device: { type: 'select', value: 'Phone 390 × 844 @3x', options: Object.keys(DEVICES), label: 'Device' },
    sizes: { type: 'select', value: '1 and 0.5 (the kit writes these)', options: Object.keys(SIZES), label: 'Sizes in the manifest' },
    reference: { type: 'select', value: '2560 × 1440 (default)', options: Object.keys(REFERENCES), label: 'reference: the screen the @1x art is drawn for' },
    maxDpr: { type: 'number', value: 2, min: 1, max: 3, step: 0.5, label: 'maxDpr' },
    tolerance: { type: 'number', value: 0.8, min: 0.5, max: 1, step: 0.05, label: 'tolerance' },
  },
  docs: `
## What it shows

AssetPack writes every picture twice: \`name-<hash>.webp\` at the size you drew it, and
\`name-<hash>@0.5x.webp\` at half of it (a quarter of the pixels). \`loadAssets\` downloads one of
the two. \`textureResolutionFor\` is the rule that picks, and this story runs it.

The drawing compares three rectangles at the same scale:

- **grey**: the reference screen. The @1x art is drawn to fill it (2560 × 1440 by default).
- **blue**: the device's screen in device pixels, after the renderer's cap (\`maxDpr\`).
- **green**: the art at the size that was picked.

Green must cover blue, or nearly: \`tolerance\` says how much a texture may be stretched before
the next size up is taken. At the default 0.8, art is drawn at most 25% larger than its pixels.

## The rule

\`\`\`
dpr      = min(devicePixelRatio, maxDpr)
need     = min(long side × dpr / reference long side, short side × dpr / reference short side)
pick     = the smallest size ≥ need × tolerance, else the largest there is
\`\`\`

It reads the **screen**, not the window: a window can grow after the load, a screen cannot.

| Device | need | Loads |
| --- | --- | --- |
| Phone 390 × 844 @3x (rendered at 2x) | 0.54 | @0.5x |
| Laptop 1366 × 768 @1x | 0.53 | @0.5x |
| Tablet 768 × 1024 @2x | 0.80 | @1x |
| Monitor 1920 × 1080 @1x | 0.75 | @1x |

A phone downloads less than half the bytes and holds a quarter of the texture memory. A
2560 × 1440 background is 14.1 MB on the GPU at @1x and 3.5 MB at @0.5x.

## How to use it

You do not call it. \`loadAssets\` does:

\`\`\`ts
import assets from 'artubeplate:assets';
import { loadAssets } from '@artubeplate/core/assets';

await loadAssets(assets, { onProgress: (p) => ctx.loader.setProgress?.(0.7 + 0.2 * p) });
\`\`\`

The options of the rule are options of \`loadAssets\` too:

\`\`\`ts
await loadAssets(assets, { reference: [1920, 1080] });   // your @1x art is drawn for 1920 × 1080
await loadAssets(assets, { tolerance: 1 });              // never stretch a texture
await loadAssets(assets, { resolution: 1 });             // always the full size (a debugging aid)
\`\`\`

To see what a device will get:

\`\`\`ts
import { manifestResolutions, textureResolutionFor } from '@artubeplate/core/assets';

const sizes = manifestResolutions(assets);                                     // [0.5, 1]
textureResolutionFor(sizes);                                                   // this device
textureResolutionFor(sizes, { device: { width: 390, height: 844, dpr: 3 } });  // 0.5
\`\`\`

## Gotchas

- Nothing in your layout changes with the size. Pixi reads \`@0.5x\` from the file name and gives
  the texture a resolution of 0.5, so a sprite is as large on the stage as with the full file.
- \`reference\` must match your art. If your backgrounds are 1920 × 1080, say so, or every laptop
  gets half-size textures stretched to 133%.
- Keep \`maxDpr\` equal to the stage's \`maxResolution\` (both default to 2). Otherwise the rule
  picks for a canvas the game does not render.
- The size is picked once, on the first \`loadAssets\` call. Bundles loaded later use the same one.
- A folder tagged \`{fix}\` is written at @1x only: every device downloads the full file.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const drawing = new Graphics();
    const text = new Container();
    stage.app.stage.addChild(backdrop, drawing, text);

    const line = (content: string, x: number, y: number, role: 'caption' | 'body' | 'heading' = 'body', fill?: number): Text => {
      const t = label(role, content, { fontSize: role === 'heading' ? 30 : role === 'caption' ? 15 : 16, ...(fill !== undefined ? { fill } : {}) });
      t.anchor.set(0, 0);
      t.position.set(x, y);
      text.addChild(t);
      return t;
    };

    let last = '';
    const draw = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'midnight');
      for (const c of text.removeChildren()) c.destroy();
      drawing.clear();

      const v = ctx.values;
      const name = String(v.device);
      const device = DEVICES[name] ?? here();
      const sizes = SIZES[String(v.sizes)] ?? [1, 0.5];
      const reference = REFERENCES[String(v.reference)] ?? [2560, 1440];
      const maxDpr = Number(v.maxDpr);
      const tolerance = Number(v.tolerance);

      // The kit's rule. Everything else in this function only explains its answer.
      const pick = textureResolutionFor(sizes, { device, reference, maxDpr, tolerance });

      const dpr = Math.min(Math.max(1, device.dpr), maxDpr);
      const long = Math.max(device.width, device.height) * dpr;
      const short = Math.min(device.width, device.height) * dpr;
      const refLong = Math.max(...reference);
      const refShort = Math.min(...reference);
      const need = Math.min(long / refLong, short / refShort);
      const stretch = need / pick;

      // The three rectangles, long side across, at one scale.
      const pad = 28;
      const narrow = stage.width < 760;
      const boxW = narrow ? stage.width - pad * 2 : stage.width * 0.5 - pad * 1.5;
      const boxH = narrow ? stage.height * 0.36 : stage.height - pad * 2 - 40;
      const span = Math.max(refLong, long);
      const tall = Math.max(refShort, short);
      const k = Math.min(boxW / span, boxH / tall);
      const ox = pad;
      const oy = pad + 34;
      drawing.rect(ox, oy, refLong * k, refShort * k).fill({ color: 0xffffff, alpha: 0.05 }).stroke({ width: 2, color: 0xffffff, alpha: 0.4 });
      drawing.rect(ox, oy, refLong * pick * k, refShort * pick * k).fill({ color: 0x7ee0a1, alpha: 0.22 }).stroke({ width: 3, color: 0x7ee0a1 });
      drawing.rect(ox, oy, long * k, short * k).stroke({ width: 3, color: 0x6cb6ff });
      line(`reference ${refLong} × ${refShort}`, ox, pad, 'caption', 0xffffff);
      line(`art @${pick}x  ${Math.round(refLong * pick)} × ${Math.round(refShort * pick)}`, ox + 8, oy + 6, 'caption', 0x7ee0a1);
      line(`screen ${Math.round(long)} × ${Math.round(short)} px`, ox + 8, oy + Math.max(short, refShort * pick) * k + 8, 'caption', 0x6cb6ff);

      // The numbers.
      const tx = narrow ? pad : stage.width * 0.5 + pad * 0.5;
      let ty = narrow ? oy + tall * k + 24 : pad;
      const row = (content: string, role: 'caption' | 'body' | 'heading' = 'body', fill?: number): void => {
        const t = line(content, tx, ty, role, fill);
        ty += t.height + (role === 'heading' ? 14 : 8);
      };
      row(`loads @${pick}x`, 'heading', 0x7ee0a1);
      row(name === 'This device' ? `this device: ${device.width} × ${device.height} CSS px at ${device.dpr}x` : `${device.width} × ${device.height} CSS px at ${device.dpr}x`);
      row(`rendered at ${dpr}x (maxDpr ${maxDpr}): ${Math.round(long)} × ${Math.round(short)} device px`);
      row(`need = min(${Math.round(long)} / ${refLong}, ${Math.round(short)} / ${refShort}) = ${need.toFixed(2)}`);
      row(`threshold = need × tolerance = ${(need * tolerance).toFixed(2)}`);
      row(`sizes in the manifest: ${[...sizes].sort((a, b) => a - b).join(', ')}`);
      row(stretch > 1.001 ? `the art is stretched to ${(stretch * 100).toFixed(0)}% of its pixels` : `the art is drawn at ${(stretch * 100).toFixed(0)}% of its pixels (sharp)`, 'body', stretch > 1.001 ? 0xffc46b : 0xffffff);
      ty += 10;
      row('ONE FULL-SCREEN BACKGROUND ON THE GPU', 'caption', 0xbcd0ea);
      for (const s of [...sizes].sort((a, b) => b - a)) {
        row(`@${s}x  ${Math.round(refLong * s)} × ${Math.round(refShort * s)}  ${mb(refLong * s * refShort * s * 4)}${s === pick ? '   (this one)' : ''}`, 'body', s === pick ? 0x7ee0a1 : 0xffffff);
      }

      const summary = `${name}: need ${need.toFixed(2)}, threshold ${(need * tolerance).toFixed(2)}, loads @${pick}x`;
      if (summary !== last) ctx.log((last = summary));
    };

    draw();
    const off = stage.onResize(draw);
    ctx.onControl(() => draw());
    return off;
  },
});
