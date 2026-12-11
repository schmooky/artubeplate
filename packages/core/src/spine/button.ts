// A button whose look is a Spine skeleton: the spin button, a bet stepper, any HUD control that
// should breathe, glow and squash instead of being a drawn shape.
//
//   const spin = new SpineButton(await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas' }), {
//     size: { width: 220, height: 220 },
//     hitArea: 'circle',
//     states: { idle: 'idle', hover: 'hover', pressed: 'pressed', 'stop.idle': 'stop_idle' },
//     transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop' },
//     onPress: () => game.spin(),
//   });
//   spin.mode = 'stop';          // another face of the same skeleton
//   spin.enabled = false;        // the disabled look, no input
//   void spin.oneShot('win');    // a reaction over whatever it shows
//
// The runtime plays animations; it has no idea what a button is. This class is the part in
// between: a small state machine that knows what the pointer is doing, which face (mode) the
// control has and what the game holds it in, and turns each change into one `play` (and at most
// one one-shot before it). The rules, in the order they apply:
//
// 1. What is shown is a (mode, state) pair. The state is the one the game holds (`setState`),
//    else `disabled`, else what the pointer says: `pressed`, `hover` or `idle`.
// 2. A state that is not declared falls back: pressed → hover → idle, hover → idle, anything
//    else → idle. A `disabled` that is not declared is idle, dimmed.
// 3. With a mode, `<mode>.<state>` is looked up before `<state>`, and a face that has anything of
//    its own to show never borrows the plain state on the same track: with only `stop.idle`
//    declared, hovering the stop face shows `stop.idle`, not the play face's `hover`.
// 4. A state on a higher track is laid over the fallback below it, so a glow on track 1 can be
//    shared by every face on track 0. A state without an animation is only a look (skin, slots)
//    over the fallback's animation.
// 5. A transition (`'idle>pressed'`) is a one-shot played first; the state's own animation is
//    queued after it.
//
// It is written against `SpineLike`, not pixi-marrow, so all of this runs under Node with a fake.

import { Circle, Container, Rectangle, type DestroyOptions, type IHitArea } from 'pixi.js';
import type { HudButtonState, SpinePlayOptions, SpineSlotLike, SpineTrackLike, SpineView } from './types';

// ── configuration ───────────────────────────────────────────────────────────
/** What a slot shows while a state lasts. Only the fields given are touched. */
export interface SpineSlotOverride {
  /** The attachment to show, or null for none. */
  attachment?: string | null;
  /** `0xRRGGBB`. */
  tint?: number;
  alpha?: number;
}

/** How one state looks. */
export interface SpineStateSpec {
  /**
   * The animation the button rests in. Leave it out for a state that is only a look (a skin, slot
   * overrides): it is laid over the animation of the state it falls back to.
   */
  animation?: string;
  /** Repeat while the state lasts. Default true. `false` plays once and holds the last frame. */
  loop?: boolean;
  /** Seconds to mix into the animation. Default: the pair's mix (`mixes`), else the button's `mix`. */
  mix?: number;
  /** The track it plays on. Default 0. A state on a higher track is laid over the fallback below it. */
  track?: number;
  /** Playback speed. Default 1. */
  speed?: number;
  /** The skin to wear in this state. Default: the skin the skeleton wore when the button was made. */
  skin?: string;
  /** Slots to change while the state lasts; they go back to what they were when it ends. */
  slots?: Readonly<Record<string, SpineSlotOverride>>;
}

/** A state: its animation's name (looping, on track 0), or the full description. */
export type SpineStateInput = string | SpineStateSpec;

/** A one-shot played on the way from one state to another. */
export interface SpineTransitionSpec {
  animation: string;
  /** Seconds to mix into it. Default: as for a state. */
  mix?: number;
  speed?: number;
  /** The track it plays on. Default: the track of the state it leads to. */
  track?: number;
}

export type SpineTransitionInput = string | SpineTransitionSpec;

/** Where the button is pressable: the rectangle of `size`, the circle inside it, or any Pixi hit area. */
export type SpineHitArea = 'rect' | 'circle' | IHitArea;

