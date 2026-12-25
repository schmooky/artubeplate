# The Silk HUD

From v3 the bar is painted with [pixi-silk](https://www.npmjs.com/package/pixi-silk) on the game's
own canvas. This page says how that works, what you can change, and how to go back to the HTML bar.

## How it works

Three layers, each doing the one thing it is good at:

1. **open-slot-ui's HTML bar stays mounted.** It is the layout (desktop ribbon, phone upright,
   phone sideways, feature states, safe areas), the input (pointer, keyboard, hold to spin), the
   accessibility tree, and what the play-area measurement reads. A stylesheet scoped to
   `[data-paint="silk"]` makes it invisible without taking it out of layout or
   hit-testing.
2. **A mirror reads what the browser laid out** into a flat list of boxes, texts and glyphs: every
   element with a background, a border or a shadow is a box; every text node is one text per
   line; every `icon-*` span is a glyph (`packages/core/src/hud/mirror.ts`).
3. **pixi-silk paints that list** on the stage's HUD layer: exact anti-aliased shapes, soft
   shadows without filters, text as glyph shapes in the same mesh
   (`packages/core/src/hud/silk-hud.ts`).

Because the picture comes from the DOM, everything you already do to the bar keeps working: the
`--ohm-*` CSS variables theme it, `config.hud` shows and hides its parts, `livesPips` adds its
pips, a game with no buy modes has no coin, and the end-to-end tests still click `#PlaceBetBtn`.

The menu popover, the autoplay panel, the buy sheet, the rules window and the dialogs stay HTML
in this layer. The canvas menu is a separate piece: see [MENU.md](./MENU.md).

## What it costs

- The DOM is read only after something changed: a mutation, a resize, a pointer state, or a CSS
  transition in flight (then every frame for 450 ms, because transitions move things).
- The bar is one `SilkGraphics`; each button is a small container of its own. A group is
  repainted only when its key (what it would draw, in quarter pixels) changed. A press, a tilt
  and the spinning glyph are transforms, never repaints.
- Every painted group is kept as a texture (`theme.cache`, on by default): a frame in which
  nothing changed draws a few sprites and runs no vector shader. In software GL (a headless
  browser) the cached bar measures the same as no bar at all; uncached it costs about a third of
  the frame rate.
- An idle bar does no work per frame beyond one branch. With `pixi: { renderOnDemand: true }` the
  HUD asks for a frame only when it repaints or animates.

`game.silkHud.snapshot()` reports `syncs` (DOM reads) and `repaints` since mount, so a test or a
dev meter can hold the line on both.

## Options

```ts
createArtubeGame({
  // …
  paint: {
    theme: {
      press: 0.94,            // scale of a pressed button (1: no squash)
      hover: 0.08,            // white laid over a hovered button
      spinRate: 0,            // turns per second of the spin glyph while a round runs (0, the default: still)
      glow: null,             // a light behind the spin button: { color, alpha, blur, spread, breathe }
      lift: { color: 0x000000, alpha: 0.35, blur: 6, y: 3 },                     // null: none
      font: 'Montserrat, sans-serif',  // replaces the DOM's font families
      tabularNumbers: true,
      cache: true,            // keep painted groups as textures
    },
  },
});
```

`paint: 'dom'` shows the HTML bar as in 2.x. `?hud=dom` in the URL does it for one launch, which
is the quick way to tell a layout bug (both wrong) from a paint bug (only Silk wrong).

### Recolour or drop anything: `filter`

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

createArtubeGame({ /* … */ paint: { painters: { spin } } });
```

Controls have names, so a game does not deal in element ids: `spin` (its `mode` is `play`,
`stop` or `auto`), `buy`, `menu`, `autoplay`, `betUp`, `betDown`. Any other button goes by its
element id. The bar's own SOUND and TURBO buttons (`GameConfig.barButtons`) are
`BarSoundBtn` and `BarTurboBtn`: plain buttons under `#DataPanel`, so the mirror paints them like
the rest, square, with the glyph of their state (`icon-sound-on` / `icon-sound-off`,
`icon-turbo-off` / `icon-turbo-on` / `icon-super-turbo-on`). Through an autoplay run the autoplay
button carries a square stop glyph (`.AutoplayBtnStop`) over the count.

### A whole skin: `skins`

