import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { gsap } from 'gsap';
import { Container } from 'pixi.js';

// pixi's scene graph runs in Node; pixi-silk's meshes want a canvas. The shaped veils only need
// something to add to the stage, so a Container stands in for the gradient sheet.
vi.mock('pixi-silk', async () => {
  const { Container: C } = await import('pixi.js');
  class SilkGraphics extends C {
    filled: unknown = null;
    rect(): this {
      return this;
    }
    fill(style: unknown): this {
      this.filled = style;
      return this;
    }
  }
  return { SilkGraphics, radial: (stops: unknown, options: unknown) => ({ kind: 'radial', stops, options }) };
});

import { AnnouncerStage, containerAnnouncer, type AnnounceEnd, type Announcement, type AnnouncerStageOptions } from '../src/ui/announce-stage';
import { resolveVeil, type Veil } from '../src/ui/announce-veil';

// GSAP's clock is driven by hand: `run(seconds)` steps it in frames and lets promises settle
// between frames, the way a browser interleaves ticks and microtasks.
let now = 0;
beforeAll(() => {
  gsap.ticker.remove(gsap.updateRoot);
  now = gsap.ticker.time + 100;
  gsap.updateRoot(now);
});
afterAll(() => void gsap.ticker.add(gsap.updateRoot));

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const run = async (seconds: number): Promise<void> => {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i++) {
    now += seconds / frames;
    gsap.updateRoot(now);
    await flush();
  }
};

const viewport = (width = 1920, height = 1080, x = 0, y = 0) => {
  const listeners = new Set<() => void>();
  const v = {
    x,
    y,
    width,
    height,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    resize(w: number, h: number) {
      v.width = w;
      v.height = h;
      for (const fn of [...listeners]) fn();
    },
    listeners,
  };
  return v;
};

const stages: AnnouncerStage[] = [];
function stage(options: AnnouncerStageOptions = {}): { s: AnnouncerStage; veil: Veil; catcher: Container; main: Container; toasts: Container } {
  const s = new AnnouncerStage({ viewport: viewport(), ...options });
  stages.push(s);
  const [veil, catcher, main, toasts] = s.children as [Veil, Container, Container, Container];
  return { s, veil, catcher, main, toasts };
}
afterEach(() => {
  for (const s of stages.splice(0)) if (!s.destroyed) s.destroy();
});

/** An announcer that writes what happens to it into `log`: show 0.5 s, run 1 s, hide 0.25 s. */
function fake(log: string[], over: Partial<Announcement> = {}): Announcement & { view: Container; count: { n: number } } {
  const view = new Container();
  const count = { n: 0 };
  return {
    name: 'fake',
    view,
    count,
    show() {
      log.push('show');
      view.alpha = 0;
      return gsap.timeline({ paused: true }).to(view, { alpha: 1, duration: 0.5, ease: 'none' });
    },
    run(ctx) {
      log.push('run');
      return gsap
        .timeline({ paused: true })
        .call(() => ctx.tier(0, 'BIG'))
        .to(count, { n: 50, duration: 0.5, ease: 'none' })
        .call(() => ctx.tier(1, 'MEGA'))
        .to(count, { n: 100, duration: 0.5, ease: 'none' });
    },
    settle() {
      log.push('settle');
      view.alpha = 1;
      count.n = 100;
    },
    hide() {
      log.push('hide');
      return gsap.to(view, { alpha: 0, duration: 0.25, ease: 'none', paused: true });
    },
    skip(phase) {
      log.push(`skip:${phase}`);
    },
    dispose() {
      log.push('dispose');
    },
    ...over,
  };
}

const settled = async (p: Promise<AnnounceEnd>): Promise<AnnounceEnd | 'pending'> => {
  let value: AnnounceEnd | 'pending' = 'pending';
  void p.then((v) => (value = v));
  await flush();
  return value;
};

