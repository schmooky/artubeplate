# Portrait-only games

`orientation: 'portrait'` makes a game upright only. On a wide screen it plays in a 9:16 column
over a blurred backdrop, and a phone held sideways gets a prompt to turn it.

```ts
createArtubeGame({
  config, interpretBook, mountView, phases,
  orientation: 'portrait',
  portrait: { backdrop: '/art/backdrop.jpg', blur: 32, dim: 0.35 },
});
```

Storybook: Scenes, "A portrait-only game". Code: `packages/core/src/game/portrait.ts`.

## What shows where

| Screen | What shows |
| --- | --- |
| Desktop, tablet held sideways | The game in a 9:16 column in the middle, full height. The sides show the backdrop. |
| Upright phone, tablet held upright | The game fills the screen. |
| Phone held sideways | The turn prompt over everything. The game waits under it. |

The canvas, the bar, its dialogs, the canvas menu, the dev isles, the loading screens and the boot
error all lay out in the column. The bar is the upright phone bar on every device
(`channel: 'mobile'`, even with `?channel=desktop` in the launch URL).

## Options (`portrait`)

| Option | Default | What it does |
| --- | --- | --- |
| `aspect` | `9/16` | The column's width over its height on a wide screen. 1080×1920 is 9:16. |
| `minAspect` / `maxAspect` | `9/21` / `5/6` | A screen between them is filled whole: a 20:9 phone, a phone with its browser bars, a tablet upright. Wider than `maxAspect`, the column is `aspect`. Narrower than `minAspect`, it is `minAspect`, centred down the screen. |
| `backdrop` | the studio screen's `background` | The picture at the sides, an image URL. `false`: the colour alone. |
| `blur` | `32` | Blur of the picture, CSS px. |
| `dim` | `0.35` | Darkness over the picture, 0 to 1. |
| `color` | `#0b0d10` | Behind the picture, and the column's own ground. |
| `turn` | on | The prompt. `{ phoneMax }`: a touch screen held sideways is a phone up to this height (default 600 px). `false`: no prompt, the game shows in a small column. |

Past `maxAspect` the column snaps to `aspect`. A desktop window dragged across 5:6 sees that step.
Set `maxAspect` to `aspect` to remove it. A phone with its browser bars then gets thin strips at
its sides.

## The backdrop

One CSS layer behind the column: `background-size: cover`, `filter: blur()` and a black veil at
`dim`. Give it the picture your scene draws behind the game.

Change it at run time from the scene, for a bonus with its own art:

```ts
mountView(host, ctx) {
  ctx.portrait?.update({ backdrop: bonusArt });
}
```

`update` takes any option above. `game.portrait` is the same frame.

## The turn prompt

A phone held sideways (a coarse pointer, wider than tall, at most `phoneMax` tall) gets a full
screen prompt: a phone icon that turns upright, a title and a note, over the backdrop picture. The
icon stands still with `prefers-reduced-motion`.

While it is up:

- No tap or key reaches the game.
- Autoplay and free rounds wait between rounds, and go on when it goes.
- The sound is muted (the core's mixer from an `AudioSpec`, or an `audio` port with `setGroupLevel` and `setMuted`).
- A round in flight plays on to its end, under the prompt.

The game keeps its upright size under the prompt. The words come from `config.messages`, per
language, like the bar's:

| Key | English |
| --- | --- |
| `portrait_turn_title` | Turn your phone upright |
| `portrait_turn_note` | This game is played upright. |

`frame.previewTurn(true)` shows the prompt on any screen (a storybook, a test). `frame.turned` and
`frame.onChange(fn)` tell a scene when it is up.

## What your game does

- Write one layout, `data` or `portraitData`, in design units of 1080 wide. The column is taller
  than wide unless an aspect is set over 1, so a `SmartContainer` in it takes its portrait layout.
- Lay out in the play area, `hudPlayArea(host)`. It measures the host, and the host is in the
  column.
- Do not use `windowViewport()`, the default viewport of a `SmartContainer` and of an
  `AnnouncerStage`'s `screen`. It reads the window, which on a desktop is the wide one. For the
  whole canvas use a viewport of the stage:

  ```ts
  const screen = new SmartViewport(() => ({ x: 0, y: 0, width: ctx.stage!.width, height: ctx.stage!.height }));
  ctx.stage!.onResize(() => screen.refresh());
  const announcers = new AnnouncerStage({ viewport: playArea, screen });
  ```

- `hudHost` and `sceneHost` move into the column. Size them with `position: absolute; inset: 0`,
  not `100vw`.
- Draw the backdrop to cover the canvas, as the sides do, so the column's edge is a cut in one
  picture.
- Put a loading screen of your own (`loader.studio` as an object with `show`) in
  `.ap-portrait__column`. The built-in studio screen goes there by itself.

## What reads the window anyway

| What | Why | What the kit does |
| --- | --- | --- |
| open-slot-ui's `data-orientation` and `ui.setScreen` | It measures `window.innerWidth` on every resize. | Holds `data-orientation="portrait"` and the column's size (a MutationObserver on the root). |
| `windowViewport()` | It is the window by definition. | Nothing. A portrait game passes its own viewport (above). |
| The Artube loader | Its Vite plugin writes it into index.html, over the whole window, before any script runs. | Moves it into the column when the boot starts. On a desktop it fills the window for the first moment. |
| The bar's height media queries | Media queries read the window. | Nothing. The column is as tall as the window, so they agree. |
| The HTML menu's SPACEBAR TO SPIN row | open-slot-ui drops it on the `mobile` channel. | The canvas menu keeps the row on a device with a keyboard and drops it on a phone (TRC row 46). The spacebar spins either way. |
| The gamification launcher | A third party script placed on the window. | Nothing. It sits over the backdrop. |
