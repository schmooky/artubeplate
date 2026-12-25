# Testing a game

The same tests run on any game built with the kit, whatever its controls, modes and rounds. They
drive it through `window.__ARTUBEPLATE__`, a bridge that exists in dev and test builds only.

| Import | For |
| --- | --- |
| `@artubeplate/core/testing/playwright` | Browser tests: `test`, `conformance`, `gpuArgs` |
| `@artubeplate/core/testing` | Headless tests: `createScenario`, `headlessConformance`, `auditTimeline` |

## Artube's checklist in a browser

```ts
// e2e/trc.spec.ts
import { conformance, test } from '@artubeplate/core/testing/playwright';

test.use({ artube: { url: '/?intro=0' } });
conformance({ root: '.' });
```

A game with its own controls tells the bridge where they are:

```ts
game.testing?.controls.register('spin', { rect: () => button.getBounds(), enabled: () => button.active });
```

Set `launchOptions: { args: gpuArgs() }` in `playwright.config.ts`, then:

```bash
npx playwright test
cat test-results/trc/report.txt   # the 68 rows, each with its status
```

## The checklist without a browser

```ts
// tests/trc.test.ts
import { createScenario, headlessConformance } from '@artubeplate/core/testing';

const pack = headlessConformance({ scenario: (mock) => createScenario({ game, math, mock }) });
for (const check of pack.checks) it(check.title, check.run, check.timeout);
afterAll(() => writeFileSync('test-results/trc-headless.json', JSON.stringify(pack.results())));
```

`conformance({ headless: 'test-results/trc-headless.json' })` adds those results to the report.

## A test of your own

```ts
import { loadArtifactDir } from '@artubeplate/core/node';

const s = await createScenario({ game, math: await loadArtifactDir('math') });
const result = await s.play('big', { inputs: [{ at: { step: 'bigwin' }, do: 'skip' }] });
expect(result.problems).toEqual([]);
```

In Playwright the same round is `await game.playRound('big')`.

## Name your rounds

```ts
export const SCENARIOS = [{ name: 'trigger', mode: 'base', where: `book.includes('"featureStart"')` }];
createArtubeGame({ ..., testing: { scenarios: SCENARIOS } });
```

`where` is a JavaScript expression over `book` (the book line as text), `mult` (credits), `payout`
(bets) and `row`. The suites, the review and `playRound('trigger')` play the first row that fits.
A scenario no row fits is an error.

## Mark your steps

```ts
await ctx.step('wins', () => scene.showWins(lines), { count: lines.length });
```

A step is named on the timeline and is what one press skips: [STEPS.md](STEPS.md). A stretch that
holds other steps is a mark: `const end = ctx.timeline?.step('spin'); ... end?.()`. `ctx.timeline`
is undefined in a release build, so keep the work outside the optional call.

## Review every round on video

```bash
npx artubeplate test review --url http://localhost:8080/?intro=0 --math math --start "npm run dev" --skips
open artubeplate-review/index.html
```

One card per round: the video with a ring where the test pressed, the timeline, the audit, and
what the game paid against the math.

![A round on the review page](review/02-round-click-ring.png)

## An instant game

```ts
createArtubeGame({
  config: { audit: { waive: { 'skip.honoured': 'An instant game: there is nothing to skip.' } } },
});
```

Every report shows the rule as `waived` with that reason. A row of the checklist is waived the
same way: `conformance({ waive: { 38: 'no bonus buy' } })`.

## Agents

An agent calls the bridge by evaluating JavaScript in the page. `skills/artube-game-qa` has the procedure.

## Reference

### Suites

`conformance(options)` runs the seven browser suites. Each check carries the rows of the checklist it proves.

