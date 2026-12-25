import { describe, it, expect, vi, afterEach } from 'vitest';
import { Assets, Container, Graphics, NineSliceSprite, Point, Sprite, Texture } from 'pixi.js';

// A card is pixi's scene graph and nothing else, so it is built here without a renderer. Only
// what needs a canvas is stood in for: text (measured on one) and the panel's gradient sheen.
vi.mock('../src/ui/components', async (original) => {
  const real = await original<typeof import('../src/ui/components')>();
  const { Container, Graphics, Point } = await import('pixi.js');
  class FakeText extends Container {
    readonly anchor = new Point(0.5, 0.5);
    constructor(
      readonly role: string,
      readonly text: string,
      readonly style: { fontSize?: number; wordWrapWidth?: number; align?: string; fill?: number },
    ) {
      super();
      // About what the type would take: 0.6 em a letter, wrapped at the wrap width.
      const size = style.fontSize ?? 24;
      const run = text.length * size * 0.6;
      const wrap = style.wordWrapWidth ?? Infinity;
      this.addChild(new Graphics().rect(0, 0, Math.min(run, wrap), Math.ceil(run / wrap) * size * 1.3).fill(0xffffff));
    }
  }
  return {
    ...real,
    label: (role: string, text: string, style = {}) => new FakeText(role, text, style),
    drawPanel: (g: InstanceType<typeof Graphics>, x: number, y: number, w: number, h: number, style: unknown = 'card') => {
      (g as unknown as { panel: unknown }).panel = { x, y, w, h, style };
      return g.rect(x, y, w, h).fill(0x15181e);
    },
  };
});

const { PANEL_STYLES } = await import('../src/ui/components');
const { buildIntroCard, IntroCard, introCardStyle, introCardTextures, loadIntroTexture, paintIntroBack, resolveIntroCard } = await import('../src/scenes/intro-card');
const { resolveIntroTheme } = await import('../src/scenes/intro-theme');
type IntroCardStyle = import('../src/scenes/intro-card').IntroCardStyle;
type IntroSlide = import('../src/scenes/intro-card').IntroSlide;
type IntroCardPaint = import('../src/scenes/intro-card').IntroCardPaint;
type IntroBackCard = import('../src/scenes/intro-card').IntroBackCard;
type IntroCardClass = import('../src/scenes/intro-card').IntroCardClass;

interface Panel {
  x: number;
  y: number;
  w: number;
  h: number;
  style: unknown;
}
interface Fake extends Container {
  role: string;
  text: string;
  style: { fontSize?: number; wordWrapWidth?: number; align?: string; fill?: number };
  anchor: Point;
}
const panelOf = (c: Container | undefined): Panel | undefined => (c as unknown as { panel?: Panel } | undefined)?.panel;
const texts = (body: Container): Fake[] => body.children.filter((c): c is Fake => 'role' in c);

/** A 320×200 texture without a GPU: enough for sizes. */
function texture(width = 320, height = 200): Texture {
  return new Texture({ source: Texture.WHITE.source, orig: { x: 0, y: 0, width, height } as never });
}

const slide: IntroSlide = { title: 'Wild multipliers', text: 'Wilds carry ×2 or ×3 and add up on a line.', badge: '5,000×' };
const none = (): null => null;
// The cards below are built in the `framed` look (it has the most parts: light, plate, frame),
// unless a test asks for another. What the default look draws has its own test.
const FRAMED = resolveIntroTheme('framed');

function build(
  over: { slide?: IntroSlide; card?: IntroCardStyle; orientation?: 'landscape' | 'portrait'; lookup?: (t: string | Texture) => Texture | null; scene?: Parameters<typeof resolveIntroCard>[1]; cardClass?: IntroCardClass; theme?: ReturnType<typeof resolveIntroTheme> } = {},
) {
  const orientation = over.orientation ?? 'landscape';
  const s = over.slide ?? slide;
  const design = resolveIntroCard(orientation, over.scene, over.card ?? s.card, {});
  const card = buildIntroCard({ slide: s, design, orientation, index: 1, count: 3, lookup: over.lookup ?? none, theme: over.theme ?? FRAMED, ...(over.cardClass ? { cardClass: over.cardClass } : {}) });
  const body = card.children[0] as Container;
  return { card, body, design };
}