describe('AnnouncerStage: show → hold → hide', () => {
  it('runs the phases in order under a veil and resolves when all of it is gone', async () => {
    const log: string[] = [];
    const { s, veil, main } = stage({
      onShow: () => log.push('onShow'),
      onTier: (i, name) => log.push(`onTier:${i}:${name}`),
      onSettled: () => log.push('onSettled'),
      onHide: () => log.push('onHide'),
    });
    const item = fake(log);
    const done = s.announce(item, { veil: true, hold: 1 });
    expect(s.busy).toBe(true);
    expect(veil.visible).toBe(true);
    expect(log).toEqual([]); // the veil comes first
    await run(0.25); // veil in 0.22 s
    expect(veil.alpha).toBe(1);
    expect(log).toEqual(['onShow', 'show']);
    expect(main.children).toHaveLength(1);
    await run(0.55);
    expect(log).toEqual(['onShow', 'show', 'run', 'onTier:0:BIG']);
    await run(1.05);
    expect(log).toEqual(['onShow', 'show', 'run', 'onTier:0:BIG', 'onTier:1:MEGA', 'settle', 'onSettled']);
    await run(0.8); // holding
    expect(await settled(done)).toBe('pending');
    expect(log).not.toContain('hide');
    await run(0.3);
    expect(log.slice(-2)).toEqual(['onHide', 'hide']);
    await run(0.3); // exit
    expect(log.at(-1)).toBe('dispose');
    expect(main.children).toHaveLength(0);
    expect(veil.visible).toBe(true); // still fading out
    expect(await settled(done)).toBe('pending');
    await run(0.35);
    expect(await done).toBe('done');
    expect(veil.visible).toBe(false);
    expect(veil.alpha).toBe(0);
    expect(s.busy).toBe(false);
  });

  it('shows no veil unless asked, and takes the announcer-s own defaults', async () => {
    const { s, veil } = stage();
    const done = s.announce(fake([], { hold: 0.2 }));
    expect(veil.visible).toBe(false);
    await run(0.5 + 1 + 0.2 + 0.25 + 0.1);
    expect(await done).toBe('done');
    const second = s.announce(fake([], { hold: 0.2, veil: { alpha: 0.5 } }));
    expect(veil.visible).toBe(true);
    s.clear();
    expect(await second).toBe('cleared');
    expect(veil.visible).toBe(false);
  });

  it('draws the shaped veils as one gradient sheet', () => {
    const { s, veil } = stage();
    void s.announce(fake([]), { veil: { shape: 'spotlight', color: 0x101020, alpha: 0.8, radius: 0.3 } });
    const sheet = veil.children[0] as Container & { filled?: { kind: string; stops: [number, number, number][]; options: { radius: number; center: [number, number] } } };
    expect(sheet.filled?.kind).toBe('radial');
    expect(sheet.filled?.options.center).toEqual([960, 540]);
    // Lit in the middle (12 % of the dark), full dark at the far stop.
    expect(sheet.filled?.stops[0]?.[2]).toBeCloseTo(0.8 * 0.12, 5);
    expect(sheet.filled?.stops.at(-1)?.[2]).toBe(0.8);
    expect(resolveVeil(true)?.alpha).toBe(0.72);
    expect(resolveVeil(false)).toBeNull();
    expect(resolveVeil({ alpha: 0.4 }, { color: 0x112233 })).toMatchObject({ alpha: 0.4, color: 0x112233, shape: 'flat' });
  });

  it('holds until a tap when asked, whatever tapToSkip says', async () => {
    const log: string[] = [];
    const { s, catcher } = stage({ tapToSkip: false });
    const item = fake(log);
    const done = s.announce(item, { hold: 'tap' });
    expect(catcher.eventMode).toBe('none'); // nothing to tap for yet
    catcher.emit('pointertap', {} as never); // a tap during the entrance is not a skip here
    await run(1.6);
    expect(log).toContain('settle');
    expect(catcher.eventMode).toBe('static');
    await run(30);
    expect(await settled(done)).toBe('pending');
    catcher.emit('pointertap', {} as never);
    await run(0.3);
    expect(await done).toBe('done');
    expect(catcher.eventMode).toBe('none');
  });

  it('holds for as long as the game keeps it open', async () => {
    const log: string[] = [];
    const { s } = stage();
    const banner = s.open(fake(log));
    await run(5);
    expect(log).not.toContain('hide');
    s.skip(); // the game owns this hold: a skip does not end it
    await run(1);
    expect(log).not.toContain('hide');
    banner.close();
    await run(0.3);
    expect(await banner.done).toBe('skipped');
  });

  it('shortens everything by the game-s speed, read once at the start', async () => {
    let speed = 0.5;
    const { s } = stage({ speed: () => speed });
    const done = s.announce(fake([]), { veil: true, hold: 1 });
    speed = 1; // a later change is not picked up
    // veil 0.22 + show 0.5 + run 1 + hold 1 + hide 0.25 + veil out 0.3 = 3.27 s, halved.
    await run(3.27 / 2 - 0.1);
    expect(await settled(done)).toBe('pending');
    await run(0.15);
    expect(await done).toBe('done');
  });
});

