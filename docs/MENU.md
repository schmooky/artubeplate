# The canvas menu

The game's menu (settings, paytable, rules) is drawn with
[pixi-silk](https://www.npmjs.com/package/pixi-silk) on the game's canvas, with the game frozen
into one picture behind it. It is in `@artubeplate/core/menu`, in a chunk of its own.
`createArtubeGame` mounts it by default when the kit owns the Pixi stage.

```ts
createArtubeGame({
  menu: 'silk',                       // the default
  // menu: 'dom',                     // open-slot-ui's HTML menu
  // menu: { theme: { color: { accent: 0xffd36b } }, freeze: { blur: 20 }, sections: (defaults) => [...defaults, mine] },
});
```

- `?menu=dom` in the URL gives the HTML menu for one launch.
- The mounted menu is `game.silkMenu`: `open('rules')`, `close()`, `isOpen`.
- The core calls the view's `onFreeze(true)` when the menu opens and `onFreeze(false)` when it
  closes.

On a stage of your own:

```ts
import { mountSilkMenu } from '@artubeplate/core/menu';

const menu = mountSilkMenu(stage, hud, { onFreeze: (frozen) => scene.setIdle(!frozen) });
menu.unmount();   // when the game is torn down
```

It builds the sections the HTML menu shows, binds every row to the HUD's controls, opens when the
menu button is pressed, and hides the HTML popover it replaces.

## While a round runs

`busy` says when a round is running. `whenBusy` says what `open()` does then:

| `whenBusy` | `open()` during a round |
| --- | --- |
| `'refuse'` | Returns false. The default. |
| `'defer'` | Opens when the round is over. `menu.pending` is true in between. |
| `'open'` | Opens. |

With `refuse` or `defer`, a menu that is open when a round starts closes itself.

`createArtubeGame` uses `busy: () => stores.ui.spinning.get()` and `whenBusy: 'defer'`. Between
the rounds of an autoplay run or a free rounds campaign the menu opens at once, and the run waits
for it to close.

A bare `mountSilkMenu` refuses while the HUD's root has `data-round-busy`: a round, an autoplay
run or a free rounds campaign.

## Where it draws

The menu draws on `stage.modal` (z-index 1500): above the game and the HUD layer, below the dev
isles.

## What it replaces, and what stays HTML

`mountSilkMenu` sets `data-menu="silk"` on the HUD's root (`#open-slot-ui`) and adds one
stylesheet (`<style id="artubeplate-silk-menu">`) scoped to that attribute. `unmount()` removes
both.

| Piece | With the canvas menu |
| --- | --- |
| `#MainMenu` | Replaced by the SETTINGS section. Hidden by the stylesheet. |
| `#GameInfoWindow` | Replaced by the PAYTABLE and RULES sections. Hidden by the stylesheet. `info: false` keeps it HTML. |
| `button#MainMenuToggle`, the info button | Unchanged. They toggle `ui.mainMenuPanel` and `ui.settingsPanel`, and the canvas menu follows those panels. |
| `#BetHistoryWindow` | Stays HTML. The HISTORY row closes the canvas menu and opens it. |
| `#DialogWindow`, notices | Stay HTML. Opening one closes the canvas menu. |
| `#FeatureBuyWindow`, the autoplay picker | Stay HTML. Opening the autoplay picker closes the canvas menu. |

While the canvas menu is open the root also has `data-menu-open`: the HUD is transparent and
takes no pointer input.

### The rules audit

open-slot-ui checks the rules against the session's facts: every mode's RTP and price, the max
win, the free spins, the controls. `audit: true` puts the findings at the top of the RULES
section as warning callouts. `createArtubeGame` turns it on when the game plays on the mock.

## The section model

```ts
import { createSilkMenu, menuValue, rich, type MenuSection } from '@artubeplate/core/menu';

const sound = menuValue(true);
const volume = menuValue(0.7);

const sections: MenuSection[] = [
  {
    id: 'settings',
    title: 'Settings',
    icon: 'settings',
    content: [
      { type: 'toggle', id: 'sound', label: 'Sound', icon: { on: 'sound', off: 'sound-off' }, value: sound },
      { type: 'slider', id: 'volume', label: 'Volume', value: volume, enabled: sound },
      { type: 'divider' },
      { type: 'action', id: 'history', label: 'Bet history', icon: 'history', closes: true, onPress: openHistory },
    ],
  },
  {
    id: 'paytable',
    title: 'Paytable',
    icon: 'paytable',
    content: [
      { type: 'heading', text: 'Symbols' },
      {
        type: 'table',
        columns: ['3', '4', '5'],
        rows: [
          { image: 'symbols/crown.png', label: 'Crown', cells: ['2×', '10×', '50×'] },
          { image: crownTexture, label: 'Ruby', cells: ['1×', '5×', '25×'] },
        ],
      },
    ],
  },
  {
    id: 'rules',
    title: 'القواعد',
    icon: 'rules',
    dir: 'rtl',
    content: [
      { type: 'heading', text: 'طريقة اللعب' },
      { type: 'list', ordered: true, items: ['اختر قيمة الرهان.', 'اضغط على زر الدوران.', rich('الحد الأقصى للفوز هو **5,000×** من الرهان.')] },
      { type: 'callout', tone: 'warning', title: 'تنبيه', text: 'أي عطل يلغي جميع الأرباح والجولات.' },
      { type: 'paragraph', tone: 'small', dir: 'ltr', text: 'RTP 96.50%. Malfunction voids all pays and plays.' },
    ],
  },
];

const menu = createSilkMenu(stage, { sections, title: 'My Slot' });
menu.open('rules');
```

### Blocks

| `type` | What it is | Fields |
| --- | --- | --- |
| `heading` | A heading, level 1 to 3. | `text`, `level`, `align` |
| `paragraph` | A string, or rich text. | `text`, `tone` (`body`, `dim`, `small`), `align` |
| `list` | Bulleted or numbered items, each plain or rich. | `items`, `ordered`, `markers` |
| `table` | Rows of a picture, a name and cells. | `columns`, `rows` (`image`, `label`, `cells`), `imageSize`, `align`, `wrap` |
| `image` | A picture, alone or beside a title and text. | `source`, `width`, `height`, `alt`, `caption`, `title`, `text`, `side`, `align` |
| `toggle` | A switch bound to a boolean. | `label`, `hint`, `icon`, `value`, `enabled` |
| `slider` | A track bound to a number. | `label`, `hint`, `icon`, `value`, `min`, `max`, `step`, `format`, `enabled` |
| `choice` | One of several, as segments, or as rows when the captions are long. | `label`, `options`, `value`, `enabled` |
| `action` | A row or a filled button with a callback. | `label`, `hint`, `icon`, `onPress`, `closes`, `tone` (`row`, `accent`, `danger`), `enabled` |
| `callout` | A framed note. | `title`, `text`, `tone` (`info`, `accent`, `warning`) |
| `group` | Blocks under a small title, optionally in columns. | `title`, `content`, `columns` |
| `divider`, `spacer` | A rule, a gap. | `size` |
| `custom` | Your own drawing or display object in a reserved box. | `height`, `width`, `align`, `paint(g, ctx)`, `build(ctx)`, `alt` |

Every block may carry an `id` and a `dir`.

A picture source is a Pixi `Texture`, a URL or an asset alias, a `Container` of your own, or a
function that makes one. A `Container` you hand over stays yours. The menu does not destroy it.

A `custom` block reserves `height`, a number or a function of the column's width. `paint` draws
into the band's shared graphics and adds no draw call. `build` adds a display object. Give the
block an `alt` for the hidden dialog.

### Rich text

A paragraph, a list item, a callout and an image's text take a string or a list of spans:

```ts
{ text: 'three scatters', bold: true }
{ text: 'really', italic: true }
{ text: '5,000×', color: 0xffc529 }
{ text: 'big', size: 20 }
{ icon: 'info' }                         // an inline glyph, in the text colour
{ image: 'symbols/coin.png', alt: 'coin' } // an inline picture, one line tall
{ text: 'Terms', href: 'https://example.com/terms' }
{ text: 'Show history', onPress: openHistory }
```

`rich('Win **up to 5,000×**, *really*. [Terms](https://example.com/terms)')` writes the same from
markup: `**bold**`, `*italic*`, `[text](url)`.

- A paragraph with no styled span is one text that pixi-silk lays out whole.
- A paragraph with styled spans is laid out word by word by `richtext.ts`, in visual order. When
  a style changes in the middle of an Arabic word, the letters on either side do not join. Style
  whole words.
- Paragraphs wrap. A label beside a switch wraps to two lines and is then cut with an ellipsis.
  A table cell, a tab caption and the title shrink to `theme.text.minScale` (0.7) before they
  are cut. A table whose columns do not fit becomes one card per row.
- Text that holds colour emoji is drawn as a `SilkText` of its own, one draw call each.

### Direction

`dir` on the menu is `'ltr'`, `'rtl'` or `'auto'` (the default). `auto` reads the first strong
character of the section titles and their text, and the menu's own title last.

In a right to left menu the whole layout is mirrored: the close button, the scroll indicator, the
rail, the tabs, switches, sliders, list markers and table pictures. A block can go against the
menu with its own `dir`. `dir: 'auto'` on a block reads that block's text.

`theme.font` or the `font` option must name a face that has the script. The default stack ends in
`"Noto Sans Arabic", "Noto Sans Hebrew", sans-serif`. Load your own web font before the menu
opens.

### Values

A control's `value` is anything with `get()`, `set(next)` and `subscribe(fn)`, or a pixi-silk
signal. `menuValue(initial)` makes a plain one. The canvas control and its hidden HTML proxy read
and write the same value. A `set` that does nothing refuses the change, and the control shows
what the value holds.

`enabled` is a boolean or a readable of the same shape. A control that is not enabled is dimmed
and takes no input.

### The menu object

```ts
menu.isOpen            // ReadSignal<boolean>: true from open() until close() is called
menu.section           // Signal<string>: the id that shows; write it to switch
menu.open('rules')     // false when the busy rule refused or deferred it
await menu.close()     // resolves when the panel is gone and the game is live again
menu.toggle()
menu.setSections(next) // new content; an open menu shows it at once
menu.configure({ title, dir, theme, font }) // a language switch
menu.update()          // the content changed in place: lay it out again
menu.destroy()
```

## Layout

The layout is picked from the stage size and laid out again on every resize.

| Screen | Layout |
| --- | --- |
| Phone: shorter side under 520 px, or narrower than 600 px | The panel fills the screen. Upright, the sections are tabs under the header. Sideways they are a rail at the start edge. |
| Elsewhere | A centred sheet, 860 px wide, at most 760 px tall, 32 px clear of the window, with the sections in a rail. A tap outside it closes the menu. |
| `mode: 'side'` | A panel on one edge (`side: 'start' | 'end'`), 440 px wide. |

A sheet or a side panel that does not fit falls back to full screen. A caption that does not fit
its tab loses its icon first, then shrinks, then gives way to the icon alone.

The safe area is read from CSS `env(safe-area-inset-*)`. Pass `safeArea` to set it yourself.

The page scrolls by drag with inertia, the wheel, and the keyboard (arrows, Page Up, Page Down,
Space, Home, End). Each section remembers where it was scrolled.

## Theming

Change tokens. A token you leave out keeps its value from `DEFAULT_MENU_THEME`.
The studio theme file sets the colours, the radius, the font and the motion for you: [THEME.md](./THEME.md).

```ts
createSilkMenu(stage, {
  sections,
  font: '"Cairo", "Noto Sans Arabic", sans-serif',
  theme: {
    color: { panel: 0x10141c, surface: 0x1c2330, accent: 0x00d084, accentText: 0x001a10 },
    text: { body: 16, uppercase: false },
    space: { sheetWidth: 920, row: 60 },
    motion: { open: 200, slide: 16 },
    shadow: null,
  },
});
```

| Group | Tokens |
| --- | --- |
| `font` | The CSS font stack of every text. |
| `color` | `scrim`, `panel`, `surface`, `text`, `textDim`, `accent`, `accentText`, `divider`, `focus`, `danger`, `link`, `track`, `knob`, `knobOn` |
| `alpha` | `scrim`, `panel`, `divider`, `hover`, `press`, `disabled`, `body` |
| `radius` | `panel`, `row`, `button`. All 0 by default. |
| `text` | `body`, `small`, `label`, `hint`, `title`, `tab`, `heading` (three sizes), `lineHeight`, `minScale`, `weight`, `bold`, `headingWeight`, `uppercase`, `tracking` |
| `space` | `pad`, `padPhone`, `gap`, `row`, `header`, `tab`, `rail`, `sheetWidth`, `sheetMargin`, `sideWidth`, `close`, `contentMax`, `image` |
| `control` | `switchWidth`, `switchHeight`, `track`, `thumb` |
| `motion` | `open`, `close`, `toggle` in milliseconds, `slide` in pixels |
| `shadow` | `{ color, alpha, blur, y }` under a sheet, or `null` |

`mountSilkMenu` starts from the HUD's theme (`ui.theme`: the menu colour, surface, text, accent,
danger and the font family) and lays your `theme` over it. `hudTheme: false` starts from the
defaults.

