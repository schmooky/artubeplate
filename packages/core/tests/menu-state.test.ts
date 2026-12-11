// The canvas menu's behaviour, without a renderer: opening and closing with the freeze around
// them and in what order, the busy rule, taps, drags, tabs, sliders, resizing, and that a closed
// menu holds nothing. The stage, the view and the freeze are the stand-ins of src/menu/testing.

import { describe, expect, it } from 'vitest';
import { createSilkMenu, type SilkMenu, type SilkMenuOptions } from '../src/menu/menu';
import { menuValue, type MenuBlock, type MenuSection } from '../src/menu/model';
import { createFakeFreeze, createFakeStage, createFakeView, fakeMeasure, type FakeStage, type FakeView } from '../src/menu/testing';

const paragraphs = (n: number): MenuBlock[] => Array.from({ length: n }, (_, i): MenuBlock => ({ type: 'paragraph', text: `Rule ${i}. ${'More words follow here. '.repeat(6)}` }));

interface Rig {
  menu: SilkMenu;
  fake: FakeStage;
  view: FakeView;
  log: string[];
  sound: ReturnType<typeof menuValue<boolean>>;
  volume: ReturnType<typeof menuValue<number>>;
  pressed: string[];
  /** A point on the stage for a point of the page. */
  at(x: number, y: number): { x: number; y: number };
  tap(x: number, y: number, touch?: boolean): void;
  settle(): void;
}

function rig(options: SilkMenuOptions = {}, size: [number, number] = [390, 844], sections?: MenuSection[]): Rig {
  const fake = createFakeStage(size[0], size[1]);
  const view = createFakeView();
  const log: string[] = [];
  const freeze = createFakeFreeze(log);
  const sound = menuValue(false);
  const volume = menuValue(0.5);
  const pressed: string[] = [];
  const content: MenuSection[] = sections ?? [
    {
      id: 'settings',
      title: 'Settings',
      icon: 'settings',
      content: [
        { type: 'toggle', id: 'sound', label: 'Sound', value: sound },
        { type: 'slider', id: 'volume', label: 'Volume', value: volume },
        { type: 'action', id: 'history', label: 'History', closes: true, onPress: () => pressed.push('history') },
        { type: 'toggle', id: 'locked', label: 'Locked', value: menuValue(false), enabled: false },
      ],
    },
    { id: 'rules', title: 'Rules', icon: 'rules', content: paragraphs(40) },
  ];
  const menu = createSilkMenu(fake.stage, {
    sections: content,
    onFreeze: (frozen) => log.push(`frozen:${frozen}`),
    onOpen: () => log.push('onOpen'),
    onClose: () => log.push('onClose'),
    ...options,
    parts: { view: view.factory, freeze: freeze.factory, measure: fakeMeasure, ...options.parts },
  });
  let time = 0;
  const at = (x: number, y: number): { x: number; y: number } => {
    const frame = view.scene?.frame;
    if (!frame) throw new Error('not laid out');
    return { x: frame.view.x + frame.column.x + x, y: frame.view.y + frame.padTop + y - view.scroll };
  };
  return {
    menu,
    fake,
    view,
    log,
    sound,
    volume,
    pressed,
    at,
    tap(x, y, touch = true) {
      time += 0.2;
      view.input.down(x, y, 1, touch, time);
      view.input.up(x, y, 1, time + 0.05);
    },
    settle() {
      fake.step(16, 120);
    },
  };
}

/** The middle of a control's row, on the stage. */
const rowPoint = (r: Rig, id: string): { x: number; y: number } => {
  const box = r.view.page?.controls.find((c) => c.id === id);
  if (!box) throw new Error(`no control ${id}`);
  return r.at(box.x + 20, box.y + box.h / 2);
};

describe('closed', () => {
  it('holds nothing: no view, no ticker callback, no hold', () => {
    const r = rig();
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.fake.tickers).toBe(0);
    expect(r.fake.holds).toBe(0);
    expect(r.fake.modal.children).toHaveLength(0);
    expect(() => r.view.input).toThrow();
    expect(r.menu.section.value).toBe('settings');
  });

  it('does not open with no sections', () => {
    const r = rig({}, [390, 844], []);
    expect(r.menu.open()).toBe(false);
    expect(r.menu.isOpen.value).toBe(false);
  });
});

