import type { HudPainter, Prim, SilkHudOptions } from '@artubeplate/core/hud';
import { startMiniGame, type MiniGame } from '../../lib/mini-game';
import { story } from '../../story';

/** A spin button drawn by hand: a gold disc with a play triangle, a square while a round runs. */
const goldSpin: HudPainter = (g, c) => {
  const r = Math.min(c.width, c.height) / 2;
  const off = c.state === 'disabled';
  g.circle(0, 0, r).fill({ color: off ? 0x3a3d44 : c.state === 'pressed' ? 0xd9a514 : 0xffc529 });
  g.circle(0, 0, r - 5).stroke({ width: 3, color: 0x000000, alpha: 0.35 });
  if (c.mode === 'stop') g.roundRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6, 5).fill({ color: 0x15181e });
  else g.poly([-r * 0.24, -r * 0.36, -r * 0.24, r * 0.36, r * 0.42, 0]).fill({ color: 0x15181e });
};

const FILTERS: Record<string, NonNullable<SilkHudOptions['filter']>> = {
  none: (p) => p,
  // The WIN readout in gold, every amount a little larger.
  'gold win': (p: Prim) => (p.kind === 'text' && /Win/.test(p.source) ? { ...p, fill: { color: 0xffc529, alpha: 1 } } : p),
  // Square every corner of every box: a different bar from the same layout.
  'square corners': (p: Prim) => (p.kind === 'box' ? { ...p, radius: Math.min(p.radius, 4) } : p),
  // Drop every glyph: the buttons keep their faces and lose their icons.
  'no icons': (p: Prim) => (p.kind === 'icon' ? null : p),
};

export default story({
  id: 'hud/painters',
  order: 3,
  group: 'HUD',
  title: 'Filter and painters',
  summary: 'Recolour or drop any shape of the bar with filter; draw a button’s face yourself with a painter.',
  source: 'packages/core/src/hud/silk-hud.ts',
  viewport: 'desktop',
  controls: {
    filter: { type: 'select', value: 'gold win', options: Object.keys(FILTERS), label: 'filter' },
    painter: { type: 'boolean', value: true, label: 'painters.spin (gold disc)' },
    spin: { type: 'action', label: 'Play a round' },
    sources: { type: 'action', label: 'Log the sources the filter sees' },
  },
  docs: `
## What they are

Two hooks between the mirror (what the DOM laid out) and the paint.

**\`filter\`** sees every shape before it is painted: a \`box\`, a \`text\` or an \`icon\`. Return it
changed, or \`null\` to drop it. \`prim.source\` is the element it came from (\`BalanceValue\`,
\`ActionPanel\`), \`prim.owner\` the button it belongs to. Use it for a recolour or to remove one
thing; press **Log the sources** to see the names this bar has.

**\`painters\`** replaces one control's face. A painter draws into a \`SilkGraphics\` whose origin is
the control's centre, and is told the control's \`state\` (\`idle\`, \`hover\`, \`pressed\`,
\`disabled\`), its \`mode\` (\`play\`, \`stop\`, \`auto\` for the spin button) and its size. It is called
only when the state or the mirrored look changed. Return \`false\` to fall back to the stock face.

## How to use them

\`\`\`ts
import { createArtubeGame } from '@artubeplate/core';
import type { HudPainter } from '@artubeplate/core/hud';

const spin: HudPainter = (g, c) => {
  const r = c.width / 2;
  g.circle(0, 0, r).fill({ color: c.state === 'disabled' ? 0x3a3d44 : 0xffc529 });
  if (c.mode === 'stop') g.roundRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6, 5).fill({ color: 0x15181e });
  else g.poly([-r * 0.24, -r * 0.36, -r * 0.24, r * 0.36, r * 0.42, 0]).fill({ color: 0x15181e });
};

createArtubeGame({
  config, interpretBook, mountView, phases,
  paint: {
    painters: { spin },
    filter: (p) => {
      if (p.kind === 'text' && p.source === 'WinAmountValue') return { ...p, fill: { color: 0xffc529, alpha: 1 } };
      if (p.source === 'Clock') return null;
      return p;
    },
  },
});
\`\`\`

Controls have names, so a game does not deal in element ids: \`spin\`, \`buy\`, \`menu\`,
\`autoplay\`, \`betUp\`, \`betDown\`. Any other button goes by its element id.

## Gotchas

- Both are **mount options**: they cannot be swapped on a running HUD (this story restarts the
  game when you change one). For a look that changes at run time use a skin (next story).
- A painter draws the face only. The press squash, the hover light and the glow still come from
  the theme, on top of what you drew.
- A painter must draw from the \`control\` it is given and nothing else. It is not called every
  frame, so a clock or a counter inside it will not move.
- \`filter\` runs for every shape on every repaint: keep it a few comparisons, no allocations
  beyond the copy you return.
`,
  async mount(ctx) {
    let mini: MiniGame | null = null;
    let token = 0;
    const seen = new Set<string>();
    const start = async (): Promise<void> => {
      const mine = ++token;
      mini?.destroy();
      mini = null;
      seen.clear();
      const chosen = FILTERS[String(ctx.values.filter)] ?? FILTERS.none!;
      const next = await startMiniGame(ctx, {
        paint: {
          filter: (p) => {
            seen.add(`${p.kind}:${p.source}`);
            return chosen(p);
          },
          ...(ctx.values.painter ? { painters: { spin: goldSpin } } : {}),
        },
      });
      if (mine !== token) return next.destroy();
      mini = next;
      ctx.log(`mounted with filter "${ctx.values.filter}"${ctx.values.painter ? ' and painters.spin' : ''}`);
    };
    await start();
    ctx.onControl((name) => {
      if (name === 'spin') return void mini?.game.requestSpin();
      if (name === 'sources') return ctx.log([...seen].sort().join('  '));
      void start();
    });
    return () => {
      token++;
      mini?.destroy();
    };
  },
});
