import { ANNOUNCER_THEMES, DEFAULT_WIN_TIERS, minimalWin, neonWin, tierPlan, tieredBigWin, type AnnouncerThemeName, type WinPresetOptions, type WinTier } from '@artubeplate/core/ui';
import { announceKit, money } from '../../lib/announce';
import { story } from '../../story';

const THEMES = Object.keys(ANNOUNCER_THEMES) as AnnouncerThemeName[];
const PRESETS = { tieredBigWin, minimalWin, neonWin } as const;
const FOUR_TIERS: WinTier[] = [
  { at: 10, title: 'Nice win' },
  { at: 25, title: 'Big win' },
  { at: 100, title: 'Huge win' },
  { at: 500, title: 'Legendary' },
];

export default story({
  id: 'announcers/big-win',
  order: 2,
  group: 'Announcers',
  title: 'Big wins: tiers, themes, the count',
  summary: 'BIG → MEGA → EPIC with the amount counting up through them. Three looks, five themes, your own tier names and thresholds.',
  source: 'packages/core/src/ui/announcers/big-win.ts',
  controls: {
    play: { type: 'action', label: 'Play' },
    skip: { type: 'action', label: 'stage.skip()' },
    look: { type: 'select', value: 'tieredBigWin', options: Object.keys(PRESETS), label: 'preset' },
    theme: { type: 'select', value: 'gold', options: THEMES, label: 'theme' },
    x: { type: 'number', value: 250, min: 1, max: 5000, step: 1, label: 'x: the win in bets' },
    bet: { type: 'number', value: 2, min: 0.1, max: 100, step: 0.1, label: 'bet' },
    tiers: { type: 'select', value: 'default: 15 / 50 / 200', options: ['default: 15 / 50 / 200', 'four: 10 / 25 / 100 / 500'], label: 'tiers' },
    tierSeconds: { type: 'number', value: 1.3, min: 0.3, max: 4, step: 0.1, label: 'tierSeconds' },
    plainTitle: { type: 'boolean', value: false, label: 'plainTitle: "Win" under the first tier' },
  },
  docs: `
## What it is

The celebration of a win worth celebrating. The amount counts up; each time it crosses a tier's
threshold the title slams in again with the next name and colours, and \`onTier\` fires (your
stinger, your coin burst). The count speeds up tier by tier, so an epic win does not take three
times as long as a big one.

| Preset | Look |
| --- | --- |
| \`tieredBigWin\` | Rays, a halo, a title with a colour ramp, sparks on every slam. |
| \`minimalWin\` | A small caption, a hairline, a large amount. Typography only. |
| \`neonWin\` | A neon sign that flickers on: tube frame, chasing bulbs. |

All three take the same options, so a game can swap one for another.

## How to use it

\`\`\`ts
import { tieredBigWin } from '@artubeplate/core/ui';

const x = round.win / ctx.hud.bet;
if (x >= 15) {
  const end = await announcer.announce(
    tieredBigWin({
      amount: round.win,
      x,                                         // picks the tier
      format: (v) => ctx.hud.format(v),
      tiers: [                                   // lowest first; default 15 / 50 / 200
        { at: 15, title: 'Big win' },
        { at: 50, title: 'Mega win' },
        { at: 200, title: 'Epic win', art: () => Sprite.from('word-epic') },   // your art for one tier
      ],
      theme: { base: 'gold', accent: 0x7ce8ff },                // a named theme, with changes
      onTier: (tier, i) => fx.burst('confetti', top, 60 + i * 40),
      onCounted: () => sounds.play('win-end'),
    }),
  );
  // end is 'done' or 'skipped': either way the exact amount was on screen
}
\`\`\`

| Option | Default | |
| --- | --- | --- |
| \`tiers\` | 15× / 50× / 200× | Names and thresholds. Usually from the game's config. |
| \`theme\` | \`gold\` | ${THEMES.map((t) => `\`${t}\``).join(', ')}, or fields over one. |
| \`tierSeconds\` | 1.3 | Seconds counting in the first tier. |
| \`accelerate\` | 0.9 | Each next tier takes this share of the one before. |
| \`plainTitle\` | none | A title for a win under the first tier (else the amount alone). |
| \`hold\`, \`veil\` | 1.4 s, on | As for any announcement. |

\`tierPlan(amount, x, tiers)\` is the timing as data (\`legs\` with \`tier\`, \`from\`, \`to\`, \`seconds\`, \`ease\`):
use it to drive a presentation of your own on the same beat.

## What the artist delivers

Nothing for the three presets: they are drawn in code and themed with colours.

For **word art per tier**: one image (or a Spine) per title, centred on its origin, about 900
design units wide, on transparency. It replaces the text title of that tier (\`art\`); the
amount, the light and the count stay the kit's. For a fully animated big win, see the Spine
announcer story.

## Gotchas

- \`x\` picks the tier, \`amount\` is what is shown. Pass \`round.win / bet\` with the bet the
  round was **played** at, not the HUD's current bet after the player changed it.
- Show the platform's amount (\`round.win\`). Never add up line wins yourself: a win cap may
  have cut the total.
- The older \`WinAnnouncer\` class (2.x) still works and has the same tier format. It is a
  container you pin and \`play()\`; it has no veil, no queue and no skip-hold. New games use the
  stage.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = announceKit(stage, ctx.log, {}, 'midnight');
    const { announcer } = kit;

    const play = (): void => {
      const v = ctx.values;
      const tiers = String(v.tiers).startsWith('four') ? FOUR_TIERS : DEFAULT_WIN_TIERS;
      const x = Number(v.x);
      const amount = x * Number(v.bet);
      const options: WinPresetOptions = {
        amount,
        x,
        format: money,
        tiers,
        theme: v.theme as AnnouncerThemeName,
        tierSeconds: Number(v.tierSeconds),
        ...(v.plainTitle ? { plainTitle: 'Win' } : {}),
        onCounted: (a) => ctx.log(`onCounted(${money(a)})`),
      };
      const plan = tierPlan(amount, x, tiers, { tierSeconds: Number(v.tierSeconds) });
      ctx.log(`tierPlan: top tier ${plan.top}, ${plan.legs.length} leg(s), the count takes ${plan.seconds.toFixed(2)} s`);
      const began = performance.now();
      announcer.clear();
      void announcer.announce(PRESETS[v.look as keyof typeof PRESETS](options)).then((end) => ctx.log(`announce resolved '${end}' after ${((performance.now() - began) / 1000).toFixed(2)} s`));
    };
    play();
    ctx.onControl((name) => (name === 'skip' ? announcer.skip() : play()));
    return () => kit.destroy();
  },
});