describe('open and close', () => {
  it('freezes the game, then shows; thaws it as it leaves', async () => {
    const r = rig();
    const seen: boolean[] = [];
    r.menu.isOpen.subscribe((open) => seen.push(open));
    expect(r.menu.open()).toBe(true);
    // The picture of the game is taken before the menu is on the stage.
    expect(r.log).toEqual(['freeze', 'frozen:true', 'onOpen']);
    expect(r.view.calls.indexOf('show')).toBeGreaterThan(r.view.calls.indexOf('setScene'));
    expect(r.menu.isOpen.value).toBe(true);
    expect(seen).toEqual([true]);
    expect(r.fake.modal.children).toHaveLength(1);
    expect(r.view.visible).toBe(true);
    // The menu dims nothing itself when the freeze does.
    expect(r.view.scene?.scrim).toBe(false);

    // Sliding in: frames are held; once in place they are not.
    expect(r.view.progress).toBe(0);
    r.fake.step(16);
    expect(r.fake.holds).toBe(1);
    expect(r.view.progress).toBeGreaterThan(0);
    expect(r.view.progress).toBeLessThan(1);
    r.settle();
    expect(r.view.progress).toBe(1);
    expect(r.fake.holds).toBe(0);
    expect(r.fake.tickers).toBe(1);

    const done = r.menu.close();
    // Closed for everyone at once: the HUD takes input again and the game is live under the fade.
    expect(r.menu.isOpen.value).toBe(false);
    expect(seen).toEqual([true, false]);
    expect(r.log).toEqual(['freeze', 'frozen:true', 'onOpen', 'release', 'frozen:false']);
    expect(r.view.visible).toBe(true);
    r.settle();
    await done;
    expect(r.log).toEqual(['freeze', 'frozen:true', 'onOpen', 'release', 'frozen:false', 'onClose']);
    expect(r.view.visible).toBe(false);
    expect(r.view.progress).toBe(0);
    expect(r.fake.tickers).toBe(0);
    expect(r.fake.holds).toBe(0);
  });

  it('is idempotent', async () => {
    const r = rig();
    r.menu.open();
    r.menu.open();
    expect(r.log.filter((l) => l === 'freeze')).toHaveLength(1);
    r.settle();
    const a = r.menu.close();
    const b = r.menu.close();
    expect(b).toBe(a);
    r.settle();
    await a;
    await r.menu.close();
    expect(r.log.filter((l) => l === 'release')).toHaveLength(1);
    expect(r.log.filter((l) => l === 'onClose')).toHaveLength(1);
  });

  it('toggles', () => {
    const r = rig();
    r.menu.toggle();
    expect(r.menu.isOpen.value).toBe(true);
    r.menu.toggle();
    expect(r.menu.isOpen.value).toBe(false);
  });

  it('opens on the section named, and switches when already open', () => {
    const r = rig();
    r.menu.open('rules');
    expect(r.menu.section.value).toBe('rules');
    expect(r.view.pageKey).toBe('rules');
    expect(r.view.chrome?.active).toBe(1);
    r.menu.open('settings');
    expect(r.view.pageKey).toBe('settings');
    r.menu.open('nope');
    expect(r.menu.section.value).toBe('settings');
  });

  it('can be opened again while it is still leaving', async () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const leaving = r.menu.close();
    r.fake.step(16, 3);
    const mid = r.view.progress;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(r.menu.open()).toBe(true);
    await leaving;
    // It comes back from where it was, the game is frozen again, and nobody was told it closed.
    expect(r.view.progress).toBe(mid);
    expect(r.log.filter((l) => l === 'freeze')).toHaveLength(2);
    expect(r.log).not.toContain('onClose');
    r.settle();
    expect(r.view.progress).toBe(1);
    expect(r.view.visible).toBe(true);
  });

  it('skips the animation for reduced motion', async () => {
    const r = rig({ reducedMotion: true });
    r.menu.open();
    expect(r.view.progress).toBe(1);
    r.fake.step(16);
    expect(r.fake.holds).toBe(0);
    await r.menu.close();
    expect(r.view.visible).toBe(false);
    expect(r.fake.tickers).toBe(0);
    expect(r.log).toContain('onClose');
  });

  it('draws its own veil when the freeze is turned off', () => {
    const r = rig({ freeze: false });
    r.menu.open();
    expect(r.log).toEqual(['onOpen']);
    expect(r.view.scene?.scrim).toBe(true);
  });

  it('destroys what it built', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    r.menu.destroy();
    expect(r.view.destroyed).toBe(true);
    expect(r.fake.modal.children).toHaveLength(0);
    expect(r.fake.tickers).toBe(0);
    expect(r.log).toContain('release');
    expect(r.menu.open()).toBe(false);
  });
});

