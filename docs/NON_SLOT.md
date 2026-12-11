# Games that are not slots

Nothing in `@artubeplate/core` needs reels. The core is the platform side of any Artube game: the
loader, the session, the wallet, the HUD, autoplay, turbo, errors, reconnects, free rounds, and
on the mock RGS the cheats. A game adds four things, and none of them has to be a slot's:

| Piece | A slot | Anything else |
| --- | --- | --- |
| `GameConfig` | free spins, lines, a paytable | `freeSpins: false`, its own idle line, its own rules |
| `interpretBook` | the board, the wins, the feature | whatever the round shows: a multiplier, a path, a hand |
| the view (`mountView`) | reels (pixi-reels) | cards, a wheel, a crash curve, a mines grid, on `ctx.app` |
| the Present phase | spin, stop, count up | wait for a pick, play the reveal, go to `settle` |

The platform's model stays the same: **the round is decided when the request is answered**. The
client never decides a win, so a choice the player makes during a round (which card, which tile)
picks how the pre-drawn outcome is shown, never what it is. A game whose outcome must depend on a
choice made after the bet needs one request per decision: model each decision as a bet mode or a
separate round, and say so in the rules.

## The shortest whole game

`storybook/src/stories/start/pick-a-card.story.ts` is a complete instant-win game in one file
(`pnpm storybook`, "A whole game that is not a slot"): three cards, pick one, it shows what the
round pays. Its skeleton:

```ts
import { createArtubeGame, type GameConfig, type Phase } from '@artubeplate/core';

const CONFIG: GameConfig = {
  title: 'Pick a Card',
  freeSpins: false,                                         // the rules audit and the HUD's counter stop looking for them
  messages: { en: { press_play: 'PRESS PLAY TO DEAL!' } },  // a game without reels does not SPIN
  rules: [{ kind: 'heading', id: 'how', text: 'How to play' } /* … */],
};

interface Deal { x: number }                                // the one fact this game shows

const present: Phase<Deal, Table> = {
  name: 'present',                                          // replaces the core's default Present
  async enter(ctx) {
    const round = ctx.round!;
    // Autoplay and a restored round never wait for a tap; turbo shortens the clock, a slam ends it.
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

## What changes for a non-slot game

- **The HUD.** The same bar, painted by pixi-silk. The round button is PLAY; change its glyph or
  the whole control with a painter or a Spine skin ([SILK_HUD.md](SILK_HUD.md)), and its wording
  with `messages`. With one mode of type `None` in the session there is nothing to buy, so there
  is no buy button.
- **The view hooks.** `onSpinStart` (the request left: start the deal now, do not wait for the
  answer), `onSpinAbort` (it failed: back to rest), `slamStop` (STOP, Space or a second press;
  leave it out if there is nothing to hurry), `whenPlayable` (hold the game until an intro ends).
  All optional.
- **The math.** The same folder: `index.json`, a weights table and a books file for each mode.
  A book is the event list of one round in your own vocabulary; `interpretBook` reads it. The
  validator, the mock RGS, the cheats and the analyzer's payout and session levels work on any
  book. The analyzer's event and belief levels read slot events by default: give it a reader for
  your own events (`defineBookReader` from `@artubeplate/core/analyze`,
  [ANALYZER.md](ANALYZER.md)).
- **Rules.** Write them as blocks in `config.rules`; the menu shows them. State plainly when the
  result is set (at the bet) and that a pick does not change it.
- **No pixi-reels.** It is a dependency of the slot template, not of the core. Announcers,
  transitions, intro cards, the loader and the dev isles have no reels in them either.

`npm create artubeplate` scaffolds the slot showcase. For another kind of game start from it,
delete `src/scene/` and `src/phases/`, and put a view and a Present phase like the ones above in
their place.
