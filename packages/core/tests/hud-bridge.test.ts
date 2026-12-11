import { describe, expect, it } from 'vitest';
import { pressable, type SignalLike } from '../src/hud/bridge';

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
      return () => subs.delete(fn);
    },
    count: () => subs.size,
  } satisfies SignalLike<T> & { set(v: T): void; count(): number };
};

const fakeView = () => {
  const handlers = new Map<string, Set<(e: unknown) => void>>();
  const view = {
    eventMode: 'auto',
    cursor: 'default',
    on(name: string, fn: (e: unknown) => void) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name)!.add(fn);
      return view;
    },
    off(name: string, fn: (e: unknown) => void) {
      handlers.get(name)?.delete(fn);
      return view;
    },
    emit: (name: string, e: unknown = {}) => handlers.get(name)?.forEach((fn) => fn(e)),
    listeners: () => [...handlers.values()].reduce((n, set) => n + set.size, 0),
  };
  return view;
};

describe('pressable', () => {
  it('follows a signal gate and fires on a tap', () => {
    const gate = sig(true);
    let fired = 0;
    const states: string[] = [];
    const view = fakeView();
    const p = pressable(view as never, { activate: () => fired++, interactable: gate }, { onState: (s) => states.push(s) });
    view.emit('pointerdown');
    view.emit('pointerup');
    expect(fired).toBe(1);
    gate.set(false);
    expect(p.state).toBe('disabled');
    expect(view.eventMode).toBe('none');
    expect(p.press()).toBe(false);
    expect(fired).toBe(1);
    p.destroy();
    expect(gate.count()).toBe(0);
    expect(view.listeners()).toBe(0);
  });

  it("takes an open-slot-ui control: `interactable` is a getter, re-read on its state and on what it is told to watch", () => {
    const state = sig('idle');
    const locked = sig(false);
    let fired = 0;
    const control = {
      state,
      get interactable() {
        return state.get() !== 'disabled' && !locked.get();
      },
      activate: () => fired++,
    };
    const view = fakeView();
    const p = pressable(view as never, control, { watch: [locked] });
    expect(p.state).toBe('idle');
    state.set('disabled');
    expect(p.state).toBe('disabled');
    state.set('idle');
    expect(p.state).toBe('idle');
    locked.set(true);
    expect(p.state).toBe('disabled');
    locked.set(false);
    expect(p.press()).toBe(true);
    expect(fired).toBe(1);
    p.destroy();
    expect(state.count() + locked.count()).toBe(0);
  });

  it('asks the gate again at the press, so a lock it was not told about still holds', () => {
    let open = true;
    let fired = 0;
    const control = {
      get interactable() {
        return open;
      },
      press: () => fired++,
    };
    const p = pressable(fakeView() as never, control);
    open = false;
    expect(p.press()).toBe(false);
    expect(p.state).toBe('disabled');
    expect(fired).toBe(0);
    open = true;
    expect(p.press()).toBe(true);
    expect(fired).toBe(1);
  });

  it('a block with no gate is always pressable', () => {
    let toggled = 0;
    const p = pressable(fakeView() as never, { toggle: () => toggled++ });
    expect(p.press()).toBe(true);
    expect(toggled).toBe(1);
  });
});
