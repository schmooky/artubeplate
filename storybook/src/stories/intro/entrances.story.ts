import type { IntroEntrance, IntroEntranceFn, IntroExit } from '@artubeplate/core/scenes';
import { introDemo } from '../../lib/scenes';
import { story } from '../../story';
import { showcaseFont, showcaseSlides } from './art';

/** An entrance of the game's own: the cards fall in one by one and bounce; the prompt follows. */
const bounce: IntroEntranceFn = (tl, parts, ctx) => {
  parts.cards.forEach((card, i) => {
    tl.from(card, { y: `-=${ctx.distance(900, card)}`, alpha: 0, duration: 0.7, ease: 'bounce.out' }, 0.1 + i * 0.18);
  });
  const rest = [parts.title, parts.subtitle, ...parts.extras].filter((p) => !!p);
  if (rest.length) tl.from(rest, { alpha: 0, duration: 0.4 }, 0.2);
  // Input counts from the `ready` label: nobody skips the page before the cards have landed.
  tl.addLabel('ready', 0.1 + parts.cards.length * 0.18 + 0.5);
  if (parts.prompt) tl.from(parts.prompt, { alpha: 0, duration: 0.3 }, 'ready');
};

const ENTRANCES = ['spin', 'rise', 'drop', 'deal', 'flip', 'fade', 'none', 'your own function'] as const;
const EXITS = ['fade', 'rise', 'drop', 'spin', 'deal', 'flip', 'none'] as const;

export default story({
  id: 'intro/entrances',
  order: 2,
  group: 'Intro',
  title: 'Intro cards: entrances and exits',
  summary: 'How the page arrives and leaves: spin, rise, drop, deal, flip, fade, or your own timeline.',
  source: 'packages/core/src/scenes/intro-motion.ts',
  controls: {
    entrance: { type: 'select', value: 'spin', options: ENTRANCES, label: 'entrance' },
    exit: { type: 'select', value: 'fade', options: EXITS, label: 'exit' },
    stagger: { type: 'number', value: 0.12, min: 0, max: 0.6, step: 0.02, label: 'stagger (s)' },
    from: { type: 'select', value: 'right', options: ['right', 'left'], label: 'deal: from' },
    reducedMotion: { type: 'boolean', value: false, label: 'reducedMotion: true' },
    replay: { type: 'action', label: 'Replay the entrance' },
    finish: { type: 'action', label: 'intro.finish(): play the exit' },
  },
  docs: `
## What it is

\`entrance\` is how the intro page arrives, \`exit\` how it leaves when the player continues.
Each is a preset name, a preset with new timing, or a function.

The others follow the timing of the classic \`spin\`:

- **0.15 s** the cards come in, 0.12 s apart;
- **0.85 s** the extras and the logo drop in from above;
- **1.5 s** the prompt fades up, and **only now** does a click, Space or Enter continue.

That last rule matters: the click that closed the loader must not also skip the page.

\`morph()\` plays the exit on the way to the game (press **intro.finish()**): the intro's pieces
leave, the backdrop and logo stay, then the game scene's own \`intro\` runs.

## How to use it

\`\`\`ts
import { IntroScene } from '@artubeplate/core/scenes';

new IntroScene({
  cards,
  entrance: { preset: 'deal', from: 'left', stagger: 0.14, promptAt: 1.6 },
  exit: { preset: 'drop', stagger: 0.05 },
  // one for each orientation:
  // entrance: { landscape: 'deal', portrait: 'rise' },
});
\`\`\`

Your own entrance gets a timeline (the kit's tweener, \`@artubeplate/core/motion\`) and the pieces:

\`\`\`ts
import type { IntroEntranceFn } from '@artubeplate/core/scenes';

const bounce: IntroEntranceFn = (tl, parts, ctx) => {
  parts.cards.forEach((card, i) => {
    tl.from(card, { y: \`-=\${ctx.distance(900, card)}\`, alpha: 0, duration: 0.7, ease: 'bounce.out' }, 0.1 + i * 0.18);
  });
  tl.addLabel('ready', 1.2);                          // input counts from here
  if (parts.prompt) tl.from(parts.prompt, { alpha: 0, duration: 0.3 }, 'ready');
};
\`\`\`

\`parts\` has \`cards\`, \`allCards\`, \`logo\`, \`extras\`, \`title\`, \`subtitle\`, \`prompt\`,
\`checkbox\`, \`pager\`. Use \`ctx.distance(designUnits, piece)\` for distances: the intro's pieces
move in screen pixels, the logo in its layer's units.

A preset moves whole cards. Motion **inside** a card (the picture pop, the shine, the idle
float) belongs to the card: \`enter\`, \`idle\` and \`exit\` on \`IntroCard\`, which a card class
can override (see "Intro cards: looks and card classes").

## Gotchas

- Tween **from** a pose to where the layout put the piece (\`tl.from\`), never to your own
  position: a resize mid-entrance puts pieces back where the layout says.
- With no \`ready\` label and no returned number, input counts when the timeline ends.
- \`reducedMotion: 'auto'\` (the default) follows the system setting: every move becomes a short
  fade. Test both; the control forces it on.
- A slam (turbo, autoplay) shortens the director's transitions, not the entrance: the intro
  shows once, before the player has pressed anything.
`,
  async mount(ctx) {
    await showcaseFont;
    const stage = await ctx.pixi();
    const demo = introDemo(stage, ctx.log);
    const play = (): void => {
      const v = ctx.values;
      const name = String(v.entrance);
      const entrance: IntroEntrance = name === 'your own function' ? bounce : { preset: name as 'spin', stagger: Number(v.stagger), ...(name === 'deal' ? { from: v.from === 'left' ? 'left' : 'right' } : {}) };
      const exit: IntroExit = { preset: String(v.exit) as 'fade' };
      const started = performance.now();
      void demo.play({ cards: showcaseSlides(3), title: 'Storybook Slot', entrance, exit, reducedMotion: v.reducedMotion ? true : false }).then(() => {
        if (demo.director.current?.id === 'game') ctx.log(`the game scene is in, ${((performance.now() - started) / 1000).toFixed(1)} s after the intro started`);
      });
      ctx.log(`entrance: ${typeof entrance === 'function' ? 'bounce (a function)' : JSON.stringify(entrance)}, exit: '${v.exit}'`);
    };
    play();
    ctx.onControl((name) => {
      if (name === 'finish') {
        if (!demo.intro) return ctx.log('no intro on screen: press Replay');
        demo.intro.finish();
        return ctx.log('intro.finish(): continues, as a click does (it does nothing before the prompt is up)');
      }
      play();
    });
    return () => demo.destroy();
  },
});
