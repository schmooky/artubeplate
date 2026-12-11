import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { gsap } from 'gsap';
import { Container } from 'pixi.js';
import type { MarrowSpine } from 'pixi-marrow';

// No canvas in Node: the kit's label (a pixi Text) is a Container with a `text` here, and the
// shaped veils of pixi-silk are never drawn.
vi.mock('../src/ui/components', async () => {
  const { Container: C } = await import('pixi.js');
  return { label: (role: string, text: string) => Object.assign(new C({ label: `label:${role}` }), { text }) };
});
vi.mock('pixi-silk', async () => {
  const { Container: C } = await import('pixi.js');
  return { SilkGraphics: class extends C {}, radial: () => ({}) };
});

import { AnnouncerStage, type AnnouncerStageOptions } from '../src/ui/announce-stage';
import { spineAnnouncer, type AnnouncerSpine, type SpineEventLike } from '../src/ui/announce-spine';

// pixi-marrow's skeleton fits the announcer's structural type: checked by the compiler, never run.
export const marrowFits = (s: MarrowSpine): Container & AnnouncerSpine => s;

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

interface FakeTrack {
  name: string;
  loop: boolean;
  speed: number;
  mix: number;
  finish(reason?: string): void;
}

/** A skeleton that records what is asked of it. One-shots end when the test says so. */
class FakeSpine extends Container {
  readonly played: string[] = [];
  readonly tracks: FakeTrack[] = [];
  readonly attached = new Map<Container, string>();
  readonly skins: Array<string | null> = [];
  stopped = 0;
  throwOn: string | null = null;
  info: { animations: Array<{ name: string }>; slots: string[]; skins: string[] };
  private current: FakeTrack | null = null;
  private skinName: string | null = null;

  constructor(animations = ['intro', 'loop', 'outro'], slots = ['amount', 'title']) {
    super();
    this.info = { animations: animations.map((name) => ({ name })), slots, skins: ['big', 'mega', 'epic'] };
  }
  get skin(): string | null {
    return this.skinName;
  }
  set skin(name: string | null) {
    this.skinName = name;
    this.skins.push(name);
  }
  play(name: string, options: { loop?: boolean; speed?: number; mix?: number } = {}): { finished: Promise<string> } {
    if (name === this.throwOn) throw new Error(`no animation ${name}`);
    this.current?.finish('interrupted');
    let resolve!: (reason: string) => void;
    const finished = new Promise<string>((r) => (resolve = r));
    const track: FakeTrack = {
      name,
      loop: !!options.loop,
      speed: options.speed ?? 1,
      mix: options.mix ?? 0,
      finish: (reason = 'complete') => {
        if (this.current === track) this.current = null;
        resolve(reason);
      },
    };
    this.current = track;
    this.tracks.push(track);
    this.played.push(name);
    return { finished };
  }
  stop(): void {
    this.stopped++;
    this.current?.finish('stopped');
  }
  attach(slot: string, object: Container): void {
    this.attached.set(object, slot);
    this.addChild(object);
  }
  detach(object: Container): void {
    this.attached.delete(object);
  }
  /** End the one-shot that is playing, as the runtime would at its last frame. */
  async end(name: string): Promise<void> {
    const track = [...this.tracks].reverse().find((t) => t.name === name);
    expect(track, `"${name}" was played`).toBeDefined();
    track!.finish('complete');
    await flush();
  }
  fire(event: SpineEventLike): void {
    this.emit('event' as never, event as never);
  }
  textIn(slot: string): string {
    for (const [holder, name] of this.attached) if (name === slot) return String((holder.children[0] as unknown as { text: string }).text);
    return '<none>';
  }
}

const stages: AnnouncerStage[] = [];
function stage(options: AnnouncerStageOptions = {}): AnnouncerStage {
  const s = new AnnouncerStage({ viewport: { x: 0, y: 0, width: 1920, height: 1080 }, ...options });
  stages.push(s);
  return s;
}
afterEach(() => {
  for (const s of stages.splice(0)) if (!s.destroyed) s.destroy();
  vi.restoreAllMocks();
});
const format = (n: number): string => n.toFixed(2);