export interface SpineButtonOptions {
  /**
   * The size the button was drawn at, in the skeleton's units, around the skeleton's origin. The
   * default hit area is this rectangle, and a HUD scales the button so that it fits its slot.
   */
  size: { width: number; height: number };
  /**
   * The states, by name: `idle`, `hover`, `pressed`, `disabled`, any name of the game's own
   * (`spinning`, `win`), and the same per face as `<mode>.<state>` (`stop.hover`). Plain `idle`
   * is required: everything falls back to it.
   */
  states: { idle: SpineStateInput } & Readonly<Record<string, SpineStateInput>>;
  /**
   * One-shots between states, keyed `'<from>><to>'`. A side is a state (`pressed`), a state of
   * one face (`stop.pressed`), every state of a face (`stop.*`) or anything (`*`). The most
   * specific key wins.
   */
  transitions?: Readonly<Record<string, SpineTransitionInput>>;
  /** Seconds to mix between any two animations. Default 0.1. It becomes the skeleton's `defaultMix`. */
  mix?: number;
  /** Mixes for single pairs of animations (not states), in seconds: `['idle', 'hover', 0.2]`. */
  mixes?: ReadonlyArray<readonly [from: string, to: string, seconds: number]>;
  /** The face it starts with. Default `''`: the plain states. */
  mode?: string;
  /** Default true. */
  enabled?: boolean;
  /**
   * True when the button handles the pointer itself. Default true. False when a host (a HUD)
   * owns the input and only tells the button what to show: it is then invisible to the pointer.
   */
  ownInput?: boolean;
  /** Default `'rect'`. The runtime has no hit test of its own, so this is all the pointer sees. */
  hitArea?: SpineHitArea;
  /** Where the skeleton's origin sits in the button, for a rig that was not drawn around its origin. */
  offset?: { x: number; y: number };
  /** A press: the pointer went down on the button and came up on it. */
  onPress?: (button: SpineButton) => void;
  /**
   * Hold-to-repeat, for a bet stepper: called after `holdDelay`, then every `holdInterval`, for
   * as long as the button is held. A press that repeated at least once does not also call
   * `onPress` when it is let go, so a game gives the same step to both.
   */
  onHold?: (button: SpineButton) => void;
  /** Milliseconds before the first repeat. Default 400. */
  holdDelay?: number;
  /** Milliseconds between repeats. Default 100. */
  holdInterval?: number;
  /** How a disabled button looks when no `disabled` state is declared. Default a grey tint at 60%. */
  disabledLook?: { tint?: number; alpha?: number };
  /** The track `oneShot` plays on. Default: one above the highest track a state uses. */
  overlayTrack?: number;
  /** The Pixi label. Default `'spine-button'`. */
  label?: string;
}

/** Several changes that take effect together, with one transition from the look before to the look after. */
export interface SpineButtonChange {
  mode?: string;
  enabled?: boolean;
  /** The state to hold whatever the pointer does, or null to give the look back to the pointer. */
  state?: string | null;
  /**
   * The pointer state, from a host that owns the input. It turns `ownInput` off, and `'disabled'`
   * is the same as `enabled: false`.
   */
  pointer?: HudButtonState;
}

// ── internals ───────────────────────────────────────────────────────────────
/** The track of a state without an animation: above every real one, so it is laid over them all. */
const LOOK_ONLY = Number.MAX_SAFE_INTEGER;
/** How long `press()` shows the pressed look, in milliseconds: long enough to be seen as a tap. */
const PRESS_FLASH_MS = 120;

interface Spec extends SpineStateSpec {
  /** The key it was declared under: `hover`, `stop.hover`. */
  key: string;
  loop: boolean;
  track: number;
}

interface Layer {
  spec: Spec;
  /** The state of the fallback chain it came from. */
  state: string;
}

/** One side of a transition key. A field left out matches anything. */
interface Side {
  mode?: string;
  state?: string;
}

interface Transition {
  from: Side;
  to: Side;
  spec: SpineTransitionSpec;
}

interface ManagedSlot {
  name: string;
  slot: SpineSlotLike;
  /** What the fields some state overrides held when the button was made. */
  base: SpineSlotOverride;
  /** What the button last wrote. */
  shown: SpineSlotOverride;
}

