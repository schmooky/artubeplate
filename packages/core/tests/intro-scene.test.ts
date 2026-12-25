// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { clock, tweens, type Timeline, type Tween } from '../src/motion/clock';
import { Assets, Container, Graphics, Texture, type Point } from 'pixi.js';
import { fitDesign } from '../src/scenes/fit';

// The whole IntroScene without a renderer: it is a pixi Container driven by timelines, so it
// is built for real and its timelines are stepped by hand. Only what needs a canvas is stood in
// for: text (measured on one) and the panel's gradient sheen.
vi.mock('../src/ui/components', async (original) => {
  const real = await original<typeof import('../src/ui/components')>();
  const { Container, Graphics, Point } = await import('pixi.js');
  class FakeText extends Container {
    readonly anchor = new Point(0.5, 0.5);
    constructor(
      readonly role: string,
      readonly text: string,
      readonly style: { fontSize?: number; wordWrapWidth?: number },
    ) {
      super();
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

const { IntroScene } = await import('../src/scenes/intro');
type IntroSceneOptions = import('../src/scenes/intro').IntroSceneOptions;
type IntroSlide = import('../src/scenes/intro-card').IntroSlide;
type IntroParts = import('../src/scenes/intro-motion').IntroParts;
type Scene = InstanceType<typeof IntroScene>;

interface Inside {
  timeline: Timeline | null;
  turning: Timeline | null;
  carousel: Tween | null;
  cards: Container[];
  extras: Container[];
  title: Container | null;
  subtitle: Container | null;
  prompt: (Container & { text: string }) | null;
  check: Container | null;
  pager: Graphics | null;
  ready: boolean;
  finished: boolean;
}
const inside = (s: Scene): Inside => s as unknown as Inside;

const slides = (n: number): IntroSlide[] => Array.from({ length: n }, (_, i) => ({ title: `Card ${i + 1}`, text: 'What this feature does, in a sentence or two.', badge: `${i + 1}×` }));

const scenes: Scene[] = [];
/** A scene on a screen of `size`, entered as the director would (resize, then enter). */
async function open(opts: Partial<IntroSceneOptions> = {}, size: [number, number] = [1920, 1080]): Promise<Scene> {
  const scene = new IntroScene({ cards: slides(3), ...opts });
  scenes.push(scene);
  scene.resize(size[0], size[1]);
  await scene.enter();
  return scene;
}

/** Start the entrance and take its timeline off the clock: the test moves the playhead. */
function start(scene: Scene): Timeline {
  scene.entered();
  return inside(scene).timeline!.pause();
}

/** Has the player continued? */
async function continued(scene: Scene): Promise<boolean> {
  let done = false;
  void scene.done.then(() => (done = true));
  await Promise.resolve();
  await Promise.resolve();
  return done;
}

const at = (x: number, y: number) => ({ global: { x, y } }) as never;
const tap = (scene: Scene, x: number, y: number, fromX = x, fromY = y): void => {
  scene.emit('pointerdown', at(fromX, fromY));
  scene.emit('pointertap', at(x, y));
};
const key = (code: string): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { code, cancelable: true });
  window.dispatchEvent(e);
  return e;
};
const xy = (c: Container | Point | null): [number, number] => [c!.x, c!.y];
const reduceMotion = (on: boolean): void => void ((window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: on && q.includes('reduce') }));

afterEach(() => {
  for (const s of scenes.splice(0)) if (!s.destroyed) s.left();
  clock.clear();
  localStorage.clear();
  delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  vi.restoreAllMocks();
});

describe('IntroScene with the options it always had', () => {
  it('puts the classic landscape page where it always was', async () => {
    const strip = new Container({ label: 'strip' });
    const scene = await open({ extras: [strip], title: 'Paws', subtitle: 'A showcase', dontShowAgain: { key: 'k' } });
    const s = inside(scene);
    expect(s.cards.map((c) => [c.x, c.y, c.scale.x, c.rotation, c.alpha, c.visible])).toEqual([
      [420, 625, 1, 0, 1, true],
      [960, 625, 1, 0, 1, true],
      [1500, 625, 1, 0, 1, true],
    ]);
    expect([xy(s.title), xy(s.subtitle), xy(strip), xy(s.prompt), xy(s.check)]).toEqual([
      [960, 150],
      [960, 225],
      [960, 285],
      [960, 975],
      [960, 1035],
    ]);
    expect(s.prompt!.text).toMatch(/^(Click|Tap) to continue$/);
    expect(s.pager?.visible ?? false).toBe(false); // the dots only show on a paged layout
    expect(scene.pageCount).toBe(1);
  });

  it('fits the design frame to the screen', async () => {
    const scene = await open({ dontShowAgain: { key: 'k' } }, [1280, 800]);
    const fit = fitDesign(1280, 800, { width: 1920, height: 1080 });
    const s = inside(scene);
    expect(xy(s.cards[0]!)).toEqual([fit.toScreen(420, 625).x, fit.toScreen(420, 625).y]);
    expect(s.cards[0]!.scale.x).toBeCloseTo(2 / 3, 9);
    // Where the e2e clicks the checkbox: design (960, 1035).
    expect(xy(s.check)).toEqual([640, (800 - 1080 * fit.scale) / 2 + 1035 * fit.scale]);
  });

  it('shows one card at a time in portrait', async () => {
    const scene = await open({ dontShowAgain: { key: 'k' } }, [1080, 1920]);
    const s = inside(scene);
    expect(s.cards.map((c) => [c.x, c.y, c.visible])).toEqual([
      [540, 1010, true],
      [540, 1010, false],
      [540, 1010, false],
    ]);
    expect([xy(s.prompt), xy(s.check)]).toEqual([
      [540, 1650],
      [540, 1745],
    ]);
    expect(scene.pageCount).toBe(3);
  });

  it('keeps the classic beat: cards at 0.15s, extras and logo at 0.85s, the prompt and input at 1.5s', async () => {
    const strip = new Container();
    const logo = new Container();
    logo.visible = false; // as a game hides it until the intro drops it in
    const scene = await open({ extras: [strip], logo });
    const s = inside(scene);
    const tl = start(scene);
    expect(logo.visible).toBe(true);
    tl.time(0.1);
    expect(s.cards.map((c) => c.scale.x)).toEqual([0, 0, 0]);
    expect([strip.alpha, logo.alpha, s.prompt!.alpha]).toEqual([0, 0, 0]);
    tl.time(0.5);
    expect(s.cards[0]!.scale.x).toBeGreaterThan(0.5);
    expect(strip.alpha).toBe(0);
    tl.time(1.46);
    expect([strip.alpha, logo.alpha]).toEqual([1, 1]);
    expect(s.cards.map((c) => [c.scale.x, c.rotation, c.alpha])).toEqual([
      [1, 0, 1],
      [1, 0, 1],
      [1, 0, 1],
    ]);

    // A click before the prompt is up does nothing…
    tl.time(1.49);
    expect(s.prompt!.alpha).toBe(0);
    tap(scene, 640, 400);
    key('Space');
    scene.finish();
    expect(await continued(scene)).toBe(false);
    // …and from the moment it is, a click continues.
    tl.time(1.5);
    expect(s.ready).toBe(true);
    tap(scene, 640, 400);
    expect(await continued(scene)).toBe(true);
  });

  it('continues on Space or Enter once ready, and keeps the key from the HUD either way', async () => {
    const scene = await open();
    const tl = start(scene);
    tl.time(0.5);
    const early = key('Space');
    expect(early.defaultPrevented).toBe(true); // not a spin while the intro is up
    expect(await continued(scene)).toBe(false);
    tl.time(1.5);
    expect(key('KeyA').defaultPrevented).toBe(false);
    key('Enter');
    expect(await continued(scene)).toBe(true);
  });

  it('remembers "Don`t show this again" when the player continues with it ticked', async () => {
    const scene = await open({ dontShowAgain: { key: 'game.intro.hidden' } });
    const tl = start(scene);
    tl.time(1.5);
    expect(IntroScene.dismissed('game.intro.hidden')).toBe(false);
    inside(scene).check!.emit('pointertap', { stopPropagation: () => {} } as never);
    expect(await continued(scene)).toBe(false); // ticking the box is not continuing
    tap(scene, 640, 400);
    expect(await continued(scene)).toBe(true);
    expect(IntroScene.dismissed('game.intro.hidden')).toBe(true);
  });

  it('shows the classic three cards and says so when it is given more', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = await open({ cards: slides(5) });
    expect(inside(scene).cards).toHaveLength(3);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/3 of the 5 cards/);
  });

  it('fades everything it owns on the way out and leaves the logo', async () => {
    const strip = new Container();
    const logo = new Container();
    const scene = await open({ extras: [strip], logo, title: 'Paws', dontShowAgain: { key: 'k' } });
    const s = inside(scene);
    start(scene).progress(1);
    const out = tweens.timeline({ paused: true });
    scene.outro(out);
    expect(out.duration()).toBeCloseTo(0.34, 6);
    out.progress(1);
    for (const c of [...s.cards, strip, s.title!, s.prompt!, s.check!]) expect(c.alpha).toBe(0);
    expect(logo.alpha).toBe(1);
    tap(scene, 640, 400); // leaving: input no longer counts
    expect(await continued(scene)).toBe(false);
  });
});

