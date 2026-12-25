# Scenes, transitions and the intro screen

`@artubeplate/core/scenes` gives a game the path a player expects from a well-made slot:

1. The loader fades away.
2. An info screen shows the basics: what the wild does, how free spins start, how big a win can be.
3. A click takes the player into the game, where the background and the logo stay put and the
   board scales in.
4. The common HUD fades in with it.

The same module switches the game's own screens: into and out of a bonus, a theme, an arena.

Everything is pixi v8. Scenes are pixi Containers, and their choreography is written as timelines
of the kit's tweener (`tweens` and `Timeline`, exported here and from `@artubeplate/core/motion`).

## The director

```ts
import { SceneDirector } from '@artubeplate/core/scenes';

const director = new SceneDirector(app, { speed: () => turbo.speed });
director.backdrop.addChild(background);   // persistent, below every scene
director.foreground.addChild(logo);       // persistent, above every scene
director.add(intro).add(game);
await director.go('intro');
```

| Layer | What goes there |
|---|---|
| `backdrop` | The shared background. Never touched by a scene change. |
| `scenes` | The current scene's view. |
| `foreground` | Things that stay across scenes: the logo, a jackpot meter. |
| `overlay` | Where transitions draw: the dim veil, the shader quad. |

- `go(id, { transition, data })` switches scenes. Inside the swap it calls the old scene's
  `detached()` and the new one's `attached()`, for anything that must change in step with it
  (behind the veil, between the two snapshots).
- `play(transition, change)` runs a transition around an in-scene change, such as a theme switch
  when a feature starts.
- Calls are queued, so a switch requested during a transition waits for it.
- `speed` scales every transition: `turbo.speed` makes them shorter in turbo, and a slam-stop can
  make them near-instant.

## Scenes are pixi Containers

Extend `SceneContainer`, add your Sprites and Texts, and lay them out in a design frame. The
default frame is 1920×1080, the frame most slot art is drawn in. The hooks are plain methods;
add only the ones you need.

```ts
import { Assets, Sprite, Text } from 'pixi.js';
import { SceneContainer, place, popIn, dropIn, fadeIn, fadeOut, tweens, type Fit, type Timeline } from '@artubeplate/core/scenes';

export class InfoScreen extends SceneContainer {
  readonly done: Promise<void>;
  private cards: Sprite[] = [];
  private strip: Sprite | null = null;
  private readonly prompt = new Text({ text: 'CLICK TO CONTINUE', style: { fill: 0xffffff, fontSize: 44, fontWeight: '800' } });
  private ready = false;

  constructor() {
    super('info');
    this.prompt.anchor.set(0.5);
    this.eventMode = 'static';
    this.done = new Promise((resolve) => this.on('pointertap', () => this.ready && resolve()));
  }

  async enter(): Promise<void> {
    await Assets.load(['splash/a.png', 'splash/b.png', 'splash/volatility.png']);
    this.cards = [Sprite.from('splash/a.png'), Sprite.from('splash/b.png')];
    this.strip = Sprite.from('splash/volatility.png');
    for (const s of [...this.cards, this.strip]) s.anchor.set(0.5);
    this.addChild(...this.cards, this.strip, this.prompt);
    this.layout(this.fit);
  }

  override layout(fit: Fit): void {
    if (!this.strip) return; // before enter()
    place(this.cards[0]!, fit, 752, 618, 0.54);
    place(this.cards[1]!, fit, 1168, 618, 0.54);
    place(this.strip, fit, 960, 307, 0.8);
    place(this.prompt, fit, 960, 1005);
  }

  entered(): void {
    const tl = tweens.timeline();
    popIn(tl, this.cards, { at: 0.15, stagger: 0.12 }); // spin in: scale from 0, unwind a turn
    dropIn(tl, this.strip!, { at: 0.85, distance: 260 * this.fit.scale });
    fadeIn(tl, this.prompt, { at: 1.5 });
    tl.call(() => void (this.ready = true));
  }

  outro(tl: Timeline): void {
    fadeOut(tl, [...this.cards, this.strip!, this.prompt]); // what morph() plays on the way out
  }
}
```

| Hook | When |
|---|---|
| `layout(fit)` | Every resize, and before each entry. `fit.toScreen(x, y)` maps design units to the screen; `place(obj, fit, x, y, scale)` does it for you. |
| `enter(data)` | Before the transition starts. Load textures here: a shader transition snapshots the result. |
| `entered()` | The scene is fully on screen. Start its own timeline here. |
| `leave()` / `left()` | Before and after it goes away. |
| `update(ms)` | Every frame while it is current. |
| `intro(tl)` / `outro(tl)` | Its part of a `morph()`: animate your objects in or out on the given timeline. |

The timeline helpers are the moves intro screens are made of. Each adds tweens to a timeline at a
position:

