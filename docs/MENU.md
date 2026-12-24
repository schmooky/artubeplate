# The canvas menu

The game's menu (settings, paytable, rules) drawn with
[pixi-silk](https://www.npmjs.com/package/pixi-silk) on the game's own canvas, with the game
frozen into one picture behind it. It exists because pixi-silk's text engine does what a slot's
rules need in every market: rich text, shaping, and right-to-left scripts (Arabic, Hebrew) laid
out properly, in the same renderer as the game.

It lives in `@artubeplate/core/menu` (`packages/core/src/menu/`), in a chunk of its own: a game
on the HTML menu downloads none of it.

**It is the default.** `createArtubeGame` mounts it whenever the kit owns the Pixi stage:

```ts
createArtubeGame({
  menu: 'silk',                       // the default: nothing to write
  // menu: 'dom',                     // open-slot-ui's HTML menu, as in 2.x
  // menu: { theme: { color: { accent: 0xffd36b } }, freeze: { blur: 20 }, sections: (defaults) => [...defaults, mine] },
});
```

`?menu=dom` in the URL brings the HTML menu back for one launch. The mounted menu is
`game.silkMenu` (`open('rules')`, `close()`, `isOpen`). While it is open the core calls the
view's `onFreeze(true)`, and `onFreeze(false)` when it closes: pause idle loops and ambient
motion there.

Outside `createArtubeGame` (a stage of your own, a storybook page) the same thing is one call:

```ts
import { mountSilkMenu } from '@artubeplate/core/menu';

const menu = mountSilkMenu(stage, hud, { onFreeze: (frozen) => scene.setIdle(!frozen) });
// later, when the game is torn down
menu.unmount();
```

It builds the sections the HTML menu shows today, binds every row to the HUD's own controls,
opens when the menu button is pressed, and hides the HTML popover it replaces.

**The menu never covers a running round.** In `createArtubeGame` a tap on the menu button during
a round is kept and answered when the round ends (`busy: () => stores.ui.spinning.get()`,
`whenBusy: 'defer'`; `game.silkMenu.pending` is true in between). Between the rounds of an
autoplay run or a free-rounds campaign it opens at once, and the run waits for it to close: no
round plays behind the menu, the count and the limits of the run are untouched, and STOP still
ends it. `whenBusy: 'refuse'` drops the tap instead; `busy` takes a rule of your own.

A bare `mountSilkMenu` knows nothing of the round machine, so its default is stricter: it refuses
while the HUD's root says `data-round-busy` (a round, an autoplay run, a free-rounds campaign).

## How it works

Four parts, each replaceable:

1. **The sections are data.** A section is `{ id, title, icon, content }` and its content is a
   list of blocks: headings, paragraphs, lists, tables, pictures, switches, sliders, choices,
   buttons. `layout.ts` turns blocks into a flat list of draw operations with no renderer
   involved, which is why the layout is unit tested.
2. **The view paints them** (`view.ts`): one `SilkGraphics` for the panel, header and tabs; the
   page cut into bands about a screen tall, each band one `SilkGraphics` built the first time it
   scrolls near the window and kept; one more for the controls of the section.
3. **The game is frozen behind it** (`freeze.ts`): everything under `stage.modal` is rendered
   into a texture once and shown in place of the live layers.
4. **A hidden HTML dialog mirrors it** (`a11y.ts`) for screen readers and keyboards.

The menu draws on `stage.modal` (z-index 1500): above the game and the HUD layer, below the dev
isles.

## What it replaces, and what stays HTML

`mountSilkMenu` sets `data-menu="silk"` on the HUD's root (`#open-slot-ui`) and adds one
stylesheet (`<style id="artubeplate-silk-menu">`) whose every rule is scoped to that attribute.
`unmount()` removes both.

| Piece | With the canvas menu |
| --- | --- |
| `#MainMenu` (the fly-up menu: sound, music, speeds, spacebar, history, info, operator rows) | Replaced: the SETTINGS section. Hidden by the stylesheet. |
| `#GameInfoWindow` (paytable and rules) | Replaced: the PAYTABLE and RULES sections. Hidden by the stylesheet. Pass `info: false` to keep it HTML. |
| `button#MainMenuToggle`, the info button | Unchanged. They still toggle `ui.mainMenuPanel` and `ui.settingsPanel`; the canvas menu follows those panels. |
| `#BetHistoryWindow` | Stays HTML. The HISTORY row closes the canvas menu and opens it. |
| `#DialogWindow`, notices | Stay HTML. Opening one closes the canvas menu. |
| `#FeatureBuyWindow`, the autoplay picker | Stay HTML. Opening the autoplay picker closes the canvas menu. |

While the canvas menu is open the root also carries `data-menu-open`: the HUD is made fully
transparent and takes no pointer input, so neither a painted bar nor an HTML one shows through or
steals a tap. The attribute goes the moment the menu starts to close.

### The rules audit

open-slot-ui checks the rules against the session's facts (every mode's RTP and price, the max
win, the free spins, the controls) and the HTML info window lists what is missing in a red box.
`audit: true` puts the same findings at the top of the RULES section as warning callouts.
`createArtubeGame` turns it on when the game plays on the mock, so you see them in `vite dev` and a
build for Artube never shows them.

