# The intro screen

The intro is the info screen between the loader and the game. It shows the game's logo, a few
feature cards and a prompt. Every card holds the same three things: a **picture** (symbol art, a
badge such as `5,000×`, or an emblem), a **caption** and a short **text**. How the cards look and
move is the game's.

This page covers the look: the default, the presets, the theme, card backs and card classes.
Layouts, entrances and exits are in [SCENES.md](SCENES.md#the-intro-screen).

## On or off

The intro is opt in. A game that asks for nothing gets no intro screen.

```ts
import { IntroScene } from '@artubeplate/core/scenes';

const intro = IntroScene.from(options);   // null for no options, `false`, or no cards
if (intro) {
  director.add(intro);
  await director.go('intro');
  await intro.done;
}
await director.go('game', { transition: morph() });
```

An `IntroScene` built with no cards is no page either: it continues as soon as it is entered.

In a game made from the template, the intro lives in `src/game/intro.ts`. Switch it off there:

```ts
export const INTRO = false;
```

The math can switch it off too (`intro.show: false` in its `settings.config`), and so can the
URL (`?intro=0`). `?intro=1` shows it even after the player ticked "Don't show again".

## The default

With no `theme`, the page uses the `plate` look:

- a dark, even scrim over the game, the logo or title on top, the subtitle under it;
- cards are dark square rects with a hard stroke: no gradient, no glow, no shadow;
- the picture sits inside the card, then the caption, a short bar in the accent and the text;
- type is flat: no outline and no drop shadow;
- numbers in the text (`5,000×`, `×2`, `16`, `25%`) come out in the highlight colour, and so do
  words between `**`;
- at rest nothing on a card moves;
- the prompt pulses and says "Tap to continue" on a touch screen, "Click to continue" with a
  mouse;
- a phone held upright shows one card at a time, with square pager marks under it.

The beat stays the classic one. The cards come in at 0.15s, the extras and the logo at 0.85s,
and the prompt at 1.5s. A click or tap only counts once the prompt is up. With reduced motion
on, every move is a short fade and nothing idles.

## Looks

| `theme` | What it is |
| --- | --- |
| `'plate'` | The default. A dark square rect with a hard stroke, flat type, nothing that moves. |
| `'framed'` | A metal frame in the accent, rays and a glow, the picture over the top edge, a name plate. |
| `'glass'` | Frosted glass with a bright rim and a sheen. The picture sits inside the card. |
| `'minimal'` | No frame. A faint plate, the picture, the caption, a short bar in the accent, the text. |

```ts
new IntroScene({ cards, theme: 'glass' });
new IntroScene({ cards, theme: { look: 'framed', accent: 0x7fd6ff } });
```

## The theme

A theme is a look plus the changes you make to it. Everything is optional.

| Field | What it sets | Default (`plate`) |
| --- | --- | --- |
| `look` | `plate`, `framed`, `glass` or `minimal` | `plate` |
| `accent` | the highlights, the bar under a caption, the check mark, the lit pager mark (and the frame and light of `framed`) | `0xdcfa43` |
| `colors` | `back` (top and bottom), `frame`, `title`, `text`, `highlight`, `glow`, `pageTitle`, `prompt` | a dark bed, a quiet stroke, off white type |
| `radius`, `padding`, `frame` | the corner radius, the space inside a card, the stroke's or frame's width (landscape units) | 0, 26, 2 |
| `fonts` | `family` for every text, and style changes for `title`, `text`, `pageTitle`, `subtitle`, `prompt` | the kit's roles |
| `prompt` | `tap` and `click` words, `motion`: `pulse`, `fade` or `none` | "Tap to continue", "Click to continue", `pulse` |
| `highlight` | `'numbers'`, your own `RegExp`, or `false` | `'numbers'` |
| `bleed` | how far the picture reaches above the card, as a share of its height | 0 (`framed`: 0.07) |
| `rays`, `idle` | the rays behind the picture (`framed`: on); motion inside the cards: the picture pops in and floats, the light breathes, a shine runs | off, off |
| `scrim` | how dark the game gets under the page (0 for none, 1 hides it) | 0.86 |
| `dots` | pager marks on a paged layout: squares when `radius` is 0, dots otherwise | on |

On a card, portrait type and spacing are 1.4 times the landscape values: set card sizes for
landscape only.

```ts
new IntroScene({
  cards,
  theme: {
    look: 'framed',
    accent: 0x4fd1c5,
    colors: { back: [0x0f2a2e, 0x05090b], text: 0xdff7f4 },
    fonts: { family: 'Lilita One', text: { fontSize: 28 } },
    prompt: { motion: 'fade' },
    highlight: /Wild|Free Spins/,
  },
});
```

The scene's older `accent` option still works. A theme's own `accent` goes over it.

### The words on the page

The prompt reads from `theme.prompt.tap` and `theme.prompt.click`. `continueLabel` sets one line
for every screen. The checkbox reads `dontShowAgain.label`. In the template, all three come from
`config.messages` in the session's language, under these keys:

```ts
messages: {
  en: { intro_tap: 'Tap to continue', intro_click: 'Click to continue', intro_dont_show: "Don't show this again" },
  es: { intro_tap: 'Toca para seguir', intro_click: 'Haz clic para seguir', intro_dont_show: 'No volver a mostrar' },
}
```

### The title area

`title` takes words, drawn in the theme's page title style and shrunk to one line. It also takes
a `Container`: the game's logo art, fitted into the title area and kept when the phone is turned.
A logo that stays on screen after the intro goes in `logo` instead.

## Card backs

`card.back` swaps the back and keeps the rest of the card. Set it for every card on the scene's
`card`, or for one card on a slide's `card`.

| `back` | What it is |
| --- | --- |
| `'look'` | The theme's look, with its light. The default. |
| `'card'`, `'box'`, `'inset'`, `'pill'`, `{ fill, border… }` | A built-in panel. `back: 'card', image: { frame: true }` is the old flat card. |
| `{ texture }` | A texture stretched to the card. |
| `{ texture, slice }` | A nine-slice: the corners keep their size, one frame image fits any card. |
| `(card) => …` | A painter: draw into `card.graphics`, or return any display object. |
| `silkPainter((g, size, card) => …)` | A pixi-silk shape you draw on a `SilkGraphics`. |
| `silkCardBack({ … })` | A ready pixi-silk card: square by default, with a gradient, a stroke and, on request, a radius, a shadow, a glow or a ticket shape. |
| a `Container` | Any display object, for one card only. |
| `false` | No back. |

A nine-slice from the atlas:

```ts
card: { back: { texture: 'ui/card-frame', slice: 48, resolution: 2, outset: 12 } }
```

- `slice` is the corner depth in texture pixels (one number, or `{ left, top, right, bottom }`).
- `resolution: 2` means the art is drawn at twice the size it shows, so it stays sharp on a phone.
- `outset` lets a baked shadow reach past the card's box.

A pixi-silk shape:

```ts
import { silkPainter } from '@artubeplate/core/silk';
import { vertical } from 'pixi-silk';

card: {
  back: silkPainter((g, { width, height }, card) => {
    g.roundRect(0, 0, width, height, 32, 0.6).fill({ color: 0x000000, alpha: 0.5, blur: 18 });
    g.roundRect(0, 0, width, height, 32, 0.6)
      .fill({ gradient: vertical([0x2b2140, 0x0d0a14]) })
      .stroke({ width: 3, color: card.accent });
  }),
}
```

A painter gets the card's size, its index and count, its slide, its accent and the page's theme.
It is called again when the phone turns. Only `@artubeplate/core/silk` imports pixi-silk, so a
game with texture or panel backs carries none of it.

Nothing missing breaks the page. A picture that fails to load leaves the badge or an emblem. A
texture back that fails falls back to the look, or to its own `fallback`. A painter that throws
is replaced by the look, with a warning in the console.

A back of your own brings its own light: the glow and the rays come with `'look'` only. To keep
them over your own back, write a card class.

## Writing a card class

When a different back is not enough, extend `IntroCard`. The scene builds one per slide with
`new`, then calls `draw()` once per orientation.

```ts
import { IntroCard, IntroScene } from '@artubeplate/core/scenes';

new IntroScene({ cards, cardClass: MyCard });        // every card
cards[2].cardClass = MyBigWinCard;                   // one card
```

What a card gets, in `this.ctx`:

| Field | What it is |
| --- | --- |
| `slide` | the slide: `title`, `text`, `image`, `badge` |
| `design` | the card's design for this orientation: `width`, `height`, `padding`, `back`, `image`, `title`, `body`, `accent` |
| `theme` | the resolved theme: look, accent, colours, fonts |
| `orientation`, `index`, `count` | where the card is |
| `picture` | the slide's image, loaded, or null |
| `lookup` | any other texture the scene loaded, by name |
| `reducedMotion` | the player asked for less motion |

`this.size` is the card's size. `this.face` is a container hung on the card's centre: draw into
it from its top-left corner `(0, 0)` to `(width, height)`. `this.k` is 1 in landscape and 1.4
upright; multiply your spacing by it.

`draw()` calls these in order. Override any of them:

| Method | Default |
| --- | --- |
| `slots()` | where the picture goes and where the caption starts |
| `drawBack()` | the design's `back` |
| `innerBox()` | the inside of the back: where the light, the shine and the name plate go |
| `drawLight(box)` | rays, a glow and the shine, inside `innerBox()` |
| `drawPictureFrame(box)` | a recessed frame, when `image.frame` asks for one |
| `drawPicture(box)` | the art, else the badge, else an emblem |
| `drawWords(slots)` | the plate or bar, `drawTitle(y)`, `drawText(y, maxHeight)` |

The draw methods return a display object or null; `drawWords` adds its own pieces. `draw()` adds
each piece to the face and keeps it in `back`, `light`, `picture`, `title` or `text`, so the
motion hooks can move it.

### Motion

The scene owns the card as a whole: its place, scale, turn and alpha, from the layout and the
entrance. The card owns what is inside `face`, on three hooks:

| Hook | When | Default |
| --- | --- | --- |
| `enter(tl, at)` | on the entrance's timeline, `at` = when the card has arrived | nothing: the card arrives as it is. With `theme.idle: true` the picture pops and a shine runs over |
| `idle()` | once the prompt is up; return a function that stops it | nothing. With `theme.idle: true` the picture floats, the glow breathes, the rays turn |
| `exit(tl, at)` | on the timeline `morph()` plays on the way out | nothing |

`enter` is not called with an entrance function of your own (call it from there if you want it).
None of the hooks run with reduced motion. Kill your own tweens in the stop function and in
`destroy()`.

### A card with a nine-slice frame

```ts
import { Assets, NineSliceSprite } from 'pixi.js';
import { IntroCard } from '@artubeplate/core/scenes';

class GildedCard extends IntroCard {
  protected override drawBack() {
    const { width, height } = this.size;
    return new NineSliceSprite({ texture: Assets.get('ui/card-frame'), leftWidth: 48, topHeight: 48, rightWidth: 48, bottomHeight: 48, width, height });
  }

  // The frame is 16 wide: the light and the name plate stay inside it.
  protected override innerBox() {
    const b = 16 * this.k;
    return { x: b, y: b, width: this.size.width - b * 2, height: this.size.height - b * 2, radius: 19 * this.k };
  }
}
```

### A card drawn with pixi-silk

```ts
import { tweens } from '@artubeplate/core/motion';
import { SilkGraphics, vertical } from 'pixi-silk';
import { IntroCard, mixColor, type IntroArea } from '@artubeplate/core/scenes';

class TicketCard extends IntroCard {
  private ring: SilkGraphics | null = null;

  protected override drawBack() {
    const { width: w, height: h } = this.size;
    const accent = this.ctx.theme.accent;
    const g = new SilkGraphics();
    g.roundRect(0, 0, w, h, 40 * this.k, 0.6)
      .fill({ gradient: vertical([mixColor(accent, 0x150c24, 0.72), 0x0c0814]) })
      .stroke({ width: 3 * this.k, color: accent });
    return g;
  }

  protected override drawLight(box: IntroArea) {
    const light = super.drawLight(box);
    this.ring = new SilkGraphics();
    this.ring.circle(0, 0, box.height / 2).stroke({ width: 3, color: this.ctx.theme.accent, dash: [14, 10] });
    this.ring.position.set(box.x + box.width / 2, box.y + box.height / 2);
    light?.addChild(this.ring);
    return light;
  }

  override idle() {
    const stop = super.idle();
    if (!this.ring || this.ctx.reducedMotion) return stop;
    const turn = tweens.to(this.ring, { rotation: '+=6.283', duration: 16, ease: 'none', repeat: -1 });
    return () => { stop?.(); turn.kill(); };
  }
}
```

Both classes run in the storybook story "Intro cards: looks and card classes"
(`storybook/src/stories/intro/custom-cards.story.ts`), with a control to switch between them and
the three looks.

### Cards that are not slides

A card can also be any `Container` of yours, centred on its origin, passed in `cards`. The scene
scales it to the card width and moves it as a whole. It gets no theme and no motion hooks.

## Files

- `packages/core/src/scenes/intro.ts`: the scene, its options, `IntroScene.from`.
- `packages/core/src/scenes/intro-theme.ts`: the looks, the theme, the highlight rule.
- `packages/core/src/scenes/intro-looks.ts`: what the looks draw (backs, light, plate, pager).
- `packages/core/src/scenes/intro-card.ts`: card designs, backs, `IntroCard`.
- `packages/core/src/silk/cards.ts`: `silkPainter`, `silkCardBack`, `silkTicket`.
