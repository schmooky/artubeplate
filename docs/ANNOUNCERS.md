# Announcers: big wins, feature banners, toasts, and your own Spine file

`@artubeplate/core/ui` has one small stage that every announcement goes through, a set of
announcers drawn in code that are good enough to ship, and one function that puts an animator's
Spine file on that stage. The stage does what they all have in common: it dims the game, shows
the announcer, holds it, hides it, and gives the game back. It can be skipped at any moment, it
follows turbo, and it never leaves a dark screen behind.

```ts
import { AnnouncerStage, tieredBigWin, featureTrigger, retrigger, spineAnnouncer } from '@artubeplate/core/ui';
import { windowViewport } from '@artubeplate/core/scenes';

const stage = new AnnouncerStage({
  viewport: scene.playArea,          // where announcers are fitted: the screen above the HUD
  screen: windowViewport(),          // what the veil covers: the whole canvas
  speed: () => turbo.speed,          // turbo shortens everything
  onTier: () => audio.play('big-win'),
});
fxLayer.addChild(stage);             // above the scenes
scene.onSlam(() => stage.skip());

await stage.announce(tieredBigWin({ amount, x, format: hud.format }));   // dims, counts, leaves
await stage.announce(featureTrigger({ count: 12 }));
stage.toast(retrigger({ spins: 5 }));                                    // does not stop the game
```

