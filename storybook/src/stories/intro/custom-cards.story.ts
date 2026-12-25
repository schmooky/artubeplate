import { Assets, Graphics, NineSliceSprite, Rectangle, type Container, type Renderer, type Texture } from 'pixi.js';
import { tweens } from '@artubeplate/core/motion';
import { SilkGraphics, vertical } from 'pixi-silk';
import { IntroCard, mixColor, type IntroArea, type IntroCardClass, type IntroLook, type IntroStop } from '@artubeplate/core/scenes';
import { introDemo } from '../../lib/scenes';
import { story } from '../../story';
import { showcaseFont, showcaseSlides } from './art';

/** The frame's alias in Pixi's cache, as a spritesheet frame would be in a game. */
const FRAME = 'story/gilded-frame';
/** The frame texture is 160 × 160, its ornate corners 48 deep: that is the nine-slice. */
const SLICE = 48;

/**
 * The frame an artist would deliver for a nine-slice: a gold band, a dark middle, a gem in each
 * corner. Drawn here once with Graphics into a texture at twice its size; in a game it is a PNG.
 */
function gildedFrame(renderer: Renderer): Texture {
  const s = 160;
  const g = new Graphics();
  g.roundRect(0, 0, s, s, 34).fill(0x7a5418);
  g.roundRect(3, 3, s - 6, s - 6, 31).fill(0xe8b64a);
  g.roundRect(7, 7, s - 14, s - 14, 27).fill(0xb07c22);
  g.roundRect(13, 13, s - 26, s - 26, 22).fill(0x3a2610);
  g.roundRect(16, 16, s - 32, s - 32, 19).fill(0x181020);
  g.roundRect(18, 18, s - 36, s - 36, 17).stroke({ width: 1.5, color: 0xf6d27a, alpha: 0.5 });
  for (const [x, y] of [[24, 24], [s - 24, 24], [24, s - 24], [s - 24, s - 24]] as const) {
    g.poly([x, y - 11, x + 11, y, x, y + 11, x - 11, y]).fill(0xfff1c4).stroke({ width: 2, color: 0x6b4710 });
    g.circle(x, y, 3.5).fill(0xc0392b);
  }
  const texture = renderer.generateTexture({ target: g, frame: new Rectangle(0, 0, s, s), resolution: 2, antialias: true });
  g.destroy();
  return texture;
}

/**
 * A card class with a nine-slice back: one frame texture fits every card size. It changes two
 * things: the back, and where the inside of that back begins (for the light and the name plate).
 * The picture, the caption, the text and the motion are IntroCard's.
 */
class GildedCard extends IntroCard {
  protected override drawBack(): Container {
    const { width, height } = this.size;
    // Drawn at the landscape size and scaled up upright, so the corners grow with the card.
    const k = this.k;
    const frame = new NineSliceSprite({ texture: Assets.get<Texture>(FRAME), leftWidth: SLICE, topHeight: SLICE, rightWidth: SLICE, bottomHeight: SLICE, width: width / k, height: height / k });
    frame.scale.set(k);
    return frame;
  }

  protected override innerBox(): IntroArea & { radius: number } {
    const b = 16 * this.k;
    return { x: b, y: b, width: this.size.width - b * 2, height: this.size.height - b * 2, radius: 19 * this.k };
  }
}

/**
 * A card class drawn with pixi-silk: a ticket with a notch in each side, a gradient body, a lit
 * top edge, a stroke in the accent and a soft shadow, all one SilkGraphics. Behind the picture a
 * dashed silk ring turns while the page waits.
 */
class SilkCard extends IntroCard {
  private ring: SilkGraphics | null = null;

  protected override drawBack(): Container {
    const { width: w, height: h } = this.size;
    const k = this.k;
    const accent = this.ctx.theme.accent;
    const notch = h * 0.47;
    const ticket = (g: SilkGraphics): SilkGraphics =>
      g.boolean(
        'subtract',
        (s) => s.roundRect(0, 0, w, h, 40 * k, 0.6),
        (s) => s.circle(0, notch, 18 * k).circle(w, notch, 18 * k),
      );
    const g = new SilkGraphics({ label: 'silk-ticket' });
    g.save().translateTransform(0, 14 * k);
    ticket(g).fill({ color: 0x000000, alpha: 0.55, blur: 22 * k });
    g.restore();
    ticket(g).fill({ color: accent, alpha: 0.35, blur: 26 * k, blend: 'add' });
    ticket(g)
      .fill({ gradient: vertical([mixColor(accent, 0x150c24, 0.72), 0x0c0814]), innerShadow: [{ color: 0xffffff, alpha: 0.22, y: 3 * k, blur: 4 * k }] })
      .stroke({ width: 3 * k, gradient: vertical([mixColor(accent, 0xffffff, 0.4), accent, mixColor(accent, 0x000000, 0.4)]) });
    return g;
  }

  protected override innerBox(): IntroArea & { radius: number } {
    const b = 3 * this.k;
    return { x: b, y: b, width: this.size.width - b * 2, height: this.size.height - b * 2, radius: 37 * this.k };
  }

