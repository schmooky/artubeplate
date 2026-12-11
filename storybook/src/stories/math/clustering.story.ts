import { Graphics } from 'pixi.js';
import { createRng, emeans, lloyd, selectK, silhouette, silhouettes, type ClusterResult } from '@artubeplate/core/analyze';
import { drawBackdrop, label } from '@artubeplate/core/ui';
import { story } from '../../story';

const COLORS = [0x2ec4ff, 0xffd23f, 0xff4fa3, 0x7cf04a, 0xb07cff, 0xff8f1a, 0x4ad6c0, 0xe0e6ef, 0xff5a5a, 0x8aa0ff];

/** Synthetic rounds: `groups` blobs in a unit square, of very different sizes (as round types are). */
function blobs(n: number, groups: number, spread: number, seed: number): number[][] {
  const rng = createRng(seed);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  // Centres kept apart where there is room, so the groups can be told from one another by eye.
  const centres: number[][] = [];
  for (let i = 0; i < groups; i++) {
    let c = [0.5, 0.5];
    for (let attempt = 0; attempt < 60; attempt++) {
      c = [0.12 + rng() * 0.76, 0.12 + rng() * 0.76];
      if (centres.every((o) => Math.hypot(o[0]! - c[0]!, o[1]! - c[1]!) > 0.26)) break;
    }
    centres.push(c);
  }
  // Shares fall off steeply: most rounds are dead spins, few are features.
  const shares = centres.map((_, i) => 1 / (i + 1) ** 1.4);
  const total = shares.reduce((a, b) => a + b, 0);
  const points: number[][] = [];
  centres.forEach((c, i) => {
    const count = Math.max(4, Math.round((n * shares[i]!) / total));
    for (let j = 0; j < count; j++) points.push([c[0]! + gauss() * spread, c[1]! + gauss() * spread]);
  });
  return points;
}