describe('a game torn down with the menu open', () => {
  it('lets go without a stage to let go of', () => {
    const fake = createFakeStage();
    const view = createFakeView();
    const log: boolean[] = [];
    // The real freeze here, sharp picture only: it is the part that touches the application.
    const menu = createSilkMenu(fake.stage, {
      sections: [{ id: 'a', title: 'A', content: [{ type: 'paragraph', text: 'x' }] }],
      freeze: { blur: 0, desaturate: 0 },
      onFreeze: (frozen) => log.push(frozen),
      parts: { view: view.factory, measure: fakeMeasure },
    });
    menu.open();
    fake.step(16, 5);
    const app = fake.stage.app as unknown as { stage: { destroy(o: { children: boolean }): void } | null; ticker: unknown };
    app.stage?.destroy({ children: true });
    app.stage = null;
    app.ticker = null;
    expect(() => menu.destroy()).not.toThrow();
    expect(log).toEqual([true, false]);
    expect(menu.isOpen.value).toBe(false);
  });
});

describe('while a round runs', () => {
  it('refuses by default, as the HTML menu’s dead button does', () => {
    let busy = true;
    const r = rig({ busy: () => busy });
    expect(r.menu.open()).toBe(false);
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.log).toEqual([]);
    expect(r.fake.tickers).toBe(0);
    busy = false;
    expect(r.menu.open()).toBe(true);
  });

  it('defers when asked to, and opens the moment the round is over', () => {
    let busy = true;
    const r = rig({ busy: () => busy, whenBusy: 'defer' });
    expect(r.menu.pending).toBe(false);
    expect(r.menu.open('rules')).toBe(false);
    expect(r.menu.pending).toBe(true);
    expect(r.fake.tickers).toBe(1);
    r.fake.step(16, 10);
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.log).toEqual([]);
    busy = false;
    r.fake.step(16);
    expect(r.menu.isOpen.value).toBe(true);
    expect(r.menu.pending).toBe(false);
    expect(r.view.pageKey).toBe('rules');
    expect(r.log).toEqual(['freeze', 'frozen:true', 'onOpen']);
  });

  it('forgets a deferred open when closed first', () => {
    let busy = true;
    const r = rig({ busy: () => busy, whenBusy: 'defer' });
    r.menu.open();
    void r.menu.close();
    expect(r.menu.pending).toBe(false);
    expect(r.fake.tickers).toBe(0);
    busy = false;
    r.fake.step(16, 5);
    expect(r.menu.isOpen.value).toBe(false);
  });

  it('opens anyway when told to', () => {
    const r = rig({ busy: () => true, whenBusy: 'open' });
    expect(r.menu.open()).toBe(true);
    r.settle();
    expect(r.menu.isOpen.value).toBe(true);
  });

  it('gets out of the way when a round starts under it', () => {
    let busy = false;
    const r = rig({ busy: () => busy });
    r.menu.open();
    r.settle();
    busy = true;
    r.fake.step(16);
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.log).toContain('frozen:false');
  });
});