describe('spineAnnouncer', () => {
  it('plays intro → loop → outro under the veil, counts the amount inside the skeleton, and hands the skeleton back', async () => {
    const home = new Container();
    const spine = new FakeSpine();
    spine.visible = false;
    home.addChild(spine);
    const counted: number[] = [];
    const s = stage();
    const veil = s.children[0]!;
    const done = s.announce(spineAnnouncer({ spine, title: { text: 'Big win' }, amount: { value: 120.5, format, seconds: 1, onCounted: (n) => counted.push(n) } }), { veil: true, hold: 0.5 });
    expect(spine.played).toEqual([]); // the dark comes first
    await run(0.25);
    expect(veil.alpha).toBe(1);
    expect(spine.played).toEqual(['intro']);
    expect(spine.visible).toBe(true);
    expect(spine.parent?.parent?.parent).toBe(s);
    expect([...spine.attached.values()].sort()).toEqual(['amount', 'title']);
    expect(spine.textIn('title')).toBe('Big win');
    expect(spine.textIn('amount')).toBe('0.00');
    await run(1);
    expect(spine.played).toEqual(['intro']); // the intro is as long as the animator made it
    await spine.end('intro');
    expect(spine.played).toEqual(['intro', 'loop']);
    expect(spine.tracks[1]).toMatchObject({ loop: true, mix: 0.15 });
    await run(0.5);
    const mid = Number(spine.textIn('amount'));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(120.5);
    await run(0.6);
    expect(spine.textIn('amount')).toBe('120.50');
    expect(counted).toEqual([120.5]);
    await run(0.5); // the hold
    expect(spine.played).toEqual(['intro', 'loop', 'outro']);
    expect(spine.tracks[2]).toMatchObject({ loop: false });
    await run(5);
    expect(spine.parent?.parent?.parent).toBe(s); // still up: the outro decides when it is over
    await spine.end('outro');
    await run(0.35);
    expect(await done).toBe('done');
    expect(veil.visible).toBe(false);
    // Back where it was, as it was, stopped, with nothing of ours left in it.
    expect(spine.parent).toBe(home);
    expect(spine.visible).toBe(false);
    expect(spine.stopped).toBe(1);
    expect(spine.attached.size).toBe(0);
    expect(spine.children).toHaveLength(0);
    expect(spine.listenerCount('event')).toBe(0);
  });

  it('maps Spine events to callbacks, forwards them to the stage, and can start the count on one', async () => {
    const spine = new FakeSpine();
    const heard: string[] = [];
    const s = stage({ onEvent: (name) => heard.push(`stage:${name}`) });
    const done = s.announce(
      spineAnnouncer({
        spine,
        amount: { value: 50, format, startOn: 'count', seconds: 0.5 },
        events: { coin: (e) => heard.push(`coin:${e.int}`) },
        onEvent: (e) => heard.push(`any:${e.name}`),
      }),
      { hold: 0 },
    );
    await flush();
    spine.fire({ name: 'coin', int: 3 });
    expect(heard).toEqual(['coin:3', 'any:coin', 'stage:coin']);
    await run(0.3);
    expect(spine.textIn('amount')).toBe('0.00'); // waiting for the animator's cue
    spine.fire({ name: 'count' });
    await run(0.3);
    expect(Number(spine.textIn('amount'))).toBeGreaterThan(0);
    await run(0.3);
    expect(spine.textIn('amount')).toBe('50.00');
    await spine.end('intro');
    await flush();
    expect(heard).toContain('stage:counted');
    await spine.end('outro');
    expect(await done).toBe('done');
    spine.fire({ name: 'coin', int: 9 }); // after it left: nobody listens
    expect(heard.filter((h) => h.startsWith('coin'))).toEqual(['coin:3']);
  });

  it('survives a file without loop and outro (and one without an intro): it still shows, holds and leaves', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const spine = new FakeSpine(['intro'], []);
    const s = stage();
    const done = s.announce(spineAnnouncer({ spine, amount: { value: 10, format, seconds: 0.2 } }), { hold: 0.3 });
    await flush();
    expect(spine.played).toEqual(['intro']);
    expect(spine.attached.size).toBe(0); // no slot: the text is laid over the skeleton
    expect(spine.children).toHaveLength(1);
    await spine.end('intro');
    await run(0.25 + 0.3 + 0.3);
    expect(await done).toBe('done');
    expect(spine.played).toEqual(['intro']); // nothing that is not in the file was asked for
    expect(warn).toHaveBeenCalledTimes(1); // the missing slot, once

    const bare = new FakeSpine([]);
    const again = s.announce(spineAnnouncer({ spine: bare }), { hold: 0.2 });
    await flush();
    expect(bare.alpha).toBe(0); // no intro: it fades in
    await run(0.3);
    expect(bare.alpha).toBe(1);
    await run(0.2 + 0.3);
    expect(await again).toBe('done');
    expect(bare.played).toEqual([]);

    // A name the options asked for that the file lacks is said out loud, and survived.
    const named = new FakeSpine(['in']);
    const third = s.announce(spineAnnouncer({ spine: named, intro: 'in', loop: 'idle', outro: 'out' }), { hold: 0.1 });
    await flush();
    await named.end('in');
    await run(0.5);
    expect(await third).toBe('done');
    expect(named.played).toEqual(['in']);
    expect(warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('no animation'))).toHaveLength(2);
  });

  it('a play() that throws does not take the round down', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const spine = new FakeSpine();
    spine.throwOn = 'intro';
    const s = stage();
    const done = s.announce(spineAnnouncer({ spine, amount: { value: 5, format, seconds: 0.2 } }), { veil: true, hold: 0.1 });
    await run(0.25 + 0.3 + 0.3 + 0.2);
    expect(spine.played).toEqual(['loop', 'outro']);
    await spine.end('outro');
    await run(0.35);
    expect(await done).toBe('done');
    expect(s.children[0]!.visible).toBe(false);
  });

  it('a skip mid-intro lands on the exact amount in the loop, holds briefly, and plays the outro', async () => {
    const spine = new FakeSpine();
    const counted: number[] = [];
    const s = stage();
    const done = s.announce(spineAnnouncer({ spine, amount: { value: 300, format, onCounted: (n) => counted.push(n) } }), { hold: 5 });
    await run(0.2);
    expect(spine.played).toEqual(['intro']);
    s.skip();
    await flush();
    expect(spine.played).toEqual(['intro', 'loop']);
    expect(spine.tracks[1]!.mix).toBeLessThanOrEqual(0.1);
    expect(spine.textIn('amount')).toBe('300.00');
    expect(counted).toEqual([300]);
    await run(0.85); // the 5 s hold became 0.8 s
    expect(spine.played).toEqual(['intro', 'loop', 'outro']);
    s.skip(); // and a skip during the outro ends it without waiting for the file
    expect(await done).toBe('skipped');
    expect(spine.parent).toBeNull();
  });

  it('climbs through tiers with a skin and animations per tier; a skip announces only the final one', async () => {
    const tiers = [
      { at: 15, title: 'BIG', skin: 'big' },
      { at: 50, title: 'MEGA', skin: 'mega', intro: 'mega-in', loop: 'mega-loop' },
      { at: 200, title: 'EPIC', skin: 'epic', loop: 'epic-loop', outro: 'epic-out' },
    ];
    const make = () => new FakeSpine(['intro', 'loop', 'outro', 'mega-in', 'mega-loop', 'epic-loop', 'epic-out']);
    const heard: number[] = [];
    const s = stage({ onTier: (i) => heard.push(i) });

    const spine = make();
    const full = s.announce(spineAnnouncer({ spine, tiers, tierSeconds: 1, title: { text: '' }, amount: { value: 300, x: 300, format } }), { hold: 0.2 });
    await flush();
    expect(spine.skins).toEqual(['big']);
    expect(spine.textIn('title')).toBe('BIG');
    await spine.end('intro');
    await run(1.05); // BIG's leg
    expect(heard).toEqual([0, 1]);
    expect(spine.skins).toEqual(['big', 'mega']);
    expect(spine.played).toEqual(['intro', 'loop', 'mega-in']);
    await spine.end('mega-in');
    expect(spine.played.at(-1)).toBe('mega-loop');
    await run(0.95); // MEGA's leg, a little shorter
    expect(heard).toEqual([0, 1, 2]);
    expect(spine.textIn('title')).toBe('EPIC');
    expect(spine.played.at(-1)).toBe('epic-loop');
    await run(0.85 + 0.25);
    expect(spine.textIn('amount')).toBe('300.00');
    expect(spine.played.at(-1)).toBe('epic-out');
    await spine.end('epic-out');
    expect(await full).toBe('done');
    expect(spine.skin).toBeNull(); // the skin it came with

    heard.length = 0;
    const second = make();
    const skipped = s.announce(spineAnnouncer({ spine: second, tiers, tierSeconds: 1, amount: { value: 300, x: 300, format } }), { hold: 0 });
    await flush();
    await second.end('intro');
    await run(0.4);
    s.skip();
    await flush();
    expect(heard).toEqual([0, 2]); // MEGA was jumped over and stays silent
    expect(second.skins).toEqual(['big', 'epic']);
    expect(second.played).toEqual(['intro', 'loop', 'epic-loop', 'epic-out']);
    expect(second.textIn('amount')).toBe('300.00');
    await second.end('epic-out');
    expect(await skipped).toBe('skipped');
  });

  it('plays faster in turbo, and a bare skeleton handed to the stage follows the contract-s default names', async () => {
    const spine = new FakeSpine();
    const s = stage({ speed: () => 0.5 });
    const done = s.announce(spine, { hold: 0 });
    await flush();
    expect(spine.played).toEqual(['intro']);
    expect(spine.tracks[0]!.speed).toBe(2);
    await spine.end('intro');
    await flush();
    expect(spine.played).toEqual(['intro', 'loop', 'outro']);
    await spine.end('outro');
    expect(await done).toBe('done');
  });

  it('writes into the game-s own text object and gives it back; destroys the skeleton when asked', async () => {
    const spine = new FakeSpine();
    const mine = Object.assign(new Container(), { text: '' as string | number });
    const s = stage();
    const done = s.announce(spineAnnouncer({ spine, amount: { value: 7, format, object: mine, slot: 'amount', seconds: 0.1 }, dispose: 'destroy' }), { hold: 0 });
    await flush();
    await spine.end('intro');
    await run(0.2);
    expect(mine.text).toBe('7.00');
    await spine.end('outro');
    expect(await done).toBe('done');
    expect(spine.destroyed).toBe(true);
    expect(mine.destroyed).toBe(false);
    expect(mine.parent).toBeNull();
  });
});
