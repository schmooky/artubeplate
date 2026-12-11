import { Container, Graphics, type Text } from 'pixi.js';
import { SceneContainer, dim, morph, popIn, type Fit } from '@artubeplate/core/scenes';
import { label, type BackdropName } from '@artubeplate/core/ui';
import { makeDirector } from '../../lib/scenes';
import { story } from '../../story';

/** A screen with three tiles. Every hook the director calls is logged. */
class Tiles extends SceneContainer {
  private readonly tiles: Container[] = [];
  private readonly caption: Text;

  constructor(
    id: string,
    private readonly color: number,
    private readonly say: (text: string) => void,
  ) {
    super(id);
    for (let i = 0; i < 3; i++) {
      const tile = new Container();
      tile.addChild(new Graphics().roundRect(-170, -200, 340, 400, 30).fill(color).stroke({ color: 0xffffff, alpha: 0.4, width: 4 }));
      const n = label('badge', String(i + 1));
      n.anchor.set(0.5);
      tile.addChild(n);
      this.tiles.push(tile);
    }
    this.caption = label('title', `Scene "${id}"`);
    this.caption.anchor.set(0.5);
    this.addChild(...this.tiles, this.caption);
  }

  // Placed in the 1920×1080 design frame; `fit` maps it to the screen.
  override layout(fit: Fit): void {
    const upright = fit.height > fit.width;
    this.tiles.forEach((tile, i) => {
      const p = upright ? fit.toScreen(960, 300 + i * 270) : fit.toScreen(960 + (i - 1) * 420, 600);
      tile.position.set(p.x, p.y);
      tile.scale.set(fit.scale * (upright ? 0.62 : 1));
    });
    const c = fit.toScreen(960, upright ? 60 : 190);
    this.caption.position.set(c.x, c.y);
    this.caption.scale.set(fit.scale * (upright ? 1.6 : 1));
  }

  enter(data?: unknown): void {
    for (const t of this.tiles) t.alpha = 1;
    this.caption.alpha = 1;
    this.say(`${this.id}.enter(${data === undefined ? '' : JSON.stringify(data)}): before the transition`);
  }
  attached(): void {
    this.say(`${this.id}.attached(): inside the swap`);
  }
  entered(): void {
    this.say(`${this.id}.entered(): the transition is over`);
  }
  leave(): void {
    this.say(`${this.id}.leave()`);
  }
  left(): void {
    this.say(`${this.id}.left(): off screen`);
  }
  // What `morph()` plays: this scene's pieces only. The backdrop is not theirs to move.
  intro(tl: gsap.core.Timeline): void {
    popIn(tl, this.tiles);
    tl.fromTo(this.caption, { alpha: 0 }, { alpha: 1, duration: 0.3 }, 0.2);
  }
  outro(tl: gsap.core.Timeline): void {
    tl.to([...this.tiles, this.caption], { alpha: 0, duration: 0.3, stagger: 0.05 });
  }
}

const LOOKS: BackdropName[] = ['graphite', 'midnight', 'violet', 'emerald', 'crimson'];

