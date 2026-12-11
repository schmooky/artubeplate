import { describe, expect, it, vi } from 'vitest';
import { Container, Point } from 'pixi.js';
import { formatAmount } from '@open-slot-ui/core';

vi.mock('pixi-silk', async () => {
  const { Container: C } = await import('pixi.js');
  class SilkGraphics extends C {
    shapes: string[] = [];
  }
  for (const shape of ['circle', 'rect', 'roundRect', 'poly', 'fill', 'stroke', 'svgPath', 'save', 'restore', 'translateTransform', 'scaleTransform'] as const) {
    (SilkGraphics.prototype as unknown as Record<string, unknown>)[shape] = function (this: SilkGraphics) {
      this.shapes.push(shape);
      return this;
    };
  }
  (SilkGraphics.prototype as unknown as Record<string, unknown>).clear = function (this: SilkGraphics) {
    this.shapes.length = 0;
    return this;
  };
  return { SilkGraphics };
});

vi.mock('../src/ui/components', async (original) => {
  const real = await original<typeof import('../src/ui/components')>();
  const { Container: C } = await import('pixi.js');
  class FakeText extends C {
    readonly anchor = new Point(0.5, 0.5);
    text: string;
    style: Record<string, unknown>;
    constructor(
      readonly role: string,
      text: string,
      style: Record<string, unknown>,
    ) {
      super();
      this.text = text;
      this.style = { fill: 0xffffff, ...style };
    }
  }
  return {
    ...real,
    label: (role: string, text: string, style = {}) => new FakeText(role, text, style),
    setLabel: (t: { text: string }, _role: string, text: string) => void (t.text = text.toUpperCase()),
    drawPanel: (g: Container) => g,
  };
});

const { HudBlock, betUpSpec, spinSpec, readout, customBlock } = await import('../src/hud/blocks');
const { BlockLayout, anchorFraction, groupLayoutFor, placeGroup, stack } = await import('../src/hud/block-layout');
const { SmartViewport } = await import('../src/scenes/smart');
const { createSafeArea, toInsets } = await import('../src/scenes/safe-area');
type BlockView = import('../src/hud/blocks').BlockView;
type HudPainter = import('../src/hud/silk-hud').HudPainter;
type Insets = import('../src/scenes/safe-area').Insets;
type ViewportRect = import('../src/scenes/smart').ViewportRect;

// ── fakes ─────────────────────────────────────────────────────────────────────

const sig = <T>(value: T) => {
  const subs = new Set<(v: T) => void>();
  return {
    get: () => value,
    set(v: T) {
      value = v;
      for (const fn of [...subs]) fn(v);
    },
    subscribe(fn: (v: T) => void) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    count: () => subs.size,
  };
};

/** The part of open-slot-ui's logic the spin and bet blocks read. */
function fakeUi() {
  const locked = sig(false);
  const spinState = sig<string>('idle');
  const calls: string[] = [];
  const ui = {
    locked,
    spin: {
      state: spinState,
      get current() {
        return spinState.get();
      },
      allowSlamStop: sig(true),
      freeSpins: sig(0),
      get interactable() {
        return !locked.get() && spinState.get() !== 'disabled';
      },
      activate: () => calls.push('spin'),
    },
    autoplay: {
      state: sig('idle'),
      count: sig(0),
      isActive: false,
      stopControl: 'autoplay-button',
      options: [10, 25],
      stop: () => calls.push('autoplay.stop'),
      begin: (n: number) => calls.push(`autoplay.begin ${n}`),
    },
    autoplayPanel: { state: sig('closed'), isOpen: false, closePanel: () => calls.push('panel.close') },
    betPlus: {
      state: sig('idle'),
      atTop: false,
      get interactable() {
        return !locked.get() && !this.atTop;
      },
      activate: () => calls.push('bet+'),
    },
    betStepper: { index: sig(0) },
    balance: { value: sig(1000), currency: sig({ code: 'USD', symbol: '$', decimals: 2 }), emphasized: sig(false) },
    locale: sig('en'),
    bus: { emit: (name: string) => calls.push(`emit ${name}`) },
    t: (key: string) => key,
  };
  return { ui, calls };
}

const hudOf = (ui: ReturnType<typeof fakeUi>['ui']) => ({ ui: ui as never, root: null });

