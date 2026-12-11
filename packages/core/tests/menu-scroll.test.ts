// How a canvas menu page scrolls: the rubber band, the fling, the glide, the keys.
// The scroller is plain numbers, so every case steps it by hand.

import { describe, expect, it } from 'vitest';
import { MenuScroller, rubberBand } from '../src/menu/scroll';

/** A scroller with a 600 pixel window over a 2000 pixel page. */
const scroller = (view = 600, content = 2000): MenuScroller => {
  const s = new MenuScroller();
  s.setBounds(view, content);
  return s;
};

/** Step until the page rests; returns how many frames it took. */
const settle = (s: MenuScroller, limit = 2000): number => {
  let frames = 0;
  while (s.step(1 / 60) && frames < limit) frames++;
  return frames;
};

describe('rubberBand', () => {
  it('follows less and less, and never past the window', () => {
    expect(rubberBand(0, 600)).toBe(0);
    const near = rubberBand(50, 600);
    const far = rubberBand(500, 600);
    const absurd = rubberBand(100000, 600);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(50);
    expect(far).toBeGreaterThan(near);
    expect(far - near).toBeLessThan(450);
    expect(absurd).toBeLessThan(600);
  });
  it('is symmetric', () => {
    expect(rubberBand(-120, 600)).toBeCloseTo(-rubberBand(120, 600));
  });
});

describe('bounds', () => {
  it('has no range when the page fits', () => {
    const s = scroller(600, 400);
    expect(s.max).toBe(0);
    s.scrollTo(300, false);
    expect(s.y).toBe(0);
  });
  it('clamps the offset when the page gets shorter', () => {
    const s = scroller();
    s.scrollTo(1400, false);
    expect(s.y).toBe(1400);
    s.setBounds(600, 1000);
    expect(s.y).toBe(400);
  });
  it('jumps and glides to offsets in range only', () => {
    const s = scroller();
    s.scrollTo(99999, false);
    expect(s.y).toBe(s.max);
    s.scrollTo(-50);
    expect(s.target).toBe(0);
    settle(s);
    expect(s.y).toBe(0);
    expect(s.moving).toBe(false);
  });
});

describe('drag', () => {
  it('follows the finger one to one inside the range', () => {
    const s = scroller();
    s.dragStart(500, 0);
    s.dragMove(380, 0.016);
    expect(s.y).toBe(120);
    s.dragMove(420, 0.032);
    expect(s.y).toBe(80);
  });
  it('stretches past the top and springs back when let go', () => {
    const s = scroller();
    s.dragStart(100, 0);
    s.dragMove(300, 0.1);
    expect(s.y).toBeLessThan(0);
    expect(s.y).toBeGreaterThan(-200);
    expect(s.stretched).toBe(true);
    // Held still for a while, then released: no fling, only the spring.
    s.dragEnd(1);
    expect(s.velocity).toBe(0);
    settle(s);
    expect(s.y).toBe(0);
  });
  it('stretches past the bottom too', () => {
    const s = scroller();
    s.scrollTo(s.max, false);
    s.dragStart(400, 0);
    s.dragMove(100, 0.1);
    expect(s.y).toBeGreaterThan(s.max);
    expect(s.y).toBeLessThan(s.max + 300);
    s.dragEnd(1);
    settle(s);
    expect(s.y).toBe(s.max);
  });
  it('does not jump when a stretched page is caught again', () => {
    const s = scroller();
    s.dragStart(100, 0);
    s.dragMove(260, 0.1);
    s.dragEnd(1);
    s.step(1 / 60);
    const before = s.y;
    s.dragStart(260, 1.02);
    s.dragMove(260, 1.03);
    expect(s.y).toBeCloseTo(before, 3);
  });
});

