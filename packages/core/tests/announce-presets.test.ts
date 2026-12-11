import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { gsap } from 'gsap';
import { Container } from 'pixi.js';

// The presets draw with pixi-silk (meshes and SDF type, which want a canvas). Here its shapes and
// its text are Containers that remember what was asked of them: enough to run every timeline and
// read every label in Node.
vi.mock('pixi-silk', async () => {
  const { Container: C } = await import('pixi.js');
  class SilkGraphics extends C {
    shapes: string[] = [];
  }
  for (const shape of ['rect', 'roundRect', 'pill', 'circle', 'ellipse', 'sector', 'star', 'poly', 'fill', 'stroke'] as const) {
    (SilkGraphics.prototype as unknown as Record<string, unknown>)[shape] = function (this: SilkGraphics) {
      this.shapes.push(shape);
      return this;
    };
  }
  (SilkGraphics.prototype as unknown as Record<string, unknown>).clear = function (this: SilkGraphics) {
    this.shapes.length = 0;
    return this;
  };
  const gradient = (kind: string) => (stops: unknown, options?: unknown) => ({ kind, stops, options });
  return { SilkGraphics, radial: gradient('radial'), vertical: gradient('vertical'), linear: gradient('linear') };
});
vi.mock('pixi-silk/text', async () => {
  const { Container: C } = await import('pixi.js');
  class SilkText extends C {
    text: string | number;
    fill: unknown;
    outline: unknown;
    shadow: unknown;
    options: Record<string, unknown>;
    anchor = { x: 0.5, y: 0.5, set(x: number, y = x) { this.x = x; this.y = y; } }; // prettier-ignore
    constructor(options: Record<string, unknown> = {}) {
      super();
      this.options = options;
      this.text = (options.text as string) ?? '';
      this.fill = options.fill;
    }
  }
  return { SilkText };
});

import { AnnouncerStage, type AnnounceEnd, type Announcement, type AnnouncerStageOptions } from '../src/ui/announce-stage';
import { tierPlan } from '../src/ui/announce-tiers';
import { DEFAULT_WIN_TIERS, type WinTier } from '../src/ui/announcer';
import { ANNOUNCERS, ANNOUNCER_THEMES, announcerTheme, featureTrigger, maxWin, minimalWin, multiplierUp, neonWin, retrigger, tierLook, tieredBigWin, toast, totalWin } from '../src/ui/announcers';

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
/** Step until the promise settles (or `limit` seconds pass); how long it took. */
const until = async (p: Promise<AnnounceEnd>, limit = 30): Promise<{ end: AnnounceEnd | 'pending'; seconds: number }> => {
  let end: AnnounceEnd | 'pending' = 'pending';
  void p.then((v) => (end = v));
  let seconds = 0;
  await flush();
  while (end === 'pending' && seconds < limit) {
    await run(0.05);
    seconds += 0.05;
  }
  return { end, seconds };
};

const stages: AnnouncerStage[] = [];
function stage(options: AnnouncerStageOptions = {}): AnnouncerStage {
  const s = new AnnouncerStage({ viewport: { x: 0, y: 0, width: 1920, height: 1080 }, ...options });
  stages.push(s);
  return s;
}
afterEach(() => {
  for (const s of stages.splice(0)) if (!s.destroyed) s.destroy();
});

const format = (n: number): string => n.toFixed(2);
/** Every text an announcer shows, in drawing order. */
const texts = (view: Container): string[] => {
  const out: string[] = [];
  const walk = (c: Container): void => {
    const t = (c as unknown as { text?: unknown }).text;
    if (typeof t === 'string' && t && c.visible) out.push(t);
    for (const child of c.children) walk(child as Container);
  };
  walk(view);
  return out;
};
/** Tweens still alive on the root: an announcer that left must leave none of its loops behind. */
const alive = (): number => gsap.globalTimeline.getChildren(true, true, true).filter((a) => a.isActive() || a.repeat() === -1).length;