| Helper | Move |
|---|---|
| `popIn(tl, targets, { at, stagger, turn })` | Scale up from nothing with a back-out while unwinding a turn, staggered. |
| `dropIn(tl, targets, { at, distance })` | Fall in from above with a back-out. |
| `fadeIn` / `fadeOut` | Fade in or out (the fade out is the 0.34 s exit of an intro). |
| `scaleIn(tl, target)` | Scale in from nothing around the target's pivot: a board revealing itself. |

A scene does not have to extend `SceneContainer`: any object with `id` and `view` (a Container)
is a Scene.

## Transitions

A transition decides when the swap happens and what the player sees around it. There are about
fifty, and every one is a function you pass to `director.go()` or `director.play()`:

```ts
import { shader, slide, cover, spineCurtain, transition } from '@artubeplate/core/scenes';

await director.go('bonus', { transition: shader('burn') });
await director.go('game', { transition: slide({ direction: 'up' }) });
await director.go('bonus', { transition: transition('irisClose', { color: 0x1a0033 }) });   // by name
```

**The basics**

| Transition | What the player sees |
|---|---|
| `cut()` | An instant switch. |
| `dim({ alpha, color, duration, hold })` | A veil fades in, the swap happens behind it, the veil fades out. `alpha: 1` is a fade to black; less is a dim. |
| `fadeThrough({ color, in, hold, out })` | Out to a colour and in from it: black by default, white for a flashbulb cut, the feature's colour for a themed one. |
| `morph({ out, in })` | The background (and the foreground layer) stays. Objects animate away, the swap happens, new objects animate in. |

`morph` without options plays the outgoing scene's `outro` and the incoming scene's `intro`. That
is the studio intro handoff: the info cards fade out and the board scales in, while the background
and the logo never move. For an in-scene change, name the objects instead:

```ts
await director.play(
  morph({ out: [titlePlaque], in: (tl) => tl.from(bonusPlaque.scale, { x: 0, y: 0, ease: 'back.out(2)' }) }),
  () => setTheme('bonus'),
);
```

**Moves** animate a picture of each screen. They need no shader, so they run on every renderer.

| Transition | What the player sees |
|---|---|
| `crossfade({ duration, ease })` | The old screen fades into the new one. |
| `slide({ direction, duration, ease, shade })` | The new screen slides in over the old one (`left`, `right`, `up`, `down`), which darkens under it. |
| `push({ direction, duration, ease })` | The new screen pushes the old one off, edge to edge. |
| `zoomThrough({ direction, scale, origin, duration, color })` | `in`: the old screen rushes at the viewer and fades, the new one settles behind it. `out`: it falls away into the distance. `origin` is the point both scale around (the scatter that triggered the bonus). |

**A display object covers the swap.** The game supplies an art piece, and the scenes change
while it hides the screen:

```ts
// Your art (a sprite, a Container), scaled to cover the screen, swept in from the left and out to the right.
cover({ view: curtainSprite, size: { width: 1920, height: 1080 }, from: 'left' });
// A panel drawn in code, when there is no art yet.
cover({ view: swipePanel({ color: 0x111111, accent: 0xffd34d }), from: 'top' });
// The animator's Spine curtain: `close` plays, the scenes swap, `open` plays.
spineCurtain({ spine: curtain, size: { width: 1920, height: 1080 } });
```