/** The fields of a Pixi pointer event the button reads. */
interface PointerLike {
  pointerId: number;
  pointerType: string;
  /** The button that changed: 0 is the primary one. */
  button: number;
  /** The buttons held, as a bit mask: 0 is none. */
  buttons: number;
}

function fallbacks(state: string): readonly string[] {
  switch (state) {
    case 'idle':
      return ['idle'];
    case 'hover':
      return ['hover', 'idle'];
    case 'pressed':
      return ['pressed', 'hover', 'idle'];
    default:
      return [state, 'idle'];
  }
}

function parseSide(text: string): Side {
  const t = text.trim();
  const dot = t.indexOf('.');
  const mode = dot < 0 ? '*' : t.slice(0, dot);
  const state = dot < 0 ? t : t.slice(dot + 1);
  const side: Side = {};
  if (mode !== '*') side.mode = mode;
  if (state !== '*') side.state = state;
  return side;
}

const matches = (side: Side, mode: string, state: string): boolean => (side.mode === undefined || side.mode === mode) && (side.state === undefined || side.state === state);

/** How specific a side is: one state of one face, then a whole face, then a state of any face, then anything. */
const weight = (side: Side): number => (side.mode !== undefined ? 2 : 0) + (side.state !== undefined ? 1 : 0);

/** Only the options that are set: a runtime may take a key that is there, whatever its value, as meant. */
function playOptions(track: number, loop: boolean, mix: number | undefined, speed: number | undefined): SpinePlayOptions {
  const o: SpinePlayOptions = { track, loop };
  if (mix !== undefined) o.mix = mix;
  if (speed !== undefined) o.speed = speed;
  return o;
}

function overlay(into: SpineSlotOverride, from: SpineSlotOverride): void {
  if (from.attachment !== undefined) into.attachment = from.attachment;
  if (from.tint !== undefined) into.tint = from.tint;
  if (from.alpha !== undefined) into.alpha = from.alpha;
}

const quote = (names: Iterable<string>): string => [...names].map((n) => `"${n}"`).join(', ');

// ── the button ──────────────────────────────────────────────────────────────
/**
 * A Pixi container, centred on its origin, that wraps one skeleton and drives it from the
 * pointer, a mode and the states the game holds it in.
 *
 * It emits `press` and `hold` (with the button) and `state` (with the state and the mode it now
 * shows). Destroying it destroys the skeleton.
 */
export class SpineButton extends Container {
  readonly spine: SpineView;
  /** The size the button was drawn at, in the skeleton's units. */
  readonly size: { readonly width: number; readonly height: number };
  onPress: ((button: SpineButton) => void) | undefined;
  onHold: ((button: SpineButton) => void) | undefined;

  private readonly specs = new Map<string, Spec>();
  /** Every state name that is declared, in any face. */
  private readonly declared = new Set<string>();
  private readonly transitions: Transition[] = [];
  private readonly mix: number;
  private readonly overlayTrack: number;
  private readonly stateTracks = new Set<number>();
  private readonly disabledLook: { tint: number; alpha: number };
  private readonly holdDelay: number;
  private readonly holdInterval: number;

  // What the button is asked to show.
  private modeName: string;
  private enabledFlag: boolean;
  private heldState: string | null = null;
  private ownsInput = true;
  /** The pointer state a host gave, while it owns the input. */
  private told: Exclude<HudButtonState, 'disabled'> = 'idle';

  // What its own input knows.
  private inside = false;
  /** False for a finger: it is never "over" the button without pressing it. */
  private hovers = false;
  private pressedId: number | null = null;
  private repeated = false;
  private flashing = false;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  // What the skeleton shows.
  private shown: { mode: string; state: string } | null = null;
  /** The state key whose animation each track plays (or has queued behind a transition). */
  private readonly playing = new Map<number, string>();
  /** Counts the commands per track, so that a finished one-shot can tell it is still the last. */
  private readonly epochs = new Map<number, number>();
  private readonly usesSkins: boolean;
  private readonly baseSkin: string | null;
  private wornSkin: string | null;
  private readonly managed: ManagedSlot[] = [];
  private undimmed: { tint: number; alpha: number } | null = null;

