import { describe, it, expect } from 'vitest';
import {
  introPageDefaults,
  introTapAction,
  resolveIntroLayout,
  type IntroCardSize,
  type IntroLayout,
  type IntroLayoutContext,
  type IntroLayoutPreset,
  type IntroOrientation,
  type IntroResolvedLayout,
} from '../src/scenes/intro-layout';

// The page geometry is pure: design units in, placements out. No pixi, no renderer.

const FRAMES = { landscape: { width: 1920, height: 1080 }, portrait: { width: 1080, height: 1920 } } as const;
const CLASSIC: Record<IntroOrientation, IntroCardSize> = { landscape: { width: 480, height: 560 }, portrait: { width: 760, height: 900 } };

function ctx(orientation: IntroOrientation, count: number, size: IntroCardSize = CLASSIC[orientation], extras = 0): IntroLayoutContext {
  return { design: FRAMES[orientation], orientation, count, sizes: Array.from({ length: count }, () => size), extras };
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The axis-aligned box a placed (scaled, turned) card covers. */
function boxes(L: IntroResolvedLayout, sizes: readonly IntroCardSize[]): Box[] {
  return L.cards.map((p, i) => {
    const s = sizes[i]!;
    const c = Math.abs(Math.cos(p.rotation));
    const sn = Math.abs(Math.sin(p.rotation));
    const hw = ((c * s.width + sn * s.height) / 2) * p.scale;
    const hh = ((sn * s.width + c * s.height) / 2) * p.scale;
    return { x0: p.x - hw, y0: p.y - hh, x1: p.x + hw, y1: p.y + hh };
  });
}

const overlap = (a: Box, b: Box): boolean => a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6;

describe('the classic page', () => {
  it('lays three cards out in a row in landscape, exactly where they have always been', () => {
    const L = resolveIntroLayout({ preset: 'row', fit: false }, ctx('landscape', 3, CLASSIC.landscape, 2));
    expect(L.cards.map((c) => [c.x, c.y, c.scale, c.rotation, c.alpha])).toEqual([
      [420, 625, 1, 0, 1],
      [960, 625, 1, 0, 1],
      [1500, 625, 1, 0, 1],
    ]);
    expect(L.pages).toEqual([[0, 1, 2]]);
    expect([L.title.y, L.subtitle.y, L.prompt.y, L.checkbox.y]).toEqual([150, 225, 975, 1035]);
    expect(L.extras.map((e) => [e.x, e.y])).toEqual([
      [960, 285],
      [960, 355],
    ]);
    expect(L.logo).toBeNull(); // the logo stays where the game pinned it
  });

  it('shows one card at a time in portrait', () => {
    const L = resolveIntroLayout({ preset: 'carousel', fit: false }, ctx('portrait', 3, CLASSIC.portrait, 1));
    for (const c of L.cards) expect([c.x, c.y, c.scale]).toEqual([540, 1010, 1]);
    expect(L.pages).toEqual([[0], [1], [2]]);
    expect([L.title.y, L.subtitle.y, L.extras[0]!.y, L.prompt.y, L.checkbox.y, L.pager.y]).toEqual([250, 340, 430, 1650, 1745, 1530]);
  });

  it('keeps a wider classic row unscaled (the old page never shrank its cards)', () => {
    const L = resolveIntroLayout({ preset: 'row', fit: false }, ctx('landscape', 3, { width: 700, height: 560 }));
    expect(L.cards.map((c) => c.scale)).toEqual([1, 1, 1]);
    expect(L.cards.map((c) => c.x)).toEqual([200, 960, 1720]);
  });
});

describe('layout presets', () => {
  const presets: IntroLayoutPreset[] = ['row', 'carousel', 'column', 'stack', 'fan', 'grid'];
  const orientations: IntroOrientation[] = ['landscape', 'portrait'];

  for (const preset of presets) {
    for (const orientation of orientations) {
      it(`${preset} places 1 to 8 cards inside the ${orientation} frame`, () => {
        for (let n = 1; n <= 8; n++) {
          const c = ctx(orientation, n);
          const L = resolveIntroLayout(preset, c);
          expect(L.cards).toHaveLength(n);
          for (const b of boxes(L, c.sizes)) {
            expect(b.x0).toBeGreaterThanOrEqual(-1e-6);
            expect(b.y0).toBeGreaterThanOrEqual(-1e-6);
            expect(b.x1).toBeLessThanOrEqual(c.design.width + 1e-6);
            expect(b.y1).toBeLessThanOrEqual(c.design.height + 1e-6);
          }
          // Every card is on exactly one page: none dropped, none shown twice.
          expect(L.pages.flat().sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
          // The cards stay clear of the prompt below them and the extras above.
          for (const b of boxes(L, c.sizes)) {
            expect(b.y1).toBeLessThanOrEqual(L.prompt.y);
            expect(b.y0).toBeGreaterThanOrEqual(L.extras[0]?.y ?? introPageDefaults(c).extras.y);
          }
        }
      });
    }
  }

  for (const preset of ['row', 'column', 'stack', 'grid', 'carousel'] as const) {
    for (const orientation of orientations) {
      it(`${preset} never overlaps two cards on the same ${orientation} page`, () => {
        for (let n = 2; n <= 8; n++) {
          const c = ctx(orientation, n);
          const L = resolveIntroLayout(preset, c);
          const b = boxes(L, c.sizes);
          for (const page of L.pages) for (const i of page) for (const j of page) if (i < j) expect(overlap(b[i]!, b[j]!), `${n} cards: ${i} and ${j}`).toBe(false);
        }
      });
    }
  }

  it('row shrinks the cards, never grows them, and keeps them level', () => {
    const three = resolveIntroLayout('row', ctx('landscape', 3));
    expect(three.cards.map((c) => c.scale)).toEqual([1, 1, 1]); // three fit as they are
    const six = resolveIntroLayout('row', ctx('landscape', 6));
    expect(six.cards[0]!.scale).toBeLessThan(1);
    expect(new Set(six.cards.map((c) => c.y)).size).toBe(1);
    expect(six.cards.map((c) => c.x)).toEqual([...six.cards.map((c) => c.x)].sort((a, b) => a - b));
  });

  it('column stacks the cards top to bottom on the centre line', () => {
    const c = ctx('portrait', 4, { width: 900, height: 200 });
    const L = resolveIntroLayout({ preset: 'column', gap: 20 }, c);
    expect(new Set(L.cards.map((p) => p.x))).toEqual(new Set([540]));
    const ys = L.cards.map((p) => p.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(ys[1]! - ys[0]!).toBeCloseTo((200 + 20) * L.cards[0]!.scale, 6);
    expect(L.cards[0]!.scale).toBe(1); // 4 × 200 + 3 × 20 fits the 900 band
    expect(resolveIntroLayout('stack', c).cards).toEqual(resolveIntroLayout('column', c).cards);
  });

  it('carousel gives every card its own page, however many there are', () => {
    const L = resolveIntroLayout('carousel', ctx('portrait', 7));
    expect(L.pages).toEqual([[0], [1], [2], [3], [4], [5], [6]]);
    expect(new Set(L.cards.map((c) => `${c.x},${c.y}`)).size).toBe(1);
  });

  it('fan overlaps and turns the cards like a hand, the later card on top', () => {
    const c = ctx('landscape', 5);
    const L = resolveIntroLayout('fan', c);
    const rot = L.cards.map((p) => p.rotation);
    expect(rot[0]!).toBeLessThan(0);
    expect(rot[2]!).toBeCloseTo(0, 9);
    expect(rot[4]!).toBeCloseTo(-rot[0]!, 9);
    expect(L.cards.map((p) => p.zIndex)).toEqual([0, 1, 2, 3, 4]);
    // The outer cards hang lower than the middle one.
    expect(L.cards[0]!.y).toBeGreaterThan(L.cards[2]!.y);
    expect(L.cards[4]!.y).toBeCloseTo(L.cards[0]!.y, 9);
    const b = boxes(L, c.sizes);
    expect(overlap(b[0]!, b[1]!)).toBe(true);
    expect(L.pages).toEqual([[0, 1, 2, 3, 4]]);
    // A single card is not turned at all.
    expect(resolveIntroLayout('fan', ctx('landscape', 1)).cards[0]).toMatchObject({ x: 960, rotation: 0 });
  });

  it('grid fills columns × rows and turns what is left into more pages', () => {
    const small = { width: 400, height: 240 };
    const six = resolveIntroLayout({ preset: 'grid', columns: 3, rows: 2 }, ctx('landscape', 6, small));
    expect(six.pages).toEqual([[0, 1, 2, 3, 4, 5]]);
    expect(six.cards[0]!.scale).toBe(1);
    expect(six.cards[3]!.x).toBe(six.cards[0]!.x); // second row under the first
    expect(six.cards[3]!.y).toBeGreaterThan(six.cards[0]!.y);

    const eight = resolveIntroLayout({ preset: 'grid', columns: 3, rows: 2 }, ctx('landscape', 8, small));
    expect(eight.pages).toEqual([
      [0, 1, 2, 3, 4, 5],
      [6, 7],
    ]);
    // The last, short row is centred on the page.
    expect((eight.cards[6]!.x + eight.cards[7]!.x) / 2).toBeCloseTo(960, 6);
    // Same size on every page.
    expect(new Set(eight.cards.map((c) => c.scale)).size).toBe(1);
  });

  it('takes a preset with its options: gap, area, and the other pieces moved', () => {
    const L = resolveIntroLayout(
      { preset: 'row', gap: 20, area: { y: 200, height: 600 }, prompt: { x: 300, y: 1000, scale: 0.8 }, logo: { x: 960, y: 90, scale: 0.5 }, extras: [{ x: 100, y: 100 }, { x: 200, y: 200 }] },
      ctx('landscape', 2, CLASSIC.landscape, 2),
    );
    expect(L.cards.map((c) => [c.x, c.y])).toEqual([
      [710, 500],
      [1210, 500],
    ]);
    expect(L.prompt).toMatchObject({ x: 300, y: 1000, scale: 0.8, rotation: 0 });
    expect(L.logo).toMatchObject({ x: 960, y: 90, scale: 0.5 });
    expect(L.extras.map((e) => [e.x, e.y])).toEqual([
      [100, 100],
      [200, 200],
    ]);
    expect(L.checkbox.y).toBe(1035); // what was not moved stays
  });

  it('rejects a preset it does not know', () => {
    expect(() => resolveIntroLayout('pile' as IntroLayoutPreset, ctx('landscape', 3))).toThrow(/unknown layout "pile"/);
  });
});

describe('a custom layout', () => {
  it('is given the frame, the orientation and the cards, and is honoured', () => {
    const seen: IntroLayoutContext[] = [];
    const diagonal: IntroLayout = (c) => {
      seen.push(c);
      return {
        cards: c.sizes.map((_, i) => ({ x: 300 + i * 200, y: 300 + i * 100, scale: 0.5, rotation: 0.1 * i, alpha: 1 - i * 0.2, zIndex: 10 - i })),
        prompt: { x: c.design.width - 300, y: c.design.height - 80 },
        logo: { x: 200, y: 120, scale: 0.6 },
      };
    };
    const L = resolveIntroLayout(diagonal, ctx('landscape', 3, CLASSIC.landscape, 1));
    expect(seen[0]).toMatchObject({ design: FRAMES.landscape, orientation: 'landscape', count: 3, extras: 1 });
    expect(seen[0]!.sizes).toHaveLength(3);
    expect(L.cards[2]).toEqual({ x: 700, y: 500, scale: 0.5, rotation: 0.2, alpha: 0.6, zIndex: 8 });
    expect(L.prompt).toMatchObject({ x: 1620, y: 1000 });
    expect(L.logo).toMatchObject({ x: 200, y: 120, scale: 0.6 });
    // What it left out stays where the presets put it.
    expect(L.title.y).toBe(150);
    expect(L.checkbox).toMatchObject({ x: 960, y: 1035 });
    expect(L.extras[0]).toMatchObject({ x: 960, y: 285 });
    expect(L.pages).toEqual([[0, 1, 2]]);
  });

  it('may page its cards itself', () => {
    const L = resolveIntroLayout((c) => ({ cards: c.sizes.map(() => ({ x: 960, y: 600 })), pages: [[0, 1], [2, 3], [9], []] }), ctx('landscape', 4));
    expect(L.pages).toEqual([
      [0, 1],
      [2, 3],
    ]); // indices that are not cards, and empty pages, are dropped
  });

  it('must place every card: one left out is an error, not a card silently gone', () => {
    expect(() => resolveIntroLayout(() => ({ cards: [{ x: 0, y: 0 }] }), ctx('landscape', 3))).toThrow(/placed 1 of 3 cards/);
  });
});

describe('introTapAction', () => {
  const width = 400;
  const tap = (x: number, y = 400) => ({ down: { x, y }, up: { x, y }, width });

  it('always continues when there is one page', () => {
    expect(introTapAction({ ...tap(10), paged: false })).toBe('continue');
    expect(introTapAction({ down: { x: 300, y: 400 }, up: { x: 60, y: 400 }, width, paged: false })).toBe('continue');
  });

  it('turns the page on a sideways drag and never continues with it', () => {
    expect(introTapAction({ down: { x: 300, y: 400 }, up: { x: 180, y: 410 }, width, paged: true })).toBe('next');
    expect(introTapAction({ down: { x: 120, y: 400 }, up: { x: 260, y: 395 }, width, paged: true })).toBe('prev');
  });

  it('turns the page on a tap at a side, continues on a tap in the middle', () => {
    expect(introTapAction({ ...tap(30), paged: true })).toBe('prev');
    expect(introTapAction({ ...tap(380), paged: true })).toBe('next');
    expect(introTapAction({ ...tap(200), paged: true })).toBe('continue');
    expect(introTapAction({ down: null, up: { x: 200, y: 400 }, width, paged: true })).toBe('continue');
  });

  it('reads a shaky tap and a drag down the screen as a tap', () => {
    expect(introTapAction({ down: { x: 200, y: 400 }, up: { x: 210, y: 404 }, width, paged: true })).toBe('continue');
    expect(introTapAction({ down: { x: 200, y: 200 }, up: { x: 240, y: 500 }, width, paged: true })).toBe('continue');
  });

  it('can have the swipe and the side taps turned off', () => {
    expect(introTapAction({ down: { x: 300, y: 400 }, up: { x: 150, y: 400 }, width, paged: true, swipe: false })).toBe('continue');
    expect(introTapAction({ ...tap(30), paged: true, tapSides: false })).toBe('continue');
    expect(introTapAction({ ...tap(90), paged: true, tapSides: 0.3 })).toBe('prev');
    expect(introTapAction({ ...tap(90), paged: true })).toBe('continue');
  });
});
