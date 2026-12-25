# Your own layout

`bar: 'own'` switches the stock bar off. Lay out a bar of your own from ready blocks, per
orientation, clear of a notch. To restyle the stock bar instead, see [SILK_HUD.md](SILK_HUD.md).

```ts
import { createArtubeGame } from '@artubeplate/core';
import {
  BlockLayout, autoplayButton, betStepper, buyButton, menuButton, readout, spinButton, turboButton,
} from '@artubeplate/core/hud';

createArtubeGame({
  config,
  interpretBook,
  bar: 'own', // the stock bar is not drawn and takes no taps
  mountView: async (host, ctx) => {
    const hud = ctx.hud!;
    const invalidate = () => ctx.stage?.invalidate();
    const o = { invalidate };

    const bar = new BlockLayout({ hud, invalidate });
    bar.add([readout(hud, 'balance', o), readout(hud, 'win', o)], {
      landscape: { anchor: 'top-left', direction: 'column', gap: 10 },
      portrait: { anchor: 'top' },
    });
    bar.add([menuButton(hud, o)], { landscape: { anchor: 'top-right' }, portrait: { anchor: 'top-left', offsetY: 84 } });
    bar.add([betStepper(hud, o)], { landscape: { anchor: 'bottom-left' }, portrait: { anchor: 'bottom', offsetY: -150 } });
    bar.add([autoplayButton(hud, o), spinButton(hud, o), turboButton(hud, o)], {
      gap: 22,
      landscape: { anchor: 'right', direction: 'column' },
      portrait: { anchor: 'bottom', gap: 40 },
    });
    bar.add([buyButton(hud, o)], { landscape: { anchor: 'left' }, portrait: { anchor: 'top-right', offsetY: 84 } });
    ctx.stage!.hud.addChild(bar);

    return view; // your scene, as always
  },
});
```

The blocks are in `@artubeplate/core/hud`, the safe area in `@artubeplate/core/scenes`. Story:
HUD, "Build your own bar".

## Turning the stock bar off

With `bar: 'own'` in `createArtubeGame`:

- The stock bar's parts get `filter: opacity(0)` and `pointer-events: none`. A tap anywhere on the
  canvas reaches your blocks.
- The Silk HUD still paints the top strip (`#CoreOverlay`: clock, game name, RTP, session timer).
- The play area (`hudPlayArea`) is the whole host.
- `?hud=dom` in the URL brings the stock bar back for one launch.

`paint: { filter: () => null }` hides the paint only, and the invisible HTML bar still catches
taps. For a HUD you mount yourself, call `hideStockBar(hud)` from `@artubeplate/core/hud`. It
returns the undo.

### What stays, for the keyboard and screen readers

The stock controls stay in the DOM, in layout and in the accessibility tree, with their names:

- A screen reader finds and presses Spin, Bet up, Bet down, Autoplay and Menu.
- Space spins, the arrows step the bet, Escape closes a panel.
- With `hudOptions: { focus: true }` Tab walks the stock controls. The browser's focus outline is
  on the hidden stock button, so the block that stands for it draws a ring (`view.focused`). The
  default faces do. A painter of yours should too.
- The panels stay HTML: the autoplay sheet, the buy sheet, the HTML menu, the dialogs, anything
  marked `data-silk-keep`.

## The blocks

Each block is a pixi `Container`, centred on its origin, with a `size` in design units and a hit
box of that size. It calls the logic the stock button calls and is disabled when the stock button
is, the HUD's input lock included.