/** A block-sized item: what the layout needs is `size`. */
const item = (width: number, height: number): Container & { size: { width: number; height: number } } => Object.assign(new Container(), { size: { width, height } });

function viewport(rect: ViewportRect) {
  let now = rect;
  const view = new SmartViewport(() => now);
  return Object.assign(view, {
    move(r: ViewportRect) {
      now = r;
      view.refresh();
    },
  });
}

function area(insets: Partial<Insets>, screen: { width: number; height: number }) {
  return createSafeArea({ read: () => toInsets(insets), screen: () => screen });
}

// ── the math ──────────────────────────────────────────────────────────────────

describe('stack', () => {
  it('lines items up with a gap, centred across', () => {
    const s = stack(
      [
        { width: 100, height: 50 },
        { width: 60, height: 60 },
      ],
      { gap: 16 },
    );
    expect(s).toEqual({
      width: 176,
      height: 60,
      centers: [
        { x: 50, y: 30 },
        { x: 146, y: 30 },
      ],
    });
  });

  it('stacks down a column, aligned to an edge', () => {
    const s = stack(
      [
        { width: 64, height: 64 },
        { width: 120, height: 120 },
      ],
      { direction: 'column', gap: 10, align: 'end' },
    );
    expect(s.width).toBe(120);
    expect(s.height).toBe(194);
    expect(s.centers).toEqual([
      { x: 88, y: 32 },
      { x: 60, y: 134 },
    ]);
  });

  it('spreads items over a length, never closer than the gap', () => {
    const sizes = [
      { width: 50, height: 10 },
      { width: 50, height: 10 },
      { width: 50, height: 10 },
    ];
    expect(stack(sizes, { length: 450 }).centers.map((c) => c.x)).toEqual([25, 225, 425]);
    expect(stack(sizes, { gap: 20, length: 100 }).width).toBe(190);
  });
});

describe('placeGroup', () => {
  const box = { x: 0, y: 0, width: 1280, height: 720 };
  const sizes = [
    { width: 100, height: 50 },
    { width: 60, height: 60 },
  ];

  it('holds the group at its anchor, inside the margin', () => {
    expect(anchorFraction('bottom-right')).toEqual([1, 1]);
    expect(anchorFraction('left')).toEqual([0, 0.5]);
    const p = placeGroup(box, sizes, { anchor: 'bottom-right', gap: 16, margin: 24 });
    expect([p.x, p.y, p.scale]).toEqual([1256, 696, 1]);
    expect(p.centers).toEqual([
      { x: -126, y: -30 },
      { x: -30, y: -30 },
    ]);
    const c = placeGroup(box, sizes, { anchor: 'center', gap: 16, margin: 0, offsetY: -100 });
    expect([c.x, c.y]).toEqual([640, 260]);
    expect(c.centers[0]).toEqual({ x: -38, y: 0 });
  });

  it('shrinks a group that does not fit, and spreads one over the box', () => {
    const narrow = { x: 0, y: 0, width: 120, height: 720 };
    expect(placeGroup(narrow, sizes, { gap: 16, margin: 10 }).scale).toBeCloseTo(100 / 176);
    expect(placeGroup(narrow, sizes, { gap: 16, margin: 10, fit: false }).scale).toBe(1);
    const spread = placeGroup(box, sizes, { anchor: 'top', margin: 40, spread: true });
    expect(spread.width).toBe(1200);
    expect(spread.x).toBe(640);
  });

  it('merges the layout of the orientation over the shared one', () => {
    const l = { gap: 20, anchor: 'bottom' as const, landscape: { anchor: 'right' as const, direction: 'column' as const }, portrait: { gap: 40 } };
    expect(groupLayoutFor(l, 'landscape')).toEqual({ gap: 20, anchor: 'right', direction: 'column' });
    expect(groupLayoutFor(l, 'portrait')).toEqual({ gap: 40, anchor: 'bottom' });
  });
});

// ── the layout ────────────────────────────────────────────────────────────────