### Skin hooks

`skin` replaces a painter. Each hook draws into the menu's own `SilkGraphics` and returns `true`
to skip the default.

```ts
createSilkMenu(stage, {
  sections,
  skin: {
    // The panel's back: paint it, or return a display object placed and sized to the rect.
    panel: (g, rect) => {
      const frame = new NineSliceSprite({ texture: frameTexture, leftWidth: 32, rightWidth: 32, topHeight: 32, bottomHeight: 32 });
      frame.position.set(rect.x, rect.y);
      frame.width = rect.w;
      frame.height = rect.h;
      return frame;
    },
    toggle: (g, rect, t, state, theme) => {
      g.rect(rect.x, rect.y, rect.w, rect.h).fill({ color: t > 0.5 ? theme.color.accent : theme.color.track });
      const knob = rect.h - 6;
      g.rect(rect.x + 3 + (rect.w - rect.h) * (state.rtl ? 1 - t : t), rect.y + 3, knob, knob).fill({ color: 0xffffff });
      return true;
    },
    row: (g, box, state) => { /* hover, press and focus of a control row */ },
    slider: (g, track, t, state, theme) => { /* track and thumb */ },
    tab: (g, tab, state, theme) => { /* a tab's back and marker */ },
    close: (g, rect, state, theme) => { /* the close button */ },
  },
});
```