A skin is any display object behind the `HudButtonSkin` contract. The HUD keeps the input and the
layout; the skin shows the state it is told (`idle`, `hover`, `pressed`, `disabled`, plus the
control's `mode`, `busy` and `active`). A Spine button is the usual one:

```ts
import { SpineButton, spineButtonSkin, loadSpine } from '@artubeplate/core/spine';

const lever = new SpineButton(await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: ctx.app.ticker }), {
  size: { width: 220, height: 220 },
  states: { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'disabled', 'stop.idle': 'stop/idle' },
});
game.silkHud?.setSkin('spin', spineButtonSkin(lever));
```

See [SPINE.md](./SPINE.md) for the button itself.

### Keeping an element HTML

Put `data-silk-keep` on it. It and its subtree are not mirrored and stay visible. Use it for
something outside the CSS subset the mirror reads (a gradient, an `<img>`, a video).

## Controls of your own, from the logic blocks

The stock bar is one arrangement of open-slot-ui's headless logic (`game.hud.ui`). A control
somewhere else on the canvas needs the logic, not the bar:

```ts
import { pressable, watchSignal } from '@artubeplate/core/hud';

const lever = pressable(myLeverView, hud.ui.spin, {
  watch: [hud.ui.locked], // the HUD's input lock also decides whether the lever may be pulled
  onState: (s) => leverSkin.update({ state: s, mode: 'play', busy: false, active: false }),
});
const stop = watchSignal(hud.ui.balance.value, (v) => (balancePill.text = format(v)));
```

`pressable` joins any Pixi display object to a block that can be pressed (`spin`, `betPlus`,
`bonusButton`, a panel toggle): pointer states go in, the block's own "may it be pressed now"
comes out as the `disabled` state. A control's `interactable` is a getter, not a signal:
`pressable` reads it again whenever the control's `state` or a signal in `watch` changes, and
once more at the press, so a locked HUD never fires. `lever.press()` fires it as a tap would, so
the control is testable without a renderer.

## Your own layout

To go further than a skin, switch the stock bar off with `bar: 'own'` and build a bar of your own
from ready blocks (spin, bet stepper, autoplay, turbo, menu, buy, readouts) placed in rows and
columns per orientation, clear of the safe area. The stock controls stay for the keyboard and
screen readers. See [LAYOUT.md](LAYOUT.md).

## Right to left

An Arabic, Hebrew, Persian or Urdu session mirrors the bar. The core reads the session language
(`?lng=`) and sets `dir="rtl"` on the bar's root; a language change follows. Then:

- The HTML bar mirrors. Its flex rows run from the right: the menu button and BALANCE on the right,
  the action box with SPIN on the left. The skin moves what is placed by hand: the buy button hangs off
  the right of the plate, a window closes from the left, a switch is on at the left.
- On a phone held upright the menu button and the buy button swap corners with autoplay, and minus and
  plus swap sides of SPIN.
- On a phone held sideways the SPIN lane, the menu button and the buy button keep their places: the lane
  sits under the right thumb in every language. Only the strip of readouts mirrors.
- The Silk HUD paints the mirrored bar. Boxes follow the HTML layout. Each text line goes to the
  shaper in the order it is written, with its box's direction, so Arabic and Hebrew words and a
  trailing `!` land where the browser put them. An amount stays a left-to-right run: `€1,000.00`.

```ts
createArtubeGame({
  // dir: 'auto'   the default: the session language decides
  // dir: 'ltr'    never mirror
  // dir: 'rtl'    always mirror
  config: { ...config, messages: { ar: { balance: 'الرصيد', win_uc: 'الربح', bet_past: 'الرهان', press_play: 'اضغط للدوران!' } } },
});
```

The bar's words come from `config.messages` under open-slot-ui's keys (`balance`, `win_uc`,
`bet_past`, `press_play`, `feature_buy_action_uc`, `total_win_uc`, `free_spins_label_uc`). A key
the language lacks falls back to English. The font must have the script: name one with the `font`
option, or the system's fallback draws it ([FONTS.md](./FONTS.md)). A game that mounts its own bar
calls `hudDirection(hud, dir)`; `directionOf(language)` from `@artubeplate/core/ui` says which way
a language runs. Storybook: HUD / Right to left.

## What the mirror reads, and what it does not

Reads: flat background colours, corner radii, uniform or per-side borders, box shadows (outer
with blur, inset rings), opacity up the tree, 2D transforms (a tilted or scaled button), the
font, size, weight, colour, letter spacing, `text-transform` and direction of a text, line breaks
as the browser made them, and CSS-mask glyphs (the skin's own as vectors, any other rasterised from the
mask).

Does not read: gradients and background images, `<img>` and `<svg>` elements, pseudo-elements,
`clip-path`, blend modes, filters. Keep such an element HTML (`data-silk-keep`) or paint it with a
`painter`.

## Testing

`game.silkHud.snapshot()` returns the controls (name, mode, state, centre, size), the texts by
element, and the work counters:

```ts
const hud = game.silkHud!.snapshot();
expect(hud.texts.BalanceValue).toBe('€1,000.00');
expect(hud.controls.find((c) => c.name === 'spin')).toMatchObject({ mode: 'play', state: 'idle' });
```

The pure parts (CSS readers, line grouping, prim keys, glyph lookup) are covered by
`packages/core/tests/hud-css.test.ts`. End-to-end tests keep using the DOM selectors: the HTML
bar is still the thing that is clicked.
