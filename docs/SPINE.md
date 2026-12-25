# Spine buttons

`@artubeplate/core/spine` turns a Spine skeleton into a button. It works on its own in a Pixi
scene, or as the look of a HUD button.

```ts
import { loadSpine, SpineButton } from '@artubeplate/core/spine';

const spine = await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: app.ticker });
const spin = new SpineButton(spine, {
  size: { width: 220, height: 220 },
  hitArea: 'circle',
  states: { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled' },
  transitions: { '*>pressed': 'press_down', 'pressed>*': 'release' },
  onPress: () => game.requestSpin(),
});
spin.position.set(960, 900);
stage.addChild(spin);
```

The runtime is [pixi-marrow](https://pixi-marrow.schmooky.dev) (Spine 4.1 to 4.3 on pixi v8), an
optional peer of the core. This entry is the only one that imports it.

```bash
npm i pixi-marrow@^1.1.0
```

pixi-reels 7.0.2 names the same range as its optional peer. pixi-marrow 1 declares Node 24 or
later in `engines`.

| Export | What it is |
|---|---|
| `loadSpine({ skeleton, atlas, ticker })` | Registers pixi-marrow's loaders with Pixi Assets, loads the files, returns the skeleton. |
| `SpineButton` | A Pixi Container around one skeleton, with states, faces (modes), transitions and input. |
| `spineButtonSkin(button)` | The same button as a `HudButtonSkin`: the HUD owns the input, the skeleton shows states. |
| `SpineLike`, `SpineView` | The few skeleton calls a button makes. A `MarrowSpine` is one, and so is a fake in a test. |
| `HudButtonSkin`, `HudButtonState` | The contract between the HUD and a custom button look. |

## Exporting a button skeleton

The button is told which animation is which, so any names work. These are the names the examples
use.

Draw the button around the origin. `size` is the size of the button's body in the skeleton's
units: the default hit area is that rectangle, and a HUD scales the button so that `size` fits its
slot. For a rig drawn with its origin elsewhere, pass `offset: { x, y }`.

A state lasts an unknown time, so its animation loops:

| Animation | The button | Notes |
|---|---|---|
| `idle` | rests | Required. Everything else falls back to it. |
| `hover` | has a mouse over it | Not shown for a finger. |
| `pressed` | is held down | A single key is enough. |
| `disabled` | cannot be pressed | Optional. Without it the idle is shown greyed. |
| `stop/idle`, `stop/hover`, ... | shows another face | One set per face. A face may have fewer states than the first one. |
| `spinning`, `win`, ... | is held in a state of the game's own | Shown until the game lets go. |

A transition plays once, and the loop of the state it leads to is queued behind it:

| Animation | Plays between | Key |
|---|---|---|
| `press_down` | anything and pressed | `'*>pressed'` |
| `release` | pressed and anything | `'pressed>*'` |
| `play_to_stop` | any state of the play face and any of the stop face | `'play.*>stop.*'` |
| `to_disabled` | anything and disabled | `'*>disabled'` |

Rules for the rig:

- Keep lead-ins out of loops, or they play again on every loop. A rig with no separate lead-in can
  use a one-shot state that holds its last frame: `{ animation: 'pressed', loop: false }`.
- What an animation does not key is in the setup pose. Make the setup pose the idle look of the
  first face, and have every animation of another face key what makes it that face.
- Keep the first and last frame of a transition close to the loops around it.
- A reaction (a win flash, a nudge) keys only what it adds. See [Reactions](#reactions).

## States, faces and what is shown

The button shows one state of one face. The state is the one the game holds
([Held states](#held-states)), else `disabled`, else what the pointer says: `pressed`, `hover` or
`idle`. The face is `button.mode`: `'play'`, `'stop'`, `'auto'`, or any name the states are
declared for. The default `''` is the plain states.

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
| `animation` | none | The animation. Without one the state is a look laid over the state it falls back to. |
| `loop` | `true` | `false` plays once and holds the last frame. |
| `mix` | the pair's, else the button's | Seconds to mix into it. |
| `track` | `0` | See [Tracks](#tracks). |
| `speed` | `1` | Playback speed. |
| `skin` | the skin at construction | The skin to wear in this state. |
| `slots` | none | `{ [slot]: { attachment?, tint?, alpha? } }`, restored when the state ends. |

Lookup order:

1. `<mode>.<state>` before `<state>`. In the stop face, hovering shows `stop.hover`.
2. A missing state falls back: pressed to hover to idle, hover to idle, a state of the game's own
   to idle. A missing `disabled` is the idle, greyed (`disabledLook`, default a `0x808080` tint at
   60%).
3. A face keeps to itself. A stop face with no `stop.pressed` shows `stop.hover`, then
   `stop.idle`, not the first face's `pressed`. A mode with no states of its own is the plain
   states.

A state without an animation:

```ts
disabled: { slots: { icon: { tint: 0x666666 }, glow: { alpha: 0 } } }   // the idle loop, with these slots changed
```

Slot overrides are written once, when the state starts. An animation that keys the same slot
writes over them. Every name (animations, skins, slots) is checked against the skeleton when the
button is made, and a typo throws there.

### Tracks

A state on a higher track is laid over the fallback below it, for pointer feedback that every
face shares:

```ts
states: {
  idle: 'idle', 'stop.idle': 'stop/idle',          // the faces, on track 0
  hover: { animation: 'glow', track: 1 },           // over whichever face is showing
  pressed: { animation: 'squash', track: 1 },
}
```

Leaving such a state fades its track out over `mix` seconds. The face below is not restarted.
Animations for a higher track key only what they add.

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

When several keys fit a change, the most specific wins: a state of a face, then a whole face, then
a state, then `*`. The two sides add up, and a tie goes to the key that says more about where it
leads. A new change during a transition replaces it at once.

Faces are compared by `mode`, so name the first face if it morphs. With `mode: 'play'` and no
`play.*` states, the plain states are shown and `'play.*>stop.*'` still matches.

## Mixes

```ts
mix: 0.1,
mixes: [['hover', 'idle', 0.25], ['press_down', 'pressed', 0]],
```

`mix` (default 0.1 s) becomes the skeleton's `defaultMix`. `mixes` sets single pairs by animation
name, through the runtime's `setMix`. A state's or a transition's own `mix` wins over both.

## Input and hit testing

pixi-marrow has no hit test of its own (bounding box attachments are not read). The button is
pressable where its `hitArea` says:

| `hitArea` | The pressable area |
|---|---|
| `'rect'` (default) | The rectangle of `size`, around the origin. |
| `'circle'` | The circle inside it. |
| any Pixi hit area | `new Circle(0, 0, 130)`, `new Ellipse(...)`, `new Polygon(...)`, or `{ contains(x, y) }`, in the button's own units. |

| Input | Behaviour |
|---|---|
| A press | Pointer down on the button and up on it: `onPress(button)` and a `press` event. Letting go off the button is no press. Coming back with the pointer still down arms it again. Only the primary button counts. |
| A finger | Does not hover. `hover` is for a mouse or a pen. |
| `enabled = false` | Shows the disabled look and ignores the pointer and `press()`. A press under way is dropped. Enabled again under a resting mouse, it shows `hover` at once. |
| `press()` | A press from code, for a key binding or a test. It fires like a pointer press and shows the pressed look for a moment. The button listens to no keys itself. |
| A handler that sets the mode | The press handler runs before the release is shown, so `onPress: (b) => (b.mode = 'stop')` gets one transition, from pressed in the old face to the new one. |

Hold to repeat, for a bet stepper: `onHold(button)` is called after `holdDelay` (400 ms), then
every `holdInterval` (100 ms) while the button is held. It stops when the button is let go, dragged
off or disabled. A press that repeated does not also press on release.

## Held states

`setState(name)` holds a declared state whatever the pointer does: `spinning` while the reels
turn, `win` while a total counts up. `setState(null)` gives the look back to the pointer. A held
state wins over `disabled`, and presses still fire while it is held if the button is enabled. For
a look that keeps its hover and pressed feedback, use a face (`mode`).

## Reactions

```ts
await spin.oneShot('win_flash');          // resolves 'complete' when it has played to its end
```

`oneShot` plays an animation once on the overlay track (one above the highest track a state or a
transition uses). The state goes on underneath, and the button frees the track afterwards.

## Several changes at once

Each setter starts its own transition, and the next one replaces it. `change` applies several
together and takes the one transition that fits the whole change:

```ts
spin.mode = 'stop';
spin.enabled = false;                           // the morph was started, then replaced
spin.change({ mode: 'stop', enabled: false });  // one change: the morph, into the stop face's disabled look
```

The `state` event tells what is shown after each change: `spin.on('state', (state, mode) => ...)`.

## As a HUD skin

```ts
import { loadSpine, SpineButton, spineButtonSkin } from '@artubeplate/core/spine';

const skin = spineButtonSkin(
  new SpineButton(await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: app.ticker }), {
    size: { width: 220, height: 220 },
    states: { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled', 'stop.idle': 'stop/idle', 'auto.idle': 'auto/idle', busy: 'spinning' },
    transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop' },
  }),
);
game.silkHud?.setSkin('spin', skin);
// or at start: createArtubeGame({ ..., paint: { skins: { spin: skin } } })
```

The control's name is `spin`, and its `mode` is `play`, `stop` or `auto`. Other names: `buy`,
`menu`, `autoplay`, `betUp`, `betDown`.

The HUD owns the layout, the hit area, the press and the keyboard. The button takes no part in hit
testing and does not call `onPress`, so `hitArea`, `onPress` and `onHold` need not be given.
`skin.destroy()` destroys the button and the skeleton.

| The HUD says | The button shows |
|---|---|
| `state` | That pointer state. |
| `mode` (`'play'`, `'stop'`, `'auto'`, `'on'`, `'off'`) | That face: `stop.hover` before `hover`. |
| `active`, on a control with no face (`mode` is `''`) | The face `active` (`active.idle`, ...), if declared. Option `activeMode`. |
| `busy` | The held state `busy`, if declared. Option `busyState`. |

A state and a face that change in the same `update` are one change with one transition.

## Loading

`loadSpine` goes through Pixi's Assets. It takes aliases or URLs, and `Assets.unload` frees the
asset once the skeletons are destroyed. Pass `ticker: app.ticker` so that the app's speed and
frame cap reach the skeleton.

A game whose manifest lists its Spine files loads them with the bundle. Call
`registerMarrowAssets()` (from `pixi-marrow`) before that bundle loads. `loadSpine` then finds the
files in the cache. The button takes the skeleton, not the files, so `MarrowSpine.load` or
`new MarrowSpine(asset)` (many buttons of one rig) work too.

## Testing without WebGL

`packages/core/tests/spine-button.test.ts` passes a `SpineLike` fake that records `play`, `queue`
and `stop`. `packages/core/tests/spine-marrow.test.ts` runs the button on pixi-marrow under Node
with no renderer. Both send pointer events through Pixi's `EventBoundary`, which needs
`import 'pixi.js/events'` outside a browser.

## Good to know

- An animation the game plays on the skeleton itself is the game's to stop. A one-shot holds its
  last frame until its track is stopped.
- Changing the skin puts every slot back into its setup pose. The button writes its slot overrides
  again afterwards. Attachments or tints the game wrote by hand are gone.
- If any state names a `skin`, the states that name none wear the skin the skeleton had when the
  button was made.
- The button sets the skeleton's `defaultMix`. For a `disabled` it has to grey itself, it also
  sets the skeleton's `tint` and `alpha`, and gives them back when enabled again.
- Pixi reports no `pointercancel`. A touch the system takes away ends as the finger leaving: the
  pressed look ends there, and the next press starts fresh.
- `button.spine` is the skeleton, for anything the button does not cover: bones, events, `attach`.
  Tracks the states use belong to the button.
- `spin.destroy()` destroys the button, its listeners and its skeleton.