describe('taps', () => {
  it('flips a switch through its value, and the knob travels', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const p = rowPoint(r, 'sound');
    expect(r.view.states[0]).toMatchObject({ value: false, t: 0, enabled: true });
    r.tap(p.x, p.y);
    expect(r.sound.get()).toBe(true);
    r.fake.step(16);
    expect(r.view.states[0]?.value).toBe(true);
    expect(r.view.states[0]?.t).toBeGreaterThan(0);
    expect(r.view.states[0]?.t).toBeLessThan(1);
    expect(r.fake.holds).toBe(1);
    r.settle();
    expect(r.view.states[0]?.t).toBe(1);
    expect(r.fake.holds).toBe(0);
  });

  it('follows a value changed elsewhere', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    r.sound.set(true);
    r.settle();
    expect(r.view.states[0]).toMatchObject({ value: true, t: 1 });
  });

  it('shows a press while the finger is down, and forgets a tap that wandered off', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const p = rowPoint(r, 'sound');
    r.view.input.down(p.x, p.y, 1, true, 1);
    r.fake.step(16);
    expect(r.view.states[0]?.press).toBe(-1);
    // Sideways by more than the slop: neither a tap nor a scroll.
    r.view.input.move(p.x + 40, p.y, 1, 1.05);
    r.view.input.up(p.x + 40, p.y, 1, 1.1);
    r.fake.step(16);
    expect(r.sound.get()).toBe(false);
    expect(r.view.states[0]?.press).toBeNull();
  });

  it('leaves a disabled control alone', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const p = rowPoint(r, 'locked');
    expect(r.view.states[3]?.enabled).toBe(false);
    r.tap(p.x, p.y);
    r.settle();
    expect(r.view.states[3]?.value).toBe(false);
  });

  it('runs an action, closing first when the action leads elsewhere', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const p = rowPoint(r, 'history');
    r.tap(p.x, p.y);
    expect(r.pressed).toEqual(['history']);
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.log.indexOf('release')).toBeGreaterThan(-1);
  });

  it('closes on the close button', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const close = r.view.scene?.frame.close;
    if (!close) throw new Error('no close button');
    r.tap(close.x + close.w / 2, close.y + close.h / 2);
    expect(r.menu.isOpen.value).toBe(false);
  });

  it('ignores input until it is open, and after it closed', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const p = rowPoint(r, 'sound');
    void r.menu.close();
    r.tap(p.x, p.y);
    expect(r.sound.get()).toBe(false);
  });

  it('follows a link', () => {
    const followed: string[] = [];
    const r = rig({}, [390, 844], [{ id: 'a', title: 'A', content: [{ type: 'paragraph', text: [{ text: 'Read ' }, { text: 'more', onPress: () => followed.push('more') }] }] }]);
    r.menu.open();
    r.settle();
    const link = r.view.page?.hits.find((h) => h.kind === 'link');
    if (!link) throw new Error('no link');
    const p = r.at(link.x + 2, link.y + 4);
    r.tap(p.x, p.y);
    expect(followed).toEqual(['more']);
    expect(r.menu.isOpen.value).toBe(true);
  });
});

describe('outside', () => {
  it('a tap beside a sheet closes it', () => {
    const r = rig({}, [1280, 720]);
    r.menu.open();
    r.settle();
    expect(r.view.scene?.frame.mode).toBe('sheet');
    r.tap(10, 10, false);
    expect(r.menu.isOpen.value).toBe(false);
  });
  it('unless told not to', () => {
    const r = rig({ closeOnOutside: false }, [1280, 720]);
    r.menu.open();
    r.settle();
    r.tap(10, 10, false);
    expect(r.menu.isOpen.value).toBe(true);
  });
  it('a tap on the panel’s own margin does not', () => {
    const r = rig({}, [1280, 720]);
    r.menu.open();
    r.settle();
    const header = r.view.scene?.frame.header;
    if (!header) throw new Error('no header');
    r.tap(header.x + header.w / 2, header.y + 6, false);
    expect(r.menu.isOpen.value).toBe(true);
  });
});

