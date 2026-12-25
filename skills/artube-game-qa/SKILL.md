---
name: artube-game-qa
description: Run a full QA pass on an artubeplate game without playing it by hand. Drives the game through its test bridge (window.__ARTUBEPLATE__) with any browser tool, forces every kind of round the math has, reads the round timeline and its TRC audit, runs the conformance suites and the video review, and reports what fails against Artube's 68-row checklist. Use when asked to test, QA, review or check a game built on @artubeplate/core, or to find why it fails the TRC.
license: MIT
metadata:
  version: "1.0"
  repository: https://github.com/schmooky/artubeplate
---

# QA an artubeplate game

Run the commands, then drive what they cannot judge. Report by row of the checklist. The
reference is `docs/TESTING.md`.

## 1. The checks that run by themselves

Run in the game's folder. Each prints what failed and why.

```bash
npx artubeplate math validate math     # the math is what the Hub accepts
npx artubeplate trc check              # thumbnails, buy options, RTP (rows 5, 39, 68)
npx artubeplate test cases --math math # the rounds the tests will play, picked from the math
npx vitest run                         # the headless pack: 21 checks of the checklist, no browser
npx playwright test                    # the conformance suites; writes test-results/trc/report.txt
npx artubeplate test review --url http://localhost:8080/?intro=0 --math math --skips
```

Read `test-results/trc/report.txt` first: 68 rows, each `pass`, `FAIL`, `known`, `waived`,
`manual` or `not run`. Then open `artubeplate-review/index.html` and look at every card marked
LOOK. If a command is missing from the project, set it up as `docs/TESTING.md` shows (three lines).

## 2. Drive the game yourself

Use this for what a suite cannot see (how a feature looks, a custom control) and to reproduce a
failure. Start the dev server, open the game with any browser tool, and call the bridge by
evaluating JavaScript in the page. Everything it returns is JSON.

```js
const g = window.__ARTUBEPLATE__;            // dev and test builds only
g.state();                                   // ready, covered, phase, idle, balance, bet, notices, waiting, step, seq
g.controls();                                // [{ id, rect, visible, enabled, text }]: click a rect's middle for a real press
g.act('spin');                               // { ok } or { ok: false, reason }. Also stop, skip, buy {id},
                                             // setBet {index|value|step}, autoplay {count}, stopAutoplay,
                                             // setTurbo {level}, openMenu, closeMenu, answer {label|index}, continue
await g.cases();                             // the rounds worth playing: no win, small, big, bonus, max, per mode,
                                             // and every round the game names (tags has 'scenario', name is set)
await g.play('base:119');                    // force that book and start it the way a player reaches its mode
await g.play('buyfs:trigger');               // or a named round, by <mode>:<name>
g.timeline({ since: seq });                  // what happened, as events with times
g.audit();                                   // the TRC rules on those rounds: { ok, failed, results }
g.menu();                                    // the menu's tabs and rules as data
g.mock('simulateOutage', 3000);              // script the mock RGS: failNext, setBalance, simulateNoAnswer, closeSession
```

The loop for one round:

1. Wait until `state().ready && !state().covered`.
2. `await g.play(id)`, or click the `spin` control for a real press.
3. Poll `state()` a few times a second. When `waiting === 'player'` call `act('continue')`. When
   `notices` has one with `actions`, read it, then `act('answer', { index })`. Stop at `idle`.
4. Compare `state().lastWin` with the case's `payout` times the bet. Call `audit()`.
5. Take a screenshot at each step you judge by eye. To press during a moment, watch `state().step`
   (`reels`, `wins`, `bigwin`, `announce`, `transition`, `screen`) and call `act('skip')` or `act('stop')`.

Do every case of `cases()`. A bonus can be dozens of free spins, each a chain of steps: keep
polling until `idle`, and read `state().modes` for the modes and prices the game has. Then: a press at every kind of
step of a bonus round, a bet change and a second spin during a round (both must be refused),
autoplay for ten rounds with a stop in the middle, an outage during a spin and during autoplay, a
reload during free spins, a phone viewport upright and turned mid-round.

## 3. Report

- The 68-row table, with the rows that fail first. For each: the row number and name, what you did,
  what happened, what should have happened, and the audit rule or test that shows it.
- Rounds that paid something else than the math says: case id, expected, paid.
- Console errors and uncaught errors, with the moment they happened.
- What you looked at by eye and found wrong, each with a screenshot.
- The rows that stay manual (1 to 4, 6, 41, 45) and what a person must still check for them.
- What you did not test, and why.

A rule the game breaks on purpose is waived in its config with a reason (`audit.waive`). When
you find one that should be waived, say so in the report and leave the config and the tests alone.