describe('fling', () => {
  const flick = (s: MenuScroller, pixels: number): void => {
    s.dragStart(500, 0);
    for (let i = 1; i <= 5; i++) s.dragMove(500 - (pixels * i) / 5, i * 0.008);
    s.dragEnd(0.045);
  };
  it('keeps going after a quick release and comes to rest in range', () => {
    const s = scroller();
    flick(s, 200);
    expect(s.velocity).toBeGreaterThan(0);
    const at = s.y;
    settle(s);
    expect(s.y).toBeGreaterThan(at + 100);
    expect(s.y).toBeLessThanOrEqual(s.max);
    expect(s.moving).toBe(false);
  });
  it('does not fling when the finger rested before lifting', () => {
    const s = scroller();
    s.dragStart(500, 0);
    s.dragMove(300, 0.02);
    s.dragEnd(0.5);
    expect(s.velocity).toBe(0);
    expect(s.y).toBe(200);
  });
  it('runs into the end, overshoots a little and returns', () => {
    const s = scroller(600, 900);
    flick(s, 280);
    let peak = 0;
    for (let i = 0; i < 600 && s.step(1 / 60); i++) peak = Math.max(peak, s.y);
    expect(peak).toBeGreaterThan(s.max);
    expect(peak).toBeLessThan(s.max + 200);
    expect(s.y).toBe(s.max);
  });
  it('is stopped by a finger', () => {
    const s = scroller();
    flick(s, 200);
    s.step(1 / 60);
    s.dragStart(300, 0.1);
    expect(s.velocity).toBe(0);
    const y = s.y;
    s.dragEnd(0.6);
    settle(s);
    expect(s.y).toBe(y);
  });
  it('caps the speed of a slip of the finger', () => {
    const s = scroller(600, 100000);
    s.dragStart(800, 0);
    s.dragMove(0, 0.001);
    s.dragEnd(0.002);
    expect(s.velocity).toBeLessThanOrEqual(6000);
  });
});

describe('wheel and keys', () => {
  it('a wheel glides by its delta and stops at the ends', () => {
    const s = scroller();
    expect(s.wheel(120)).toBe(true);
    expect(s.target).toBe(120);
    s.wheel(120);
    expect(s.target).toBe(240);
    settle(s);
    expect(s.y).toBe(240);
    expect(s.wheel(-9999)).toBe(true);
    settle(s);
    expect(s.y).toBe(0);
    expect(s.wheel(-10)).toBe(false);
  });
  it('reads line and page deltas', () => {
    const s = scroller();
    s.wheel(3, 1);
    expect(s.target).toBe(48);
    s.reset();
    s.wheel(1, 2);
    expect(s.target).toBe(600);
  });
  it('arrows step, page keys page, home and end go to the ends', () => {
    const s = scroller();
    expect(s.key('ArrowDown')).toBe(true);
    expect(s.target).toBe(48);
    // Back where the page already is: there is nothing left to glide to.
    s.key('ArrowUp');
    expect(s.target).toBeNull();
    expect(s.y).toBe(0);
    s.key('PageDown');
    expect(s.target).toBe(540);
    s.key('PageDown');
    expect(s.target).toBe(1080);
    s.key('PageUp');
    expect(s.target).toBe(540);
    s.key('End');
    expect(s.target).toBe(s.max);
    settle(s);
    expect(s.y).toBe(1400);
    s.key('Home');
    settle(s);
    expect(s.y).toBe(0);
    expect(s.key(' ')).toBe(true);
    expect(s.target).toBe(540);
    expect(s.key(' ', true)).toBe(true);
    expect(s.target).toBeNull();
    expect(s.key('a')).toBe(false);
    expect(s.key('Enter')).toBe(false);
  });
  it('reveal brings a row into the window, and leaves a visible one alone', () => {
    const s = scroller();
    s.reveal(100, 56);
    expect(s.target).toBeNull();
    s.reveal(900, 56);
    expect(s.target).toBe(900 + 56 + 16 - 600);
    settle(s);
    s.reveal(40, 56);
    expect(s.target).toBe(24);
  });
  it('reports rest, so the menu can stop asking for frames', () => {
    const s = scroller();
    expect(s.step(1 / 60)).toBe(false);
    s.wheel(300);
    const frames = settle(s);
    expect(frames).toBeGreaterThan(3);
    expect(frames).toBeLessThan(120);
    expect(s.step(1 / 60)).toBe(false);
  });
});
