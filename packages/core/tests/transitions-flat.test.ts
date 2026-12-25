import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { clock } from '../src/motion/clock';

// pixi-silk wants a document and a canvas. Here a block is a Container that remembers its size,
// and the rich text is a Container with a layout simple enough to check by hand: a character is
// 0.6 em wide, a space 0.3 em, a line 1.2 em tall, an inline a square of its height plus its
// margins, and words wrap at `wordWrapWidth`.
vi.mock('pixi-silk', async () => {
  const { Container: C } = await import('pixi.js');
  class SilkGraphics extends C {
    size = { x: 0, y: 0, width: 0, height: 0 };
    color: unknown;
    rect(x: number, y: number, width: number, height: number): this {
      this.size = { x, y, width, height };
      return this;
    }
    fill(color: unknown): this {
      this.color = color;
      return this;
    }
  }
  return { SilkGraphics };
});
vi.mock('pixi-silk/text', async () => {
  const { Container: C } = await import('pixi.js');
  type Def = { object: InstanceType<typeof C> | (() => InstanceType<typeof C>); height: number; margin: number };
  const TOKEN = /^\{([\w-]+)\}$/;
  class SilkText extends C {
    text = '';
    fontSize = 16;
    letterSpacing = 0;
    wordWrap = false;
    wordWrapWidth = 100;
    boxes: Record<string, Def> = {};
    options: Record<string, unknown>;
    constructor(options: Record<string, unknown> = {}) {
      super();
      this.options = options;
      Object.assign(this, { text: options.text ?? '', fontSize: options.fontSize, letterSpacing: options.letterSpacing ?? 0, wordWrap: options.wordWrap ?? false, wordWrapWidth: options.wordWrapWidth ?? 100 });
    }
    set(o: Record<string, unknown>): this {
      Object.assign(this, o);
      return this;
    }
    get layout(): { width: number; height: number; lines: number } {
      const em = this.fontSize;
      let lines = 0;
      let width = 0;
      for (const paragraph of String(this.text).split('\n')) {
        let line = 0;
        lines++;
        for (const word of paragraph.split(' ').filter(Boolean)) {
          const def = this.boxes[TOKEN.exec(word)?.[1] ?? ''];
          const w = def ? def.height + 2 * def.margin : word.length * (0.6 * em + this.letterSpacing);
          const next = line ? line + 0.3 * em + w : w;
          if (this.wordWrap && line && next > this.wordWrapWidth) {
            lines++;
            line = w;
          } else line = next;
          width = Math.max(width, line);
        }
      }
      return { width, height: lines * 1.2 * em, lines };
    }
  }
  class SilkRichText extends C {
    readonly textObject: SilkText;
    private defs: Record<string, Def> = {};
    private made = new Map<string, InstanceType<typeof C>[]>();
    constructor(options: Record<string, unknown> = {}) {
      super();
      const { inlines = {}, ...rest } = options;
      this.textObject = new SilkText(rest);
      this.addChild(this.textObject);
      this.inlines = inlines as Record<string, Def>;
    }
    get text(): string {
      return this.textObject.text;
    }
    set text(v: string) {
      this.textObject.text = v;
    }
    get inlines(): Record<string, Def> {
      return this.defs;
    }
    set inlines(v: Record<string, Def>) {
      this.defs = v;
      this.textObject.boxes = v;
    }
    /** One object per known token: a factory is called for each, an instance fills the first. */
    sync(): void {
      const seen = new Map<string, number>();
      for (const m of String(this.text).matchAll(/\{([\w-]+)\}/g)) {
        const def = this.defs[m[1]!];
        if (!def) continue;
        const n = seen.get(m[1]!) ?? 0;
        seen.set(m[1]!, n + 1);
        if (typeof def.object !== 'function') {
          if (n === 0 && def.object.parent !== this) this.addChild(def.object);
          continue;
        }
        const list = this.made.get(m[1]!) ?? [];
        this.made.set(m[1]!, list);
        while (list.length <= n) list.push(this.addChild(def.object()));
      }
    }
    get objects(): InstanceType<typeof C>[] {
      return [...this.made.values()].flat();
    }
    override destroy(options?: Parameters<InstanceType<typeof C>['destroy']>[0]): void {
      for (const o of this.objects) o.destroy();
      for (const def of Object.values(this.defs)) if (typeof def.object !== 'function') def.object.parent?.removeChild(def.object);
      super.destroy(options);
    }
  }
  return { SilkRichText, SilkText };
});