describe('IntroScene pages', () => {
  it('shows more than three cards once the game picks a layout that holds them', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = await open({ cards: slides(5), layout: 'carousel' });
    const s = inside(scene);
    expect(s.cards).toHaveLength(5);
    expect(scene.pageCount).toBe(5);
    expect(s.cards.map((c) => c.visible)).toEqual([true, false, false, false, false]);
    expect(warn).not.toHaveBeenCalled();

    const grid = await open({ cards: slides(8), layout: { preset: 'grid', columns: 3, rows: 2 }, card: { width: 400, height: 240 } });
    expect(inside(grid).cards).toHaveLength(8);
    expect(grid.pageCount).toBe(2);
    expect(inside(grid).cards.map((c) => c.visible)).toEqual([true, true, true, true, true, true, false, false]);

    const row = await open({ cards: slides(6), layout: 'row' });
    expect(inside(row).cards.every((c) => c.visible)).toBe(true);
    expect(inside(row).cards[0]!.scale.x).toBeLessThan(1); // six in a row are shrunk to fit, not dropped
  });

  it('turns the pages by itself, and around the end', async () => {
    const scene = await open({ cards: slides(4), layout: 'carousel', rotateEvery: 2 }, [1080, 1920]);
    const s = inside(scene);
    const tl = start(scene);
    expect(s.carousel).toBeNull(); // not before the page is up
    tl.time(1.5);
    expect(s.carousel!.delay()).toBe(2);
    for (const expected of [1, 2, 3, 0]) {
      s.carousel!.progress(1);
      expect(scene.page).toBe(expected);
    }
    s.turning!.progress(1);
    expect(s.cards.map((c) => [c.visible, c.alpha, c.x])).toEqual([
      [true, 1, 540],
      [false, 0, 540],
      [false, 0, 540],
      [false, 0, 540],
    ]);
    expect(await continued(scene)).toBe(false);
  });

  it('slides the old page out one way and the new one in from the other', async () => {
    const scene = await open({}, [1080, 1920]);
    const s = inside(scene);
    start(scene).time(1.5);
    scene.turn(1);
    const turning = s.turning!.pause();
    turning.time(0.15);
    expect(s.cards[0]!.x).toBeLessThan(540);
    expect([s.cards[1]!.visible, s.cards[1]!.alpha, s.cards[1]!.x]).toEqual([true, 0, 630]);
    turning.time(0.45);
    expect(s.cards[0]!.visible).toBe(false);
    expect(s.cards[1]!.x).toBeLessThan(630);
    turning.progress(1);
    expect([s.cards[1]!.alpha, s.cards[1]!.x]).toEqual([1, 540]);
    // Back again: the other way round.
    scene.turn(-1);
    expect(scene.page).toBe(0);
    s.turning!.pause().time(0.1);
    expect(s.cards[1]!.x).toBeGreaterThan(540);
    expect(s.cards[0]!.x).toBe(450);
  });

  it('never takes a page turn for "continue": swipe, side tap, arrow key', async () => {
    const scene = await open({ dontShowAgain: { key: 'game.intro.hidden' } }, [1080, 1920]);
    const tl = start(scene);

    // Before the page is up nothing turns it.
    tl.time(1);
    tap(scene, 300, 900, 800, 900);
    key('ArrowRight');
    expect(scene.page).toBe(0);

    tl.time(1.5);
    inside(scene).check!.emit('pointertap', { stopPropagation: () => {} } as never); // ticked: continuing would store it
    tap(scene, 300, 900, 800, 900); // a swipe to the left
    expect(scene.page).toBe(1);
    tap(scene, 1040, 900); // a tap at the right side
    expect(scene.page).toBe(2);
    tap(scene, 40, 900); // a tap at the left side
    expect(scene.page).toBe(1);
    tap(scene, 800, 900, 300, 900); // a swipe to the right
    expect(scene.page).toBe(0);
    expect(key('ArrowRight').defaultPrevented).toBe(true);
    expect(scene.page).toBe(1);
    key('ArrowLeft');
    key('ArrowLeft');
    expect(scene.page).toBe(2); // around the end
    expect(await continued(scene)).toBe(false);
    expect(inside(scene).finished).toBe(false);
    expect(IntroScene.dismissed('game.intro.hidden')).toBe(false);

    // A tap in the middle still continues.
    tap(scene, 540, 900);
    expect(await continued(scene)).toBe(true);
    expect(IntroScene.dismissed('game.intro.hidden')).toBe(true);
    // …and after that nothing turns.
    scene.turn(1);
    expect(scene.page).toBe(2);
  });

  it('gives the player the full time on a page after turning it by hand', async () => {
    const scene = await open({}, [1080, 1920]);
    start(scene).time(1.5);
    const first = inside(scene).carousel!;
    first.pause().time(2);
    scene.turn(1);
    expect(first.isActive()).toBe(false);
    expect(inside(scene).carousel).not.toBe(first);
    expect(inside(scene).carousel!.time()).toBe(0);
  });

  it('can have the swipe, the side taps and the turning by itself switched off', async () => {
    const scene = await open({ carousel: { swipe: false, tapSides: false, keys: false, rotateEvery: false } }, [1080, 1920]);
    start(scene).time(1.5);
    expect(inside(scene).carousel).toBeNull();
    expect(key('ArrowRight').defaultPrevented).toBe(false);
    expect(scene.page).toBe(0);
    tap(scene, 40, 900); // the classic page: a tap anywhere continues
    expect(scene.page).toBe(0);
    expect(await continued(scene)).toBe(true);
  });

  it('draws pager dots when asked, and brings them in with the prompt', async () => {
    const entrance = vi.fn();
    const scene = await open({ carousel: { dots: true }, entrance }, [1080, 1920]);
    const pager = inside(scene).pager!;
    expect(pager.visible).toBe(true);
    expect(xy(pager)).toEqual([540, 1530]);
    start(scene);
    expect((entrance.mock.calls[0]![1] as IntroParts).pager).toBe(pager);
    // One page: no dots, and none handed to the choreography.
    const flat = await open({ carousel: { dots: true }, entrance });
    expect(inside(flat).pager!.visible).toBe(false);
    start(flat);
    expect((entrance.mock.calls[1]![1] as IntroParts).pager).toBeNull();
  });

  it('leaves a page turn alone when the game re-fits the same screen', async () => {
    const scene = await open({}, [1080, 1920]);
    start(scene).time(1.5);
    scene.turn(1);
    const turning = inside(scene).turning!;
    scene.resize(1080, 1920);
    expect(inside(scene).turning).toBe(turning);
    // A real resize ends the turn where it was going and puts the cards in their new places.
    scene.resize(540, 960);
    expect(inside(scene).turning).toBeNull();
    expect(inside(scene).cards.map((c) => [c.visible, c.x, c.scale.x])).toEqual([
      [false, 270, 0.5],
      [true, 270, 0.5],
      [false, 270, 0.5],
    ]);
    expect(inside(scene).cards[1]!.alpha).toBe(1);
  });
});