| Suite | Checks |
| --- | --- |
| `moneySuite` | `spin.round`, `bet.display`, `bet.change`, `bet.limits`, `money.currency`, `money.rounding`, `errors.insufficient-funds`, `errors.server-500`, `environment.demo`, `buy.button` |
| `sessionSuite` | `load.clean`, `session.outage-in-spin`, `session.outage-in-autoplay`, `session.reconnect`, `frc.accept`, `frc.decline`, `environment.iframe`, `language.fallback` |
| `autoplaySuite` | `autoplay.start`, `autoplay.counter`, `autoplay.stop`, `autoplay.low-balance` |
| `skipsSuite` | `skips.reel-spin`, `skips.wins`, `skips.bigwin`, `skips.double`, `skips.bonus`, `skips.every-step` |
| `menuSuite` | `menu.button`, `lock.in-round`, `spin.rapid-presses`, `menu.spacebar`, `settings.persist`, `sound.toggle`, `speed.toggle`, `speed.indication`, `rules.paytable`, `rules.content`, `rules.disclaimer` |
| `responsiveSuite` | `environment.mobile`, `responsive.pinch`, `responsive.rotate`, `soak` |
| `trcSuite` | Every picked round and every scenario audited, then the 68 row report |
| `headlessConformance` | `spin.rapid-presses`, `lock`, `lock.in-feature`, `autoplay`, `autoplay.low-balance`, `errors.insufficient-funds`, `errors.server-500`, `session.no-answer`, `session.outage-in-autoplay`, `session.reconnect`, `frc`, `frc.decline`, `frc.turbo`, `frc.free-spins-first`, `refresh.spin`, `refresh.free-spins`, `refresh.campaign`, `money.rounding`, `soak`, `speed.during-spin`, `resize-matrix` |

| `conformance` option | |
| --- | --- |
| `root`, `math`, `thumbnails` | The game's folder, for the thumbnail, buy option and RTP rows |
| `known: { 5: 'reason' }` | The row fails and you said why. When it passes, the report test asks you to remove it |
| `waive: { 38: 'reason' }` | The game does not have to meet the row |
| `headless: 'file.json'` | Results of the headless pack |
| `suites`, `soakRounds`, `roundsSpeed`, `phone` | Which suites run, 40 soak rounds, rounds at turbo, a 390 x 844 phone |

| `test.use({ artube })` option | |
| --- | --- |
| `url` | Where the game is, default `/` |
| `scenarios` | Named rounds for a game that carries none (`where` as text) |
| `waive`, `limits` | Audit rules and limits for these tests |
| `audit: 'fail' \| 'record' \| 'off'` | What a failed audit rule does to the test that played the round |
| `ignoreErrors`, `bootTimeout`, `marker` | Console errors to let pass, 120 s to first idle, the click ring for video |

The `game` driver: `open`, `spin`, `stop`, `skip`, `buy`, `setBet`, `setTurbo`, `autoplay`,
`stopAutoplay`, `openMenu`, `closeMenu`, `answer`, `continue`, `click`, `press`, `waitForState`,
`waitIdle`, `forceRound`, `startRound`, `playRound`, `playUntil`, `finishRound`, `cases`,
`scenarios`, `rows`, `state`, `controls`, `timeline`, `audit`, `balance`, `menu`, `probe`, `mock`.

Control ids the suites press or read: `spin`, `stop`, `autoplay`, `bet+`, `bet-`, `buy`, `menu`,
`sound`, `turbo`, `balance`, `bet`, `win`, `freeRounds`.

### Rounds, moments, steps

| A round is | Example |
| --- | --- |
| A row of a mode | `'base:119'` |
| A kind, picked per mode by `pickCases(math)` | `no-win`, `small`, `big`, `max`, `bonus`, `retrigger`, `dead-bonus` |
| A scenario | `'trigger'`, `'buyfs:trigger'` |
| A filter | `{ mode, bookId }`, `{ mode, minX, event }`, `{ mode, where }` |

| A moment is | Example |
| --- | --- |
| A step | `{ step: 'reels', nth: 2 }` |
| A phase, an event | `{ phase: 'settle' }`, `{ event: 'reel:stop' }` |
| A time, a test | `{ afterMs: 300 }`, `(event) => boolean` |

| Helper | Presses or checks |
| --- | --- |
| `skipMatrix(s)` | Skip at reel spin, reel stop, win show, big win, announcer, bonus entry, transition, free spin, retrigger, bonus end, settle, twice at once, sixty times 40 ms apart |
| `skipMatrix(s, { moments: momentsOf(round) })` | Skip at the first and last of every kind of step a played round has |
| `resizeMatrix(s)` | A resize at reel spin, win show, big win, bonus entry, free spin, bonus end |
| `soak(s, { rounds: 200 })` | DOM nodes, timers, display objects and listeners stay flat |

| Step | Data the audit reads |
| --- | --- |
| `reels`, `wins`, `bigwin`, `transition`, `bonus:enter`, `bonus:exit`, `spin`, any name of your own | |
| `announce` | `about: 'free-spins'` with `count` (rows 32, 33), `about: 'retrigger'` (row 35) |
| `screen` | `waits: 'player'` or `'timer'`, `about: 'total-win'` with `amount` (row 34), `of: 'feature'` when the amount is the free spins' own |

