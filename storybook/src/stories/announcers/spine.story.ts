import { spineAnnouncer } from '@artubeplate/core/ui';
import { announceKit, money } from '../../lib/announce';
import { bannerRig } from '../../lib/demo-rig';
import { story } from '../../story';

export default story({
  id: 'announcers/spine',
  order: 4,
  group: 'Announcers',
  title: 'Spine announcer',
  summary: 'The animator’s Spine file on the announcer stage: intro, loop, outro, with the amount counting up in a slot of the skeleton.',
  source: 'packages/core/src/ui/announce-spine.ts',
  controls: {
    play: { type: 'action', label: 'Play' },
    skip: { type: 'action', label: 'stage.skip()' },
    amount: { type: 'number', value: 1250, min: 1, max: 100000, step: 1, label: 'amount' },
    x: { type: 'number', value: 250, min: 1, max: 5000, step: 1, label: 'x: the win in bets' },
    tiers: { type: 'boolean', value: true, label: 'tiers: Big 15× / Mega 50× / Epic 200× (titles)' },
    startOn: { type: 'select', value: 'count', options: ['loop', 'intro', 'count'], label: 'amount.startOn ("count" is a Spine event)' },
    veil: { type: 'boolean', value: true, label: 'veil' },
  },
  docs: `
## What it is

A celebration animated in Spine, run by the same stage as every other announcer. Veil, hold,
skip, queue and turbo work with no extra code.

The game makes one call. \`spineAnnouncer\` plays \`intro\` once, loops \`loop\` while the amount
counts and holds, and plays \`outro\` on the way out. The **amount and title are live text** in
slots of the skeleton, so they move, scale and fade with the animation.

**This story's skeleton is built in code** (\`storybook/src/lib/demo-rig.ts\`, the \`banner\` rig:
a plate, two stars, two empty slots). It is real Spine 4.2 data on pixi-marrow.

## How to use it

\`\`\`ts
import { loadSpine } from '@artubeplate/core/spine';
import { spineAnnouncer } from '@artubeplate/core/ui';

const spine = await loadSpine({ skeleton: 'big-win.skel', atlas: 'big-win.atlas', ticker: stage.app.ticker });

const end = await announcer.announce(
  spineAnnouncer({
    spine,
    amount: { value: round.win, x: round.win / bet, format: (v) => ctx.hud.format(v), startOn: 'count' },
    title: { text: 'Big win' },
    tiers: [
      { at: 15, title: 'Big win', skin: 'big' },
      { at: 50, title: 'Mega win', skin: 'mega', intro: 'mega_in', loop: 'mega_loop' },
      { at: 200, title: 'Epic win', skin: 'epic' },
    ],
    events: { slam: () => sounds.play('slam') },     // Spine events by name
  }),
  { veil: true },
);
\`\`\`

A skeleton with the default names needs no options: \`announcer.announce(spine)\`.

| Option | Default | |
| --- | --- | --- |
| \`intro\`, \`loop\`, \`outro\` | those names | \`null\` for none. Without \`outro\` it fades. |
| \`amount.slot\`, \`title.slot\` | \`amount\`, \`title\` | Or \`bone\` to follow a bone. \`object\` for your own text. |
| \`amount.startOn\` | \`loop\` | \`intro\`, or the name of a Spine event. |
| \`amount.seconds\` | 1.6 | Without tiers. With tiers each takes \`tierSeconds\` (1.3). |
| \`tiers\` | none | Skin and animations per tier, reached by \`amount.x\`. |
| \`size\` | 1920 × 1080 | The frame the animation was made for. |
| \`dispose\` | \`keep\` | The skeleton is handed back hidden, to be used again. |

## What the animator delivers

- **Three animations**: \`intro\` (once, 0.6 to 1.5 s, ends in the pose \`loop\` starts from),
  \`loop\` (seamless, 1 to 3 s), \`outro\` (once, 0.3 to 0.8 s, ends with **nothing visible**).
- **Two empty slots on their own bones**: \`amount\` and \`title\`, no attachment. The game puts
  its text there. Animate the bone (position, scale) and the slot's colour and alpha; the text
  follows. Do not bake numbers or words into the art: the amount is live and titles are
  translated.
- **Events** where a sound or burst belongs (\`slam\`), and \`count\` where the amount starts
  counting.
- Optionally **one skin per tier** (\`big\`, \`mega\`, \`epic\`) when one file serves them all.
- **Centred on the origin for a 1920 × 1080 frame**. The stage scales it into an upright phone:
  keep what matters inside the middle 900 units.
- Export \`.skel\` + \`.atlas\` + pages, Spine 4.2.

## Gotchas

- A skip jumps straight to the final amount in the final tier's loop. The player may never see
  the \`intro\`, so put nothing they must read only there.
- Turbo plays the animations faster. An \`intro\` that hides the amount for a second still does.
- A missing optional animation or slot only logs a console warning; the announcement still
  shows, holds and leaves. Check the console after wiring a new file.
- The skeleton is reused by default. Do not destroy it while the stage may still show it.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = announceKit(stage, ctx.log, { onEvent: (name) => ctx.log(`onEvent: Spine event "${name}"`) }, 'crimson');
    const { announcer } = kit;
    const rig = await bannerRig(stage.app.ticker);
    ctx.log(`the rig: animations ${rig.spine.info.animations.map((a) => a.name).join(', ')}; slots ${rig.spine.info.slots.join(', ')}`);

    const play = (): void => {
      const v = ctx.values;
      const began = performance.now();
      announcer.clear();
      void announcer
        .announce(
          spineAnnouncer({
            spine: rig.spine,
            amount: { value: Number(v.amount), x: Number(v.x), format: money, startOn: String(v.startOn), onCounted: (a) => ctx.log(`onCounted(${money(a)})`) },
            title: { text: 'Win' },
            ...(v.tiers
              ? {
                  tiers: [
                    { at: 15, title: 'Big win' },
                    { at: 50, title: 'Mega win' },
                    { at: 200, title: 'Epic win' },
                  ],
                }
              : {}),
            size: { width: 1000, height: 480 },
          }),
          { veil: !!v.veil },
        )
        .then((end) => ctx.log(`announce resolved '${end}' after ${((performance.now() - began) / 1000).toFixed(2)} s`));
    };
    play();
    ctx.onControl((name) => (name === 'skip' ? announcer.skip() : name === 'play' ? play() : undefined));
    return () => {
      kit.destroy();
      rig.destroy();
    };
  },
});