describe('IntroScene designed by the game', () => {
  it('honours a custom layout, one per orientation', async () => {
    const scene = await open({
      cards: slides(4),
      layout: {
        landscape: (ctx) => ({
          cards: ctx.sizes.map((_, i) => ({ x: 300 + i * 400, y: 400 + i * 60, scale: 0.6, rotation: i * 0.1, alpha: 1 - i * 0.1, zIndex: 4 - i })),
          prompt: { x: 1600, y: 1000 },
        }),
        portrait: { preset: 'column', gap: 10 },
      },
    });
    const s = inside(scene);
    expect(s.cards.map((c) => [c.x, c.y, c.scale.x, c.rotation, c.alpha, c.zIndex])).toEqual([
      [300, 400, 0.6, 0, 1, 4],
      [700, 460, 0.6, 0.1, 0.9, 3],
      [1100, 520, 0.6, 0.2, 0.8, 2],
      [1500, 580, 0.6, 0.30000000000000004, 0.7, 1],
    ]);
    expect(xy(s.prompt)).toEqual([1600, 1000]);
    scene.resize(1080, 1920);
    const tall = inside(scene).cards;
    expect(tall).toHaveLength(4);
    expect(new Set(tall.map((c) => c.x))).toEqual(new Set([540]));
    expect(tall.map((c) => c.y)).toEqual([...tall.map((c) => c.y)].sort((a, b) => a - b));
    expect(tall.every((c) => c.visible)).toBe(true);
  });

  it('gives each card the design the game and the slide ask for', async () => {
    const own = new Container({ label: 'own-back' });
    const painted: number[] = [];
    const scene = await open({
      accent: 0xffd60a,
      card: {
        width: 420,
        height: 500,
        back: (card) => {
          painted.push(card.index, card.width, card.height, card.accent);
          card.graphics.rect(0, 0, card.width, card.height).fill(card.accent);
        },
      },
      cards: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b', card: { back: () => own, accent: 0xff0000 } }, { title: 'C', text: 'c', card: { back: false, landscape: { width: 300 } } }],
    });
    expect(painted).toEqual([0, 420, 500, 0xffd60a]);
    const bodies = inside(scene).cards.map((c) => c.children[0] as Container);
    expect([bodies[0]!.x, bodies[0]!.y]).toEqual([-210, -250]);
    expect(bodies[1]!.children[0]).toBe(own);
    expect(bodies[2]!.x).toBe(-150);
    // The row is laid out for the sizes the cards really have.
    const xs = inside(scene).cards.map((c) => c.x);
    expect(xs[1]! - xs[0]!).toBe(420 + 60);
    expect(xs[2]! - xs[1]!).toBe(210 + 60 + 150);
  });

  it('hands a custom entrance the timeline and the pieces, and is ready when it says', async () => {
    const strip = new Container({ label: 'strip' });
    const logo = new Container({ label: 'logo' });
    const world = new Container();
    world.scale.set(2);
    world.addChild(logo);
    const seen: IntroParts[] = [];
    const scene = await open({
      extras: [strip],
      logo,
      dontShowAgain: { key: 'k' },
      entrance: (tl, parts, ctx) => {
        seen.push(parts);
        tl.from(parts.cards, { y: `+=${ctx.distance(400)}`, alpha: 0, duration: 0.3, stagger: 0.05 }, 0);
        tl.from(parts.logo, { y: `-=${ctx.distance(260, parts.logo)}`, duration: 0.3 }, 0.1);
        tl.fromTo([parts.prompt, parts.checkbox], { alpha: 0 }, { alpha: 1, duration: 0.2 }, 0.5);
        tl.addLabel('ready', 0.5);
      },
    });
    const s = inside(scene);
    const tl = start(scene);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.cards).toEqual(s.cards);
    expect(seen[0]).toMatchObject({ logo, extras: [strip], prompt: s.prompt, checkbox: s.check, title: null, logoHome: null });
    // 400 design units on a 1:1 screen for the cards; 260 of them are 130 in the logo's doubled layer.
    tl.time(0);
    expect(s.cards[0]!.y).toBeCloseTo(625 + 400, 6);
    tl.time(0.1);
    expect(logo.y).toBeCloseTo(-130, 6);
    tl.time(0.49);
    tap(scene, 640, 400);
    expect(await continued(scene)).toBe(false);
    tl.time(0.5);
    tap(scene, 640, 400);
    expect(await continued(scene)).toBe(true);
  });

  it('plays a named entrance and exit per orientation', async () => {
    const exit = vi.fn();
    const scene = await open({ entrance: { landscape: 'deal', portrait: 'rise' }, exit: { landscape: exit } });
    const s = inside(scene);
    const tl = start(scene);
    tl.time(0.15);
    expect(s.cards[0]!.x).toBe(420 + 1920); // dealt in from beyond the right edge
    expect(s.cards[0]!.scale.x).toBe(1);
    tl.time(1.5);
    expect(s.ready).toBe(true);
    expect(s.cards.map((c) => c.x)).toEqual([420, 960, 1500]);
    const out = tweens.timeline({ paused: true });
    scene.outro(out);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit.mock.calls[0]![0]).toBe(out);
    expect((exit.mock.calls[0]![1] as IntroParts).cards).toEqual(s.cards);
  });

  it('moves the logo for the intro when the layout places it, and takes it home on the way out', async () => {
    const logo = new Container({ label: 'logo' });
    const layer = new Container();
    layer.position.set(100, 50);
    layer.scale.set(2);
    layer.addChild(logo);
    logo.position.set(40, 30);
    logo.scale.set(0.8);
    const scene = await open({ logo, layout: { preset: 'row', logo: { x: 960, y: 100, scale: 0.5 } } });
    // Design (960, 100) on a 1:1 screen, in the units of a layer at (100, 50) scaled ×2.
    expect([logo.x, logo.y, logo.scale.x]).toEqual([430, 25, 0.25]);
    const world = logo.toGlobal({ x: 0, y: 0 });
    expect([world.x, world.y]).toEqual([960, 100]);
    start(scene).progress(1);
    const out = tweens.timeline({ paused: true });
    scene.outro(out);
    out.progress(1);
    expect([logo.x, logo.y, logo.scale.x, logo.alpha]).toEqual([40, 30, 0.8, 1]);
  });
});