export default story({
  id: 'scenes/director',
  order: 1,
  group: 'Scenes',
  title: 'Scenes and the director',
  summary: 'A game is a few screens. The SceneDirector keeps the persistent layers, switches the scenes and runs the transition between them.',
  source: 'packages/core/src/scenes/director.ts',
  controls: {
    go: { type: 'action', label: 'go(other, { transition: morph() })' },
    cut: { type: 'action', label: 'go(other): a cut' },
    data: { type: 'action', label: 'go(other, { data: { spins: 10 } })' },
    theme: { type: 'action', label: 'play(dim(), change the backdrop)' },
    speed: { type: 'number', value: 1, min: 0.1, max: 3, step: 0.1, label: 'speed (1 = normal)' },
  },
  docs: `
## What it is

A **scene** is one screen of the game: the intro, the base game, a bonus arena, a total-win
screen. The **director** owns four layers and decides what is on them:

\`\`\`
director.backdrop     persistent: the background, behind every scene
director.scenes       the current scene's view
director.foreground   persistent: the logo, above every scene
director.overlay      where a transition draws (a veil, a shader quad)
\`\`\`

A scene is any object with an \`id\` and a \`view\`. \`SceneContainer\` is the convenient one: it
*is* a Pixi container, it lays its children out in a 1920×1080 design frame (\`layout(fit)\`), and
it has the hooks below as plain methods. The log shows the order they are called in.

| Hook | When |
| --- | --- |
| \`enter(data)\` | Before the transition starts. Build or refresh here; it is awaited. |
| \`attached()\` / \`detached()\` | Inside the swap (behind the veil, between two snapshots). |
| \`entered()\` | The transition is over; the scene is fully on screen. |
| \`leave()\` / \`left()\` | Before the transition, and after it. Free things in \`left()\`. |
| \`intro(tl)\` / \`outro(tl)\` | For \`morph()\`: animate this scene's own pieces on a GSAP timeline. |
| \`update(deltaMs)\` | Every frame while current. |

## How to use it

\`\`\`ts
import { SceneContainer, SceneDirector, dim, morph, popIn, type Fit } from '@artubeplate/core/scenes';

class Info extends SceneContainer {
  constructor() { super('info'); this.addChild(this.card); }
  layout(fit: Fit) { const p = fit.toScreen(960, 540); this.card.position.set(p.x, p.y); this.card.scale.set(fit.scale); }
  intro(tl: gsap.core.Timeline) { popIn(tl, [this.card]); }
  outro(tl: gsap.core.Timeline) { tl.to(this.card, { alpha: 0, duration: 0.3 }); }
}

const director = new SceneDirector(ctx.app, { speed: () => ctx.turbo.speed });
director.backdrop.addChild(background);
director.foreground.addChild(logo);
director.add(new Info()).add('bonus', () => new BonusArena());   // a factory builds on first use

await director.go('info');
await director.go('bonus', { transition: morph(), data: { spins: 10 } });

// a change inside the current scene, behind a transition
await director.play(dim({ alpha: 0.9, duration: 0.3 }), () => setTheme('free'));
\`\`\`

## Gotchas

- \`go\` and \`play\` are queued: a second call waits for the first. Await them, or a fast player
  stacks transitions.
- \`speed\` is read when each transition starts. Give it the turbo speed and a slam shortens every
  switch with no code in the scenes.
- \`morph()\` moves only what \`outro\` and \`intro\` animate. Leave the backdrop and the logo out
  of them and they stay put: that is the point of it.
- The director resizes the **current** scene. A scene that is entered later gets \`resize\` just
  before its \`enter\`.
- \`director.destroy()\` destroys the scenes' views. A scene with listeners of its own must drop
  them in \`left()\`.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const kit = makeDirector(stage, 'graphite', () => 1 / Math.max(0.1, Number(ctx.values.speed)));
    const { director } = kit;
    director.add(new Tiles('a', 0x1f6feb, ctx.log)).add(new Tiles('b', 0x8957e5, ctx.log));
    // A persistent logo in the foreground: it never moves, whatever the scenes do.
    const logo = label('caption', 'director.foreground: the logo stays');
    logo.anchor.set(0.5, 0);
    director.foreground.addChild(logo);
    const place = (): void => void logo.position.set(stage.width / 2, 10);
    const off = stage.onResize(place);
    place();
    await director.go('a');

    let look = 0;
    const other = (): string => (director.current?.id === 'a' ? 'b' : 'a');
    ctx.onControl((name) => {
      if (name === 'go') void director.go(other(), { transition: morph() });
      if (name === 'cut') void director.go(other());
      if (name === 'data') void director.go(other(), { transition: morph(), data: { spins: 10 } });
      if (name === 'theme') {
        void director.play(dim({ alpha: 1, duration: 0.3, hold: 0.1 }), () => {
          look = (look + 1) % LOOKS.length;
          kit.setBackdrop(LOOKS[look]!);
          ctx.log(`the change ran behind the veil: backdrop "${LOOKS[look]}"`);
        });
      }
    });
    return () => {
      off();
      kit.destroy();
    };
  },
});
