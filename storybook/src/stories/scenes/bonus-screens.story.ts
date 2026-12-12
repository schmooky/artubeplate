import { BonusIntroScene, TotalWinScene, shader } from '@artubeplate/core/scenes';
import { WordScene, makeDirector } from '../../lib/scenes';
import { story } from '../../story';

export default story({
  id: 'scenes/bonus-screens',
  order: 2,
  group: 'Scenes',
  title: 'Bonus screens: rules, then total win',
  summary: 'The rules before a feature, and its total win counted up after it.',
  source: 'packages/core/src/scenes/screens.ts',
  controls: {
    play: { type: 'action', label: 'Play both screens' },
    amount: { type: 'number', value: 248.5, min: 0, max: 100000, step: 0.5, label: 'Total win' },
    countSeconds: { type: 'number', value: 2, min: 0.2, max: 8, step: 0.2, label: 'countSeconds' },
    auto: { type: 'boolean', value: false, label: 'Autoplay (autoContinueMs)' },
    press: { type: 'action', label: 'screen.press(): a click' },
  },
  docs: `
## What they are

Two ready screens for the start and end of a bonus. They are plain scenes: add them to the
director, \`go\` to them, await \`done\`.

- **\`BonusIntroScene\`**: the feature's name, a headline ("10 FREE SPINS"), a short list of rules
  and "click to continue". Shown after the trigger, before the first free spin.
- **\`TotalWinScene\`**: "TOTAL WIN" and the amount counting up, then "click to continue". A click
  during the count jumps to the end; a second click continues.

Both destroy themselves in \`left()\`: make a new one each time.

## How to use them

\`\`\`ts
import { BonusIntroScene, TotalWinScene, shader } from '@artubeplate/core/scenes';

// in the Present phase, when the bonus triggers
const rules = new BonusIntroScene({
  director,
  title: 'Free spins',
  headline: '10 FREE SPINS',
  body: ['Wilds stay in place for the whole feature.', 'Three more scatters add 5 spins.'],
  // Autoplay and replays never wait for a click:
  ...(ctx.turbo.autoplay ? { autoContinueMs: 2500 } : {}),
});
director.add(rules);
await director.go(rules.id, { transition: shader('fade', { duration: 0.6 }) });
await rules.done;

// … the free spins play …

const total = new TotalWinScene({
  director,
  amount: round.totalWin,                 // the platform's number
  format: (n) => ctx.hud.format(n),
  countSeconds: 2,
});
director.add(total);
await director.go(total.id, { transition: shader('fade', { duration: 0.6 }) });
await total.done;
await director.go('game', { transition: shader('dissolve', { duration: 1 }) });
\`\`\`

| Option | Screen | |
| --- | --- | --- |
| \`title\`, \`headline\`, \`body\` | rules | The name, the award line, a paragraph per rule. |
| \`titleArt\` | both | Your own display object in place of the title text (word art, a logo). |
| \`left\`, \`right\` | rules | Art either side of the card; under it on an upright phone. |
| \`amount\`, \`format\` | total | What it counts to and how it is written. |
| \`countSeconds\` | total | Length of the count. Default 1.6; 0 shows the amount at once. |
| \`note\`, \`art\`, \`artAt\` | total | A line under the amount; a character \`behind\` it or at the \`side\`. |
| \`autoContinueMs\` | both | Continue without a click this long after the prompt shows. |
| \`continueLabel\` | both | Default "Click to continue" ("Tap to continue" on touch). |
| \`director\` | both | The screen freezes the stage, greys and softens it, and uses it as its backdrop. |

## What the artist delivers

Nothing: both screens draw with the kit's typography and panels. To dress them, give
\`titleArt\` (word art for the feature's name) and characters for \`left\` / \`right\` or \`art\`.
Every piece is **centred on its origin**. The screen places it but does not animate it. A Spine
character plays its own idle.

## Gotchas

- **Always** pass \`autoContinueMs\` when \`ctx.turbo.autoplay\` is true or the round is a replay.
  A screen that waits for a click stops autoplay, and fails the platform's checklist.
- Show \`round.totalWin\`, not your own sum: a max-win cap may have cut it.
- Without \`format\` the amount is a bare number with no currency.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = makeDirector(stage, 'violet');
    const { director } = kit;
    director.add(new WordScene('game', 'The game'));
    await director.go('game');

    let screen: BonusIntroScene | TotalWinScene | null = null;
    let token = 0;
    const money = (n: number): string => `€${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const play = async (): Promise<void> => {
      const mine = ++token;
      const auto = ctx.values.auto ? { autoContinueMs: 2200 } : {};
      const fade = (): ReturnType<typeof shader> => shader('fade', { duration: 0.6 });
      const rules = (screen = new BonusIntroScene({
        director,
        title: 'Free spins',
        headline: '10 FREE SPINS',
        body: ['Wilds stay in place for the whole feature.', 'Three more scatters add 5 spins.', 'The feature ends when the spins run out.'],
        ...auto,
      }));
      director.add(rules);
      await director.go(rules.id, { transition: fade() });
      ctx.log('BonusIntroScene is in: click it (or wait, with autoplay on)');
      await rules.done;
      if (mine !== token) return;
      ctx.log('rules.done resolved → the feature would play here');
      const total = (screen = new TotalWinScene({ director, amount: Number(ctx.values.amount), format: money, countSeconds: Number(ctx.values.countSeconds), ...auto }));
      director.add(total);
      await director.go(total.id, { transition: fade() });
      ctx.log(`TotalWinScene counts to ${money(Number(ctx.values.amount))}`);
      await total.done;
      if (mine !== token) return;
      ctx.log('total.done resolved → back to the game');
      screen = null;
      await director.go('game', { transition: shader('dissolve', { duration: 0.8 }) });
    };
    void play();

    ctx.onControl((name) => {
      if (name === 'press') return void (screen && !screen.destroyed ? screen.press() : ctx.log('no screen is up: press Play'));
      if (name === 'play') {
        // Leave whatever is up first (its `left()` frees it), then start over.
        token++;
        void director.go('game').then(() => play());
      }
    });
    return () => {
      token++;
      kit.destroy();
    };
  },
});
