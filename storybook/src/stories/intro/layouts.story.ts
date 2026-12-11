import type { IntroLayout, IntroLayoutFn } from '@artubeplate/core/scenes';
import { introDemo } from '../../lib/scenes';
import { story } from '../../story';
import { showcaseSlides } from './art';

/** A layout of the game's own: the cards on an arc, like a hand held open. */
const arc: IntroLayoutFn = ({ design, count, sizes }) => {
  const radius = design.width * 0.9;
  const centre = { x: design.width / 2, y: design.height * 0.52 + radius };
  const step = Math.min(0.2, 0.9 / Math.max(1, count - 1));
  const scale = Math.min(1, (design.width * 0.8) / (count * (sizes[0]?.width ?? 480) * 0.62));
  return {
    cards: sizes.map((_, i) => {
      const a = (i - (count - 1) / 2) * step;
      return { x: centre.x + Math.sin(a) * radius, y: centre.y - Math.cos(a) * radius, rotation: a, scale, zIndex: i };
    }),
  };
};

const PRESETS = ['default', 'row', 'carousel', 'column', 'stack', 'fan', 'grid', 'your own function'] as const;

export default story({
  id: 'intro/layouts',
  order: 1,
  group: 'Intro',
  title: 'Intro cards: layouts',
  summary: 'Where the feature cards go: row, carousel, column, stack, fan, grid, or a function of your own. One choice per orientation.',
  source: 'packages/core/src/scenes/intro-layout.ts',
  controls: {
    layout: { type: 'select', value: 'default', options: PRESETS, label: 'layout' },
    cards: { type: 'number', value: 3, min: 1, max: 6, step: 1, label: 'cards' },
    gap: { type: 'number', value: 0, min: 0, max: 200, step: 10, label: 'gap (0 = the preset’s)' },
    dots: { type: 'boolean', value: true, label: 'carousel.dots (on by default)' },
    replay: { type: 'action', label: 'Replay' },
    next: { type: 'action', label: 'intro.turn(1): next page' },
  },
  docs: `
## What it is

\`IntroScene\` is the screen between the loader and the game: feature cards (art, a title, a
text), a prompt, an optional "don't show again". What is on a card is fixed; **where the cards
sit** is the \`layout\` option.

| Preset | What it does |
| --- | --- |
| \`row\` | Side by side, shrunk to fit. The default in landscape. |
| \`carousel\` | One card at a time, with pager dots; it turns by itself, on a swipe, or on a tap at a side. The default in portrait. |
| \`column\` | Stacked top to bottom. |
| \`stack\` | A pile: one card in front, the rest behind it; pages turn through them. |
| \`fan\` | A hand of cards: overlapping, rotated, on an arc (\`spread\`, \`overlap\`, \`arc\`). |
| \`grid\` | Rows and columns, paged when there are more (\`columns\`, \`rows\`). |

Switch the viewport to a phone: the same option can differ per orientation.

Left alone (\`default\` on the control) the page shows the **first three** cards and warns in the
console about the rest. Name a layout and every card is shown.

## How to use it

\`\`\`ts
import { IntroScene, morph } from '@artubeplate/core/scenes';

const intro = new IntroScene({
  cards: [
    { title: 'Wild', text: 'Substitutes for every symbol.', image: 'sym-W' },
    { title: 'Max win', text: 'Win up to 5,000 times your bet.', badge: '5,000×' },
  ],
  layout: { landscape: 'fan', portrait: { preset: 'grid', columns: 2, gap: 24 } },
  carousel: { rotateEvery: 2.6, dots: true },
});
director.add(intro);
await director.go('intro');
await intro.done;                              // the player continued
await director.go('game', { transition: morph() });
\`\`\`

A layout of your own is a function from the page to placements, in design units (1920×1080, or
1080×1920 upright). Only \`cards\` is required; the title, the prompt and the rest keep their
classic places unless you return them too:

\`\`\`ts
import type { IntroLayoutFn } from '@artubeplate/core/scenes';

const arc: IntroLayoutFn = ({ design, count }) => ({
  cards: Array.from({ length: count }, (_, i) => {
    const a = (i - (count - 1) / 2) * 0.18;
    return { x: design.width / 2 + Math.sin(a) * 1700, y: 2300 - Math.cos(a) * 1700, rotation: a, scale: 0.7, zIndex: i };
  }),
  // pages: [[0, 1, 2], [3, 4, 5]]   when they do not all show at once
});
\`\`\`

## Gotchas

- A placement is the card's **centre**. Cards are scaled, never reflowed: a card looks the same
  small.
- A page turn is never a "continue": a tap at the side of a carousel turns, a tap in the middle
  continues. Keep that if you write your own layout with \`pages\`.
- \`fit: false\` on a preset stops it shrinking the cards; they may then leave the screen.
- The intro adds a key listener while it is on screen and removes it in \`left()\`. Leave through
  the director (\`director.go(…)\`), do not just destroy the scene.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const demo = introDemo(stage, ctx.log);
    const layoutOf = (): IntroLayout | undefined => {
      const name = String(ctx.values.layout);
      if (name === 'default') return undefined;
      if (name === 'your own function') return arc;
      const gap = Number(ctx.values.gap);
      return { preset: name as 'row', ...(gap > 0 ? { gap } : {}) };
    };
    const play = (): void => {
      const layout = layoutOf();
      void demo.play({
        cards: showcaseSlides(Number(ctx.values.cards)),
        title: 'Storybook Slot',
        subtitle: 'How it plays',
        ...(layout ? { layout } : {}),
        carousel: { dots: !!ctx.values.dots },
      });
      ctx.log(`new IntroScene({ cards: ${showcaseSlides(Number(ctx.values.cards)).length}, layout: ${typeof layout === 'function' ? 'arc' : JSON.stringify(layout ?? 'default')} })`);
    };
    play();
    ctx.onControl((name) => {
      if (name === 'next') {
        const intro = demo.intro;
        if (!intro) return ctx.log('no intro on screen: press Replay');
        intro.turn(1);
        return ctx.log(`page ${intro.page + 1} of ${intro.pageCount}`);
      }
      play();
    });
    return () => demo.destroy();
  },
});
