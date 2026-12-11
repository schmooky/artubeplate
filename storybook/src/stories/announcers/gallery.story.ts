import { ANNOUNCERS, type AnnouncerName } from '@artubeplate/core/ui';
import { announceKit, money } from '../../lib/announce';
import { story } from '../../story';

const NAMES = Object.keys(ANNOUNCERS) as AnnouncerName[];
const table = NAMES.map((n) => `| \`${n}\` | ${ANNOUNCERS[n].lane === 'toast' ? '`toast`' : '`announce`'} | ${ANNOUNCERS[n].description} |`).join('\n');

export default story({
  id: 'announcers/gallery',
  order: 1,
  group: 'Announcers',
  title: 'Announcers: every preset',
  summary: 'The announcer stage and the presets the kit ships: big wins, the feature trigger, the total, the max win, toasts. Pick one and play it.',
  source: 'packages/core/src/ui/announce-stage.ts',
  controls: {
    preset: { type: 'select', value: 'tieredBigWin', options: NAMES, label: 'preset' },
    play: { type: 'action', label: 'Play' },
    skip: { type: 'action', label: 'stage.skip(): a slam' },
    veil: { type: 'select', value: 'the preset’s own', options: ['the preset’s own', 'on', 'off'], label: 'veil' },
    hold: { type: 'select', value: 'the preset’s own', options: ['the preset’s own', '0.5 s', '3 s', 'until a tap'], label: 'hold' },
    speed: { type: 'number', value: 1, min: 0.2, max: 2, step: 0.1, label: 'speed (turbo < 1)' },
    twice: { type: 'action', label: 'Announce two in a row (they queue)' },
  },
  docs: `
## What it is

An **announcer** is anything shown over the game to say something happened: a big win, "FREE
SPINS", the feature's total, "+5 SPINS". The **\`AnnouncerStage\`** is the one place they all go
through, so what they share is written once:

\`\`\`
veil in → show → run (a count-up) → settle → hold → hide → veil out
\`\`\`

\`announce()\` resolves when all of it is gone, with how it ended (\`'done'\`, \`'skipped'\`,
\`'replaced'\`, \`'failed'\`…). It **never rejects**: an announcer that throws is taken off, the
veil with it. A broken celebration must not hold a paid round.

| Preset | Lane | |
| --- | --- | --- |
${table}

\`announce\` stops the round until it is gone. \`toast\` has a lane of its own: it does not wait
for a big win, does not dim the game and takes no taps.

## How to use it

\`\`\`ts
import { AnnouncerStage, featureTrigger, retrigger, tieredBigWin, totalWin } from '@artubeplate/core/ui';
import { hudPlayArea, windowViewport } from '@artubeplate/core/scenes';

const announcer = new AnnouncerStage({
  viewport: hudPlayArea(host),            // announcers are fitted above the HUD bar…
  screen: windowViewport(),               // …the veil covers the whole canvas
  speed: () => ctx.turbo.speed,           // read once per announcement
  onTier: (i) => sounds.play(\`tier-\${i}\`),
});
stage.overlay.addChild(announcer);
view.onSlam(() => announcer.skip());

// in the Present phase
await announcer.announce(featureTrigger({ count: 12 }));
await announcer.announce(tieredBigWin({ amount: round.win, x: round.win / bet, format: ctx.hud.format }));
await announcer.announce(totalWin({ amount: round.totalWin, format: ctx.hud.format, note: 'in 12 free spins' }), { hold: 'tap' });
announcer.toast(retrigger({ spins: 5 }));                    // not awaited: the game goes on
\`\`\`

Per call: \`veil\` (\`true\`, \`false\` or its options), \`hold\` (seconds, \`'tap'\`, or a promise),
\`when\` (\`'queue'\` default, \`'replace'\`, \`'drop'\`), \`at\`, \`scale\`, \`speed\`, \`skippable\`.

## Gotchas

- **Skip is not cancel.** A skip jumps the announcer to its end state (the exact amount, the
  final tier), shortens the hold to \`skipHold\` (0.8 s) and plays the exit faster. The player
  always sees the final number.
- A hold the game owns (a promise, \`open()\`) is **not** ended by a skip. Its owner decides.
- \`hold: 'tap'\` waits for ever. Under autoplay or in a replay pass seconds instead.
- \`speed()\` is read when the announcement starts. A slam that arrives later is a \`skip()\`.
- With \`renderOnDemand\`, pass \`awake: () => stage.hold()\` so frames keep coming while
  something is on.
- The presets draw with pixi-silk: they need the kit's stage (\`createStage\`).
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = announceKit(stage, ctx.log, { speed: () => 1 / Math.max(0.1, Number(ctx.values.speed)) });
    const { announcer } = kit;

    const play = (name: AnnouncerName): Promise<void> => {
      const entry = ANNOUNCERS[name];
      const v = ctx.values;
      const veil = v.veil === 'on' ? { veil: true } : v.veil === 'off' ? { veil: false } : {};
      const hold = v.hold === '0.5 s' ? { hold: 0.5 } : v.hold === '3 s' ? { hold: 3 } : v.hold === 'until a tap' ? { hold: 'tap' as const } : {};
      const began = performance.now();
      const lane = entry.lane === 'toast' ? announcer.toast : announcer.announce;
      ctx.log(`stage.${entry.lane}(${name}(…))`);
      return lane(entry.sample(money), { ...veil, ...hold }).then((end) => ctx.log(`${name} resolved '${end}' after ${((performance.now() - began) / 1000).toFixed(2)} s`));
    };
    void play(ctx.values.preset as AnnouncerName);
    ctx.onControl((name) => {
      if (name === 'skip') return announcer.skip();
      if (name === 'speed' || name === 'veil' || name === 'hold') return;
      if (name === 'twice') {
        void play('featureTrigger');
        void play('tieredBigWin');
        return;
      }
      announcer.clear();
      void play(ctx.values.preset as AnnouncerName);
    });
    return () => kit.destroy();
  },
});
