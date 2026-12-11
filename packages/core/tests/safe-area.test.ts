import { describe, expect, it } from 'vitest';
import { Container } from 'pixi.js';
import { createSafeArea, insetRect, insetsIn, safeViewport, toInsets, type Insets } from '../src/scenes/safe-area';
import { SmartViewport, intersectRect, localRect, pinPosition, type ViewportRect } from '../src/scenes/smart';
import { SmartContainer } from '../src/scenes/SmartContainer';

/** A viewport whose rect the test moves. */
function movable(rect: ViewportRect): SmartViewport & { move(r: ViewportRect): void } {
  let now = rect;
  const view = new SmartViewport(() => now);
  return Object.assign(view, {
    move(r: ViewportRect) {
      now = r;
      view.refresh();
    },
  });
}

/** A safe area that reads `insets` on a `screen` of the given size, with no window. */
function fakeArea(insets: Partial<Insets>, screen = { width: 1280, height: 720 }) {
  let measured = toInsets(insets);
  const area = createSafeArea({ read: () => measured, screen: () => screen });
  return Object.assign(area, {
    measure(next: Partial<Insets>) {
      measured = toInsets(next);
      area.refresh();
    },
  });
}

describe('inset math', () => {
  it('takes insets off a rect, never below zero', () => {
    expect(insetRect({ x: 0, y: 0, width: 1280, height: 720 }, { left: 47, right: 47, bottom: 21 })).toEqual({ x: 47, y: 0, width: 1186, height: 699 });
    expect(insetRect({ x: 10, y: 20, width: 100, height: 100 }, 10)).toEqual({ x: 20, y: 30, width: 80, height: 80 });
    expect(insetRect({ x: 0, y: 0, width: 50, height: 50 }, { left: 40, right: 40 })).toEqual({ x: 40, y: 0, width: 0, height: 50 });
  });

  it('turns one number into every side, and pixels into design units', () => {
    expect(toInsets(8)).toEqual({ top: 8, right: 8, bottom: 8, left: 8 });
    expect(toInsets({ top: 3 })).toEqual({ top: 3, right: 0, bottom: 0, left: 0 });
    expect(insetsIn({ top: 30, right: 20, bottom: 10, left: 0 }, 0.5)).toEqual({ top: 60, right: 40, bottom: 20, left: 0 });
  });

  it('intersects rects and maps a screen rect into a container', () => {
    expect(intersectRect({ x: 0, y: 0, width: 100, height: 100 }, { x: 50, y: 60, width: 100, height: 100 })).toEqual({ x: 50, y: 60, width: 50, height: 40 });
    expect(intersectRect({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 0, width: 10, height: 10 }).width).toBe(0);
    expect(localRect({ x: 100, y: 50, width: 200, height: 100 }, { scaleX: 0.5, scaleY: 0.5, x: 100, y: 0 })).toEqual({ x: 0, y: 100, width: 400, height: 200 });
  });

  it('pins in any box, and in the design box from (0, 0) as before', () => {
    expect(pinPosition({ align: 'right', valign: 'bottom', offsetX: -10 }, 'landscape', { width: 1920, height: 1080 })).toEqual({ x: 1910, y: 1080 });
    expect(pinPosition({ align: 'right', valign: 'bottom' }, 'landscape', { x: 47, y: 0, width: 1186, height: 699 })).toEqual({ x: 1233, y: 699 });
    expect(pinPosition({ align: 'left', portrait: { align: 'center' } }, 'portrait', { x: 10, y: 10, width: 100, height: 100 })).toEqual({ x: 60, y: 60 });
  });
});

