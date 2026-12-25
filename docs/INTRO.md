# The intro screen

The intro is the info screen between the loader and the game: the logo, a few feature cards and a
prompt. Each card holds a picture (symbol art, a badge such as `5,000×`, or an emblem), a caption
and a short text.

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

This page covers the look. Layouts, entrances and exits are in
[SCENES.md](SCENES.md#the-intro-screen).

## On or off

The intro is opt in. In a game made from the template it is in `src/game/intro.ts`:

| Switch | Effect |
| --- | --- |
| `export const INTRO = false;` | No intro. |
| `intro.show: false` in the math's `settings.config` | No intro. |
| `?intro=0` | No intro. |
| `?intro=1` | Shows it even after the player ticked "Don't show again". |

## The default

With no `theme` the page uses the `plate` look:

- A dark scrim over the game, the logo or title on top, the subtitle under it.
- Cards are dark square rects with a hard stroke. Type is flat.
- The picture is inside the card, then the caption, a short bar in the accent, and the text.
- Numbers in the text (`5,000×`, `×2`, `16`, `25%`) and words between `**` take the highlight colour.
- Nothing on a card moves at rest. The prompt pulses.
- A phone held upright shows one card at a time, with square pager marks under it.

The cards come in at 0.15 s, the extras and the logo at 0.85 s, the prompt at 1.5 s. More cards
push the last two later. A click or tap counts once the prompt is up. With reduced motion every
move is a short fade.

## Looks

| `theme` | What it is |
| --- | --- |
| `'plate'` | The default. A dark square rect with a hard stroke, flat type. |
| `'framed'` | A metal frame in the accent, rays and a glow, the picture over the top edge, a name plate. |
| `'glass'` | Frosted glass with a bright rim and a sheen. |
| `'minimal'` | No frame. A faint plate, the picture, the caption, a short bar in the accent, the text. |

```ts
new IntroScene({ cards, theme: 'glass' });
new IntroScene({ cards, theme: { look: 'framed', accent: 0x7fd6ff } });
```

## The theme

A theme is a look plus your changes to it. Every field is optional.
The studio theme file stands under it: [THEME.md](./THEME.md).

| Field | What it sets | Default (`plate`) |
| --- | --- | --- |
| `look` | `plate`, `framed`, `glass` or `minimal` | `plate` |
| `accent` | The highlights, the bar under a caption, the check mark, the lit pager mark. The scene's own `accent` option sets it too, and the theme's wins. | `0xdcfa43` |
| `colors` | `back` (top and bottom), `frame`, `title`, `text`, `highlight`, `glow`, `pageTitle`, `prompt` | |
| `radius` | Corner radius, landscape units | 0 |
| `padding` | Space inside a card, landscape units | 26 |
| `frame` | Width of the stroke or frame, landscape units | 2 |
| `fonts` | `family` for every text, and style changes for `title`, `text`, `pageTitle`, `subtitle`, `prompt` | the kit's roles |
| `prompt` | `tap` and `click` words, `motion`: `pulse`, `fade` or `none` | "Tap to continue", "Click to continue", `pulse` |
| `highlight` | `'numbers'`, a `RegExp`, or `false` | `'numbers'` |
| `bleed` | How far the picture reaches above the card, as a share of its height, up to 0.4 | 0 (`framed`: 0.07) |
| `rays` | Rays behind the picture | off (`framed`: on) |
| `idle` | Motion inside the cards: the picture pops in and floats, the light breathes, a shine runs | off |
| `scrim` | How dark the game gets under the page, 0 to 1 | 0.86 |
| `dots` | Pager marks on a paged layout. Squares when `radius` is 0. | on |

Portrait type is 1.4 times the landscape size. Set card sizes for landscape only.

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

### The words on the page

The prompt reads `theme.prompt.tap` or `theme.prompt.click`. `continueLabel` sets one line for
every screen. The checkbox reads `dontShowAgain.label`. Left unset, all three come from the kit's
translations in the session's language. A game overrides them in `config.messages`:

```ts
messages: {
  en: { intro_tap: 'Tap to continue', intro_click: 'Click to continue', intro_dont_show: "Don't show this again" },
}
```

### The title area

`title` takes words, drawn in the page title style and shrunk to one line, or a `Container` with
the game's logo art, fitted into the title area. A logo that stays on screen after the intro goes
in `logo`.

## Card backs

`card.back` swaps the back and keeps the rest of the card. Set it on the scene's `card` for every
card, or on a slide's `card` for one.

| `back` | What it is |
| --- | --- |
| `'look'` | The theme's look, with its light. The default. |
| `'card'`, `'box'`, `'inset'`, `'pill'`, `{ fill, border… }` | A built-in panel. |
| `{ texture }` | A texture stretched to the card. |
| `{ texture, slice }` | A nine-slice. |
| `(card) => …` | A painter: draw into `card.graphics`, or return any display object. |
| `silkPainter((g, size, card) => …)` | A pixi-silk shape you draw on a `SilkGraphics`. |
| `silkCardBack({ … })` | A ready pixi-silk card, square by default. Options add a gradient, a stroke, a radius, a shadow, a glow or a ticket shape. |
| a `Container` | Any display object, for one card only. |
| `false` | No back. |

```ts
card: { back: { texture: 'ui/card-frame', slice: 48, resolution: 2, outset: 12 } }
```

| Option | What it is |
| --- | --- |
| `slice` | Corner depth in texture pixels: one number, or `{ left, top, right, bottom }`. |
| `resolution` | Texture pixels per design unit. Default 1. |
| `outset` | How far the texture reaches past the card's box, for a baked shadow. |
| `fallback` | What to draw when the texture is missing. Default `'look'`. |

A pixi-silk shape:

```ts
import { silkPainter } from '@artubeplate/core/silk';
import { vertical } from 'pixi-silk';

card: {
  back: silkPainter((g, { width, height }, card) => {
    g.rect(0, 0, width, height)
      .fill({ gradient: vertical([0x2b2140, 0x0d0a14]) })
      .stroke({ width: 3, color: card.accent });
  }),
}
```

A painter is called again when the phone turns. A painter that throws is replaced by the look,
with a warning in the console. The glow and the rays come with `'look'` only.

## Writing a card class

When a different back is not enough, extend `IntroCard`. The scene builds one per slide, then
calls `draw()` once per orientation.

```ts
import { IntroCard, IntroScene } from '@artubeplate/core/scenes';

new IntroScene({ cards, cardClass: MyCard });        // every card
cards[2].cardClass = MyBigWinCard;                   // one card
```

`this.ctx` holds:

| Field | What it is |
| --- | --- |
| `slide` | The slide: `title`, `text`, `image`, `badge` |
| `design` | The card's design for this orientation: `width`, `height`, `padding`, `back`, `image`, `title`, `body`, `accent` |
| `theme` | The resolved theme |
| `orientation`, `index`, `count` | Where the card is |
| `picture` | The slide's image, loaded, or null |
| `lookup` | Any other texture the scene loaded, by name |
| `reducedMotion` | The player asked for less motion |

`this.size` is the card's size. `this.face` is a container on the card's centre: draw into it from
`(0, 0)` to `(width, height)`. `this.k` is 1 in landscape and 1.4 upright. Multiply your spacing
by it.

`draw()` calls these in order. Override any of them:

| Method | Default |
| --- | --- |
| `slots()` | Where the picture goes and where the caption starts |
| `drawBack()` | The design's `back` |
| `innerBox()` | The inside of the back |
| `drawLight(box)` | Rays, a glow and the shine, inside `innerBox()` |
| `drawPictureFrame(box)` | A recessed frame, when `image.frame` asks for one |
| `drawPicture(box)` | The art, else the badge, else an emblem |
| `drawWords(slots)` | The plate or bar, `drawTitle(y)`, `drawText(y, maxHeight)` |

### Motion

The scene moves the card as a whole. The card moves what is inside `face`, on three hooks:

| Hook | When | Default |
| --- | --- | --- |
| `enter(tl, at)` | On the entrance's timeline. `at` is when the card has arrived. | Nothing. With `theme.idle: true` the picture pops and a shine runs over. |
| `idle()` | Once the prompt is up. Return a function that stops it. | Nothing. With `theme.idle: true` the picture floats, the glow breathes, the rays turn. |
| `exit(tl, at)` | On the timeline `morph()` plays on the way out. | Nothing. |

`enter` is not called when the entrance is a function of your own. Kill your own tweens in the
stop function and in `destroy()`.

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
    return { x: b, y: b, width: this.size.width - b * 2, height: this.size.height - b * 2, radius: 0 };
  }
}
```

### A card with its own idle

```ts
import { tweens } from '@artubeplate/core/motion';
import { SilkGraphics } from 'pixi-silk';
import { IntroCard, type IntroArea } from '@artubeplate/core/scenes';

class RingCard extends IntroCard {
  private ring: SilkGraphics | null = null;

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

The story `storybook/src/stories/intro/custom-cards.story.ts` runs card classes like these.

### Cards that are not slides

A card can be any `Container` of yours, centred on its origin, passed in `cards`. The scene scales
it to the card width and moves it as a whole. It gets no theme and no motion hooks.

## Files

| File | Holds |
| --- | --- |
| `packages/core/src/scenes/intro.ts` | The scene, its options, `IntroScene.from` |
| `packages/core/src/scenes/intro-theme.ts` | The looks, the theme, the highlight rule |
| `packages/core/src/scenes/intro-looks.ts` | What the looks draw |
| `packages/core/src/scenes/intro-card.ts` | Card designs, backs, `IntroCard` |
| `packages/core/src/silk/cards.ts` | `silkPainter`, `silkCardBack`, `silkTicket` |