import { Container, RendererType, Sprite, Texture, TextureSource } from 'pixi.js';
import {
  TRANSITIONS,
  aperture,
  band,
  bars,
  buildMessage,
  fitMessage,
  grid,
  messageHold,
  messageTokens,
  panelWipe,
  plate,
  seam,
  setReducedMotion,
  shutter,
  transition,
  transitionNames,
  type FlatOptions,
  type Transition,
  type TransitionContext,
} from '../src/scenes';

let release = (): void => {};
beforeAll(() => void (release = clock.drive(null)));
afterAll(() => release());
afterEach(() => {
  setReducedMotion(null);
  vi.restoreAllMocks();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const run = async (seconds: number): Promise<void> => {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i++) {
    clock.tick((seconds / frames) * 1000);
    await flush();
  }
};
/** Step until the transition ends (or `limit` seconds pass); how long it took, to a sixtieth. */
const until = async (p: Promise<void>, limit = 8): Promise<number> => {
  let over = false;
  let failed: unknown = null;
  p.then(
    () => (over = true),
    (e) => {
      over = true;
      failed = e;
    },
  );
  let seconds = 0;
  await flush();
  while (!over && seconds < limit) {
    await run(1 / 60);
    seconds += 1 / 60;
  }
  if (failed) throw failed;
  expect(over, 'the transition ended').toBe(true);
  return seconds;
};

type Fake = TransitionContext & { swaps: number; overlay: Container; content: Container; duringSwap: Array<() => void> };

function context(over: Partial<TransitionContext> = {}, type: number = RendererType.WEBGL): Fake {
  const ctx = {
    app: { renderer: { type } } as unknown as TransitionContext['app'],
    content: new Container(),
    overlay: new Container(),
    width: 800,
    height: 450,
    speed: 1,
    from: { id: 'a', view: new Container() } as unknown as TransitionContext['from'],
    to: { id: 'b', view: new Container() } as unknown as TransitionContext['to'],
    swaps: 0,
    duringSwap: [] as Array<() => void>,
    snapshot(): Texture {
      throw new Error('a flat transition takes no snapshot');
    },
    async swap() {
      ctx.swaps++;
      for (const fn of ctx.duringSwap) fn();
    },
    ...over,
  };
  return ctx as Fake;
}
const clean = (ctx: Fake): void => {
  expect(ctx.swaps).toBe(1);
  expect(ctx.overlay.children).toHaveLength(0);
  expect(ctx.content.visible).toBe(true);
};

/** Every block under `root` as a rectangle on screen. */
function rects(root: Container): Array<{ x: number; y: number; width: number; height: number; color: unknown }> {
  const out: Array<{ x: number; y: number; width: number; height: number; color: unknown }> = [];
  const walk = (c: Container): void => {
    const size = (c as unknown as { size?: { x: number; y: number; width: number; height: number } }).size;
    if (size) {
      const a = c.toGlobal({ x: size.x, y: size.y });
      const b = c.toGlobal({ x: size.x + size.width, y: size.y + size.height });
      out.push({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), color: (c as unknown as { color: unknown }).color });
    }
    for (const child of c.children) walk(child as Container);
  };
  walk(root);
  return out;
}
/** Whether the dark blocks hide every point of a 16 by 16 lattice over the screen. */
function covered(ctx: Fake, colors: unknown[] = [0x0b0d11]): boolean {
  const blocks = rects(ctx.overlay).filter((r) => colors.includes(r.color));
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 16; j++) {
      const x = ((i + 0.5) / 16) * ctx.width;
      const y = ((j + 0.5) / 16) * ctx.height;
      if (!blocks.some((r) => x >= r.x - 0.01 && x <= r.x + r.width + 0.01 && y >= r.y - 0.01 && y <= r.y + r.height + 0.01)) return false;
    }
  }
  return true;
}