  protected override drawLight(box: IntroArea): Container | null {
    const light = super.drawLight(box);
    const ring = (this.ring = new SilkGraphics({ label: 'silk-ring' }));
    const r = Math.min(box.width, box.height) * 0.5;
    ring.circle(0, 0, r).stroke({ width: 3 * this.k, color: this.ctx.theme.accent, alpha: 0.7, dash: [14 * this.k, 10 * this.k], cap: 'round' });
    ring.position.set(box.x + box.width / 2, box.y + box.height / 2);
    light?.addChild(ring);
    return light;
  }

  override idle(): IntroStop | void {
    const stop = super.idle();
    if (!this.ring || this.ctx.reducedMotion) return stop;
    const turn = tweens.to(this.ring, { rotation: `+=${Math.PI * 2}`, duration: 16, ease: 'none', repeat: -1 });
    return () => {
      stop?.();
      turn.kill();
    };
  }
}

const CARDS = ['plate', 'framed', 'glass', 'minimal', 'class: nine-slice texture', 'class: pixi-silk'] as const;

export default story({
  id: 'intro/custom-cards',
  order: 0,
  group: 'Intro',
  title: 'Intro cards: looks and card classes',
  summary: 'The three built-in card looks, and two card classes of your own: a nine-slice texture and a pixi-silk drawing.',
  source: 'packages/core/src/scenes/intro-card.ts',
  controls: {
    card: { type: 'select', value: 'plate', options: CARDS, label: 'card' },
    accent: { type: 'color', value: '#f2c14e', label: 'theme.accent' },
    replay: { type: 'action', label: 'Replay' },
  },
  docs: `
## What it is

Every intro card shows a picture, a caption and a text. **How** comes from one of four
built-in looks, a theme over a look, or your own card class.

| | |
| --- | --- |
| \`theme: 'plate'\` | The default. A dark square rect with a hard stroke, flat type. |
| \`theme: 'framed'\` | A metal frame in the accent, a deep back lit from the top, the picture breaking over the top edge with rays behind, the caption on a name plate. |
| \`theme: 'glass'\` | Frosted glass with a bright rim. |
| \`theme: 'minimal'\` | No frame: picture, caption, a short bar, text. |
| \`cardClass: GildedCard\` | A class with a nine-slice back: one frame texture fits every card. |
| \`cardClass: SilkCard\` | A class drawn with pixi-silk: a notched ticket, a gradient, a glow, a turning ring. |

Numbers in the text (5,000×, ×2, 16) and words between \`**\` use the highlight colour. "Tap to
continue" says "Click" with a mouse.

## How to use it

\`\`\`ts
import { Assets, NineSliceSprite } from 'pixi.js';
import { IntroCard, IntroScene } from '@artubeplate/core/scenes';

class GildedCard extends IntroCard {
  protected override drawBack() {
    const { width, height } = this.size;
    return new NineSliceSprite({ texture: Assets.get('ui/card-frame'), leftWidth: 48, topHeight: 48, rightWidth: 48, bottomHeight: 48, width, height });
  }
  protected override innerBox() {
    return { x: 16, y: 16, width: this.size.width - 32, height: this.size.height - 32, radius: 19 };
  }
}

new IntroScene({ cards, theme: { look: 'framed', accent: 0xf2c14e }, cardClass: GildedCard });
\`\`\`

A pixi-silk back without a class: \`card: { back: silkPainter((g, { width, height }, card) => …) }\`
from \`@artubeplate/core/silk\`. More in [the intro guide](https://artubeplate.schmooky.dev/docs/#intro-screen).

## Gotchas

- The scene owns a card's place, scale, turn and alpha. A class moves what is inside \`face\`.
- \`draw()\` runs once per orientation: a phone turned sideways gets a new card.
- \`idle()\` returns its stop function; the scene calls it when the page leaves.
`,
  async mount(ctx) {
    await showcaseFont;
    const stage = await ctx.pixi();
    const frame = gildedFrame(stage.app.renderer as Renderer);
    Assets.cache.set(FRAME, frame);
    const demo = introDemo(stage, ctx.log);
    const play = (): void => {
      const choice = String(ctx.values.card);
      const accent = Number.parseInt(String(ctx.values.accent).replace('#', ''), 16) || 0xf2c14e;
      const look: IntroLook = choice === 'plate' || choice === 'glass' || choice === 'minimal' ? choice : 'framed';
      const cardClass: IntroCardClass | undefined = choice.includes('nine-slice') ? GildedCard : choice.includes('silk') ? SilkCard : undefined;
      void demo.play({
        cards: showcaseSlides(3),
        title: 'Storybook Slot',
        subtitle: 'How it plays',
        theme: { look, accent, ...(cardClass === SilkCard ? { rays: false } : {}) },
        ...(cardClass ? { cardClass } : {}),
        dontShowAgain: { key: 'storybook.intro.custom-cards' },
      });
      ctx.log(cardClass ? `cardClass: ${cardClass.name}` : `theme: '${look}'`);
    };
    play();
    ctx.onControl(() => play());
    return () => {
      demo.destroy();
      Assets.cache.remove(FRAME);
      frame.destroy(true);
    };
  },
});
