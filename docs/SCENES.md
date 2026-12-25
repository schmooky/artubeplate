# Scenes, transitions and the intro screen

`@artubeplate/core/scenes` switches a game's screens: loader to intro, intro to game, into and out
of a bonus. Scenes are pixi v8 Containers. Their motion is written as timelines of the kit's
tweener, `tweens` and `Timeline`, exported here and from `@artubeplate/core/motion`.

```ts
import { SceneDirector } from '@artubeplate/core/scenes';

const director = new SceneDirector(app, { speed: () => turbo.speed });
director.backdrop.addChild(background);   // persistent, below every scene
director.foreground.addChild(logo);       // persistent, above every scene
director.add(intro).add(game);
await director.go('intro');
```

## The director

| Layer | What goes there |
|---|---|
| `backdrop` | The shared background. A scene change does not touch it. |
| `scenes` | The current scene's view. |
| `foreground` | What stays across scenes: the logo, a jackpot meter. |
| `overlay` | Where transitions draw. |

| Call | What it does |
|---|---|
| `go(id, { transition, data })` | Switches scenes. Inside the swap it calls the old scene's `detached()` and the new one's `attached()`. |
| `play(transition, change)` | Runs a transition around a change inside a scene, such as a theme switch. |
| `snapshot()` | The screen in a new texture. |

Calls are queued: a switch requested during a transition waits for it. `speed` scales every
transition.

## Scenes are pixi Containers

Extend `SceneContainer`, add your Sprites and Texts, and lay them out in a design frame. The
default frame is 1920×1080.

```ts
import { Assets, Sprite } from 'pixi.js';
import { SceneContainer, place, popIn, fadeOut, tweens, type Fit, type Timeline } from '@artubeplate/core/scenes';

export class InfoScreen extends SceneContainer {
  private cards: Sprite[] = [];

  constructor() {
    super('info');
  }

  async enter(): Promise<void> {
    await Assets.load(['splash/a.png', 'splash/b.png']);
    this.cards = [Sprite.from('splash/a.png'), Sprite.from('splash/b.png')];
    for (const s of this.cards) s.anchor.set(0.5);
    this.addChild(...this.cards);
    this.layout(this.fit);
  }

  override layout(fit: Fit): void {
    if (!this.cards.length) return; // before enter()
    place(this.cards[0]!, fit, 752, 618, 0.54);
    place(this.cards[1]!, fit, 1168, 618, 0.54);
  }

  entered(): void {
    popIn(tweens.timeline(), this.cards, { at: 0.15, stagger: 0.12 });
  }

  outro(tl: Timeline): void {
    fadeOut(tl, this.cards); // what morph() plays on the way out
  }
}
```

| Hook | When |
|---|---|
| `layout(fit)` | Every resize, and before each entry. `fit.toScreen(x, y)` maps design units to the screen. `place(obj, fit, x, y, scale)` does it for you. |
| `enter(data)` | Before the transition starts. Load textures here. |
| `entered()` | The scene is fully on screen. Start its own timeline here. |
| `leave()` / `left()` | Before and after it goes away. |
| `update(ms)` | Every frame while it is current. |
| `intro(tl)` / `outro(tl)` | Its part of a `morph()`. |

| Helper | Move |
|---|---|
| `popIn(tl, targets, { at, stagger, turn })` | Scale up from nothing with a back-out while unwinding a turn, staggered. |
| `dropIn(tl, targets, { at, distance })` | Fall in from above with a back-out. |
| `fadeIn` / `fadeOut` | Fade in or out. |
| `scaleIn(tl, target)` | Scale in from nothing around the target's pivot. |

Any object with `id` and `view` (a Container) is a Scene.

## Transitions

A transition is a function you pass to `director.go()` or `director.play()`:

```ts
import { shader, slide, cover, spineCurtain, transition } from '@artubeplate/core/scenes';

await director.go('bonus', { transition: shader('burn') });
await director.go('game', { transition: slide({ direction: 'up' }) });
await director.go('bonus', { transition: transition('irisClose', { color: 0x1a0033 }) });   // by name
```

### The basics

