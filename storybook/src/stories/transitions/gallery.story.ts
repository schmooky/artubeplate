import type { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { SHADER_UNIFORMS, TRANSITIONS, setReducedMotion, transition, transitionNames, type ShaderPreset, type TransitionEntry, type TransitionMessage, type TransitionName, type TransitionTuning } from '@artubeplate/core/scenes';
import { PictureScene, makeDirector } from '../../lib/scenes';
import { story } from '../../story';

const NAMES = transitionNames();
const entries = TRANSITIONS as Record<TransitionName, TransitionEntry>;
/** Stand-ins for a game's symbols: plain squares. A game passes its own textures or symbol classes. */
const square = (outer: number, inner?: number) => (): Container => {
  const g = new SilkGraphics().rect(0, 0, 100, 100).fill(outer);
  if (inner !== undefined) g.rect(22, 22, 56, 56).fill(inner);
  return g;
};
const SYMBOLS: NonNullable<TransitionMessage['inlines']> = {
  scatter: square(0xdcfa43),
  wild: square(0xf3f6e8, 0x0b0d11),
  coin: square(0xdcfa43, 0x0b0d11),
};

const count = (kind: TransitionEntry['kind']): number => NAMES.filter((n) => entries[n].kind === kind).length;

export default story({
  id: 'transitions/gallery',
  order: 1,
  group: 'Transitions',
  title: `Transitions: all ${NAMES.length} of them`,
  summary: 'Every scene transition in the kit, by name. Play one between two scenes, put a message with symbols on the flat ones, and change its duration, colour and speed.',
  source: 'packages/core/src/scenes/transition-registry.ts',
  controls: {
    name: { type: 'select', value: 'seam' in entries ? 'seam' : NAMES[0]!, options: NAMES, label: 'transition' },
    play: { type: 'action', label: 'Play' },
    next: { type: 'action', label: 'Next in the list, and play' },
    message: { type: 'text', value: '3 {scatter} FREE SPINS', label: 'message' },
    scatter: { type: 'action', label: 'Add {scatter}' },
    wild: { type: 'action', label: 'Add {wild}' },
    coin: { type: 'action', label: 'Add {coin}' },
    bare: { type: 'action', label: 'Take the added symbols off' },
    duration: { type: 'number', value: 0, min: 0, max: 4, step: 0.1, label: 'duration (0 = its own)' },
    useColor: { type: 'boolean', value: false, label: 'Pass a colour' },
    color: { type: 'color', value: '#1b0d2a', label: 'color' },
    speed: { type: 'number', value: 1, min: 0.2, max: 4, step: 0.1, label: 'director speed (turbo > 1 here)' },
    reduced: { type: 'boolean', value: false, label: 'setReducedMotion(true)' },
  },
  docs: `
## What it is

A **transition** runs the switch between two scenes and decides *when* the swap happens. The
kit has ${NAMES.length}, all by name in \`TRANSITIONS\`:

| Kind | How many | How it works |
| --- | --- | --- |
| \`basic\` | ${count('basic')} | No snapshot: a cut, a dim through a veil, a \`morph\` that plays the scenes' own \`outro\` and \`intro\`. |
| \`flat\` | ${count('flat')} | Hard rectangles close over the screen and open again: a panel, bars, slats, a seam, a plate, a window, a grid, a band. Any renderer. Each can show a message while the screen is covered. |
| \`move\` | ${count('move')} | Two snapshots moved as sprites: slides, pushes, a zoom through. Any renderer. |
| \`shader\` | ${count('shader')} | Two snapshots blended on the GPU: dissolves, wipes, burns, glitches. WebGL; a fade elsewhere. |
| \`cover\` | ${count('cover')} | A display object crosses the screen and the swap happens behind it. |

Each entry has a one-line \`description\` (printed in the log) and a \`create(tuning)\`.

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

\`TransitionTuning\`: \`duration\` (seconds; each half for a two-half transition), \`ease\` (a name the
kit's tweener reads, like \`'power2.inOut'\`),
\`color\` (fades through a colour, flash, iris, curtain, fire, the swipe panel) and \`uniforms\` (a
shader's parameters, listed in \`SHADER_UNIFORMS\`). Fields an entry does not use are ignored.

## A message with symbols

The flat ones take a \`message\`: a line of type shown while the screen is covered. \`{name}\` in
it is an inline object from \`inlines\`: a texture, a display object, or a function that makes
one (a symbol class). A name with no object stays as text. The type is pixi-silk rich text. It
wraps and shrinks to fit any screen, and the hold is as long as the line takes to read.

\`\`\`ts
import { seam, band } from '@artubeplate/core/scenes';

await director.go('bonus', {
  transition: seam({ message: { text: say('freeSpinsWon', { count: 3 }), inlines: { scatter: () => new ScatterSymbol() } } }),
});
await director.go('game', { transition: band({ message: { text: '{wild} WILDS STAY', inlines: { wild: Texture.from('wild') } } }) });
\`\`\`

Type \`{scatter}\`, \`{wild}\` or \`{coin}\` in the message field, or press the buttons: they put the
token in front of what the field holds. Here the symbols are plain squares. A tap on the covered
screen skips the hold.

## Choosing one

- **Into a bonus**: a flat one with the award on it. \`seam\`, \`plate\`, \`band\`, or \`aperture\` closing on the scatter.
- **Back to the base game**: shorter, no message. \`panelWipe\`, \`bars\`, \`gridDiagonal\`.
- **Intro to game**: \`morph\`, so the background and logo stay and only the pieces move.
- **A theme change in place**: \`director.play(dim(), change)\` or \`flash\`.
- Keep them under about 1.2 s. The player just won something and wants to see it.

## Gotchas

- A shader transition **snapshots** both scenes. The incoming scene's \`enter()\` runs first, so
  build it fully there: anything not drawn yet pops in afterwards.
- **Reduced motion**: if the system asks for it, every entry plays a short plain fade.
  \`setReducedMotion(true | false)\` forces it; \`null\` follows the system again.
- Where a shader cannot compile (WebGPU, Canvas, an old GPU) it falls back to a crossfade. Never
  time a round around a transition's exact length.
- The director's \`speed\` scales every transition. This story's control multiplies how fast it
  plays.
- Naming \`TRANSITIONS\` ships every shader. A game that uses two transitions should import those
  two factories: the table is tree-shaken away when not named.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = makeDirector(stage, 'graphite', () => 1 / Math.max(0.1, Number(ctx.values.speed)));
    const { director } = kit;
    director.add(new PictureScene('a', 'Base game', 258)).add(new PictureScene('b', 'Bonus', 18));
    await director.go('a');
    setReducedMotion(ctx.values.reduced ? true : null);

    // The symbols the buttons added, in front of what the field holds.
    let added: string[] = [];
    const message = (): string => [...added, String(ctx.values.message).trim()].filter(Boolean).join(' ');

    const play = async (): Promise<void> => {
      const name = ctx.values.name as TransitionName;
      const entry = entries[name];
      const tuning: TransitionTuning = {
        ...(Number(ctx.values.duration) > 0 ? { duration: Number(ctx.values.duration) } : {}),
        ...(ctx.values.useColor ? { color: Number.parseInt(String(ctx.values.color).replace('#', ''), 16) || 0 } : {}),
        ...(entry.kind === 'flat' && message() ? { message: { text: message(), inlines: SYMBOLS } } : {}),
      };
      const params = SHADER_UNIFORMS[name as ShaderPreset];
      ctx.log(`${name} (${entry.kind}): ${entry.description}${params ? ` Parameters: ${Object.keys(params).join(', ')}.` : ''}${tuning.message ? ` Message: "${message()}".` : ''}`);
      const to = director.current?.id === 'a' ? 'b' : 'a';
      const began = performance.now();
      await director.go(to, { transition: transition(name, tuning) });
      ctx.log(`director.go('${to}') resolved after ${((performance.now() - began) / 1000).toFixed(2)} s`);
    };
    void play();
    // In the console: `__STORY__.gallery.values.name = 'band'; __STORY__.gallery.play()`.
    ctx.expose('gallery', { values: ctx.values, play, director });

    ctx.onControl((name, value) => {
      if (name === 'reduced') return setReducedMotion(value ? true : null);
      if (name === 'next') {
        const i = NAMES.indexOf(ctx.values.name as TransitionName);
        ctx.values.name = NAMES[(i + 1) % NAMES.length]!;
        return void play();
      }
      if (name === 'scatter' || name === 'wild' || name === 'coin') {
        added = [...added, `{${name}}`];
        return void play();
      }
      if (name === 'bare') {
        added = [];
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
