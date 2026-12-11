import { SpineButton, spineButtonSkin } from '@artubeplate/core/spine';
import { buttonRig, type DemoRig } from '../../lib/demo-rig';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

export default story({
  id: 'spine/hud-skin',
  order: 2,
  group: 'Spine',
  title: 'A Spine button as the HUD’s spin button',
  summary: 'spineButtonSkin hands a SpineButton to the Silk HUD: the HUD keeps the layout, the input and the keyboard; the skeleton is only the look.',
  source: 'packages/core/src/spine/hud-skin.ts',
  viewport: 'desktop',
  controls: {
    skinned: { type: 'boolean', value: true, label: 'setSkin("spin", the Spine skin)' },
    play: { type: 'action', label: 'Play a round' },
    win: { type: 'action', label: 'button.oneShot("win")' },
  },
  docs: `
## What it is

The HUD's SPIN button is the most pressed thing in a slot, and the first thing a studio wants to
make its own. The Silk HUD takes a custom look for any of its buttons as a **skin**;
\`spineButtonSkin(button)\` makes one out of a \`SpineButton\`.

The division of work:

| The HUD keeps | The skin does |
| --- | --- |
| Where the button is and how big, on every screen | Show the state it is told |
| The hit area, the press, hold-to-repeat, Space | Nothing: its own input is switched off |
| Play / stop / autoplay logic, the disabled rules | Switch face when told the \`mode\` |

So the button behaves exactly like the stock one (same position on a phone held sideways, same
keyboard shortcut, same rules for when it is locked) and only looks different. Press the round
button here: it is the storybook's code-built rig, flipping to its \`stop\` face while the round
runs.

## How to use it

\`\`\`ts
import { SpineButton, loadSpine, spineButtonSkin } from '@artubeplate/core/spine';

const spine = await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: game.stage.app.ticker });
const skin = spineButtonSkin(
  new SpineButton(spine, {
    size: { width: 200, height: 200 },
    states: {
      idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled',
      'stop.idle': 'stop/idle',
      'auto.idle': 'auto/idle',
      busy: 'spinning',                       // held while the control is busy
    },
    transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop' },
  }),
);

game.silkHud?.setSkin('spin', skin);          // null puts the stock look back
// or from the start:
// createArtubeGame({ …, paint: { skins: { spin: skin } } })
\`\`\`

What the HUD tells the skin, and what the button shows:

| The HUD says | The button shows |
| --- | --- |
| \`state\`: idle / hover / pressed / disabled | That state. |
| \`mode\`: \`play\`, \`stop\`, \`auto\` (spin); \`on\`, \`off\` (toggles) | That face: \`stop.hover\` before \`hover\`. |
| \`busy\` | The held state \`busy\`, if declared (option \`busyState\`). |
| \`active\`, on a control without faces | The face \`active\`, if declared (option \`activeMode\`). |

Control names: \`spin\`, \`buy\`, \`menu\`, \`autoplay\`, \`betUp\`, \`betDown\`.

## What the animator delivers

Everything the Spine button story lists, plus, for the spin button:

- A **\`stop\` face** (at least \`stop/idle\`) and, if the game has autoplay, an **\`auto\`** one.
- The body sized so that \`size\` is the pressable disc: the HUD scales the skeleton so \`size\`
  fits the stock button's slot (about 100 to 140 px on screen). Fine detail under 2 px at that
  size is lost.
- Nothing essential outside \`size\`: on a phone the neighbours (− and +) sit close.

## Gotchas

- After \`spineButtonSkin\` the button **never calls \`onPress\`**: the HUD presses. Put the
  game's logic where it already is (the HUD's spin), not on the button.
- \`skin.destroy()\` destroys the button and the skeleton. \`setSkin('spin', null)\` detaches the
  skin without destroying it, so it can be put back.
- A state and a face that change together are one change with one transition; do not expect
  \`press_down\` and \`play_to_stop\` to both play on a press that starts a round.
- The skin is told \`disabled\` while the round is locked. Without a \`disabled\` state the idle is
  shown greyed (\`disabledLook\`).
`,
  async mount(ctx) {
    const mini = await startMiniGame(ctx);
    const { game, stage } = mini;
    const rig: DemoRig = await buttonRig(stage.app.ticker);
    const button = new SpineButton(rig.spine, {
      size: { width: 200, height: 200 },
      states: {
        idle: 'idle',
        hover: 'hover',
        pressed: 'pressed',
        'stop.idle': { animation: 'stop_idle', slots: { icon: { attachment: 'stop' } } },
        'stop.hover': { animation: 'hover', slots: { icon: { attachment: 'stop' } } },
        'stop.pressed': { animation: 'pressed', slots: { icon: { attachment: 'stop' } } },
      },
      transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop', 'stop.*>play.*': 'play_to_stop' },
    });
    const skin = spineButtonSkin(button);
    // Log what the HUD tells the skin, on the way through.
    const update = skin.update.bind(skin);
    let last = '';
    skin.update = (next) => {
      const line = `HUD → skin.update({ state: '${next.state}', mode: '${next.mode}', busy: ${next.busy}, active: ${next.active} })`;
      if (line !== last) ctx.log((last = line));
      update(next);
    };

    const apply = (): void => {
      game.silkHud?.setSkin('spin', ctx.values.skinned ? skin : null);
      ctx.log(ctx.values.skinned ? "silkHud.setSkin('spin', skin)" : "silkHud.setSkin('spin', null): the stock look");
    };
    if (!game.silkHud) ctx.log('the Silk HUD is not painting (paint: "dom"?): there is nothing to skin');
    apply();

    ctx.onControl((name) => {
      if (name === 'skinned') apply();
      if (name === 'play') game.hud?.ui.spin.activate();
      if (name === 'win') void button.oneShot('win').then((why) => ctx.log(`oneShot('win') finished: '${why}'`));
    });
    return () => {
      // The skeleton goes before the stage it ticks on.
      game.silkHud?.setSkin('spin', null);
      skin.destroy();
      rig.destroy();
      mini.destroy();
    };
  },
});