| Option of `cover()` | Default | |
|---|---|---|
| `view` | | The game's object, or a factory called once per transition. |
| `size` | its local bounds | The size the art was drawn for, centred on its origin. |
| `fit` | `'cover'` | Scale the art until it hides the whole screen; `'none'` leaves its scale alone. |
| `from` / `to` | `'left'` / the opposite edge | `left`, `right`, `top`, `bottom` or `fade`. |
| `in` / `hold` / `out` | `0.45` / `0.12` / `0.45` | Seconds to cover, to stay, to leave. |
| `close` / `open` | the sweep | Your own way to cover and uncover: resolve when done (a Spine track's `finished`, a timeline). |
| `destroy` | only factory-made art | The game's own object is handed back as it was found. |
| `timeout` | `6` | Seconds a custom `close` or `open` may take before the transition goes on without it. |

A Spine curtain's contract: an animation `close` whose last frame hides everything and an
animation `open` that starts there and ends with nothing visible, both authored centred on the
origin for the frame given as `size`. The skeleton is typed by the one call made on it (`play`),
so nothing here imports a Spine runtime; it is not destroyed, and turbo plays it faster.

**Shaders** blend the two screens on the GPU: `shader(preset, { duration, ease, uniforms, fallback })`.

| Family | Presets |
|---|---|
| Fades and dissolves | `fade`, `dissolve` (noisy patches with a glowing edge), `noise` (a clean dissolve), `burn` (paper on fire) |
| Wipes | `wipe` (slanted, with a light band), `directional` (straight, at any angle), `barn` (doors from the centre line), `blinds`, `clock`, `wind` (blown away in streaks) |
| Shapes | `iris` (a circle with a warm rim), `circle` (from any point), `irisClose` (the cartoon iris: closes to a dot of colour, opens on the new screen), `diamond`, `burst` (a comic starburst), `halftone` (comic dots), `squares` (random squares flip), `peel` (a sticker peeling off) |
| Through a colour | `flash` (a camera flash), `curtain` (stage curtains close and open) |
| Distortions | `pixelate`, `mosaic` (big tiles), `zoomBlur`, `glitch` (bands jump, colours split), `ripple` (rings of water), `swirl` (down a drain) |

Presets have parameters, with defaults in `SHADER_UNIFORMS`. A number is a float, an array of
two to four numbers a vector, and `rgb(0xrrggbb)` turns a colour into one:

```ts
shader('directional', { uniforms: { direction: [0, -1], softness: 0.2 } });      // a soft wipe, bottom to top
shader('clock', { uniforms: { clockwise: -1, center: [0.5, 0.62] } });             // around the board's centre
shader('irisClose', { uniforms: { center: [0.31, 0.44], color: rgb(0x1a0033) } }); // closes on the scatter
shader('flash', { duration: 0.5, uniforms: { color: rgb(0xfff2c0) } });
```

| Preset | Parameters (defaults) |
|---|---|
| `directional` | `direction` ([1, 0]), `softness` (0.08) |
| `barn` | `vertical` (0), `softness` (0.04) |
| `blinds` | `count` (9), `vertical` (0), `stagger` (0.35), `softness` (0.06) |
| `clock` | `center` ([0.5, 0.5]), `startAngle` (−π/2: twelve o'clock), `clockwise` (1), `softness` (0.02) |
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
`getToColor(uv)`, `progress` (0 → 1) and `ratio` (width ÷ height). This is the convention of the
gl-transitions collection, so its effects drop in. Your own uniforms are declared for you from
the values you pass:

```ts
shader({
  glsl: `vec4 transition(vec2 uv) {
    float band = smoothstep(0.0, edge, progress * (1.0 + edge) - uv.y);
    return mix(getFromColor(uv), mix(vec4(tint, 1.0), getToColor(uv), band), band);
  }`,
  uniforms: { edge: 0.15, tint: rgb(0xffd34d) },
}, { duration: 0.8 });
```

Write the body in GLSL ES 1.00 (float literals with a decimal point, constant loop bounds): pixi
compiles it that way on WebGL1 and WebGL2 alike, and every preset is written so.

**The registry.** `TRANSITIONS` lists every transition by name with a one-line `description`, a
`kind` (`basic`, `move`, `shader`, `cover`) and `create(tuning)`, so a gallery page can enumerate
them. `transition(name, tuning)` builds one, and `transitionNames()` gives the names. The tuning is
the same for all of them: `{ duration, ease, color, uniforms }`, each used where it means something.

```ts
import { TRANSITIONS, transitionNames } from '@artubeplate/core/scenes';

for (const name of transitionNames()) {
  addButton(name, TRANSITIONS[name].description, () => director.go(next(), { transition: TRANSITIONS[name].create() }));
}
```

The names: `cut`, `dim`, `fadeToBlack`, `fadeToWhite`, `morph`, `crossfade`, `slideLeft` /
`Right` / `Up` / `Down`, `pushLeft` / `Right` / `Up` / `Down`, `zoomIn`, `zoomOut`, `swipe`,
`swipeDown`, `fade`, `dissolve`, `noise`, `burn`, `wipe`, `wipeRight` / `Left` / `Down` / `Up`,
`wipeDiagonal`, `barn`, `barnVertical`, `blinds`, `blindsVertical`, `clock`, `clockReverse`,
`wind`, `iris`, `circle`, `irisClose`, `diamond`, `burst`, `halftone`, `squares`, `peel`, `flash`,
`curtain`, `pixelate`, `mosaic`, `zoomBlur`, `glitch`, `ripple`, `swirl`.

**What every transition guarantees**

- **Speed.** The director's `speed` scales it: shorter in turbo, near-instant on a slam-stop.
- **Snapshots.** Moves and shaders work on pictures of the two screens, so animation underneath
  pauses for the duration. Where the renderer cannot take a picture, they dip through black.
- **No shader, no problem.** A shader transition needs WebGL. On another renderer, or where the
  driver refuses to compile the fragment (it is test-compiled once per context and the result
  remembered, with one warning in the console), it runs `fallback` instead: a `crossfade()` of
  at most half a second unless you give another.
- **Reduced motion.** A player whose system asks for less motion gets a plain crossfade in place
  of every move, cover and shader. `setReducedMotion(true | false)` overrides the system setting
  (a toggle in the game's settings), `setReducedMotion(null)` follows it again, and
  `reducedMotion()` reads it.
- **Cleanup.** Whatever happens (a failing swap included) the overlay is emptied, the snapshots
  are freed and the scene layer is shown again.

## The intro screen

The look, the theme, card classes and how to switch the intro off: [INTRO.md](INTRO.md).

`IntroScene` is a ready info screen built on the same pieces. What is on it is always the same:
the game's **logo**, and feature cards with an **image**, a **title** and a **text** each. How it
looks and moves is the game's: the cards' back and inner layout, where everything sits in
landscape and in portrait, and how the page arrives and leaves.

The intro is opt in: `IntroScene.from(options)` gives null for no options, `false` or no cards,
and the game skips the screen. When it is on, it keeps the classic beat:
- cards spin in (0.15s), then extras and the logo drop in (0.85s), then the prompt pulses up
  (1.5s): "Tap to continue" on a touch screen, "Click to continue" with a mouse;
- clicks, taps (and Space / Enter) only count once the prompt is up;
- an optional "Don't show this again" is remembered per game;
- landscape shows the cards in a row, portrait shows one card at a time with pager dots.

The default look is `plate`: dark square rects with a hard stroke, flat type and numbers in the
highlight colour. `theme: 'framed'`, `'glass'` and `'minimal'` are the other three, and a card
class draws anything else.

```ts
import { IntroScene } from '@artubeplate/core/scenes';

const intro = new IntroScene({
  cards: [
    { title: 'Wild multipliers', text: 'Wilds carry ×2 or ×3…', image: 'intro/wild.png' },
    myOwnCard,                                  // or your Container: atlas art + Text, centred on its origin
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

In a game built from the template, the cards come from the math: `settings.config.intro.slides`,
or cards derived from the wild, the free spins, the max win and the session's buy and boost modes
(`buildIntroSlides` in `@artubeplate/core/rules`). The look is the `INTRO` const in
`src/game/intro.ts`: the plate look in the game's colours and face, or
`INTRO = false` for no intro at all.
- `?intro=0` skips the intro, and so does `intro.show: false` in the math's config.
- `?intro=1` shows it even after "Don't show again".

### Card design

`card` is the design of every card; a slide's own `card` goes over it, and `landscape` /
`portrait` inside either go over that for one orientation. Sizes are design units (the page is
1920×1080, or 1080×1920 in portrait); inside a card everything is measured from its top-left.

| Option | What it sets | Default |
| --- | --- | --- |
| `back` | `'look'` (the theme's back), a built-in panel (a name or style changes), `{ texture, slice }`, a painter function, any display object, or `false` | `'look'` |
| `width`, `height`, `padding` | the card's size and the space kept clear at its edges | 480 × 560, 26 (760 × 900, 34 in portrait) |
| `image` | the art's box: `x`, `y`, `width`, `height`, `fit` (`contain` / `cover`), `frame` (the recessed panel behind it), `inset`, `mask` (`box`, `circle`, a corner radius, your own shape) | the top half, `contain`, framed |
| `title`, `body` | `x`, `y`, `width`, `align`, `role`, `style` (font size, fill…), `gap`, `maxHeight` | centred under the image |
| `accent`, `tint` | the colour handed to a painter (and the built-in panel's border); a tint over the back | the scene's `accent`, none |

A back from a **texture** takes an alias already in Pixi's cache (a spritesheet frame), a URL or
a `Texture`. With `slice` it is a nine-slice: the corners keep their size and one texture fits
every card size. `outset` lets a baked shadow or glow reach past the card's box.

```ts
new IntroScene({
  cards,
  card: {
    back: { texture: 'ui/card-frame', slice: 48, outset: 16 },   // one frame, any card size
    image: { frame: false },                                    // the frame is in the texture
    title: { style: { fill: 0xffe9a8 } },
    portrait: { width: 820, height: 980 },
  },
});
```

A back from a **painter** is a function that gets the card's size (and its index, its slide, its
accent) and returns a display object, or draws into the `Graphics` it is handed. That is how a
game brings a pixi-silk shape or its own art. `@artubeplate/core/silk` has ready ones:

```ts
import { silkCardBack, silkTicket } from '@artubeplate/core/silk';

card: { back: silkCardBack({ radius: 30, gradient: [0x262a33, 0x0d0f13], stroke: { width: 2, color: 0xffffff, alpha: 0.3 }, shadow: { blur: 18, y: 12 } }) }

// Per card: a ticket outline, edged and lit in the card's accent.
card: { back: silkCardBack((card) => ({ shape: silkTicket({ notch: 26 }), stroke: { width: 3, color: card.accent }, glow: card.index === 1 })) }
```

`silkCardBack` draws an anti-aliased rectangle, square by default, with a fill or gradient and a
stroke, and on request a radius, a drop shadow, a glow and inner shadows; `shape` swaps the outline for your own silk path.
Only `@artubeplate/core/silk` imports pixi-silk: `IntroScene` itself takes painters and never
loads it, so a game with texture or panel backs carries none of it in the intro.

Art that cannot be had never breaks the page: an image that fails to load leaves the card its
badge, a texture back that fails falls back to the built-in panel (or to its own `fallback`), a
painter that throws is replaced by the panel with a warning in the console.

### Page layout

`layout` says where the cards, the logo, the title, the extras, the prompt and the checkbox go.
It takes a preset name, a preset with options, or your own function (for both orientations), or
`{ landscape, portrait }` for one each.

| Preset | Cards |
| --- | --- |
| `row` | side by side (the default in landscape) |
| `carousel` | one per page (the default in portrait) |
| `column` (`stack`) | one under another |
| `fan` | overlapped and turned like a hand of cards (`spread`, `overlap`, `arc`) |
| `grid` | `columns` × `rows` per page; more cards make more pages |

A preset shrinks the cards (never grows them) to keep them inside its `area` (by default the
band between the extras and the prompt) unless `fit: false`. Any piece can be moved in the same
object: `{ preset: 'grid', columns: 2, prompt: { x: 960, y: 1000 } }`.

The default layout keeps the classic limit of three cards (more are left out, with a warning in
the console). Name any `layout` and every card is shown: `carousel` and `grid` page them.

A layout function gets the design frame, the orientation, the card count and the cards' sizes,
and returns a placement per card (`x`, `y` and optionally `scale`, `rotation`, `alpha`,
`zIndex`), plus any other piece it wants to move; what it leaves out stays where the classic page
has it. Return `pages` (card indices per page) to show the cards a few at a time, and `logo` to
move the game's logo for the intro (the exit takes it back where the game had it).

### How the page arrives and leaves

`entrance` and `exit` take a preset name, a preset with options, or your own function, also for
both orientations or one each.

| Entrance | Cards |
| --- | --- |
| `spin` | scale up from nothing, unwinding a turn (the default) |
| `rise` / `drop` | come up from below / down from above |
| `deal` | slide in from one side, one after another (`from: 'left' \| 'right'`) |
| `flip` | turn over on their vertical axis |
| `fade` | fade in |
| `none` | are simply there |

After the cards, the extras and the logo drop in and the prompt fades up. The moment input starts
to count is derived from the entrance: 1.5s for the defaults with up to three cards, later when
more cards (or a longer `stagger` / `duration`) take longer, 0.3s for `none`. A preset with
options sets the beat by hand: `{ preset: 'deal', from: 'left', stagger: 0.2, promptAt: 2 }`.
Exits are `fade` (the default), `rise`, `drop`, `spin`, `deal`, `flip` and `none`.

Your own choreography gets the timeline, the pieces and a context
(`ctx.distance(designUnits, piece)` turns design units into the units that piece moves in: the
logo lives in another layer). Pieces are already where the layout put them, so tween *from*
somewhere. Input counts from a `ready` label if you add one, else from the number you return,
else from the end of the timeline.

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
    logo: { x: 260, y: 110, scale: 0.6 },             // top-left while the intro is up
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

With `prefers-reduced-motion` the entrance, the exit and the page turns become short fades on
the same beat, your own choreography included. `reducedMotion: false` always plays the full
moves, `true` never does (default `'auto'`).

### Pages

A layout with more than one page (`carousel`, a `grid` with more cards than cells, your own
`pages`) turns them by itself every 2.6s. The player can also swipe sideways, tap at a side of
the screen (the outer 18%), or press the arrow keys. A page turn is never a "continue": only a
tap elsewhere, Space or Enter is. `carousel` tunes it:

```ts
carousel: { rotateEvery: 4, swipe: true, tapSides: 0.2, keys: true, dots: true }
```

`rotateEvery: false` turns by hand only, `tapSides: false` makes every tap a continue (swipes
still turn), `dots` shows pager dots (on by default, from the theme's `dots`). `intro.turn(1)` / `intro.turn(-1)` turn
from code; `intro.page` and `intro.pageCount` say where it is.

### How the core waits for it

The view returned from `mountView` may implement `whenPlayable()`. The core keeps the HUD
transparent, inert and click-through, and holds the first idle (and the free-rounds offer) until
it resolves. The template resolves it once the intro has handed over to the board.

## Bonus screens

The path into and out of a bonus, as studios build it: an announcer over the base game, the
bonus's rules on their own screen, a click, a transition into the bonus, the bonus plays by
itself, then a TOTAL WIN screen and a click back to the base game.

```ts
import { BonusIntroScene, TotalWinScene, dim, shader } from '@artubeplate/core/scenes';

const rules = new BonusIntroScene({
  director,                                   // its screen becomes the grey freeze-frame behind
  title: 'Free Spins',
  headline: 'You won 12 free spins!',
  body: bonusRules(slot, title),              // from `@artubeplate/core/rules`
  left: scatterArt, right: wildArt,           // optional, centred on their origin
  autoContinueMs: autoplay ? 2500 : undefined,
});
director.add(rules);
await director.go(rules.id, { transition: shader('fade', { duration: 0.6 }) });
await rules.done;                             // the player clicked, tapped or pressed Space/Enter
await director.go('game', { transition: shader('dissolve') });

const total = new TotalWinScene({ director, amount, format: hud.format, note: '12 free spins played' });
director.add(total);
await director.go(total.id, { transition: shader('fade', { duration: 0.6 }) });
await total.done;
await director.go('game', { transition: dim() });
```

| Scene | What it shows |
|---|---|
| `BonusIntroScene` | The bonus's name, big (or `titleArt`: word art in its place); a dark card with the award (`headline`) and what the bonus does (`body`, a paragraph each); optional art either side (under the card in portrait); "click to continue". |
| `TotalWinScene` | "TOTAL WIN" (or `titleArt`), the amount counting up, a line under it (`note`), optional `art` behind the amount or, with `artAt: 'side'`, beside the type (under it in portrait); "click to continue". |

Both sit over a grey, softened freeze-frame of what the director showed when they arrived
(`backdrop: { saturation, brightness, blur }` tunes it), hide the director's foreground (the logo)
while they are up, and lay out in a SmartContainer canvas (1920×1080 / 1080×1920). The first
click during the entrance finishes it (the count of a total); the next one continues.
`autoContinueMs` continues by itself, for autoplay and replays. `PromptScene` is the base class,
for screens of your own.

`bonusName(slot)` and `bonusRules(slot, title)` (in `@artubeplate/core/rules`) give the copy: the
`bonus` section of the math's config, else `texts.freeSpins`, else lines derived from sticky
wilds, wild multipliers and retriggers.

While a bonus plays, the HUD shows the feature bar (TOTAL WIN | FREE SPINS, no spin button) and
the core ignores skips (Space, STOP, a tap) unless the game config sets `bonusSkip: true`. A skip
ends one step ([STEPS.md](STEPS.md)). Set the
HUD state to `hidden` while a bonus screen is up: the bar steps out of the way.

## SmartContainer: one layout per orientation, in design units

Anything that must read the same on a phone and on a desktop (announcements, the win box, the
logo, the board) goes in a `SmartContainer`. It fits a design viewport into a real one
(`contain`, or `cover` with `fitCover`) and keeps doing it on every resize and orientation change.
The layout is data, per orientation, so moving or resizing a thing means editing numbers:

```ts
import { SmartContainer, SmartViewport } from '@artubeplate/core/scenes';

// An anchor: the origin sits on a point of the screen, scaled from 1080×1920 / 1920×1080.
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
| `align` / `valign` | Where the box sits: `left` / `center` / `right`, `top` / `center` / `bottom`. |
| `correctionOffsetX` / `correctionOffsetY` | A nudge that scales with the container. |
| `correctionScaleX` / `correctionScaleY` | Extra scale on top of the fit. |
| `stretchWidth` / `stretchHeight` | Scale the box to the viewport's full width or height instead of fitting it. |
| `fitCover` | Fill the viewport instead of fitting inside it. |

`data` sets one layout for both orientations; `portraitData` / `landscapeData` set one each (a
screen taller than wide is portrait). `pinChildAt(child, { align, valign, offsetX, offsetY, scale,
portrait, landscape })` places a child at a point of the design viewport and re-places it on every
layout, so a pinned child follows the portrait/landscape switch. A `SmartViewport` is the area the
containers lay out in: `windowViewport()` (the default) follows the window; make your own for any
other area and call `refresh()` when it changes. The math (`smartLayout`, `pinPosition`) is pure
and exported; it gives the same results as the classic SmartContainer, so existing layout data
carries over.

`WinBox` and `BigWinBanner` animate an inner body and leave their own scale alone, so a pin (or a
`SceneContainer` `place`) can size them.

## Type and win UI (`@artubeplate/core/ui`)

In-canvas text and win presentation that looks finished before a line of styling is written:
white type with a dark outline and a soft shadow, readable over any art, on dark panels with a
crisp light border.

**One typography configuration** covers everything: `IntroScene`, the win helpers and your own
labels.

```ts
import '@fontsource/montserrat/800.css';            // bundle the font; no font CDN at runtime
import '@fontsource/montserrat/900.css';
import { configureTypography, ensureFonts, label } from '@artubeplate/core/ui';

configureTypography({ fontFamily: 'Montserrat, system-ui, sans-serif' }); // the default already
await ensureFonts(['800 1em Montserrat', '900 1em Montserrat']);          // before any Text is made
const title = label('title', 'Free spins');           // a centred Text in the `title` role
```

| Role | For |
|---|---|
| `display` | The game's name, a logo stand-in. |
| `title` / `heading` / `body` / `caption` | Screen titles, card titles, card text, small labels. |
| `prompt` | "Click to continue". |
| `badge` / `plaque` / `counter` | A big number on a card, a name plate, a spins or multiplier counter. |
| `lineWin` | The amount over a winning line. |
| `winLabel` / `winAmount` | The caption and amount in a win box. |
| `bigWin` / `bigWinAmount` | "BIG WIN" or "FREE SPINS" announcements and the line under them. |

`configureTypography({ fontFamily, fill, muted, win, outline, shadow })` changes every role at
once. `textStyle(role, overrides)` gives the plain style object for your own `Text`.
Loading fonts and the other ways to draw text: [FONTS.md](./FONTS.md). The asset pipeline and the run-time caches: [ASSETS.md](./ASSETS.md).

**Win helpers**

| Helper | What it is |
|---|---|
| `new WinBox({ format })` | A big outlined amount that counts up: `show(amount)` pops it in, `countTo(amount)` keeps counting, `hide()` fades it. `caption: 'Total win'` adds a line over it, `panel: true` a dark box behind it. |
| `lineWinLabel('€1.25')` | The amount as outlined type, to float over a winning line (`{ pill: true }` puts it on a dark pill). |
| `new BigWinBanner()` | `show('Big win', '€52.85')` pops in a big outlined title and amount over a soft dark oval (`{ shade: false }` drops it); `hide()`. |

**Surfaces**

| Helper | What it is |
|---|---|
| `drawPanel(g, x, y, w, h, 'card' \| 'box' \| 'inset' \| 'pill' \| style)` | Near-black square panels with a light border. Radius, sheen and shadow are off by default and are fields of the style. |
| `drawBackdrop(g, w, h, 'graphite' \| 'midnight' \| 'violet' \| 'emerald' \| 'crimson' \| style)` | A full-screen background: base colour, radial glow, vignette. |

## In the showcase

| Moment | Transition |
|---|---|
| Loader → intro | The intro starts when the loader has faded, so its choreography is seen. With a studio screen (`loader.studio`, [LOADER.md](LOADER.md)) its blur clears onto the game's own backdrop first, and the cards enter as the last of it fades. |
| Intro → game | `morph()`: the cards fade, the board scales in; the background and the logo stay. |
| Base win → bonus rules | The FREE SPINS announcer over the board, then `shader('fade')`: the colour drains into a grey freeze-frame and the rules screen (`BonusIntroScene`) slams in. It waits for a click. |
| Bonus rules → bonus | `shader('dissolve')`: the rules screen burns into the board in the feature look (violet backdrop, frame, plaque). The free spins play by themselves. |
| Bonus → total | `shader('fade')`: the last free spin drains to grey and `TotalWinScene` counts the total up. It waits for a click. |
| Total → base | `dim()`: a dark dip, and the base look returns behind it. |

A base-game win counts up as a `WinBox` amount while the winning cells pulse (under the board on a
phone, over it elsewhere); free-spins wins float as `lineWinLabel`s. Announcements go through one
`AnnouncerStage` ([ANNOUNCERS.md](ANNOUNCERS.md)) in the `mono` theme: a big win dims the game and
counts up through BIG → MEGA → EPIC (`tieredBigWin`), FREE SPINS and RETRIGGER are `banner`s the
round's own beat opens and closes, and LAST SPIN is a toast over the feature's final spin. A
slam-stop skips whatever is on the stage.
The logo, the board, the win box and the banner are SmartContainer pins in design canvases fitted
into the screen above the HUD bar; every position and size is in the template's `src/layout.ts`.
The placeholder symbols are `TileSymbol` (template): rounded tiles with the label in the game's
font. A win pops the label over a soft additive glow; the tile itself stays still. See
`packages/create-artubeplate/template/src/scene/Scene.ts` and `src/ui/overlay.ts`.

## Announcers (`@artubeplate/core/ui`)

Big wins, feature banners, toasts and the animator's own Spine file all go through one stage that
dims the game, shows the announcer, holds it and hides it again. It is skippable, follows turbo,
and never leaves the screen dark:

```ts
import { AnnouncerStage, tieredBigWin, spineAnnouncer, retrigger } from '@artubeplate/core/ui';

const stage = new AnnouncerStage({ viewport: playArea, screen: windowViewport(), speed: () => turbo.speed });
layer.addChild(stage);
scene.onSlam(() => stage.skip());

await stage.announce(tieredBigWin({ amount, x, format: hud.format }));                        // drawn in code
await stage.announce(spineAnnouncer({ spine, amount: { value: amount, format: hud.format } }), { veil: true });  // the animator's file
await stage.announce(anyContainer, { veil: true, hold: 2 });                                   // any display object
stage.toast(retrigger({ spins: 5 }));                                                          // does not stop the game
```

**[ANNOUNCERS.md](ANNOUNCERS.md)** has all of it: the stage and its veil, the skip and turbo rules,
every preset with its options (`tieredBigWin`, `minimalWin`, `neonWin`, `totalWin`,
`featureTrigger`, `retrigger`, `multiplierUp`, `maxWin`, `lastSpin`, `banner`, `toast`), themes,
the Spine announcer with the animator's contract, and the recipe for "dark screen + my Spine file".

### The single win announcer

`WinAnnouncer` is the earlier, self-contained object: one pinned Container, no stage and no veil.

BIG WIN → MEGA WIN → EPIC WIN, counted up: the amount climbs through every tier the win reaches,
each new tier slams its title in and calls `onTier` (confetti, a sound, a cheer). `skip()` (a tap,
a slam-stop) lands on the final tier and amount at once: the final tier slams in and calls
`onTier` (tiers it jumps over stay silent), `onCounted` fires, and the amount holds for
`skipHoldSeconds` (default 0.8) × speed before it fades. A skip after the count ends it.

```ts
import { WinAnnouncer } from '@artubeplate/core/ui';

const announcer = new WinAnnouncer({
  format: hud.format,
  tiers: [                                    // default, as text: BIG 15x, MEGA 50x, EPIC 200x
    { at: 15, title: 'Big win', art: () => sprite('word-big-win') },
    { at: 50, title: 'Mega win', art: () => sprite('word-mega-win') },
    { at: 200, title: 'Epic win', art: () => sprite('word-epic-win') },
  ],
  amountStyle: { fontSize: 120 },
  onTier: (tier, i) => fx.burst('confetti', top, 50 + i * 30),
});
area.pinChildAt(announcer, PINS.banner);      // it animates an inner body: pins size it
if (announcer.tierFor(x) >= 0) await announcer.play(totalWin, x, { speed: turbo.speed });
```

## Effects (`@artubeplate/core/fx`)

Two pieces, both in a STATIC layer's units (a SmartContainer canvas works: effects scale with the
board).

**`Blitter`**: a handful of sprites burst out of a point, hang for a beat, then streak into a
target and call back on every arrival: coins into a total, sparks into a jackpot meter, paint into
a collector. CPU sprites, so arrivals are exact; `flush()` lands everything at once (a slam-stop).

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

**`CartoonFx`**: GPU particle bursts on [pylinka](https://pylinka.schmooky.dev): `sparkle`,
`shard`, `puff`, `confetti`, `glow`. Every kind keeps a few emitters, so several bursts in one
frame each start where they were asked for. The presets are plain data (`BURST_PRESETS`);
`presets` overrides fields, `textures` swaps the art (one image or several, each particle picks
one). Without WebGL2/WebGPU it resolves anyway and every burst is a no-op.

```ts
const fx = await CartoonFx.create(app, { layer: particlesLayer, textures: { sparkle: [starCyan, starYellow] } });
fx.burst('sparkle', cap.getGlobalPosition());
fx.shower('confetti', leftTop, rightTop, 3);
```

## The sticker slap (`@artubeplate/core/scenes`)

A piece of the scene arrives like a sticker pressed onto the wall. `stickerSlap(target, { renderer,
speed })` snapshots `target` (the board with its frame, a card, a plaque), hides it, and plays the
snapshot on a `StickerQuad` in its place: a textured sheet with four free corners, mapped
bilinearly over a grid, plus a `bow` that bulges the middle toward the viewer. It comes in large
and tilted (`scale` 1.3, `tilt` 0.22, `bow` 0.28), hits the surface in 13 frames (`power2.in`),
presses flat with a short dent (5 frames) and settles with a wobble (34 frames,
`elastic.out(1, 0.4)`): the studio's wow, wait, decrease. Only the approach follows the turbo
speed. `onImpact` is the frame of the hit, for a sound. The target shows again when it has settled.

```ts
await director.play(shader('dissolve', { duration: 0.9 }), swapToNight);
await stickerSlap(scene.board, { renderer: app.renderer, speed: turbo.speed, onImpact: () => sfx('cap-land') });
```

`StickerQuad` on its own (`new StickerQuad({ texture, segments })`, `setCorners`, `bow`) is a sheet
for anything that peels, flaps or bulges. A rigid, exactly projective plane is pixi's own
`PerspectiveMesh`; the sheet bends, which is what a sticker does.

## Baked stickers (`@artubeplate/core/fx`)

Flat art (no contour line, no die-cut border) gets both at load, so every piece and anything
drawn in code (a letter, a value) share one line weight measured against the piece's size:

```ts
const bakery = new StickerBakery(app.renderer);          // ink 3%, border 5% of the longest side
sprite.texture = bakery.bake(Texture.from('sym-H1'));     // cached per texture and setting
const cyan = bakery.bake(Texture.from('cap-blank'), { tint: 0x2ec4ff });   // the art tinted, the border still white
```

`ink: 0` drops the line: the white border meets the art directly, with no dark lip over its edge.
`wobble` lets the border swell and thin along the outline in a few slow waves (0.3 is up to 30 %
either way), the way a sticker cut by hand does; `seed` picks the waves, so the same seed gives the
same cut. `shadow` bakes a soft halo under the whole sticker (its blur as a share of the longest
side; `shadowAlpha`, `shadowOffset` and `shadowColor` tune it), with no blur filter per sprite at
run time:

```ts
const handCut = new StickerBakery(app.renderer, { ink: 0, border: 0.05, wobble: 0.45 });
const lifted = handCut.bake(Texture.from('sym-H1'), { shadow: 0.025 });
```

The distance to the shape is an exact Euclidean distance transform on the CPU (a few milliseconds
for a 512 px piece), so the border is round and smooth. The result is `2 × pad` larger than the
source: fit it into its cell as you would the art. An atlas frame or an image is read straight from
its pixels (a trimmed frame goes back to its original size, so the piece keeps its centre); only a
render texture (a drawn letter, a snapshot) is read back through the GPU, which stalls the frame, so
keep those few. Bake every piece while the loader is up (the game knows its symbol ids) and yield a
frame now and then: a bake in the middle of a spin is a hitch, and a run of them delays the
platform's loader fade. For the HUD's own images (the rules window, the buy cards), which leave the
canvas, bake with the same numbers offline, with any image tool (PIL, sharp).
