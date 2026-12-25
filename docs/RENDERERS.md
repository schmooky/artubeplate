# Renderers

The kit starts the game on the best renderer the device has: WebGL2, then WebGL1, then Canvas 2D.
A rung that cannot start, or whose context is already lost, is skipped with a line in the console.

| Rung | Chosen when | Frame rate | What changes |
|---|---|---|---|
| `webgl2` | The browser has WebGL2 | The screen's | Nothing |
| `webgl1` | No WebGL2 | The screen's | Particle bursts (`CartoonFx`) are off. Spine places vertices on the CPU. Flat transitions use plain rectangles. |
| `canvas` | No WebGL, or a WebGL1 that lacks float textures | 30 fps, resolution 1 | See below |

The code for WebGL1 and Canvas loads only on a device that needs it.

## On Canvas 2D

| Feature | Draws as |
|---|---|
| Bar, menu, cards, intro, text in any script, reel masks | The same |
| Menu freeze | The sharp picture under a darker veil, no blur |
| Loading screen backdrop | Sharp under a darker veil, no blur |
| Prompt screen backdrop (`BonusIntroScene`, `TotalWinScene`) | Dimmed, no blur and no grey |
| Shader transitions | The `fallback`, a crossfade |
| Flat transitions | Plain rectangles |
| `LineShow` fades | The lines' own alpha |
| `SilhouetteMask` | Off, lines show whole under the symbols |
| `CartoonFx` bursts | Off |
| Spine | pixi-marrow's canvas mode, loaded by `loadSpine` |

## Read what was chosen

```ts
mountView(host, ctx) {
  ctx.renderer.kind;   // 'webgl2' | 'webgl1' | 'canvas'
  ctx.renderer.lowEnd; // true on Canvas
}
```

`game.stage.renderer` is the same object. The test bridge reports it as `state().renderer`.

When `lowEnd` is true, leave out what the game adds on top: filters, full screen particles,
large Spine meshes that bend, a moving background. Keep the reels, the wins and the text.

## Force a rung

```ts
createArtubeGame({ pixi: { renderer: 'canvas', canvasFps: 30 } });
```

In dev and in a demo build the URL does the same: `?renderer=webgl1` or `?renderer=canvas`. A
build for Artube ignores it. A forced rung that cannot start falls to the next one. `canvasFps`
takes 10 to 60, and 0 lifts the cap.

Where no rung starts, the game shows its boot notice with RELOAD (`boot.noRenderer.message`).

## Test it

`pnpm exec playwright test e2e/renderers.spec.ts` plays both example games in Chromium with
`--disable-webgl2` (WebGL1 only) and with `--disable-webgl` (Canvas only): a win, free spins to
the total, the menu.

## Not supported

- WebGPU is used only when the game asks for it with `pixi: { preference: 'webgpu' }`.
- Baked localized text (`loadBakedText`) and pixi-silk Glass do not draw on Canvas.
- Your own filters do nothing on Canvas. Pixi warns once for each kind.
- A game with `pixi: false` makes its own renderer and gets none of this.
- Spine on WebGL1 and on Canvas is not covered by the kit's browser tests.