  constructor(spine: SpineView, options: SpineButtonOptions) {
    super({ label: options.label ?? 'spine-button' });
    this.spine = spine;
    this.size = { width: options.size.width, height: options.size.height };
    this.onPress = options.onPress;
    this.onHold = options.onHold;
    this.mix = options.mix ?? 0.1;
    this.holdDelay = options.holdDelay ?? 400;
    this.holdInterval = options.holdInterval ?? 100;
    this.disabledLook = { tint: options.disabledLook?.tint ?? 0x808080, alpha: options.disabledLook?.alpha ?? 0.6 };
    this.modeName = options.mode ?? '';
    this.enabledFlag = options.enabled ?? true;

    for (const [key, input] of Object.entries(options.states)) {
      const given: SpineStateSpec = typeof input === 'string' ? { animation: input } : input;
      const spec: Spec = { ...given, key, loop: given.loop ?? true, track: given.animation === undefined ? LOOK_ONLY : (given.track ?? 0) };
      this.specs.set(key, spec);
      this.declared.add(key.slice(key.indexOf('.') + 1));
      if (spec.animation !== undefined) this.stateTracks.add(spec.track);
    }
    for (const [key, input] of Object.entries(options.transitions ?? {})) {
      const sides = key.split('>');
      if (sides.length !== 2) throw new Error(`SpineButton: the transition "${key}" is not of the form "<from>><to>", such as "idle>pressed" or "*>disabled".`);
      const spec: SpineTransitionSpec = typeof input === 'string' ? { animation: input } : input;
      this.transitions.push({ from: parseSide(sides[0] ?? ''), to: parseSide(sides[1] ?? ''), spec });
      if (spec.track !== undefined) this.stateTracks.add(spec.track);
    }
    this.check(options);
    this.overlayTrack = options.overlayTrack ?? Math.max(...this.stateTracks) + 1;

    // The skeleton's own mixing does the blending: one default, and the pairs that differ.
    spine.defaultMix = this.mix;
    for (const [from, to, seconds] of options.mixes ?? []) spine.setMix(from, to, seconds);

    // The looks are restored from what the skeleton wears now, before anything plays.
    this.usesSkins = [...this.specs.values()].some((s) => s.skin !== undefined);
    this.baseSkin = this.usesSkins ? spine.skin : null;
    this.wornSkin = this.baseSkin;
    const fields = new Map<string, SpineSlotOverride>();
    for (const spec of this.specs.values()) {
      for (const [name, override] of Object.entries(spec.slots ?? {})) {
        const seen = fields.get(name) ?? {};
        overlay(seen, override);
        fields.set(name, seen);
      }
    }
    for (const [name, seen] of fields) {
      const slot = spine.slot(name);
      const base: SpineSlotOverride = {};
      if (seen.attachment !== undefined) base.attachment = slot.attachment;
      if (seen.tint !== undefined) base.tint = slot.tint;
      if (seen.alpha !== undefined) base.alpha = slot.alpha;
      this.managed.push({ name, slot, base, shown: { ...base } });
    }

    if (options.offset) spine.position.set(options.offset.x, options.offset.y);
    this.addChild(spine);

    const { width, height } = this.size;
    const area = options.hitArea ?? 'rect';
    this.hitArea = area === 'rect' ? new Rectangle(-width / 2, -height / 2, width, height) : area === 'circle' ? new Circle(0, 0, Math.min(width, height) / 2) : area;
    // The hit area is the whole button: nothing inside the skeleton is a target of its own.
    this.interactiveChildren = false;
    this.on('pointerover', this.onOver, this);
    this.on('pointerout', this.onOut, this);
    this.on('pointerdown', this.onDown, this);
    this.on('pointerup', this.onUp, this);
    this.on('pointerupoutside', this.onUpOutside, this);
    this.on('pointercancel', this.onCancel, this);
    this.takeInput(options.ownInput ?? true);

    this.refresh();
  }

  // ── what the game sets ────────────────────────────────────────────────────
  /** The face: `'play'`, `'stop'`, `'auto'`, anything the states are declared for. `''` is the plain states. */
  get mode(): string {
    return this.modeName;
  }
  set mode(value: string) {
    this.change({ mode: value });
  }