const FLAT: Record<string, { make: (o?: FlatOptions) => Transition; seconds: number }> = {
  panelWipe: { make: panelWipe, seconds: 0.48 },
  bars: { make: bars, seconds: 0.6 },
  shutter: { make: shutter, seconds: 0.56 },
  seam: { make: seam, seconds: 0.44 },
  plate: { make: plate, seconds: 0.4 },
  aperture: { make: aperture, seconds: 0.52 },
  grid: { make: grid, seconds: 0.6 },
  band: { make: band, seconds: 0.44 },
};
const NAMES = Object.keys(FLAT);

describe('the registry', () => {
  it('lists the flat transitions, each with a line about it', () => {
    const flat = transitionNames().filter((n) => TRANSITIONS[n].kind === 'flat');
    expect(flat).toEqual(['panelWipe', 'panelDrop', 'bars', 'shutter', 'seam', 'seamHorizontal', 'plate', 'aperture', 'gridRows', 'gridDiagonal', 'gridPoint', 'band']);
    for (const name of flat) expect(TRANSITIONS[name].description.length, name).toBeGreaterThan(20);
  });

  it('passes a message, a duration and a colour on', async () => {
    const ctx = context();
    const colors: unknown[] = [];
    ctx.duringSwap.push(() => colors.push(...rects(ctx.overlay).map((r) => r.color)));
    const seconds = await until(transition('seam', { duration: 0.1, color: 0x222222, message: { text: 'GO', hold: 0.5 } })(ctx));
    expect(seconds).toBeGreaterThan(0.65);
    expect(seconds).toBeLessThan(0.8);
    expect(colors).toContain(0x222222);
    clean(ctx);
  });
});

describe.each(NAMES)('%s', (name) => {
  const { make, seconds } = FLAT[name]!;

  it('closes, swaps behind a covered screen, opens, and leaves nothing', async () => {
    const ctx = context();
    let hidden = false;
    ctx.duringSwap.push(() => (hidden = covered(ctx, name === 'band' ? [0x0b0d11, 0xdcfa43] : [0x0b0d11])));
    const took = await until(make()(ctx));
    expect(hidden, 'covered at the swap').toBe(true);
    expect(took).toBeGreaterThan(seconds - 0.05);
    expect(took).toBeLessThan(seconds + 0.08);
    clean(ctx);
  });

  it('draws plain pixi rectangles on the Canvas renderer', async () => {
    const ctx = context({}, RendererType.CANVAS);
    let silk = -1;
    ctx.duringSwap.push(() => (silk = rects(ctx.overlay).length));
    await until(make()(ctx));
    expect(silk).toBe(0);
    clean(ctx);
  });

  it('follows the speed', async () => {
    const ctx = context({ speed: 0.25 });
    expect(await until(make({ message: { text: 'FREE SPINS', hold: 1 } })(ctx))).toBeLessThan((seconds + 1) * 0.25 + 0.08);
    clean(ctx);
  });

  it('ends at once when its signal aborts, and when the covered screen is tapped', async () => {
    const stop = new AbortController();
    const ctx = context();
    const done = make({ message: { text: 'FREE SPINS', hold: 5 }, signal: stop.signal })(ctx);
    await run(0.1); // mid-close
    expect(ctx.swaps).toBe(0);
    stop.abort();
    expect(await until(done)).toBeLessThan(0.05);
    clean(ctx);

    const tapped = context();
    const held = make({ message: { text: 'FREE SPINS', hold: 5 } })(tapped);
    await run(1);
    expect(tapped.swaps).toBe(1);
    tapped.overlay.children[0]!.emit('pointertap', {} as never);
    expect(await until(held)).toBeLessThan(0.05);
    clean(tapped);

    const deaf = context();
    const kept = make({ message: { text: 'GO', hold: 0.6 }, tapToSkip: false })(deaf);
    await run(0.5);
    deaf.overlay.children[0]!.emit('pointertap', {} as never);
    expect(await until(kept)).toBeGreaterThan(0.2);
    clean(deaf);

    const before = new AbortController();
    before.abort();
    const never = context();
    expect(await until(make({ signal: before.signal })(never))).toBeLessThan(0.05);
    clean(never);
  });

  it('keeps still under reduced motion: a cut, or a plate that holds the message', async () => {
    setReducedMotion(true);
    const ctx = context();
    expect(await until(make()(ctx))).toBeLessThan(0.02);
    clean(ctx);
    const told = context();
    let blocks = 0;
    told.duringSwap.push(() => (blocks = rects(told.overlay).length));
    const took = await until(make({ message: { text: 'FREE SPINS', hold: 0.5 } })(told));
    expect(blocks).toBe(1);
    expect(took).toBeGreaterThan(0.45);
    expect(took).toBeLessThan(0.6);
    clean(told);
  });

  it('starts covered on the very first scene, and frees everything when the swap fails', async () => {
    const first = context({ from: null });
    expect(await until(make()(first))).toBeLessThan(seconds / 2 + 0.1);
    clean(first);
    const broken = context();
    broken.duringSwap.push(() => {
      throw new Error('no scene');
    });
    await expect(until(make({ message: 'FREE SPINS' })(broken))).rejects.toThrow('no scene');
    expect(broken.overlay.children).toHaveLength(0);
  });
});

