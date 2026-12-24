import { Container, Graphics } from 'pixi.js';
import { tweens } from '@artubeplate/core/motion';
import { cover, shader, shaderCompiles, swipePanel, transitionFragment, type CoverSide, type Transition, type TransitionContext } from '@artubeplate/core/scenes';
import { label } from '@artubeplate/core/ui';
import { PictureScene, makeDirector } from '../../lib/scenes';
import { story } from '../../story';

/**
 * A transition body in GLSL: one function. `progress` runs 0 → 1, `getFromColor(uv)` and
 * `getToColor(uv)` read the two screens, `ratio` is width / height. The uniforms declared below
 * (`waves`, `softness`) are added to the shader for you.
 */
const WAVY_WIPE = /* glsl */ `
vec4 transition(vec2 uv) {
  float edge = progress * (1.0 + 2.0 * softness + 0.08) - softness - 0.04;
  edge += sin(uv.y * waves + progress * 6.2832) * 0.04;
  float t = smoothstep(edge - softness, edge + softness, uv.x);
  return mix(getToColor(uv), getFromColor(uv), t);
}`;

/** The same with a mistake in it (\`vec5\`): it does not compile, so the fallback plays. */
const BROKEN = /* glsl */ `
vec4 transition(vec2 uv) {
  vec5 oops = getToColor(uv);
  return oops;
}`;

/** A transition written by hand: two shutters close, the swap happens in the dark, they open. */
const shutter =
  (color = 0x0b0d11, seconds = 0.35): Transition =>
  async (ctx: TransitionContext) => {
    const g = new Graphics();
    ctx.overlay.addChild(g);
    const state = { t: 0 };
    const draw = (): void => {
      const h = (ctx.height / 2) * state.t;
      g.clear().rect(0, 0, ctx.width, h).fill(color).rect(0, ctx.height - h, ctx.width, h).fill(color);
    };
    const to = (t: number, ease: string): Promise<void> => new Promise((resolve) => void tweens.to(state, { t, duration: seconds * ctx.speed, ease, onUpdate: draw, onComplete: () => resolve() }));
    await to(1, 'power2.in');
    await ctx.swap(); // the one call a transition must make (the director makes it if you forget)
    await to(0, 'power2.out');
    g.destroy();
  };

/** Art for `cover()`: anything drawn about its origin. Here a 1920×1080 card; in a game, the feature's key art. */
function coverArt(): Container {
  const c = new Container();
  c.addChild(new Graphics().rect(-960, -540, 1920, 1080).fill(0x6c2bd9).rect(-960, -540, 1920, 24).fill(0xffd23f).rect(-960, 516, 1920, 24).fill(0xffd23f));
  c.addChild(label('bigWin', 'Free spins', { fontSize: 200 }));
  return c;
}

const KINDS = ['your GLSL: a wavy wipe', 'your GLSL, with a mistake in it', 'cover(): your art', 'cover(): swipePanel()', 'hand-written: shutter'] as const;