### Timeline events

`formatTimeline(timeline)` prints one line an event: ms, round, event. `roundsOf(timeline)` cuts it into rounds.

| Event | Records |
| --- | --- |
| `input` | A press: spin, stop, skip, buy, bet, autoplay, a notice answer. Refused: `accepted: false` and the reason |
| `request`, `response` | A call to the RGS and its answer, with the time it took |
| `round:start`, `round:end` | The machine left idle and came back, with the balance and what the server said |
| `phase`, `phase:error` | Each phase entered, and a phase that threw |
| `hud:state`, `hud:spin`, `hud:lock` | The bar's state, the spin button's face, the lock |
| `balance`, `bet`, `win`, `counter`, `report` | What the bar shows, and the round reported to the HUD |
| `notice`, `notice:end`, `error` | Notices and RGS errors |
| `turbo` | Speed, `skip`, `feature(true/false)`, `spin()` |
| `step`, `reel:stop`, `sound`, `view` | Named steps, reel stops, sounds, scene hooks |
| `net`, `boot`, `stall` | Connection attempts, load time, a stretch with no frame drawn |
| `case`, `mark` | The round a test armed, marks of your own (`ctx.timeline?.mark('x')`) |

The recorder keeps 20 000 events and the round in play whole.

### Audit rules

`auditTimeline(timeline, { waive, limits, extraRules })`. Only `waitingNoticeMs` comes from Artube
(the RGS client). The TRC gives no other time, so every other limit is the kit's assumption.

| Rule | Holds when | Limit (`limits`) | TRC |
| --- | --- | --- | --- |
| `balance.never-above-wallet` | The balance on the bar reads at most the server's | | 59, 60 |
| `balance.debits-stake` | The bet leaves the balance when the round starts | | 58 |
| `win.shown-before-balance` | The balance takes a win only after the round was presented | `winBalanceGapMs` 100 | |
| `money.settles-to-server` | The round ends with the server's balance and win | `moneyEpsilon` 0.000001 | 59, 60 |
| `round.reported-once` | A paid round is reported to the HUD once, a replay not at all | | |
| `spin.never-twice` | One spin a round, nothing sent after a spin with no answer | | 62, 63 |
| `input.locked-states` | No bet change in a round, no spin under a blocking notice | | 14, 36, 61 |
| `hud.round-button` | The button waits for the server, the bar is idle at the end | | |
| `skip.honoured` | After a skip, the step it was pressed in ends within the limit. A game with no steps marked: the whole spin | `skipHonouredMs` 2 000 | |
| `skip.not-in-bonus` | A bonus is skipped only where the game allows it | | |
| `turbo.feature-edges` | A bonus calls `ctx.turbo.feature(true)` and `feature(false)` | | |
| `turbo.spin-per-free-spin` | Each free spin calls `ctx.turbo.spin()` | | |
| `autoplay.never-waits` | In autoplay and free rounds a screen goes on by itself | `autoContinueMs` 8 000 | 26 |
| `frc.counter` | The free rounds counter goes down by one a round | | 27 |
| `fs.announcer` | Free spins open with an announcer that says how many | | 32 |
| `fs.counter` | The free spins counter is set before the first, ends at zero | | 33 |
| `fs.total-win` | Free spins end with a screen that shows the total win | | 34 |
| `fs.retrigger` | A retrigger raises the counter and shows an announcer | | 35 |
| `win.details` | A winning round shows what won | | 66 |
| `sound.plays` | A winning round plays a sound | | 53 |
| `phase.never-stuck` | Something happens in a phase in time, unless it waits for the player | `stuckMs` 60 000 | |
| `round.always-ends` | A round whose phase throws still ends, settled | | |
| `round.min-duration` | A round takes the minimum round time | `minRoundMs`, none by default | |
| `maxwin.blocking-notice` | A capped win ends with a blocking notice | | |
| `net.waiting-notice` | An unanswered spin shows a waiting notice | `waitingNoticeMs` 5 000, `waitingNoticeSlackMs` 1 000 | |
| `phases.core-money` | The game keeps the core's `spin` and `settle` phases | | |
| `loader.artube-logo` | The Artube loader is on | | 40 |
| `load.first-attempt` (warning) | The game connects on the first attempt | | 23 |
| `load.no-long-delay` (warning) | The game is playable in time, with no long gap between frames | `loadMaxMs` 10 000, `loadFrameGapMs` 2 000 | 23 |
| `frames.no-stall` (warning) | No long gap between frames in a round | `frameStallMs` 1 000 | 49 |
| `money.formatted-by-hud` (warning) | Amounts go through `ctx.hud.format` | | |
| `timeline.steps-named` (warning) | The presentation names its steps | | |