describe('sections', () => {
  it('a tab shows its section, and each remembers where it was scrolled', () => {
    const r = rig();
    r.menu.open('rules');
    r.settle();
    r.view.input.wheel(100, 400, 500, 0);
    r.settle();
    expect(r.view.scroll).toBe(500);

    const tab = r.view.scene?.tabs[0];
    if (!tab) throw new Error('no tabs');
    r.tap(tab.x + tab.w / 2, tab.y + tab.h / 2);
    expect(r.menu.section.value).toBe('settings');
    expect(r.view.pageKey).toBe('settings');
    expect(r.view.chrome?.active).toBe(0);
    expect(r.view.scroll).toBe(0);
    expect(r.view.states).toHaveLength(4);

    r.menu.section.value = 'rules';
    expect(r.view.pageKey).toBe('rules');
    expect(r.view.scroll).toBe(500);
    expect(r.view.states).toHaveLength(0);
  });

  it('lays a section out once and keeps it', () => {
    let measured = 0;
    const r = rig({ parts: { measure: (text, spec) => (measured++, fakeMeasure(text, spec)) } });
    r.menu.open('rules');
    const first = r.view.page;
    const cost = measured;
    expect(cost).toBeGreaterThan(40);
    r.menu.section.value = 'settings';
    r.menu.section.value = 'rules';
    expect(r.view.page).toBe(first);
    // Scrolling and frames measure nothing.
    const before = measured;
    r.view.input.wheel(100, 400, 900, 0);
    r.settle();
    expect(measured).toBe(before);
    // Closing and opening again keeps the pages too.
    void r.menu.close();
    r.settle();
    r.menu.open();
    expect(r.view.page).toBe(first);
  });

  it('tells whoever listens', () => {
    const seen: string[] = [];
    const r = rig({ onSection: (id) => seen.push(id) });
    r.menu.open();
    r.menu.section.value = 'rules';
    r.menu.section.value = 'rules';
    r.menu.section.value = 'missing';
    expect(seen).toEqual(['rules']);
  });

  it('takes new content while open', () => {
    const r = rig();
    r.menu.open('rules');
    r.settle();
    const old = r.view.page;
    r.menu.setSections([{ id: 'bonus', title: 'Bonus', content: [{ type: 'paragraph', text: 'New.' }] }]);
    expect(r.menu.section.value).toBe('bonus');
    expect(r.view.pageKey).toBe('bonus');
    expect(r.view.page).not.toBe(old);
    expect(r.view.calls).toContain('dropPages');
    expect(r.view.scene?.frame.nav).toBe('none');
    // One section: its title is the header's.
    expect(r.view.scene?.title?.text).toBe('BONUS');
  });

  it('lays out again on update(), for content changed in place', () => {
    const blocks: MenuBlock[] = [{ type: 'paragraph', text: 'One.' }];
    const r = rig({}, [390, 844], [{ id: 'a', title: 'A', content: blocks }]);
    r.menu.open();
    const h = r.view.page?.height ?? 0;
    blocks.push({ type: 'paragraph', text: 'Two.' });
    r.menu.update();
    expect(r.view.page?.height).toBeGreaterThan(h);
  });
});

describe('scrolling', () => {
  it('a drag moves the page and does not tap what it started on', () => {
    const r = rig();
    r.menu.open('rules');
    r.settle();
    r.view.input.down(200, 600, 1, true, 1);
    r.view.input.move(200, 580, 1, 1.016);
    r.view.input.move(200, 480, 1, 1.5);
    r.fake.step(16);
    expect(r.view.scroll).toBeGreaterThan(90);
    expect(r.view.scroll).toBeLessThanOrEqual(120);
    expect(r.fake.holds).toBe(1);
    r.view.input.up(200, 480, 1, 2.5);
    r.settle();
    expect(r.fake.holds).toBe(0);
    const rested = r.view.scroll;
    r.fake.step(16, 10);
    expect(r.view.scroll).toBe(rested);
  });

  it('a flick keeps going, and a finger stops it without tapping', () => {
    const r = rig();
    r.menu.open('settings');
    r.settle();
    r.menu.section.value = 'rules';
    r.view.input.down(200, 600, 1, true, 1);
    for (let i = 1; i <= 6; i++) r.view.input.move(200, 600 - i * 40, 1, 1 + i * 0.008);
    r.view.input.up(200, 360, 1, 1.05);
    r.fake.step(16, 4);
    const moving = r.view.scroll;
    r.fake.step(16, 4);
    expect(r.view.scroll).toBeGreaterThan(moving);
    r.view.input.down(200, 300, 2, true, 2);
    r.view.input.up(200, 300, 2, 2.4);
    const stopped = r.view.scroll;
    r.settle();
    expect(r.view.scroll).toBe(stopped);
  });

  it('stays in range, with a rubber band past the top', () => {
    const r = rig();
    r.menu.open('rules');
    r.settle();
    r.view.input.down(200, 300, 1, true, 1);
    r.view.input.move(200, 320, 1, 1.02);
    r.view.input.move(200, 500, 1, 1.5);
    r.fake.step(16);
    expect(r.view.scroll).toBeLessThan(0);
    expect(r.view.scroll).toBeGreaterThan(-200);
    r.view.input.up(200, 500, 1, 2.5);
    r.settle();
    expect(r.view.scroll).toBe(0);
  });

  it('a wheel scrolls only over the panel', () => {
    const r = rig({}, [1280, 720]);
    r.menu.open('rules');
    r.settle();
    r.view.input.wheel(5, 5, 300, 0);
    r.settle();
    expect(r.view.scroll).toBe(0);
    r.view.input.wheel(640, 360, 300, 0);
    r.settle();
    expect(r.view.scroll).toBe(300);
  });

  it('does not scroll a page that fits', () => {
    const r = rig();
    r.menu.open('settings');
    r.settle();
    r.view.input.wheel(200, 400, 300, 0);
    r.settle();
    expect(r.view.scroll).toBe(0);
  });
});