  /** A disabled button ignores the pointer and `press()`, and shows the disabled look. */
  get enabled(): boolean {
    return this.enabledFlag;
  }
  set enabled(value: boolean) {
    this.change({ enabled: value });
  }

  /** The state it shows now: the held one, else `disabled`, `pressed`, `hover` or `idle`. */
  get state(): string {
    return this.heldState ?? this.pointerState;
  }

  /** What the pointer and `enabled` say, whatever state is held over it. */
  get pointerState(): HudButtonState {
    if (!this.enabledFlag) return 'disabled';
    if (!this.ownsInput) return this.told;
    if (this.flashing || (this.pressedId !== null && this.inside)) return 'pressed';
    return this.inside && this.hovers ? 'hover' : 'idle';
  }

  /** True when a state of this name is declared, for any face. */
  hasState(name: string): boolean {
    return this.declared.has(name);
  }

  /**
   * Hold a declared state (`'spinning'`, `'win'`) whatever the pointer does, until `setState(null)`
   * gives the look back to the pointer. Input still works while it is held, if the button is enabled.
   */
  setState(name: string | null): void {
    this.change({ state: name });
  }

  /**
   * Change several things at once. Each setter alone starts its own transition, and the next one
   * replaces it: `mode = 'stop'` followed by `enabled = false` never shows the morph to the stop
   * face. One call here is one change, and takes the one transition that fits it best.
   */
  change(next: SpineButtonChange): void {
    if (this.destroyed) return;
    if (typeof next.state === 'string' && !this.declared.has(next.state)) {
      throw new Error(`SpineButton: no state "${next.state}" is declared. The declared states are ${quote(this.declared)}.`);
    }
    if (next.mode !== undefined) this.modeName = next.mode;
    if (next.state !== undefined) this.heldState = next.state;
    if (next.pointer !== undefined) {
      if (this.ownsInput) this.takeInput(false);
      this.enabledFlag = next.pointer !== 'disabled';
      if (next.pointer !== 'disabled') this.told = next.pointer;
    }
    if (next.enabled !== undefined) this.enabledFlag = next.enabled;
    if (!this.enabledFlag) this.cancelPress();
    this.cursor = this.ownsInput && this.enabledFlag ? 'pointer' : 'default';
    this.refresh();
  }

  /**
   * True when the button handles the pointer itself. Set it to false for a host that owns the
   * input (see `spineButtonSkin`): the button then takes no part in hit testing at all, so it
   * cannot swallow the events of the host's own target under it.
   */
  get ownInput(): boolean {
    return this.ownsInput;
  }
  set ownInput(value: boolean) {
    if (this.destroyed || value === this.ownsInput) return;
    this.takeInput(value);
    this.refresh();
  }

  /**
   * A press from code: a key binding, a test. It calls `onPress` and emits `press` as a pointer
   * press does, and shows the pressed look for a moment. Returns false, and does nothing, while
   * the button is disabled.
   */
  press(): boolean {
    if (this.destroyed || !this.enabledFlag) return false;
    // A host that owns the input also owns the pressed look: it says `pressed` itself.
    if (this.ownsInput) {
      this.flashing = true;
      if (this.flashTimer !== null) clearTimeout(this.flashTimer);
      this.flashTimer = setTimeout(() => {
        this.flashTimer = null;
        this.flashing = false;
        this.refresh();
      }, PRESS_FLASH_MS);
      this.refresh();
    }
    this.firePress();
    return true;
  }

  /**
   * Play a reaction over whatever the button shows (a win flash, a nudge), on the overlay track.
   * The state underneath goes on, and shows again when the reaction has played. Resolves with why
   * it ended: `'complete'` when it played to its end.
   */
  oneShot(animation: string, options: { track?: number; mix?: number; speed?: number } = {}): Promise<string> {
    if (this.destroyed) return Promise.resolve('destroyed');
    const track = options.track ?? this.overlayTrack;
    if (this.stateTracks.has(track)) throw new Error(`SpineButton: track ${track} belongs to the states. A reaction plays on a track above them: the overlay track is ${this.overlayTrack}.`);
    const handle = this.spine.play(animation, playOptions(track, false, options.mix, options.speed));
    return this.releaseAfter(handle, track, options.mix ?? this.mix);
  }

