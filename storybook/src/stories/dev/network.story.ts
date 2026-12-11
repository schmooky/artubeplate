import { startMiniGame, type MiniGame } from '../../lib/mini-game';
import { story } from '../../story';

const TROUBLE = ['error-503', 'error-500', 'slow', 'no-answer-played', 'no-answer-void', 'outage', 'outage-long', 'deposit', 'broke', 'session-over', 'closed', 'replaced'] as const;

export default story({
  id: 'dev/network',
  order: 2,
  group: 'Dev tools',
  title: 'Network trouble on demand',
  summary: 'The mock RGS scripts what a real server does on a bad day: errors, a slow answer, no answer, a lost connection, a closed session.',
  source: 'packages/core/src/dev/tools.ts',
  viewport: 'desktop',
  controls: {
    trouble: { type: 'select', value: 'error-503', options: TROUBLE, label: 'trouble' },
    run: { type: 'action', label: 'Run it (dev.network[…].run())' },
    spin: { type: 'action', label: 'Play a round' },
    restart: { type: 'action', label: 'New session (after a terminal one)' },
  },
  docs: `
## What it is

Most of a game's certification failures are not about reels: they are about what the game does
when the server does not answer. The core already handles every case below (the spinner, the
reconnect, the notice, the restored balance). These switches let you **see** your game go through
each one, with your own art on screen, before a tester does.

Pick one, press **Run it**, then **Play a round** (the ones marked "next spin" wait for it).

| Id | What the mock does | What the player sees |
| --- | --- | --- |
| \`error-503\` | refuses the next spin | "insufficient funds", the stake is back |
| \`error-500\` | fails the next spin | a general error, the round did not happen |
| \`slow\` | answers after 8 s | a spinner after 5 s, then the round plays on |
| \`no-answer-played\` | never answers; the round was played | spinner, reconnect, then the round from \`session\` |
| \`no-answer-void\` | never answers; the round was not played | spinner, reconnect, the stake is back |
| \`outage\` | drops the connection for 8 s | "Reconnecting…", then the game carries on |
| \`outage-long\` | drops it for 30 s | the reconnect gives up: "Connection lost" with RELOAD |
| \`deposit\` / \`broke\` | changes the wallet outside the game | the balance follows |
| \`session-over\` / \`closed\` / \`replaced\` | ends the session | "Session ended" or "Opened elsewhere": the window stops |

The last three are **terminal**: the session cannot go on. Press **New session** to start again.

The same list is the "Network" group of the cheats isle.

## How to use it

\`\`\`ts
// the list, as the isle shows it
for (const t of game.dev?.network ?? []) console.log(t.id, t.label, t.hint, t.terminal);
game.dev?.network.find((t) => t.id === 'slow')?.run();

// or the mock itself, for a test that needs its own numbers
import type { MockRgs } from '@artubeplate/core';
const mock = game.network as MockRgs;
mock.failNext(503);
mock.simulateSlowAnswer(8000);
mock.simulateOutage(8000, { at: 'now' });
mock.simulateNoAnswer({ played: true });
mock.externalBalanceChange(mock.wallet + 100);
\`\`\`

From a URL: \`?mockError=503\` fails the first spin, \`?latency=400\` slows every answer,
\`?mockBoot=offline\` (or \`flaky\`, \`session-over\`) scripts the first connection.

## What your game must do

Almost nothing, which is the point. Two things are yours:

- **\`onSpinAbort()\`** on the view: the round did not start. Stop whatever \`onSpinStart\` began
  and return to a neutral picture. Watch \`error-500\` to check it.
- **A replay** (\`round.replay\` in Present) after \`no-answer-played\`: the round comes back from
  the session and plays without waiting for input. Never count it twice in your own totals.

Do not retry a spin yourself and do not show your own error text: the core's notice is the one
the platform checks.
`,
  async mount(ctx) {
    let mini: MiniGame | null = null;
    let token = 0;
    const start = async (): Promise<void> => {
      const mine = ++token;
      mini?.destroy();
      mini = null;
      const next = await startMiniGame(ctx, { modes: 'base', onRound: (round, format) => ctx.log(`round shown${round.replay ? ' (a REPLAY from the session)' : ''}: ×${round.data.x}, win ${format(round.totalWin)}`) });
      if (mine !== token) return next.destroy();
      mini = next;
      ctx.log(`session open: balance ${next.game.inspect().balance}`);
    };
    await start();
    ctx.onControl((name) => {
      if (name === 'restart') return void start();
      const game = mini?.game;
      if (!game) return;
      if (name === 'spin') ctx.log(game.requestSpin() ? 'round requested' : `cannot spin now (phase "${game.inspect().phase}")`);
      if (name === 'run') {
        const t = game.dev?.network.find((n) => n.id === ctx.values.trouble);
        if (!t) return ctx.log('no such trouble');
        t.run();
        ctx.log(`${t.label}: ${t.hint}${t.terminal ? ' (terminal: use New session afterwards)' : ''}`);
      }
    });
    return () => {
      token++;
      mini?.destroy();
    };
  },
});
