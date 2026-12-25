---
name: artube-game-qa
description: Run a full QA pass on an artubeplate game without playing it by hand. Drives the game through its test bridge (window.__ARTUBEPLATE__) with any browser tool, forces every kind of round the math has, reads the round timeline and its TRC audit, runs the conformance suites and the video review, and reports what fails against Artube's 68-row checklist. Use when asked to test, QA, review or check a game built on @artubeplate/core, or to find why it fails the TRC.
license: MIT
metadata:
  version: "1.1"
  repository: https://github.com/schmooky/artubeplate
---

# QA an artubeplate game

Tables of every call, rule and flag are in `docs/TESTING.md`.

## 1. Run the checks

In the game's folder:

```bash
npx artubeplate math validate math
npx artubeplate trc check              # rows 5, 39, 68
npx artubeplate test cases --math math # the rounds the tests will play
npx vitest run                         # the headless pack
npx playwright test                    # writes test-results/trc/report.txt
npx artubeplate test review --url http://localhost:8080/?intro=0 --math math --skips
```

Read `test-results/trc/report.txt`, then every card marked LOOK in `artubeplate-review/index.html`.

## 2. Drive the game

Start the dev server, open the game with a browser tool, and evaluate JavaScript in the page.

```js
const g = window.__ARTUBEPLATE__;   // dev and test builds only
g.state();                          // ready, covered, idle, step, waiting, notices, balance, lastWin, modes, seq
g.controls();                       // [{ id, rect, enabled }]: click the middle of a rect for a real press
await g.cases();                    // the rounds to play
await g.play('base:119');           // force a round and start it. A named round: 'buyfs:trigger'
g.act('skip');                      // { ok } or { ok: false, reason }
g.timeline({ since: seq });
g.audit();                          // { ok, failed, results }
g.mock('simulateOutage', 3000);
```

One round:

1. Wait for `state().ready && !state().covered`.
2. `await g.play(id)`, or click the `spin` control.
3. Poll `state()` a few times a second until `idle`. On `waiting === 'player'` call
   `act('continue')`. On a notice with `actions`, read it, then `act('answer', { index })`.
4. Compare `state().lastWin` with the case's `payout` times the bet. Call `audit()`.
5. Take a screenshot of each step you judge by eye.

Play every case of `cases()`. Then:

- `act('skip')` or `act('stop')` at each `state().step` of a bonus round
- a bet change and a second spin during a round (both refused)
- ten rounds of autoplay with a stop in the middle
- an outage during a spin and during autoplay
- a reload during free spins
- a phone viewport, upright and turned in a round

## 3. Report

- The 68 rows, failures first. For each failure: what you did, what happened, what should have
  happened, and the audit rule or test that shows it.
- Rounds that paid something other than the math says: case id, expected, paid.
- Console and uncaught errors, with the moment.
- What looked wrong, each with a screenshot.
- Manual rows (1 to 4, 6, 41, 45) and what a person still checks.
- What you did not test, and why.

When a rule should be waived, say so. Leave the config and the tests alone.