describe('BlockLayout', () => {
  it('places a group at an anchor of the screen, clear of the insets', () => {
    const view = viewport({ x: 0, y: 0, width: 1280, height: 720 });
    const a = item(100, 50);
    const b = item(60, 60);
    const layout = new BlockLayout({ viewport: view, safeArea: area({ right: 40, bottom: 30 }, { width: 1280, height: 720 }) });
    const group = layout.add([a, b], { anchor: 'bottom-right', gap: 16, margin: 24 });
    expect(layout.scale.x).toBe(1);
    expect([group.x, group.y]).toEqual([1216, 666]);
    expect(a.toGlobal(new Point(0, 0))).toMatchObject({ x: 1090, y: 636 });
    expect(b.toGlobal(new Point(0, 0))).toMatchObject({ x: 1186, y: 636 });
  });

  it('moves groups to their other places on the portrait switch, and keeps the scale in range', () => {
    const view = viewport({ x: 0, y: 0, width: 1280, height: 720 });
    const spin = item(120, 120);
    const layout = new BlockLayout({ viewport: view, safeArea: null });
    const group = layout.add([spin], { landscape: { anchor: 'right', margin: 20 }, portrait: { anchor: 'bottom', margin: 20 } });
    expect([group.x, group.y]).toEqual([1260, 360]);
    expect(spin.x).toBe(-60);
    const orientations: string[] = [];
    layout.on('layout', (o: string) => orientations.push(o));
    view.move({ x: 0, y: 0, width: 390, height: 844 });
    expect(layout.orientation).toBe('portrait');
    // 390 / 720 is under the smallest scale: it stays at 0.6.
    expect(layout.scale.x).toBe(0.6);
    expect(group.x).toBeCloseTo(390 / 0.6 / 2);
    expect(group.y).toBeCloseTo(844 / 0.6 - 20);
    expect(spin.y).toBe(-60);
    expect(orientations).toContain('portrait');
  });

  it('closes the gap when a block hides itself', () => {
    const view = viewport({ x: 0, y: 0, width: 1280, height: 720 });
    const a = item(100, 50);
    const b = item(60, 60);
    const layout = new BlockLayout({ viewport: view, safeArea: null });
    const group = layout.add([a, b], { anchor: 'left', gap: 16, margin: 0 });
    expect(b.x).toBe(146);
    a.visible = false;
    a.emit('relayout', a);
    expect(b.x).toBe(30);
    b.visible = false;
    b.emit('relayout', b);
    expect(group.visible).toBe(false);
    layout.destroy({ children: true });
  });

  it('hides with the HUD', () => {
    const view = viewport({ x: 0, y: 0, width: 1280, height: 720 });
    const hudState = sig('idle');
    const layout = new BlockLayout({ viewport: view, safeArea: null, hud: { ui: { hudState } as never, root: null } });
    expect(layout.visible).toBe(true);
    hudState.set('hidden');
    expect(layout.visible).toBe(false);
    hudState.set('idle');
    expect([layout.visible, layout.alpha]).toEqual([true, 1]);
    layout.destroy();
    expect(hudState.count()).toBe(0);
  });
});

// ── the blocks ────────────────────────────────────────────────────────────────