describe('tierPlan', () => {
  it('picks the tier by the win in × bet', () => {
    const top = (x: number): number => tierPlan(x * 2, x, DEFAULT_WIN_TIERS).top;
    expect([14.99, 15, 49.9, 50, 199.9, 200, 5000].map(top)).toEqual([-1, 0, 0, 1, 1, 2, 2]);
    const own: WinTier[] = [
      { at: 10, title: 'Nice' },
      { at: 100, title: 'Huge' },
      { at: 1000, title: 'Legendary' },
      { at: 5000, title: 'Max' },
    ];
    expect([9, 10, 999, 1000, 5000].map((x) => tierPlan(x, x, own).top)).toEqual([-1, 0, 1, 2, 3]);
  });

  it('counts through the tiers in money, each leg faster, and ends on the exact amount', () => {
    // 120× at a bet of 2.5: BIG until 50 × 2.5 = 125, then MEGA up to the amount.
    const plan = tierPlan(300, 120, DEFAULT_WIN_TIERS, { tierSeconds: 2, accelerate: 0.5 });
    expect(plan.top).toBe(1);
    expect(plan.legs).toEqual([
      { tier: 0, from: 0, to: 125, seconds: 2, ease: 'none' },
      { tier: 1, from: 125, to: 300, seconds: 1, ease: 'power2.out' },
    ]);
    expect(plan.seconds).toBe(3);
    const odd = tierPlan(1234.56, 617.28, DEFAULT_WIN_TIERS);
    expect(odd.legs.at(-1)!.to).toBe(1234.56);
    expect(odd.legs.map((l) => l.tier)).toEqual([0, 1, 2]);
    expect(odd.legs[1]!.seconds).toBeLessThan(odd.legs[0]!.seconds);
    // Below the first tier: one plain leg onto the amount.
    expect(tierPlan(12, 6, DEFAULT_WIN_TIERS)).toMatchObject({ top: -1, legs: [{ tier: -1, from: 0, to: 12 }] });
  });
});

describe('themes', () => {
  it('resolves by name, over a base, and clamps the tier looks', () => {
    expect(announcerTheme('mono').title).toEqual(ANNOUNCER_THEMES.mono.title);
    const mine = announcerTheme({ base: 'royal', glow: 0x123456, fontFamily: 'Bungee' });
    expect(mine).toMatchObject({ glow: 0x123456, fontFamily: 'Bungee', outline: ANNOUNCER_THEMES.royal.outline, fontWeight: '900', light: 'add' });
    expect(announcerTheme(undefined).title).toEqual(ANNOUNCER_THEMES.gold.title);
    const gold = announcerTheme('gold');
    expect(tierLook(gold, 1).glow).toBe(ANNOUNCER_THEMES.gold.tiers[1]!.glow);
    expect(tierLook(gold, 99)).toEqual(tierLook(gold, 3)); // the last look serves every tier above it
    expect(tierLook(announcerTheme('mono'), 2).glow).toBe(ANNOUNCER_THEMES.mono.glow); // no tier looks: the theme's own
  });
});