export default story({
  id: 'math/clustering',
  order: 2,
  group: 'Math',
  title: 'e-means: the clustering behind "types of round"',
  summary: 'The analyzer groups a game’s rounds and sessions into types with e-means. Here it runs live on synthetic points, next to Lloyd’s k-means.',
  source: 'packages/core/src/analyze/cluster.ts',
  controls: {
    method: { type: 'select', value: 'emeans', options: ['emeans', 'lloyd'], label: 'method' },
    k: { type: 'number', value: 5, min: 1, max: 10, step: 1, label: 'k' },
    points: { type: 'number', value: 4000, min: 100, max: 60000, step: 100, label: 'points' },
    groups: { type: 'number', value: 5, min: 1, max: 9, step: 1, label: 'true groups in the data' },
    spread: { type: 'number', value: 0.045, min: 0.01, max: 0.2, step: 0.005, label: 'spread' },
    seed: { type: 'number', value: 1, min: 1, max: 999, step: 1, label: 'seed (data and starts)' },
    sweep: { type: 'action', label: 'Sweep k = 2…8 and pick one (selectK)' },
  },
  docs: `
## What it is

A weights table with a million books is a list of rounds. "What kinds of round does this game
have, and how much of each?" is a clustering question, and so is "what kinds of session does a
player get?". The analyzer answers both with **e-means**, a mini-batch k-means with a decaying
step, and cross-checks it against Lloyd's k-means.

The stage is that code on synthetic 2-D points (a real round has about eight numbers: payout,
travel, letdown, delight, steps…). Dots are coloured by cluster; rings are the centres, sized
by the cluster's weight. The log prints **J** (the weighted mean squared distance of a row to
its centre: lower is tighter, comparable only at the same data and k), the silhouette and the
time.

Why not plain k-means: e-means reads the data in batches and stops after **two passes**, so a
million rows cost seconds. Its "revival" removes a tiny cluster that sits next to a bigger one
and gives the centre to the heaviest cluster instead, which matters for slot data: 80 % of
rounds are dead spins, and the interesting types are a fraction of a percent.

## How to use it

\`\`\`ts
import { applyScale, emeans, fitScale, selectK, silhouettes } from '@artubeplate/core/analyze';

// rows of numbers, one row per round; weights when a row stands for many rounds
const rows = [[0, 1, 0.0], [12.5, 9, 3.1], /* … */];
const result = emeans(rows, 10, { weights, seed: 1, starts: 5 });

result.centres;        // heaviest cluster first
result.assignments;    // the cluster of each row
result.weights;        // total weight per cluster: the share of each type
result.J;              // tightness; compare only at the same data and k

// how many clusters? the mean silhouette per k, then the largest k near the best
const ks = [3, 4, 5, 6, 7];
const groupings = ks.map((k) => emeans(rows, k).assignments);
const scores = silhouettes(rows, groupings).map((s, i) => ({ k: ks[i]!, silhouette: s }));
const k = selectK(scores);   // the largest k within 0.01 of the best
\`\`\`

| Option | Default | |
| --- | --- | --- |
| \`weights\` | 1 each | How much each row counts. |
| \`seed\` | 1 | The same seed gives the same result. |
| \`starts\` | 5 | Independent k-means++ starts; the smallest J is kept. |
| \`passes\` | 2 | Passes through the data (e-means). |
| \`batchSize\` | about n ÷ 60 | Rows per batch (e-means). |
| \`revival\` | on | \`false\` turns it off; \`{ minShare, near }\` tunes it. |

## Gotchas

- **Scale first.** Distances mix every column: a payout in the thousands drowns a 0-to-1 flag.
  The analyzer takes logs of the heavy-tailed numbers, then centres and divides by the SD
  (\`fitScale\` / \`applyScale\`). The demo's points are already in a unit square.
- \`result.k\` can be **smaller** than what you asked for: the data had fewer distinct rows, or
  the revival removed a cluster.
- J always falls as k grows; it does not choose k. The silhouette does, roughly.
- A cluster is not a category the game designed. Names in the report are a heuristic; read the
  centres.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const dots = new Graphics();
    const rings = new Graphics();
    const caption = label('caption', '');
    stage.app.stage.addChild(backdrop, dots, rings, caption);

    let data: number[][] = [];
    let result: ClusterResult | null = null;

    const draw = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'graphite');
      dots.clear();
      rings.clear();
      if (!result) return;
      const side = Math.min(stage.width, stage.height) * 0.9;
      const ox = (stage.width - side) / 2;
      const oy = (stage.height - side) / 2;
      const px = (p: ArrayLike<number>): [number, number] => [ox + p[0]! * side, oy + p[1]! * side];
      // One path per cluster: a few thousand small squares cost one draw call each colour.
      const stride = Math.max(1, Math.floor(data.length / 6000));
      for (let c = 0; c < result.k; c++) {
        for (let i = 0; i < data.length; i += stride) {
          if (result.assignments[i] !== c) continue;
          const [x, y] = px(data[i]!);
          dots.rect(x - 1.5, y - 1.5, 3, 3);
        }
        dots.fill({ color: COLORS[c % COLORS.length]!, alpha: 0.85 });
      }
      const total = result.weights.reduce((a, b) => a + b, 0) || 1;
      result.centres.forEach((centre, c) => {
        const [x, y] = px(centre);
        rings
          .circle(x, y, 8 + 46 * Math.sqrt(result!.weights[c]! / total))
          .stroke({ color: 0xffffff, width: 3, alpha: 0.95 })
          .circle(x, y, 4)
          .fill(0xffffff);
      });
      caption.position.set(stage.width / 2, oy + side + 6 > stage.height - 12 ? stage.height - 14 : oy + side + 6);
    };

    const run = (remake: boolean): void => {
      const v = ctx.values;
      if (remake || !data.length) data = blobs(Number(v.points), Number(v.groups), Number(v.spread), Number(v.seed));
      const k = Number(v.k);
      const began = performance.now();
      result = v.method === 'lloyd' ? lloyd(data, k, { seed: Number(v.seed) }) : emeans(data, k, { seed: Number(v.seed) });
      const ms = performance.now() - began;
      const s = silhouette(data, result.assignments, { seed: Number(v.seed) });
      const shares = result.weights.map((w) => `${((100 * w) / data.length).toFixed(1)}%`).join(', ');
      setCaption(`${result.method}, k ${result.k}, J ${result.J.toFixed(5)}`);
      ctx.log(`${result.method}(${data.length} rows, k ${k}) → k ${result.k}, J ${result.J.toFixed(5)}, silhouette ${s === null ? 'n/a' : s.toFixed(3)}, ${ms.toFixed(1)} ms; shares ${shares}`);
      draw();
    };
    const setCaption = (text: string): void => void (caption.text = text.toUpperCase());

    const off = stage.onResize(draw);
    run(true);
    ctx.onControl((name) => {
      if (name === 'sweep') {
        const ks = [2, 3, 4, 5, 6, 7, 8];
        const seed = Number(ctx.values.seed);
        const groupings = ks.map((k) => emeans(data, k, { seed }).assignments);
        const scores = silhouettes(data, groupings, { seed }).map((s, i) => ({ k: ks[i]!, silhouette: s }));
        const picked = selectK(scores);
        ctx.log(`silhouette by k: ${scores.map((s) => `${s.k}: ${s.silhouette === null ? 'n/a' : s.silhouette.toFixed(3)}`).join(', ')} → selectK picks ${picked} (the data has ${ctx.values.groups} groups)`);
        return;
      }
      run(name === 'points' || name === 'groups' || name === 'spread' || name === 'seed');
    });
    return () => off();
  },
});