// Where the default (`framed`) card puts its picture: the middle two thirds of a 480 × 560 card,
// from 7% of its height above the top down to 44% of it.
const PIC = { x: 82, y: -0.07 * 560, width: 316, height: 246 + 0.07 * 560 - 8 };
const PIC_MID = { x: 240, y: PIC.y + PIC.height / 2 };

afterEach(() => vi.restoreAllMocks());

describe('resolveIntroCard', () => {
  it('is the theme`s look when nothing is asked for', () => {
    expect(resolveIntroCard('landscape', undefined, undefined)).toMatchObject({ back: 'look', width: 480, height: 560, padding: 26, accent: 0xffffff, ownAccent: false });
    expect(resolveIntroCard('portrait', undefined, undefined)).toMatchObject({ back: 'look', width: 760, height: 900, padding: 34 });
    // The theme's padding, a third larger upright.
    expect(resolveIntroCard('landscape', undefined, undefined, { padding: 28 }).padding).toBe(28);
    expect(resolveIntroCard('portrait', undefined, undefined, { padding: 28 }).padding).toBe(36);
  });

  it('still reads the old options: a panel style as `card`, and `cardWidth`', () => {
    const d = resolveIntroCard('landscape', { fill: 0x101010, radius: 12 }, undefined, { cardWidth: 520, accent: 0xffd60a });
    expect(d.back).toEqual({ fill: 0x101010, radius: 12 });
    expect(d.width).toBe(520);
    expect(d.accent).toBe(0xffd60a);
    expect(d.ownAccent).toBe(false); // the scene's accent was never the panel's border
    expect(introCardStyle({ fill: 1, width: 500 })).toEqual({ back: { fill: 1 }, width: 500 });
  });

  it('layers the scene`s style, its orientation, the slide`s style and its orientation', () => {
    const scene: IntroCardStyle = { width: 500, padding: 30, image: { fit: 'cover', height: 200 }, title: { align: 'left' }, portrait: { width: 800, image: { height: 400 } } };
    const own: IntroCardStyle = { accent: 0xff0000, image: { frame: false }, title: { style: { fontSize: 40 } }, landscape: { height: 600 } };
    expect(resolveIntroCard('landscape', scene, own)).toMatchObject({
      width: 500,
      height: 600,
      padding: 30,
      image: { fit: 'cover', height: 200, frame: false },
      title: { align: 'left', style: { fontSize: 40 } },
      accent: 0xff0000,
      ownAccent: true,
    });
    expect(resolveIntroCard('portrait', scene, own)).toMatchObject({ width: 800, height: 900, image: { fit: 'cover', height: 400, frame: false } });
    expect(resolveIntroCard('portrait', scene, own)).not.toHaveProperty('landscape');
  });
});

