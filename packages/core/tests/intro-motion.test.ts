import { describe, it, expect, vi, afterEach } from 'vitest';
import { tweens, type Timeline } from '../src/motion/clock';
import { Container } from 'pixi.js';
import { fitDesign, popIn } from '../src/scenes/SceneContainer';
import {
  introEntranceTimes,
  playIntroEntrance,
  playIntroExit,
  prefersReducedMotion,
  type IntroEntrancePreset,
  type IntroExitPreset,
  type IntroMotionContext,
  type IntroParts,
} from '../src/scenes/intro-motion';

// The choreography only needs pixi's scene graph, not a renderer: real Containers, real
// timelines, stepped by hand.

const fit = fitDesign(1920, 1080, { width: 1920, height: 1080 });
const ctx: IntroMotionContext = { fit, orientation: 'landscape', distance: (d, piece) => (piece?.label === 'logo' ? d / 2 : d) };

function piece(label: string, x = 0, y = 0): Container {
  const c = new Container({ label });
  c.position.set(x, y);
  return c;
}

/** A page of `n` cards at rest, the third of them turned and dimmed as a layout may leave it. */
function parts(n = 3): IntroParts {
  const cards = Array.from({ length: n }, (_, i) => piece(`card${i}`, 400 + i * 500, 600));
  for (const c of cards) c.scale.set(0.8);
  if (cards[2]) {
    cards[2].rotation = 0.2;
    cards[2].alpha = 0.6;
  }
  return {
    cards,
    allCards: [...cards],
    logo: piece('logo', 960, 80),
    logoHome: null,
    extras: [piece('strip', 960, 285)],
    title: piece('title', 960, 150),
    subtitle: null,
    prompt: piece('prompt', 960, 975),
    checkbox: piece('check', 960, 1035),
    pager: null,
  };
}

const state = (c: Container) => ({ x: c.x, y: c.y, sx: c.scale.x, sy: c.scale.y, rotation: c.rotation, alpha: c.alpha });
const close = (a: ReturnType<typeof state>, b: ReturnType<typeof state>): void => {
  for (const k of Object.keys(a) as Array<keyof typeof a>) expect(a[k], k).toBeCloseTo(b[k], 6);
};

afterEach(() => vi.unstubAllGlobals());

describe('the beat of an entrance', () => {
  it('is the classic 0.15 / 0.85 / 1.5 for up to three cards, whatever the move', () => {
    expect(introEntranceTimes()).toEqual({ cards: 0.15, stagger: 0.12, duration: 0.55, extras: 0.85, ready: 1.5 });
    for (const preset of ['spin', 'rise', 'drop', 'deal', 'flip', 'fade'] as const) {
      for (const n of [1, 2, 3]) {
        const t = introEntranceTimes(preset, n);
        expect([t.cards, t.extras, t.ready], `${preset} × ${n}`).toEqual([0.15, 0.85, 1.5]);
      }
    }
  });

  it('moves the later beats back when more cards have to land first', () => {
    const eight = introEntranceTimes('spin', 8);
    expect(eight.extras).toBeCloseTo(0.15 + 7 * 0.12 + 0.55 - 0.1, 6);
    expect(eight.ready).toBeCloseTo(eight.extras + 0.65, 6);
    expect(eight.ready).toBeGreaterThan(1.5);
  });

  it('takes the timing a game asks for', () => {
    expect(introEntranceTimes({ preset: 'deal', at: 0, stagger: 0.2, duration: 0.3, extrasAt: 0.5, promptAt: 1 }, 3)).toEqual({ cards: 0, stagger: 0.2, duration: 0.3, extras: 0.5, ready: 1 });
    expect(introEntranceTimes('none', 3).ready).toBe(0.3);
    expect(introEntranceTimes({ preset: 'none', promptAt: 0 }, 3).ready).toBe(0);
    expect(() => introEntranceTimes('wobble' as IntroEntrancePreset)).toThrow(/unknown entrance "wobble"/);
  });
});

