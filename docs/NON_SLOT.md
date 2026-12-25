# Games that are not slots

Nothing in `@artubeplate/core` needs reels. The core is the platform side of any Artube game, and
a game adds four pieces.

```ts
import { createArtubeGame, type GameConfig, type Phase } from '@artubeplate/core';

const CONFIG: GameConfig = {
  title: 'Pick a Card',
  freeSpins: false,                                         // the rules audit and the HUD's counter stop looking for them
  messages: { en: { press_play: 'PRESS PLAY TO DEAL!' } },  // a game without reels does not SPIN
  rules: [{ kind: 'heading', id: 'how', text: 'How to play' } /* ... */],
};

interface Deal { x: number }                                // the one fact this game shows

const present: Phase<Deal, Table> = {
  name: 'present',                                          // replaces the core's default Present
  async enter(ctx) {
    const round = ctx.round!;
    // Autoplay and a restored round do not wait for a tap. Turbo shortens the clock, a slam ends it.
    const wait = ctx.turbo.autoplay || round.replay ? 450 : 8000;
    const picked = await Promise.race([ctx.view.pick(), ctx.turbo.delay(wait).then(() => 0)]);
    await ctx.view.reveal(picked, round.data.x, ctx.hud.format(round.totalWin));
    await ctx.fsm.transition('settle');                     // the HUD's WIN, the balance, the next autoplay round
  },
};

createArtubeGame<Deal, Table>({
  config: CONFIG,
  interpretBook: (_payload, info) => ({ x: info.multiplier }),
  mountView: (host, ctx) => new Table(ctx.app!, host),      // draw on the core's Pixi application
  phases: [present],
}).start();
```

This is the skeleton of `storybook/src/stories/start/pick-a-card.story.ts`, an instant win game in
one file (`pnpm storybook`, "A whole game that is not a slot"): three cards, pick one, it shows
what the round pays.

## The four pieces

| Piece | A slot | Anything else |
| --- | --- | --- |
| `GameConfig` | Free spins, lines, a paytable | `freeSpins: false`, its own idle line, its own rules |
| `interpretBook` | The board, the wins, the feature | Whatever the round shows: a multiplier, a path, a hand |
| The view (`mountView`) | Reels (pixi-reels) | Cards, a wheel, a crash curve, a mines grid, on `ctx.app` |
| The Present phase | Spin, stop, count up | Wait for a pick, play the reveal, go to `settle` |

## The round is decided at the bet

The round is decided when the request is answered. A choice the player makes during a round
(which card, which tile) picks how the outcome is shown, not what it is. Say in the rules that the
result is set at the bet and that a pick does not change it.

A game whose outcome must depend on a choice made after the bet needs one request per decision.
Model each decision as a bet mode or a separate round.

## What changes without reels

| Part | Without reels |
| --- | --- |
| The HUD | The same bar, painted by pixi-silk. The spin button is PLAY. Change its glyph or the whole control with a painter or a Spine skin ([SILK_HUD.md](SILK_HUD.md)), and its wording with `messages`. With one mode of type `None` in the session there is no buy button. |
| The view hooks | All optional. `onSpinStart`: the request left, so start the deal now. `onSpinAbort`: it failed, go back to rest. `slamStop`: STOP, Space or a second press. `whenPlayable`: hold the game until an intro ends. |
| The math | The same folder: `index.json`, a weights table and a books file for each mode. A book is the event list of one round in your own vocabulary, and `interpretBook` reads it. |
| The analyzer | The validator, the mock RGS, the cheats and the analyzer's payout and session levels work on any book. Its event and belief levels read slot events by default. Give it a reader for your own events: `defineBookReader` from `@artubeplate/core/analyze` ([ANALYZER.md](ANALYZER.md)). |
| Rules | Write them as blocks in `config.rules`. The menu shows them. |
| pixi-reels | A dependency of the slot template, not of the core. Announcers, transitions, intro cards, the loader and the dev isles have no reels in them. |

`npm create artubeplate` scaffolds the slot showcase. For another kind of game, start from it,
delete `src/scene/` and `src/phases/`, and put a view and a Present phase like the ones above in
their place.
