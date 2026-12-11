import { Container, Graphics, type Text } from 'pixi.js';
import { gsap } from 'gsap';
import { containerAnnouncer, label, type AnnounceContext, type Announcement, type VeilOptions } from '@artubeplate/core/ui';
import { announceKit, money } from '../../lib/announce';
import { story } from '../../story';

/** Any display object: a plate with two lines, drawn about its origin. A sprite or a Spine works the same. */
function plaque(): Container {
  const c = new Container();
  c.addChild(new Graphics().roundRect(-420, -150, 840, 300, 40).fill({ color: 0x1f6feb }).stroke({ color: 0xffffff, width: 8, alpha: 0.9 }));
  const a = label('bigWin', 'Jackpot', { fontSize: 120 });
  a.y = -30;
  const b = label('heading', 'your own art goes here');
  b.y = 90;
  c.addChild(a, b);
  return c;
}

/**
 * An announcer written by hand: the whole contract in one object. `show` and `run` hand back GSAP
 * timelines (the stage plays them at the round's speed and can jump them to their end);
 * `settle` puts the exact end state on screen whether they played or were skipped.
 */
function coinCount(amount: number, format: (n: number) => string): Announcement {
  const view = new Container();
  const plate = new Graphics().roundRect(-380, -120, 760, 240, 120).fill({ color: 0x0b0d11, alpha: 0.92 }).stroke({ color: 0xffd23f, width: 6 });
  const caption: Text = label('winLabel', 'Coins collected');
  caption.y = -62;
  const value: Text = label('bigWinAmount', format(0));
  value.y = 24;
  view.addChild(plate, caption, value);
  const counter = { v: 0 };
  return {
    name: 'coinCount',
    view,
    size: { width: 800, height: 280 }, // the box the stage keeps on screen
    hold: 1.2,
    veil: true,
    show() {
      return gsap.timeline().fromTo(view.scale, { x: 0.4, y: 0.4 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2)' }).fromTo(view, { alpha: 0 }, { alpha: 1, duration: 0.15 }, 0);
    },
    run(ctx: AnnounceContext) {
      return gsap.to(counter, {
        v: amount,
        duration: 1.6,
        ease: 'power1.out',
        onUpdate: () => void (value.text = format(counter.v)),
        onComplete: () => ctx.cue('counted', amount), // → the stage's onEvent
      });
    },
    settle() {
      value.text = format(amount); // the exact amount, also after a skip
      view.scale.set(1);
      view.alpha = 1;
    },
    hide() {
      return gsap.to(view, { alpha: 0, y: -40, duration: 0.25 });
    },
    dispose() {
      view.destroy({ children: true });
    },
  };
}

const VEILS = ['flat', 'vignette', 'spotlight', 'none'] as const;

export default story({
  id: 'announcers/your-own',
  order: 3,
  group: 'Announcers',
  title: 'Your own announcer, and the veil',
  summary: 'Any display object can be announced; a hand-written announcer is one object with five small methods. Plus the veil’s shapes and the three kinds of hold.',
  source: 'packages/core/src/ui/announce-stage.ts',
  controls: {
    container: { type: 'action', label: 'announce(aContainer)' },
    custom: { type: 'action', label: 'announce(coinCount(…)): hand-written' },
    open: { type: 'action', label: 'open(…): the game times it (closes after 3 s)' },
    skip: { type: 'action', label: 'stage.skip()' },
    veil: { type: 'select', value: 'flat', options: VEILS, label: 'veil.shape' },
    alpha: { type: 'number', value: 0.72, min: 0.2, max: 1, step: 0.02, label: 'veil.alpha' },
    color: { type: 'color', value: '#000000', label: 'veil.color' },
    enter: { type: 'select', value: 'pop', options: ['pop', 'fade', 'rise', 'drop', 'none'], label: 'containerAnnouncer: enter' },
    hold: { type: 'select', value: '1.4 s', options: ['1.4 s', 'until a tap'], label: 'hold' },
  },
  docs: `
## What it is

The presets are one way to fill the announcer stage. The stage also takes:

1. **Any display object.** A sprite of word art, a container you built, a Spine skeleton:
   \`announce(thing)\` pops it in, holds, fades it out and hands it back as it was (parent,
   position, scale, alpha). \`containerAnnouncer(thing, { enter, exit, size })\` picks the moves.
2. **An \`Announcement\` you write.** A plain object: a \`view\` and up to five methods. The story
   has one (\`coinCount\`, about 40 lines): open its source.

| Method | When | Returns |
| --- | --- | --- |
| \`show(ctx)\` | The entrance. | A GSAP animation, a promise, or nothing. |
| \`run(ctx)\` | The main act (a count-up). | The same. |
| \`settle(ctx)\` | **Always**, after show and run, played or skipped. | Put the exact end state on screen. |
| \`hide(ctx)\` | The exit. Default: a short fade. | The same. |
| \`dispose()\` | Off stage for good. | Destroy what you made. |

Hand back **GSAP animations** where you can: the stage plays them at the round's speed and, on
a skip, puts them on their last frame for you. Then \`settle\` is where you write the final
amount, so a skip can never leave "€173.40" on screen for a €250 win.

## The veil

"Just make it dark." One sheet under the announcer dims the game, so the same announcer reads
over any scene. \`veil: true\`, or options:

\`\`\`ts
await announcer.announce(wordArt, {
  veil: { shape: 'spotlight', alpha: 0.8, radius: 0.42, center: { x: 0.5, y: 0.45 }, hideHud: true },
  hold: 'tap',
});
\`\`\`

\`shape\`: \`flat\` (default, black at 0.72), \`vignette\` (darker at the edges), \`spotlight\` (a lit
circle). \`blockInput\` (default true) swallows taps on the game underneath; \`hideHud\` takes the
HUD away while it is up (the stage needs its \`hud: { hide, show }\` hooks for that).

## Three kinds of hold

\`\`\`ts
import { containerAnnouncer, featureTrigger } from '@artubeplate/core/ui';

await announcer.announce(containerAnnouncer(wordArt, { enter: 'drop', size: { width: 900, height: 300 } }), { hold: 2 });      // seconds
await announcer.announce(wordArt, { hold: 'tap' });                 // the player decides
const banner = announcer.open(featureTrigger({ count: 12 }));       // the game decides
await board.playScatterCelebration();
banner.close();
await banner.done;
\`\`\`

## What the artist delivers

For a static announcer: the art **centred on its origin**, on transparency, sized for a
1920×1080 frame (landscape) and readable when the stage scales it into a 1080×1920 one. Say how
big the box that must stay on screen is (\`size\`): the stage fits that, not the art's glow.

## Gotchas

- The stage puts the view under its own layer while it shows. A container you pass is given
  back afterwards unless \`destroy: true\`.
- A promise-returning phase cannot be fast-forwarded by the stage: implement \`skip(phase)\` to
  stop what you started.
- An announcer that throws resolves \`'failed'\` and is logged; the round goes on. Check the
  console when something "does not show".
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = announceKit(stage, ctx.log, { onEvent: (name, data) => ctx.log(`onEvent: ${name} ${JSON.stringify(data)}`) }, 'violet');
    const { announcer } = kit;
    const art = plaque();

    const veil = (): VeilOptions | false => {
      const v = ctx.values;
      if (v.veil === 'none') return false;
      return { shape: v.veil as 'flat', alpha: Number(v.alpha), color: Number.parseInt(String(v.color).replace('#', ''), 16) || 0 };
    };
    const hold = (): number | 'tap' => (ctx.values.hold === 'until a tap' ? 'tap' : 1.4);
    const report = (what: string, began: number) => (end: string) => ctx.log(`${what} resolved '${end}' after ${((performance.now() - began) / 1000).toFixed(2)} s`);

    const run = (name: string): void => {
      const began = performance.now();
      if (name === 'container') {
        void announcer.announce(containerAnnouncer(art, { enter: ctx.values.enter as 'pop', size: { width: 880, height: 320 }, name: 'plaque' }), { veil: veil(), hold: hold() }).then(report('announce(container)', began));
      } else if (name === 'custom') {
        void announcer.announce(coinCount(1250, money), { veil: veil(), hold: hold() }).then(report('announce(coinCount)', began));
      } else if (name === 'open') {
        const banner = announcer.open(containerAnnouncer(art, { name: 'plaque' }), { veil: veil() });
        ctx.log('open(): it stays until close(); a skip does not end it');
        window.setTimeout(() => banner.close(), 3000);
        void banner.done.then(report('open().done', began));
      }
    };
    run('custom');
    ctx.onControl((name) => {
      if (name === 'skip') return announcer.skip();
      if (name === 'container' || name === 'custom' || name === 'open') run(name);
    });
    return () => {
      kit.destroy();
      if (!art.destroyed) art.destroy({ children: true });
    };
  },
});