| Block | What a press does | `view.mode` |
| --- | --- | --- |
| `spinButton(hud)` | Spins. Slam stops a round, during autoplay too (the autoplay button ends the run). Starts the run picked in the open autoplay sheet. | `play`, `stop`, `auto`, `start` |
| `betUpButton(hud)`, `betDownButton(hud)` | One step up or down the bet ladder. | |
| `betStepper(hud)` | Down, the bet, up, as one piece (`.down`, `.value`, `.up`). | |
| `autoplayButton(hud)` | Opens and closes the autoplay sheet. Stops a run. Hidden where autoplay is off. | `on`, `off` |
| `turboButton(hud)` | Takes the next speed (turbo, super turbo, off). Hidden where turbo is banned. | the speed's id, `off` |
| `soundButton(hud)` | Switches the sound off and on. It is the menu's SOUND switch, saved with it. | `on`, `off` |
| `menuButton(hud)` | Opens and closes the menu. | |
| `buyButton(hud)` | Opens the buy sheet. Turns an active bet modifier off. Hidden without a buy feature. | `buy`, `disable` |
| `readout(hud, 'balance')` | A caption over a value: `balance`, `bet`, `win`, `totalWin`, `freeSpins`, `freeRounds`. | |
| `messageLine(hud)` | The HUD's message line (PRESS PLAY TO SPIN!). Hidden while there is none. | |
| `customBlock(spec)` | A control of your own: what it watches, reads and does. | yours |

`hudBlocks(hud, { faces, sizes, invalidate })` makes all of them at once except `soundButton`.
Artube's checklist asks for a SOUND and a TURBO button in the interface. The stock bar has both
(`GameConfig.barButtons`), so a bar of your own needs both too.

Block options: `face`, `size`, `press` (the squash while pressed), `onView`, `onPress`, `action`
(replaces what a press does), `invalidate`. Methods: `press()` (fires as a tap would, false while
disabled), `setFace(face)` (no argument: the stock face back), `setHidden(true)`, `refresh()`.

Readout options: `caption` (a word of your own, or `false`), `format`, `plate` (a `drawPanel`
style, or `false`), `captionStyle`, `valueStyle`, `hideZero`. Its `caption` and `value` are pixi
Texts you can restyle.

### Faces

A face is the look of a block:

| Face | What to pass |
| --- | --- |
| A painter | `(g, view) => void`, drawing into a `SilkGraphics` centred on the block. A Silk HUD `HudPainter` works as it is. Return `false` to draw the stock face. |
| A skin | `{ view, size, update(view), destroy() }`: a `HudButtonSkin` (a Spine button, [SPINE.md](SPINE.md)) or anything shaped like it. It is scaled so `size` fits the block. |
| One display object | A Sprite, a Graphics, a Spine. It is dimmed while disabled. Drive the rest from `onView`. |
| One display object per state | `{ idle, hover?, pressed?, disabled? }` |

```ts
spinButton(hud, {
  face: (g, v) => {
    const r = v.width / 2;
    g.circle(0, 0, r).fill(v.state === 'disabled' ? 0x3a3d44 : 0xffc529);
    if (v.mode === 'stop') g.rect(-r / 3, -r / 3, r / 1.5, r / 1.5).fill(0x15181e);
    if (v.focused) g.circle(0, 0, r + 6).stroke({ width: 3, color: 0xffffff });
  },
});
```

What the face is told (`BlockView`): `state` (`idle`, `hover`, `pressed`, `disabled`), `mode`,
`busy` (a round or a run is going), `active` (its panel is open, its switch is on), `value` (the
rounds left, the free spins left, the buy word), `focused`, `width` and `height`. A painter runs
only when one of these changed.

### A block of your own

```ts
const maxBet = customBlock(
  {
    name: 'maxBet',
    watch: [ui.betPlus.state, ui.betStepper.index, ui.locked],
    read: () => ({ enabled: ui.betPlus.interactable }), // the top of the ladder, a round, the lock
    press: () => ui.betStepper.setIndex(ui.betStepper.count - 1),
    size: { width: 96, height: 64 },
  },
  { face: myMaxBetSprite },
);
```

`read` may also say `shown`, `mode`, `active`, `busy` and `value`.

## The layout

`new BlockLayout(options)` is a layer for the stage's HUD layer (`ctx.stage.hud`). Its units are
design units: a 1280 x 720 screen (720 x 1280 upright) is scaled to fit the viewport, within
`scaleRange` (default 0.6 to 1.5). The anchors are the viewport's real edges, not the design's.

`add(items, layouts)` holds the items together at an anchor and returns the group. A layout:

