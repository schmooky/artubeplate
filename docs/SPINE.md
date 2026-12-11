# Spine buttons

`@artubeplate/core/spine` turns a Spine skeleton into a button: a spin button that breathes,
glows under the pointer, squashes when pressed and morphs from play to stop, instead of a drawn
shape. It works on its own in a Pixi scene, or as the look of a button of the HUD.

The runtime is [pixi-marrow](https://pixi-marrow.schmooky.dev) (Spine 4.1 to 4.3 on pixi v8). It
is an optional peer of the core, and this is the only entry that imports it: a game without Spine
never loads it.

```bash
npm i pixi-marrow@^0.4.0
```

pixi-reels 6.1 names `pixi-marrow@^0.3.1` as its own optional peer, so npm stops with `ERESOLVE`
when both are in one game. Until pixi-reels widens that range, add this to the game's
`package.json` (pnpm only warns):

```json
"overrides": { "pixi-reels": { "pixi-marrow": "$pixi-marrow" } }
```

| Export | What it is |
|---|---|
| `loadSpine({ skeleton, atlas, ticker })` | Registers pixi-marrow's loaders with Pixi Assets, loads the files, returns the skeleton. |
| `SpineButton` | A Pixi Container around one skeleton, with states, faces (modes), transitions and input. |
| `spineButtonSkin(button)` | The same button as a `HudButtonSkin`: the HUD owns the input, the skeleton only shows states. |
| `SpineLike`, `SpineView` | The few skeleton calls a button makes. A `MarrowSpine` is one; so is a fake in a test. |
| `HudButtonSkin`, `HudButtonState` | The contract between the HUD and a custom button look. |

```ts
import { loadSpine, SpineButton } from '@artubeplate/core/spine';

const spine = await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: app.ticker });
const spin = new SpineButton(spine, {
  size: { width: 220, height: 220 },
  hitArea: 'circle',
  states: { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled' },
  transitions: { '*>pressed': 'press_down', 'pressed>*': 'release' },
  onPress: () => game.spin(),
});
spin.position.set(960, 900);
stage.addChild(spin);
```

## Exporting a button skeleton

The button is told which animation is which, so any names work. The names below are the ones the
examples use, and a rig that follows them needs the least configuration.

**Draw it around the origin.** The root bone sits in the middle of the button, and `size` is the
size of the button's body in the skeleton's units. The default hit area is that rectangle around
the origin, and a HUD scales the button so that `size` fits its slot. Glows and sparks may reach
outside `size`; they do not count. For a rig that was drawn with its origin elsewhere, pass
`offset: { x, y }`.

**One loop per resting look.** A state is something the button stays in for an unknown time, so
its animation loops:

| Animation | The button… | Notes |
|---|---|---|
| `idle` | rests | Required. Everything else falls back to it. |
| `hover` | has a mouse over it | Never shown for a finger. |
| `pressed` | is held down | The held pose. A single key is enough: it is a loop of one frame. |
| `disabled` | cannot be pressed | Optional: without it the idle is shown greyed. |
| `stop/idle`, `stop/hover`, … | shows another face | One set per face; a face may have fewer states than the first one. |
| `spinning`, `win`, … | is held in a state of the game's own | Shown until the game lets go. |

**One-shots for the way between.** The squash on the way down, the bounce on release, the morph
from the play icon to the stop icon are transitions. They play once, and the loop of the state they
lead to is queued behind them:

| Animation | Plays between | Key |
|---|---|---|
| `press_down` | anything and pressed | `'*>pressed'` |
| `release` | pressed and anything | `'pressed>*'` |
| `play_to_stop` | any state of the play face and any of the stop face | `'play.*>stop.*'` |
| `to_disabled` | anything and disabled | `'*>disabled'` |

Why two kinds: a loop that contains its own lead-in plays that lead-in again on every loop, and a
one-shot used as a state freezes on its last frame with nothing alive in it. Keeping them apart
also lets the same `press_down` lead into every face's pressed look. A state can still be a
one-shot that holds its last frame (`{ animation: 'pressed', loop: false }`) when the rig has no
separate lead-in.

**Each animation is the whole look.** While an animation plays alone on its track, everything it
does not key is in the setup pose. So make the setup pose the idle look of the first face, and
have every animation of another face key what makes it that face (the stop icon's attachment, its
colour), in all of its states.

**Keep the first and last frame of a transition close to the loops around it.** The mix hides a
small difference, not a jump.

**Reactions go on their own.** A win flash or a nudge is an animation that keys only what it
adds. It plays over whatever the button shows, see [Reactions](#reactions).

## States, faces and what is shown

The button shows one state of one face. The **state** is the one the game holds (see
[Held states](#held-states)), else `disabled`, else what the pointer says: `pressed`, `hover` or
`idle`. The **face** is `button.mode`: `'play'`, `'stop'`, `'auto'`, or anything else the states
are declared for. `''`, the default, is the plain states.

```ts
states: {
  idle: 'idle', hover: 'hover', pressed: 'pressed',                       // the first face
  'stop.idle': 'stop/idle', 'stop.hover': 'stop/hover',                    // the stop face
  'auto.idle': { animation: 'auto/idle', slots: { count: { alpha: 1 } } }, // the autoplay face
  spinning: { animation: 'spinning', speed: 1.5 },                         // a state of the game's own
}
```

A state is an animation name, or an object:

| Field | Default | Meaning |
|---|---|---|
| `animation` | none | The animation. Without one the state is only a look, see below. |
| `loop` | `true` | `false` plays once and holds the last frame. |
| `mix` | the pair's, else the button's | Seconds to mix into it. |
| `track` | `0` | See [Tracks](#tracks). |
| `speed` | `1` | |
| `skin` | the skin at construction | The skin to wear in this state. |
| `slots` | none | `{ [slot]: { attachment?, tint?, alpha? } }`, restored when the state ends. |

What is looked up, in order:

1. **`<mode>.<state>` before `<state>`.** In the stop face, hovering shows `stop.hover`.
2. **A missing state falls back**: pressed → hover → idle, hover → idle, a state of the game's
   own → idle. A missing `disabled` is the idle, greyed (`disabledLook`, default a `0x808080`
   tint at 60%).
3. **A face keeps to itself.** If the stop face has no `stop.pressed`, pressing it shows
   `stop.hover`, then `stop.idle`: never the first face's `pressed`, which would flash the wrong
   icon. A plain state is used only when the face has nothing to show on that track, neither the
   state nor one it falls back to. A mode with no states of its own (`'auto'` on a rig without
   an auto face) is the plain states.

A state without an animation is a look laid over the state it falls back to:

```ts
disabled: { slots: { icon: { tint: 0x666666 }, glow: { alpha: 0 } } }   // the idle loop, with these slots changed
```

Slot overrides are written once, when the state starts. An animation that keys the same slot
writes over them on its next frame, so override slots that the state's animation leaves alone.
Every name (animations, skins, slots) is checked against the skeleton when the button is made:
a typo throws there, with the list of animations the skeleton has, not at the first hover.

### Tracks

Everything on track 0 is the simple case, and the usual one. A state on a higher track is laid
over the fallback below it, which makes pointer feedback that every face shares:

```ts
states: {
  idle: 'idle', 'stop.idle': 'stop/idle',          // the faces, on track 0
  hover: { animation: 'glow', track: 1 },           // over whichever face is showing
  pressed: { animation: 'squash', track: 1 },
}
```

Leaving such a state fades its track out (over `mix` seconds) to what is underneath; the face
below is never restarted. Animations for a higher track key only what they add.

## Transitions

```ts
transitions: {
  '*>pressed': 'press_down',
  'pressed>*': { animation: 'release', mix: 0, speed: 1.5 },
  'play.*>stop.*': 'play_to_stop',
  'stop.idle>stop.disabled': 'stop_to_grey',
}
```

A key is `'<from>><to>'`. Each side is one of:

| Side | Matches |
|---|---|
| `pressed` | That state, in any face. |
| `stop.pressed` | That state of that face. |
| `stop.*` | Any state of that face. |
| `*` | Anything. |

When several keys fit a change, the most specific wins. A side counts most as a state of a face,
then as a whole face, then as a state, then as `*`, and the two sides add up; of two keys that
count the same, the one that says more about where it leads wins.
The one-shot plays on the track of the state it leads to (or its own `track`), and the state's
loop is queued after it. A new change during a transition replaces it at once.

Faces are compared by `mode`, so name the first face if it morphs: with `mode: 'play'` and no
`play.*` states, the plain states are shown and `'play.*>stop.*'` still matches.

## Mixes

`mix` (default 0.1 s) becomes the skeleton's `defaultMix`: every change blends over that time.
`mixes` sets single pairs, by animation name, through the runtime's `setMix`; a state's or a
transition's own `mix` wins over both.

```ts
mix: 0.1,
mixes: [['hover', 'idle', 0.25], ['press_down', 'pressed', 0]],
```

Use `mix: 0` into a transition that starts from the pose the previous state ends in, and a longer
mix for a slow settle back to idle.

## Input and hit testing

pixi-marrow has no hit test of its own (bounding-box attachments are not read), so the button
is pressable where its `hitArea` says:

| `hitArea` | The pressable area |
|---|---|
| `'rect'` (default) | The rectangle of `size`, around the origin. |
| `'circle'` | The circle inside it. The one for a round spin button. |
| any Pixi hit area | `new Circle(0, 0, 130)`, `new Ellipse(…)`, `new Polygon(…)`, or `{ contains(x, y) }`, in the button's own units. Make it larger than the art for small buttons on touch. |

The skeleton inside is no target of its own. Behaviour:

- A press is pointer down on the button and up on it: `onPress(button)` and a `press` event.
  Letting go off the button is no press; coming back with the pointer still down arms it again,
  as a native button does. Only the primary button counts.
- **A finger never hovers.** `hover` is for a mouse or a pen, so nothing stays lit after a tap,
  whether or not the browser reports the finger leaving.
- `enabled = false` shows the disabled look and ignores the pointer and `press()`. A press under
  way is dropped. The button still knows where the mouse is, so it shows `hover` at once when it
  is enabled under a resting pointer.
- `press()` is a press from code, for a key binding or a test: it fires like a pointer press and
  shows the pressed look for a moment. The button listens to no keys itself.
- The press handler runs before the release is shown. A handler that sets the mode
  (`onPress: (b) => (b.mode = 'stop')`) gets one transition, from pressed in the old face to
  the new one.

**Hold to repeat**, for a bet stepper: `onHold` is called after `holdDelay` (400 ms), then every
`holdInterval` (100 ms) while the button is held, and stops when it is let go, dragged off or
disabled. A press that repeated does not also press on release, so both get the same step:

```ts
const step = (): void => bet.increase();
const plus = new SpineButton(await loadSpine({ skeleton: 'plus.skel', atlas: 'hud.atlas' }), {
  size: { width: 96, height: 96 },
  states: { idle: 'idle', pressed: 'pressed' },
  onPress: step,
  onHold: (button) => {
    step();
    button.enabled = bet.canIncrease();   // disabling it ends the repeat
  },
});
```

## Held states

`setState(name)` holds a declared state whatever the pointer does: `spinning` while the reels
turn, `win` while a total counts up. `setState(null)` gives the look back to the pointer. A held
state wins over `disabled` too, and presses still fire while it is held if the button is enabled.
For a look that should keep its hover and pressed feedback, use a face (`mode`) instead.

## Reactions

```ts
await spin.oneShot('win_flash');          // resolves 'complete' when it has played to its end
```

`oneShot` plays an animation once on the overlay track (one above the highest track a state or
a transition uses), over whatever the button shows. The state does not change and goes on underneath. When the
reaction has played, the button frees the track, so the last frame does not stay on top.

## Several changes at once

Each setter is a change of its own and starts its own transition; the next one replaces it.
`change` applies several together and takes the one transition that fits the whole change:

```ts
spin.mode = 'stop';
spin.enabled = false;                           // the morph was started, then replaced
spin.change({ mode: 'stop', enabled: false });  // one change: the morph, into the stop face's disabled look
```

The `state` event tells what is shown after each change: `spin.on('state', (state, mode) => …)`,
a place for a hover or a press sound.

## A spin button, in full

```ts
import { loadSpine, SpineButton } from '@artubeplate/core/spine';

const spin = new SpineButton(await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: app.ticker }), {
  size: { width: 220, height: 220 },
  hitArea: 'circle',
  mode: 'play',
  states: {
    idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled',
    'stop.idle': 'stop/idle', 'stop.hover': 'stop/hover', 'stop.pressed': 'stop/pressed',
    'auto.idle': 'auto/idle',
    spinning: 'spinning',
  },
  transitions: { '*>pressed': 'press_down', 'pressed>*': 'release', 'play.*>stop.*': 'play_to_stop', 'stop.*>play.*': 'stop_to_play' },
  mixes: [['press_down', 'pressed', 0]],
  onPress: (button) => (button.mode === 'stop' ? game.slamStop() : game.spin()),
});
stage.addChild(spin);

game.on('spinStart', () => spin.change({ mode: game.canSlamStop ? 'stop' : 'play', state: game.canSlamStop ? null : 'spinning' }));
game.on('spinEnd', () => spin.change({ mode: game.autoplay ? 'auto' : 'play', state: null }));
game.on('win', () => void spin.oneShot('win_flash'));
window.addEventListener('keydown', (e) => e.code === 'Space' && spin.press());

// on teardown: the button, its listeners and its skeleton
spin.destroy();
```

## As a HUD skin

The HUD takes a custom look for a button as a `HudButtonSkin`: a view centred on its origin, the
size it was drawn at, and an `update` that is told the pointer state and the face.
`spineButtonSkin` makes one of a button:

```ts
import { loadSpine, SpineButton, spineButtonSkin } from '@artubeplate/core/spine';

const skin = spineButtonSkin(
  new SpineButton(await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: app.ticker }), {
    size: { width: 220, height: 220 },
    states: { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled', 'stop.idle': 'stop/idle', 'auto.idle': 'auto/idle', busy: 'spinning' },
    transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop' },
  }),
);
// As the look of the Silk HUD's spin button. The control's name is `spin`; its `mode` is
// `play`, `stop` or `auto`. Other names: `buy`, `menu`, `autoplay`, `betUp`, `betDown`.
game.silkHud?.setSkin('spin', skin);
// or at start: createArtubeGame({ …, paint: { skins: { spin: skin } } })
```

The HUD then owns the layout, the hit area, the press and the keyboard. The button's own input is
turned off: it takes no part in hit testing, so it cannot swallow the events of the HUD's target
under it, and it never calls `onPress` itself (`hitArea`, `onPress` and `onHold` need not be
given). `skin.destroy()` destroys the button and the skeleton.

| The HUD says | The button shows |
|---|---|
| `state` | That pointer state. |
| `mode` (`'play'`, `'stop'`, `'auto'`; `'on'`, `'off'`) | That face: `stop.hover` before `hover`. |
| `active`, on a control with no face (`mode` is `''`) | The face `active` (`active.idle`, …), if declared. Option `activeMode`. |
| `busy` | The held state `busy`, if declared. Option `busyState`. |

A state and a face that change in the same `update` are one change with one transition.

## Loading

`loadSpine` goes through Pixi's Assets, like the rest of a game's art: it takes aliases or URLs,
calls for the same files share one asset, and `Assets.unload` frees it once the skeletons are
destroyed. Pass `ticker: app.ticker` so that the app's speed and frame cap reach the skeleton.

A game whose manifest lists its Spine files loads them with the bundle. It must call
`registerMarrowAssets()` (from `pixi-marrow`) before that bundle loads, or Assets does not know
what the files are; `loadSpine` then finds them in the cache. Any other way to get a `MarrowSpine`
(`MarrowSpine.load`, `new MarrowSpine(asset)` for many buttons of one rig) works as well: the
button takes the skeleton, not the files.

## Testing without WebGL

The button is written against `SpineLike`, a handful of calls, so a test can pass a Container
that records `play`, `queue` and `stop` and assert on the record
(`packages/core/tests/spine-button.test.ts`). pixi-marrow also poses skeletons under Node with no
renderer: `packages/core/tests/spine-marrow.test.ts` builds a small rig in the test and runs the
button on the real runtime. Both send pointer events through Pixi's own `EventBoundary`, which
needs `import 'pixi.js/events'` outside a browser.

## Good to know

- A one-shot holds its last frame until its track is stopped. The button does that for
  transitions and reactions; an animation the game plays on the skeleton itself is the game's.
- Changing the skin puts every slot back into its setup pose. The button writes its slot
  overrides again afterwards; attachments or tints the game wrote by hand are gone.
- If any state names a `skin`, the states that name none wear the skin the skeleton had when the
  button was made.
- The button sets the skeleton's `defaultMix`, and, for a `disabled` it has to grey itself, the
  skeleton's `tint` and `alpha` (given back when it is enabled again).
- Pixi 8.23 reports no `pointercancel`. A touch the system takes away ends with the finger
  "leaving": the pressed look ends there, and the next press starts fresh.
- `button.spine` is the skeleton, for anything the button does not cover: bones, events,
  `attach`. Tracks the states use belong to the button.