### Going back to the HTML menu

Do not call `mountSilkMenu`. Nothing else is needed: no attribute is set, no stylesheet is added,
and the popover and the windows work as they always have. A mounted menu is undone at run time
with `menu.unmount()`.

## The section model

```ts
import { createSilkMenu, menuValue, rich, type MenuSection } from '@artubeplate/core/menu';

const sound = menuValue(true);
const volume = menuValue(0.7);
const quality = menuValue('high');

const sections: MenuSection[] = [
  {
    id: 'settings',
    title: 'Settings',
    icon: 'settings',
    content: [
      { type: 'toggle', id: 'sound', label: 'Sound', icon: { on: 'sound', off: 'sound-off' }, value: sound },
      { type: 'slider', id: 'volume', label: 'Volume', value: volume, enabled: sound },
      {
        type: 'choice',
        id: 'quality',
        label: 'Quality',
        options: [
          { value: 'low', label: 'Low' },
          { value: 'high', label: 'High' },
        ],
        value: quality,
      },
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
      { type: 'image', source: 'symbols/wild.png', title: 'Wild', text: 'Substitutes for every symbol except the scatter.', width: 96, height: 96 },
    ],
  },
  {
    id: 'rules',
    title: 'القواعد',
    icon: 'rules',
    dir: 'rtl',
    content: [
      { type: 'heading', text: 'طريقة اللعب' },
      {
        type: 'paragraph',
        text: [
          { text: 'تدفع الرموز من اليسار إلى اليمين على خطوط الدفع. اجمع ' },
          { text: 'ثلاثة رموز سكاتر', bold: true },
          { text: ' أو أكثر في ' },
          { text: 'My Slot', italic: true },
          { text: ' لتفوز بـ 10 دورات مجانية.' },
        ],
      },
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
| `heading` | A heading, level 1 to 3. Level 1 is in capitals with a rule under it. | `text`, `level`, `align` |
| `paragraph` | Body copy: a string, or rich text. | `text`, `tone` (`body`, `dim`, `small`), `align` |
| `list` | Bulleted or numbered items, each plain or rich. | `items`, `ordered`, `markers` |
| `table` | Rows of a picture, a name and cells: a paytable. | `columns`, `rows` (`image`, `label`, `cells`), `imageSize`, `align`, `wrap` |
| `image` | A picture, alone or beside a title and text. | `source`, `width`, `height`, `alt`, `caption`, `title`, `text`, `side`, `align` |
| `toggle` | A switch bound to a boolean. | `label`, `hint`, `icon`, `value`, `enabled` |
| `slider` | A track bound to a number. | `label`, `hint`, `icon`, `value`, `min`, `max`, `step`, `format`, `enabled` |
| `choice` | One of several, as segments or as rows when the captions are long. | `label`, `options`, `value`, `enabled` |
| `action` | A row or a filled button with a callback. | `label`, `hint`, `icon`, `onPress`, `closes`, `tone` (`row`, `accent`, `danger`), `enabled` |
| `callout` | A framed note. | `title`, `text`, `tone` (`info`, `accent`, `warning`) |
| `group` | Blocks under a small title, optionally in columns that collapse to one when narrow. | `title`, `content`, `columns` |
| `divider`, `spacer` | A rule; a gap. | `size` |
| `custom` | Your own drawing or display object in a reserved box. | `height`, `width`, `align`, `paint(g, ctx)`, `build(ctx)`, `alt` |

Every block may carry an `id` and a `dir`.

A picture source (`MenuImageSource`) is a Pixi `Texture`, a URL or an asset alias (loaded with
`Assets.load`), a `Container` of your own, or a function that makes one. A `Container` you hand
over stays yours: the menu detaches it when the page is dropped and never destroys it.

A `custom` block reserves `height` (a number, or a function of the column's width) and then
either paints into the band's shared graphics (`paint`, the cheap way: no extra draw call) or
adds a display object (`build`). Both get the box, the direction and the theme. Give it an `alt`
so the hidden dialog can say what it shows.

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
a small markup: `**bold**`, `*italic*`, `[text](url)`.

A paragraph with no styled span is one text that pixi-silk lays out whole: its own line breaking,
bidi and shaping apply unchanged. A paragraph with styled spans is laid out word by word by the
menu (`richtext.ts`): it finds the bidi levels of the paragraph, wraps at spaces, and puts each
line in visual order, so an English brand name inside an Arabic sentence stays left to right and
the sentence still runs from the right. One limit follows from drawing a word per style: when a
style changes in the middle of an Arabic word, the letters on either side of the change do not
join. Style whole words.

Text never leaves its column. Paragraphs wrap; a label beside a switch wraps to two lines and is
then cut with an ellipsis; a table cell, a tab caption and the title shrink (to
`theme.text.minScale`, 70 % by default) before they are cut; a table whose columns would be
unreadable becomes one card per row.

Text that holds colour emoji is drawn as a `SilkText` of its own (glyph shapes would paint it in
one colour). That costs a draw call per such text, so keep emoji out of long rules pages.

### Direction

`dir` on the menu is `'ltr'`, `'rtl'` or `'auto'` (the default). `auto` reads the first strong
character of the section titles and their text; the menu's own title is asked last, because a
game's name often stays in Latin letters in an Arabic build.

In a right-to-left menu the whole layout is mirrored: the close button and the scroll indicator
change sides, the rail stands on the right, tabs run from the right, a switch sits on the left of
its row and its label on the right, a slider fills from the right, list markers and table
pictures lead from the right, and number columns align to their own end. A single block can go
against the menu with its own `dir` (an English legal line in an Arabic menu), and `dir: 'auto'`
on a block reads that block's text.

The font matters as much as the direction: `theme.font` (or the `font` option) must name a face
that has the script. The default stack ends in `"Noto Sans Arabic", "Noto Sans Hebrew",
sans-serif`; load your own web font before the menu opens, or the system's fallback is used.

### Values

A control's `value` is anything with `get()`, `set(next)` and `subscribe(fn)`, or a pixi-silk
signal (`.value`, `.subscribe`). `menuValue(initial)` makes a plain one. The canvas control and
its hidden HTML proxy read and write the same value, so there is one state. A value may refuse a
change (`set` that does nothing): the control shows what the value holds.

`enabled` is a boolean or a readable of the same shape; a control that is not enabled is dimmed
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

Picked from the stage size and laid out again on every resize and orientation change:

- **Phone** (shorter side under 520 px, or narrower than 600 px): the panel fills the screen.
  Upright, the sections are tabs under the header; sideways (wide enough for it) they are a rail
  at the start edge.
- **Elsewhere**: a centred sheet (860 px wide, at most 760 px tall, 32 px clear of the window)
  with the sections in a rail. A tap outside it closes the menu.
- `mode: 'side'` asks for a panel on one edge (`side: 'start' | 'end'`), 440 px wide.

A sheet or a side panel that would not fit falls back to full screen. At 320 px wide the content
column is 288 px and three tabs are about 107 px each; a caption that does not fit its tab loses
its icon first, then shrinks, then gives way to the icon alone.

The safe area is read from CSS `env(safe-area-inset-*)`: the header starts under the notch, the
rail and the page keep clear of the side insets, and the page scrolls under the home indicator
with the inset as its bottom padding. Pass `safeArea` to set it yourself.

Scrolling: drag with inertia and a rubber band at both ends, the wheel, and the keyboard (arrows,
Page Up, Page Down, Space, Home, End). Each section remembers where it was scrolled.

## Theming

Change tokens, not painters. Anything you leave out keeps the value that matches the kit's
black-and-white skin (`DEFAULT_MENU_THEME`).

```ts
createSilkMenu(stage, {
  sections,
  font: '"Cairo", "Noto Sans Arabic", sans-serif',
  theme: {
    color: { panel: 0x10141c, surface: 0x1c2330, accent: 0x00d084, accentText: 0x001a10 },
    radius: { panel: 18, row: 10 },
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
| `radius` | `panel`, `row`, `button` |
| `text` | `body`, `small`, `label`, `hint`, `title`, `tab`, `heading` (three sizes), `lineHeight`, `minScale`, `weight`, `bold`, `headingWeight`, `uppercase`, `tracking` |
| `space` | `pad`, `padPhone`, `gap`, `row`, `header`, `tab`, `rail`, `sheetWidth`, `sheetMargin`, `sideWidth`, `close`, `contentMax`, `image` |
| `control` | `switchWidth`, `switchHeight`, `track`, `thumb` |
| `motion` | `open`, `close`, `slide`, `toggle` (milliseconds, and pixels for `slide`) |
| `shadow` | `{ color, alpha, blur, y }` under a sheet, or `null` |

`mountSilkMenu` starts from the HUD's own theme (`ui.theme`: the menu colour, surface, text,
accent, danger and the font family) and lays your `theme` over it. `hudTheme: false` starts from
the defaults instead.

### Skin hooks

When tokens are not enough, `skin` replaces a painter. Each hook draws into the menu's own
`SilkGraphics` (so it stays in the same draw call) and returns `true` to skip the default.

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
      g.pill(rect.x, rect.y, rect.w, rect.h).fill({ color: t > 0.5 ? theme.color.accent : theme.color.track });
      g.circle(rect.x + rect.h / 2 + (rect.w - rect.h) * (state.rtl ? 1 - t : t), rect.y + rect.h / 2, rect.h / 2 - 3).fill({ color: 0xffffff });
      return true;
    },
    row: (g, box, state) => { /* hover, press and focus of a control row */ },
    slider: (g, track, t, state, theme) => { /* track and thumb */ },
    tab: (g, tab, state, theme) => { /* a tab's back and marker */ },
    close: (g, rect, state, theme) => { /* the close button */ },
  },
});
```

The panel hook is asked again whenever the panel changes size. An object it returns stays yours.
Icons are glyph names from the kit's set (`MENU_GLYPHS`: `sound`, `music`, `turbo`, `history`,
`info`, `settings`, `paytable`, `rules`, and so on), SVG path data on a 24 grid
(`{ paths: [{ d }] }`), or a painter function.

## The freeze

```ts
import { freezeGame } from '@artubeplate/core/menu';