describe('buildIntroCard', () => {
  it('builds the plate look when no theme is given: a flat rect, no light, a square bar under the caption', () => {
    const design = resolveIntroCard('landscape', undefined, undefined, {});
    const card = buildIntroCard({ slide, design, orientation: 'landscape', index: 0, count: 1, lookup: none });
    const body = card.children[0] as Container;
    expect(card.back!.label).toBe('intro-back-plate');
    expect(card.light).toBeNull();
    expect(body.children.some((c) => c.label === 'intro-plate')).toBe(false);
    expect(body.children.some((c) => c.label === 'intro-bar')).toBe(true);
    expect(card.idle()).toBeUndefined(); // nothing moves
    card.destroy({ children: true });
  });

  it('builds the default card: the look, its light, the badge, a caption on its plate, the text, centred on its origin', () => {
    const { card, body } = build();
    expect(card).toBeInstanceOf(IntroCard);
    // Drawn from its top-left corner, hung on its middle: the card spins and scales around its centre.
    expect(card.children).toEqual([body]);
    expect(body).toBe(card.face);
    expect([body.x, body.y]).toEqual([-240, -280]);
    expect(card.size).toEqual({ width: 480, height: 560 });
    expect(card.back!.label).toBe('intro-back-framed');
    expect(body.children[0]).toBe(card.back);
    expect(card.light!.label).toBe('intro-card-light');
    expect(body.children.some((c) => c.label === 'intro-plate')).toBe(true);
    expect(body.children.some((c) => panelOf(c))).toBe(false); // no panel anywhere
    const [badge, title, text] = texts(body);
    expect(badge).toBe(card.picture);
    expect(badge).toMatchObject({ role: 'badge', text: '5,000×', x: PIC_MID.x });
    expect(badge!.y).toBeCloseTo(PIC_MID.y, 6);
    expect(title).toBe(card.title);
    expect(title).toMatchObject({ role: 'heading', text: 'Wild multipliers', x: 240 });
    // Under the picture, on the plate.
    expect(title!.y).toBeCloseTo(PIC.y + PIC.height + 22 + 15, 6);
    expect(title!.style).toMatchObject({ fontSize: 38, wordWrap: true, wordWrapWidth: 428 });
    expect([title!.anchor.x, title!.anchor.y]).toEqual([0.5, 0]);
    expect(text).toBe(card.text);
    expect(text).toMatchObject({ role: 'body', x: 240 });
    expect(text!.y).toBeGreaterThan(title!.y + title!.height);
    expect(text!.y + text!.height).toBeLessThanOrEqual(560 - 26);
    expect(text!.style).toMatchObject({ fontSize: 26, wordWrapWidth: 428 });
  });

  it('picks the numbers out of the text, and words between `**`', () => {
    const text = texts(build().body)[2]!;
    expect(text.text).toBe('Wilds carry <hi>×2</hi> or <hi>×3</hi> and add up on a line.');
    expect((text.style as { tagStyles?: Record<string, unknown> }).tagStyles).toHaveProperty('hi');
    const bold = texts(build({ slide: { title: 'T', text: 'Buy it for **100×** the bet.' } }).body)[1]!;
    // A short last word stays with the one before it
    expect(bold.text).toBe('Buy it for <hi>100×</hi> the\u00a0bet.');
    const plain = texts(build({ slide: { title: 'T', text: 'No numbers here.' } }).body)[1]!;
    expect(plain.text).toBe('No numbers here.');
    expect((plain.style as { tagStyles?: unknown }).tagStyles).toBeUndefined();
  });

  it('builds the portrait card with its own sizes and larger type', () => {
    const { card, body } = build({ orientation: 'portrait' });
    expect(card.size).toEqual({ width: 760, height: 900 });
    expect([body.x, body.y]).toEqual([-380, -450]);
    const [, title, text] = texts(body);
    expect(title!.style.fontSize).toBe(53);
    expect(text!.style.fontSize).toBe(36);
    expect(title!.style.wordWrapWidth).toBe(760 - 34 * 2);
  });

  it('scales a long text down to what is left of the card, never past its foot', () => {
    const { card } = build({ slide: { title: 'T', text: 'word '.repeat(400) } });
    const text = card.text!;
    expect(text.scale.x).toBeLessThan(1);
    expect(text.y + text.height).toBeCloseTo(560 - 26, 6);
  });

  it('shows the art in its box: contained by default, covering and masked on request', () => {
    const art = texture(320, 200);
    const lookup = (t: string | Texture): Texture | null => (t === 'wild.png' ? art : null);
    const contained = build({ slide: { ...slide, image: 'wild.png' }, lookup }).body;
    const sprite = contained.children.find((c): c is Sprite => c instanceof Sprite)!;
    expect(sprite.scale.x).toBeCloseTo(Math.min(PIC.width / 320, PIC.height / 200), 6);
    expect(sprite.x).toBe(PIC_MID.x);
    expect(sprite.y).toBeCloseTo(PIC_MID.y, 6);
    expect(sprite.mask).toBeFalsy();
    expect(texts(contained).map((t) => t.role)).toEqual(['heading', 'body']); // no badge beside art

    // In a recessed frame inside the card, the classic way, kept 12 clear of its edges.
    const inFrame = build({ slide: { ...slide, image: 'wild.png' }, lookup, card: { image: { frame: true } } }).body;
    expect(panelOf(inFrame.children.find((c) => panelOf(c)))).toEqual({ x: 26, y: 26, w: 428, h: 235, style: PANEL_STYLES.inset });
    expect(inFrame.children.find((c): c is Sprite => c instanceof Sprite)!.scale.x).toBeCloseTo(Math.min((428 - 24) / 320, (235 - 24) / 200), 6);

    const covered = build({ slide: { ...slide, image: 'wild.png' }, lookup, card: { image: { fit: 'cover' } } }).body;
    const filling = covered.children.find((c): c is Sprite => c instanceof Sprite)!;
    expect(filling.scale.x).toBeCloseTo(Math.max(PIC.width / 320, PIC.height / 200), 6);
    expect(filling.mask).toBeInstanceOf(Graphics);
    const cutTo = (filling.mask as Graphics).getLocalBounds();
    expect([cutTo.x, cutTo.width]).toEqual([PIC.x, PIC.width]);
    expect(cutTo.y).toBeCloseTo(PIC.y, 6);
    expect(cutTo.height).toBeCloseTo(PIC.height, 6);

    const round = build({ slide: { ...slide, image: 'wild.png' }, lookup, card: { image: { x: 140, y: 40, width: 200, height: 200, mask: 'circle', frame: false, inset: 0 } } }).body;
    expect(round.children.some((c) => panelOf(c)?.w === 200)).toBe(false); // no frame
    const cut = round.children.find((c): c is Sprite => c instanceof Sprite)!;
    expect((cut.mask as Graphics).getLocalBounds()).toMatchObject({ x: 140, y: 40, width: 200, height: 200 });
    const own = new Graphics().rect(0, 0, 10, 10).fill(0xffffff);
    const custom = build({ slide: { ...slide, image: 'wild.png' }, lookup, card: { image: { mask: () => own } } }).body;
    expect(custom.children.find((c): c is Sprite => c instanceof Sprite)!.mask).toBe(own);
  });

  it('falls back to the badge, then to an emblem, when the art could not be loaded', () => {
    const { body } = build({ slide: { title: 'A', text: 'B', image: 'gone.png', badge: '×3' } });
    expect(body.children.some((c) => c instanceof Sprite)).toBe(false);
    expect(texts(body)[0]).toMatchObject({ role: 'badge', text: '×3' });
    const bare = build({ slide: { title: 'A', text: 'B', image: 'gone.png' } });
    expect(bare.card.picture!.label).toBe('intro-emblem');
    expect(texts(bare.body).map((t) => t.role)).toEqual(['heading', 'body']);
  });

  it('places and sets the title and the text as the design says', () => {
    const { body } = build({
      card: { image: { x: 20, y: 20, width: 160, height: 160 }, title: { x: 200, y: 30, width: 250, align: 'left', role: 'title', style: { fontSize: 44, fill: 0xffd60a } }, body: { align: 'right', gap: 30, maxHeight: 60 } },
    });
    const [, title, text] = texts(body);
    expect(title).toMatchObject({ role: 'title', x: 200, y: 30 });
    expect(title!.style).toMatchObject({ fontSize: 44, fill: 0xffd60a, wordWrapWidth: 250, align: 'left' });
    expect(title!.anchor.x).toBe(0);
    expect(text).toMatchObject({ x: 480 - 26, y: title!.y + title!.height + 30 });
    expect(text!.anchor.x).toBe(1);
    expect(text!.height).toBeLessThanOrEqual(60 + 1e-6);
  });
});

