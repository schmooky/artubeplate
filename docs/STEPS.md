# Steps: what one press skips

A round is a list of steps. One press ends the step in play and nothing more. The next step plays
at its own pace.

```ts
async function present(ctx) {
  await ctx.step('reels', () => scene.land(model.board));
  for (const win of model.wins) {
    await ctx.step('wins', () => scene.showWin(win), { amount: win.amount });
  }
  await ctx.step('bigwin', () => scene.bigWin(model.total));
}
```

A press is the spin button while it reads STOP, the spacebar, or a tap on the game in a bonus.
Artube's checklist asks for this (row 61): a press may only fast-forward the animation in play.

## What to make a step

One thing the player watches from start to end: the reels landing, one win, one cascade, one card.
If a player would press to get past it, it is a step. To add a moment to the round, write one more
`await ctx.step('name', () => ...)` where it belongs.

`ctx.step(kind, work, data?)` takes a function or a promise and returns what the work returns.
`kind` is any name. The kit's audit and the video review read these: `reels`, `wins`, `bigwin`,
`announce`, `screen`, `transition`. `data` goes to the timeline with the step.

## Inside a step

| Use | What a press does to it |
|---|---|
| `await ctx.turbo.delay(ms)` | Over at once |
| `ctx.turbo.skipped` | True from the press until the step ends |
| `ctx.turbo.speed` | Unchanged: turbo and a skip are two things |
| `slamStop()` on your view | Called on every press: land what is in flight |
| `setTimeout`, a raw tween | Ignores the press, so do not pause with them |

## What ends a skip

| Event | Called by |
|---|---|
| The step in play ends | `ctx.step` |
| The next spin inside the round starts | `ctx.turbo.spin()` |
| A bonus begins or ends | `ctx.turbo.feature(true)`, `ctx.turbo.feature(false)` |
| The round ends | the kit |

A press between two steps is used by the next step: a press while the platform answers lands the
reels as soon as they start.

## Cases

- **No steps marked.** The spin is one step: one press hurries all of it, as in 3.x.
- **Bonus.** The kit ignores presses in a bonus unless the game config sets `bonusSkip: true`.
- **A card that waits for the player.** Mark it `{ waits: 'player' }`. The first press lands it,
  the second closes it. The audit does not time the wait.
- **Marks that are not steps.** A stretch that holds other steps (a free spin, the bonus) is a mark,
  not a step: `const end = ctx.timeline?.step('spin'); ... end?.()`.

## Tests

The audit rule `skip.honoured` fails a round where the step a press landed in goes on for more
than 2 s (`skipHonouredMs`). The steps after it are not timed. `docs/TESTING.md` has the rest.

The example game's steps are listed at the top of `src/phases/round.ts`.
