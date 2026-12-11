import type { CheatSpec } from '@artubeplate/core/dev';
import { oddsLabel } from '@artubeplate/core/dev';
import { startMiniGame, type MiniGame } from '../../lib/mini-game';
import { story } from '../../story';

/** A cheat this game declares itself: rounds that pay a whole number of bets. */
const WHOLE: CheatSpec = { id: 'whole', label: 'Pays a whole number of bets', where: (_book, x) => x >= 2 && Number.isInteger(x) };

const IDS = ['base:win:none', 'base:win:below', 'base:win:x1', 'base:win:x5', 'base:win:x20', 'base:win:x100', 'base:win:max', 'base:event:featureStart', 'base:custom:whole', 'buyfs:win:max', 'luckybet:win:x20'] as const;

export default story({
  id: 'dev/cheats',
  order: 1,
  group: 'Dev tools',
  title: 'Cheats, built from the math',
  summary: 'Force an outcome on the mock RGS: every cheat is a set of real book rows from the math folder the game ships with.',
  source: 'packages/core/src/dev/cheats.ts',
  viewport: 'desktop',
  controls: {
    cheat: { type: 'select', value: 'base:win:x20', options: IDS, label: 'cheat id' },
    play: { type: 'action', label: 'dev.play(id): play it now' },
    arm: { type: 'action', label: 'dev.arm(id): the next round' },
    isle: { type: 'action', label: 'Open or close the cheats isle' },
    list: { type: 'action', label: 'Log the catalogue' },
    launch: { type: 'action', label: 'Restart as if opened with ?cheat=<id>' },
  },
  docs: `
## What it is

A cheat is **a named set of book rows**. "Big win 20× to 100×" is every row of a mode whose payout
falls in that range; pressing it makes the mock RGS draw the next round from those rows. Nothing
is invented: the round that plays is a real book, with its real payout, so what you see is what
a player can get.

The catalogue is built from the math folder when the tools are first used:

- **Wins**: no win, below the bet, then tiers at 1×, 5×, 20×, 100× and 1000× (\`tiers\`), and the
  max win. Each row of the isle shows the odds of meeting that outcome in real play.
- **Events**: one cheat per event type found in the books (\`featureStart\`, \`scatterWin\`…).
- **Game**: your own, declared as a predicate on the book (\`custom\`).

Ids are \`<mode>:<group>:<key>\`: \`base:win:max\`, \`buyfs:win:x100\`, \`base:event:featureStart\`,
\`base:custom:whole\`.

The isle on the right edge (the key under Esc opens it) is the same catalogue with a mode switch.

## How to use it

Nothing to set up: on the mock RGS \`createArtubeGame\` makes the tools (\`game.dev\`).

\`\`\`ts
import { createArtubeGame } from '@artubeplate/core';
import type { CheatSpec } from '@artubeplate/core/dev';

const whole: CheatSpec = {
  id: 'whole',
  label: 'Pays a whole number of bets',
  where: (book, x) => x >= 2 && Number.isInteger(x),   // book: the parsed line, x: payout in bets
};

const game = createArtubeGame({
  config, interpretBook, mountView, phases,
  dev: { custom: [whole], tiers: [1, 5, 20, 100, 1000] },   // dev: false leaves the tools out
});

await game.dev?.play('base:win:max');     // arm it and start the round, as the isle does
await game.dev?.arm('buyfs:win:x100');    // the next round of that mode, whoever starts it
\`\`\`

From a URL, for a link in a bug report or an end-to-end test:

\`\`\`
http://localhost:5173/?cheat=base:win:max
http://localhost:5173/?cheat=base:event:featureStart,base:win:none
\`\`\`

## Gotchas

- **Mock only.** \`game.dev\` is \`null\` on a real launch, and a build for Artube contains neither
  the mock nor the math.
- \`play\` returns \`{ cheat, row, started }\`. \`started: false\` means a round was running: the row
  stays armed for the next one.
- A cheat for a bought mode (\`buyfs:…\`) plays that mode: the price is charged like a real buy.
- Books of a big mode are sampled for events and custom cheats (\`maxRows\`, default 60 000); the
  catalogue is then marked \`partial\`. Win tiers always cover every row.
- \`where\` runs once per row while the catalogue is built. Keep it pure and cheap.
`,
  async mount(ctx) {
    let mini: MiniGame | null = null;
    let off: (() => void) | undefined;
    let token = 0;
    const start = async (launchCheat?: string): Promise<void> => {
      const mine = ++token;
      off?.();
      mini?.destroy();
      mini = null;
      const next = await startMiniGame(ctx, {
        dev: { custom: [WHOLE] },
        // What `?cheat=<id>` in the launch URL becomes.
        ...(launchCheat ? { runtime: { mockLaunch: { cheats: [launchCheat] } } } : {}),
        onRound: (round, format) => ctx.log(`round played: mode "${round.mode}", ×${round.data.x}, win ${format(round.totalWin)}`),
      });
      if (mine !== token) return next.destroy();
      mini = next;
      off = next.game.dev?.onRun((run) => ctx.log(`cheat ${run.cheat.id}: row ${run.row}, one of ${run.cheat.rows.length} (${oddsLabel(run.cheat.probability)})${run.started ? '' : ', armed for the next round'}`));
      ctx.log(launchCheat ? `started with ?cheat=${launchCheat}: press the round button, the first round is that cheat` : 'game.dev is ready');
    };
    await start();

    ctx.onControl(async (name) => {
      const dev = mini?.game.dev;
      const id = String(ctx.values.cheat);
      if (name === 'launch') return void start(id);
      if (name === 'isle') return void mini?.game.isles?.cheats?.toggle();
      if (!dev) return;
      if (name === 'play' || name === 'arm') {
        const run = await (name === 'play' ? dev.play(id) : dev.arm(id));
        if (!run) ctx.log(`no cheat "${id}" in this math`);
      }
      if (name === 'list') {
        for (const cat of [...(await dev.cheats())].reverse()) {
          ctx.log(`${cat.mode} (${cat.rows} rows${cat.partial ? ', sampled' : ''}): ${cat.cheats.map((c) => `${c.id.split(':').slice(1).join(':')} ${oddsLabel(c.probability)}`).join('; ')}`);
        }
      }
    });
    return () => {
      token++;
      off?.();
      mini?.destroy();
    };
  },
});
