# Testing a game

Three lines put Artube's checklist (the TRC) on a game in a browser, whatever its controls look like:

```ts
// e2e/trc.spec.ts
import { conformance } from '@artubeplate/core/testing/playwright';

conformance({ root: '.' });
```

Five more run the rows that need no browser, in vitest:

```ts
// tests/trc.test.ts
import { createScenario, headlessConformance } from '@artubeplate/core/testing';

const pack = headlessConformance({ scenario: (mock) => createScenario({ game, math, mock }) });
for (const check of pack.checks) it(check.title, check.run, check.timeout);
afterAll(() => writeFileSync('test-results/trc-headless.json', JSON.stringify(pack.results())));
```

```bash
npx vitest run tests/trc.test.ts
npx playwright test
cat test-results/trc/report.txt
```

Both press the game through a bridge the core puts on `window` in dev and test builds. They use
no selectors and no pixel positions. They read modes, prices and rounds from the session and the
math, so a game with its own bar, its own modes and its own kind of round passes the same tests.

## What exists

| Piece | Import | What it is for |
| --- | --- | --- |
| Round timeline | `@artubeplate/core/testing` | Everything a round did, as events with times |
| Audit | `auditTimeline(timeline, options)` | 32 rules on a timeline: the timing and ordering parts of the TRC |
| Cases | `pickCases(math, { scenarios })` | The rounds worth playing, picked from static math |
| Scenario | `createScenario({ game, math })` | Whole rounds in vitest on the mock RGS and a virtual clock |
| Headless pack | `headlessConformance({ scenario })` | 21 checks of the TRC that need no browser |
| Matrices | `skipMatrix`, `resizeMatrix`, `momentsOf`, `soak` | A press, or a resize, at every moment of a round |
| Bridge | `window.__ARTUBEPLATE__` | The JSON surface tests and agents drive |
| Playwright | `@artubeplate/core/testing/playwright` | `test` with a `game` driver, and the conformance suites |
| TRC manifest | `TRC`, `trcReport`, `formatTrc` | The 68 rows as data, and a report against them |
| Video review | `artubeplate test review` | A page with a video, a timeline and an audit per round |
| No browser | `artubeplate test cases`, `artubeplate trc check` | The rounds the tests play. Thumbnails, buy options, RTP |

## Setup

`playwright.config.ts`:

```ts
import { defineConfig } from '@playwright/test';
import { gpuArgs } from '@artubeplate/core/testing/playwright';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:8080', launchOptions: { args: gpuArgs() } },
  webServer: { command: 'npm run dev', url: 'http://localhost:8080' },
});
```

`gpuArgs()` starts Chromium on the machine's GPU (ANGLE Metal on macOS, D3D11 on Windows, GL on
Linux). Headless Chromium otherwise draws in software, and the showcase then takes 11 to 19 s to
load instead of 1.5 to 3 s. `ARTUBEPLATE_GPU=software` forces software. The TRC report names the
renderer that drew the run.

The bridge is on in `vite dev`, with `--mode test` and with `ARTUBEPLATE_TEST=1`. In a release
build the code is behind a build constant and is dropped from the bundle
(`packages/core/tests/bridge-production.test.ts` checks that). `artubeplate({ testing: false })`
turns it off everywhere.

## Write a browser test

```ts
import { expect, test } from '@artubeplate/core/testing/playwright';

test.use({ artube: { url: '/?intro=0' } });

test('a big win pays what the math says', async ({ game }) => {
  const big = (await game.cases()).find((c) => c.tier === 'big')!;
  const before = await game.balance();
  const { round } = await game.playRound(big.id);
  expect(round.totalWin).toBeCloseTo(big.payout * round.stake);
  expect(await game.balance()).toBeCloseTo(before - round.stake + round.totalWin);
});
```

The driver: `spin()`, `stop()`, `skip()`, `buy(id)`, `setBet()`, `setTurbo()`, `openMenu()`,
`answer()`, `continue()`, `waitForState()`, `waitForEvent()`, `forceRound(id)`, `playRound(id)`,
`playUntil(test)`, `cases()`, `scenarios()`, `timeline()`, `audit()`, `balance()`,
`controls()`, `mock()`.

