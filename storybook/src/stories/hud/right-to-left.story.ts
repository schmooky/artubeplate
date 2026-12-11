import { startMiniGame, type MiniGame } from '../../lib/mini-game';
import { story } from '../../story';

/** The bar's own words in Arabic and Hebrew, under the keys open-slot-ui reads (`config.messages`). */
const MESSAGES: Record<string, Record<string, string>> = {
  ar: {
    balance: 'الرصيد',
    win_uc: 'الربح',
    bet_past: 'الرهان',
    press_play: 'اضغط للدوران!',
    feature_buy_action_uc: 'شراء المكافأة',
    total_win_uc: 'إجمالي الربح',
    free_spins_label_uc: 'دورات مجانية',
  },
  he: {
    balance: 'יתרה',
    win_uc: 'זכייה',
    bet_past: 'הימור',
    press_play: 'לחצו לסיבוב!',
    feature_buy_action_uc: 'קניית בונוס',
    total_win_uc: 'סך הזכייה',
    free_spins_label_uc: 'סיבובים חינם',
  },
};

export default story({
  id: 'hud/right-to-left',
  order: 6,
  group: 'HUD',
  title: 'Right to left',
  summary: 'An Arabic or Hebrew session mirrors the bar: the readouts, the action box, the coin and the corners. The Silk HUD paints it the same way.',
  source: 'packages/core/src/game/hudAdapter.ts',
  viewport: 'desktop',
  controls: {
    language: { type: 'select', value: 'ar', options: ['ar', 'he', 'en'], label: 'session language (?lng=)' },
    paint: { type: 'select', value: 'silk', options: ['silk', 'dom'], label: 'paint' },
    dir: { type: 'select', value: 'auto', options: ['auto', 'ltr', 'rtl'], label: 'dir option' },
    spin: { type: 'action', label: 'Play a round' },
    snapshot: { type: 'action', label: 'Log silkHud.snapshot()' },
  },
  docs: `
## What it is

The session language decides the bar's direction. With \`?lng=ar\` (or \`he\`, \`fa\`, \`ur\` and
their kin) the core sets \`dir="rtl"\` on the bar's root, and three things follow:

1. **The HTML bar mirrors.** Its flex rows run from the right: the menu button and BALANCE on the
   right, the action box with SPIN on the left. The skin moves what is placed by hand: the coin
   hangs off the right of the plate, the windows close from the left, a switch is on at the left.
2. **The Silk HUD paints the mirrored bar.** It reads the HTML layout, so the boxes move by
   themselves. Each text line goes to the shaper in the order it is written, with the box's
   direction, so Arabic and Hebrew words come out the way the browser set them.
3. **Numbers stay readable.** An amount is a left-to-right run inside the right-to-left line:
   €1,000.00 reads the same in both.

On a phone held sideways the SPIN lane, the menu button and the coin keep their places. The lane
sits under the right thumb in every language; only the strip of readouts mirrors.

## How to use it

\`\`\`ts
createArtubeGame({
  // dir: 'auto'   the default: the session language decides, and a language change follows
  // dir: 'ltr'    never mirror
  // dir: 'rtl'    always mirror
  config: {
    ...config,
    messages: { ar: { balance: 'الرصيد', win_uc: 'الربح', bet_past: 'الرهان' /* … */ } },
  },
});
\`\`\`

The bar's words come from \`config.messages\`, under open-slot-ui's keys (\`balance\`, \`win_uc\`,
\`bet_past\`, \`press_play\`, \`feature_buy_action_uc\`). A key the language lacks falls back to
English, word by word. \`hudDirection(hud, dir)\` and \`directionOf(language)\` are exported for a
game that mounts its own bar.

The font must have the script. Name one with the \`font\` option, or the system's fallback is
used (see Fonts).

## Try it

- Switch **session language** between \`ar\`, \`he\` and \`en\`: the bar mirrors and comes back.
- Set **paint** to \`dom\` to compare with the HTML bar itself.
- Set **dir option** to \`ltr\` with \`ar\`: Arabic words, left-to-right bar.
- Pick a phone in the viewport picker: upright, the corners swap; sideways, the lane stays right.
`,
  async mount(ctx) {
    let mini: MiniGame | null = null;
    let token = 0;

    const start = async (): Promise<void> => {
      const mine = ++token;
      mini?.destroy();
      mini = null;
      const language = String(ctx.values.language);
      const dir = ctx.values.dir as 'auto' | 'ltr' | 'rtl';
      const next = await startMiniGame(ctx, {
        paint: ctx.values.paint === 'dom' ? 'dom' : 'silk',
        runtime: { language },
        config: { messages: MESSAGES },
        dir,
        onRound: (round, format) => ctx.log(`round: ×${round.data.x}, win ${format(round.totalWin)}`),
      });
      if (mine !== token) return next.destroy();
      mini = next;
      const root = next.hudHost.querySelector('.OpenSlotUiContainer');
      ctx.log(`language ${language}, dir option ${dir}: the bar root has dir=${root?.getAttribute('dir') ?? '(none)'}`);
    };
    await start();

    ctx.onControl((name) => {
      if (name === 'language' || name === 'paint' || name === 'dir') void start();
      if (name === 'spin') mini?.game.requestSpin();
      if (name === 'snapshot') {
        const s = mini?.game.silkHud?.snapshot();
        if (!s) return ctx.log('no Silk HUD (paint is "dom")');
        ctx.log(`texts: ${JSON.stringify(s.texts)}`);
      }
    });
    return () => {
      token++;
      mini?.destroy();
    };
  },
});