const frozen = freezeGame(ctx.stage, { onFreeze: (on) => scene.setIdle(!on) });
await showMyDialog();
await frozen.release();
```

The menu uses it on open; any modal of your own can use it alone.

What happens, in order:

1. Everything under `stage.modal` (the game and the HUD layer) is rendered into a texture at the
   screen's resolution (capped at 2). That picture is shown at once and the live layers stop
   rendering (`renderable = false`). The frame on screen has not changed.
2. `onFreeze(true)` is called.
3. A soft copy (blurred, partly desaturated, baked once at half resolution) and a dark veil fade
   in over it. When they are up, the sharp copy is dropped: an open menu holds one small texture
   and runs no filter.
4. On `release()` every layer gets back exactly the `renderable` it had, `onFreeze(false)` is
   called, and the picture fades out over a game that is already drawing again.

The picture is taken again two frames after the canvas changes size (stretched in between), and
when a lost WebGL context is restored. If the capture fails, the freeze degrades to the veil over
a game that keeps drawing. Several holders share one picture; the game thaws when the last one
lets go.

### What a game pauses in `onFreeze`

Freezing is about what is drawn and about idle motion. It never stops `app.ticker`, the kit's clock, or any
timer, and it must not: a round in flight has to run to its end.

Pause, and resume on `false`:

- idle loops of symbols and characters (Spine tracks, sprite sheets, breathing tweens);
- ambient particles and background movement;
- attract-mode timelines;
- optionally duck the music.

Do not pause: the round's own timeline, win counters that a settle step awaits, the network,
anything `ctx.turbo.delay` is timing.

### While a round runs

`busy` says when a round is running, and `whenBusy` what `open()` does then: `'refuse'` (the
default: `open()` returns false), `'defer'` (it opens the moment the round is over), or `'open'`.
With `refuse` or `defer`, a menu that is open when a round starts closes itself.

`mountSilkMenu` reads `busy` from the attribute the core keeps on the HUD's root
(`data-round-busy`: a round is running, autoplay is on, or free rounds are playing), and puts the
HUD's menu panel back to closed when an open is refused. Pass your own `busy` to change the rule.

### Options

| Option | Default | |
| --- | --- | --- |
| `blur` | 14 | Blur of the picture, CSS pixels. 0 keeps it sharp. |
| `desaturate` | 0.45 | Colour taken out, 0 to 1. |
| `dim`, `dimColor` | 0.45, `0x0e0e10` | The veil. |
| `fadeIn`, `fadeOut` | 200, 160 | Milliseconds. |
| `reducedMotion` | the system's setting | No fades. |
| `maxResolution`, `softResolution` | 2, 0.5 | Of the sharp and the soft picture. |
| `backdrop(layer, stage)` | none | A backdrop of your own (pixi-silk `Glass`, say) instead of the picture. Nothing is captured and the game keeps rendering under it: a full-screen pass every frame. |

On the menu these go under `freeze: { … }`; `freeze: false` leaves the game running under a plain
veil.

## Binding to the HUD

`mountSilkMenu(stage, hud, options)` takes everything `createSilkMenu` does (except `sections`
and `title` as data), plus:

| Option | |
| --- | --- |
| `sections(defaults, ui)` | Change the default sections: add your own, drop one, reorder. Called again when the language or the game's facts change. |
| `info` | `false` keeps the game info window HTML; the INFO row then opens it. |
| `symbolImage(symbol)` | A picture for a paytable symbol that names one but carries no icon. |
| `hudTheme` | `false`: do not take colours and font from the HUD's theme. |
| `title` | The header's title. Default the game's name. |
| `channel` | `'mobile'` or `'desktop'`: the layout the HUD was mounted with, when it was forced. SPACEBAR TO SPIN is not offered on `'mobile'`, always on `'desktop'`, and otherwise wherever the device has a keyboard (not `(hover: none) and (pointer: coarse)`), the rule the HTML menu follows. `createArtubeGame` passes it: `channel=mobile` in the launch URL and the portrait-only mode both force `'mobile'`. |

```ts
mountSilkMenu(ctx.stage, ctx.hud, {
  sections: (defaults) => [
    ...defaults,
    { id: 'bonus', title: 'Bonus', icon: 'info', content: [{ type: 'paragraph', text: rich('Land **three scatters** to start.') }] },
  ],
});
```

The default sections come from the HUD's model, so nothing is stored twice:

- **SETTINGS**: the rows of `ui.chrome.menu`. Sound and music are the two volume sliders, switched
  between zero and their last level exactly as the HTML rows do (music is dead while sound is
  off). Each speed is a switch (one per scope when the menu is set to expand them) and keeps the
  turbo button in step. The spacebar option (not on a touch device, see `channel` below), a game's own toggles (`menu-<id>` controls), the
  history entry, and the operator's rows (lobby, deposit, real money, support, custom actions,
  links) follow, then any control blocks of `spec.menu.settings`.
- **PAYTABLE**: `spec.menu.paytable`, translated block by block (`from-spec.ts`).
- **RULES**: `spec.menu.rules`, or `spec.rules`.

Texts go through the HUD's `ui.t` with the game's facts as placeholders (`{rtp.base}`,
`{maxWin.base}` and the rest), and the sections are built again when `ui.locale` or `ui.facts`
changes: an open menu switches language, and direction, in place.

The menu opens on SETTINGS when `ui.mainMenuPanel` opens and on PAYTABLE when `ui.settingsPanel`
opens (the DOM buttons and the Silk-painted ones both end there), and closes those panels when it
closes.

open-slot-ui blocks that have no menu equivalent are skipped (`stepper`, `value`: parts of the
bet bar). `paylines`, `grid` and `meter` are drawn as small custom blocks.

## Accessibility

A canvas is one opaque picture to a screen reader, so while the menu is open the same content
exists a second time as real HTML:

- a visually hidden `div[role="dialog"][aria-modal="true"]` labelled with the menu's title, added
  beside the HUD's root (never inside it);
- the sections as `role="tab"` buttons, the active section as real headings (`h3` and below),
  paragraphs with `strong`, `em` and links, `ul`/`ol` lists, tables with `th scope`, and
  `role="img"` labels for pictures that have an `alt`;
- every switch as `input[type="checkbox"][role="switch"]`, every slider as `input[type="range"]`
  with `aria-valuetext`, every choice as a `fieldset` of radios, every action as a `button`, each
  bound to the same value as the canvas control.

Focus moves into the dialog on open and back to where it was on close. Tab stays inside. The
HUD's root is `inert` while the menu is open, and gets back the state it had. Escape closes, from
anywhere. Keys pressed while the menu is open do not reach the game's shortcuts (space does not
spin). When a proxy has focus, the matching row on the canvas shows a focus ring and scrolls into
view, so a sighted keyboard user sees where they are.

With `prefers-reduced-motion` (or `reducedMotion: true`) there is no slide, no fade, no blur
fade-in and no knob travel: the menu and the frozen picture are simply there, then gone.

`a11y: false` turns the dialog off; do that only if you provide your own.

## Performance

- **Nothing runs while closed.** No ticker callback, no listener on the stage, no hold on the
  frame gate, no display object beyond a hidden container once the menu has been opened.
- **A section is laid out once.** The layout is cached per section and thrown away only when the
  column width, the direction, the theme or the content changes. Switching tabs, scrolling and
  closing and reopening lay out and measure nothing.
- **A page is painted in bands.** A band is built the first time it comes within 240 px of the
  window, then kept; bands outside the window are switched off. Scrolling moves one container.
- **Few draw calls.** The chrome is one `SilkGraphics`, a band is one, the controls of a section
  are one. Pictures, emoji text and `build` blocks add one each. The page is clipped with a
  rectangular mask.
- **Controls repaint on change only.** A hover, a press, a value or a travelling knob repaints
  the one controls graphics; static text is not touched.
- **The frozen game costs one sprite.** No filter runs while the menu is open; the blur is baked
  once into a half-resolution texture.
- **`renderOnDemand` works.** The menu holds the frame gate (`stage.hold()`) only while something
  moves (the panel sliding, a page scrolling or settling, a knob travelling, a fade) and calls
  `stage.invalidate()` after a repaint. An open menu at rest asks for no frames.
- **Glyph atlas restarts are handled.** pixi-silk's SDF atlas can restart when it fills; the view
  watches its version and repaints what holds text.

For a long rules page on a mid phone: prefer plain paragraphs over rich ones where you can (one
text, laid out by pixi-silk, instead of a word per run), keep emoji out, use `paint` rather than
`build` in custom blocks, and give pictures a `width` and `height` so the layout does not wait
for them.

## Testing your sections

The layout needs no renderer: `layoutPage`, `layoutFrame` and `layoutTabs` are pure functions of
the blocks, a width, a theme, a direction and a function that measures text. In a unit test any
measurer will do:

```ts
import { DEFAULT_MENU_THEME, layoutPage, type MenuMeasure } from '@artubeplate/core/menu';

// Every letter half its size wide, one line: enough to check where boxes go.
const measure: MenuMeasure = (text, spec) => ({ width: Math.min(text.length * spec.size * 0.5, spec.maxWidth ?? Infinity), height: spec.lineHeight, lines: 1 });

const page = layoutPage(mySections[0].content, { width: 288, theme: DEFAULT_MENU_THEME, dir: 'rtl', measure });
for (const op of page.ops) expect(op.x + op.w).toBeLessThanOrEqual(288);
```

The menu's behaviour is tested the same way: `createSilkMenu` takes its view, its freeze, its
dialog and its measurer as `parts`, so a test can pass stand-ins and drive the menu with a ticker
it steps by hand. The kit's own stand-ins are in `packages/core/src/menu/testing.ts` and its
tests in `packages/core/tests/menu-*.test.ts`.