describe('AnnouncerStage: skip', () => {
  it('mid-entrance: lands on the end state, announces nothing it jumped over, holds briefly, leaves faster', async () => {
    const log: string[] = [];
    const { s, veil } = stage({ onTier: (i) => log.push(`onTier:${i}`) });
    const item = fake(log);
    const done = s.announce(item, { veil: true, hold: 5 });
    await run(0.4); // veil up, 0.18 s into the entrance
    s.skip();
    await flush();
    expect(log).toEqual(['show', 'skip:show', 'run', 'skip:run', 'settle']);
    expect(item.view.alpha).toBe(1);
    expect(item.count.n).toBe(100);
    await run(0.7); // the 5 s hold became 0.8 s
    expect(log).not.toContain('hide');
    await run(0.15);
    expect(log).toContain('hide');
    await run(0.25 * 0.6 + 0.02); // the exit at 1 / 0.6
    expect(log.at(-1)).toBe('dispose');
    await run(0.3 * 0.6 + 0.02);
    expect(await done).toBe('skipped');
    expect(veil.visible).toBe(false);
  });

  it('while the veil fades in: the veil is up at once and the announcer lands', async () => {
    const log: string[] = [];
    const { s, veil } = stage();
    const done = s.announce(fake(log), { veil: true, hold: 0.5 });
    await run(0.1);
    expect(veil.alpha).toBeLessThan(1);
    s.skip();
    await flush();
    expect(veil.alpha).toBe(1);
    expect(log).toEqual(['show', 'skip:show', 'run', 'skip:run', 'settle']);
    await run(0.5 + 0.25 + 0.3);
    expect(await done).toBe('skipped');
  });

  it('mid-count: the run is jumped, the entrance is not replayed', async () => {
    const log: string[] = [];
    const { s } = stage({ onTier: (i) => log.push(`onTier:${i}`) });
    const item = fake(log);
    const done = s.announce(item, { hold: 2 });
    await run(0.8); // counting in BIG
    expect(log).toEqual(['show', 'run', 'onTier:0']);
    s.skip();
    await flush();
    expect(log).toEqual(['show', 'run', 'onTier:0', 'skip:run', 'settle']); // MEGA stays silent: settle lands it
    expect(item.count.n).toBe(100);
    await run(0.8 + 0.25);
    expect(await done).toBe('skipped');
  });

  it('mid-hold: ends the hold', async () => {
    const log: string[] = [];
    const { s } = stage();
    const done = s.announce(fake(log), { hold: 10 });
    await run(2);
    expect(log.at(-1)).toBe('settle');
    s.skip();
    await flush();
    expect(log.at(-1)).toBe('hide');
    await run(0.2);
    expect(await done).toBe('skipped');
  });

  it('mid-exit: finishes it at once, and a second skip is harmless', async () => {
    const log: string[] = [];
    const { s } = stage();
    const item = fake(log);
    const done = s.announce(item, { hold: 0.1 });
    await run(1.7);
    expect(log.at(-1)).toBe('hide');
    s.skip();
    s.skip();
    expect(await done).toBe('done');
    expect(log.slice(-2)).toEqual(['skip:hide', 'dispose']);
    s.skip(); // nothing on stage
  });

  it('a tap on the stage is a skip; an unskippable announcement ignores both', async () => {
    const log: string[] = [];
    const { s, catcher } = stage();
    const done = s.announce(fake(log), { hold: 3 });
    expect(catcher.eventMode).toBe('static');
    await run(0.2);
    catcher.emit('pointertap', {} as never);
    await flush();
    expect(log).toContain('settle');
    s.clear();
    expect(await done).toBe('cleared');

    const log2: string[] = [];
    const firm = s.announce(fake(log2), { hold: 0.2, skippable: false });
    await run(0.2);
    s.skip();
    catcher.emit('pointertap', {} as never);
    await flush();
    expect(log2).toEqual(['show']);
    await run(0.4 + 1 + 0.2 + 0.3);
    expect(await firm).toBe('done');
  });
});