describe('IntroScene and art that is not there', () => {
  it('opens with badges, emblems and the look when the art and the card texture cannot be loaded', async () => {
    const load = vi.spyOn(Assets, 'load').mockRejectedValue(new Error('404'));
    const scene = await open({
      cards: [{ title: 'Wild', text: 'x', image: 'intro/gone.png' }, { title: 'Free spins', text: 'y', image: 'intro/gone.png' }, { title: 'Max win', text: 'z', badge: '5,000×' }],
      card: { back: { texture: 'intro/card-frame.png', slice: 24 } },
    });
    expect(load.mock.calls.map((c) => c[0])).toEqual(['intro/gone.png', 'intro/card-frame.png']); // each name once
    const s = inside(scene);
    expect(s.cards).toHaveLength(3);
    for (const card of s.cards) {
      const body = card.children[0] as Container;
      expect(body.children[0]!.label).toBe('intro-back-plate');
      expect(body.children.some((c) => c.label === 'intro-emblem' || (c as unknown as { role?: string }).role === 'badge')).toBe(true);
    }
    expect((s.cards[2]!.children[0] as Container).children.some((c) => (c as unknown as { text?: string }).text === '5,000×')).toBe(true);
    // …and the intro works as ever.
    const tl = start(scene);
    tl.time(1.5);
    tap(scene, 640, 400);
    expect(await continued(scene)).toBe(true);
  });

  it('uses what is already in Pixi`s cache without loading it again', async () => {
    const frame = new Texture({ source: Texture.WHITE.source });
    Assets.cache.set('card-frame', frame);
    const load = vi.spyOn(Assets, 'load');
    const scene = await open({ card: { back: { texture: 'card-frame', slice: 8 } } });
    expect(load).not.toHaveBeenCalled();
    const back = (inside(scene).cards[0]!.children[0] as Container).children[0] as Container & { texture: Texture };
    expect(back.texture).toBe(frame);
    Assets.cache.remove('card-frame');
  });

  it('waits for the art before it builds the page', async () => {
    let arrive!: (t: Texture) => void;
    vi.spyOn(Assets, 'load').mockReturnValue(new Promise<Texture>((r) => (arrive = r)) as never);
    const scene = new IntroScene({ cards: [{ title: 'Wild', text: 'x', image: 'intro/wild.png' }] });
    scenes.push(scene);
    scene.resize(1920, 1080);
    expect(inside(scene).cards).toHaveLength(0);
    const entering = scene.enter();
    arrive(Texture.WHITE);
    await entering;
    expect(inside(scene).cards).toHaveLength(1);
  });
});