describe('the options of each', () => {
  it('panelWipe travels the way it is told', async () => {
    for (const direction of ['left', 'right', 'up', 'down'] as const) {
      const ctx = context();
      const done = panelWipe({ direction, edge: 0 })(ctx);
      await run(0.12);
      const [panel] = rects(ctx.overlay);
      if (direction === 'right') expect(panel!.x).toBeLessThan(0);
      if (direction === 'left') expect(panel!.x).toBeGreaterThan(0);
      if (direction === 'down') expect(panel!.y).toBeLessThan(0);
      if (direction === 'up') expect(panel!.y).toBeGreaterThan(0);
      await until(done);
      clean(ctx);
    }
  });

  it('bars and shutter make as many pieces as asked; an edge of 0 draws no accent', async () => {
    for (const [make, pieces] of [[() => bars({ count: 4, edge: 0, from: 'left' }), 4], [() => shutter({ count: 5, edge: 0, from: 'right' }), 5], [() => grid({ cells: 4, order: 'rows' }), 8], [() => seam({ edge: 0, axis: 'horizontal', at: 0.3 }), 2], [() => plate({ frame: false }), 1], [() => aperture({ edge: 0, center: { x: 0.2, y: 0.8 }, openAt: { x: 0.8, y: 0.2 } }), 4]] as const) {
      const ctx = context();
      let seen: ReturnType<typeof rects> = [];
      let hidden = false;
      ctx.duringSwap.push(() => {
        seen = rects(ctx.overlay);
        hidden = covered(ctx);
      });
      await until(make()(ctx));
      expect(seen).toHaveLength(pieces);
      expect(seen.every((r) => r.color === 0x0b0d11)).toBe(true);
      expect(hidden).toBe(true);
      clean(ctx);
    }
  });

  it('grid orders its squares: rows, columns, diagonal, out from a point', async () => {
    for (const order of ['rows', 'columns', 'diagonal', 'point'] as const) {
      const ctx = context();
      const done = grid({ cells: 8, order, origin: { x: 1, y: 1 } })(ctx);
      await run(0.15);
      // Half way through the close: the first square is full, the last has not started.
      const cells = (ctx.overlay.children[0]!.children[1] as Container).children;
      const first = order === 'point' ? cells[cells.length - 1]! : cells[0]!;
      const last = order === 'point' ? cells[0]! : cells[cells.length - 1]!;
      expect(first.scale.x, order).toBeCloseTo(1, 1);
      expect(last.scale.x, order).toBe(0);
      await until(done);
      clean(ctx);
    }
  });

  it('band repeats the message along the band and stops the line when it ends', async () => {
    const ctx = context();
    let text = '';
    let squares = 0;
    ctx.duringSwap.push(() => {
      const find = (c: Container): void => {
        const t = (c as unknown as { textObject?: { text: string } }).textObject;
        if (t) {
          text = t.text;
          squares = (c as unknown as { objects: Container[] }).objects.length;
        }
        for (const child of c.children) find(child as Container);
      };
      find(ctx.overlay);
    });
    const took = await until(band({ message: '{wild} WILDS STAY' })(ctx));
    const repeats = text.split('WILDS STAY').length - 1;
    expect(repeats).toBeGreaterThan(2);
    expect(squares).toBe(repeats); // the square between the repeats; `{wild}` has no object and stays text
    expect(text).toContain('{wild}');
    expect(took).toBeGreaterThan(0.44 + messageHold('{wild} WILDS STAY') - 0.05);
    clean(ctx);
  });
});