The panel hook is asked again when the panel changes size. An object it returns stays yours.

An icon is a glyph name from `MENU_GLYPHS` (`sound`, `music`, `turbo`, `history`, `info`,
`settings`, `paytable`, `rules` and others), SVG path data on a 24 grid (`{ paths: [{ d }] }`),
or a painter function.

## The freeze

```ts
import { freezeGame } from '@artubeplate/core/menu';

const frozen = freezeGame(ctx.stage, { onFreeze: (on) => scene.setIdle(!on) });
await showMyDialog();
await frozen.release();
```

The menu uses it on open. A modal of your own can use it alone.

1. Everything under `stage.modal` is rendered into a texture at the screen's resolution, capped
   at 2. That picture is shown and the live layers stop rendering (`renderable = false`).
2. `onFreeze(true)` is called.
3. A blurred, partly desaturated copy, baked once at half resolution, and a dark veil fade in
   over it. Then the sharp copy is dropped.
4. On `release()` every layer gets back the `renderable` it had, `onFreeze(false)` is called, and
   the picture fades out.

The picture is taken again two frames after the canvas changes size, and when a lost WebGL
context is restored. If the capture fails, the game keeps drawing under the veil. Several holders
share one picture, and the game thaws when the last one lets go.

### What a game pauses in `onFreeze`