describe('IntroScene and the screen', () => {
  it('rebuilds for the other orientation and keeps what the game handed in', async () => {
    const mine = new Container({ label: 'my-card' });
    mine.addChild(new Graphics().rect(-200, -250, 400, 500).fill(0xffffff));
    const strip = new Container({ label: 'strip' });
    const scene = await open({ cards: [slides(1)[0]!, mine], extras: [strip] });
    const before = inside(scene).cards;
    expect(before[1]).toBe(mine);
    expect(mine.scale.x).toBeCloseTo(480 / 400, 9); // scaled to the card width
    scene.resize(1080, 1920);
    const after = inside(scene).cards;
    expect(before[0]!.destroyed).toBe(true); // the card the intro drew is drawn again for the new size
    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).toBe(mine);
    expect([mine.destroyed, strip.destroyed]).toEqual([false, false]);
    expect(mine.scale.x).toBeCloseTo(760 / 400, 9);
    expect(xy(strip)).toEqual([540, 430]);
  });

  it('keeps breathing and turning after the phone is turned', async () => {
    const scene = await open();
    start(scene).time(1.5);
    expect(inside(scene).carousel).toBeNull(); // a row has nothing to turn
    scene.resize(1080, 1920);
    expect(inside(scene).carousel).not.toBeNull();
    expect(tweens.getTweensOf(inside(scene).prompt!)).toHaveLength(1); // the new prompt breathes
    expect(scene.page).toBe(0);
  });

  it('keeps a card hidden until its beat when the window is resized during the entrance', async () => {
    const scene = await open();
    const s = inside(scene);
    const tl = start(scene);
    tl.time(0.05);
    scene.resize(1280, 800);
    expect(s.cards.map((c) => c.alpha)).toEqual([0, 0, 0]);
    expect(s.ready).toBe(false); // the same orientation: the entrance plays on, the beat is kept
    tl.time(1.5);
    expect(s.ready).toBe(true);
    expect(s.cards.map((c) => c.alpha)).toEqual([1, 1, 1]);
    // Its tweens were aimed at the old screen; once they have landed the page is where the new one wants it.
    tl.progress(1);
    const fit = fitDesign(1280, 800, { width: 1920, height: 1080 });
    expect(s.cards.map((c) => [c.x, c.y, c.scale.x])).toEqual([420, 960, 1500].map((x) => [fit.toScreen(x, 625).x, fit.toScreen(x, 625).y, fit.scale]));
  });

  it('puts nothing back on the page once it is leaving', async () => {
    const scene = await open();
    start(scene).progress(1);
    const out = tweens.timeline({ paused: true });
    scene.outro(out);
    out.progress(1);
    const before = inside(scene).cards;
    scene.resize(1080, 1920);
    expect(inside(scene).cards).toBe(before);
    expect(before.map((c) => c.alpha)).toEqual([0, 0, 0]);
  });

  it('lands the entrance when the phone is turned in the middle of it', async () => {
    const strip = new Container();
    const scene = await open({ extras: [strip] });
    const tl = start(scene);
    tl.time(0.4);
    scene.resize(1080, 1920);
    const s = inside(scene);
    expect(s.ready).toBe(true);
    expect([strip.alpha, strip.x, strip.y]).toEqual([1, 540, 430]);
    expect([s.cards[0]!.alpha, s.cards[0]!.scale.x, s.cards[0]!.rotation]).toEqual([1, 1, 0]);
  });
});