| Transition | What the player sees |
|---|---|
| `cut()` | An instant switch. |
| `dim({ alpha, color, duration, hold })` | A veil fades in, the swap happens behind it, the veil fades out. `alpha: 1` is a fade to black. |
| `fadeThrough({ color, in, hold, out })` | Out to a colour and in from it. Black by default. |
| `morph({ out, in })` | The backdrop and the foreground stay. Objects animate away, the swap happens, new objects animate in. |

`morph()` without options plays the outgoing scene's `outro` and the incoming scene's `intro`. For
a change inside a scene, name the objects:

```ts
await director.play(
  morph({ out: [titlePlaque], in: (tl) => tl.from(bonusPlaque.scale, { x: 0, y: 0, ease: 'back.out(2)' }) }),
  () => setTheme('bonus'),
);
```

### Moves

Moves animate a picture of each screen. They need no shader.

| Transition | What the player sees |
|---|---|
| `crossfade({ duration, ease })` | The old screen fades into the new one. |
| `slide({ direction, duration, ease, shade })` | The new screen slides in over the old one (`left`, `right`, `up`, `down`), which darkens under it. |
| `push({ direction, duration, ease })` | The new screen pushes the old one off. |
| `zoomThrough({ direction, scale, origin, duration, color })` | `in`: the old screen rushes at the viewer and fades. `out`: it falls away. `origin` is the point both scale around. |

### Flat transitions

Hard rectangles close over the screen, the swap happens behind them, and they open again. No
snapshot and no shader.

| Transition | What the player sees | Close, open (s) |
|---|---|---|
| `panelWipe({ direction })` | One panel crosses the screen and keeps going. | 0.24, 0.24 |
| `bars({ count, from, stagger })` | Stacked bars shoot in from the sides one after another. | 0.3, 0.3 |
| `shutter({ count, from, stagger })` | Upright slats widen until they touch, then thin away. | 0.28, 0.28 |
| `seam({ axis, at })` | Two panels meet on a line and part again. | 0.2, 0.24 |
| `plate({ origin, frame })` | A framed plate grows from a point, then folds flat. | 0.2, 0.2 |
| `aperture({ center, openAt })` | Four panels close a square window on a point. | 0.26, 0.26 |
| `grid({ cells, order, origin })` | Squares fill the screen by `rows`, `columns`, `diagonal` or out from a `point`. | 0.3, 0.3 |
| `band({ size, at, band, ink, drift })` | The screen shuts on a coloured band with the message running along it. | 0.22, 0.22 |

All of them take `color`, `accent`, `edge`, `in`, `out`, `hold`, `easeIn`, `easeOut`, `tapToSkip`,
`signal` and `message`.

A `message` is a line of type shown while the screen is covered. `{name}` in it is an inline
object: a texture, a display object, or a function that makes one.

```ts
await director.go('bonus', {
  transition: seam({
    message: { text: '3 {scatter} FREE SPINS', inlines: { scatter: () => new ScatterSymbol(), wild: Texture.from('wild') } },
  }),
});   // "3 {scatter} FREE SPINS"
```