describe('createSafeArea', () => {
  it('clips a view to the screen minus the insets', () => {
    const area = fakeArea({ top: 47, bottom: 34 }, { width: 390, height: 844 });
    expect(area.clip({ x: 0, y: 0, width: 390, height: 844 })).toEqual({ x: 0, y: 47, width: 390, height: 763 });
    // A view that stops above the home bar keeps its own bottom edge.
    expect(area.clip({ x: 0, y: 0, width: 390, height: 600 })).toEqual({ x: 0, y: 47, width: 390, height: 553 });
  });

  it('fakes insets on a desktop and goes back to the measured ones', () => {
    const area = fakeArea({});
    const seen: Insets[] = [];
    area.subscribe((i) => seen.push({ ...i }));
    area.simulate({ left: 60 });
    expect(area.insets).toEqual({ top: 0, right: 0, bottom: 0, left: 60 });
    expect(area.measured).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    area.simulate(20);
    area.simulate(20);
    area.simulate(null);
    expect(seen.map((i) => i.left)).toEqual([60, 20, 0]);
  });

  it('tells its subscribers when the browser reports new insets, and only then', () => {
    const area = fakeArea({ top: 10 });
    let calls = 0;
    const off = area.subscribe(() => calls++);
    area.measure({ top: 10 });
    expect(calls).toBe(0);
    area.measure({ left: 47, right: 47 });
    expect(calls).toBe(1);
    expect(area.insets.left).toBe(47);
    // A simulated set wins over what is measured.
    area.simulate(5);
    area.measure({ top: 99 });
    expect(area.insets.top).toBe(5);
    off();
    area.simulate(null);
    expect(calls).toBe(2);
  });

  it('makes a viewport of the window minus the insets that keeps itself current', () => {
    const base = movable({ x: 0, y: 0, width: 1280, height: 720 });
    // The base is the window here: the screen the insets come off is the same size.
    const screen = { width: 1280, height: 720 };
    const area = fakeArea({ left: 47 }, screen);
    const view = safeViewport({ base, area, margin: { bottom: 10 } });
    expect([view.x, view.y, view.width, view.height]).toEqual([47, 0, 1233, 710]);
    let moved = 0;
    view.subscribe(() => moved++);
    area.simulate({ right: 30 });
    expect([view.x, view.width]).toEqual([0, 1250]);
    screen.width = 1000;
    base.move({ x: 0, y: 0, width: 1000, height: 720 });
    expect(view.width).toBe(970);
    expect(moved).toBe(2);
    view.dispose();
    area.simulate(null);
    expect(view.width).toBe(970);
  });
});

describe('SmartContainer with a safe area', () => {
  const data = { viewportWidth: 1280, viewportHeight: 720, align: 'left' as const, valign: 'top' as const };

  it('keeps the design box as the pin box by default', () => {
    const viewport = movable({ x: 0, y: 0, width: 2560, height: 1080 });
    const c = new SmartContainer({ data, viewport });
    expect(c.pinBox).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    const child = c.pinChildAt(new Container(), { align: 'right', valign: 'bottom' });
    expect([child.x, child.y]).toEqual([1280, 720]);
  });

  it('pins to the real screen edges, clear of the insets, and follows them', () => {
    const viewport = movable({ x: 0, y: 0, width: 2560, height: 1080 });
    const area = fakeArea({ right: 60, bottom: 30 }, { width: 2560, height: 1080 });
    const c = new SmartContainer({ data, viewport, safeArea: area, pinIn: 'viewport' });
    // Scale 1.5: the screen is 2560 / 1.5 wide in design units, the insets 40 and 20.
    expect(c.scale.x).toBe(1.5);
    expect(c.viewportBox.width).toBeCloseTo(2560 / 1.5);
    const child = c.pinChildAt(new Container(), { align: 'right', valign: 'bottom', offsetX: -10 });
    expect(child.x).toBeCloseTo((2560 - 60) / 1.5 - 10);
    expect(child.y).toBeCloseTo((1080 - 30) / 1.5);
    area.simulate({ right: 0, bottom: 0 });
    expect(child.x).toBeCloseTo(2560 / 1.5 - 10);
    expect(c.safeBox).toEqual(c.viewportBox);
  });

  it('keeps design pins inside the safe area too', () => {
    const viewport = movable({ x: 0, y: 0, width: 1280, height: 720 });
    const area = fakeArea({ left: 100 });
    const c = new SmartContainer({ data, viewport, safeArea: area });
    expect(c.pinBox).toEqual({ x: 100, y: 0, width: 1180, height: 720 });
  });
});
