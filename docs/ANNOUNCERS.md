# Announcers: big wins, feature banners, toasts, and your own Spine file

`@artubeplate/core/ui` has one stage that every announcement goes through. The stage dims the
game, shows the announcer, holds it, hides it and gives the game back. The package also has
announcers drawn in code, and a function that puts a Spine file on the stage.

```ts
import { AnnouncerStage, tieredBigWin, featureTrigger, retrigger } from '@artubeplate/core/ui';
import { windowViewport } from '@artubeplate/core/scenes';

const stage = new AnnouncerStage({
  viewport: scene.playArea,          // where announcers are fitted: the screen above the HUD
  screen: windowViewport(),          // what the veil covers: the whole canvas
  speed: () => turbo.speed,
  onTier: () => audio.play('big-win'),
});
fxLayer.addChild(stage);             // above the scenes
scene.onSlam(() => stage.skip());

await stage.announce(tieredBigWin({ amount, x, format: hud.format }));
await stage.announce(featureTrigger({ count: 12 }));
stage.toast(retrigger({ spins: 5 }));                                    // does not stop the game
```

## Dark screen + my Spine file

The animator exports `big-win.skel` and `big-win.atlas` with the animations `intro`, `loop` and
`outro` and an empty slot named `amount`.

```ts
import { loadSpine } from '@artubeplate/core/spine';
import { spineAnnouncer } from '@artubeplate/core/ui';

const spine = await loadSpine({ skeleton: 'big-win.skel', atlas: 'big-win.atlas', ticker: app.ticker });

await stage.announce(
  spineAnnouncer({ spine, amount: { value: win, format: hud.format } }),
  { veil: true },
);
```

The game dims, `intro` plays, the amount counts up in the slot while `loop` loops, `outro` plays,
and the promise resolves. The skeleton is handed back stopped and hidden, so the same object
serves the next big win.

Any pixi display object works the same way:

```ts
await stage.announce(mySprite, { veil: true, hold: 2 });                 // pops in, holds 2 s, fades
await stage.announce(containerAnnouncer(logoArt, { enter: 'drop', exit: 'rise' }), { veil: { alpha: 0.85 } });
```

The object is put in the middle of the play area and handed back as it was found: parent,
position, scale, alpha, visibility.

## The stage

`new AnnouncerStage(options)` is a pixi Container. Add it above the game.

| Option | Default | What it does |
|---|---|---|
| `viewport` | `screen`, else the window | Where announcers are fitted. Pass the play area (`hudPlayArea()`, a `SmartViewport`). Any `{ x, y, width, height, subscribe? }` works. |
| `screen` | `viewport`, else the window | What the veil covers. |
| `design` | 1920 × 1080 and 1080 × 1920 | The frames announcers are authored in, per orientation. |
| `margin` | `0.04` | The part of the viewport kept free on each side when an announcer's `size` is fitted. |
| `speed` | `() => 1` | The game's duration multiplier (`turbo.speed`). |
| `veil` | none | `true` dims under every announcement. Options set the look every `veil: true` starts from. |
| `hold` | `1.4` | Seconds an announcement stays. |
| `skipHold` | `0.8` | The longest a timed hold lasts once skipped. |
| `tapToSkip` | `true` | A tap anywhere on the stage skips. |
| `keys` | `false` | Space and Enter do what a tap does while an announcement is on. |
| `hud` | none | `{ hide(), show() }`, used by a veil with `hideHud`. |
| `awake` | none | For an app that renders on demand: called when something goes on stage, returns the release. |
| `watchdog` | `20` | Seconds of real time a phase may take before the stage moves on. `0` is no limit. |
| `onShow` `onTier` `onSettled` `onHide` `onEvent` `onError` | | Hooks for every announcement on this stage. |

| Method | What it does |
|---|---|
| `announce(thing, options)` | Show, hold, hide. `thing` is a preset, a `Container` or a Spine announcer. Resolves when it is gone, with `'done'`, `'skipped'`, `'replaced'`, `'dropped'`, `'failed'`, `'cleared'` or `'destroyed'`. It does not reject. |
| `toast(thing, options)` | The same on a second lane. It does not wait for the main announcement, does not dim the game and takes no taps. A new toast replaces the one showing. |
| `open(thing, options)` | Show it and keep it until the game closes it. Returns `{ close(), done }`. |
| `skip()` | Hurry what is on stage. |
| `clear()` | Take everything off now, waiting ones included. |
| `busy` | Something is on stage or waiting. |
| `destroy()` | Takes everything off, stops every tween, unsubscribes from the viewports. |

Options of one `announce()` call. They win over the announcer's own, which win over the stage's.