- A press is a real click at the rectangle the control reports. When the game reports none, the
  bridge acts for it.
- When a test ends, the rounds it played are audited. A failed rule fails the test.
- A console error or an uncaught error during load fails the test (TRC row 23).
- The game is waited for on a state signal with its own timeout (`bootTimeout`, 120 s).

A game with its own controls registers them:

```ts
const game = await createArtubeGame({ ... });
game.testing?.controls.register('spin', { rect: () => myButton.getBounds(), enabled: () => myButton.active });
```

Ids the suites look for: `spin`, `stop`, `autoplay`, `bet+`, `bet-`, `buy`, `menu`, `sound`,
`turbo`, `balance`, `bet`, `win`, `freeRounds`. The kit's own bar registers itself. A control the
game lacks is not pressed, and the rows that need it fail or read `not run`.

## Name your rounds

A game lists the rounds it wants seen. The tests, the review and an agent then play each by name.

```ts
// src/game/scenarios.ts
export const SCENARIOS = [
  { name: 'trigger', mode: 'base', about: 'Free spins from the base game', where: `book.includes('"featureStart"')` },
  { name: 'cap', mode: 'buyfs', about: 'The 5,000x cap', where: 'mult === 500000' },
];

createArtubeGame({ ..., testing: { scenarios: SCENARIOS } });
```