describe('entrance presets', () => {
  const presets: IntroEntrancePreset[] = ['spin', 'rise', 'drop', 'deal', 'flip', 'fade'];

  for (const preset of presets) {
    it(`${preset} builds a timeline, reports when input counts, and lands every piece where the layout left it`, () => {
      const p = parts();
      const rest = [...p.cards, p.logo!, ...p.extras, p.prompt!, p.checkbox!].map((c) => [c, state(c)] as const);
      const tl = tweens.timeline({ paused: true });
      const ready = playIntroEntrance(tl, p, ctx, preset);
      expect(ready).toBe(1.5);
      expect(tl.duration()).toBeGreaterThan(1.5); // the prompt is still fading up when input starts to count
      // Nothing of the page shows before its beat.
      tl.time(0.01);
      for (const c of [...p.cards, ...p.extras, p.prompt!, p.checkbox!]) expect(c.alpha, c.label).toBe(0);
      // The title is simply there, as it always was.
      expect(p.title!.alpha).toBe(1);
      tl.time(1.49);
      expect(p.prompt!.alpha).toBe(0);
      tl.progress(1);
      for (const [c, was] of rest) close(state(c), c.label === 'logo' || c.label === 'strip' || c.label === 'prompt' || c.label === 'check' ? { ...was, alpha: 1 } : was);
      tl.kill();
    });
  }

  it('spin is the classic popIn, move for move', () => {
    const p = parts();
    for (const c of p.cards) {
      c.rotation = 0;
      c.alpha = 1;
    }
    const twins = p.cards.map((c) => {
      const t = piece('twin', c.x, c.y);
      t.scale.set(c.scale.x);
      return t;
    });
    const tl = tweens.timeline({ paused: true });
    playIntroEntrance(tl, p, ctx, 'spin');
    const classic = popIn(tweens.timeline({ paused: true }), twins, { at: 0.15, stagger: 0.12 });
    for (const t of [0, 0.15, 0.2, 0.33, 0.5, 0.7, 0.9, 1.2]) {
      tl.time(t);
      classic.time(t);
      p.cards.forEach((c, i) => close(state(c), state(twins[i]!)));
    }
    tl.kill();
    classic.kill();
  });

  it('the classic drop of the extras and the logo is kept, the logo in its own layer`s units', () => {
    const p = parts();
    const tl = tweens.timeline({ paused: true });
    playIntroEntrance(tl, p, ctx, 'spin');
    tl.time(0.85);
    expect(p.extras[0]!.y).toBeCloseTo(285 - 260, 6);
    expect(p.logo!.y).toBeCloseTo(80 - 130, 6); // `distance(260, logo)` is 130 in this test's context
    tl.progress(1);
    expect(p.extras[0]!.y).toBeCloseTo(285, 6);
    expect(p.logo!.y).toBeCloseTo(80, 6);
    tl.kill();
  });

  it('deal brings the cards in from beyond the edge, one after another', () => {
    const p = parts();
    const tl = tweens.timeline({ paused: true });
    playIntroEntrance(tl, p, ctx, { preset: 'deal', from: 'left' });
    tl.time(0.15);
    expect(p.cards[0]!.x).toBeCloseTo(400 - 1920, 6);
    expect(p.cards[1]!.x).toBeCloseTo(900 - 1920, 6);
    tl.time(0.15 + 0.14 + 0.25);
    // The first is nearly home, the second halfway through its move, the third still far out.
    const behind = p.cards.map((c, i) => 400 + i * 500 - c.x);
    expect(behind[0]!).toBeGreaterThan(0);
    expect(behind[0]!).toBeLessThan(behind[1]!);
    expect(behind[1]!).toBeLessThan(behind[2]!);
    tl.progress(1);
    expect(p.cards.map((c) => c.x)).toEqual([400, 900, 1400]);
    tl.kill();
  });

  it('none shows the page at once and still guards the first click', () => {
    const p = parts();
    const tl = tweens.timeline({ paused: true });
    expect(playIntroEntrance(tl, p, ctx, 'none')).toBe(0.3);
    expect(tl.duration()).toBe(0);
    for (const c of [...p.cards, p.prompt!]) expect(c.alpha).toBeGreaterThan(0);
  });
});

describe('a custom entrance', () => {
  it('is called with the timeline and the pieces, and names the ready moment', () => {
    const p = parts();
    const tl = tweens.timeline({ paused: true });
    const mine = vi.fn((t: Timeline, pieces: IntroParts, c: IntroMotionContext) => {
      t.from(pieces.cards, { y: `+=${c.distance(300)}`, alpha: 0, duration: 0.4, stagger: 0.1 }, 0);
      t.from(pieces.logo, { alpha: 0, duration: 0.3 }, 0.4);
      t.fromTo(pieces.prompt, { alpha: 0 }, { alpha: 1, duration: 0.3 }, 0.9);
      t.addLabel('ready', 0.9);
    });
    expect(playIntroEntrance(tl, p, ctx, mine)).toBe(0.9);
    expect(mine).toHaveBeenCalledTimes(1);
    const [gotTl, gotParts, gotCtx] = mine.mock.calls[0]!;
    expect(gotTl).toBe(tl);
    expect(gotParts.cards).toHaveLength(3);
    expect(gotParts.logo?.label).toBe('logo');
    expect(gotParts.extras[0]?.label).toBe('strip');
    expect(gotParts.prompt?.label).toBe('prompt');
    expect(gotCtx.fit).toBe(fit);
    tl.time(0.01);
    expect(p.cards[0]!.y).toBeGreaterThan(600);
    tl.kill();
  });

  it('is ready at the time it returns, else when its timeline ends', () => {
    const a = tweens.timeline({ paused: true });
    expect(playIntroEntrance(a, parts(), ctx, (t, pieces) => (t.from(pieces.cards, { alpha: 0, duration: 0.6 }), 0.4))).toBe(0.4);
    const b = tweens.timeline({ paused: true });
    expect(playIntroEntrance(b, parts(), ctx, (t, pieces) => void t.from(pieces.cards, { alpha: 0, duration: 0.6 }, 0.2))).toBeCloseTo(0.8, 6);
    // A timeline that loops forever must not leave the page waiting forever.
    const c = tweens.timeline({ paused: true });
    expect(playIntroEntrance(c, parts(), ctx, (t, pieces) => void t.to(pieces.prompt, { alpha: 0.3, repeat: -1, yoyo: true, duration: 1 }))).toBe(0);
    for (const t of [a, b, c]) t.kill();
  });
});

