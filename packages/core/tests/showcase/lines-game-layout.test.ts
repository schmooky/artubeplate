// The lines game's layout (create-artubeplate/template-lines/src/layout.ts): the board is fitted
// to the space the HUD leaves, whatever the math's board and whatever the screen.
import { describe, expect, it } from 'vitest';
import { arrange, gridSize, type Arrangement, type ScreenRect } from '../../../create-artubeplate/template-lines/src/layout';

const BOARDS = [
  [5, 3],
  [5, 4],
  [3, 3],
  [6, 5],
] as const;
const SCREENS: Record<string, ScreenRect> = {
  desktop: { x: 0, y: 0, width: 1280, height: 690 },
  'phone upright': { x: 0, y: 0, width: 390, height: 640 },
  'phone sideways': { x: 0, y: 0, width: 844, height: 330 },
};

/** A design box as a rectangle on the screen. */
const onScreen = (a: Arrangement, b: { x: number; y: number; w: number; h: number }): ScreenRect => ({ x: a.x + b.x * a.scale, y: a.y + b.y * a.scale, width: b.w * a.scale, height: b.h * a.scale });
const inside = (r: ScreenRect, area: ScreenRect): boolean => r.x >= area.x - 0.01 && r.y >= area.y - 0.01 && r.x + r.width <= area.x + area.width + 0.01 && r.y + r.height <= area.y + area.height + 0.01;
const apart = (a: ScreenRect, b: ScreenRect): boolean => a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 || a.y + a.height <= b.y + 0.01 || b.y + b.height <= a.y + 0.01;

describe('the lines game fits any board into any screen', () => {
  for (const [reels, rows] of BOARDS) {
    for (const [name, area] of Object.entries(SCREENS)) {
      it(`${reels}x${rows} on a ${name}`, () => {
        const grid = gridSize(reels, rows);
        const a = arrange(area, grid);
        for (const box of [a.top, a.board, a.win]) expect(inside(onScreen(a, box), area)).toBe(true);
        // The board keeps its shape, and one of the two directions is used up.
        expect(a.board.w / a.board.h).toBeCloseTo((grid.w + 28) / (grid.h + 28), 6);
        const design = onScreen(a, { x: 0, y: 0, w: a.width, h: a.height });
        expect(Math.min(area.width - design.width, area.height - design.height)).toBeCloseTo(0, 6);
        // Centred in what is left.
        expect(design.x + design.width / 2).toBeCloseTo(area.x + area.width / 2, 6);
        // The counter stands over the board and the win box reaches over its bottom edge.
        expect(a.top.y + a.top.h).toBeLessThanOrEqual(a.board.y);
        expect(a.win.y).toBeLessThan(a.board.y + a.board.h);
        expect(a.win.y + a.win.h).toBeGreaterThan(a.board.y + a.board.h);
      });
    }
  }

  it('a phone held sideways: the design stays between the controls at the sides', () => {
    const area = SCREENS['phone sideways']!;
    const controls = [
      { x: 0, y: 200, width: 130, height: 60 },
      { x: 700, y: 60, width: 144, height: 220 },
    ];
    for (const [reels, rows] of BOARDS) {
      const a = arrange(area, gridSize(reels, rows), { controls, strip: null });
      const design = onScreen(a, { x: 0, y: 0, w: a.width, h: a.height });
      for (const k of controls) expect(apart(design, k), `${reels}x${rows}`).toBe(true);
      expect(inside(design, area)).toBe(true);
    }
  });

  it('the top strip: the design moves under it only when it would be written over', () => {
    const area = SCREENS['phone upright']!;
    const grid = gridSize(3, 3);
    const free = arrange(area, grid);
    // A 3x3 board on an upright phone leaves room above: a strip in that room changes nothing.
    const strip = { x: 0, y: 0, width: 200, height: 24 };
    expect(arrange(area, grid, { controls: [], strip })).toEqual(free);
    // A tall board reaches the top: it starts under the strip, and still fits.
    const tall = gridSize(3, 6);
    const under = arrange(area, tall, { controls: [], strip });
    expect(under.y).toBeGreaterThanOrEqual(24);
    expect(inside(onScreen(under, { x: 0, y: 0, w: under.width, h: under.height }), area)).toBe(true);
    expect(under.scale).toBeLessThan(arrange(area, tall).scale);
  });
});