describe('sliders', () => {
  it('a mouse on the track sets the value at once and drags it', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const box = r.view.page?.controls[1];
    if (!box?.widget) throw new Error('no slider');
    const y = r.at(0, box.widget.y).y;
    const x = (t: number): number => r.at(box.widget ? box.widget.x + box.widget.w * t : 0, 0).x;
    r.view.input.down(x(0.25), y, 1, false, 1);
    expect(r.volume.get()).toBe(0.25);
    r.view.input.move(x(0.8), y + 30, 1, 1.1);
    expect(r.volume.get()).toBe(0.8);
    r.view.input.move(x(2), y, 1, 1.2);
    expect(r.volume.get()).toBe(1);
    r.view.input.up(x(2), y, 1, 1.3);
    r.fake.step(16);
    expect(r.view.states[1]?.value).toBe(1);
    expect(r.view.scroll).toBe(0);
  });

  it('a finger sets it with a tap, or by dragging sideways', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    const box = r.view.page?.controls[1];
    if (!box?.widget) throw new Error('no slider');
    const y = r.at(0, box.widget.y).y;
    const x = (t: number): number => r.at(box.widget ? box.widget.x + box.widget.w * t : 0, 0).x;
    r.view.input.down(x(0.5), y, 1, true, 1);
    expect(r.volume.get()).toBe(0.5);
    r.view.input.move(x(0.7), y + 2, 1, 1.1);
    expect(r.volume.get()).toBe(0.7);
    r.view.input.up(x(0.7), y, 1, 1.2);
    r.tap(x(0.1), y);
    expect(r.volume.get()).toBe(0.1);
  });

  it('runs the other way in a right-to-left menu', () => {
    const r = rig({ dir: 'rtl' });
    r.menu.open();
    r.settle();
    const box = r.view.page?.controls[1];
    if (!box?.widget) throw new Error('no slider');
    const p = r.at(box.widget.x + box.widget.w * 0.25, box.widget.y);
    r.view.input.down(p.x, p.y, 1, false, 1);
    expect(r.volume.get()).toBe(0.75);
  });
});

