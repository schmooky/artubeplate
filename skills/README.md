# Agent skills for math building

Seven skills that take an AI coding agent through the math of an artubeplate game, from a brief
to a set uploaded to Artube Hub. They are plain Markdown in the open
[Agent Skills](https://agentskills.io) format: a `SKILL.md` that the agent loads when a request
matches, and `references/` files it reads only when a step needs them.

They carry three bodies of knowledge:

- **the kit**: the math artifact, the validator, the analyzer and the dev cheats of
  `@artubeplate/core`, with the exact commands;
- **the mechanics library**: the team's 217 mechanics, filtered for what Artube can run and
  mapped to book events and to their effect on the numbers;
- **the Ludomancy series** ([schmooky.dev/blog/ludomancy](https://schmooky.dev/blog/ludomancy)):
  how to measure what a game does to a player, and how to change it one knob at a time.

The guides for people are in [`docs/guides/`](../docs/guides/):
[MATH_WORKFLOW.md](../docs/guides/MATH_WORKFLOW.md), [METRICS.md](../docs/guides/METRICS.md),
[MECHANICS.md](../docs/guides/MECHANICS.md).

## Install

With the [skills](https://skills.sh) CLI, which detects your agents and puts the skills where
each one looks:

```bash
npx skills add schmooky/artubeplate              # this project, pick your agents
npx skills add schmooky/artubeplate -g           # every project on this machine
npx skills add schmooky/artubeplate -a claude-code -y
npx skills update                                # pull the latest version later
```

Or copy the folders by hand: `cp -r skills/artube-math-* ~/.claude/skills/` (or
`.agents/skills/`, `.cursor/skills/`, …).

Install them in the **game repository** (the one made with `npm create artubeplate`). The
commands in the skills run there.

## The skills

| Step | Skill | Use it when | It produces |
|---|---|---|---|
| 1 | [`artube-math-brief`](artube-math-brief/SKILL.md) | a game idea has to become a specification | `docs/math-brief.md`: bet modes and prices, RTP, max win, an RTP budget, targets as numbers with limits, pressure limits |
| 2 | [`artube-math-mechanics`](artube-math-mechanics/SKILL.md) | choosing features, or checking a feature list | a shortlist: what Artube can run, the events each mechanic needs, its expected effect, the combinations that fight |
| 3 | [`artube-math-books`](artube-math-books/SKILL.md) | deciding what a book holds; adding an event; books that disagree with their rows | the event contract of the game; a check that every book pays its row |
| 4 | [`artube-math-build`](artube-math-build/SKILL.md) | writing the generator and getting a set through the validator | `math/`: a valid Artube set |
| 5 | [`artube-math-analyze`](artube-math-analyze/SKILL.md) | "is this math any good", "what is wrong with it" | a report with charts, and a ranked list of the three worst problems with the knob for each |
| 6 | [`artube-math-tune`](artube-math-tune/SKILL.md) | a number is off target | one change, the RTP restored, and a before/after comparison |
| 7 | [`artube-math-qa`](artube-math-qa/SKILL.md) | before an upload; when someone needs to see a specific round | a release checklist; any outcome played in the game through dev cheats |

The order is the usual order of work. Each skill names the one before it when its input is
missing, and the next one when it is done.

### The one-line call

To have an agent measure a game and say what is wrong:

> Analyze the math of this game and tell me the three worst problems.

The agent runs `npx artubeplate math analyze math --out math-analysis`, reads the checks and the
findings in `report.json`, and answers with a link to `math-analysis/report.html`, the three
worst problems with their numbers, and the knob to test for each.

## What the skills assume

- A game repository scaffolded from artubeplate, with `@artubeplate/core` installed and Node
  22.15 or newer.
- The math set in `math/` and the npm scripts of the template (`math:check`, `math:stats`,
  `math:config`, `math:from-stake`).
- Three conventions that the skills introduce. The kit does not read them; change them if your
  repository has others:

| Path | Holds |
|---|---|
| `docs/math-brief.md` | the brief |
| `math-src/` | the game's generator |
| `math-analysis/` | the analyzer's output, always outside `math/` |

## What the skills will not pretend

- **artubeplate has no slot simulator and no optimiser.** It writes, validates, converts,
  measures and plays a set. The generator and any reweighting are code the game's team writes;
  the skills give tested skeletons.
- **The mechanics library is a reference, not a dependency.** Book of Changes is unpublished,
  has no simulator and uses another book format. No converter exists.
- **Numbers quoted from the Ludomancy series are reference values of its one test game.** They
  are never targets. Targets come from the brief.
- **Belief numbers depend on how the books are read.** The analyzer's default reader knows the
  template's events. A game with its own events needs its own reader before its belief numbers
  mean anything.
- **Cheats exist only on the mock RGS**: the dev server and demo builds. A build for Artube
  contains no mock and no math.

## Layout

```
skills/
  artube-math-brief/      SKILL.md  references/{brief-template,modes-and-pricing}.md
  artube-math-mechanics/  SKILL.md  references/{catalogue,umbrellas,events,metric-effects,combinations}.md
                                    references/notes-<umbrella>.md   (8 files, one entry per mechanic)
  artube-math-books/      SKILL.md  references/{event-contract,new-event,dialects}.md  scripts/check-books.mjs
  artube-math-build/      SKILL.md  references/{generator,artifact-limits,analyzable-books}.md
  artube-math-analyze/    SKILL.md  references/{command-and-json,metrics,round-audit,issues-to-fixes,agent-method}.md
  artube-math-tune/       SKILL.md  references/{linear-targets,knobs}.md
  artube-math-qa/         SKILL.md  references/{cheats,release-checklist}.md
```

`catalogue.md` and the `notes-*.md` files were generated from the mechanics library (Book of
Changes at commit `b23801f`, 217 mechanics). The script that made them is not in this
repository, so they are a snapshot: when the library changes, generate them again from it
instead of editing entries by hand.

One script ships with the skills: `artube-math-books/scripts/check-books.mjs`. It reads a math
folder and reports every book whose events do not add up to its weights row. It writes nothing.
Run it from the game repository:

```bash
node .claude/skills/artube-math-books/scripts/check-books.mjs math
```

(The path depends on where your agent keeps skills.)

## Agents without skill support

Read a `SKILL.md` as plain instructions and follow its links.