describe('AnnouncerStage: never leaves a dark screen', () => {
  it('an announcer that throws is taken off, the veil with it', async () => {
    const errors: unknown[] = [];
    const hud = { hide: vi.fn(), show: vi.fn() };
    const { s, veil, main } = stage({ onError: (e) => errors.push(e), hud });
    const log: string[] = [];
    const boom = fake(log, {
      show() {
        throw new Error('boom');
      },
    });
    const done = s.announce(boom, { veil: { hideHud: true } });
    expect(hud.hide).toHaveBeenCalledTimes(1);
    await run(0.25);
    await run(0.15);
    expect(await done).toBe('failed');
    expect(errors).toHaveLength(1);
    expect(log).toEqual(['dispose']);
    expect(main.children).toHaveLength(0);
    expect(veil.visible).toBe(false);
    expect(hud.show).toHaveBeenCalledTimes(1);
    expect(s.busy).toBe(false);
  });

  it('a phase that rejects, a hook that throws and a phase that never ends are all survived', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errors: unknown[] = [];
    const { s, veil } = stage({ onError: (e) => errors.push(e), watchdog: 3, onShow: () => void (undefined as unknown as { x: number }).x });
    const rejecting = s.announce(fake([], { run: () => Promise.reject(new Error('no')) }), { veil: true, hold: 0.1 });
    await run(1.2);
    expect(await rejecting).toBe('failed');
    expect(veil.visible).toBe(false);
    expect(errors).toHaveLength(2); // the hook, then the phase

    const log: string[] = [];
    const stuck = s.announce(fake(log, { show: () => new Promise(() => undefined) }), { hold: 0.1 });
    await run(2.9);
    expect(log).toEqual([]); // still waiting for an entrance that never ends
    await run(0.2); // the watchdog moves on: the rest still plays
    expect(log).toContain('run');
    await run(1 + 0.1 + 0.25 + 0.1);
    expect(await stuck).toBe('done');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('destroy mid-show takes everything off at once and resolves', async () => {
    const hud = { hide: vi.fn(), show: vi.fn() };
    const v = viewport();
    const { s, veil } = stage({ viewport: v, hud });
    const log: string[] = [];
    const first = s.announce(fake(log), { veil: { hideHud: true } });
    const queued = s.announce(fake(log));
    const toast = s.toast(fake(log));
    await run(0.5);
    expect(veil.visible).toBe(true);
    expect(v.listeners.size).toBe(1);
    s.destroy();
    expect(await first).toBe('destroyed');
    expect(await queued).toBe('destroyed');
    expect(await toast).toBe('destroyed');
    expect(log.filter((l) => l === 'dispose')).toHaveLength(3);
    expect(hud.show).toHaveBeenCalledTimes(1);
    expect(v.listeners.size).toBe(0);
    expect(gsap.getTweensOf(veil)).toHaveLength(0);
    await run(1); // nothing left running throws
    expect(await s.announce(fake(log))).toBe('destroyed');
  });

  it('clear() ends what shows and what waits, and the stage works again', async () => {
    const { s, veil } = stage();
    const a = s.announce(fake([]), { veil: true });
    const b = s.announce(fake([]), { veil: true });
    await run(0.6);
    s.clear();
    expect(await a).toBe('cleared');
    expect(await b).toBe('cleared');
    expect(veil.visible).toBe(false);
    const c = s.announce(fake([]), { hold: 0 });
    await run(0.5 + 1 + 0.25 + 0.1);
    expect(await c).toBe('done');
  });
});

describe('AnnouncerStage: re-entrancy', () => {
  it('queue (default): the second waits, and the veil stays up between two that want it', async () => {
    const log: string[] = [];
    const { s, veil } = stage();
    const a = s.announce(fake(log, { name: 'a' }), { veil: true, hold: 0.2, onShow: () => log.push('A') });
    const b = s.announce(fake(log, { name: 'b' }), { veil: true, hold: 0.2, onShow: () => log.push('B') });
    let lowest = 1;
    await run(0.25);
    for (let i = 0; i < 30; i++) {
      await run(0.1);
      if (log.includes('B')) break;
      lowest = Math.min(lowest, veil.alpha);
    }
    expect(await a).toBe('done');
    expect(lowest).toBe(1); // no blink between the two
    expect(log.indexOf('B')).toBeGreaterThan(log.indexOf('dispose'));
    await run(0.5 + 1 + 0.2 + 0.25 + 0.35);
    expect(await b).toBe('done');
    expect(veil.visible).toBe(false);
  });

  it('replace: the first is taken off and resolves, the second shows', async () => {
    const log: string[] = [];
    const { s, main, veil } = stage();
    const a = s.announce(fake(log), { veil: true });
    const waiting = s.announce(fake(log));
    await run(0.6);
    const b = s.announce(fake([]), { when: 'replace', hold: 0.1 });
    expect(await a).toBe('replaced');
    expect(await waiting).toBe('replaced');
    expect(log.filter((l) => l === 'dispose')).toHaveLength(2);
    expect(main.children).toHaveLength(1);
    await run(0.2); // the new one asked for no veil: the old one's goes
    expect(veil.visible).toBe(false);
    await run(0.5 + 1 + 0.1 + 0.25);
    expect(await b).toBe('done');
  });

  it('drop: gives up while something is on', async () => {
    const { s } = stage();
    void s.announce(fake([]));
    expect(await s.announce(fake([]), { when: 'drop' })).toBe('dropped');
    s.clear();
    const free = s.announce(fake([]), { when: 'drop', hold: 0 });
    expect(await settled(free)).toBe('pending');
  });

  it('toasts have their own lane: no veil, no taps, no waiting for the big one', async () => {
    const log: string[] = [];
    const { s, veil, toasts, catcher } = stage({ tapToSkip: false, veil: true });
    const big = s.announce(fake([]), { veil: false, hold: 10 });
    const first = s.toast(fake(log, { name: 'one' }), { hold: 2 });
    await run(0.3);
    expect(toasts.children).toHaveLength(1);
    expect(veil.visible).toBe(false); // the stage's veil is for the main lane
    expect(catcher.eventMode).toBe('none');
    const second = s.toast(fake(log, { name: 'two' }), { hold: 0.2 });
    expect(await first).toBe('replaced');
    expect(toasts.children).toHaveLength(1);
    await run(0.5 + 1 + 0.2 + 0.25 + 0.05);
    expect(await second).toBe('done');
    expect(await settled(big)).toBe('pending');
  });
});

describe('AnnouncerStage: fit and plain containers', () => {
  it('fits the design frame to the viewport in both orientations and follows a resize', async () => {
    const v = viewport(1280, 720, 0, 40);
    const { s, main } = stage({ viewport: v, margin: 0 });
    const seen: string[] = [];
    const item = fake([], {
      size: { width: 1600, height: 400 },
      layout: (ctx) => seen.push(`${ctx.orientation}:${Math.round(ctx.width)}x${Math.round(ctx.height)}`),
    });
    void s.announce(item, { hold: 100, at: { x: 0.5, y: 0.25 } });
    const holder = main.children[0]!;
    expect(holder.scale.x).toBeCloseTo(1280 / 1920, 5);
    expect(holder.position.x).toBe(640);
    expect(holder.position.y).toBe(40 + 720 * 0.25);
    v.resize(540, 960); // portrait: 1080-wide design, but a 1600-wide announcer has to shrink further
    expect(holder.scale.x).toBeCloseTo(540 / 1600, 5);
    expect(seen).toEqual(['landscape:1920x1080', `portrait:1600x${Math.round(960 / (540 / 1600))}`]);
    s.clear();
  });

  it('shows any Container and hands it back as it was found', async () => {
    const home = new Container();
    const art = new Container();
    art.position.set(30, 40);
    art.scale.set(2);
    art.alpha = 0.9;
    home.addChild(art);
    const { s, main } = stage();
    const done = s.announce(art, { hold: 0.3 });
    expect(main.children[0]?.children[0]).toBe(art);
    expect(art.alpha).toBe(0);
    await run(0.5);
    expect(art.alpha).toBeCloseTo(0.9, 5);
    expect(art.scale.x).toBeCloseTo(2, 5);
    await run(0.3 + 0.3);
    expect(await done).toBe('done');
    expect(art.parent).toBe(home);
    expect([art.x, art.y, art.scale.x, art.alpha]).toEqual([30, 40, 2, 0.9]);

    const gone = new Container();
    const once = s.announce(containerAnnouncer(gone, { destroy: true, enter: 'none', exit: 'none' }), { hold: 0 });
    await flush();
    expect(await once).toBe('done');
    expect(gone.destroyed).toBe(true);
  });

  it('keeps the frames coming while something is on stage, and lets go afterwards', async () => {
    let held = 0;
    const { s } = stage({
      awake: () => {
        held++;
        return () => held--;
      },
    });
    const done = s.announce(fake([]), { hold: 0 });
    expect(held).toBe(1);
    await run(0.5 + 1 + 0.25 + 0.05);
    await done;
    expect(held).toBe(0);
  });
});