  /**
   * Ends the timers, drops the listeners and the callbacks, and destroys the skeleton with the
   * button. Pass `{ children: false }` to keep the skeleton, for a pool.
   */
  override destroy(options: DestroyOptions = { children: true }): void {
    if (this.destroyed) return;
    this.cancelPress();
    if (this.flashTimer !== null) clearTimeout(this.flashTimer);
    this.flashTimer = null;
    this.onPress = undefined;
    this.onHold = undefined;
    // Pixi's own destroy removes every listener, the pointer ones above and the game's.
    super.destroy(options);
  }

  // ── input ─────────────────────────────────────────────────────────────────
  private takeInput(own: boolean): void {
    this.ownsInput = own;
    this.cancelPress();
    this.inside = false;
    this.told = 'idle';
    // 'none', not 'passive': the host's hit target lies under the button, and must get the events.
    this.eventMode = own ? 'static' : 'none';
    this.cursor = own && this.enabledFlag ? 'pointer' : 'default';
  }

  /**
   * True for an over or an out of another pointer than the one that presses the button right now:
   * a second finger, or a mouse under a hand, says nothing about that press.
   *
   * A press whose pointer is off the button is given up instead. That pointer may never be heard
   * of again: Pixi reports no `pointercancel`, so a touch the system took away ends as a
   * `pointerout` and nothing more.
   */
  private foreign(e: PointerLike): boolean {
    if (this.pressedId === null || e.pointerId === this.pressedId) return false;
    if (this.inside) return true;
    this.cancelPress();
    return false;
  }

  private onOver(e: PointerLike): void {
    if (this.foreign(e)) return;
    // The pressing pointer is back with no button held: it was let go where nothing told us.
    if (this.pressedId !== null && e.buttons === 0) this.cancelPress();
    this.inside = true;
    // A finger cannot hover. Its `pointerover` arrives with the touch, and on some webviews the
    // `pointerout` after it never does: counting it as a hover leaves the button lit for good.
    this.hovers = e.pointerType !== 'touch';
    if (this.pressedId !== null) this.startHold();
    this.refresh();
  }

  private onOut(e: PointerLike): void {
    if (this.foreign(e)) return;
    this.inside = false;
    // Dragged off with the pointer still down: the press is kept (coming back shows it again, as a
    // native button does), but nothing repeats while the pointer is elsewhere.
    this.stopHold();
    this.refresh();
  }

  private onDown(e: PointerLike): void {
    if (!this.enabledFlag || e.button > 0) return;
    // The newest pointer owns the press, whatever became of an earlier one: a press that waits for
    // a release which never comes (see `foreign`) would leave the button dead.
    this.pressedId = e.pointerId;
    // Set here too: a press can arrive with no `pointerover` before it (touch events without
    // pointer events, a button that appeared under a resting pointer).
    this.inside = true;
    this.hovers = e.pointerType !== 'touch';
    this.repeated = false;
    this.startHold();
    this.refresh();
  }

  private onUp(e: PointerLike): void {
    if (e.pointerId !== this.pressedId) return;
    const fire = this.inside && !this.repeated;
    this.cancelPress();
    // The handler runs before the look is brought up to date, so that what it changes (the mode,
    // `enabled`) and the release are one change with one transition.
    try {
      if (fire) this.firePress();
    } finally {
      this.refresh();
    }
  }

  private onUpOutside(e: PointerLike): void {
    if (e.pointerId !== this.pressedId) return;
    this.inside = false;
    this.cancelPress();
    this.refresh();
  }

  /** Pixi 8.23 maps no DOM `pointercancel` to this event (see `foreign`); it is handled for the day it does. */
  private onCancel(e: PointerLike): void {
    if (e.pointerId !== this.pressedId) return;
    this.cancelPress();
    this.refresh();
  }

  private cancelPress(): void {
    this.pressedId = null;
    this.stopHold();
  }

  private firePress(): void {
    this.onPress?.(this);
    this.emit('press', this);
  }

  private startHold(): void {
    this.stopHold();
    // Nothing to repeat: no timer, and letting go is a plain press however long it was held.
    if (!this.onHold && this.listenerCount('hold') === 0) return;
    const tick = (): void => {
      this.repeated = true;
      // The next one is set first, so that a handler which disables the button also ends the repeat.
      this.holdTimer = setTimeout(tick, this.holdInterval);
      this.onHold?.(this);
      this.emit('hold', this);
    };
    this.holdTimer = setTimeout(tick, this.holdDelay);
  }