### The TRC report

| Status | Meaning |
| --- | --- |
| `pass`, `FAIL` | A check ran |
| `known` | It fails and `known` says why |
| `waived` | `waive` says the game does not have to meet it |
| `not run` | The row has a check this run did not reach. The line names it |
| `manual` | A person checks it: rows 1 to 4, 6, 41, 45. Rows 16, 30, 37, 40, 43, 53, 64, 66 have a check and a part to look at |

### CLI

| Command | Flag | |
| --- | --- | --- |
| `artubeplate test review` | `--url`, `--math` | The running game and its math folder (required) |
| | `--start "<cmd>"` | Start the dev server for the run and stop it after |
| | `--skips` | Play every round again with a press at each step |
| | `--scenarios <file>` | Named rounds: a JSON list or a module that exports `SCENARIOS` |
| | `--case base:119`, `--case trigger`, `--mode base` | Only these |
| | `--out <dir>` | Default `artubeplate-review`. Playwright empties `test-results` on every run |
| | `--trc <report.json>`, `--root <dir>` | Show a conformance run's 68 rows. The game folder for the static rows |
| | `--viewport 390x844`, `--speed 0\|1\|2`, `--headed`, `--gpu software`, `--timeout <s>` | |
| `artubeplate test cases` | `--math`, `--scenarios`, `--mode`, `--json` | List the rounds the tests play, with no browser |
| `artubeplate trc check [dir]` | `--math`, `--thumbnails`, `--languages`, `--locales`, `--json` | Rows 5 (thumbnails), 39 (buy options), 48 and 67 (languages), 68 (RTP) |

### The bridge

`window.__ARTUBEPLATE__.version` is `1`. Everything goes in and comes out as JSON.

| Call | Returns |
| --- | --- |
| `state()` | `ready`, `covered`, `phase`, `idle`, `inRound`, `balance`, `bet`, `modes`, `lastWin`, `autoplay`, `notices`, `waiting`, `step`, `seq` |
| `controls()` | `[{ id, rect, visible, enabled, covered, text, on }]` |
| `act(action, args?)` | `{ ok }` or `{ ok: false, reason }`. Actions: `spin`, `stop`, `skip`, `buy`, `setBet`, `autoplay`, `stopAutoplay`, `setTurbo`, `openMenu`, `closeMenu`, `answer`, `continue` |
| `cases(options?)` | `[{ id, mode, row, tier, tags, name, payout, cost, label }]` |
| `scenarios(list?)` | The game's named rounds. With a list, adds them |
| `force(id)`, `play(id)` | Arm a round for the next spin. Arm it and start it |
| `timeline({ since?, round? })` | `{ meta, events }` |
| `audit(options?)` | `{ ok, failed, waived, results }` |
| `menu()` | The menu's tabs and rules as data |
| `mock(method, ...args)` | `forceRow`, `failNext`, `setBalance`, `simulateOutage`, `simulateNoAnswer`, `closeSession` |
| `probe()` | Counts of display objects, listeners and timers |

| Build | Bridge |
| --- | --- |
| `vite dev`, `--mode test`, `ARTUBEPLATE_TEST=1` | On |
| Any other build | Dropped from the bundle (`packages/core/tests/bridge-production.test.ts`) |
| `artubeplate({ testing: false })` | Off everywhere |

| Environment | |
| --- | --- |
| `ARTUBEPLATE_GPU=software` | Software rendering. The default is the machine's GPU, and the report names the renderer |
| `ARTUBEPLATE_BOOT_TIMEOUT` | ms to first idle, default 120 000 |
| `E2E_PORT` | The showcase's dev server port, so two checkouts can test at once |

In CI the browser tests need a machine with a GPU. GitHub's Linux machines have none, so this repo runs them on `macos-latest`. `node tools/gpu-check.mjs` prints the renderer and fails on a software one.

A timing check that fails on a busy machine is rerun before it is believed. The timeline records
frames that were not drawn as `stall` events, and the timing rules subtract them.