describe('layout', () => {
  it('lays out again when the stage changes size, and keeps the place', () => {
    const r = rig();
    r.menu.open('rules');
    r.settle();
    expect(r.view.scene?.frame.mode).toBe('fullscreen');
    r.view.input.wheel(100, 400, 400, 0);
    r.settle();
    const narrow = r.view.page;
    r.fake.resize(1280, 720);
    expect(r.view.scene?.frame.mode).toBe('sheet');
    expect(r.view.scene?.frame.nav).toBe('rail');
    expect(r.view.page).not.toBe(narrow);
    expect(r.view.page?.width).toBe(r.view.scene?.frame.column.w);
    expect(r.view.scroll).toBeGreaterThan(0);
    expect(r.view.scroll).toBeLessThanOrEqual(400);
    // Turning the phone back: the same column, the page is laid out again for it.
    r.fake.resize(390, 844);
    expect(r.view.page?.width).toBe(narrow?.width);
  });

  it('stops listening to the stage once closed', () => {
    const r = rig();
    r.menu.open();
    r.settle();
    void r.menu.close();
    r.settle();
    const calls = r.view.calls.length;
    r.fake.resize(800, 600);
    expect(r.view.calls).toHaveLength(calls);
    // And lays out for the new size when it opens again.
    r.menu.open();
    expect(r.view.scene?.frame.width).toBe(800);
  });

  it('reads its direction from the text, and mirrors', () => {
    const arabic: MenuSection[] = [
      { id: 'settings', title: 'الإعدادات', content: [{ type: 'toggle', id: 'sound', label: 'الصوت', value: menuValue(true) }] },
      { id: 'rules', title: 'القواعد', content: [{ type: 'paragraph', text: 'تدفع الرموز من اليسار إلى اليمين.' }] },
    ];
    const r = rig({}, [390, 844], arabic);
    r.menu.open();
    expect(r.view.scene?.dir).toBe('rtl');
    expect(r.view.page?.dir).toBe('rtl');
    expect(r.view.page?.controls[0]?.widget?.x).toBe(0);
    const frame = r.view.scene?.frame;
    expect(frame?.close.x).toBeLessThan(60);
    // The first tab is the rightmost.
    expect(r.view.scene?.tabs[0]?.x).toBeGreaterThan(r.view.scene?.tabs[1]?.x ?? 0);
    r.menu.configure({ dir: 'ltr' });
    expect(r.view.scene?.dir).toBe('ltr');
    expect(r.view.page?.controls[0]?.widget?.x).toBeGreaterThan(200);
  });

  it('takes a theme, a font and a title', () => {
    const r = rig({ title: 'Golden Rush', font: 'Cairo', theme: { color: { accent: 0x00ff00 } } });
    r.menu.open();
    expect(r.view.scene?.title?.text).toBe('GOLDEN RUSH');
    expect(r.view.scene?.theme.font).toBe('Cairo');
    expect(r.view.scene?.theme.color.accent).toBe(0x00ff00);
    expect(r.view.page?.controls[0]?.label?.spec.font).toBe('Cairo');
    r.menu.configure({ font: 'Noto Sans', title: 'Other' });
    expect(r.view.page?.controls[0]?.label?.spec.font).toBe('Noto Sans');
    expect(r.view.scene?.title?.text).toBe('OTHER');
    expect(r.view.scene?.theme.color.accent).toBe(0x00ff00);
  });

  it('honours the safe area it is given', () => {
    const r = rig({ safeArea: { top: 47, bottom: 34 } });
    r.menu.open();
    expect(r.view.scene?.frame.header.y).toBe(47);
    expect(r.view.scene?.frame.padBottom).toBeGreaterThanOrEqual(34);
  });
});

describe('hover', () => {
  it('lights what the mouse is over, and repaints only on a change', () => {
    const r = rig({}, [1280, 720]);
    r.menu.open();
    r.settle();
    const close = r.view.scene?.frame.close;
    if (!close) throw new Error('no close button');
    r.view.input.hover(close.x + 5, close.y + 5);
    r.fake.step(16);
    expect(r.view.chrome?.close.hover).toBe(true);
    expect(r.view.root.cursor).toBe('pointer');
    const paints = r.view.calls.filter((c) => c === 'paintChrome').length;
    r.view.input.hover(close.x + 8, close.y + 8);
    r.fake.step(16);
    expect(r.view.calls.filter((c) => c === 'paintChrome')).toHaveLength(paints);
    const p = rowPoint(r, 'sound');
    r.view.input.hover(p.x, p.y);
    r.fake.step(16);
    expect(r.view.chrome?.close.hover).toBe(false);
    expect(r.view.states[0]?.hover).toBe(-1);
    r.view.input.leave();
    r.fake.step(16);
    expect(r.view.states[0]?.hover).toBeNull();
    expect(r.view.root.cursor).toBe('default');
  });
});