describe('reduced motion', () => {
  it('turns every move into a short fade on the same beat', () => {
    for (const entrance of ['spin', 'deal', 'flip', vi.fn()] as const) {
      const p = parts();
      const rest = p.cards.map(state);
      const tl = tweens.timeline({ paused: true });
      expect(playIntroEntrance(tl, p, ctx, entrance, true)).toBe(1.5);
      if (typeof entrance === 'function') expect(entrance).not.toHaveBeenCalled(); // a custom choreography is replaced too
      for (const t of [0.01, 0.2, 0.3, 0.5, 0.9, 1.2]) {
        tl.time(t);
        // Nothing moves, scales or turns: only alpha.
        p.cards.forEach((c, i) => close({ ...state(c), alpha: 0 }, { ...rest[i]!, alpha: 0 }));
        expect(p.extras[0]!.y).toBe(285);
        expect(p.logo!.y).toBe(80);
      }
      tl.time(0.15 + 0.25);
      expect(p.cards[0]!.alpha).toBeCloseTo(1, 6); // a quarter of a second, not the half-second spin
      tl.progress(1);
      p.cards.forEach((c, i) => close(state(c), rest[i]!));
      tl.kill();
    }
  });

  it('fades the exit as well', () => {
    const p = parts();
    const tl = tweens.timeline({ paused: true });
    playIntroExit(tl, p, ctx, 'deal', true);
    tl.progress(1);
    expect(p.cards.map((c) => [c.x, c.alpha])).toEqual([
      [400, 0],
      [900, 0],
      [1400, 0],
    ]);
  });

  it('reads the player`s system setting', () => {
    expect(prefersReducedMotion()).toBe(false); // no window here
    vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) });
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('exits', () => {
  it('fade is the classic exit: everything the intro owns, 0.34s, the logo left alone', () => {
    const p = parts();
    const tl = tweens.timeline({ paused: true });
    playIntroExit(tl, p, ctx);
    expect(tl.duration()).toBeCloseTo(0.34, 6);
    tl.progress(1);
    for (const c of [...p.allCards, ...p.extras, p.title!, p.prompt!, p.checkbox!]) expect(c.alpha, c.label).toBe(0);
    expect(state(p.logo!)).toEqual({ x: 960, y: 80, sx: 1, sy: 1, rotation: 0, alpha: 1 });
  });

  for (const preset of ['rise', 'drop', 'spin', 'deal', 'flip', 'none'] as IntroExitPreset[]) {
    it(`${preset} takes the cards away and leaves nothing of the intro showing`, () => {
      const p = parts();
      // A card of another page: not on screen, but it leaves with the rest.
      const hidden = piece('hidden', 960, 600);
      p.allCards.push(hidden);
      const tl = tweens.timeline({ paused: true });
      playIntroExit(tl, p, ctx, preset);
      tl.progress(1);
      for (const c of [...p.allCards, ...p.extras, p.title!, p.prompt!, p.checkbox!]) expect(c.alpha, c.label).toBe(0);
      expect(p.logo!.alpha).toBe(1);
      tl.kill();
    });
  }

  it('takes the logo home when the layout moved it for the intro', () => {
    const p = parts();
    p.logoHome = { x: 300, y: 60, scaleX: 0.5, scaleY: 0.5, rotation: 0 };
    const tl = tweens.timeline({ paused: true });
    playIntroExit(tl, p, ctx, 'fade');
    tl.progress(1);
    expect(state(p.logo!)).toEqual({ x: 300, y: 60, sx: 0.5, sy: 0.5, rotation: 0, alpha: 1 });
  });

  it('a custom exit is called with the timeline and the pieces', () => {
    const p = parts();
    const tl = tweens.timeline({ paused: true });
    const mine = vi.fn((t: Timeline, pieces: IntroParts) => void t.to(pieces.cards, { alpha: 0, y: '-=200', duration: 0.2, stagger: 0.05 }));
    playIntroExit(tl, p, ctx, mine);
    expect(mine).toHaveBeenCalledWith(tl, p, ctx);
    tl.progress(1);
    expect(p.cards[0]!.y).toBe(400);
    expect(p.prompt!.alpha).toBe(1); // the game's choreography is all that runs
  });

  it('rejects an exit it does not know', () => {
    expect(() => playIntroExit(tweens.timeline({ paused: true }), parts(), ctx, 'melt' as IntroExitPreset)).toThrow(/unknown exit "melt"/);
  });
});