The freeze does not stop `app.ticker`, the kit's clock or any timer. A round in flight runs to
its end.

| Pause, and resume on `false` | Do not pause |
| --- | --- |
| Idle loops of symbols and characters | The round's own timeline |
| Ambient particles and background movement | Win counters that a settle step awaits |
| Attract timelines | The network |
| The music, if you want it ducked | Anything `ctx.turbo.delay` is timing |

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `blur` | 14 | Blur of the picture, CSS pixels. 0 keeps it sharp. |
| `desaturate` | 0.45 | Colour taken out, 0 to 1. |
| `dim`, `dimColor` | 0.45, `0x0e0e10` | The veil. |
| `fadeIn`, `fadeOut` | 200, 160 | Milliseconds. |
| `reducedMotion` | the system's setting | No fades. |
| `maxResolution`, `softResolution` | 2, 0.5 | Of the sharp and the soft picture. |
| `backdrop(layer, stage)` | none | A backdrop of your own in place of the picture. Nothing is captured and the game keeps rendering under it. |

On the menu these go under `freeze: { … }`. `freeze: false` leaves the game running under a plain
veil.

## Binding to the HUD

`mountSilkMenu(stage, hud, options)` takes the options of `createSilkMenu`, except `sections` and
`title` as data, plus:

| Option | What it does |
| --- | --- |
| `sections(defaults, ui)` | Change the default sections. Called again when the language or the game's facts change. |
| `info` | `false` keeps the game info window HTML. The INFO row then opens it. |
| `symbolImage(symbol)` | A picture for a paytable symbol that names one but carries no icon. |
| `hudTheme` | `false`: do not take colours and font from the HUD's theme. |
| `title` | The header's title. Default the game's name. |
| `audit` | `true` shows [the rules audit](#the-rules-audit). |
| `channel` | `'mobile'` or `'desktop'`, when the HUD's layout was forced. SPACEBAR TO SPIN is not offered on `'mobile'`, always on `'desktop'`, and otherwise where the device has a keyboard. `createArtubeGame` passes it. |

```ts
mountSilkMenu(ctx.stage, ctx.hud, {
  sections: (defaults) => [
    ...defaults,
    { id: 'bonus', title: 'Bonus', icon: 'info', content: [{ type: 'paragraph', text: rich('Land **three scatters** to start.') }] },
  ],
});
```

The default sections come from the HUD's model:

| Section | Source |
| --- | --- |
| SETTINGS | The rows of `ui.chrome.menu`: the two volume sliders, a switch per speed, the spacebar option, a game's own toggles (`menu-<id>` controls), the history entry, the operator's rows, then any control blocks of `spec.menu.settings`. |
| PAYTABLE | `spec.menu.paytable`, translated block by block (`from-spec.ts`). |
| RULES | `spec.menu.rules`, or `spec.rules`. |

Texts go through the HUD's `ui.t` with the game's facts as placeholders (`{rtp.base}`,
`{maxWin.base}`). The sections are built again when `ui.locale` or `ui.facts` changes, so an open
menu switches language and direction in place.

The menu opens on SETTINGS when `ui.mainMenuPanel` opens and on PAYTABLE when `ui.settingsPanel`
opens, and closes those panels when it closes.

The open-slot-ui blocks `stepper` and `value` are skipped. `paylines`, `grid` and `meter` are
drawn as custom blocks.

## Accessibility

While the menu is open the same content exists as HTML:

- A visually hidden `div[role="dialog"][aria-modal="true"]` labelled with the menu's title, beside
  the HUD's root.
- The sections as `role="tab"` buttons. The active section as headings (`h3` and below),
  paragraphs with `strong`, `em` and links, `ul` and `ol` lists, tables with `th scope`, and
  `role="img"` labels for pictures that have an `alt`.
- Every switch as `input[type="checkbox"][role="switch"]`, every slider as `input[type="range"]`
  with `aria-valuetext`, every choice as a `fieldset` of radios, every action as a `button`, each
  bound to the same value as the canvas control.

Focus moves into the dialog on open and back on close. Tab stays inside. The HUD's root is
`inert` while the menu is open. Escape closes. Keys pressed while the menu is open do not reach
the game's shortcuts. When a proxy has focus, the matching row on the canvas shows a focus ring
and scrolls into view.

With `prefers-reduced-motion` or `reducedMotion: true` the menu has no slide, fade or knob travel.

`a11y: false` turns the dialog off. Do that only if you provide your own.

## Performance

| Fact | Detail |
| --- | --- |
| Closed | No ticker callback, no listener on the stage, no hold on the frame gate. |
| Layout | Cached per section. Dropped when the column width, the direction, the theme or the content changes. |
| Bands | A band of the page is built the first time it comes within 240 px of the window, then kept. Bands outside the window are switched off. |
| Draw calls | The chrome is one `SilkGraphics`, a band is one, the controls of a section are one. Pictures, emoji text and `build` blocks add one each. |
| Controls | A hover, a press or a value repaints the controls graphics only. |
| The frozen game | One sprite. No filter runs while the menu is open. |
| `renderOnDemand` | The menu holds the frame gate only while something moves, and calls `stage.invalidate()` after a repaint. |
| Glyph atlas | The view watches the SDF atlas version and repaints what holds text when it restarts. |

For a long rules page, use plain paragraphs where you can, keep emoji out, use `paint` over
`build` in custom blocks, and give pictures a `width` and `height`.

## Testing your sections

`layoutPage`, `layoutFrame` and `layoutTabs` are pure functions of the blocks, a width, a theme, a
direction and a function that measures text:

```ts
import { DEFAULT_MENU_THEME, layoutPage, type MenuMeasure } from '@artubeplate/core/menu';

// Every letter half its size wide, one line: enough to check where boxes go.
const measure: MenuMeasure = (text, spec) => ({ width: Math.min(text.length * spec.size * 0.5, spec.maxWidth ?? Infinity), height: spec.lineHeight, lines: 1 });

const page = layoutPage(mySections[0].content, { width: 288, theme: DEFAULT_MENU_THEME, dir: 'rtl', measure });
for (const op of page.ops) expect(op.x + op.w).toBeLessThanOrEqual(288);
```

`createSilkMenu` takes its view, its freeze, its dialog and its measurer as `parts`, so a test can
pass stand-ins. The kit's stand-ins are in `packages/core/src/menu/testing.ts`, its tests in
`packages/core/tests/menu-*.test.ts`.