describe.each([
  ['tieredBigWin', tieredBigWin],
  ['minimalWin', minimalWin],
  ['neonWin', neonWin],
] as const)('%s', (_name, make) => {
  it('climbs through every tier, telling each once, and counts to the exact amount', async () => {
    const tiers: number[] = [];
    const staged: string[] = [];
    const counted: number[] = [];
    const s = stage({ onTier: (i, name) => staged.push(`${i}:${name}`), onEvent: (name, data) => staged.push(`${name}:${String(data)}`) });
    const item = make({ amount: 1234.56, x: 300, format, onTier: (_t, i) => tiers.push(i), onCounted: (n) => counted.push(n) });
    const done = s.announce(item, { hold: 0.5 });
    expect(s.children[0]!.visible).toBe(true); // a big win dims the game unless told not to
    await run(0.3);
    expect(tiers).toEqual([0]);
    expect(texts(item.view)).toContain('BIG WIN');
    expect(texts(item.view)).toContain('0.00');
    const { end } = await until(done);
    expect(end).toBe('done');
    expect(tiers).toEqual([0, 1, 2]);
    expect(staged).toEqual(['0:Big win', '1:Mega win', '2:Epic win', 'counted:1234.56']);
    expect(counted).toEqual([1234.56]);
    expect(item.view.destroyed).toBe(true);
    expect(alive()).toBe(0);
  });

  it('shows the final tier and the exact amount when skipped mid-count; the jumped tier stays silent', async () => {
    const tiers: number[] = [];
    const counted: number[] = [];
    const s = stage();
    const item = make({ amount: 987.65, x: 300, format, onTier: (_t, i) => tiers.push(i), onCounted: (n) => counted.push(n) });
    const done = s.announce(item, { hold: 3 });
    await run(1.2); // counting inside BIG
    expect(tiers).toEqual([0]);
    s.skip();
    await flush();
    expect(tiers).toEqual([0, 2]);
    expect(texts(item.view)).toContain('EPIC WIN');
    expect(texts(item.view)).toContain('987.65');
    expect(counted).toEqual([987.65]);
    const { end, seconds } = await until(done);
    expect(end).toBe('skipped');
    expect(seconds).toBeLessThan(0.8 + 0.4 + 0.3); // the short hold, the faster exit, the veil
    expect(alive()).toBe(0);
  });

  it('is shorter in turbo, and a win below the first tier counts without a tier', async () => {
    const time = async (speed: number): Promise<number> => {
      const s = stage({ speed: () => speed });
      return (await until(s.announce(make({ amount: 100, x: 60, format }), { hold: 1 }))).seconds;
    };
    const normal = await time(1);
    const turbo = await time(0.4);
    expect(turbo).toBeGreaterThan(normal * 0.4 - 0.2);
    expect(turbo).toBeLessThan(normal * 0.4 + 0.2);

    const tiers: number[] = [];
    const s = stage();
    const item = make({ amount: 8, x: 4, format, onTier: (_t, i) => tiers.push(i) });
    const done = s.announce(item, { hold: 0.2, veil: false });
    expect(s.children[0]!.visible).toBe(false);
    await run(1.6);
    expect(texts(item.view)).toContain('8.00');
    expect(texts(item.view).join(' ')).not.toMatch(/BIG|MEGA|EPIC/);
    expect((await until(done)).end).toBe('done');
    expect(tiers).toEqual([]);
  });
});

describe('tieredBigWin', () => {
  it('takes tier names and thresholds from the game, and shows a tier-s art in place of its title', async () => {
    const art = new Container({ label: 'word-art' });
    const own: WinTier[] = [
      { at: 5, title: 'Sweet' },
      { at: 20, title: 'Juicy', art: () => art },
    ];
    const seen: string[] = [];
    const s = stage({ onTier: (_i, name) => seen.push(name) });
    const item = tieredBigWin({ amount: 50, x: 25, format, tiers: own, theme: 'mono', rays: false, sparks: false, shade: false, tierSeconds: 0.5 });
    const done = s.announce(item, { hold: 0.3 });
    await run(0.3);
    expect(texts(item.view)).toContain('SWEET');
    await run(1);
    expect(seen).toEqual(['Sweet', 'Juicy']);
    expect(art.parent).not.toBeNull();
    expect(texts(item.view)).not.toContain('SWEET');
    expect((await until(done)).end).toBe('done');
    expect(art.destroyed).toBe(true);
  });
});