describe('HudBlock', () => {
  it('fires the logic on a tap and greys out with it', () => {
    const { ui, calls } = fakeUi();
    const views: BlockView[] = [];
    const face = new Container();
    const spin = new HudBlock(spinSpec(hudOf(ui)), { face, onView: (v) => views.push({ ...v }) });
    expect(spin.size).toEqual({ width: 120, height: 120 });
    expect(spin.view).toMatchObject({ mode: 'play', state: 'idle', busy: false });
    spin.emit('pointerdown', {} as never);
    spin.emit('pointerup', {} as never);
    expect(calls).toEqual(['spin']);
    ui.spin.state.set('spinning');
    expect(spin.view).toMatchObject({ state: 'disabled', busy: true });
    expect(face.alpha).toBeCloseTo(0.45);
    expect(spin.press()).toBe(false);
    ui.spin.state.set('stop');
    expect(spin.view).toMatchObject({ mode: 'stop', state: 'idle' });
    ui.locked.set(true);
    expect(spin.view.state).toBe('disabled');
    expect(views.at(-1)?.state).toBe('disabled');
    spin.destroy();
    // The game's face is handed back, not destroyed; every subscription is gone.
    expect(face.destroyed).toBe(false);
    expect(ui.locked.count()).toBe(0);
    expect(ui.spin.state.count()).toBe(0);
  });

  it('skips the round in play instead of spinning while autoplay runs', () => {
    const { ui, calls } = fakeUi();
    const spin = new HudBlock(spinSpec(hudOf(ui)), { face: new Container() });
    ui.autoplay.isActive = true;
    ui.spin.state.set('stop');
    expect(spin.press()).toBe(true);
    expect(calls).toEqual(['emit skipRequested']);
    // With the round button as the run's stop, it shows the rounds left and stops the run.
    ui.autoplay.stopControl = 'round-button';
    ui.autoplay.count.set(7);
    expect(spin.view).toMatchObject({ mode: 'auto', value: '7' });
    spin.press();
    expect(calls.at(-1)).toBe('autoplay.stop');
  });

  it('starts the picked run when the tap on it is what closed the autoplay sheet', () => {
    const { ui, calls } = fakeUi();
    const spin = new HudBlock(spinSpec(hudOf(ui)), { face: new Container() });
    ui.autoplayPanel.isOpen = true;
    ui.autoplayPanel.state.set('open');
    expect(spin.view.mode).toBe('start');
    // The HUD closes the sheet on the pointerdown, before the block hears of it.
    ui.autoplayPanel.isOpen = false;
    ui.autoplayPanel.state.set('closed');
    spin.emit('pointerdown', {} as never);
    spin.emit('pointerup', {} as never);
    expect(calls).toEqual(['panel.close', 'autoplay.begin 10']);
    // A later tap is a plain spin again.
    spin.emit('pointerdown', {} as never);
    spin.emit('pointerup', {} as never);
    expect(calls.at(-1)).toBe('spin');
  });

  it('repaints a painter face only when what it shows changed', () => {
    const { ui, calls } = fakeUi();
    const painted: string[] = [];
    const up = new HudBlock(betUpSpec(hudOf(ui)), { face: (_g, v) => void painted.push(v.state) });
    expect(painted).toEqual(['idle']);
    ui.betStepper.index.set(1);
    expect(painted).toEqual(['idle']);
    ui.betPlus.atTop = true;
    ui.betStepper.index.set(2);
    expect(painted).toEqual(['idle', 'disabled']);
    expect(up.press()).toBe(false);
    ui.betPlus.atTop = false;
    ui.betPlus.state.set('idle');
    expect(up.press()).toBe(true);
    expect(calls).toEqual(['bet+']);
  });

  it('takes a Silk HUD painter as it is', () => {
    const { ui } = fakeUi();
    const modes: string[] = [];
    const painter: HudPainter = (_g, c) => void modes.push(`${c.name} ${c.state}`);
    const up = new HudBlock(betUpSpec(hudOf(ui)), { face: painter });
    expect(modes).toEqual(['betUp idle']);
    up.destroy();
  });

  it('runs a block of your own and lets the game hide it', () => {
    const on = sig(true);
    let pressed = 0;
    const block = customBlock(
      { name: 'maxBet', watch: [on], read: () => ({ enabled: on.get(), value: 'MAX' }), press: () => pressed++, size: { width: 80, height: 40 } },
      { face: new Container() },
    );
    const relayouts: unknown[] = [];
    block.on('relayout', (b: unknown) => relayouts.push(b));
    expect(block.press()).toBe(true);
    on.set(false);
    expect(block.press()).toBe(false);
    expect(pressed).toBe(1);
    block.setHidden(true);
    expect(block.visible).toBe(false);
    expect(relayouts).toEqual([block]);
  });
});

describe('readout', () => {
  it('shows the value at the currency, and hides at zero when asked', () => {
    const { ui } = fakeUi();
    const r = readout(hudOf(ui), 'balance', { hideZero: true });
    expect(r.caption?.text).toBe('BALANCE');
    const usd = ui.balance.currency.get();
    expect(r.value.text).toBe(formatAmount(1000, usd));
    // Rounded down, as the stock bar reads a balance.
    ui.balance.value.set(12.349);
    expect(r.value.text).toBe(formatAmount(12.34, usd));
    const relayouts: unknown[] = [];
    r.on('relayout', (x: unknown) => relayouts.push(x));
    ui.balance.value.set(0);
    expect(r.visible).toBe(false);
    expect(relayouts).toHaveLength(1);
    ui.balance.emphasized.set(true);
    ui.balance.value.set(5);
    expect(r.value.style.fill).toBe(0xffc529);
    r.destroy();
    expect(ui.balance.value.count()).toBe(0);
  });
});