describe('card backs', () => {
  const paint = (accent = 0xffffff): IntroBackCard => ({ width: 480, height: 560, orientation: 'landscape', index: 0, count: 3, accent, slide });

  it('draws the built-in panel by name or with changes, and no back at all for `false`', () => {
    expect(panelOf(paintIntroBack('box', paint(), none)!)).toMatchObject({ w: 480, h: 560, style: 'box' });
    expect(panelOf(paintIntroBack({ fill: 0x202020 }, paint(), none)!)).toMatchObject({ style: { fill: 0x202020 } });
    expect(paintIntroBack(false, paint(), none)).toBeNull();
    const bare = build({ card: { back: false } });
    expect(bare.card.back).toBeNull();
    expect(bare.card.light).toBeNull(); // the light belongs to the look
    expect(bare.body.children.some((c) => panelOf(c)?.w === 480)).toBe(false);
    // The classic card is one line away.
    const classic = build({ card: { back: 'card', image: { frame: true } } });
    expect(panelOf(classic.body.children[0])).toEqual({ x: 0, y: 0, w: 480, h: 560, style: 'card' });
  });

  it('draws the theme`s look, in each of the four', () => {
    for (const look of ['plate', 'framed', 'glass', 'minimal'] as const) {
      const back = paintIntroBack('look', { ...paint(), theme: resolveIntroTheme(look) }, none)!;
      expect(back.label).toBe(`intro-back-${look}`);
      expect(back.getLocalBounds().width).toBeGreaterThanOrEqual(480);
    }
  });

  it('a card with an accent of its own wears it on the panel`s border', () => {
    const { body } = build({ card: { back: 'card', accent: 0xff3355 } });
    expect(panelOf(body.children[0])!.style).toMatchObject({ border: 0xff3355, fill: PANEL_STYLES.card.fill });
  });

  it('stretches a texture over the card, or nine-slices it so one texture fits any card', () => {
    const tex = texture(96, 96);
    const lookup = (t: string | Texture): Texture | null => (t === 'card-frame' ? tex : t instanceof Texture ? t : null);
    const whole = paintIntroBack({ texture: 'card-frame' }, paint(), lookup) as Sprite;
    expect(whole).toBeInstanceOf(Sprite);
    expect([whole.width, whole.height]).toEqual([480, 560]);

    const sliced = paintIntroBack({ texture: 'card-frame', slice: 32, outset: { left: 10, right: 10, top: 4, bottom: 24 } }, paint(), lookup) as NineSliceSprite;
    expect(sliced).toBeInstanceOf(NineSliceSprite);
    expect([sliced.leftWidth, sliced.topHeight, sliced.rightWidth, sliced.bottomHeight]).toEqual([32, 32, 32, 32]);
    expect([sliced.x, sliced.y, sliced.width, sliced.height]).toEqual([-10, -4, 500, 588]);

    // Art drawn at twice the size: the corners show at half theirs.
    const fine = paintIntroBack({ texture: tex, slice: { left: 40, right: 40, top: 30, bottom: 30 }, resolution: 2 }, paint(), lookup) as NineSliceSprite;
    expect([fine.leftWidth, fine.topHeight]).toEqual([40, 30]);
    expect(fine.scale.x).toBe(0.5);
    expect([fine.width * fine.scale.x, fine.height * fine.scale.y]).toEqual([480, 560]);
  });

  it('falls back to the look when a texture back is missing, without breaking the card', () => {
    const { body } = build({ card: { back: { texture: 'missing-frame', slice: 24 } } });
    expect(body.children[0]!.label).toBe('intro-back-framed');
    expect(texts(body).map((t) => t.role)).toEqual(['badge', 'heading', 'body']); // the rest of the card is all there
    // …or to whatever the game names instead.
    expect(panelOf(paintIntroBack({ texture: 'missing-frame', fallback: 'box' }, paint(), none)!)).toMatchObject({ style: 'box' });
    expect(paintIntroBack({ texture: 'missing-frame', fallback: false }, paint(), none)).toBeNull();
    const own = new Container();
    expect(paintIntroBack({ texture: 'missing-frame', fallback: () => own }, paint(), none)).toBe(own);
  });

  it('hands a painter the card`s size and accent, and takes what it draws or returns', () => {
    const seen: IntroCardPaint[] = [];
    const drawn = paintIntroBack(
      (card) => {
        seen.push(card);
        card.graphics.roundRect(0, 0, card.width, card.height, 20).fill(card.accent);
      },
      paint(0x33ccff),
      none,
    )!;
    expect(seen[0]).toMatchObject({ width: 480, height: 560, orientation: 'landscape', index: 0, count: 3, accent: 0x33ccff, slide });
    expect(seen[0]!.theme.look).toBe('plate'); // no theme given: the default one
    expect(drawn).toBe(seen[0]!.graphics);
    expect(drawn.getLocalBounds()).toMatchObject({ width: 480, height: 560 });

    const own = new Container({ label: 'silk' });
    expect(paintIntroBack(() => own, paint(), none)).toBe(own);

    // In a card the painter's back comes first, tinted when asked, and per slide when the slide says so.
    const { body } = build({ scene: { back: () => new Container({ label: 'scene-back' }), tint: 0x808080 }, card: { back: () => own } });
    expect(body.children[0]).toBe(own);
    expect(own.tint).toBe(0x808080);
  });

  it('gives the card the look when its painter throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const back = paintIntroBack(
      () => {
        throw new Error('no WebGL2');
      },
      paint(),
      none,
    );
    expect(back!.label).toBe('intro-back-plate');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('card classes', () => {
  it('draws a slide with the class it is given: its own back, the rest the default card`s', () => {
    const own = new Container({ label: 'own-back' });
    class Gilded extends IntroCard {
      protected override drawBack(): Container {
        return own;
      }
    }
    const { card, body } = build({ cardClass: Gilded });
    expect(card).toBeInstanceOf(Gilded);
    expect(card.back).toBe(own);
    expect(body.children[0]).toBe(own);
    expect(card.title).toMatchObject({ role: 'heading', text: 'Wild multipliers' });
    expect(card.text).toMatchObject({ role: 'body' });
    expect(card.picture).toMatchObject({ role: 'badge', text: '5,000×' });
  });

  it('a slide`s own class goes over the scene`s', () => {
    class A extends IntroCard {}
    class B extends IntroCard {}
    expect(build({ cardClass: A }).card).toBeInstanceOf(A);
    expect(build({ cardClass: A, slide: { ...slide, cardClass: B } }).card).toBeInstanceOf(B);
  });

  it('hands the class the slide, its design, the theme, its place among the cards, the picture', () => {
    const art = texture(100, 100);
    let seen: InstanceType<typeof IntroCard>['ctx'] | null = null;
    class Spy extends IntroCard {
      override draw(): void {
        seen = this.ctx;
        super.draw();
      }
    }
    build({ cardClass: Spy, slide: { ...slide, image: 'wild.png' }, lookup: (t) => (t === 'wild.png' ? art : null) });
    expect(seen).toMatchObject({ slide: { title: 'Wild multipliers' }, design: { width: 480, height: 560 }, theme: { look: 'framed' }, orientation: 'landscape', index: 1, count: 3, picture: art, reducedMotion: false });
  });

  it('arrives as it is and stays still unless the theme asks for motion inside the cards', async () => {
    const { tweens } = await import('../src/motion/clock');
    for (const theme of [undefined, FRAMED, resolveIntroTheme('glass'), resolveIntroTheme('minimal')]) {
      const { card } = build(theme ? { theme } : {});
      const tl = tweens.timeline({ paused: true });
      card.enter(tl, 0.4);
      expect(tl.duration()).toBe(0); // nothing of the card's own on the entrance
      expect(card.idle()).toBeUndefined();
      expect(tweens.getTweensOf([card.picture!, card.picture!.scale])).toHaveLength(0);
      tl.kill();
      card.destroy({ children: true });
    }
  });

  it('with `idle` on, moves its insides on the page`s beat, and stops when told', async () => {
    const { tweens } = await import('../src/motion/clock');
    const { card } = build({ theme: resolveIntroTheme({ look: 'framed', idle: true }) });
    const tl = tweens.timeline({ paused: true });
    card.enter(tl, 0.4);
    expect(tl.duration()).toBeGreaterThan(0.4); // the picture pops once the card is in
    const stop = card.idle();
    expect(typeof stop).toBe('function');
    expect(tweens.getTweensOf(card.picture!).length).toBeGreaterThan(0);
    stop!();
    expect(tweens.getTweensOf(card.picture!)).toHaveLength(0);
    tl.kill();
    card.destroy({ children: true });
  });

  it('keeps still for a player who asked for less motion', () => {
    const design = resolveIntroCard('landscape', undefined, undefined);
    const card = buildIntroCard({ slide, design, orientation: 'landscape', index: 0, count: 1, lookup: none, reducedMotion: true });
    expect(card.idle()).toBeUndefined();
    card.destroy({ children: true });
  });
});

describe('card textures', () => {
  it('lists what a card needs loaded: its art and any texture back, in either orientation', () => {
    const scene: IntroCardStyle = { back: { texture: 'frame-wide' }, portrait: { back: { texture: 'frame-tall', slice: 20 } } };
    expect(introCardTextures(scene, { title: 'a', text: 'b', image: 'sym-W' })).toEqual(['sym-W', 'frame-wide', 'frame-tall']);
    expect(introCardTextures(scene, { title: 'a', text: 'b', card: { back: { texture: 'frame-wide' }, landscape: { back: { texture: Texture.WHITE } } } })).toEqual(['frame-wide', 'frame-tall']);
    expect(introCardTextures({ fill: 0x101010 }, { title: 'a', text: 'b' })).toEqual([]);
  });

  it('uses an alias already in Pixi`s cache as it is, and gives null for what cannot be loaded', async () => {
    const tex = texture();
    Assets.cache.set('sym-W', tex);
    const load = vi.spyOn(Assets, 'load');
    expect(await loadIntroTexture('sym-W')).toBe(tex);
    expect(load).not.toHaveBeenCalled();
    Assets.cache.remove('sym-W');

    load.mockRejectedValueOnce(new Error('404'));
    expect(await loadIntroTexture('intro/gone.png')).toBeNull();
    load.mockResolvedValueOnce(tex as never);
    expect(await loadIntroTexture('intro/wild.png')).toBe(tex);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
