import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { gsap } from 'gsap';
import { LINE_STYLE, LineShow, SilhouetteMask, type LineCell } from '@artubeplate/core/fx';
import { drawBackdrop, drawPanel } from '@artubeplate/core/ui';
import { gemCanvas, type GemShape } from '../../lib/demo-art';
import { story } from '../../story';

const REELS = 5;
const ROWS = 3;
const CELL = 180;
const ART: ReadonlyArray<readonly [GemShape, string]> = [
  ['ring', '#2ec4ff'],
  ['star', '#ffd23f'],
  ['heart', '#ff4fa3'],
  ['hex', '#7cf04a'],
  ['ring', '#b07cff'],
];
/** Three pay lines of a 5×3 slot, as rows per reel. */
const LINES: number[][] = [
  [1, 1, 1, 1, 1],
  [0, 1, 2, 1, 0],
  [2, 2, 1, 0, 0],
];
const cellsOf = (rows: number[]): LineCell[] => rows.map((row, reel) => ({ reel, row }));

export default story({
  id: 'effects/line-show',
  order: 3,
  group: 'Effects',
  title: 'Win lines',
  summary: 'LineShow draws a line slot’s wins: every line at once, then a snake racing each one. SilhouetteMask keeps the line behind symbols that have holes.',
  source: 'packages/core/src/fx/line-show.ts',
  controls: {
    overview: { type: 'action', label: 'overview(lines)' },
    run: { type: 'action', label: 'run(line): the snake, line after line' },
    clear: { type: 'action', label: 'clear()' },
    trail: { type: 'boolean', value: true, label: 'run: leave a trail' },
    mask: { type: 'boolean', value: true, label: 'SilhouetteMask: hide the line behind the symbols' },
    width: { type: 'number', value: LINE_STYLE.width, min: 4, max: 30, step: 1, label: 'style.width' },
    speed: { type: 'number', value: 1, min: 0.2, max: 3, step: 0.1, label: 'speed (turbo < 1)' },
  },
  docs: `
## What it is

How a line slot shows what won, in two beats:

1. **\`overview(lines)\`**: every winning line at once, as bold lines **under** the symbols, while
   each winning symbol is "woken" left to right (\`onCell\`). This is what plays right after the
   reels stop.
2. **\`run(cells)\`**: the idle cycle. A snake (thick head, thin tail) races one line from its
   first cell to its last; \`onCell\` fires as the head reaches each symbol, and the promise
   resolves at the last one. With \`trail\`, a thin line stays behind it.

The lines draw in a layer **under** the symbols. The two ring symbols here have a hole through
them: turn the mask off and the line shows through the hole. \`SilhouetteMask\` cuts the line
with each covered symbol's outline, holes filled, and follows the symbol while it pulses.

## How to use it

\`\`\`ts
import { LineShow, SilhouetteMask } from '@artubeplate/core/fx';

const mask = new SilhouetteMask({
  renderer: stage.app.renderer, ticker: stage.app.ticker,
  layer: linesLayer,                        // what the mask cuts
  space: board,                             // the mask lives in the board's units
  area: { x: -40, y: -40, width: 980, height: 620 },      // the grid plus room for a pulse
});
const lines = new LineShow({
  layer: linesLayer,
  cell: 180,
  center: ({ reel, row }) => ({ x: reel * 180 + 90, y: row * 180 + 90 }),
  onCells: (cells) => cells.forEach((c) => mask.cover(\`\${c.reel},\${c.row}\`, sprites[c.reel][c.row])),
});

lines.overview(wins.map((w) => w.cells), { speed: ctx.turbo.speed, onCell: (c) => pulse(c) });
await ctx.turbo.delay(900);
lines.clear();                              // one flat fade for all of them
for (const win of wins) {
  await lines.run(win.cells, { trail: true, onCell: (c) => pulse(c) });
  await ctx.turbo.delay(600);
  lines.clear();
}
mask.clear();                               // after the lines' fade
\`\`\`

\`style\` changes the look: \`{ width: ${LINE_STYLE.width}, color: 0xffffff, snake: { head: ${LINE_STYLE.snake.head}, tail: ${LINE_STYLE.snake.tail}, length: ${LINE_STYLE.snake.length}, speed: ${LINE_STYLE.snake.speed} } }\`
(units of the layer; the snake's length is in cells, its speed in units per second).

## Gotchas

- \`cover\` takes a **Sprite** with a texture: the mask reads the art's alpha once and caches the
  silhouette per texture. A Spine symbol needs a sprite stand-in of its outline.
- The mask costs one render texture the size of \`area\`. Call \`mask.clear()\` when the lines are
  gone so it is freed; \`cover\` brings it back.
- Fades go through one filter on purpose: fading a group of strokes by alpha makes every
  crossing and join show brighter. Do not tween the layer's \`alpha\` yourself; use \`clear(ms)\`.
- \`overview\` returns nothing and its lines stay until \`clear\`. Only \`run\` returns a promise.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const board = new Container();
    const plate = new Graphics();
    drawPanel(plate, -30, -30, REELS * CELL + 60, ROWS * CELL + 60, 'box');
    const linesLayer = new Container();
    const symbols = new Container();
    board.addChild(plate, linesLayer, symbols);
    stage.app.stage.addChild(backdrop, board);

    const textures = ART.map(([shape, color]) => Texture.from(gemCanvas(shape, color)));
    const sprites: Sprite[][] = [];
    for (let reel = 0; reel < REELS; reel++) {
      sprites.push([]);
      for (let row = 0; row < ROWS; row++) {
        const sprite = new Sprite(textures[(reel * 2 + row * 3) % textures.length]!);
        sprite.anchor.set(0.5);
        sprite.width = sprite.height = CELL * 0.86;
        sprite.position.set(reel * CELL + CELL / 2, row * CELL + CELL / 2);
        symbols.addChild(sprite);
        sprites[reel]!.push(sprite);
      }
    }
    const base = sprites[0]![0]!.scale.x;

    const fit = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'graphite');
      const w = REELS * CELL + 60;
      const h = ROWS * CELL + 60;
      const s = Math.min((stage.width * 0.92) / w, (stage.height * 0.9) / h);
      board.scale.set(s);
      board.position.set((stage.width - (w - 60) * s) / 2, (stage.height - (h - 60) * s) / 2);
    };
    const off = stage.onResize(fit);
    fit();

    const mask = new SilhouetteMask({
      renderer: stage.app.renderer,
      ticker: stage.app.ticker,
      layer: linesLayer,
      space: board,
      area: { x: -40, y: -40, width: REELS * CELL + 80, height: ROWS * CELL + 80 },
    });
    let lines: LineShow | null = null;
    const build = (): void => {
      lines?.destroy();
      lines = new LineShow({
        layer: linesLayer,
        cell: CELL,
        center: ({ reel, row }) => ({ x: reel * CELL + CELL / 2, y: row * CELL + CELL / 2 }),
        style: { width: Number(ctx.values.width) },
        onCells: (cells) => {
          if (!ctx.values.mask) return;
          for (const c of cells) mask.cover(`${c.reel},${c.row}`, sprites[c.reel]![c.row]!);
        },
      });
    };
    build();

    const pulse = (c: LineCell): void => {
      const s = sprites[c.reel]![c.row]!;
      gsap.fromTo(s.scale, { x: base * 1.18, y: base * 1.18 }, { x: base, y: base, duration: 0.45, ease: 'back.out(2)', overwrite: true });
    };
    let token = 0;
    const wait = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
    const clear = (): void => {
      lines?.clear();
      mask.clear();
    };
    ctx.onControl((name) => {
      const speed = 1 / Math.max(0.1, Number(ctx.values.speed));
      if (name === 'width') return build();
      if (name === 'mask' && !ctx.values.mask) return mask.drop();
      if (name === 'clear') {
        token++;
        return clear();
      }
      if (name === 'overview') {
        token++;
        clear();
        lines?.overview(LINES.map(cellsOf), { speed, onCell: pulse });
        return ctx.log(`overview(${LINES.length} lines): they stay until clear()`);
      }
      if (name === 'run') {
        const mine = ++token;
        clear();
        void (async () => {
          for (const [i, rows] of LINES.entries()) {
            if (mine !== token) return;
            const began = performance.now();
            await lines?.run(cellsOf(rows), { speed, trail: !!ctx.values.trail, onCell: pulse });
            if (mine !== token) return;
            ctx.log(`run(line ${i + 1}) resolved after ${Math.round(performance.now() - began)} ms: the head is in the last cell`);
            await wait(700 * speed);
            if (mine !== token) return;
            lines?.clear();
          }
          mask.clear();
        })();
      }
    });
    return () => {
      token++;
      off();
      for (const col of sprites) for (const s of col) gsap.killTweensOf(s.scale);
      lines?.destroy();
      mask.destroy();
      for (const t of textures) t.destroy(true);
    };
  },
});