- [Dark screen + my Spine file](#dark-screen--my-spine-file) (the recipe)
- [The stage](#the-stage), [The veil](#the-veil), [Skip](#skip), [Turbo](#turbo), [Sound](#sound-and-other-cues)
- [The Spine announcer](#the-spine-announcer) and [the animator's contract](#the-animators-contract)
- [Big wins](#big-wins), [Other announcers](#other-announcers), [Themes](#themes)
- [An announcer of your own](#an-announcer-of-your-own)

## Dark screen + my Spine file

The animator exports `big-win.skel` and `big-win.atlas` with the animations `intro`, `loop` and
`outro` and an empty slot named `amount`. The game writes:

```ts
import { loadSpine } from '@artubeplate/core/spine';
import { spineAnnouncer } from '@artubeplate/core/ui';

const spine = await loadSpine({ skeleton: 'big-win.skel', atlas: 'big-win.atlas', ticker: app.ticker });

await stage.announce(
  spineAnnouncer({ spine, amount: { value: win, format: hud.format } }),
  { veil: true },
);
```

The game dims, `intro` plays, the amount counts up inside the animation while `loop` loops, it
holds, `outro` plays, the game comes back, and the promise resolves. A slam-stop lands on the
final amount at once. The skeleton is handed back stopped and hidden, so the same object serves
the next big win.

No animation at all, only a picture? Any pixi display object works the same way:

```ts
await stage.announce(mySprite, { veil: true, hold: 2 });                 // pops in, holds 2 s, fades
await stage.announce(containerAnnouncer(logoArt, { enter: 'drop', exit: 'rise' }), { veil: { alpha: 0.85 } });
```

The object is drawn around its own origin, put in the middle of the play area, and handed back
exactly as it was found (parent, position, scale, alpha, visibility).

## The stage

`new AnnouncerStage(options)` is a pixi Container; add it above the game.

| Option | Default | What it does |
|---|---|---|
| `viewport` | `screen`, else the window | Where announcers are fitted: pass the play area (`hudPlayArea()`, a `SmartViewport`), so nothing lands under the HUD. Any `{ x, y, width, height, subscribe? }` works. |
| `screen` | `viewport`, else the window | What the veil covers. |
| `design` | 1920 × 1080 and 1080 × 1920 | The frames announcers are authored in, per orientation. |
| `margin` | `0.04` | The part of the viewport kept free on each side when an announcer's `size` is fitted. |
| `speed` | `() => 1` | The game's duration multiplier (`turbo.speed`). Read once per announcement. |
| `veil` | none | `true` dims under every announcement; options set the look that every `veil: true` starts from. |
| `hold` | `1.4` | Seconds an announcement stays when nothing says otherwise. |
| `skipHold` | `0.8` | The longest a timed hold lasts once skipped. |
| `tapToSkip` | `true` | A tap anywhere on the stage skips. |
| `keys` | `false` | Space and Enter do what a tap does while an announcement is on. |
| `hud` | none | `{ hide(), show() }`: how the HUD steps aside for a veil with `hideHud`. |
| `awake` | none | For an app that renders on demand: called when something goes on stage, returns the release. |
| `watchdog` | `20` | Seconds (real time) a phase may take before the stage moves on without it. `0` = never. |
| `onShow` `onTier` `onSettled` `onHide` `onEvent` `onError` | | Hooks for every announcement on this stage (see [Sound](#sound-and-other-cues)). |

| Method | |
|---|---|
| `announce(thing, options)` | Show → hold → hide as one awaitable call. `thing` is a preset, any `Container`, or a Spine announcer. Resolves when it is gone, with how it ended: `'done'`, `'skipped'`, `'replaced'`, `'dropped'`, `'failed'`, `'cleared'` or `'destroyed'`. It never rejects. |
| `toast(thing, options)` | The same on a second lane: it does not wait for the main announcement, never dims the game and takes no taps. A new toast replaces the one showing. |
| `open(thing, options)` | Show it and keep it until the game says so: returns `{ close(), done }`. For a beat the game times itself. |
| `skip()` | Hurry what is on stage. Safe at any time, also when nothing is on. |
| `clear()` | Take everything off now, waiting ones included. |
| `busy` | Something is on stage or waiting. |
| `destroy()` | Takes everything off (the veil too), stops every tween, unsubscribes from the viewports. |

Options of one `announce()` call (they win over what the announcer asks for, which wins over the stage's):

| Option | Default | |
|---|---|---|
| `veil` | the announcer's, else the stage's | `true`, `false` or [veil options](#the-veil). |
| `hold` | the announcer's, else 1.4 s | Seconds, `'tap'` (until the player taps), a promise, or a function returning one (until the game says so). |
| `skipHold` | 0.8 s | The longest a timed hold lasts once skipped. |
| `at` | `{ x: 0.5, y: 0.5 }` | Where the announcer's origin goes, as fractions of the viewport. |
| `scale` | `1` | An extra scale on top of the fit. |
| `skippable` | `true` | `false`: skips are ignored for this one. |
| `when` | `'queue'` | What to do when another one is on stage: wait for it, `'replace'` it, or `'drop'` this one. |
| `speed` | the stage's `speed()` | The duration multiplier for this one. |
| `onShow` … `onEvent` | | Hooks for this one, called before the stage's. |

**One announcement, step by step**

1. **Veil in**: the game dims (when a veil was asked for) and the HUD steps aside (when asked).
2. **Show**: the announcer's entrance. `onShow` fires at its start.
3. **Run**: its main act, a count-up through the tiers. `onTier` fires as it climbs.
4. **Settle**: it lands on its end state, the exact amount under the final title. `onSettled`.
5. **Hold**: seconds, or a tap, or the game's own promise.
6. **Hide**: its exit. `onHide` fires at its start.
7. **Veil out**: the game comes back. When the next announcement in line wants a veil too, the
   veil stays up between the two, so the screen does not blink.

**Fit.** An announcer is drawn around its own origin in design units. The stage puts the origin
at a point of the viewport, scales design units to the screen, and scales further down when the
announcer's declared `size` would not fit inside the margins. All of it follows the viewport: a
rotated phone re-fits the announcer that is on.

**Safety.** An announcer that throws, a phase that rejects, a hook that throws, an animation
that never ends (the watchdog): each is taken off, the veil with it, and the promise resolves.
A broken celebration does not hold a paid round, and no path leaves the screen dark.

## The veil

`veil: true` is "just have it dark": a black veil at 72 % that fades in before the announcer and
out after it. Options change it:

```ts
stage.announce(thing, { veil: { alpha: 0.85 } });                               // darker
stage.announce(thing, { veil: { shape: 'spotlight', radius: 0.4 } });           // a lit circle around the announcer
stage.announce(thing, { veil: { shape: 'vignette', color: 0x0a0030 } });        // tinted, darker towards the edges
stage.announce(thing, { veil: { hideHud: true } });                             // and the HUD steps aside
```

| Option | Default | |
|---|---|---|
| `color` | black | |
| `alpha` | `0.72` | How dark it gets. |
| `fadeIn` / `fadeOut` | `0.22` / `0.3` | Seconds, at normal speed. |
| `shape` | `'flat'` | `'vignette'` is darker towards the edges; `'spotlight'` is a lit circle with the dark around it. Both are one pixi-silk gradient: no filter, no blur pass. |
| `center` | the middle | The middle of the vignette or the spotlight, as fractions of the screen. |
| `radius` | `0.42` (spotlight), `1.1` (vignette) | As a fraction of the screen's shorter side. |
| `softness` | `0.45` | How soft the spotlight's edge is. |
| `inner` | `0.12` (spotlight), `0.5` (vignette) | How much of the darkness the lit middle keeps. |
| `blockInput` | `true` | Taps on the game under the veil are swallowed while it is up. |
| `hideHud` | `false` | Calls the stage's `hud.hide()` when the veil goes up and `hud.show()` when it comes down. |

The veil always comes down: at the normal end, on a skip, when the announcer throws (in 0.12 s),
on `clear()` and on `destroy()`. The HUD is brought back on the same paths.

## Skip

`stage.skip()`, a tap on the stage (`tapToSkip`), or the game's slam-stop:

| When it arrives | What happens |
|---|---|
| While the veil fades in | The veil is up at once and the announcer goes straight to its end state, without playing its entrance. |
| During the entrance or the count | The announcer jumps to its end state: the final tier, the exact amount (`onTier` fires for the final tier only, then `onSettled`). A timed hold shrinks to `skipHold`, and the exit runs faster. |
| During a timed or a tap hold | The hold ends. |
| During a hold the game owns (a promise, `open()`) | Nothing: its owner decides. |
| During the exit | The exit finishes at once. |

No tween is stranded: every timeline an announcer returns is finished or killed by the stage.
`skippable: false` makes one announcement ignore skips.

## Turbo

`speed()` is read once, when the announcement starts. Every timeline (the veil's fades included)
runs at `1 / speed`, and every timed hold is multiplied by `speed`. A slam that arrives later is
a `skip()`, not a new speed. Spine animations are played faster by the same factor.

## Sound and other cues

```ts
const stage = new AnnouncerStage({
  onShow: (a) => audio.play(a.name === 'featureTrigger' ? 'fs-start' : 'whoosh'),
  onTier: (index, name) => audio.play(['big', 'mega', 'epic'][index] ?? 'epic'),
  onSettled: (a, skipped) => audio.stop('count-loop'),
  onHide: () => audio.play('whoosh-out'),
  onEvent: (name, data) => { if (name === 'coins') fx.burst('coins', centre, 40); },   // Spine events, `counted`
});
```

`onEvent` receives every Spine event of a Spine announcer by its name, and `counted` from every
announcer that counts. The same hooks can be given to a single `announce()` call.

## The Spine announcer

`spineAnnouncer(options)` returns an announcer for the stage. Nothing in `@artubeplate/core/ui`
imports a Spine runtime: the skeleton is typed by the calls made on it (`AnnouncerSpine`), which
pixi-marrow's `MarrowSpine` satisfies.

| Option | Default | |
|---|---|---|
| `spine` | | The skeleton, loaded by the game. |
| `intro` | `'intro'` | Plays once on the way in. |
| `loop` | `'loop'` | Loops while it counts and holds. Optional in the file. |
| `outro` | `'outro'` | Plays once on the way out. Optional in the file: without it the announcer fades. |
| `amount` | none | `{ value, format, x?, slot = 'amount', bone?, object?, scale?, startOn = 'loop', seconds = 1.6, onCounted? }`: the win, counted up in a slot of the skeleton. `startOn` is `'loop'`, `'intro'`, or the name of a Spine event that starts the count. |
| `title` | none | `{ text, slot = 'title', bone?, object?, scale? }`: a title in a slot. With tiers, each tier's `title` replaces it. |
| `skin` | the file's | One skin for the whole announcement. |
| `tiers` | none | `[{ at, title?, skin?, intro?, loop?, outro? }]`, lowest first, reached by `amount.x`: the count climbs through them, switching skin and animations per tier and calling `onTier`. |
| `tierSeconds` | `1.3` | Seconds the count spends in the first tier (each next one a little less). |
| `mix` | `0.15` | Seconds to mix between animations. |
| `track` | `0` | The track the animations play on. |
| `events` | none | Spine events by name: `{ coins: () => fx.burst(...), hit: () => audio.play('hit') }`. |
| `onEvent` | none | Every Spine event. They also reach the stage's `onEvent`. |
| `size` | 1920 × 1080 | The frame the animation was made for, centred on the skeleton's origin. |
| `hold`, `veil` | the stage's | Defaults for the stage. |
| `dispose` | `'keep'` | Afterwards the skeleton is stopped and handed back hidden, to be used again; `'destroy'` destroys it. |

The text in a slot is the kit's outlined label (`bigWinAmount` / `bigWin` in the typography) unless
`object` gives your own (a `SilkText`, a `BitmapText`): it follows the slot's bone, draw order,
colour and alpha, so the animator moves, scales and fades the number like any other piece.

One file for every tier, with skins:

```ts
spineAnnouncer({
  spine,
  amount: { value: win, x: win / bet, format: hud.format },
  tiers: [
    { at: 15, title: 'Big win', skin: 'big' },
    { at: 50, title: 'Mega win', skin: 'mega', intro: 'upgrade' },
    { at: 200, title: 'Epic win', skin: 'epic', intro: 'upgrade' },
  ],
  events: { coins: () => fx.burst('coins', centre, 60) },
});
```

A missing optional animation, a missing slot, or a `play()` that throws is survived with one
warning in the console: the announcement still shows, holds and leaves.

### The animator's contract

Deliver a skeleton that follows this, and it works with no code beyond its path. Every name can
be changed in the options when a file is already made differently.

| | Name | What it must do | Recommended |
|---|---|---|---|
| Animation | `intro` | Plays once. Starts with nothing visible, ends in the pose `loop` starts from. | 0.6 to 1.5 s |
| Animation | `loop` | Loops seamlessly while the amount counts and the announcer holds. Optional. | 1 to 3 s |
| Animation | `outro` | Plays once and ends with nothing visible. Optional: without it the kit fades the skeleton. | 0.3 to 0.8 s |
| Slot | `amount` | An empty slot on its own bone, where the win amount goes. The text is centred on the bone; animate the bone and the slot's colour to move, scale and fade it. | Leave room for about 12 characters. |
| Slot | `title` | The same, for a title set by the game ("BIG WIN", a translated string). Optional: art with the words baked in needs none. | |
| Event | any name | The game maps event names to sounds and effects. `count` marks the frame the count should start on (used with `amount.startOn: 'count'`). | `hit`, `coins`, `count` |
| Skin | `big`, `mega`, `epic` | One per tier, when one file serves every tier. Optional. | |
| Frame | | Authored centred on the origin for a 1920 × 1080 frame. The kit keeps the whole frame inside the play area, so on a portrait phone a 1920-wide frame is shown small. When the action stays in the middle of the frame, say how wide it really is (`size: { width: 1100, height: 1080 }`) and it stays large in portrait. | |

Do not put the dim or a full-screen dark plate in the file: the veil is the kit's, so it covers
the whole screen on every device and fades the same way for every announcer.

## Big wins

Each returns an announcer for `stage.announce()`. They share these options:

| Option | Default | |
|---|---|---|
| `amount` | | The win. |
| `x` | | The win in × bet: it picks the tier. |
| `format` | | The HUD's currency formatter. |
| `tiers` | BIG 15×, MEGA 50×, EPIC 200× | `[{ at, title, art? }]`, lowest first, from the game's configuration. `art` is a function returning your own title object (a sprite of lettered art) instead of type. |
| `theme` | per preset | A [theme](#themes) name, or fields over one. |
| `tierSeconds` | `1.3` | Seconds the count spends in the first tier. |
| `accelerate` | `0.9` | Each next tier takes this fraction of the one before, so the count speeds up as it climbs. |
| `plainTitle` | none | A title for a win below the first tier (the amount alone otherwise). |
| `hold` | the stage's | How long it stays after the count. |
| `veil` | `true` | The veil under it. |
| `onTier(tier, index)` | | The count entered a tier: the stinger, a burst of coins from the game's own fx. |
| `onCounted(amount)` | | The count reached the amount, or was skipped onto it. |

| Preset | Look | Its own options |
|---|---|---|
| `tieredBigWin(o)` | The classic. A fan of light rays turns behind a soft halo, the tier's title slams in from large with a flash and sparks, the amount counts under it. Each tier re-skins the title, the light and the sparks. Default theme `gold`. | `rays`, `sparks`, `shade` (all `true`) |
| `minimalWin(o)` | A small spaced caption, a hairline that draws itself, a large amount. Typography only, for a game whose art should stay the star. Default theme `mono`. | `shade` (`false`) |
| `neonWin(o)` | A slot-machine sign: a tube frame flickers on, bulbs chase around it, tube lettering glows, and each tier changes the tube colour. Default theme `neon`. | `bulbs` (`true`) |
| `totalWin(o)` | The feature-end summary: a caption, the counted total, a note ("in 12 free spins"), rows of a breakdown, and a "Tap to continue" line when the stage waits for a tap. | `title`, `note`, `rows`, `prompt`, `seconds` (`1.4`), `hold` (`2.4`) |

```ts
await stage.announce(tieredBigWin({ amount, x, format, theme: 'ember', onTier: (tier, i) => fx.burst('coins', top, 40 + i * 30) }));
await stage.announce(totalWin({ amount: total, format, note: `in ${played} free spins` }), { hold: 'tap' });
```

The count reaches the exact amount: the last frame writes `format(amount)`, also after a skip.
`tierPlan(amount, x, tiers, options)` is the plan the presets count by (one leg per tier, each
with its own duration and ease), exported for a preset of your own.

The earlier `WinAnnouncer` class is unchanged and still exported: a single pinned object with
`play(amount, x)` and `skip()`, without a stage or a veil.

## Other announcers

| Preset | Lane | What the player sees | Defaults |
|---|---|---|---|
| `featureTrigger({ title, count, prefix })` | `announce` | "FREE SPINS" slams in with rays behind it and the count under it ("12", or "×12" with `prefix: '×'`). | veil on, holds 1.5 s |
| `maxWin({ title, amount, format, cap })` | `announce` | "MAX WIN" stamped down hard: the screen shudders and sparks fly. The amount or the cap ("5,000×") under it. | veil on, holds 2.4 s |
| `banner({ title, sub, enter, size, light, shade, sparks, … })` | `announce` | Any two lines. `enter`: `slam`, `rise`, `drop`, `stamp`, `pop`. `light`: `halo`, `rays`, `none`. | no veil, holds 1.2 s |
| `retrigger({ spins, unit, title })` | `toast` | "+5 SPINS" pops in the upper third while the game goes on. | holds 0.9 s |
| `multiplierUp({ to, from, title, prefix })` | `toast` | "×3" rolls up to "×5" and punches; a ring opens behind it. | holds 0.8 s |
| `lastSpin({ title })` | `toast` | "LAST SPIN" drops in at the top third. | holds 0.9 s |
| `toast({ text, size, pill, enter })` | `toast` | One small line on a dark pill in the lower third: "Autoplay stopped". | holds 1.1 s |

Every one takes `theme`, `hold`, `veil` and `at`. The lane in the table is how each is meant to
be used, not a limit: `stage.announce(retrigger({ spins: 5 }), { veil: true })` stops the game
for it, and `stage.toast(featureTrigger({ count: 3 }))` does not.

`ANNOUNCERS` lists every preset by name with a one-line `description`, its `lane` and a
`sample(format)` with made-up numbers, so a gallery page can show them all:

```ts
import { ANNOUNCERS } from '@artubeplate/core/ui';

for (const [name, entry] of Object.entries(ANNOUNCERS)) {
  addButton(name, entry.description, () => stage[entry.lane](entry.sample(hud.format)));
}
```

## Themes

A theme is the colours and the font of an announcer: `gold` (the default), `mono` (black and
white), `neon`, `royal` (violet and gold), `ember` (red and orange). Pass a name, or fields over
a named theme:

```ts
tieredBigWin({ amount, x, format, theme: 'royal' });
tieredBigWin({ amount, x, format, theme: { base: 'gold', fontFamily: 'Bangers', accent: 0x66e0ff } });
```

| Field | |
|---|---|
| `fontFamily`, `fontWeight` | Default: the game's typography (`configureTypography`), weight 900. |
| `title`, `amount` | The type's colours, top to bottom (one colour is flat, several are a ramp). |
| `outline` | The outline and the drop shadow under the type. |
| `glow` | The light behind: halo and rays. |
| `accent` | Sparks, rules, rings. |
| `shade` | The soft dark patch that keeps the type readable over a busy game. |
| `tiers` | One look per tier, lowest first: `{ title?, glow?, accent? }`. The last serves every tier above it. |
| `light` | `'add'` (default) sums the light, for dark scenes; `'normal'` paints it, for light ones. |

Everything is drawn with pixi-silk (exact anti-aliased shapes, soft glows and SDF type) and
moved with the kit's tweener: no filters, so an announcer costs the same on a phone as on a desktop.

## An announcer of your own

An announcer is an object with a `view` and the phases it wants; every method is optional.
Return a timeline from a phase (`tweens.timeline()`, from `@artubeplate/core/motion`) and the stage plays it at the round's speed and can jump it
to its end; return a promise (a Spine track's `finished`) and the stage waits for it.

```ts
import { Container, Sprite } from 'pixi.js';
import { tweens } from '@artubeplate/core/motion';
import { announcerParts, label, type Announcement } from '@artubeplate/core/ui';

function jackpot(amount: number, format: (n: number) => string): Announcement {
  const view = new Container();
  const title = Sprite.from('jackpot-word');
  title.anchor.set(0.5);
  const number = label('bigWinAmount', format(0));
  number.y = 170;
  view.addChild(title, number);
  const count = { v: 0 };
  return {
    name: 'jackpot',
    view,
    size: { width: 1200, height: 520 },      // kept on screen in both orientations
    veil: { shape: 'spotlight' },
    hold: 2,
    show() {
      const tl = tweens.timeline({ paused: true });
      announcerParts.slam(tl, title, 0, 2.4, 0.34, true);   // from big, hidden from the first frame
      return tl;
    },
    run: (ctx) =>
      tweens
        .timeline({ paused: true })
        .to(count, { v: amount, duration: 2.5, onUpdate: () => void (number.text = format(count.v)) })
        .call(() => ctx.cue('counted', amount)),
    settle: () => void (number.text = format(amount)),      // also where a skip lands
    dispose: () => view.destroy({ children: true }),
  };
}

await stage.announce(jackpot(50_000, hud.format));
```

`announcerParts` are the pieces the presets are made of (`type`, `drawHalo`, `drawRays`, `ring`,
`Sparks`, `slam`, `punch`, `flash`, `rise`, `climb`).
