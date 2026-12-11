import { Container, Graphics, type Text } from 'pixi.js';
import { formatAmount } from '@open-slot-ui/core';
import { pressable, watchSignal, type HudButtonState } from '@artubeplate/core/hud';
import { label } from '@artubeplate/core/ui';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

const TINT: Record<HudButtonState, number> = { idle: 0xffc529, hover: 0xffd75e, pressed: 0xd9a514, disabled: 0x4a4d55 };

/** A round canvas button with a caption. */
function disc(radius: number, caption: string): { view: Container; show(state: HudButtonState): void } {
  const view = new Container();
  const g = new Graphics();
  const text: Text = label('heading', caption, { fontSize: radius * 0.42 });
  text.anchor.set(0.5);
  view.addChild(g, text);
  const show = (state: HudButtonState): void => {
    g.clear().circle(0, 6, radius).fill({ color: 0x000000, alpha: 0.4 }).circle(0, 0, radius).fill(TINT[state]).circle(0, 0, radius - 6).stroke({ width: 3, color: 0x000000, alpha: 0.3 });
    view.scale.set(state === 'pressed' ? 0.94 : 1);
    text.alpha = state === 'disabled' ? 0.5 : 1;
  };
  show('idle');
  return { view, show };
}

export default story({
  id: 'hud/own-controls',
  order: 5,
  group: 'HUD',
  title: 'Controls of your own',
  summary: 'A button anywhere on the canvas, wired to the HUD’s logic with pressable and watchSignal.',
  source: 'packages/core/src/hud/bridge.ts',
  viewport: 'desktop',
  controls: {
    press: { type: 'action', label: 'lever.press() from code' },
  },
  docs: `
## What it is

The bar is one arrangement of open-slot-ui's **headless logic** (\`game.hud.ui\`): the spin control
that knows when it may fire, the stepper that knows the bet ladder, the values that carry the
currency. A control somewhere else on the canvas (a lever on the reels' frame, a bet pill in a
corner) does not need the bar's layout. It needs that logic.

Two helpers join a logic block to any Pixi display object:

- **\`pressable(view, logic, options)\`** makes \`view\` a button for \`logic\`. Pointer states go
  in; the block's own "may it be pressed now" comes out as the \`disabled\` state.
- **\`watchSignal(signal, fn)\`** calls \`fn\` with the value now and on every change, and returns
  the unsubscribe.

The three gold discs above are such controls: PLAY is \`ui.spin\`, − and + are \`ui.betMinus\` and
\`ui.betPlus\`, and the line under them reads \`ui.balance\` and \`ui.bet\`. The stock bar is still
there and both stay in step, because both are views of the same logic. Play a round: PLAY greys
out with the bar's own button.

## How to use it

\`\`\`ts
import { pressable, watchSignal } from '@artubeplate/core/hud';

// in mountView(host, ctx): ctx.hud is the HUD, ctx.hud.ui its logic
const ui = ctx.hud.ui;
const lever = pressable(leverView, ui.spin, {
  watch: [ui.locked],                           // the HUD's input lock also decides "may it be pressed now"
  onState: (state) => leverView.show(state),   // 'idle' | 'hover' | 'pressed' | 'disabled'
  onPress: () => ctx.audio?.play('lever'),
});
const stop = watchSignal(ui.balance.value, (v) => (pill.text = format(v)));

// when the view goes away
lever.destroy();
stop();
\`\`\`

| Block | What it is |
| --- | --- |
| \`ui.spin\` | The round button: play, stop, hold to spin. |
| \`ui.betPlus\`, \`ui.betMinus\`, \`ui.betStepper\` | The bet ladder. |
| \`ui.balance\`, \`ui.bet\`, \`ui.win\`, \`ui.totalWin\` | Values: \`.value\` and \`.currency\` are signals. |
| \`ui.bonusButton\`, \`ui.autoplay\`, \`ui.turbo\` | The buy sheet, autoplay, the speed switch. |

## Gotchas

- **A control's \`interactable\` is a getter, not a signal.** \`pressable\` reads it again when the
  control's \`state\` changes, when a signal in \`watch\` changes, and once more at the press. Pass
  \`watch: [ui.locked]\` so a locked HUD (a dialog is up, the session ended) greys your control
  at once and not only when it is tapped.
- \`onState\` is called once at once with the first state, then on every change.
- \`lever.press()\` fires the logic as a tap would and returns false while the control is disabled:
  use it in tests, with no renderer.
- Do not hide the stock button with CSS \`display: none\` to replace it: it is also the keyboard
  and screen-reader control. Put a skin on it instead, or leave it.
- Call \`destroy()\` and the unsubscribe when your view goes away; the logic outlives a scene.
`,
  async mount(ctx) {
    const mini = await startMiniGame(ctx);
    const ui = mini.game.hud?.ui;
    if (!ui) throw new Error('the HUD did not mount');

    const play = disc(64, 'Play');
    const minus = disc(34, '−');
    const plus = disc(34, '+');
    const readout: Text = label('caption', '');
    readout.anchor.set(0.5);
    const row = new Container();
    row.addChild(minus.view, play.view, plus.view, readout);
    minus.view.x = -130;
    plus.view.x = 130;
    readout.y = -100;
    mini.view.root.addChild(row);
    // The mini game's readout sits in the middle: put the controls to its right (or under it, upright).
    const place = (): void => {
      const portrait = mini.view.root.orientation === 'portrait';
      row.position.set(portrait ? 280 : 650, portrait ? 400 : 190);
      row.scale.set(portrait ? 0.8 : 0.9);
    };
    const layoutReadout = mini.view.root.onLayout;
    mini.view.root.onLayout = (c): void => {
      layoutReadout?.(c);
      place();
    };
    place();

    const lever = pressable(play.view, ui.spin, { watch: [ui.locked], onState: (s) => (play.show(s), ctx.log(`spin: ${s}`)), onPress: () => ctx.log('spin pressed: ui.spin fired') });
    const less = pressable(minus.view, ui.betMinus, { watch: [ui.locked], onState: minus.show });
    const more = pressable(plus.view, ui.betPlus, { watch: [ui.locked], onState: plus.show });
    const money = (v: number): string => formatAmount(v, ui.balance.currency.get());
    const write = (): void => void (readout.text = `BALANCE ${money(ui.balance.value.get())}   BET ${money(ui.bet.value.get())}`);
    const offBalance = watchSignal(ui.balance.value, write);
    const offBet = watchSignal(ui.bet.value, (v) => (write(), ctx.log(`bet: ${money(v)}`)));

    ctx.onControl((name) => {
      if (name === 'press') ctx.log(`lever.press() → ${lever.press()}`);
    });
    return () => {
      lever.destroy();
      less.destroy();
      more.destroy();
      offBalance();
      offBet();
      mini.destroy();
    };
  },
});