describe('the other announcers', () => {
  it('totalWin counts to the total, lists its rows, and shows the prompt only while a tap is awaited', async () => {
    const s = stage({ tapToSkip: false });
    const item = totalWin({ amount: 3180.4, format, note: 'in 12 free spins', rows: [{ label: 'Best spin', value: '900.00' }] });
    const done = s.announce(item, { hold: 'tap' });
    await run(3);
    const shown = texts(item.view);
    expect(shown).toEqual(expect.arrayContaining(['TOTAL WIN', '3180.40', 'in 12 free spins', 'Best spin', '900.00', 'TAP TO CONTINUE']));
    await run(5);
    s.children[1]!.emit('pointertap', {} as never);
    expect((await until(done)).end).toBe('done');
    expect(alive()).toBe(0);

    const timed = totalWin({ amount: 10, format });
    void s.announce(timed);
    await run(3);
    expect(texts(timed.view)).not.toContain('TAP TO CONTINUE');
    expect(timed.hold).toBe(2.4);
    s.clear();
  });

  it('featureTrigger, maxWin and retrigger say what they are told, where they are told', async () => {
    expect(texts(featureTrigger({ count: 12 }).view)).toEqual(['FREE SPINS', '12']);
    expect(texts(featureTrigger({ title: 'Bonus', count: 8, prefix: '×' }).view)).toEqual(['BONUS', '×8']);
    expect(featureTrigger().veil).toBe(true);
    expect(texts(maxWin({ amount: 50000, format }).view)).toEqual(['MAX WIN', '50000.00']);
    expect(texts(maxWin({ cap: '5,000×' }).view)).toEqual(['MAX WIN', '5,000×']);
    const more = retrigger({ spins: 5 });
    expect(texts(more.view)).toEqual(expect.arrayContaining(['+5 SPINS', 'RETRIGGER']));
    expect(more.veil).toBeUndefined();
    expect(more.at).toEqual({ x: 0.5, y: 0.3 });
    expect(texts(toast({ text: 'Autoplay stopped' }).view)).toEqual(['Autoplay stopped']);
  });

  it('multiplierUp rolls from the old value to the new one', async () => {
    const s = stage();
    const item = multiplierUp({ from: 2, to: 5 });
    const done = s.toast(item);
    expect(texts(item.view)).toContain('×2');
    await run(0.34 + 0.1 + 0.5);
    const mid = Number(texts(item.view).find((t) => t.startsWith('×'))!.slice(1));
    expect(mid).toBeGreaterThanOrEqual(2);
    expect(mid).toBeLessThanOrEqual(5);
    await run(0.6);
    expect(texts(item.view)).toContain('×5');
    expect((await until(done)).end).toBe('done');
  });

  it('a toast plays over a big win without waiting for it or dimming the game', async () => {
    const s = stage();
    const big = s.announce(tieredBigWin({ amount: 500, x: 100, format }), { veil: false, hold: 20 });
    const [, , main, toasts] = s.children as Container[];
    const small = s.toast(retrigger({ spins: 3 }));
    await run(0.2);
    expect(main!.children).toHaveLength(1);
    expect(toasts!.children).toHaveLength(1);
    expect(s.children[0]!.visible).toBe(false);
    expect((await until(small, 5)).end).toBe('done');
    s.clear();
    expect(await big).toBe('cleared');
    expect(alive()).toBe(0);
  });
});

describe('ANNOUNCERS', () => {
  const names = Object.keys(ANNOUNCERS) as Array<keyof typeof ANNOUNCERS>;

  it('lists every preset with a description and a lane', () => {
    expect(names).toEqual(expect.arrayContaining(['tieredBigWin', 'minimalWin', 'neonWin', 'totalWin', 'featureTrigger', 'retrigger', 'multiplierUp', 'maxWin', 'lastSpin', 'banner', 'toast']));
    for (const name of names) {
      expect(ANNOUNCERS[name].description.length).toBeGreaterThan(10);
      expect(['announce', 'toast']).toContain(ANNOUNCERS[name].lane);
    }
  });

  it.each(names)('%s shows, holds and leaves; skipped at any moment it still leaves; nothing is left behind', async (name) => {
    const entry = ANNOUNCERS[name];
    const play = (s: AnnouncerStage, item: Announcement): Promise<AnnounceEnd> => (entry.lane === 'toast' ? s.toast(item, { hold: 0.3 }) : s.announce(item, { hold: 0.3 }));

    const s = stage();
    const whole = await until(play(s, entry.sample(format)));
    expect(whole.end).toBe('done');
    expect(whole.seconds).toBeGreaterThan(0.5);

    // A skip at the start, in the middle and at the end of its run.
    for (const at of [0, whole.seconds * 0.4, whole.seconds - 0.1]) {
      const item = entry.sample(format);
      const done = play(s, item);
      if (at > 0) await run(at);
      s.skip();
      const { end, seconds } = await until(done, 5);
      expect(['skipped', 'done']).toContain(end);
      expect(seconds).toBeLessThan(1.6);
      expect(item.view.destroyed).toBe(true);
    }

    // Destroyed mid-show: off at once.
    const last = entry.sample(format);
    const cut = play(s, last);
    await run(0.3);
    s.destroy();
    expect(await cut).toBe('destroyed');
    expect(last.view.destroyed).toBe(true);
    expect(alive()).toBe(0);
  });
});