  private stopHold(): void {
    if (this.holdTimer !== null) clearTimeout(this.holdTimer);
    this.holdTimer = null;
  }

  // ── from a (mode, state) pair to the skeleton ─────────────────────────────
  /** Bring the skeleton in line with what the button is asked to show. Does nothing when that did not change. */
  private refresh(): void {
    if (this.destroyed) return;
    const mode = this.modeName;
    const state = this.state;
    const before = this.shown;
    if (before && before.mode === mode && before.state === state) return;
    this.shown = { mode, state };
    const layers = this.resolve(mode, state);
    this.wear(layers);
    this.animate(layers, before ? this.transitionFor(before, this.shown) : undefined);
    this.dim(state === 'disabled' && !layers.some((l) => l.state === 'disabled'));
    if (before) this.emit('state', state, mode, this);
  }

  /** The states to show for a pair, bottom track first. See rules 2 to 4 at the top of the file. */
  private resolve(mode: string, state: string): Layer[] {
    const found: Array<Layer & { own: boolean }> = [];
    for (const name of fallbacks(state)) {
      const own = mode ? this.specs.get(`${mode}.${name}`) : undefined;
      if (own) found.push({ spec: own, state: name, own: true });
      const plain = this.specs.get(name);
      if (plain) found.push({ spec: plain, state: name, own: false });
    }
    // A face keeps its tracks to itself: where it has anything to show, the plain states stay out.
    const ownTracks = new Set(found.filter((f) => f.own).map((f) => f.spec.track));
    const layers: Layer[] = [];
    let lowest = Infinity;
    for (const f of found) {
      if ((!f.own && ownTracks.has(f.spec.track)) || f.spec.track >= lowest) continue;
      layers.unshift({ spec: f.spec, state: f.state });
      lowest = f.spec.track;
    }
    return layers;
  }

  private transitionFor(from: { mode: string; state: string }, to: { mode: string; state: string }): SpineTransitionSpec | undefined {
    let best: Transition | undefined;
    for (const t of this.transitions) {
      if (!matches(t.from, from.mode, from.state) || !matches(t.to, to.mode, to.state)) continue;
      // The more specific pair wins; of two that are equally specific, the one that names where it leads.
      if (!best || weight(t.from) + weight(t.to) > weight(best.from) + weight(best.to) || (weight(t.from) + weight(t.to) === weight(best.from) + weight(best.to) && weight(t.to) > weight(best.to))) best = t;
    }
    return best?.spec;
  }

  /** The skin and the slots of the layers, the upper ones over the lower. */
  private wear(layers: readonly Layer[]): void {
    let reset = false;
    if (this.usesSkins) {
      let skin = this.baseSkin;
      for (const { spec } of layers) if (spec.skin !== undefined) skin = spec.skin;
      if (skin !== this.wornSkin) {
        this.spine.skin = skin;
        this.wornSkin = skin;
        // A skin change puts every slot back into its setup pose, so the overrides are written again.
        reset = true;
      }
    }
    for (const m of this.managed) {
      const want: SpineSlotOverride = { ...m.base };
      for (const { spec } of layers) {
        const override = spec.slots?.[m.name];
        if (override) overlay(want, override);
      }
      if (reset) m.shown = { ...m.base };
      // Only what changed is written: an untouched slot stays the animation's to key.
      if (want.attachment !== undefined && want.attachment !== m.shown.attachment) m.slot.attachment = want.attachment;
      if (want.tint !== undefined && want.tint !== m.shown.tint) m.slot.tint = want.tint;
      if (want.alpha !== undefined && want.alpha !== m.shown.alpha) m.slot.alpha = want.alpha;
      m.shown = want;
    }
  }