| Option | Default | What it does |
|---|---|---|
| `veil` | the announcer's, else the stage's | `true`, `false` or [veil options](#the-veil). |
| `hold` | the announcer's, else 1.4 s | Seconds, `'tap'`, a promise, or a function returning one. |
| `skipHold` | 0.8 s | The longest a timed hold lasts once skipped. |
| `at` | `{ x: 0.5, y: 0.5 }` | Where the announcer's origin goes, as fractions of the viewport. |
| `scale` | `1` | An extra scale on top of the fit. |
| `skippable` | `true` | `false`: skips are ignored for this one. |
| `when` | `'queue'` | With another one on stage: wait for it, `'replace'` it, or `'drop'` this one. |
| `speed` | the stage's `speed()` | The duration multiplier for this one. |
| `onShow` … `onEvent` | | Hooks for this one, called before the stage's. |

One announcement runs in this order:

1. Veil in. The HUD steps aside when asked.
2. Show: the entrance. `onShow` fires at its start.
3. Run: the count through the tiers. `onTier` fires as it climbs.
4. Settle: the exact amount under the final title. `onSettled` fires.
5. Hold: seconds, a tap, or the game's promise.
6. Hide: the exit. `onHide` fires at its start.
7. Veil out. When the next announcement in line wants a veil too, the veil stays up between them.

An announcer is drawn around its own origin in design units. The stage scales it down when its
`size` does not fit inside the margins, and fits it again when the phone rotates.

An announcer that throws, a phase that rejects, a hook that throws or a phase that passes the
watchdog is taken off with its veil, and the promise resolves.

## The veil

`veil: true` is a black veil at 72 % that fades in before the announcer and out after it.

```ts
stage.announce(thing, { veil: { alpha: 0.85 } });
stage.announce(thing, { veil: { shape: 'spotlight', radius: 0.4 } });
stage.announce(thing, { veil: { shape: 'vignette', color: 0x0a0030 } });
stage.announce(thing, { veil: { hideHud: true } });
```

| Option | Default | What it does |
|---|---|---|
| `color` | black | |
| `alpha` | `0.72` | How dark it gets. |
| `fadeIn` / `fadeOut` | `0.22` / `0.3` | Seconds, at normal speed. |
| `shape` | `'flat'` | `'vignette'` is darker towards the edges. `'spotlight'` is a lit circle with the dark around it. |
| `center` | the middle | The middle of the vignette or the spotlight, as fractions of the screen. |
| `radius` | `0.42` (spotlight), `1.1` (vignette) | As a fraction of the screen's shorter side. |
| `softness` | `0.45` | How soft the spotlight's edge is. |
| `inner` | `0.12` (spotlight), `0.5` (vignette) | How much of the darkness the lit middle keeps. |
| `blockInput` | `true` | Taps on the game under the veil are swallowed. |
| `hideHud` | `false` | Calls the stage's `hud.hide()` when the veil goes up and `hud.show()` when it comes down. |

The veil comes down at the normal end, on a skip, when the announcer throws (in 0.12 s), on
`clear()` and on `destroy()`. The HUD comes back on the same paths.

## Skip

`stage.skip()`, a tap on the stage, or the game's slam stop:

| When it arrives | What happens |
|---|---|
| While the veil fades in | The veil is up at once and the announcer goes to its end state without its entrance. |
| During the entrance or the count | The announcer jumps to its end state. `onTier` fires for the final tier only, then `onSettled`. A timed hold shrinks to `skipHold`, and the exit runs faster. |
| During a timed or a tap hold | The hold ends. |
| During a hold the game owns (a promise, `open()`) | Nothing. |
| During the exit | The exit finishes at once. |

## Turbo

`speed()` is read once, when the announcement starts. Every timeline runs at `1 / speed`, the
veil's fades included, and every timed hold is multiplied by `speed`. Spine animations play
faster by the same factor.

## Sound and other cues

```ts
const stage = new AnnouncerStage({
  onShow: (a) => audio.play(a.name === 'featureTrigger' ? 'fs-start' : 'whoosh'),
  onTier: (index, name) => audio.play(['big', 'mega', 'epic'][index] ?? 'epic'),
  onSettled: (a, skipped) => audio.stop('count-loop'),
  onHide: () => audio.play('whoosh-out'),
  onEvent: (name, data) => { if (name === 'coins') fx.burst('coins', centre, 40); },
});
```

`onEvent` receives every Spine event of a Spine announcer by name, and `counted` from every
announcer that counts.

## The Spine announcer

`spineAnnouncer(options)` returns an announcer for the stage. `@artubeplate/core/ui` imports no
Spine runtime. The skeleton is typed by the calls made on it (`AnnouncerSpine`), which
pixi-marrow's `MarrowSpine` satisfies.

| Option | Default | What it does |
|---|---|---|
| `spine` | | The skeleton, loaded by the game. |
| `intro` | `'intro'` | Plays once on the way in. |
| `loop` | `'loop'` | Loops while it counts and holds. Optional in the file. |
| `outro` | `'outro'` | Plays once on the way out. Optional in the file: without it the announcer fades. |
| `amount` | none | `{ value, format, x?, slot = 'amount', bone?, object?, scale?, startOn = 'loop', seconds = 1.6, onCounted? }`. `startOn` is `'loop'`, `'intro'`, or the name of a Spine event that starts the count. |
| `title` | none | `{ text, slot = 'title', bone?, object?, scale? }`. With tiers, each tier's `title` replaces it. |
| `skin` | the file's | One skin for the whole announcement. |
| `tiers` | none | `[{ at, title?, skin?, intro?, loop?, outro? }]`, lowest first, reached by `amount.x`. |
| `tierSeconds` | `1.3` | Seconds the count spends in the first tier. |
| `mix` | `0.15` | Seconds to mix between animations. |
| `track` | `0` | The track the animations play on. |
| `events` | none | Spine events by name: `{ coins: () => fx.burst(...) }`. |
| `onEvent` | none | Every Spine event. They also reach the stage's `onEvent`. |
| `size` | 1920 × 1080 | The frame the animation was made for, centred on the skeleton's origin. |
| `hold`, `veil` | the stage's | |
| `dispose` | `'keep'` | `'keep'` hands the skeleton back stopped and hidden. `'destroy'` destroys it. |

The text in a slot is the kit's label (`bigWinAmount`, `bigWin` in the typography) unless `object`
gives your own. It follows the slot's bone, draw order, colour and alpha.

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

A missing optional animation, a missing slot, or a `play()` that throws gives one warning in the
console. The announcement still shows, holds and leaves.

### The animator's contract

Every name can be changed in the options.

| Kind | Name | What it must do | Recommended |
|---|---|---|---|
| Animation | `intro` | Plays once. Starts with nothing visible, ends in the pose `loop` starts from. | 0.6 to 1.5 s |
| Animation | `loop` | Loops while the amount counts and the announcer holds. Optional. | 1 to 3 s |
| Animation | `outro` | Plays once and ends with nothing visible. Optional. | 0.3 to 0.8 s |
| Slot | `amount` | An empty slot on its own bone. The text is centred on the bone. | Room for about 12 characters |
| Slot | `title` | The same, for a title set by the game. Optional. | |
| Event | any name | The game maps event names to sounds and effects. `count` marks the frame the count starts on, with `amount.startOn: 'count'`. | `hit`, `coins`, `count` |
| Skin | `big`, `mega`, `epic` | One per tier, when one file serves every tier. Optional. | |
| Frame | | Centred on the origin, for 1920 × 1080. The kit keeps the whole frame inside the play area. When the action stays in the middle, pass its real width (`size: { width: 1100, height: 1080 }`) and it stays large in portrait. | |

Leave the dim out of the file. The veil is the kit's.

## Big wins

Each returns an announcer for `stage.announce()`. Shared options:

| Option | Default | What it does |
|---|---|---|
| `amount` | | The win. |
| `x` | | The win in × bet. It picks the tier. |
| `format` | | The HUD's currency formatter. |
| `tiers` | BIG 15×, MEGA 50×, EPIC 200× | `[{ at, title, art? }]`, lowest first. `art` is a function returning your own title object. |
| `theme` | per preset | A [theme](#themes) name, or fields over one. |
| `tierSeconds` | `1.3` (`minimalWin`: `1.1`) | Seconds the count spends in the first tier. |
| `accelerate` | `0.9` | Each next tier takes this fraction of the one before. |
| `plainTitle` | none | A title for a win below the first tier. |
| `hold` | the stage's | How long it stays after the count. |
| `veil` | `true` | The veil under it. |
| `onTier(tier, index)` | | The count entered a tier. |
| `onCounted(amount)` | | The count reached the amount, or was skipped onto it. |

| Preset | Look | Its own options |
|---|---|---|
| `tieredBigWin(o)` | Light rays turn behind a halo, the tier's title slams in with a flash and sparks, the amount counts under it. Theme `gold`. | `rays`, `sparks`, `shade` (all `true`) |
| `minimalWin(o)` | A small spaced caption, a hairline, a large amount. Theme `mono`. | `shade` (`false`) |
| `neonWin(o)` | A sign: a tube frame flickers on, bulbs chase around it, each tier changes the tube colour. Theme `neon`. | `bulbs` (`true`) |
| `totalWin(o)` | The summary at the end of a feature: a caption, the counted total, a note, rows of a breakdown, and a "Tap to continue" line when the stage waits for a tap. | `title`, `note`, `rows`, `prompt`, `seconds` (`1.4`), `hold` (`2.4`) |

```ts
await stage.announce(tieredBigWin({ amount, x, format, theme: 'ember', onTier: (tier, i) => fx.burst('coins', top, 40 + i * 30) }));
await stage.announce(totalWin({ amount: total, format, note: `in ${played} free spins` }), { hold: 'tap' });
```

The last frame of the count writes `format(amount)`, also after a skip. `tierPlan(amount, x,
tiers, options)` is the plan the presets count by, exported for a preset of your own.

`WinAnnouncer` is also exported: one pinned object with `play(amount, x)` and `skip()`, without a
stage or a veil.

## Other announcers

| Preset | Lane | What the player sees | Defaults |
|---|---|---|---|
| `featureTrigger({ title, count, prefix })` | `announce` | "FREE SPINS" slams in with the count under it: "12", or "×12" with `prefix: '×'`. | veil on, holds 1.5 s |
| `maxWin({ title, amount, format, cap })` | `announce` | "MAX WIN" stamped down with a shake and sparks. The amount or the cap ("5,000×") under it. | veil on, holds 2.4 s |
| `banner({ title, sub, enter, size, light, shade, sparks, … })` | `announce` | Any two lines. `enter`: `slam`, `rise`, `drop`, `stamp`, `pop`. `light`: `halo`, `rays`, `none`. | no veil, holds 1.2 s |
| `retrigger({ spins, unit, title })` | `toast` | "+5 SPINS" pops in the upper third. | holds 0.9 s |
| `multiplierUp({ to, from, title, prefix })` | `toast` | "×3" rolls up to "×5" and punches. | holds 0.8 s |
| `lastSpin({ title })` | `toast` | "LAST SPIN" drops in at the top third. | holds 0.9 s |
| `toast({ text, size, pill, enter })` | `toast` | One small line on a dark strip in the lower third. | holds 1.1 s |

Every one takes `theme`, `hold`, `veil` and `at`. The lane is the intended use. Either method
takes any preset: `stage.announce(retrigger({ spins: 5 }), { veil: true })` stops the game for it.

`ANNOUNCERS` lists every preset by name with a `description`, its `lane` and a `sample(format)`,
for a gallery page.

## Themes

A theme is the colours and the font of an announcer: `gold` (the default), `mono`, `neon`,
`royal`, `ember`. Pass a name, or fields over a named theme:

```ts
tieredBigWin({ amount, x, format, theme: 'royal' });
tieredBigWin({ amount, x, format, theme: { base: 'gold', fontFamily: 'Bangers', accent: 0x66e0ff } });
```

| Field | What it sets |
|---|---|
| `fontFamily`, `fontWeight` | Default: the game's typography (`configureTypography`), weight 900. |
| `title`, `amount` | The type's colours, top to bottom. One colour is flat, several are a ramp. |
| `outline` | The outline and the drop shadow under the type. |
| `glow` | The halo and the rays. |
| `accent` | Sparks, rules, rings. |
| `shade` | The dark patch behind the type. |
| `tiers` | One look per tier, lowest first: `{ title?, glow?, accent? }`. The last serves every tier above it. |
| `light` | `'add'` (default) sums the light, for dark scenes. `'normal'` paints it, for light ones. |

The presets are drawn with pixi-silk and use no filters.

## An announcer of your own

An announcer is an object with a `view` and the phases it wants. Every method is optional. Return
a timeline from a phase (`tweens.timeline()` from `@artubeplate/core/motion`) and the stage plays
it at the round's speed and can jump it to its end. Return a promise and the stage waits for it.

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
      announcerParts.slam(tl, title, 0, 2.4, 0.34, true);
      return tl;
    },
    run: (ctx) =>
      tweens
        .timeline({ paused: true })
        .to(count, { v: amount, duration: 2.5, onUpdate: () => void (number.text = format(count.v)) })
        .call(() => ctx.cue('counted', amount)),
    settle: () => void (number.text = format(amount)),      // a skip jumps here
    dispose: () => view.destroy({ children: true }),
  };
}

await stage.announce(jackpot(50_000, hud.format));
```

`announcerParts` holds the pieces the presets are made of: `type`, `drawHalo`, `drawRays`, `ring`,
`Sparks`, `slam`, `punch`, `flash`, `rise`, `climb`.
