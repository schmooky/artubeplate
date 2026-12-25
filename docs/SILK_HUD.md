# The Silk HUD

The bar is painted with [pixi-silk](https://www.npmjs.com/package/pixi-silk) on the game's canvas.
Change its look with `paint`:

```ts
createArtubeGame({
  // ...
  paint: {
    theme: { press: 0.94, font: 'Montserrat, sans-serif' },
    filter: (p) => (p.source === 'Clock' ? null : p),
    painters: { spin: mySpinPainter },
  },
});
```

`paint: 'dom'` shows the HTML bar instead. `?hud=dom` in the URL does it for one launch: a bug that
shows in both is a layout bug, a bug only in Silk is a paint bug.

## How it works

| Layer | What it does | Code |
| --- | --- | --- |
| open-slot-ui's HTML bar | Stays mounted and invisible (a stylesheet scoped to `[data-paint="silk"]`). It is the layout, the input (pointer, keyboard, hold to spin), the accessibility tree and what the play area measurement reads. | |
| The mirror | Reads what the browser laid out into a flat list. An element with a background, a border or a shadow is a box. A text node is one text per line. An `icon-*` span is a glyph. | `packages/core/src/hud/mirror.ts` |
| pixi-silk | Paints that list on the stage's HUD layer: shapes, shadows without filters, text as glyph shapes in the same mesh. | `packages/core/src/hud/silk-hud.ts` |

The picture comes from the DOM, so the `--ohm-*` CSS variables theme it, `config.hud` shows and
hides its parts, and end to end tests still click `#PlaceBetBtn`. A game with no buy modes has no
buy button.

The menu popover, the autoplay panel, the buy sheet, the rules window and the dialogs stay HTML.
The canvas menu is a separate piece: [MENU.md](./MENU.md).

## What it costs

- The DOM is read only after a mutation, a resize, a pointer state change, or during a CSS
  transition (then every frame for 450 ms).
- The bar is one `SilkGraphics`, and each button is a small container of its own. A group is
  repainted only when its key (what it would draw, in quarter pixels) changed. A press, a tilt
  and the spinning glyph are transforms.
- Every painted group is kept as a texture (`theme.cache`, on by default). In software GL (a
  headless browser) the cached bar measures the same as no bar. Uncached it costs about a third of
  the frame rate.
- With `pixi: { renderOnDemand: true }` the HUD asks for a frame only when it repaints or
  animates.

`game.silkHud.snapshot()` reports `syncs` (DOM reads) and `repaints` since mount.

## Options

The studio theme file sets `press`, `hover` and `spinRate` for you: [THEME.md](./THEME.md).

| `paint.theme` | Default | What it does |
| --- | --- | --- |
| `press` | `0.94` | Scale of a pressed button. 1: no squash. |
| `hover` | `0.08` | White laid over a hovered button. |
| `spinRate` | `0` | Turns per second of the spin glyph while a round runs. 0: still. |
| `glow` | `null` | A light behind the spin button: `{ color, alpha, blur, spread, breathe }`. |
| `lift` | `{ color: 0x000000, alpha: 0.35, blur: 6, y: 3 }` | The shadow under a button. `null`: none. |
| `font` | the DOM's families | Replaces the DOM's font families. |
| `tabularNumbers` | `true` | Digits of equal width. |
| `cache` | `true` | Keeps painted groups as textures. |

### Recolour or drop a prim: `filter`

Every prim passes through `filter` before it is painted. Return a changed copy, or `null` to drop
it. `prim.source` is the element it came from (`BalanceValue`, `ActionPanel`), `prim.owner` the
button it belongs to.

```ts
paint: {
  filter: (p) => {
    if (p.kind === 'box' && p.source === 'ActionPanel') return { ...p, radius: 16, fill: { color: 0x101418, alpha: 0.9 } };
    if (p.kind === 'text' && p.source === 'WinAmountValue') return { ...p, fill: { color: 0xffc529, alpha: 1 } };
    if (p.source === 'Clock') return null;
    return p;
  },
}
```

### A custom face: `painters`

A painter draws one control into a `SilkGraphics` whose origin is the control's centre. It is
called only when the control's state or its mirrored look changed.

```ts
import type { HudPainter } from '@artubeplate/core/hud';

const spin: HudPainter = (g, c) => {
  const r = c.width / 2;
  g.circle(0, 0, r).fill({ color: c.state === 'disabled' ? 0x333333 : 0xffc529 });
  g.circle(0, 0, r - 6).stroke({ width: 3, color: 0x000000, alpha: 0.4 });
  if (c.mode === 'stop') g.roundRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6, 4).fill(0x000000);
  else g.triangle(-r * 0.25, -r * 0.35, -r * 0.25, r * 0.35, r * 0.4, 0, 3).fill(0x000000);
};

createArtubeGame({ /* ... */ paint: { painters: { spin } } });
```

Named controls: `spin` (its `mode` is `play`, `stop` or `auto`), `buy`, `menu`, `autoplay`,
`betUp`, `betDown`. Any other button goes by its element id. The bar's SOUND and TURBO buttons
(`GameConfig.barButtons`) are `BarSoundBtn` and `BarTurboBtn`, plain buttons under `#DataPanel`
with the glyph of their state (`icon-sound-on` / `icon-sound-off`, `icon-turbo-off` /
`icon-turbo-on` / `icon-super-turbo-on`). During an autoplay run the autoplay button carries a
square stop glyph (`.AutoplayBtnStop`) over the count.

### A whole skin: `skins`

A skin is any display object behind the `HudButtonSkin` contract. The HUD keeps the input and the
layout. The skin shows the state it is told: `idle`, `hover`, `pressed`, `disabled`, and the
control's `mode`, `busy` and `active`. A Spine button ([SPINE.md](./SPINE.md)):

```ts
import { SpineButton, spineButtonSkin, loadSpine } from '@artubeplate/core/spine';

const lever = new SpineButton(await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: ctx.app.ticker }), {
  size: { width: 220, height: 220 },
  states: { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled', 'stop.idle': 'stop/idle' },
});
game.silkHud?.setSkin('spin', spineButtonSkin(lever));
```

### Keeping an element HTML

Put `data-silk-keep` on it. It and its subtree are not mirrored and stay visible.

## Controls of your own, from the logic blocks

A control elsewhere on the canvas joins open-slot-ui's headless logic (`game.hud.ui`):

```ts
import { pressable, watchSignal } from '@artubeplate/core/hud';

const lever = pressable(myLeverView, hud.ui.spin, {
  watch: [hud.ui.locked], // the HUD's input lock also decides whether the lever may be pulled
  onState: (s) => leverSkin.update({ state: s, mode: 'play', busy: false, active: false }),
});
const stop = watchSignal(hud.ui.balance.value, (v) => (balancePill.text = format(v)));
```

`pressable` joins any Pixi display object to a logic block that can be pressed (`spin`, `betPlus`,
`bonusButton`, a panel toggle). The block's `interactable` is a getter, not a signal. `pressable`
reads it again when the block's `state` or a signal in `watch` changes, and once more at the
press. `lever.press()` fires it as a tap would, without a renderer.

## Your own layout

`bar: 'own'` switches the stock bar off for a bar built from ready blocks: [LAYOUT.md](LAYOUT.md).

## Right to left

An Arabic, Hebrew, Persian or Urdu session mirrors the bar. The core reads the session language
(`?lng=`) and sets `dir="rtl"` on the bar's root. A language change follows.

| Screen | What mirrors |
| --- | --- |
| Desktop | The flex rows run from the right: the menu button and BALANCE on the right, the action box with SPIN on the left. The buy button hangs off the right of the plate, a window closes from the left, a switch is on at the left. |
| Phone held upright | The menu button and the buy button swap corners with autoplay. Minus and plus swap sides of SPIN. |
| Phone held sideways | Only the strip of readouts. The SPIN lane, the menu button and the buy button keep their places. |

Each text line goes to the shaper in the order it is written, with its box's direction. An amount
stays a left to right run: `€1,000.00`.

```ts
createArtubeGame({
  // dir: 'auto'   the default: the session language decides
  // dir: 'ltr'    no mirroring
  // dir: 'rtl'    always mirror
  config: { ...config, messages: { ar: { balance: 'الرصيد', win_uc: 'الربح', bet_past: 'الرهان', press_play: 'اضغط للدوران!' } } },
});
```

The bar's words come from `config.messages` under open-slot-ui's keys (`balance`, `win_uc`,
`bet_past`, `press_play`, `feature_buy_action_uc`, `total_win_uc`, `free_spins_label_uc`). A key
the language lacks falls back to English. The font must have the script: name one with the `font`
option, or the system's fallback draws it ([FONTS.md](./FONTS.md)). A game that mounts its own bar
calls `hudDirection(hud, dir)`. `directionOf(language)` from `@artubeplate/core/ui` says which way
a language runs. Storybook: HUD, "Right to left".

## What the mirror reads, and what it does not

| Reads | Does not read |
| --- | --- |
| Flat background colours, corner radii, uniform or per side borders | Gradients and background images |
| Box shadows (outer with blur, inset rings), opacity up the tree | `<img>` and `<svg>` elements |
| 2D transforms (a tilted or scaled button) | Pseudo elements, `clip-path` |
| Font, size, weight, colour, letter spacing, `text-transform` and direction of a text, line breaks as the browser made them | Blend modes, filters |
| CSS mask glyphs (the skin's own as vectors, any other rasterised from the mask) | |

Keep an element the mirror cannot read as HTML (`data-silk-keep`) or paint it with a `painter`.

## Testing

`game.silkHud.snapshot()` returns the controls (name, mode, state, centre, size), the texts by
element, and the counters:

```ts
const hud = game.silkHud!.snapshot();
expect(hud.texts.BalanceValue).toBe('€1,000.00');
expect(hud.controls.find((c) => c.name === 'spin')).toMatchObject({ mode: 'play', state: 'idle' });
```

The pure parts (CSS readers, line grouping, prim keys, glyph lookup) are tested in
`packages/core/tests/hud-css.test.ts`. End to end tests click the DOM selectors of the HTML bar.
