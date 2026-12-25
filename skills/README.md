# Agent skills for math building

Three skills that take an AI coding agent through the math of an artubeplate game, from an idea
to a set uploaded to Artube Hub. artubeplate is a community kit: these are not official Artube
material. They are plain Markdown in the open [Agent Skills](https://agentskills.io) format: a
`SKILL.md` the agent loads when a request matches, and `references/` files it reads only when a
step needs them.

The skills are short on purpose. `artubeplate math analyze` explains every number where it shows
it, so a skill says which command to run and what to do with the answer, and does not repeat the
report. The pages for people are [docs/ANALYZER.md](../docs/ANALYZER.md),
[docs/guides/FEEL.md](../docs/guides/FEEL.md) and
[docs/guides/MATH_WORKFLOW.md](../docs/guides/MATH_WORKFLOW.md).

## Install

With the [skills](https://skills.sh) CLI, which detects your agents and puts the skills where
each one looks:

```bash
npx skills add schmooky/artubeplate              # this project, pick your agents
npx skills add schmooky/artubeplate -g           # every project on this machine
npx skills update                                # pull the latest version later
```

Or copy the folders by hand: `cp -r skills/artube-math-* ~/.claude/skills/` (or
`.agents/skills/`, `.cursor/skills/`). Install them in the **game repository** (the one made with
`npm create artubeplate`): the commands in the skills run there.

## The skills

| Skill | Use it when | It asks the author for | It produces |
|---|---|---|---|
| [`artube-math-analyze`](artube-math-analyze/SKILL.md) | any question about a math folder: is it sound, what is wrong, fix it, is it ready. The entry skill: it routes to the other two. | which fix to take, and a decision on a coverage warning | the verdict, one fix at a time with the number before and after, a set checked for release |
| [`artube-math-design`](artube-math-design/SKILL.md) | a game idea has to become numbers; choosing mechanics | RTP, max win, bet modes, the one feature the game is about, one sentence of feel | a half page brief, `math-src/targets.json`, a shortlist of mechanics |
| [`artube-math-build`](artube-math-build/SKILL.md) | writing the generator and the books; a `math validate` code | a new event type, a Bet Factor | `math/`: a valid Artube set whose books the client plays and the analyzer reads |

To have an agent measure a game:

> Analyze the math of this game.

It runs `npx artubeplate math analyze math` and answers in six lines at most, with the path of
`math-analysis/report.html`.

## What the skills assume

- A game repository scaffolded from artubeplate, with `@artubeplate/core` installed and Node
  22.15 or newer.
- The math set in `math/`, the game's generator in `math-src/`, the analyzer's output in
  `math-analysis/` (always outside `math/`). The brief is `docs/math-brief.md`. The kit reads
  none of these paths by itself: change them if your repository has others.

## What the skills will not pretend

- **artubeplate has no slot simulator and no optimiser.** It writes, validates, converts,
  measures and plays a set. The generator and any reweighting are code the game's team writes.
- **The mechanics library is a reference, not a dependency.** Book of Changes is unpublished,
  has no simulator and uses another book format.
- **The healthy ranges of the analyzer are its own**, for a slot with one main feature. A game
  meant to sit outside one says so in its targets file.
- **The round details depend on how the books are read.** A game with its own events needs its
  own reader file before those details mean anything.
- **Cheats exist only on the mock RGS**: the dev server and demo builds. A build for Artube
  contains no mock and no math.

## Layout

```
skills/
  artube-math-analyze/  SKILL.md  references/{reweighting,cheats}.md
  artube-math-design/   SKILL.md  references/{brief-template,modes-and-pricing}.md
                                  references/{catalogue,umbrellas,events,metric-effects,combinations}.md
                                  references/notes-<umbrella>.md   (8 files, one entry for each mechanic)
  artube-math-build/    SKILL.md  references/{generator,artifact-limits,analyzable-books}.md
                                  references/{event-contract,new-event,dialects}.md
                                  scripts/check-books.mjs
```

`catalogue.md` and the `notes-*.md` files were generated from the mechanics library (Book of
Changes at commit `b23801f`, 217 mechanics). The script that made them is not in this
repository, so they are a snapshot: when the library changes, generate them again from it.

`artube-math-build/scripts/check-books.mjs` reads a math folder and reports every book whose
events do not add up to its weights row. It writes nothing:

```bash
node .claude/skills/artube-math-build/scripts/check-books.mjs math
```

## Coming from version 3

Seven skills became three. Nothing an agent could do before is gone; what an agent had to read
and write is.

| Version 3 | Now | Why |
|---|---|---|
| `artube-math-analyze`, `artube-math-tune`, `artube-math-qa` | `artube-math-analyze` | One loop: analyze, fix one thing, check, release. The report now orders the fixes and names each lever, so the ranking method, the knob table and the release checklist are the tool's own output. |
| `artube-math-brief`, `artube-math-mechanics` | `artube-math-design` | Both answer "what should the math be". The brief shrank from nine sections to half a page and a targets file. |
| `artube-math-build`, `artube-math-books` | `artube-math-build` | A book is written by the generator: one skill, one set of rules. |

Agents without skill support: read a `SKILL.md` as plain instructions and follow its links.
