import { Graphics } from 'pixi.js';
import { SpineButton } from '@artubeplate/core/spine';
import { drawBackdrop, label } from '@artubeplate/core/ui';
import { buttonRig } from '../../lib/demo-rig';
import { story } from '../../story';

export default story({
  id: 'spine/spine-button',
  order: 1,
  group: 'Spine',
  title: 'Spine button',
  summary: 'A button whose every look is a Spine animation: states that loop, one-shots between them, faces, skins, reactions.',
  source: 'packages/core/src/spine/button.ts',
  controls: {
    mode: { type: 'select', value: 'play', options: ['play', 'stop'], label: 'mode (the face)' },
    enabled: { type: 'boolean', value: true, label: 'enabled' },
    held: { type: 'select', value: 'the pointer’s', options: ['the pointer’s', 'hover', 'pressed', 'gold'], label: 'setState(): hold a state' },
    win: { type: 'action', label: 'oneShot("win"): a reaction' },
    press: { type: 'action', label: 'press(): from code' },
    circle: { type: 'boolean', value: true, label: 'hitArea: circle' },
  },
  docs: `
## What it is

A button drawn and animated by an animator, driven by the game. \`SpineButton\` wraps one
skeleton and maps **states** to its animations:

- A **state** is a look the button stays in: \`idle\`, \`hover\`, \`pressed\`, \`disabled\`, or any
  name of your own. Its animation **loops**.
- A **transition** is a one-shot played on the way from one state to another (\`'*>pressed'\`);
  the next state's loop is queued behind it.
- A **face** (\`mode\`) is another set of states on the same skeleton: the spin button's
  \`play\` and \`stop\`. \`stop.hover\` is used before \`hover\` while the mode is \`stop\`.
- A **reaction** (\`oneShot\`) plays over whatever the button shows: a win flash.

Hover it, press it, switch the face. The log names what the button did.

**This story's skeleton is built in code** (\`storybook/src/lib/demo-rig.ts\`): the repository
ships no Spine art. It is real Spine 4.2 data on pixi-marrow, the same path an exported file
takes.

## How to use it

\`\`\`ts
import { SpineButton, loadSpine } from '@artubeplate/core/spine';

const spine = await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: stage.app.ticker });
const spin = new SpineButton(spine, {
  size: { width: 200, height: 200 },          // the body, in the skeleton's units, around its origin
  hitArea: 'circle',
  states: {
    idle: 'idle',
    hover: 'hover',
    pressed: 'pressed',
    'stop.idle': { animation: 'stop_idle', slots: { icon: { attachment: 'stop' } } },
    gold: { skin: 'gold' },                   // a look only: laid over the state it falls back to
  },
  transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop' },
  mode: 'play',
  onPress: () => game.spin(),
});
stage.hud.addChild(spin);

spin.mode = 'stop';                 // the other face, through its transition
spin.enabled = false;               // greyed (or the \`disabled\` state, if declared)
spin.setState('gold');              // hold a state whatever the pointer does; null gives it back
await spin.oneShot('win');          // a reaction on a track above
\`\`\`

## What the animator delivers

- **One skeleton, drawn around the origin.** The root bone is the middle of the button. Say how
  big the body is in the skeleton's units: that is \`size\`. Glows may reach outside it.
- **One looping animation per resting look**: \`idle\` (required), \`hover\`, \`pressed\` (one key
  is enough), optionally \`disabled\`, and the same per face (\`stop/idle\`…). First and last frame
  equal.
- **One-shots for the way between**: \`press_down\`, \`release\`, \`play_to_stop\`. They end in the
  pose the next loop starts from.
- **Each animation is the whole look.** What an animation does not key is in the setup pose, so
  the setup pose is the idle look of the first face.
- **Reactions key only what they add** (a flash, a nudge), so they can play over any state.
- Export: \`.skel\` (or \`.json\`) + \`.atlas\` + the atlas pages, Spine 4.2.

## Gotchas

- A loop that contains its own lead-in replays it on every loop; a one-shot used as a state
  freezes on its last frame. Keep the two kinds apart.
- The runtime has **no hit test**. The pointer sees \`hitArea\` only: \`'rect'\` (default),
  \`'circle'\`, or any Pixi hit area. Hover is never shown for a finger.
- Unknown animation, skin or slot names are reported when the button is built (the skeleton
  lists its names): read the console once after wiring a new rig.
- pixi-marrow is an optional peer and \`@artubeplate/core/spine\` is the only entry that imports
  it. A game without Spine never loads the runtime.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const caption = label('caption', '');
    stage.app.stage.addChild(backdrop, caption);
    const rig = await buttonRig(stage.app.ticker);

    const button = new SpineButton(rig.spine, {
      size: { width: 200, height: 200 },
      hitArea: ctx.values.circle ? 'circle' : 'rect',
      states: {
        idle: 'idle',
        hover: 'hover',
        pressed: 'pressed',
        'stop.idle': { animation: 'stop_idle', slots: { icon: { attachment: 'stop' } } },
        'stop.hover': { animation: 'hover', slots: { icon: { attachment: 'stop' } } },
        'stop.pressed': { animation: 'pressed', slots: { icon: { attachment: 'stop' } } },
        gold: { skin: 'gold' },
      },
      transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop', 'stop.*>play.*': 'play_to_stop' },
      mode: String(ctx.values.mode),
      onPress: (b) => {
        ctx.log(`onPress (mode "${b.mode}")`);
        // What a spin button does: flip to the other face while the round runs.
        b.mode = b.mode === 'play' ? 'stop' : 'play';
      },
    });
    stage.app.stage.addChild(button);

    let shown = '';
    const watch = (): void => {
      const now = `state "${button.state}", pointer "${button.pointerState}", mode "${button.mode}"${button.enabled ? '' : ', disabled'}`;
      if (now === shown) return;
      shown = now;
      caption.text = now.toUpperCase();
      ctx.log(now);
    };
    stage.app.ticker.add(watch);

    const fit = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'midnight');
      const k = Math.min(1.6, Math.min(stage.width, stage.height) / 420);
      button.position.set(stage.width / 2, stage.height / 2);
      button.scale.set(k);
      caption.position.set(stage.width / 2, stage.height / 2 + 150 * k + 20);
    };
    const off = stage.onResize(fit);
    fit();

    ctx.onControl((name, value) => {
      if (name === 'mode') button.mode = String(value);
      if (name === 'enabled') button.enabled = !!value;
      if (name === 'held') button.setState(value === 'the pointer’s' ? null : String(value));
      if (name === 'win') void button.oneShot('win').then((why) => ctx.log(`oneShot('win') finished: '${why}'`));
      if (name === 'press') ctx.log(`press() returned ${button.press()}`);
      if (name === 'circle') ctx.log('hitArea is read when the button is built: press Restart to apply');
    });
    return () => {
      off();
      stage.app.ticker.remove(watch);
      if (!button.destroyed) button.destroy();
      rig.destroy();
    };
  },
});