describe('IntroScene and reduced motion', () => {
  it('fades instead of spinning when the player asked for less motion', async () => {
    reduceMotion(true);
    const strip = new Container();
    const scene = await open({ extras: [strip] });
    const s = inside(scene);
    const tl = start(scene);
    for (const t of [0.01, 0.2, 0.3, 0.6, 0.9, 1.1]) {
      tl.time(t);
      expect(s.cards.map((c) => [c.x, c.y, c.scale.x, c.rotation])).toEqual([
        [420, 625, 1, 0],
        [960, 625, 1, 0],
        [1500, 625, 1, 0],
      ]);
      expect(strip.y).toBe(285);
    }
    tl.time(0.2);
    expect(s.cards[0]!.alpha).toBeGreaterThan(0);
    expect(s.cards[0]!.alpha).toBeLessThan(1);
    // The same beat: input counts from 1.5s.
    tl.time(1.49);
    tap(scene, 640, 400);
    expect(await continued(scene)).toBe(false);
    tl.time(1.5);
    tap(scene, 640, 400);
    expect(await continued(scene)).toBe(true);
  });

  it('cross-fades the pages in place', async () => {
    reduceMotion(true);
    const scene = await open({}, [1080, 1920]);
    const s = inside(scene);
    start(scene).time(1.5);
    scene.turn(1);
    const turning = s.turning!.pause();
    for (const t of [0.05, 0.15, 0.3]) {
      turning.time(t);
      expect([s.cards[0]!.x, s.cards[1]!.x]).toEqual([540, 540]);
    }
  });

  it('replaces a custom choreography too, unless the game opts out', async () => {
    reduceMotion(true);
    const entrance = vi.fn();
    const exit = vi.fn();
    const calm = await open({ entrance, exit });
    start(calm);
    calm.outro(tweens.timeline({ paused: true }));
    expect(entrance).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();

    const full = await open({ entrance, exit, reducedMotion: false });
    start(full);
    full.outro(tweens.timeline({ paused: true }));
    expect(entrance).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);

    // The classic spin, when the game opts out.
    const spun = await open({ reducedMotion: false });
    start(spun).time(0.15);
    expect(inside(spun).cards[0]!.scale.x).toBe(0);
  });

  it('can be forced on by the game', async () => {
    reduceMotion(false);
    const scene = await open({ reducedMotion: true });
    start(scene).time(0.2);
    expect(inside(scene).cards[0]!.scale.x).toBe(1);
  });
});