The text is pixi-silk rich text, so Arabic and Hebrew are ordered for you. It wraps and shrinks
to fit the screen. A name with no object stays as text. Its options are `fontFamily`,
`fontWeight`, `size` (a share of the screen's shorter side), `fill`, `align`, `direction`,
`letterSpacing`, `maxWidth`, `maxHeight`, `hold` and `enter`. An inline can be
`{ object, height, margin, align }`, with sizes in ems. The hold defaults to the reading time of
the line (`messageHold`), and to 0 without a message.

### Covers

A display object hides the screen while the scenes change:

```ts
cover({ view: curtainSprite, size: { width: 1920, height: 1080 }, from: 'left' });   // your art
cover({ view: swipePanel({ color: 0x111111, accent: 0xffd34d }), from: 'top' });     // a panel drawn in code
spineCurtain({ spine: curtain, size: { width: 1920, height: 1080 } });               // `close` plays, the swap, `open` plays
```

| Option of `cover()` | Default | What it does |
|---|---|---|
| `view` | | The game's object, or a factory called once per transition. |
| `size` | its local bounds | The size the art was drawn for, centred on its origin. |
| `fit` | `'cover'` | Scale the art until it hides the whole screen. `'none'` leaves its scale alone. |
| `from` / `to` | `'left'` / the opposite edge | `left`, `right`, `top`, `bottom` or `fade`. |
| `in` / `hold` / `out` | `0.45` / `0.12` / `0.45` | Seconds to cover, to stay, to leave. |
| `close` / `open` | the sweep | Your own way to cover and uncover. Resolve when done. |
| `destroy` | only factory-made art | The game's own object is handed back as it was found. |
| `timeout` | `6` | Seconds a custom `close` or `open` may take before the transition goes on without it. |

A Spine curtain has an animation `close` whose last frame hides everything and an animation `open`
that starts there and ends with nothing visible, both centred on the origin for the frame given
as `size`. The skeleton is typed by the one call made on it (`play`). It is not destroyed.

### Shaders

`shader(preset, { duration, ease, uniforms, fallback })` blends the two screens on the GPU.

| Family | Presets |
|---|---|
| Fades and dissolves | `fade`, `dissolve`, `noise`, `burn` |
| Wipes | `wipe`, `directional`, `barn`, `blinds`, `clock`, `wind` |
| Shapes | `iris`, `circle`, `irisClose`, `diamond`, `burst`, `halftone`, `squares`, `peel` |
| Through a colour | `flash`, `curtain` |
| Distortions | `pixelate`, `mosaic`, `zoomBlur`, `glitch`, `ripple`, `swirl` |

Preset parameters have defaults in `SHADER_UNIFORMS`. A number is a float, an array of two to
four numbers a vector, and `rgb(0xrrggbb)` turns a colour into one:

```ts
shader('directional', { uniforms: { direction: [0, -1], softness: 0.2 } });      // a soft wipe, bottom to top
shader('irisClose', { uniforms: { center: [0.31, 0.44], color: rgb(0x1a0033) } }); // closes on the scatter
```

| Preset | Parameters (defaults) |
|---|---|
| `directional` | `direction` ([1, 0]), `softness` (0.08) |
| `barn` | `vertical` (0), `softness` (0.04) |
| `blinds` | `count` (9), `vertical` (0), `stagger` (0.35), `softness` (0.06) |
| `clock` | `center` ([0.5, 0.5]), `startAngle` (−π/2), `clockwise` (1), `softness` (0.02) |
| `wind` | `size` (0.22) |
| `circle`, `diamond` | `center`, `softness` (0.03) |
| `irisClose` | `center`, `color` (black), `softness` (0.006) |
| `squares` | `size` ([14, 8]), `softness` (0.45) |
| `noise` | `scale` (6), `softness` (0.08) |
| `burn` | `color` (orange), `scale` (5), `width` (0.08) |
| `flash` | `color` (white), `intensity` (1.2) |
| `curtain` | `color` (deep red), `folds` (9) |
| `mosaic` | `cells` (14) |
| `zoomBlur` | `center`, `strength` (0.35), `zoom` (0.25) |
| `glitch` | `strength` (0.7), `blocks` (18) |
| `ripple` | `center`, `amplitude` (0.035), `frequency` (28), `speed` (10) |
| `swirl` | `strength` (5) |

`shader` also takes your own GLSL. Write `vec4 transition(vec2 uv)` using `getFromColor(uv)`,
`getToColor(uv)`, `progress` (0 to 1) and `ratio` (width ÷ height), the convention of the
gl-transitions collection. Your uniforms are declared from the values you pass:

```ts
shader({
  glsl: `vec4 transition(vec2 uv) {
    float band = smoothstep(0.0, edge, progress * (1.0 + edge) - uv.y);
    return mix(getFromColor(uv), mix(vec4(tint, 1.0), getToColor(uv), band), band);
  }`,
  uniforms: { edge: 0.15, tint: rgb(0xffd34d) },
}, { duration: 0.8 });
```

Write the body in GLSL ES 1.00: float literals with a decimal point, constant loop bounds.

### The registry

`TRANSITIONS` lists every transition by name with a `description`, a `kind` (`basic`, `flat`,
`move`, `shader`, `cover`) and `create(tuning)`. `transition(name, tuning)` builds one, and
`transitionNames()` gives the names. The tuning is `{ duration, ease, color, uniforms, message }`.

```ts
import { TRANSITIONS, transitionNames } from '@artubeplate/core/scenes';

for (const name of transitionNames()) {
  addButton(name, TRANSITIONS[name].description, () => director.go(next(), { transition: TRANSITIONS[name].create() }));
}
```

The names: `cut`, `dim`, `fadeToBlack`, `fadeToWhite`, `morph`, `panelWipe`, `panelDrop`, `bars`,
`shutter`, `seam`, `seamHorizontal`, `plate`, `aperture`, `gridRows`, `gridDiagonal`, `gridPoint`,
`band`, `crossfade`, `slideLeft` /
`Right` / `Up` / `Down`, `pushLeft` / `Right` / `Up` / `Down`, `zoomIn`, `zoomOut`, `swipe`,
`swipeDown`, `fade`, `dissolve`, `noise`, `burn`, `wipe`, `wipeRight` / `Left` / `Down` / `Up`,
`wipeDiagonal`, `barn`, `barnVertical`, `blinds`, `blindsVertical`, `clock`, `clockReverse`,
`wind`, `iris`, `circle`, `irisClose`, `diamond`, `burst`, `halftone`, `squares`, `peel`, `flash`,
`curtain`, `pixelate`, `mosaic`, `zoomBlur`, `glitch`, `ripple`, `swirl`.

### What every transition does

| Case | Behaviour |
|---|---|
| Speed | The director's `speed` scales it. |
| Snapshots | Moves and shaders work on pictures of the two screens, so animation underneath pauses. Where the renderer cannot take a picture, they dip through black. |
| No WebGL, or a fragment that does not compile | A shader transition runs `fallback`: a `crossfade()` of at most half a second unless you give another. The fragment is compiled once per context as a test, with one warning in the console. |
| Skipping | A flat transition ends at once on a tap on the covered screen, or when its `signal` aborts. The swap is still made. |
| Reduced motion | A plain crossfade in place of every move, cover and shader. A flat transition cuts, and with a message it shows a still plate for the hold. `setReducedMotion(true | false)` overrides the system setting, `setReducedMotion(null)` follows it again, `reducedMotion()` reads it. |
| A failing swap | The overlay is emptied, the snapshots are freed and the scene layer is shown again. |

## The intro screen

`IntroScene` is an info screen: the game's logo, and feature cards with an image, a title and a
text each. The look, the theme, card classes and how to switch it off are in
[INTRO.md](INTRO.md). This section covers card design, layout and motion.

```ts
import { IntroScene } from '@artubeplate/core/scenes';

const intro = new IntroScene({
  cards: [
    { title: 'Wild multipliers', text: 'Wilds carry ×2 or ×3…', image: 'intro/wild.png' },
    myOwnCard,                                  // or your Container, centred on its origin
    { title: 'Win up to 5,000×', text: 'Buy Free Spins for 100× the bet.', badge: '5,000×' },
  ],
  extras: [volatilityStrip],                    // dropped in after the cards, faded out with the intro
  logo,                                         // persistent (director.foreground): dropped in, then kept
  dontShowAgain: { key: 'my-game.intro.hidden' },
});
director.add(intro);
await director.go('intro');
await intro.done;
await director.go('game', { transition: morph() });
```

- Clicks, taps, Space and Enter count once the prompt is up.
- "Don't show this again" is remembered per `key`.
- Landscape shows the cards in a row. Portrait shows one card at a time with pager marks.
- In a game built from the template the cards come from the math: `settings.config.intro.slides`,
  or cards derived from the wild, the free spins, the max win and the session's buy and boost
  modes (`buildIntroSlides` in `@artubeplate/core/rules`).

### Card design

`card` is the design of every card. A slide's own `card` goes over it, and `landscape` or
`portrait` inside either go over that for one orientation. Sizes are design units. The page is
1920×1080, or 1080×1920 in portrait. Inside a card everything is measured from its top left.

| Option | What it sets | Default |
| --- | --- | --- |
| `back` | See [Card backs](INTRO.md#card-backs) | `'look'` |
| `width`, `height`, `padding` | The card's size and the space kept clear at its edges | 480 × 560, 26. In portrait 760 × 900, 34. |
| `image` | The art's box: `x`, `y`, `width`, `height`, `fit` (`contain`, `cover`), `frame`, `inset`, `mask` (`box`, `circle`, a corner radius, your own shape) | |
| `title`, `body` | `x`, `y`, `width`, `align`, `role`, `style`, `gap`, `maxHeight` | Centred under the image |
| `accent`, `tint` | The colour handed to a painter, and a tint over the back | The scene's `accent`, none |

```ts
new IntroScene({
  cards,
  card: {
    back: { texture: 'ui/card-frame', slice: 48, outset: 16 },   // one frame, any card size
    image: { frame: false },
    title: { style: { fill: 0xffe9a8 } },
    portrait: { width: 820, height: 980 },
  },
});
```

`@artubeplate/core/silk` has painters:

```ts
import { silkCardBack, silkTicket } from '@artubeplate/core/silk';

card: { back: silkCardBack({ gradient: [0x262a33, 0x0d0f13], stroke: { width: 2, color: 0xffffff, alpha: 0.3 } }) }

// Per card: a ticket outline in the card's accent.
card: { back: silkCardBack((card) => ({ shape: silkTicket({ notch: 26 }), stroke: { width: 3, color: card.accent } })) }
```

Only `@artubeplate/core/silk` imports pixi-silk. `IntroScene` takes painters and does not load it.

### Page layout

`layout` says where the cards, the logo, the title, the extras, the prompt and the checkbox go. It
takes a preset name, a preset with options, your own function, or `{ landscape, portrait }` for
one each.

| Preset | Cards |
| --- | --- |
| `row` | Side by side. The default in landscape. |
| `carousel` | One per page. The default in portrait. |
| `column` (`stack`) | One under another. |
| `fan` | Overlapped and turned like a hand of cards (`spread`, `overlap`, `arc`). |
| `grid` | `columns` × `rows` per page. More cards make more pages. |

- A preset shrinks the cards to keep them inside its `area`, unless `fit: false`. It does not
  grow them.
- Any piece can be moved in the same object:
  `{ preset: 'grid', columns: 2, prompt: { x: 960, y: 1000 } }`.
- Without a `layout` the page shows the first three cards. With one, every card is shown.

A layout function gets the design frame, the orientation, the card count and the cards' sizes. It
returns a placement per card (`x`, `y`, and optionally `scale`, `rotation`, `alpha`, `zIndex`),
plus any other piece it moves. Return `pages` (card indices per page) to page the cards, and
`logo` to move the game's logo for the intro.

### How the page arrives and leaves

`entrance` and `exit` take a preset name, a preset with options, or your own function, for both
orientations or one each.

| Entrance | Cards |
| --- | --- |
| `spin` | Scale up from nothing, unwinding a turn. The default. |
| `rise` / `drop` | Come up from below, or down from above. |
| `deal` | Slide in from one side, one after another (`from: 'left' \| 'right'`). |
| `flip` | Turn over on their vertical axis. |
| `fade` | Fade in. |
| `none` | Are there at once. |

Exits are `fade` (the default), `rise`, `drop`, `spin`, `deal`, `flip` and `none`.

After the cards, the extras and the logo drop in and the prompt fades up. Input counts from 1.5 s
with the defaults and up to three cards, later when the cards take longer. A preset with options
sets the times by hand: `{ preset: 'deal', from: 'left', stagger: 0.2, promptAt: 2 }`.

Your own function gets the timeline, the pieces and a context. Pieces are already where the
layout put them, so tween from somewhere. `ctx.distance(designUnits, piece)` turns design units
into the units that piece moves in. Input counts from a `ready` label if you add one, else from
the number you return, else from the end of the timeline.

```ts
new IntroScene({
  cards,                                              // five of them
  logo,
  layout: ({ design, count }) => ({
    cards: Array.from({ length: count }, (_, i) => ({
      x: design.width / 2 + (i - (count - 1) / 2) * 330,
      y: 600 + Math.abs(i - (count - 1) / 2) * 30,
      scale: 0.7,
      rotation: (i - (count - 1) / 2) * 0.05,
      zIndex: i,
    })),
    logo: { x: 260, y: 110, scale: 0.6 },
    prompt: { x: design.width / 2, y: 990 },
  }),
  entrance: (tl, parts, ctx) => {
    tl.from(parts.cards, { y: `+=${ctx.distance(700)}`, alpha: 0, duration: 0.6, stagger: 0.1, ease: 'expo.out' }, 0.1);
    tl.from(parts.extras, { alpha: 0, duration: 0.3 }, 0.6);
    tl.fromTo([parts.prompt, parts.checkbox].filter(Boolean), { alpha: 0 }, { alpha: 1, duration: 0.3 }, 1);
    tl.addLabel('ready', 1);                          // clicks count from here
  },
  exit: (tl, parts) => {
    tl.to(parts.cards, { y: '-=120', alpha: 0, duration: 0.3, stagger: 0.05 }, 0);
    tl.to([...parts.extras, parts.prompt, parts.checkbox].filter(Boolean), { alpha: 0, duration: 0.2 }, 0);
  },
});
```

With `prefers-reduced-motion` the entrance, the exit and the page turns become short fades, your
own functions included. `reducedMotion: false` always plays the full moves, `true` plays none.
The default is `'auto'`.

### Pages

A layout with more than one page turns them by itself every 2.6 s. The player can swipe sideways,
tap the outer 18% of the screen at either side, or press the arrow keys. A page turn does not
continue. A tap elsewhere, Space or Enter does.

```ts
carousel: { rotateEvery: 4, swipe: true, tapSides: 0.2, keys: true, dots: true }
```

| Option | Effect |
| --- | --- |
| `rotateEvery: false` | Pages turn by hand only. |
| `tapSides: false` | Every tap continues. Swipes still turn. |
| `dots` | Pager marks. On by default, from the theme's `dots`. |

`intro.turn(1)` and `intro.turn(-1)` turn from code. `intro.page` and `intro.pageCount` say where
it is.

### How the core waits for it

The view returned from `mountView` may implement `whenPlayable()`. The core keeps the HUD
transparent and inert, and holds the first idle and the free rounds offer, until it resolves. The
template's scene implements it.

## Bonus screens

```ts
import { BonusIntroScene, TotalWinScene, dim, shader } from '@artubeplate/core/scenes';

const rules = new BonusIntroScene({
  director,                                   // its screen becomes the grey freeze frame behind
  title: 'Free Spins',
  headline: 'You won 12 free spins!',
  body: bonusRules(slot, title),              // from `@artubeplate/core/rules`
  left: scatterArt, right: wildArt,           // optional, centred on their origin
  autoContinueMs: autoplay ? 2500 : undefined,
});
director.add(rules);
await director.go(rules.id, { transition: shader('fade', { duration: 0.6 }) });
await rules.done;                             // the player clicked, tapped or pressed Space or Enter
await director.go('game', { transition: shader('dissolve') });

const total = new TotalWinScene({ director, amount, format: hud.format, note: '12 free spins played' });
director.add(total);
await director.go(total.id, { transition: shader('fade', { duration: 0.6 }) });
await total.done;
await director.go('game', { transition: dim() });
```

| Scene | What it shows |
|---|---|
| `BonusIntroScene` | The bonus's name, or `titleArt` in its place. A dark card with the award (`headline`) and what the bonus does (`body`, a paragraph each). Optional art either side, under the card in portrait. "Click to continue". |
| `TotalWinScene` | "TOTAL WIN" or `titleArt`, the amount counting up, a line under it (`note`), optional `art` behind the amount or, with `artAt: 'side'`, beside the type. "Click to continue". |

- Both are drawn over a grey, blurred freeze frame of what the director showed when they arrived.
  `backdrop: { saturation, brightness, blur }` tunes it.
- Both hide the director's foreground while they are up.
- The first click during the entrance finishes it. The next one continues.
- `autoContinueMs` continues by itself, for autoplay and replays.
- `PromptScene` is the base class, for screens of your own.

`bonusName(slot)` and `bonusRules(slot, title)` in `@artubeplate/core/rules` give the copy: the
`bonus` section of the math's config, else `texts.freeSpins`, else lines derived from sticky
wilds, wild multipliers and retriggers.

While a bonus plays, the core ignores skips (Space, STOP, a tap) unless the game config sets
`bonusSkip: true`. A skip ends one step ([STEPS.md](STEPS.md)).

## SmartContainer: one layout per orientation, in design units

A `SmartContainer` fits a design viewport into a real one and does it again on every resize and
orientation change. The layout is data, per orientation.

```ts
import { SmartContainer, SmartViewport } from '@artubeplate/core/scenes';

// An anchor: the origin is on a point of the screen, scaled from 1080×1920 / 1920×1080.
const banner = new SmartContainer({
  portraitData: { valign: 'center', correctionOffsetY: -120 },
  landscapeData: { valign: 'center', correctionOffsetY: -60 },
});
banner.addChild(new BigWinBanner());

// A design canvas, fitted into the screen above the HUD bar: children are pinned in its units.
const playArea = new SmartViewport(() => ({ x: 0, y: 0, width: innerWidth, height: barTop }));
const area = SmartContainer.canvas({ portrait: [1080, 1830], landscape: [1920, 1000] }, { viewport: playArea });
area.pinChildAt(logo, { valign: 'top', portrait: { offsetY: 230 }, landscape: { offsetY: 80 } });
area.pinChildAt(board, { portrait: { offsetY: 15, scale: 1.36 }, landscape: { offsetY: 100, scale: 1.34 } });
window.addEventListener('resize', () => playArea.refresh());
```

| `LayoutData` field | Meaning (design units) |
|---|---|
| `viewportWidth` / `viewportHeight` | The design viewport fitted into the real one. Default 1080×1920 portrait, 1920×1080 landscape. |
| `width` / `height` | The content box. 0 × 0 (default) makes the container's origin an anchor point. |
| `align` / `valign` | Where the box is: `left`, `center`, `right`, and `top`, `center`, `bottom`. |
| `correctionOffsetX` / `correctionOffsetY` | A nudge that scales with the container. |
| `correctionScaleX` / `correctionScaleY` | Extra scale on top of the fit. |
| `stretchWidth` / `stretchHeight` | Scale the box to the viewport's full width or height. |
| `fitCover` | Fill the viewport instead of fitting inside it. |

- `data` sets one layout for both orientations. `portraitData` and `landscapeData` set one each. A
  screen taller than wide is portrait.
- `pinChildAt(child, { align, valign, offsetX, offsetY, scale, portrait, landscape })` places a
  child at a point of the design viewport and places it again on every layout.
- `windowViewport()` is the default viewport and follows the window. Make a `SmartViewport` for
  any other area and call `refresh()` when it changes.
- `smartLayout` and `pinPosition` are the pure functions behind it.

## Type and win UI (`@artubeplate/core/ui`)

One typography configuration covers `IntroScene`, the win helpers and your own labels.

| Role | For |
|---|---|
| `display` | The game's name. |
| `title` / `heading` / `body` / `caption` | Screen titles, card titles, card text, small labels. |
| `prompt` | "Click to continue". |
| `badge` / `plaque` / `counter` | A big number on a card, a name plate, a spins or multiplier counter. |
| `lineWin` | The amount over a winning line. |
| `winLabel` / `winAmount` | The caption and amount in a win box. |
| `bigWin` / `bigWinAmount` | "BIG WIN" or "FREE SPINS" announcements and the line under them. |

`configureTypography({ fontFamily, fill, muted, win, outline, shadow })` changes every role.
`textStyle(role, overrides)` gives the style object for your own `Text`. Loading fonts:
[FONTS.md](./FONTS.md).

| Helper | What it is |
|---|---|
| `new WinBox({ format })` | An outlined amount that counts up. `show(amount)` pops it in, `countTo(amount)` keeps counting, `hide()` fades it. `caption: 'Total win'` adds a line over it, `panel: true` a dark box behind it. |
| `lineWinLabel('€1.25')` | The amount as outlined type, to float over a winning line. `{ pill: true }` puts it on a dark plate. |
| `new BigWinBanner()` | `show('Big win', '€52.85')` pops in an outlined title and amount over a dark shade. `{ shade: false }` drops the shade. `hide()`. |
| `drawPanel(g, x, y, w, h, 'card' \| 'box' \| 'inset' \| 'pill' \| style)` | Near-black square panels with a light border. Radius, sheen and shadow are off by default and are fields of the style. |
| `drawBackdrop(g, w, h, 'graphite' \| 'midnight' \| 'violet' \| 'emerald' \| 'crimson' \| style)` | A full-screen background: base colour, radial glow, vignette. |

`WinBox` and `BigWinBanner` animate an inner body and leave their own scale alone, so a pin or a
`place` can size them.

## Announcers (`@artubeplate/core/ui`)

Big wins, feature banners, toasts and Spine announcers go through `AnnouncerStage`. See
[ANNOUNCERS.md](ANNOUNCERS.md).

`WinAnnouncer` is also exported: one pinned Container with `play(amount, x)` and `skip()`, without
a stage or a veil.

## Effects (`@artubeplate/core/fx`)

`Blitter`: sprites burst out of a point, hang for a moment, then streak into a target and call
back on every arrival. `flush()` finishes all of them at once.

```ts
const blitter = new Blitter(flyersLayer, app.ticker);
await blitter.blast({
  from: cap.getGlobalPosition(),
  to: () => meter.getGlobalPosition(),        // a function follows a moving target
  textures: [sparkCyan, sparkYellow],
  count: 8,
  speedScale: turbo.speed,
  onArrive: (i, n) => meter.countTo(start + (gain * (i + 1)) / n),
});
```

`CartoonFx`: GPU particle bursts on [pylinka](https://pylinka.schmooky.dev): `sparkle`, `shard`,
`puff`, `confetti`, `glow`. The presets are data (`BURST_PRESETS`). `presets` overrides fields,
`textures` swaps the art. Without WebGL2 or WebGPU `create` still resolves and a burst does
nothing.

```ts
const fx = await CartoonFx.create(app, { layer: particlesLayer, textures: { sparkle: [starCyan, starYellow] } });
fx.burst('sparkle', cap.getGlobalPosition());
fx.shower('confetti', leftTop, rightTop, 3);
```

## The sticker slap (`@artubeplate/core/scenes`)

`stickerSlap(target, { renderer, speed })` snapshots `target`, hides it, and plays the snapshot on
a `StickerQuad` in its place. The target shows again when the move has settled.

```ts
await director.play(shader('dissolve', { duration: 0.9 }), swapToNight);
await stickerSlap(scene.board, { renderer: app.renderer, speed: turbo.speed, onImpact: () => sfx('cap-land') });
```

| Step | Value |
|---|---|
| Start | `scale` 1.3, `tilt` 0.22, `bow` 0.28 |
| Approach | 13 frames, `power2.in`. Only this step follows `speed`. |
| Impact | `onImpact` is called, then a dent of 5 frames |
| Settle | 34 frames, `elastic.out(1, 0.4)` |

`StickerQuad` (`new StickerQuad({ texture, segments })`, `setCorners`, `bow`) is a textured sheet
with four free corners and a bulge. For a rigid projective plane use pixi's `PerspectiveMesh`.

## Baked stickers (`@artubeplate/core/fx`)

`StickerBakery` bakes an ink line and a white border onto flat art at load.

```ts
const bakery = new StickerBakery(app.renderer);          // ink 3%, border 5% of the longest side
sprite.texture = bakery.bake(Texture.from('sym-H1'));     // cached per texture and setting
const cyan = bakery.bake(Texture.from('cap-blank'), { tint: 0x2ec4ff });   // the art tinted, the border still white

const handCut = new StickerBakery(app.renderer, { ink: 0, border: 0.05, wobble: 0.45 });
const lifted = handCut.bake(Texture.from('sym-H1'), { shadow: 0.025 });
```

| Option | What it does |
|---|---|
| `ink` | The line's width as a share of the longest side. Default 0.03. `0` for none. |
| `border` | The white border beyond the ink. Default 0.05. |
| `tint` | Tints the art. The border stays white. |
| `wobble` | The border swells and thins along the outline. 0.3 is up to 30 % either way. |
| `seed` | Picks the waves of `wobble`. |
| `shadow` | A halo baked under the sticker, its blur as a share of the longest side. `shadowAlpha`, `shadowOffset` and `shadowColor` tune it. |

- The result is `2 × pad` larger than the source. Fit it into its cell as you would the art.
- An atlas frame or an image is read from its pixels. A render texture is read back through the
  GPU, which stalls the frame.
- Bake every piece while the loader is up, a frame apart.
