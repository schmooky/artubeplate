// Building a canvas control of your own from open-slot-ui's logic blocks.
//
// The Silk HUD paints the stock bar. A game that wants a control somewhere else on the canvas (a
// spin button on the reels' frame, a bet pill in the corner, a Spine lever) does not need the
// stock bar's layout: it needs the LOGIC, which is open-slot-ui's headless core (`hud.ui`): the
// spin control that knows when it may fire, the stepper that knows the bet ladder, the values
// that carry the currency. These helpers join one of those blocks to any Pixi display object:
//
//   const lever = pressable(mySpineLever, hud.ui.spin, { onState: (s) => lever.skin.update(s) });
//   const stop = watchSignal(hud.ui.balance.value, (v) => (pill.text = format(v)));
//
// The control stays headless-testable: fire `press()` on what `pressable` returns and assert on
// the logic block, with no renderer.

import type { Container, FederatedPointerEvent } from 'pixi.js';
import type { HudButtonState } from '../spine/types';

/** open-slot-ui's signal, as far as these helpers use it. */
export interface SignalLike<T> {
  get(): T;
  subscribe(fn: (value: T) => void): () => void;
}

/** A logic block that can be pressed: `SpinControl`, `ButtonControl`, an autoplay or panel toggle. */
export interface PressLogic {
  activate?(): void;
  press?(): void;
  toggle?(): void;
  /**
   * May it be pressed now. Absent means always. A signal is followed; a plain value is read again
   * on every change of `state` and of `PressableOptions.watch`, and once more at the press.
   * open-slot-ui's controls have it as a getter derived from their state and the HUD's input lock,
   * so `pressable(view, hud.ui.spin, { watch: [hud.ui.locked] })` follows both.
   */
  interactable?: SignalLike<boolean> | boolean;
  enabled?: SignalLike<boolean> | boolean;
  /** The block's state, when it has one: a change re-reads a plain `interactable`. */
  state?: SignalLike<unknown>;
}

export interface PressableOptions {
  /** Told the look to show whenever it changes. */
  onState?: (state: HudButtonState) => void;
  /** Called after the logic fired. */
  onPress?: () => void;
  /** Cursor over an enabled control. Default 'pointer'. */
  cursor?: string;
  /** More signals that decide whether it may be pressed (the HUD's `ui.locked`): each change re-reads the gate. */
  watch?: ReadonlyArray<SignalLike<unknown>>;
}

export interface Pressable {
  readonly state: HudButtonState;
  /** Fires the logic as a tap would (nothing happens while it is disabled). */
  press(): boolean;
  destroy(): void;
}

/** Calls `fn` with the signal's value now and on every change. Returns the unsubscribe. */
export function watchSignal<T>(signal: SignalLike<T>, fn: (value: T) => void): () => void {
  fn(signal.get());
  return signal.subscribe(fn);
}

const isSignal = (v: unknown): v is SignalLike<unknown> => typeof v === 'object' && v !== null && typeof (v as SignalLike<unknown>).get === 'function' && typeof (v as SignalLike<unknown>).subscribe === 'function';

const fire = (logic: PressLogic): void => {
  if (logic.activate) logic.activate();
  else if (logic.press) logic.press();
  else logic.toggle?.();
};

/** Makes `view` a button for `logic`: pointer states in, the logic's enabled state out. */
export function pressable(view: Container, logic: PressLogic, options: PressableOptions = {}): Pressable {
  // Read through `logic` every time: on an open-slot-ui control `interactable` is a getter.
  const allowed = (): boolean => {
    const gate = logic.interactable ?? logic.enabled;
    return gate === undefined ? true : isSignal(gate) ? !!gate.get() : !!gate;
  };
  let enabled = allowed();
  let over = false;
  let down = false;
  let state: HudButtonState = enabled ? 'idle' : 'disabled';
  const settle = (): void => {
    const next: HudButtonState = !enabled ? 'disabled' : down ? 'pressed' : over ? 'hover' : 'idle';
    if (next === state) return;
    state = next;
    options.onState?.(state);
  };
  const apply = (): void => {
    view.eventMode = enabled ? 'static' : 'none';
    view.cursor = enabled ? (options.cursor ?? 'pointer') : 'default';
    if (!enabled) over = down = false;
    settle();
  };
  const press = (): boolean => {
    // The gate may have closed since the last change this heard of (a lock taken by the host).
    if (enabled !== allowed()) {
      enabled = !enabled;
      apply();
    }
    if (!enabled) return false;
    fire(logic);
    options.onPress?.();
    return true;
  };
  const onOver = (e: FederatedPointerEvent): void => {
    if (e.pointerType !== 'touch') over = true;
    settle();
  };
  const onOut = (): void => {
    over = down = false;
    settle();
  };
  const onDown = (): void => {
    down = true;
    settle();
  };
  const onUp = (): void => {
    const was = down;
    down = false;
    settle();
    if (was) press();
  };
  view.on('pointerover', onOver).on('pointerout', onOut).on('pointerdown', onDown).on('pointerup', onUp).on('pointerupoutside', onOut);
  const reread = (): void => {
    const now = allowed();
    if (now === enabled) return;
    enabled = now;
    apply();
  };
  const gate = logic.interactable ?? logic.enabled;
  const sources: Array<SignalLike<unknown>> = [...(isSignal(gate) ? [gate] : logic.state ? [logic.state] : []), ...(options.watch ?? [])];
  const offs = sources.map((source) => source.subscribe(reread));
  apply();
  options.onState?.(state);
  return {
    get state() {
      return state;
    },
    press,
    destroy() {
      for (const off of offs) off();
      view.off('pointerover', onOver).off('pointerout', onOut).off('pointerdown', onDown).off('pointerup', onUp).off('pointerupoutside', onOut);
    },
  };
}
