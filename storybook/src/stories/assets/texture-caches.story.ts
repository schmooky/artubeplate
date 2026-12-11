import { BlurFilter, Container, Graphics, Rectangle, Sprite, Texture, type Text } from 'pixi.js';
import { createRenderStats } from 'pixi-silk/ui/island';
import { drawBackdrop, drawPanel, label } from '@artubeplate/core/ui';
import { GEMS, gemCanvas } from '../../lib/demo-art';
import { story } from '../../story';

const W = 150;
const H = 190;
/** Room around a piece for its blurred glow. */
const GLOW = 28;

interface Plaque {
  root: Container;
  amount: Text;
  col: number;
  row: number;
  phase: number;
}

const MODES = ['live', 'cacheAsTexture', 'one baked picture'] as const;
type Mode = (typeof MODES)[number];

export default story({
  id: 'assets/texture-caches',
  order: 2,
  group: 'Assets',
  title: 'Texture caches and bakes',
  summary: 'The same board drawn three ways: live every frame, each piece kept as a texture, and the whole board baked into one picture. Count the draw calls.',
  source: 'docs/ASSETS.md',
  controls: {
    mode: { type: 'select', value: 'live', options: [...MODES], label: 'How the board is drawn' },
    count: { type: 'number', value: 24, min: 4, max: 60, step: 4, label: 'Pieces' },
    filters: { type: 'boolean', value: true, label: 'A blurred glow behind each piece (a filter)' },
    animate: { type: 'boolean', value: true, label: 'Move the pieces' },
    change: { type: 'action', label: 'Change one piece’s number' },
  },
  docs: `
## What it shows

A board of pieces. Each piece is a panel, a blurred glow, a picture and a number: four things to
draw, and the glow is a filter, which is a render pass of its own. The box in the corner counts
**draw calls per frame** and the **CPU time of one render**.

| Mode | What is drawn each frame | Good for |
| --- | --- | --- |
| \`live\` | Every panel, glow, picture and number, and every filter pass. | Things that change every frame. |
| \`cacheAsTexture\` | One sprite per piece. The piece is drawn into a texture once. | Things that move, fade or scale but rarely change inside: plaques, buttons, a symbol with a frame, a popup. |
| \`one baked picture\` | One sprite for the whole board. | A picture that never changes while it is shown: a blurred backdrop, a finished screen behind a dialog. |

Switch the mode and read the box. With the filters on, \`live\` costs several draw calls per
piece. Cached, the count no longer depends on what is inside a piece. Baked, it is one.

Then press **Change one piece's number**:

- \`live\`: it just changes.
- \`cacheAsTexture\`: the piece must be drawn into its texture again. \`updateCacheTexture()\`
  does it. Forget the call and the old number stays on screen.
- \`one baked picture\`: the whole board is baked again. That is the price of one sprite.

## The code

\`\`\`ts
// 1. Keep a container as a texture. Pixi draws it once, then draws a sprite.
// stage is ctx.stage from mountView; piece is any Container of yours.
piece.cacheAsTexture({ resolution: stage.resolution, antialias: false });

piece.x += 4;                    // free: the sprite moves
amount.text = '€25.00';
piece.updateCacheTexture();      // the inside changed: draw it into the texture again

piece.cacheAsTexture(false);     // back to live
\`\`\`

\`\`\`ts
// 2. Bake once and show a sprite. The original can be destroyed.
import { Rectangle, Sprite } from 'pixi.js';

const texture = stage.app.renderer.generateTexture({
  target: board,
  frame: new Rectangle(0, 0, width, height),
  resolution: stage.resolution,
});
const picture = new Sprite(texture);
// later
picture.destroy();
texture.destroy(true);           // a baked texture is yours to free
\`\`\`

Pass \`resolution: stage.resolution\`. Without it the texture is made at 1x and looks soft on a
phone. The stage's resolution is the device's pixel ratio, capped at 2.

## Where the kit already does this

| Where | What is kept | Option |
| --- | --- | --- |
| The Silk HUD | Each painted group of the bar, as a texture at the stage's resolution. An idle bar is a few sprites. | \`paint: { theme: { cache } }\`, default on |
| \`BonusIntroScene\`, \`TotalWinScene\` (the prompt screens) | The scene behind it, blurred and greyed, baked once. The blur does not run per frame. | \`backdrop\` |
| \`freezeGame\` (the canvas menu) | The whole game as one picture; the live layers stop rendering. | \`blur\`, \`softResolution\` |
| \`StickerBakery\` | A symbol with its ink line and border, one texture per symbol and look. | see docs/SCENES.md |
| \`director.snapshot()\` | The screen as a texture, for transitions. | |

## Gotchas

- A cache costs memory: width × height × resolution² × 4 bytes. A 300 × 200 piece at 2x is about
  1 MB. Sixty of them is 58 MB. Cache what is expensive to draw, not everything.
- A cached container that changes every frame is slower than a live one: it is drawn into the
  texture and then drawn again as a sprite.
- Filters are the best reason to cache. A blur behind a static panel runs every frame until you
  cache or bake it.
- A cache is as large as the container's bounds. A blur or a shadow spreads past them and is cut
  square. Give the container room first: \`piece.boundsArea = new Rectangle(x, y, w, h)\`.
- Each cached piece is its own texture, so pieces still batch only up to the renderer's texture
  limit per draw call. Many small pictures that never change belong in one spritesheet
  (a \`{tps}\` folder), not in sixty caches.
- After a lost WebGL context a baked texture is empty. \`freezeGame\` bakes again by itself; your
  own bakes need the same care if they live long.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const renderer = stage.app.renderer;
    const backdrop = new Graphics();
    const board = new Container();
    stage.app.stage.addChild(backdrop, board);

    // The counter is HTML, so that it adds no draw call of its own to what it counts.
    const box = document.createElement('div');
    box.style.cssText =
      'position:absolute;right:12px;top:12px;z-index:5;padding:10px 14px;border-radius:10px;background:rgba(8,9,12,.82);border:1px solid rgba(255,255,255,.18);' +
      'color:#fff;font:700 14px/1.5 Montserrat,system-ui,sans-serif;font-variant-numeric:tabular-nums;white-space:pre-line;pointer-events:none;min-width:150px';
    ctx.host.appendChild(box);
    const stats = createRenderStats(stage.app, { interval: 400 });

    const gems = GEMS.map(([shape, colour]) => Texture.from(gemCanvas(shape, colour, 128)));
    let plaques: Plaque[] = [];
    let baked: { texture: Texture; sprite: Sprite } | null = null;
    let logged = '';
    /** The last reading of the counter: a number is logged when two readings in a row agree. */
    let seen = -1;
    let since = 0;
    /** Time left before the counter is believed again, ms. */
    let settle = 1000;

    const mode = (): Mode => (MODES as readonly string[]).includes(String(ctx.values.mode)) ? (ctx.values.mode as Mode) : 'live';
    const money = (n: number): string => `€${n.toFixed(2)}`;

    const dropBake = (): void => {
      if (!baked) return;
      baked.sprite.destroy();
      baked.texture.destroy(true);
      baked = null;
    };

    const layout = (): { cols: number; scale: number; gap: number } => {
      const n = plaques.length;
      const gap = 18;
      // The column count that lets the pieces be largest.
      let best = { cols: 1, scale: 0, gap };
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const scale = Math.min((stage.width - 60) / (cols * (W + gap)), (stage.height - 60) / (rows * (H + gap)), 1.2);
        if (scale > best.scale) best = { cols, scale, gap };
      }
      return best;
    };

    const place = (time = 0): void => {
      const { cols, scale, gap } = layout();
      const rows = Math.ceil(plaques.length / cols);
      const x0 = (stage.width - cols * (W + gap) * scale) / 2 + ((W + gap) * scale) / 2;
      const y0 = (stage.height - rows * (H + gap) * scale) / 2 + ((H + gap) * scale) / 2;
      plaques.forEach((p, i) => {
        p.col = i % cols;
        p.row = Math.floor(i / cols);
        const bob = ctx.values.animate ? Math.sin(time / 420 + p.phase) * 8 * scale : 0;
        p.root.position.set(x0 + p.col * (W + gap) * scale, y0 + p.row * (H + gap) * scale + bob);
        p.root.scale.set(scale);
      });
    };

    /** Apply the mode to the pieces that exist. */
    const applyMode = (): void => {
      const m = mode();
      dropBake();
      board.visible = true;
      for (const p of plaques) {
        if (m === 'cacheAsTexture') p.root.cacheAsTexture({ resolution: stage.resolution, antialias: false });
        else p.root.cacheAsTexture(false);
      }
      if (m === 'one baked picture') {
        place(0);
        const texture = renderer.generateTexture({ target: board, frame: new Rectangle(0, 0, stage.width, stage.height), resolution: stage.resolution });
        const sprite = new Sprite(texture);
        stage.app.stage.addChild(sprite);
        board.visible = false;
        baked = { texture, sprite };
      }
    };

    const build = (): void => {
      dropBake();
      for (const c of board.removeChildren()) c.destroy({ children: true });
      const n = Math.max(1, Math.round(Number(ctx.values.count)));
      plaques = [];
      for (let i = 0; i < n; i++) {
        const root = new Container();
        const glow = new Graphics().roundRect(-W / 2 + 8, -H / 2 + 8, W - 16, H - 16, 26).fill({ color: [0xf2c94c, 0x6cb6ff, 0xff7a59, 0x7ee0a1][i % 4]!, alpha: 0.75 });
        if (ctx.values.filters) glow.filters = [new BlurFilter({ strength: 10, quality: 3 })];
        else glow.alpha = 0.25;
        const panel = drawPanel(new Graphics(), -W / 2 + 10, -H / 2 + 10, W - 20, H - 20, 'card');
        const gem = new Sprite(gems[i % gems.length]!);
        gem.anchor.set(0.5);
        gem.scale.set(0.62);
        gem.y = -22;
        const amount = label('caption', money(5 + i * 2.5), { fontSize: 20 });
        amount.y = 54;
        root.addChild(glow, panel, gem, amount);
        // A cache is as large as the container's bounds, and a blur spreads past them: without
        // this room the cached glow is cut square.
        root.boundsArea = new Rectangle(-W / 2 - GLOW, -H / 2 - GLOW, W + GLOW * 2, H + GLOW * 2);
        board.addChild(root);
        plaques.push({ root, amount, col: 0, row: 0, phase: i * 0.7 });
      }
      place(0);
      applyMode();
    };

    const report = (): void => {
      const draws = stats.drawCalls.value;
      const count = draws === null ? -1 : Math.round(draws);
      const calls = `${count} draw ${count === 1 ? 'call' : 'calls'} a frame`;
      box.textContent = `${mode()}\n${count < 0 ? 'draw calls: not counted' : calls}\n${stats.frameMs.value.toFixed(2)} ms to render\n${Math.round(stats.fps.value)} fps`;
      // The counter averages over its interval, so the readings right after a switch are of the
      // old mode, or of both. Wait, then take a number two readings in a row agree on.
      if (settle > 0) return void (seen = -1);
      const steady = count === seen;
      seen = count;
      const key = `${mode()}, ${plaques.length} pieces, filters ${ctx.values.filters ? 'on' : 'off'}: ${count}`;
      const line = `${key.slice(0, key.lastIndexOf(':'))}: ${calls}, ${stats.frameMs.value.toFixed(2)} ms to render`;
      if (steady && count > 0 && key !== logged) {
        logged = key;
        ctx.log(line);
      }
    };

    const tick = (t: { elapsedMS: number }): void => {
      if (mode() !== 'one baked picture') place(performance.now());
      settle -= t.elapsedMS;
      if ((since += t.elapsedMS) >= 450) {
        since = 0;
        report();
      }
    };

    drawBackdrop(backdrop, stage.width, stage.height, 'emerald');
    build();
    stage.app.ticker.add(tick);
    const offResize = stage.onResize(() => {
      drawBackdrop(backdrop, stage.width, stage.height, 'emerald');
      place(0);
      if (mode() === 'one baked picture') applyMode();
    });
    report();

    ctx.onControl((name) => {
      settle = 1000;
      if (name === 'change') {
        const p = plaques[Math.floor(Math.random() * plaques.length)];
        if (!p) return;
        p.amount.text = money(Math.round(Math.random() * 9000) / 10);
        const m = mode();
        if (m === 'cacheAsTexture') {
          p.root.updateCacheTexture();
          ctx.log('one number changed: piece.updateCacheTexture() drew that piece into its texture again');
        } else if (m === 'one baked picture') {
          applyMode();
          ctx.log('one number changed: the whole board was baked again (generateTexture)');
        } else ctx.log('one number changed: nothing else to do, the board is drawn every frame');
      } else if (name === 'mode') applyMode();
      else if (name === 'animate') {
        place(0);
        if (mode() === 'one baked picture') ctx.log('a baked picture is one sprite: its pieces cannot move on their own');
      } else build();
    });

    return () => {
      stage.app.ticker.remove(tick);
      offResize();
      stats.destroy();
      dropBake();
      box.remove();
      for (const t of gems) t.destroy(true);
    };
  },
});