  private animate(layers: readonly Layer[], transition: SpineTransitionSpec | undefined): void {
    const wanted = new Map<number, Spec & { animation: string }>();
    for (const { spec } of layers) {
      const { animation } = spec;
      if (animation !== undefined) wanted.set(spec.track, { ...spec, animation });
    }
    const via = transition ? (transition.track ?? Math.max(...wanted.keys())) : undefined;

    // Tracks of the look before that the new one has no use for fade out to what is below them.
    for (const track of [...this.playing.keys()]) {
      if (wanted.has(track) || track === via) continue;
      this.spine.stop({ track, mix: this.mix });
      this.bump(track);
      this.playing.delete(track);
    }

    if (transition && via !== undefined) {
      const handle = this.spine.play(transition.animation, playOptions(via, false, transition.mix, transition.speed));
      const after = wanted.get(via);
      if (after) {
        this.spine.queue(after.animation, playOptions(via, after.loop, after.mix, after.speed));
        this.bump(via);
        this.playing.set(via, after.key);
      } else {
        // Nothing rests on this track in the new state: the one-shot plays out, then lets go of it.
        this.playing.delete(via);
        void this.releaseAfter(handle, via, this.mix);
      }
    }

    for (const [track, spec] of wanted) {
      // A track that already plays this state is left alone: playing it again would restart the loop.
      if (track === via || this.playing.get(track) === spec.key) continue;
      this.spine.play(spec.animation, playOptions(track, spec.loop, spec.mix, spec.speed));
      this.bump(track);
      this.playing.set(track, spec.key);
    }
  }

  private bump(track: number): number {
    const epoch = (this.epochs.get(track) ?? 0) + 1;
    this.epochs.set(track, epoch);
    return epoch;
  }

  /**
   * Free a track once a one-shot on it has played to its end. An animation that does not loop
   * holds its last frame and keeps covering the tracks below until its track is stopped. Nothing
   * happens when something else took the track in the meantime.
   */
  private releaseAfter(handle: SpineTrackLike, track: number, mix: number): Promise<string> {
    const epoch = this.bump(track);
    return handle.finished.then((end) => {
      if (end === 'complete' && !this.destroyed && this.epochs.get(track) === epoch) {
        this.spine.stop({ track, mix });
        this.bump(track);
      }
      return end;
    });
  }

  /** The stand-in for a `disabled` state: the whole skeleton greyed, and given back as it was. */
  private dim(on: boolean): void {
    if (on === (this.undimmed !== null)) return;
    if (on) {
      this.undimmed = { tint: this.spine.tint, alpha: this.spine.alpha };
      this.spine.tint = this.disabledLook.tint;
      this.spine.alpha = this.disabledLook.alpha;
    } else if (this.undimmed) {
      this.spine.tint = this.undimmed.tint;
      this.spine.alpha = this.undimmed.alpha;
      this.undimmed = null;
    }
  }

  /**
   * A misspelled name would otherwise throw at the first hover or the first disable, in front of
   * a player. With the skeleton's own list of names at hand, every one is checked here, at once.
   */
  private check(options: SpineButtonOptions): void {
    const idle = this.specs.get('idle');
    if (!idle || idle.animation === undefined) throw new Error('SpineButton: `states.idle` needs an animation. Every other state falls back to it.');
    const info = this.spine.info;
    if (!info) return;
    const animations = new Set(info.animations.map((a) => a.name));
    const problems: string[] = [];
    const animation = (name: string | undefined, where: string): void => {
      if (name !== undefined && !animations.has(name)) problems.push(`no animation "${name}" (${where})`);
    };
    for (const spec of this.specs.values()) {
      animation(spec.animation, `state "${spec.key}"`);
      if (spec.skin !== undefined && !info.skins.includes(spec.skin)) problems.push(`no skin "${spec.skin}" (state "${spec.key}")`);
      for (const slot of Object.keys(spec.slots ?? {})) if (!info.slots.includes(slot)) problems.push(`no slot "${slot}" (state "${spec.key}")`);
    }
    for (const [key, input] of Object.entries(options.transitions ?? {})) animation(typeof input === 'string' ? input : input.animation, `transition "${key}"`);
    for (const [from, to] of options.mixes ?? []) {
      animation(from, 'mixes');
      animation(to, 'mixes');
    }
    if (problems.length > 0) throw new Error(`SpineButton: the skeleton has ${problems.join(', ')}. Its animations are ${quote(animations)}.`);
  }
}