export default story({
  id: 'transitions/your-own',
  order: 2,
  group: 'Transitions',
  title: 'A transition of your own',
  summary: 'Three ways to make one: a GLSL body for shader(), a display object for cover(), or a hand-written function.',
  source: 'packages/core/src/scenes/transitions.ts',
  controls: {
    kind: { type: 'select', value: KINDS[0], options: KINDS, label: 'which' },
    play: { type: 'action', label: 'Play' },
    waves: { type: 'number', value: 12, min: 0, max: 40, step: 1, label: 'GLSL uniform: waves' },
    softness: { type: 'number', value: 0.05, min: 0.005, max: 0.3, step: 0.005, label: 'GLSL uniform: softness' },
    from: { type: 'select', value: 'left', options: ['left', 'right', 'top', 'bottom', 'fade'], label: 'cover: from' },
  },
  docs: `
## What it is

Three ways to make your own, from least code to most control.

### 1. A GLSL body

\`shader()\` takes a preset's name **or your own body**: one GLSL function. The kit supplies the
rest: the two snapshots as textures, \`progress\`, the quad, the fallback.

\`\`\`ts
import { shader } from '@artubeplate/core/scenes';

const wavyWipe = shader(
  {
    glsl: \`
      vec4 transition(vec2 uv) {
        float edge = progress * (1.0 + 2.0 * softness) - softness + sin(uv.y * waves + progress * 6.2832) * 0.04;
        return mix(getToColor(uv), getFromColor(uv), smoothstep(edge - softness, edge + softness, uv.x));
      }\`,
    uniforms: { waves: 12, softness: 0.05 },       // declared for you: float, vec2, vec3 or vec4
  },
  { duration: 0.9, ease: 'power1.inOut' },
);
await director.go('bonus', { transition: wavyWipe });
\`\`\`

In the body: \`progress\` (0 to 1), \`ratio\` (width / height), \`getFromColor(uv)\`,
\`getToColor(uv)\`. Bodies from gl-transitions.com work with little or no change.

### 2. A display object that covers the screen

\`cover()\` sweeps **your art** across the screen, swaps behind it, and sweeps it off. No shader,
any renderer. The art is any container drawn about its origin: key art, a Spine curtain
(\`spineCurtain\`), or the code-drawn \`swipePanel()\` until the art exists.

\`\`\`ts
import { cover, swipePanel } from '@artubeplate/core/scenes';

await director.go('bonus', { transition: cover({ view: () => Sprite.from('bonus-wipe'), size: { width: 1920, height: 1080 }, from: 'left' }) });
await director.go('game', { transition: cover({ view: swipePanel({ color: 0x1b0d2a, accent: 0xffd23f }), from: 'top' }) });
\`\`\`

### 3. A function

A transition is \`(ctx) => Promise<void>\`: animate anything around **one call to
\`ctx.swap()\`**. Draw in \`ctx.overlay\`. \`ctx.snapshot()\` returns the screen as a texture.
Multiply durations by \`ctx.speed\` so turbo shortens them. See \`shutter\` in this story's
source (15 lines).

## What the artist delivers

For \`cover()\`: one piece of art that hides the whole screen, **drawn about its origin**, for a
1920×1080 frame. It is scaled to cover, so it must also work cropped to an upright phone (keep
what matters in the middle third). For a Spine curtain: \`close\` ends with the screen fully
covered, \`open\` starts from that pose and ends with nothing visible.

## Gotchas

- **A body that does not compile falls back** to a crossfade (at most 0.5 s), not an empty
  screen. Pick "with a mistake in it": the log says so and the console has the GLSL error.
  \`shaderCompiles(renderer, transitionFragment(glsl, uniforms))\` checks beforehand.
- Shader transitions need Pixi's **WebGL** renderer. On WebGPU or Canvas the fallback plays.
- \`uv\` starts at the top left here. A gl-transitions body that assumes bottom-left comes out
  upside down: flip \`uv.y\`.
- In a hand-written transition, clean up on every path. Anything left in \`ctx.overlay\` stays
  over the next scene.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = makeDirector(stage);
    const { director } = kit;
    director.add(new PictureScene('a', 'Base game', 200)).add(new PictureScene('b', 'Bonus', 330));
    await director.go('a');

    const make = (): Transition => {
      const v = ctx.values;
      const uniforms = { waves: Number(v.waves), softness: Number(v.softness) };
      switch (v.kind) {
        case KINDS[1]: {
          const ok = shaderCompiles(stage.app.renderer, transitionFragment(BROKEN, {}));
          ctx.log(`shaderCompiles(...) is ${ok}: ${ok ? 'it will play' : 'the fallback (a crossfade) plays instead; the GLSL error is in the console'}`);
          return shader({ glsl: BROKEN });
        }
        case KINDS[2]:
          return cover({ view: coverArt, size: { width: 1920, height: 1080 }, from: v.from as CoverSide });
        case KINDS[3]:
          return cover({ view: swipePanel({ color: 0x1b0d2a, accent: 0xffd23f }), from: v.from as CoverSide });
        case KINDS[4]:
          return shutter();
        default: {
          const ok = shaderCompiles(stage.app.renderer, transitionFragment(WAVY_WIPE, uniforms));
          if (!ok) ctx.log('this renderer cannot run shader transitions (not WebGL): the fallback plays');
          return shader({ glsl: WAVY_WIPE, uniforms }, { duration: 1 });
        }
      }
    };
    const play = async (): Promise<void> => {
      const to = director.current?.id === 'a' ? 'b' : 'a';
      const began = performance.now();
      await director.go(to, { transition: make() });
      ctx.log(`${ctx.values.kind}: director.go('${to}') resolved after ${((performance.now() - began) / 1000).toFixed(2)} s`);
    };
    void play();
    ctx.onControl((name) => {
      if (name === 'play' || name === 'kind') void play();
    });
    return () => kit.destroy();
  },
});