`where` is the text of a JavaScript expression. It sees `book` (the book line as text), `mult`
(the payout in the math's credits), `payout` (in bets) and `row`. In a test file it can also be a
function of the parsed book: `where: (book, payout) => ...`. The first row of the mode that fits is
the round. A scenario no row fits is an error: the list and the math have drifted apart.

- `game.playRound('trigger')` plays it. `'buyfs:trigger'` picks a mode when two share a name.
- A game that carries no list gets one from the test: `test.use({ artube: { scenarios: SCENARIOS } })`,
  `createScenario({ game, math, scenarios })`, `--scenarios src/game/scenarios.json`.
- `npx artubeplate test cases --math math --scenarios scenarios.json` prints every round the tests
  will play, with no browser.

## Write a headless case

```ts
import { loadArtifactDir } from '@artubeplate/core/node';
import { createScenario } from '@artubeplate/core/testing';
import { expect, it } from 'vitest';
import { game } from '../src/game'; // what you pass to createArtubeGame

it('a skip during the big win count up', async () => {
  const s = await createScenario({ game, math: await loadArtifactDir('math') });
  const result = await s.play('big', { inputs: [{ at: { step: 'bigwin' }, do: 'skip' }] });
  expect(result.problems).toEqual([]);
  expect(result.audit.ok).toBe(true);
  s.dispose();
});
```

- A round is `'base:119'` (mode and row), a kind (`no-win`, `small`, `big`, `max`, `bonus`,
  `retrigger`, `dead-bonus`), a scenario's name, or `{ mode, bookId }`, `{ mode, minX, event }`,
  `{ mode, where }`. `pickCases(math)` returns one of each kind per mode.
- A moment is a step (`{ step: 'reels', nth: 2 }`), a phase, an event, a time (`{ afterMs: 300 }`)
  or a function of the event.
- Time is virtual. Forty free spins of three cascades each take over two minutes at normal speed
  and under a second here. `clock: 'real'` plays at the game's pace.
- `skipMatrix(s)` presses skip while the reels spin, as they stop, in the win show, a big win, a
  transition, at bonus entry, in a free spin, at bonus end, twice at once, and sixty times 40 ms
  apart. Each row says whether the round ended at idle with the server's money.
- `skipMatrix(s, { moments: momentsOf(round) })` presses at the first and last of every kind of
  step a played round has, for a game whose round is a chain of its own steps.
- `resizeMatrix(s)` turns the screen at the same moments. `soak(s, { rounds: 200 })` looks for leaks.

Name the steps of the presentation so the matrices and the audit can see them:

```ts
const end = ctx.timeline?.step('wins');
await scene.showWins(lines);
end?.();
```

`ctx.timeline` is undefined in a release build. Keep the work outside the optional call:
`ctx.timeline?.during('wins', scene.showWins(lines))` does not start `showWins` there.

The kit knows `reels`, `wins`, `bigwin`, `announce`, `transition`, `screen`, `bonus:enter`, `spin`
and `bonus:exit`. Any other name is kept as it is. Three steps carry data the free spins rows read:

```ts
ctx.timeline?.step('announce', { about: 'free-spins', count: 10 });            // rows 32 and 33
ctx.timeline?.step('announce', { about: 'retrigger', count: 5 });              // row 35
ctx.timeline?.step('screen', { about: 'total-win', amount, waits: 'player' }); // row 34
```

`waits: 'player'` marks a screen that needs a tap. The runners tap it. In autoplay and free rounds
give it `autoContinueMs` and mark it `waits: 'timer'`. A total win screen that shows the free
spins' own total adds `of: 'feature'`.

### The headless pack

`headlessConformance` (top of this page) returns 21 checks: one press makes one round, the locks
during a spin and during free spins, autoplay and its stop on a low balance, a server error, a
spin with no answer, a lost connection, free rounds accepted, declined and reloaded, free spins
inside a campaign, a reload during a spin and during free spins, rounding in a three decimal
currency, 200 rounds with no leak, a speed switched during a spin, a resize at every moment.

Each picks its rounds from your math by kind. A check the game cannot have (no bonus, one bet) is
skipped and says why. Leave one out with a reason: `headlessConformance({ scenario, skip: { soak: 'instant game' } })`.

## Read a timeline

```ts
const t = game.testing.timeline(); // or s.timeline(), or await game.timeline() in Playwright
console.log(formatTimeline(t, { round: 1 }));
```

A small win with a skip pressed as the win show starts (phase and reel stop lines left out):

```
    250.0  r1   round:start  balance 1000
    250.0  r1   balance      999
    250.0  r1   request      spin base betIndex 3
    250.0  r1   response     spin ok in 0 ms, win 0.3, balance 999.3
    250.0  r1   phase        present  (from spin)
    250.0  r1   step         reels start
   1590.0  r1   step         reels end
   1590.0  r1   step         wins start
   1590.0  r1   input        skip via bridge
   1590.0  r1   turbo        skip
   2040.0  r1   step         wins end
   2040.0  r1   balance      999.3
   2040.0  r1   win          win 0.3
   2040.0  r1   round:end    1790 ms, balance 999.3, win 0.3
```

The columns are ms on one clock, the round (`r0` between rounds) and the event.

| Event | What it records |
| --- | --- |
| `input` | A press: spin, stop, skip, buy, bet, autoplay, a notice answer. A refused press has `accepted: false` and the reason |
| `request`, `response` | A call to the RGS and its answer, with the time it took |
| `round:start`, `round:end` | The machine left idle and came back, with the balance and what the server said |
| `phase`, `phase:error` | Each phase entered, and a phase that threw |
| `hud:state`, `hud:spin`, `hud:lock` | The bar's state, the round button's face, the lock |
| `balance`, `bet`, `win`, `counter`, `report` | What the bar shows, and the round reported to the HUD |
| `notice`, `notice:end`, `error` | Notices and RGS errors |
| `turbo` | Speed, `skip`, `feature(true/false)`, `spin()` |
| `step`, `reel:stop`, `sound`, `view` | The presentation: named steps, reel stops, sounds, scene hooks |
| `net`, `boot`, `stall` | Connection attempts, load time, a stretch with no frame drawn |
| `case`, `mark` | The round a test armed, and marks of your own (`ctx.timeline?.mark('x')`) |

The recorder is off by default and then costs nothing. It keeps 20 000 events and the round in
play whole, however long. `roundsOf(timeline)` cuts a timeline into rounds.

## The audit

```ts
const report = auditTimeline(timeline);
if (!report.ok) console.log(formatAudit(report)); // each failed rule with what it found
```

| Rule | It holds when | TRC |
| --- | --- | --- |
| `balance.never-above-wallet` | The balance on the bar reads at most the server's | 59, 60 |
| `balance.debits-stake` | The bet leaves the balance when the round starts | 58 |
| `win.shown-before-balance` | The balance takes a win only after the round was presented | |
| `money.settles-to-server` | The round ends with the server's balance and win | 59, 60 |
| `round.reported-once` | A paid round is reported to the HUD once, a replay not at all | |
| `spin.never-twice` | One spin a round, and nothing sent after a spin with no answer | 62, 63 |
| `input.locked-states` | The bet does not change in a round. No spin under a blocking notice | 14, 36, 61 |
| `hud.round-button` | The button waits for the server. The bar is idle when the round ends | |
| `skip.honoured` | After a skip the step it was pressed in ends within 2 000 ms | |
| `skip.not-in-bonus` | A bonus is skipped only where the game allows it | |
| `turbo.feature-edges` | A bonus calls `ctx.turbo.feature(true)` and `feature(false)` | |
| `turbo.spin-per-free-spin` | Each free spin calls `ctx.turbo.spin()` | |
| `autoplay.never-waits` | In autoplay and free rounds a screen goes on by itself within 8 000 ms | 26 |
| `frc.counter` | The free rounds counter goes down by one a round | 27 |
| `fs.announcer`, `fs.counter`, `fs.total-win`, `fs.retrigger` | Free spins announce, count, total and retrigger | 32 to 35 |
| `win.details` | A winning round shows what won | 66 |
| `sound.plays` | A winning round plays a sound | 53 |
| `phase.never-stuck` | Something happens in a phase at least every 60 000 ms, unless it waits for the player | |
| `round.always-ends` | A round whose phase throws still ends, settled | |
| `round.min-duration` | A round takes the minimum round time, where one is set | |
| `maxwin.blocking-notice` | A capped win ends with a blocking notice | |
| `net.waiting-notice` | A spin unanswered for 5 000 ms shows a waiting notice within 1 000 ms more | |
| `phases.core-money` | The game keeps the core's `spin` and `settle` phases | |
| `loader.artube-logo` | The Artube loader is on | 40 |
| `load.first-attempt` (warning) | The game connects on the first attempt | 23 |
| `load.no-long-delay` (warning) | Playable within 10 000 ms, with gaps between frames under 2 000 ms | 23 |
| `frames.no-stall` (warning) | Gaps between frames in a round stay under 1 000 ms | 49 |
| `money.formatted-by-hud` (warning) | Amounts go through `ctx.hud.format` | |
| `timeline.steps-named` (warning) | The presentation names its steps | |

The TRC gives no time for any of these. The 5 000 ms of the waiting notice is the RGS client's
own. Every other number is the kit's assumption, and a game can change it.

### Waive a rule, change a limit

```ts
createArtubeGame({
  config: {
    audit: {
      waive: { 'skip.honoured': 'An instant game: there is nothing to skip.' },
      limits: { stuckMs: 180_000 },
    },
  },
});
```

A waived rule shows in every report as `waived` with its reason, and whether it would have failed.
For one test: `test.use({ artube: { waive: { ... } } })` or `s.play(id, { audit: { waive: { ... } } })`.
Rules of your own: `auditTimeline(t, { extraRules: [{ id, title, check }] })`.

## The TRC report

`conformance()` writes `test-results/trc/report.txt` and `report.json`: Artube's 68 rows
(Checklist #2), each with how it was checked. `conformance({ headless: 'test-results/trc-headless.json' })`
adds the headless pack's results. The showcase with the headless pack and the static checks alone,
before any browser suite ran:

```
TRC: 37 pass, 0 fail, 1 known, 0 waived, 7 manual, 23 not run (68 rows)
   5 known   Game Thumbnail: Game Thumbnail Assets
       known: the 56x56 thumbnail is not drawn yet
       static thumbnails: no 56x56 PNG
   6 manual  Game Thumbnail: Game Title on Thumbnail
       by hand: Open each thumbnail and read the title on it.
   7 pass    Auto Play: Start
   8 not run Auto Play: Counter
       browser autoplay.counter: no result (its suite did not run)
  31 pass    FRC + FS: FRC + FS Conflict
  35 not run FS: FS Retrigger
       audit fs.retrigger: no round played had this
  64 pass    Spin: Refresh During Spin
  68 pass    Math: RTP Within Allowed Range (95-98%)
```

- `known`: the row fails and you said why (`conformance({ known: { 5: 'the 56x56 thumbnail is not drawn yet' } })`).
  The check runs. When it passes, the test tells you to remove the entry.
- `waived`: the game does not have to meet the row (`waive: { 38: 'no bonus buy' }`).
- `not run`: the row has a check and this run did not reach it. The line says which.
- `manual`: a person checks it. Rows 1 to 4 (name, brand, assets, duplicates), 6 (title on the
  thumbnail), 41 (studio logo) and 45 (extra menu functions) are manual only. Rows 16, 30, 37, 40,
  43, 53, 64 and 66 have a check and a part a person still looks at. The report prints what to look at.

`npx artubeplate trc check [dir]` runs the rows that need no browser: the three thumbnails (row 5:
301x180 and 400x535 PNG or JPEG with a PSD, 56x56 PNG, with their size limits), a price on every
buy option (39), and the RTP of every mode through the math validator (68).

## Video review

```bash
npx artubeplate test review --url http://localhost:8080/?intro=0 --math math --start "npm run dev" --skips
open artubeplate-review/index.html
```

It picks the rounds from the math, adds the game's scenarios, plays each in a real browser while
recording, and writes one static page: a card per round with the video, the timeline drawn as
lanes, the audit, and what the math says the round pays next to what the game paid. Every click is
drawn on the video as a ring with the action's name, and a caption shows the state, mode, book and
win. A click on a lane seeks the video.

| Option | |
| --- | --- |
| `--url`, `--math` | The game and its math folder (required) |
| `--start "<cmd>"` | Start the dev server for the run and stop it after |
| `--skips` | Play every round a second time, pressing skip at each step |
| `--scenarios file` | The game's named rounds, as a JSON list or a module that exports `SCENARIOS` |
| `--case base:119`, `--case trigger`, `--mode base` | Only these |
| `--out dir` | Where to write (default `artubeplate-review`). Playwright empties `test-results` on every run, so pick another folder |
| `--trc report.json` | Show a conformance run's 68 rows on the page |
| `--viewport 390x844`, `--speed 2`, `--headed`, `--gpu software` | |

Keep the output out of git: the videos are large.

## Agents

An agent drives the same bridge through any browser tool by evaluating JavaScript in the page.
Everything goes in and comes out as JSON. `window.__ARTUBEPLATE__.version` is `1` and changes when
the surface breaks.

| Call | Returns |
| --- | --- |
| `state()` | `ready`, `covered`, `phase`, `idle`, `inRound`, `balance`, `bet`, `modes`, `lastWin`, `autoplay`, `notices`, `waiting`, `step`, `seq` |
| `controls()` | `[{ id, rect, visible, enabled, covered, text, on }]` |
| `act(action, args?)` | `{ ok }` or `{ ok: false, reason }`. Actions: `spin`, `stop`, `skip`, `buy`, `setBet`, `autoplay`, `stopAutoplay`, `setTurbo`, `openMenu`, `closeMenu`, `answer`, `continue` |
| `cases(options?)` | The picked rounds: `[{ id, mode, row, tier, tags, name, payout, cost, label }]` |
| `scenarios(list?)` | The game's named rounds. With a list, adds them (`where` as text) |
| `force(id)`, `play(id)` | Arm a round for the next spin. Arm it and start it the way a player reaches that mode |
| `timeline({ since?, round? })` | `{ meta, events }` |
| `audit(options?)` | `{ ok, failed, waived, results }` |
| `menu()` | The menu's tabs and rules as data |
| `mock(method, ...args)` | Script the mock RGS: `forceRow`, `failNext`, `setBalance`, `simulateOutage`, `simulateNoAnswer`, `closeSession` |
| `probe()` | Counts of display objects, listeners and timers, for leak checks |

The skill `skills/artube-game-qa` tells an agent how to run a full pass and what to report.

## When a timing check fails

Run it again before you believe it. A browser on a busy machine draws no frames for seconds. The
timeline records that as `stall` events and the timing rules subtract them, but a wall clock
assertion of your own does not. `E2E_PORT=5923 npx playwright test` moves the showcase's dev
server so two checkouts can test at once.
