// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Container, Graphics, Texture } from 'pixi.js';
import { clock } from '../src/motion/clock';

// The canvas loading screen without a renderer: it is a pixi Container moved by the kit's
// tweener, so it is built for real and the clock is stepped by hand. Only what needs a canvas is
// stood in for: pixi-silk's shapes and its text.
vi.mock('pixi-silk', async () => {
  const { Graphics: G } = await import('pixi.js');
  class SilkGraphics extends G {}
  return { SilkGraphics };
});
vi.mock('pixi-silk/text', async () => {
  const { Container: C, Graphics: G } = await import('pixi.js');
  class SilkText extends C {
    text: string;
    constructor(readonly style: { text?: string; fontSize?: number; wordWrapWidth?: number }) {
      super();
      this.text = String(style.text ?? '');
      this.addChild(new G().rect(0, 0, 100, style.fontSize ?? 20).fill(0xffffff));
    }
  }
  class SilkRichText extends SilkText {
    readonly rich = true;
  }
  return { SilkText, SilkRichText };
});

const { createCanvasLoader, canvasLoaderLayout, flatBar, textureBar, spineBar } = await import('../src/loader');
const { GameLoader } = await import('../src/game/loader');
const { createCopy, setCurrentCopy, ENGLISH } = await import('../src/i18n');
type Options = import('../src/loader').CanvasLoaderOptions;

let release = (): void => {};
beforeAll(() => void (release = clock.drive(null)));
afterAll(() => {
  release();
  setCurrentCopy(ENGLISH);
});
/** Step the clock in frames. */
const run = (seconds: number): void => {
  for (let t = 0; t < seconds * 1000; t += 16) clock.tick(16);
};

function fakeApp(width = 1280, height = 720) {
  const listeners = new Set<() => void>();
  const screen = { width, height };
  return {
    stage: new Container(),
    screen,
    renderer: { on: (_: 'resize', fn: () => void) => listeners.add(fn), off: (_: 'resize', fn: () => void) => listeners.delete(fn) },
    resize(w: number, h: number) {
      screen.width = w;
      screen.height = h;
      listeners.forEach((fn) => fn());
    },
    listeners,
  };
}
const box = (w = 200, h = 200): Container => new Container().addChild(new Graphics().rect(-w / 2, -h / 2, w, h).fill(0xffffff)).parent!;
const make = (o: Partial<Options> = {}, app = fakeApp()) => ({ app, screen: createCanvasLoader({ app, reducedMotion: false, ...o }) });
const texts = (root: Container): string[] => {
  const out: string[] = [];
  const walk = (c: Container): void => {
    if (typeof (c as unknown as { text?: unknown }).text === 'string') out.push((c as unknown as { text: string }).text);
    c.children.forEach((k) => walk(k as Container));
  };
  walk(root);
  return out;
};