| Option | Default | What it does |
| --- | --- | --- |
| `anchor` | `bottom` | `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right`. The group's same point sits there. |
| `direction` | `row` | or `column`. |
| `gap` | 16 | Room between items. |
| `align` | `center` | `start` or `end`: where narrower items sit across the group. |
| `margin` | 24 | Room from the box's edges. A number or `{ top, right, bottom, left }`. |
| `offsetX`, `offsetY` | 0 | Design units from the anchor. |
| `scale` | 1 | Scale of the group. |
| `spread` | | `true`: the items spread along the whole free length. A number: along that many units. |
| `fit` | true | Shrinks the group when it does not fit. It does not grow it. |
| `hidden` | | Not shown in this orientation. |

Put the shared values at the top and what changes under `portrait` and `landscape`:
`{ gap: 22, landscape: { anchor: 'right', direction: 'column' }, portrait: { anchor: 'bottom' } }`.

An item may be any display object. A block knows its size, anything else is measured around its
bounds. A block that hides itself (no buy feature, turbo banned) leaves no gap.

| `BlockLayout` option | Default | What it does |
| --- | --- | --- |
| `hud` | | Hides the layer with the HUD: the intro, a replay, `hudState: 'hidden'`. |
| `safeArea` | the page's | `null` for none. |
| `viewport` | the window | For a canvas that does not fill the window: `stageViewport(stage)`. |
| `design` | 1280 x 720, 720 x 1280 upright | The design screen. |
| `scaleRange` | `[0.6, 1.5]` | Limits of the scale. |
| `clearStrip` | on | Keeps groups under the HUD's top strip. |
| `invalidate` | | Called when a frame is needed. |

The layer emits `layout` with the orientation and the box after every layout. `relayout()` places
everything again.

The math is pure and exported: `stack(sizes, options)`, `placeGroup(box, sizes, layout)`,
`anchorFraction(anchor)`, `groupLayoutFor(layouts, orientation)`.

## Safe areas

The browser reports a notch, rounded corners and the home bar as CSS `env(safe-area-inset-*)`,
only on a page whose viewport meta has `viewport-fit=cover`.

```ts
import { safeArea, safeViewport, SmartContainer } from '@artubeplate/core/scenes';

const area = safeArea();        // shared, kept current on resize and rotation
area.insets;                    // { top, right, bottom, left }, CSS pixels
area.subscribe((insets) => {}); // on every change
area.simulate({ left: 47 });    // fake a notch on a desktop; null for the real insets
```

| User | How it uses the insets |
| --- | --- |
| `BlockLayout` | Keeps every group out of them by default. |
| `SmartContainer` | Takes `safeArea` and `pinIn`. With `pinIn: 'viewport'`, `pinChildAt` aligns to the screen's real edges, minus the insets. With only `safeArea`, the design box is cut by the insets. `safeBox` and `viewportBox` give the rects in the container's units. |
| `safeViewport()` | A `SmartViewport` of the window minus the insets and an optional `margin`. A SmartContainer laid out in it fits inside the safe area. |

`pinPosition(args, orientation, box)` takes any box with `x` and `y`, such as a `safeBox`.

Keep the scene in the whole viewport and put only the controls in the safe area.

Helpers: `insetRect(rect, insets)`, `insetsIn(insets, scale)` (CSS pixels to design units),
`toInsets(n)`, `createSafeArea({ read, screen })` (one of your own, for a story or a test).

## Limits

- The buy and autoplay sheets and the HTML menu are the stock ones, where the stock bar puts them.
  On a phone the autoplay sheet covers the screen and its count chips start the run.
- A tap outside the autoplay sheet or the menu closes it first. A block under that tap gets
  `tap.closedPanel` in `press`: the menu button then does nothing more, and spin starts the run
  picked in the sheet.
- After a finger tap on a block, the browser's late click to the HTML under the finger is dropped,
  so a sheet the tap opened is not closed by it.
- The insets are the window's. The layout takes the canvas to start at the window's top-left.
- Hold to spin is not wired. A tap is one spin.
- With render on demand, pass `invalidate`, or a block changes and the frame does not.
