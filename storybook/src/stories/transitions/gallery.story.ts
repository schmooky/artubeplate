import { SHADER_UNIFORMS, TRANSITIONS, setReducedMotion, transition, transitionNames, type ShaderPreset, type TransitionEntry, type TransitionName, type TransitionTuning } from '@artubeplate/core/scenes';
import { PictureScene, makeDirector } from '../../lib/scenes';
import { story } from '../../story';

const NAMES = transitionNames();
const entries = TRANSITIONS as Record<TransitionName, TransitionEntry>;
const count = (kind: TransitionEntry['kind']): number => NAMES.filter((n) => entries[n].kind === kind).length;

export default story({
  id: 'transitions/gallery',
  order: 1,
  group: 'Transitions',
  title: `Transitions: all ${NAMES.length} of them`,
  summary: 'Every scene transition of the kit by name. Pick one and play it between two scenes; change its duration, its colour, the speed.',
  source: 'packages/core/src/scenes/transition-registry.ts',
  controls: {
    name: { type: 'select', value: 'dissolve' in entries ? 'dissolve' : NAMES[0]!, options: NAMES, label: 'transition' },
    play: { type: 'action', label: 'Play' },
    next: { type: 'action', label: 'Next in the list, and play' },
    duration: { type: 'number', value: 0, min: 0, max: 4, step: 0.1, label: 'duration (0 = its own)' },
    useColor: { type: 'boolean', value: false, label: 'Pass a colour' },
    color: { type: 'color', value: '#1b0d2a', label: 'color' },
    speed: { type: 'number', value: 1, min: 0.2, max: 4, step: 0.1, label: 'director speed (turbo > 1 here)' },
    reduced: { type: 'boolean', value: false, label: 'setReducedMotion(true)' },
  },
  docs: `
## What it is

A **transition** drives the switch from one scene to the next and decides *when* the swap
happens. The kit has ${NAMES.length}, all reachable by name through \`TRANSITIONS\`:

| Kind | How many | How it works |
| --- | --- | --- |
| \`basic\` | ${count('basic')} | No snapshot: a cut, a dim through a veil, a \`morph\` that plays the scenes' own \`outro\` and \`intro\`. |
| \`move\` | ${count('move')} | Two snapshots moved as sprites: slides, pushes, a zoom through. Any renderer. |
| \`shader\` | ${count('shader')} | Two snapshots blended on the GPU: dissolves, wipes, burns, glitches. WebGL; a fade elsewhere. |
| \`cover\` | ${count('cover')} | A display object crosses the screen and the swap happens behind it. |

Each entry has a one-line \`description\` (the log prints it) and a \`create(tuning)\`.

## How to use it

\`\`\`ts
import { TRANSITIONS, transition, shader, slide, morph } from '@artubeplate/core/scenes';

// by name, with the few things most of them share
await director.go('bonus', { transition: transition('burn', { duration: 1.2, color: 0xff7a1a }) });

// from a config value the designer picks
await director.go('game', { transition: TRANSITIONS[config.exitTransition].create() });

// the factory itself, for everything else
await director.go('bonus', { transition: slide({ direction: 'up', shade: 0 }) });
await director.go('bonus', { transition: shader('clock', { duration: 0.9, uniforms: { clockwise: 0 } }) });

// around a change inside the current scene (a theme switch)
await director.play(transition('flash'), () => board.setTheme('free'));
\`\`\`

\`TransitionTuning\`: \`duration\` (seconds; for a two-half transition, each half), \`ease\` (GSAP),
\`color\` (the ones that have one: fades through a colour, flash, iris, curtain, fire, the swipe
panel) and \`uniforms\` (a shader's parameters, listed in \`SHADER_UNIFORMS\`). A field an entry has
no use for is ignored.

## Choosing one

- **Into a bonus**: something with weight. \`burn\`, \`irisClose\`, \`curtain\`, \`zoomThrough\`.
- **Back to the base game**: quieter and shorter. \`dissolve\`, \`fade\`, \`crossfade\`.
- **Intro to game**: \`morph\`, so the background and the logo stay and only the pieces move.
- **A theme change in place**: \`director.play(dim(), change)\` or \`flash\`.
- Keep them under about 1.2 s. The player has just won something and wants to see it.

## Gotchas

- A shader transition **snapshots** both scenes. The incoming scene's \`enter()\` runs first, so
  build it completely there: what is not drawn at that moment pops in afterwards.
- **Reduced motion**: a player whose system asks for it gets a plain short fade from every
  entry. \`setReducedMotion(true | false)\` forces it; \`null\` follows the system again.
- Where a shader cannot compile (WebGPU, Canvas, an old GPU) it falls back to a crossfade by
  itself. Never design a round's timing around a transition's exact length.
- The director's \`speed\` scales every transition. This story's control is a multiplier of how
  fast it plays.
- Naming \`TRANSITIONS\` ships every shader. A game that uses two transitions should import the
  two factories instead: the table is tree-shaken away when not named.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = makeDirector(stage, 'graphite', () => 1 / Math.max(0.1, Number(ctx.values.speed)));
    const { director } = kit;
    director.add(new PictureScene('a', 'Base game', 258)).add(new PictureScene('b', 'Bonus', 18));
    await director.go('a');
    setReducedMotion(ctx.values.reduced ? true : null);

    const play = async (): Promise<void> => {
      const name = ctx.values.name as TransitionName;
      const entry = entries[name];
      const tuning: TransitionTuning = {
        ...(Number(ctx.values.duration) > 0 ? { duration: Number(ctx.values.duration) } : {}),
        ...(ctx.values.useColor ? { color: Number.parseInt(String(ctx.values.color).replace('#', ''), 16) || 0 } : {}),
      };
      const params = SHADER_UNIFORMS[name as ShaderPreset];
      ctx.log(`${name} (${entry.kind}): ${entry.description}${params ? ` Parameters: ${Object.keys(params).join(', ')}.` : ''}`);
      const to = director.current?.id === 'a' ? 'b' : 'a';
      const began = performance.now();
      await director.go(to, { transition: transition(name, tuning) });
      ctx.log(`director.go('${to}') resolved after ${((performance.now() - began) / 1000).toFixed(2)} s`);
    };
    void play();

    ctx.onControl((name, value) => {
      if (name === 'reduced') return setReducedMotion(value ? true : null);
      if (name === 'next') {
        const i = NAMES.indexOf(ctx.values.name as TransitionName);
        ctx.values.name = NAMES[(i + 1) % NAMES.length]!;
        return void play();
      }
      if (name === 'play' || name === 'name') void play();
    });
    return () => {
      setReducedMotion(null);
      kit.destroy();
    };
  },
});