describe('a message', () => {
  const find = (ctx: Fake): { textObject: { text: string; fontSize: number; options: Record<string, unknown>; layout: { width: number; height: number } }; objects: Container[]; parent: Container } | null => {
    let out: unknown = null;
    const walk = (c: Container): void => {
      if ((c as unknown as { textObject?: unknown }).textObject) out = c;
      for (const child of c.children) walk(child as Container);
    };
    walk(ctx.overlay);
    return out as never;
  };

  it('is held for as long as it takes to read, and shown only while the screen is covered', async () => {
    expect(messageHold('')).toBe(0);
    expect(messageHold('GO')).toBe(0.7);
    expect(messageHold('3 {scatter} FREE SPINS')).toBeCloseTo(0.5 + 0.045 * 22, 5);
    expect(messageHold({ text: '3 {scatter} FREE SPINS', inlines: { scatter: Texture.EMPTY } })).toBeCloseTo(0.5 + 0.045 * 15, 5);
    expect(messageHold('a very long line of words '.repeat(9))).toBe(2.4);
    expect(messageHold({ text: 'GO', hold: 3 })).toBe(3);
    expect(messageTokens('3 {scatter} and {wild-2} {not this}')).toEqual(['scatter', 'wild-2']);

    const ctx = context();
    const done = seam({ message: 'FREE SPINS' })(ctx);
    await run(0.1);
    expect(find(ctx), 'no text while it closes').toBeNull();
    await run(0.3);
    expect(find(ctx)!.textObject.text).toBe('FREE SPINS');
    expect(covered(ctx)).toBe(true);
    await run(messageHold('FREE SPINS') - 0.15);
    expect(find(ctx), 'gone when it opens').toBeNull();
    await until(done);
    clean(ctx);
    // No message: no hold at all.
    expect(await until(seam()(context()))).toBeLessThan(0.52);
  });

  it('turns its tokens into inline objects: a texture, a factory, the game-s own object', async () => {
    const texture = new Texture({ source: new TextureSource({ width: 8, height: 8 }) });
    let calls = 0;
    const home = new Container();
    const own = new Container();
    own.position.set(12, 34);
    own.scale.set(2);
    home.addChild(new Container(), own, new Container());
    const ctx = context();
    const done = plate({
      message: { text: '{scatter} {scatter} {wild} {own} {missing} WIN', inlines: { scatter: texture, wild: { object: () => (calls++, new Container()), height: 1.5 }, own, unused: () => (calls++, new Container()) }, hold: 0.5 },
    })(ctx);
    await run(0.4);
    const rich = find(ctx)!;
    expect(rich.textObject.text).toBe('{scatter} {scatter} {wild} {own} {missing} WIN'); // an unknown token is left as text
    expect(rich.objects).toHaveLength(3);
    expect(rich.objects.filter((o) => o instanceof Sprite && o.texture === texture)).toHaveLength(2);
    expect(calls).toBe(1);
    expect(own.parent).not.toBe(home);
    const inlines = (rich as unknown as { inlines: Record<string, { height: number; margin: number }> }).inlines;
    expect(Object.keys(inlines).sort()).toEqual(['own', 'scatter', 'wild']);
    expect(inlines.wild!.height).toBeCloseTo(rich.textObject.fontSize * 1.5, 5);
    expect(inlines.scatter!.margin).toBeCloseTo(rich.textObject.fontSize * 0.12, 5);
    await until(done);
    clean(ctx);
    // The game's own object is back where it was; the texture was not destroyed with its sprites.
    expect(own.destroyed).toBe(false);
    expect(home.children.indexOf(own)).toBe(1);
    expect([own.x, own.y, own.scale.x]).toEqual([12, 34, 2]);
    expect(texture.destroyed).toBe(false);
  });

  it('takes the look it is given, and the game-s typography otherwise', () => {
    const plain = buildMessage({ text: 'FREE SPINS' }, { width: 800, height: 450 });
    expect(plain.rich.textObject).toMatchObject({ fontSize: Math.round(450 * 0.11) });
    expect((plain.rich.textObject as unknown as { options: Record<string, unknown> }).options).toMatchObject({ anchor: 0.5, fontWeight: 900, fill: 0xf3f6e8, align: 'center', direction: 'auto', wordWrap: true });
    plain.destroy();
    plain.destroy(); // twice is fine
    const own = buildMessage({ text: 'مرحبا {wild}', fontFamily: 'Bungee', fontWeight: 400, size: 0.2, fill: 0xdcfa43, align: 'right', direction: 'rtl', letterSpacing: 0.1 }, { width: 800, height: 450 });
    expect((own.rich.textObject as unknown as { options: Record<string, unknown> }).options).toMatchObject({ fontFamily: 'Bungee', fontWeight: 400, fontSize: 90, fill: 0xdcfa43, align: 'right', direction: 'rtl', letterSpacing: 9 });
    own.destroy();
  });

  const SCREENS = [
    { name: 'a phone upright', width: 390, height: 844 },
    { name: 'a phone sideways', width: 844, height: 390 },
    { name: 'a desktop', width: 1920, height: 1080 },
  ];
  const TEXTS = ['3 {scatter} FREE SPINS', '{wild} WILDS STAY', 'Donaudampfschifffahrtsgesellschaftskapitän', 'ten more free spins and every wild stays where it landed until the feature ends '.repeat(3), '{scatter} {scatter} {scatter} {scatter} {scatter} {scatter} {scatter} {scatter} {scatter} {scatter} {scatter} {scatter}', 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\nten\neleven\ntwelve'];
  it.each(SCREENS)('fits $name, whatever the text', (screen) => {
    for (const text of TEXTS) {
      const built = buildMessage({ text, inlines: { scatter: () => new Container(), wild: () => new Container() } }, screen);
      expect(built.width, text).toBeLessThanOrEqual(screen.width * 0.86 + 0.5);
      expect(built.height, text).toBeLessThanOrEqual(screen.height * 0.7 + 0.5);
      expect(built.view.scale.x).toBeGreaterThan(0);
      built.destroy();
    }
    // A short line is not touched: full size, no scale.
    const short = buildMessage({ text: 'GO' }, screen);
    expect(short.view.scale.x).toBe(1);
    expect(short.rich.textObject.fontSize).toBe(Math.round(Math.min(screen.width, screen.height) * 0.11));
    short.destroy();
  });

  it('fitMessage shrinks the type while the block is too tall, then scales what is left', () => {
    // 20 characters a line at size 10 in a box 120 wide: the lines get shorter as the size grows.
    const wrapped = (chars: number) => (size: number) => ({ width: 120, height: Math.ceil(chars / Math.max(1, Math.floor(120 / (0.6 * size)))) * 1.2 * size });
    const roomy = fitMessage(wrapped(20), { width: 120, height: 200 }, 20);
    expect(roomy).toEqual({ fontSize: 20, scale: 1 });
    const tight = fitMessage(wrapped(200), { width: 120, height: 100 }, 20);
    expect(tight.fontSize).toBeLessThan(20);
    expect(tight.fontSize).toBeGreaterThanOrEqual(8);
    expect(wrapped(200)(tight.fontSize).height * tight.scale).toBeLessThanOrEqual(100.5);
    // One word wider than the box at any size it may take: the whole block is scaled.
    const word = fitMessage((size) => ({ width: size * 30, height: size }), { width: 100, height: 100 }, 20);
    expect(word.fontSize).toBe(8);
    expect(word.scale).toBeCloseTo(100 / 240, 5);
  });

  it('goes on without a message that cannot be drawn', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = context();
    const took = await until(
      seam({
        message: {
          text: '{bad} FREE SPINS',
          inlines: {
            bad: () => {
              throw new Error('no art');
            },
          },
          hold: 0.3,
        },
      })(ctx),
    );
    expect(warn).toHaveBeenCalledOnce();
    expect(took).toBeLessThan(0.9);
    clean(ctx);
  });
});