describe('IntroScene, opt in', () => {
  it('is no screen at all without options, with `false`, or without cards', () => {
    expect(IntroScene.from(undefined)).toBeNull();
    expect(IntroScene.from(null)).toBeNull();
    expect(IntroScene.from(false)).toBeNull();
    expect(IntroScene.from({ cards: [] })).toBeNull();
    const scene = IntroScene.from({ cards: slides(2) });
    expect(scene).toBeInstanceOf(IntroScene);
    scenes.push(scene!);
  });

  it('a scene with no cards goes straight on when it is entered', async () => {
    const scene = await open({ cards: [] });
    scene.entered();
    expect(await continued(scene)).toBe(true);
    expect(inside(scene).timeline).toBeNull();
  });
});

describe('IntroScene and its theme', () => {
  it('draws the plate look by default, and any look by name', async () => {
    const scene = await open();
    expect(scene.theme).toMatchObject({ look: 'plate', accent: 0xdcfa43, radius: 0 });
    const card = inside(scene).cards[0]!;
    expect((card.children[0] as Container).children[0]!.label).toBe('intro-back-plate');
    const framed = await open({ theme: 'framed' });
    expect(framed.theme).toMatchObject({ look: 'framed', accent: 0xf2c14e });
    expect(((inside(framed).cards[0]!.children[0] as Container).children[0]!).label).toBe('intro-back-framed');
    const glass = await open({ theme: 'glass' });
    expect(((inside(glass).cards[0]!.children[0] as Container).children[0]!).label).toBe('intro-back-glass');
    // The scene's old `accent` still colours the look, under the theme's own.
    expect((await open({ accent: 0xff3355 })).theme.accent).toBe(0xff3355);
    expect((await open({ accent: 0xff3355, theme: { accent: 0x33ccff } })).theme.accent).toBe(0x33ccff);
  });

  it('says "Click" with a mouse and "Tap" on a touch screen, in the theme`s words', async () => {
    const pointer = (coarse: boolean): void => void ((window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: q.includes('coarse') ? coarse : q.includes('fine') ? !coarse : false }));
    pointer(false);
    expect(inside(await open()).prompt!.text).toBe('Click to continue');
    pointer(true);
    expect(inside(await open()).prompt!.text).toBe('Tap to continue');
    expect(inside(await open({ theme: { prompt: { tap: 'Toca para seguir' } } })).prompt!.text).toBe('Toca para seguir');
    // One line for every screen, as before.
    expect(inside(await open({ continueLabel: 'Press to play' })).prompt!.text).toBe('Press to play');
  });

  it('pulses the prompt once it is up: its alpha and its size; only the alpha with reduced motion, nothing with `none`', async () => {
    const scene = await open();
    start(scene).progress(1);
    const p = inside(scene).prompt!;
    expect(tweens.getTweensOf(p)).toHaveLength(1);
    expect(tweens.getTweensOf(p.scale)).toHaveLength(1);
    const still = await open({ theme: { prompt: { motion: 'none' } } });
    start(still).progress(1);
    expect(tweens.getTweensOf(inside(still).prompt!)).toHaveLength(0);
    reduceMotion(true);
    const calm = await open();
    start(calm).progress(1);
    expect(tweens.getTweensOf(inside(calm).prompt!)).toHaveLength(1);
    expect(tweens.getTweensOf(inside(calm).prompt!.scale)).toHaveLength(0);
  });

  it('shows pager dots on a phone, and none when the theme says so', async () => {
    const scene = await open({}, [1080, 1920]);
    expect(inside(scene).pager!.visible).toBe(true);
    const off = await open({ theme: { dots: false } }, [1080, 1920]);
    expect(inside(off).pager).toBeNull();
    // The scene's own switch goes over the theme's.
    const on = await open({ theme: { dots: false }, carousel: { dots: true } }, [1080, 1920]);
    expect(inside(on).pager).not.toBeNull();
  });

  it('darkens the backdrop under the page, and lifts it on the way out', async () => {
    const scene = await open();
    const scrim = scene.children[0]!;
    expect(scrim.label).toBe('intro-scrim');
    start(scene).progress(1);
    expect(scrim.alpha).toBe(1);
    const out = tweens.timeline({ paused: true });
    scene.outro(out);
    out.progress(1);
    expect(scrim.alpha).toBe(0);
    const clear = await open({ theme: { scrim: 0 } });
    expect(clear.children.some((c) => c.label === 'intro-scrim')).toBe(false);
  });

  it('takes the game`s logo art in the title area, fitted, and keeps it when the phone is turned', async () => {
    const logo = new Container({ label: 'game-logo' });
    logo.addChild(new Graphics().rect(0, 0, 2200, 380).fill(0xffffff));
    const scene = await open({ title: logo });
    const s = inside(scene);
    expect(s.title).toBe(logo);
    expect(xy(logo)).toEqual([960, 150]);
    expect(logo.scale.x).toBeCloseTo(0.5, 6); // 1100 wide at most
    scene.resize(1080, 1920);
    expect(s.title).toBe(logo);
    expect(logo.destroyed).toBe(false);
  });

  it('draws every card with the game`s class, and calls its beats', async () => {
    const { IntroCard } = await import('../src/scenes/intro-card');
    const calls: string[] = [];
    class Beat extends IntroCard {
      override enter(tl: Timeline, at: number): void {
        calls.push(`enter ${this.ctx.index} ${at > 0}`);
        super.enter(tl, at);
      }
      override idle() {
        calls.push(`idle ${this.ctx.index}`);
        const stop = super.idle();
        return () => {
          calls.push(`stop ${this.ctx.index}`);
          stop?.();
        };
      }
      override exit(): void {
        calls.push(`exit ${this.ctx.index}`);
      }
    }
    const scene = await open({ cardClass: Beat, cards: slides(2) });
    expect(inside(scene).cards.every((c) => c instanceof Beat)).toBe(true);
    start(scene).progress(1);
    scene.outro(tweens.timeline({ paused: true }));
    scene.left();
    expect(calls).toEqual(['enter 0 true', 'enter 1 true', 'idle 0', 'idle 1', 'exit 0', 'exit 1', 'stop 0', 'stop 1']);
  });
});