describe('the canvas loading screen', () => {
  it('is on the stage from show(), above the game and under the HUD', () => {
    const { app, screen } = make();
    expect(app.stage.children).toHaveLength(0);
    screen.show();
    expect(app.stage.children).toEqual([screen.view]);
    expect(screen.view.zIndex).toBeGreaterThan(0);
    expect(screen.view.zIndex).toBeLessThan(1000);
    screen.remove!();
    expect(app.stage.children).toHaveLength(0);
  });

  it('blurs the backdrop the game owns, where it is, and gives it back as it was', async () => {
    const app = fakeApp();
    const scene = new Container();
    const backdrop = box(1280, 720);
    scene.addChild(backdrop);
    app.stage.addChild(scene);
    const { screen } = make({ backdrop, blur: 20, exitMs: 600 }, app);
    expect(backdrop.filters ?? []).toHaveLength(0);
    screen.show();
    expect(backdrop.parent).toBe(scene);
    const filters = backdrop.filters as unknown as Array<{ strength: number }>;
    expect(filters).toHaveLength(1);
    expect(filters[0]!.strength).toBe(20);
    const left = screen.hide();
    run(0.3);
    expect(filters[0]!.strength).toBeLessThan(20);
    expect(filters[0]!.strength).toBeGreaterThan(0);
    run(0.4);
    await left;
    expect(backdrop.parent).toBe(scene);
    expect(backdrop.destroyed).toBe(false);
    expect(backdrop.filters ?? []).toHaveLength(0);
    expect(screen.view.destroyed).toBe(true);
    expect(app.listeners.size).toBe(0);
  });

  it('a backdrop with no parent goes under the screen and stays after it', async () => {
    const backdrop = box();
    const { app, screen } = make({ backdrop, exitMs: 100 });
    screen.show();
    expect(app.stage.children[0]).toBe(backdrop);
    const left = screen.hide();
    run(0.2);
    await left;
    expect(app.stage.children).toEqual([backdrop]);
  });

  it('the bar runs after the progress and never past it', () => {
    const seen: number[] = [];
    const { screen } = make({ bar: (p) => seen.push(p) });
    screen.show();
    screen.setProgress(0.5);
    run(0.1);
    const mid = seen.at(-1)!;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(0.5);
    run(0.3);
    expect(seen.at(-1)).toBe(0.5);
    screen.setProgress(0.2); // a smaller number does not move it back
    run(0.3);
    expect(seen.at(-1)).toBe(0.5);
    screen.remove!();
  });

  it('the default bar is flat and its fill is the progress', () => {
    const bar = flatBar({ width: 400 });
    const fill = bar.view.children[1]!;
    expect(fill.scale.x).toBe(0);
    bar.update(0.25);
    expect(fill.scale.x).toBe(0.25);
  });

  it('a texture bar reveals its fill from the left edge', () => {
    const bar = textureBar(Texture.WHITE, Texture.WHITE);
    const [, fill, mask] = bar.view.children as Container[];
    expect(fill!.mask).toBe(mask);
    bar.update(0.4);
    expect(mask!.scale.x).toBe(0.4);
  });

  it('a Spine bar holds one animation at the progress, or plays one per step', () => {
    const calls: unknown[] = [];
    const spine = Object.assign(new Container(), {
      play: (name: string, o?: object) => (calls.push(['play', name, o]), { configure: (f: object) => calls.push(['at', f]) }),
      update: (s: number) => calls.push(['update', s]),
      info: { animations: [{ name: 'fill', duration: 2 }] },
    });
    const scrub = spineBar(spine, { animation: 'fill' });
    scrub.update(0);
    scrub.update(0.5);
    expect(calls).toEqual([['play', 'fill', { speed: 0, mix: 0 }], ['at', { trackTime: 0 }], ['update', 0], ['at', { trackTime: 1 }], ['update', 0]]);
    calls.length = 0;
    const stepped = spineBar(spine, { steps: ['a', 'b', 'c'] });
    for (const p of [0, 0.2, 0.5, 0.7, 0.99, 1]) stepped.update(p);
    expect(calls.map((c) => (c as string[])[1])).toEqual(['a', 'b', 'c']);
  });

  it('the mascot hears enter, progress and exit, and a kept one outlives the screen', async () => {
    const log: string[] = [];
    const view = box();
    const { screen } = make({
      mascot: { view, keep: true, onEnter: (v) => log.push(`enter:${v === view}`), onProgress: (p) => log.push(`p:${p.toFixed(1)}`), onExit: () => log.push('exit') },
      exitMs: 100,
    });
    screen.show();
    expect(log[0]).toBe('p:0.0');
    expect(log[1]).toBe('enter:true');
    screen.setProgress(1);
    run(0.3);
    expect(log.at(-1)).toBe('p:1.0');
    const left = screen.hide();
    expect(log.at(-1)).toBe('exit');
    run(0.2);
    await left;
    expect(view.destroyed).toBe(false);
    expect(view.parent).toBeNull();
  });

  it('a Spine mascot plays its enter, loops its idle and plays its exit', () => {
    const calls: string[] = [];
    const view = Object.assign(box(), {
      play: (name: string, o?: { loop?: boolean }) => calls.push(`play:${name}${o?.loop ? ':loop' : ''}`),
      queue: (name: string, o?: { loop?: boolean }) => calls.push(`queue:${name}${o?.loop ? ':loop' : ''}`),
    });
    const { screen } = make({ mascot: { view, animations: { enter: 'in', idle: 'idle', exit: 'out' } } });
    screen.show();
    void screen.hide();
    expect(calls).toEqual(['play:in', 'queue:idle:loop', 'play:out']);
    screen.remove!();
    expect(view.destroyed).toBe(true);
  });

  it('slides: one at a time, the next on the timer and on a press, in the game\'s language', () => {
    setCurrentCopy(createCopy('de', [{ 'load.ways': 'Ways' }], [{ 'load.ways': 'Gewinnwege' }]));
    const { screen } = make({ slides: [{ title: 'load.ways', text: 'Plain words' }, { title: 'Two', text: 'Costs {coin}', inlines: { coin: { object: box(10, 10) } } }, { picture: Texture.WHITE }], slideMs: 2000 });
    screen.show();
    setCurrentCopy(ENGLISH);
    expect(texts(screen.view)).toEqual(['Gewinnwege', 'Plain words', 'Two', 'Costs {coin}']);
    const deck = screen.view.children[1]!.children[0]!;
    const up = (): number[] => deck.children.map((c, i) => (c.visible && c.alpha > 0 ? i : -1)).filter((i) => i >= 0);
    expect(up()).toEqual([0]);
    expect(screen.slide).toBe(0);
    run(2.5);
    expect(screen.slide).toBe(1);
    expect(up()).toEqual([1]);
    screen.view.emit('pointertap', {} as never);
    run(0.5);
    expect(screen.slide).toBe(2);
    screen.next();
    expect(screen.slide).toBe(0);
    screen.remove!();
  });

  it('slideMs false leaves the slides to the player', () => {
    const { screen } = make({ slides: [{ title: 'One' }, { title: 'Two' }], slideMs: false });
    screen.show();
    run(30);
    expect(screen.slide).toBe(0);
    screen.remove!();
  });

  it('the caption follows the progress', () => {
    const { screen } = make({ caption: (p) => `${Math.round(p * 100)}%` });
    screen.show();
    screen.setProgress(1);
    run(0.3);
    expect(texts(screen.view)).toEqual(['100%']);
    screen.remove!();
  });

  it('leaves in order: the parts first, the veil over the whole exit', async () => {
    const { screen } = make({ exitMs: 1000, mascot: box() });
    screen.show();
    const [veil, parts] = screen.view.children as Container[];
    expect(screen.revealAfterMs).toBe(1000);
    const left = screen.hide();
    run(0.7);
    expect(parts!.alpha).toBe(0);
    expect(veil!.alpha).toBeGreaterThan(0);
    run(0.4);
    await left;
    expect(screen.view.destroyed).toBe(true);
  });

  it('with reduced motion the bar jumps and the exit is a short fade', async () => {
    const seen: number[] = [];
    const { screen } = make({ reducedMotion: true, bar: (p) => seen.push(p), exitMs: 5000 });
    screen.show();
    screen.setProgress(0.6);
    expect(seen.at(-1)).toBe(0.6);
    const left = screen.hide();
    run(0.2);
    await left;
    expect(screen.view.destroyed).toBe(true);
  });

  it('lays out again when the canvas changes size, upright and on its side', () => {
    const { app, screen } = make({ mascot: box(), slides: [{ title: 'One' }] });
    screen.show();
    const [mascot, deck] = screen.view.children[1]!.children as Container[];
    expect(mascot!.x).toBeLessThan(640);
    expect(deck!.x).toBeGreaterThan(640);
    app.resize(390, 844);
    expect(mascot!.x).toBe(195);
    expect(deck!.x).toBe(195);
    expect(mascot!.y).toBeLessThan(deck!.y);
    screen.remove!();
  });

  it('a layout of the game\'s own gets the parts and the size', () => {
    const layout = vi.fn(canvasLoaderLayout);
    const { screen } = make({ layout, bar: false });
    screen.show();
    expect(layout).toHaveBeenCalledWith(expect.objectContaining({ bar: null, mascot: null }), { width: 1280, height: 720 });
    screen.remove!();
  });

  it('runs in the chain: the loader shows it, feeds it and leaves through it', async () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const { app, screen } = make({ bar: (p) => seen.push(p), minMs: 0, exitMs: 200 });
    const loader = new GameLoader(null);
    loader.setProgress(0.7);
    loader.add(screen);
    expect(app.stage.children).toContain(screen.view);
    loader.setProgress(0.85);
    run(0.3);
    expect(seen.at(-1)).toBe(0.5);
    let entered = false;
    void loader.done().then(() => (entered = true));
    await vi.advanceTimersByTimeAsync(260);
    expect(entered).toBe(false);
    run(0.3);
    await vi.advanceTimersByTimeAsync(200);
    expect(entered).toBe(true);
    await loader.gone;
    expect(screen.view.destroyed).toBe(true);
    vi.useRealTimers();
  });
});
