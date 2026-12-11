import { describe, it, expect, vi, afterEach } from 'vitest';
// Pixi's event mixin is part of its browser bundle only: loaded by hand here, so that the buttons
// below are hit-tested and sent their events by Pixi's own EventBoundary, with no renderer.
import 'pixi.js/events';
import { Container, EventBoundary, FederatedPointerEvent, Rectangle } from 'pixi.js';
import { SpineButton, type SpineButtonOptions } from '../src/spine/button';
import { spineButtonSkin } from '../src/spine/hud-skin';
import type { SpineLike, SpinePlayOptions, SpineSlotLike, SpineTrackLike } from '../src/spine/types';

// ── a skeleton that only writes down what it is told ────────────────────────
type Call = { op: 'play' | 'queue'; animation: string } & SpinePlayOptions;
type Stop = { op: 'stop'; track?: number; mix?: number };

class FakeTrack implements SpineTrackLike {
  readonly finished: Promise<string>;
  end: (reason: string) => void = () => undefined;
  constructor() {
    this.finished = new Promise((resolve) => (this.end = resolve));
  }
}

class FakeSpine extends Container implements SpineLike {
  log: Array<Call | Stop> = [];
  tracks: FakeTrack[] = [];
  mixes: Array<[string, string, number]> = [];
  defaultMix = 0;
  info?: SpineLike['info'];
  skinWrites: Array<string | null> = [];
  private skinName: string | null = null;
  private readonly slots = new Map<string, SpineSlotLike>();

  play(animation: string, options: SpinePlayOptions = {}): FakeTrack {
    this.log.push({ op: 'play', animation, ...options });
    return this.track();
  }
  queue(animation: string, options: SpinePlayOptions = {}): FakeTrack {
    this.log.push({ op: 'queue', animation, ...options });
    return this.track();
  }
  stop(options: { track?: number; mix?: number } = {}): void {
    this.log.push({ op: 'stop', ...options });
  }
  setMix(from: string, to: string, seconds: number): void {
    this.mixes.push([from, to, seconds]);
  }
  slot(name: string): SpineSlotLike {
    let slot = this.slots.get(name);
    if (!slot) this.slots.set(name, (slot = { attachment: `${name}-setup`, tint: 0xffffff, alpha: 1 }));
    return slot;
  }
  get skin(): string | null {
    return this.skinName;
  }
  set skin(name: string | null) {
    this.skinWrites.push(name);
    if (name === this.skinName) return;
    this.skinName = name;
    // As pixi-marrow does: another skin puts the slots back into their setup pose.
    for (const [slotName, slot] of this.slots) Object.assign(slot, { attachment: `${slotName}-setup`, tint: 0xffffff, alpha: 1 });
  }

  /** What was asked since the last call, as `op animation@track` words. */
  take(): string[] {
    const words = this.log.map((c) => (c.op === 'stop' ? `stop@${c.track}` : `${c.op} ${c.animation}@${c.track}${c.loop ? ' loop' : ''}`));
    this.log = [];
    return words;
  }
  private track(): FakeTrack {
    const t = new FakeTrack();
    this.tracks.push(t);
    return t;
  }
}

const SIZE = { width: 200, height: 100 };
const flush = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};

function make(options: Partial<SpineButtonOptions> & Pick<SpineButtonOptions, 'states'>, spine = new FakeSpine()): { spine: FakeSpine; button: SpineButton } {
  const button = new SpineButton(spine, { size: SIZE, ...options });
  return { spine, button };
}

// ── a pointer, through Pixi's own event boundary ────────────────────────────
// Nothing is rendered, so no world transform is ever computed: the button stays at the origin and
// "on" is the origin, "off" a point far outside its hit area.
interface Pointer {
  over(): void;
  move(where: 'on' | 'off'): void;
  down(): void;
  up(where?: 'on' | 'off'): void;
  /** What a browser sends after a touch ends or is cancelled: Pixi turns its `pointerleave` into this. */
  leave(): void;
  /** The button is let go where no event tells of it. */
  lose(): void;
}

function stageWith(...children: Container[]): { stage: Container; pointer: (type: 'mouse' | 'touch', id?: number) => Pointer } {
  const stage = new Container();
  stage.addChild(...children);
  const boundary = new EventBoundary(stage);
  const pointer = (type: 'mouse' | 'touch', id = type === 'mouse' ? 1 : 7): Pointer => {
    let held = false;
    const send = (name: string, where: 'on' | 'off'): void => {
      const e = new FederatedPointerEvent(boundary);
      e.type = name;
      e.global.set(where === 'on' ? 0 : 5000, where === 'on' ? 0 : 5000);
      e.pointerId = id;
      e.pointerType = type;
      e.button = 0;
      e.buttons = held ? 1 : 0;
      boundary.mapEvent(e);
    };
    return {
      over: () => send('pointerover', 'on'),
      move: (where) => send('pointermove', where),
      down: () => {
        held = true;
        send('pointerdown', 'on');
      },
      up: (where = 'on') => {
        held = false;
        send('pointerup', where);
      },
      leave: () => send('pointerout', 'on'),
      lose: () => {
        held = false;
      },
    };
  };
  return { stage, pointer };
}

afterEach(() => {
  vi.useRealTimers();
});

// ── states ──────────────────────────────────────────────────────────────────
describe('SpineButton: states', () => {
  it('starts in idle, looping on track 0, and sets the mixes on the skeleton', () => {
    const { spine, button } = make({ states: { idle: 'idle_loop' }, mix: 0.25, mixes: [['idle_loop', 'hover_loop', 0.4]] });
    expect(spine.log).toEqual([{ op: 'play', animation: 'idle_loop', track: 0, loop: true }]);
    expect(spine.defaultMix).toBe(0.25);
    expect(spine.mixes).toEqual([['idle_loop', 'hover_loop', 0.4]]);
    expect(button.state).toBe('idle');
    expect(button.children).toContain(spine);
  });

  it('maps each state to its animation, with the options of the state', () => {
    const { spine, button } = make({
      states: { idle: 'idle', hover: { animation: 'glow', loop: true, mix: 0.3, speed: 2 }, pressed: { animation: 'squash', loop: false }, disabled: 'grey' },
    });
    const { pointer } = stageWith(button);
    const mouse = pointer('mouse');
    spine.take();
    mouse.move('on');
    expect(button.state).toBe('hover');
    expect(spine.log.pop()).toEqual({ op: 'play', animation: 'glow', track: 0, loop: true, mix: 0.3, speed: 2 });
    mouse.down();
    expect(button.state).toBe('pressed');
    expect(spine.log.pop()).toEqual({ op: 'play', animation: 'squash', track: 0, loop: false });
    button.enabled = false;
    expect(button.state).toBe('disabled');
    expect(spine.log.pop()).toEqual({ op: 'play', animation: 'grey', track: 0, loop: true });
  });

  it('falls back: pressed → hover → idle, hover → idle', () => {
    const onlyIdle = make({ states: { idle: 'idle' } });
    const a = stageWith(onlyIdle.button).pointer('mouse');
    onlyIdle.spine.take();
    a.move('on');
    a.down();
    expect(onlyIdle.button.state).toBe('pressed');
    // The idle loop is what both show, and it is not started again.
    expect(onlyIdle.spine.take()).toEqual([]);

    const noPressed = make({ states: { idle: 'idle', hover: 'hover' } });
    const b = stageWith(noPressed.button).pointer('mouse');
    noPressed.spine.take();
    b.move('on');
    b.down();
    expect(noPressed.spine.take()).toEqual(['play hover@0 loop']);
  });

  it('shows an undeclared disabled as idle, dimmed, and gives the skeleton back as it was', () => {
    const { spine, button } = make({ states: { idle: 'idle' }, disabledLook: { tint: 0x444444, alpha: 0.5 } });
    spine.tint = 0xffeedd;
    spine.take();
    button.enabled = false;
    expect(spine.take()).toEqual([]);
    expect(spine.tint).toBe(0x444444);
    expect(spine.alpha).toBe(0.5);
    button.enabled = true;
    expect(spine.tint).toBe(0xffeedd);
    expect(spine.alpha).toBe(1);
  });

  it('does not dim a button that declares its own disabled state', () => {
    const { spine, button } = make({ states: { idle: 'idle', disabled: 'grey' } });
    button.enabled = false;
    expect(spine.tint).toBe(0xffffff);
    expect(spine.alpha).toBe(1);
  });

  it('holds a custom state over the pointer until it is released', () => {
    const { spine, button } = make({ states: { idle: 'idle', hover: 'hover', spinning: 'spin_loop' } });
    const mouse = stageWith(button).pointer('mouse');
    spine.take();
    button.setState('spinning');
    expect(button.state).toBe('spinning');
    expect(spine.take()).toEqual(['play spin_loop@0 loop']);
    mouse.move('on');
    expect(button.state).toBe('spinning');
    expect(button.pointerState).toBe('hover');
    expect(spine.take()).toEqual([]);
    // It wins over disabled too: the game asked for this look.
    button.enabled = false;
    expect(spine.take()).toEqual([]);
    button.enabled = true;
    button.setState(null);
    expect(button.state).toBe('hover');
    expect(spine.take()).toEqual(['play hover@0 loop']);
  });

  it('refuses a state nobody declared, and names the ones there are', () => {
    const { button } = make({ states: { idle: 'idle', 'auto.spinning': 'spin' } });
    expect(button.hasState('spinning')).toBe(true);
    expect(button.hasState('win')).toBe(false);
    expect(() => button.setState('win')).toThrow(/no state "win".*"idle", "spinning"/);
  });

  it('emits `state` with what it now shows', () => {
    const { button } = make({ states: { idle: 'idle' } });
    const seen: string[] = [];
    button.on('state', (state: string, mode: string) => seen.push(`${mode}/${state}`));
    button.mode = 'stop';
    button.enabled = false;
    button.enabled = false;
    expect(seen).toEqual(['stop/idle', 'stop/disabled']);
  });
});

// ── modes ───────────────────────────────────────────────────────────────────
describe('SpineButton: modes', () => {
  const faces = { idle: 'play_idle', hover: 'play_hover', pressed: 'play_pressed', 'stop.idle': 'stop_idle', 'stop.hover': 'stop_hover' } as const;

  it('looks up <mode>.<state> before <state>', () => {
    const { spine, button } = make({ states: faces });
    const mouse = stageWith(button).pointer('mouse');
    spine.take();
    mouse.move('on');
    expect(spine.take()).toEqual(['play play_hover@0 loop']);
    button.mode = 'stop';
    expect(button.mode).toBe('stop');
    expect(spine.take()).toEqual(['play stop_hover@0 loop']);
    mouse.move('off');
    expect(spine.take()).toEqual(['play stop_idle@0 loop']);
    button.mode = '';
    expect(spine.take()).toEqual(['play play_idle@0 loop']);
  });

  it('stays in the face when the face lacks the state: stop.pressed → stop.hover, never the play face', () => {
    const { spine, button } = make({ states: faces });
    const mouse = stageWith(button).pointer('mouse');
    button.mode = 'stop';
    mouse.move('on');
    spine.take();
    mouse.down();
    expect(button.state).toBe('pressed');
    expect(spine.take()).toEqual([]); // still stop_hover, not play_pressed
  });

  it('uses the plain states for a mode that declares nothing', () => {
    const { spine, button } = make({ states: faces, mode: 'auto' });
    expect(spine.take()).toEqual(['play play_idle@0 loop']);
    expect(button.mode).toBe('auto');
  });

  it('starts in the mode it is given', () => {
    const { spine } = make({ states: faces, mode: 'stop' });
    expect(spine.take()).toEqual(['play stop_idle@0 loop']);
  });

  it('dims the face’s idle rather than borrow a plain disabled', () => {
    const { spine, button } = make({ states: { ...faces, disabled: 'play_grey' }, mode: 'stop' });
    spine.take();
    button.enabled = false;
    expect(spine.take()).toEqual([]);
    expect(spine.alpha).toBe(0.6);
    button.change({ mode: '' });
    expect(spine.take()).toEqual(['play play_grey@0 loop']);
    expect(spine.alpha).toBe(1);
  });
});

// ── tracks and looks ────────────────────────────────────────────────────────
describe('SpineButton: tracks, skins and slots', () => {
  it('lays a state on a higher track over the fallback below it, and fades it out afterwards', () => {
    const { spine, button } = make({
      mix: 0.2,
      states: { idle: 'body', 'stop.idle': 'stop_body', hover: { animation: 'glow', track: 1 }, pressed: { animation: 'squash', track: 1, loop: false } },
    });
    const mouse = stageWith(button).pointer('mouse');
    spine.take();
    mouse.move('on');
    expect(spine.take()).toEqual(['play glow@1 loop']); // the body goes on underneath
    mouse.down();
    expect(spine.take()).toEqual(['play squash@1']);
    // The glow is shared by the faces: only the body changes with the mode.
    mouse.up();
    button.mode = 'stop';
    expect(spine.take()).toEqual(['play glow@1 loop', 'play stop_body@0 loop']);
    mouse.move('off');
    expect(spine.log).toEqual([{ op: 'stop', track: 1, mix: 0.2 }]);
  });

  it('does not lay a fallback from a higher track over the state itself', () => {
    const { spine, button } = make({ mix: 0.2, states: { idle: 'body', hover: { animation: 'glow', track: 1 }, pressed: 'squashed' } });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    spine.take();
    mouse.down(); // pressed is a whole look on track 0: the glow goes
    expect(spine.take()).toEqual(['stop@1', 'play squashed@0 loop']);
    mouse.up();
    expect(spine.take()).toEqual(['play body@0 loop', 'play glow@1 loop']);
  });

  it('treats a state without an animation as a look over the fallback', () => {
    const { spine, button } = make({ states: { idle: 'idle', disabled: { slots: { icon: { tint: 0x555555, alpha: 0.4 } } } } });
    const icon = spine.slot('icon');
    spine.take();
    button.enabled = false;
    expect(spine.take()).toEqual([]);
    expect(icon).toEqual({ attachment: 'icon-setup', tint: 0x555555, alpha: 0.4 });
    // Its own disabled look: the whole skeleton is not dimmed as well.
    expect(spine.alpha).toBe(1);
    button.enabled = true;
    expect(icon).toEqual({ attachment: 'icon-setup', tint: 0xffffff, alpha: 1 });
  });

  it('overrides slots for a state and restores them, touching only the fields a state names', () => {
    const { spine, button } = make({
      states: { idle: 'idle', 'stop.idle': { animation: 'idle', slots: { icon: { attachment: 'stop' } } }, 'auto.idle': { animation: 'idle', slots: { icon: { attachment: null }, count: { alpha: 1 } } } },
    });
    const icon = spine.slot('icon');
    icon.tint = 0x123456; // not a field any state names: the animation's (or the game's) to keep
    button.mode = 'stop';
    expect(icon).toEqual({ attachment: 'stop', tint: 0x123456, alpha: 1 });
    button.mode = 'auto';
    expect(icon.attachment).toBeNull();
    button.mode = '';
    expect(icon).toEqual({ attachment: 'icon-setup', tint: 0x123456, alpha: 1 });
  });

  it('wears the skin of a state, goes back to the first one, and writes the slots again after a skin change', () => {
    const spine = new FakeSpine();
    spine.skin = 'silver';
    spine.skinWrites = [];
    const lit = { icon: { tint: 0xffcc00 } };
    const { button } = make({ states: { idle: 'idle', 'lit.idle': { animation: 'idle', slots: lit }, 'gold.idle': { animation: 'idle', skin: 'gold', slots: lit }, hover: 'hover' } }, spine);
    const mouse = stageWith(button).pointer('mouse');
    button.mode = 'lit';
    expect(spine.slot('icon').tint).toBe(0xffcc00);
    button.mode = 'gold';
    expect(spine.skin).toBe('gold');
    // The skin write reset the slot. The override did not change, and is written again all the same.
    expect(spine.slot('icon').tint).toBe(0xffcc00);
    mouse.move('on'); // gold.hover is not declared: still gold.idle, and no second skin write
    expect(spine.skinWrites).toEqual(['gold']);
    button.mode = '';
    expect(spine.skin).toBe('silver');
    expect(spine.slot('icon').tint).toBe(0xffffff);
  });

  it('leaves the skin alone when no state names one', () => {
    const { spine, button } = make({ states: { idle: 'idle', hover: 'hover' } });
    button.mode = 'stop';
    button.enabled = false;
    expect(spine.skinWrites).toEqual([]);
  });
});

// ── transitions ─────────────────────────────────────────────────────────────
describe('SpineButton: transitions', () => {
  it('plays the one-shot first and queues the state’s loop after it', () => {
    const { spine, button } = make({
      states: { idle: 'idle', pressed: { animation: 'held', mix: 0.05 } },
      transitions: { 'idle>pressed': { animation: 'press_down', mix: 0, speed: 1.5 }, 'pressed>idle': 'release' },
    });
    const touch = stageWith(button).pointer('touch');
    spine.log = [];
    touch.over();
    touch.down();
    expect(spine.log).toEqual([
      { op: 'play', animation: 'press_down', track: 0, loop: false, mix: 0, speed: 1.5 },
      { op: 'queue', animation: 'held', track: 0, loop: true, mix: 0.05 },
    ]);
    spine.log = [];
    touch.up();
    expect(spine.take()).toEqual(['play release@0', 'queue idle@0 loop']);
  });

  it('plays nothing extra when no transition fits', () => {
    const { spine, button } = make({ states: { idle: 'idle', hover: 'hover' }, transitions: { 'idle>pressed': 'press_down' } });
    spine.take();
    stageWith(button).pointer('mouse').move('on');
    expect(spine.take()).toEqual(['play hover@0 loop']);
  });

  it('takes the most specific key: a state of a face, a face, a state, anything', () => {
    const { spine, button } = make({
      states: { idle: 'idle', disabled: 'grey', 'stop.idle': 'stop_idle', 'stop.disabled': 'stop_grey' },
      transitions: { '*>*': 'any', '*>disabled': 'to_grey', 'stop.*>*': 'from_stop', 'stop.idle>stop.disabled': 'stop_to_grey', 'play.*>stop.*': 'morph' },
    });
    spine.take();
    button.enabled = false; // idle → disabled
    expect(spine.take()).toEqual(['play to_grey@0', 'queue grey@0 loop']);
    button.enabled = true; // disabled → idle: only the catch-all fits
    expect(spine.take()).toEqual(['play any@0', 'queue idle@0 loop']);
    button.mode = 'play';
    spine.take();
    button.mode = 'stop'; // the morph between the faces beats '*>*'
    expect(spine.take()).toEqual(['play morph@0', 'queue stop_idle@0 loop']);
    button.enabled = false; // stop.idle → stop.disabled, named exactly
    expect(spine.take()).toEqual(['play stop_to_grey@0', 'queue stop_grey@0 loop']);
    button.change({ mode: '', enabled: true }); // leaving the stop face
    expect(spine.take()).toEqual(['play from_stop@0', 'queue idle@0 loop']);
  });

  it('makes one transition of several changes given together', () => {
    const states = { idle: 'idle', disabled: 'grey', 'stop.idle': 'stop_idle', 'stop.disabled': 'stop_grey' };
    const transitions = { '*>disabled': 'to_grey', 'play.*>stop.*': 'morph' };
    const apart = make({ states, transitions, mode: 'play' });
    apart.spine.take();
    apart.button.mode = 'stop';
    apart.button.enabled = false;
    // Two changes: the morph is started, and replaced at once.
    expect(apart.spine.take()).toEqual(['play morph@0', 'queue stop_idle@0 loop', 'play to_grey@0', 'queue stop_grey@0 loop']);

    const together = make({ states, transitions, mode: 'play' });
    together.spine.take();
    together.button.change({ mode: 'stop', enabled: false });
    expect(together.spine.take()).toEqual(['play morph@0', 'queue stop_grey@0 loop']);
  });

  it('runs the press handler before the release shows, so a mode it sets is one change', () => {
    const { spine, button } = make({
      states: { idle: 'idle', pressed: 'pressed', 'stop.idle': 'stop_idle' },
      transitions: { 'pressed>idle': 'release', '*>stop.*': 'morph' },
      mode: 'play',
      onPress: (b) => (b.mode = 'stop'),
    });
    const touch = stageWith(button).pointer('touch');
    touch.over();
    touch.down();
    spine.take();
    touch.up();
    expect(spine.take()).toEqual(['play morph@0', 'queue stop_idle@0 loop']);
  });

  it('plays a transition on its own track, and frees that track when the one-shot has played', async () => {
    const { spine, button } = make({
      mix: 0.2,
      states: { idle: 'body', hover: { animation: 'glow', track: 1 } },
      transitions: { 'hover>idle': { animation: 'glow_out', track: 1 } },
    });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    spine.take();
    mouse.move('off');
    expect(spine.take()).toEqual(['play glow_out@1']);
    spine.tracks.at(-1)?.end('complete');
    await flush();
    expect(spine.log).toEqual([{ op: 'stop', track: 1, mix: 0.2 }]);
  });

  it('does not free a track that a newer state took while the one-shot played', async () => {
    const { spine, button } = make({
      states: { idle: 'body', hover: { animation: 'glow', track: 1 } },
      transitions: { 'hover>idle': { animation: 'glow_out', track: 1 } },
    });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    mouse.move('off');
    const out = spine.tracks.at(-1);
    mouse.move('on');
    spine.take();
    // A replaced animation can still reach its end while it mixes out.
    out?.end('complete');
    await flush();
    expect(spine.take()).toEqual([]);
  });

  it('refuses a key that is not <from>><to>', () => {
    expect(() => make({ states: { idle: 'idle' }, transitions: { 'idle-pressed': 'x' } })).toThrow(/"idle-pressed" is not of the form/);
  });
});

// ── the pointer ─────────────────────────────────────────────────────────────
describe('SpineButton: pointer input', () => {
  const states = { idle: 'idle', hover: 'hover', pressed: 'pressed' };

  it('is a static target with a hit area of its size, a circle or any Pixi shape', () => {
    const rect = make({ states }).button;
    expect(rect.eventMode).toBe('static');
    expect(rect.cursor).toBe('pointer');
    expect(rect.interactiveChildren).toBe(false);
    expect(rect.hitArea?.contains(99, 49)).toBe(true);
    expect(rect.hitArea?.contains(101, 0)).toBe(false);
    const circle = make({ states, hitArea: 'circle' }).button;
    expect(circle.hitArea?.contains(0, 49)).toBe(true);
    expect(circle.hitArea?.contains(60, 0)).toBe(false);
    const own = new Rectangle(0, 0, 10, 10);
    expect(make({ states, hitArea: own }).button.hitArea).toBe(own);
  });

  it('over → down → up presses once, and ends on hover under a mouse', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const events = vi.fn();
    button.on('press', events);
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    expect(button.state).toBe('hover');
    mouse.down();
    expect(button.state).toBe('pressed');
    expect(onPress).not.toHaveBeenCalled();
    mouse.up();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledWith(button);
    expect(events).toHaveBeenCalledTimes(1);
    expect(button.state).toBe('hover');
    mouse.move('off');
    expect(button.state).toBe('idle');
  });

  it('down → out → up does not press', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    mouse.down();
    mouse.move('off');
    expect(button.state).toBe('idle');
    mouse.up('off');
    expect(onPress).not.toHaveBeenCalled();
    expect(button.state).toBe('idle');
    // …and the next press is a press again.
    mouse.move('on');
    mouse.down();
    mouse.up();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows the press again when the pointer comes back with the button still down', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    mouse.down();
    mouse.move('off');
    mouse.move('on');
    expect(button.state).toBe('pressed');
    mouse.up();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ignores every button but the primary one', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    button.emit('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 2, buttons: 2 } as FederatedPointerEvent);
    expect(button.state).toBe('idle');
    button.emit('pointerup', { pointerId: 1, pointerType: 'mouse', button: 2, buttons: 0 } as FederatedPointerEvent);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('a tap presses and leaves no hover behind, whether or not the browser reports the finger leaving', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const touch = stageWith(button).pointer('touch');
    touch.over();
    expect(button.state).toBe('idle'); // a finger does not hover
    touch.down();
    expect(button.state).toBe('pressed');
    touch.up();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(button.state).toBe('idle'); // before any pointerout
    touch.leave();
    expect(button.state).toBe('idle');
  });

  it('a tap with no pointerover before it (touch events) still presses', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const touch = stageWith(button).pointer('touch');
    touch.down();
    expect(button.state).toBe('pressed');
    touch.up();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(button.state).toBe('idle');
  });

  it('a finger dragged off and lifted elsewhere does not press', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const touch = stageWith(button).pointer('touch');
    touch.over();
    touch.down();
    touch.move('off');
    expect(button.state).toBe('idle');
    touch.up('off');
    expect(onPress).not.toHaveBeenCalled();
    expect(button.state).toBe('idle');
  });

  it('survives a cancelled touch: Pixi only reports the finger leaving, and the next tap works', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const { pointer } = stageWith(button);
    const lost = pointer('touch', 7);
    lost.over();
    lost.down();
    lost.leave(); // the system took the touch: no pointerup will ever come for pointer 7
    expect(button.state).toBe('idle');
    const next = pointer('touch', 8);
    next.over();
    next.down();
    expect(button.state).toBe('pressed');
    next.up();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(button.state).toBe('idle');
  });

  it('a release outside ends the hover too, when nothing said the pointer left', () => {
    const { button } = make({ states });
    button.emit('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 } as FederatedPointerEvent);
    expect(button.state).toBe('pressed');
    button.emit('pointerupoutside', { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0 } as FederatedPointerEvent);
    expect(button.state).toBe('idle');
  });

  it('ends the press on pointercancel', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const touch = stageWith(button).pointer('touch');
    touch.over();
    touch.down();
    // Pixi's boundary has no mapping for it, so it is emitted as a later Pixi (or a game) would.
    button.emit('pointercancel', { pointerId: 7, pointerType: 'touch', button: 0, buttons: 0 } as FederatedPointerEvent);
    expect(button.state).toBe('idle');
    touch.up();
    expect(onPress).not.toHaveBeenCalled();
  });

  it('gives the press to the newest finger, and fires it once', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const { pointer } = stageWith(button);
    const first = pointer('touch', 7);
    const second = pointer('touch', 8);
    first.over();
    first.down();
    second.over();
    expect(button.state).toBe('pressed');
    second.down();
    first.up();
    first.leave();
    // The first finger's release is not the press any more, and its leaving does not end it.
    expect(onPress).not.toHaveBeenCalled();
    expect(button.state).toBe('pressed');
    second.up();
    second.leave();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(button.state).toBe('idle');
  });

  it('a mouse that comes back with no button held lost its release somewhere: no stuck press', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    mouse.down();
    mouse.move('off');
    mouse.lose(); // let go outside the window
    mouse.move('on');
    expect(button.state).toBe('hover');
    mouse.down();
    mouse.up();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('a press that never ends does not leave the button dead, even with no pointerout', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const { pointer } = stageWith(button);
    const lost = pointer('touch', 7);
    lost.over();
    lost.down(); // …and nothing more is ever heard of pointer 7
    const next = pointer('touch', 8);
    next.over();
    next.down();
    next.up();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(button.state).toBe('idle');
  });

  it('a held state still takes presses', () => {
    const onPress = vi.fn();
    const { button } = make({ states: { ...states, spinning: 'spin' }, onPress });
    const mouse = stageWith(button).pointer('mouse');
    button.setState('spinning');
    mouse.move('on');
    mouse.down();
    mouse.up();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(button.state).toBe('spinning');
  });
});

describe('SpineButton: disabled', () => {
  const states = { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'grey' };

  it('ignores the pointer and shows the disabled state', () => {
    const onPress = vi.fn();
    const { spine, button } = make({ states, onPress, enabled: false });
    expect(spine.take()).toEqual(['play grey@0 loop']);
    expect(button.enabled).toBe(false);
    expect(button.cursor).toBe('default');
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    mouse.down();
    mouse.up();
    expect(onPress).not.toHaveBeenCalled();
    expect(button.state).toBe('disabled');
    expect(spine.take()).toEqual([]);
    expect(button.press()).toBe(false);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('knows where the mouse is when it is enabled again', () => {
    const { button } = make({ states, enabled: false });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    button.enabled = true;
    expect(button.state).toBe('hover');
    expect(button.cursor).toBe('pointer');
  });

  it('drops a press that was under way when it is disabled', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    mouse.down();
    button.enabled = false;
    mouse.up();
    button.enabled = true;
    expect(onPress).not.toHaveBeenCalled();
    expect(button.state).toBe('hover');
  });
});

describe('SpineButton: hold to repeat', () => {
  const states = { idle: 'idle', pressed: 'pressed' };

  it('repeats after the delay, at the interval, and stops with the release, which is then no press', () => {
    vi.useFakeTimers();
    const onPress = vi.fn();
    const onHold = vi.fn();
    const { button } = make({ states, onPress, onHold, holdDelay: 300, holdInterval: 50 });
    const events = vi.fn();
    button.on('hold', events);
    const touch = stageWith(button).pointer('touch');
    touch.over();
    touch.down();
    vi.advanceTimersByTime(299);
    expect(onHold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onHold).toHaveBeenCalledWith(button);
    vi.advanceTimersByTime(150);
    expect(onHold).toHaveBeenCalledTimes(4);
    expect(events).toHaveBeenCalledTimes(4);
    touch.up();
    vi.advanceTimersByTime(1000);
    expect(onHold).toHaveBeenCalledTimes(4);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('a short press is a plain press', () => {
    vi.useFakeTimers();
    const onPress = vi.fn();
    const onHold = vi.fn();
    const { button } = make({ states, onPress, onHold });
    const touch = stageWith(button).pointer('touch');
    touch.over();
    touch.down();
    vi.advanceTimersByTime(200);
    touch.up();
    vi.advanceTimersByTime(1000);
    expect(onHold).not.toHaveBeenCalled();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('pauses while the pointer is off the button, and stops when the button is disabled', () => {
    vi.useFakeTimers();
    const onHold = vi.fn();
    const { button } = make({ states, onHold, holdDelay: 300, holdInterval: 50 });
    const mouse = stageWith(button).pointer('mouse');
    mouse.move('on');
    mouse.down();
    vi.advanceTimersByTime(350);
    expect(onHold).toHaveBeenCalledTimes(2);
    mouse.move('off');
    vi.advanceTimersByTime(1000);
    expect(onHold).toHaveBeenCalledTimes(2);
    mouse.move('on');
    vi.advanceTimersByTime(300);
    expect(onHold).toHaveBeenCalledTimes(3);
    button.enabled = false;
    vi.advanceTimersByTime(1000);
    expect(onHold).toHaveBeenCalledTimes(3);
  });

  it('stops when the handler itself disables the button (the bet reached its end)', () => {
    vi.useFakeTimers();
    const onHold = vi.fn((b: SpineButton) => {
      if (onHold.mock.calls.length === 2) b.enabled = false;
    });
    const { button } = make({ states, onHold, holdDelay: 100, holdInterval: 10 });
    const touch = stageWith(button).pointer('touch');
    touch.over();
    touch.down();
    vi.advanceTimersByTime(1000);
    expect(onHold).toHaveBeenCalledTimes(2);
  });

  it('without a hold handler a long press is still a press', () => {
    vi.useFakeTimers();
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const touch = stageWith(button).pointer('touch');
    touch.over();
    touch.down();
    vi.advanceTimersByTime(5000);
    touch.up();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('SpineButton: press() and oneShot()', () => {
  it('press() fires as a pointer press does and flashes the pressed look', () => {
    vi.useFakeTimers();
    const onPress = vi.fn();
    const { spine, button } = make({ states: { idle: 'idle', pressed: 'pressed' }, onPress });
    const events = vi.fn();
    button.on('press', events);
    spine.take();
    expect(button.press()).toBe(true);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledWith(button);
    expect(button.state).toBe('pressed');
    expect(spine.take()).toEqual(['play pressed@0 loop']);
    vi.advanceTimersByTime(200);
    expect(button.state).toBe('idle');
    expect(spine.take()).toEqual(['play idle@0 loop']);
  });

  it('oneShot plays over the state without changing it, then frees the overlay track', async () => {
    const { spine, button } = make({ mix: 0.2, states: { idle: 'idle', hover: { animation: 'glow', track: 1 } } });
    const seen = vi.fn();
    button.on('state', seen);
    spine.log = [];
    const done = button.oneShot('win_flash', { speed: 2 });
    // One above the highest track a state uses.
    expect(spine.log).toEqual([{ op: 'play', animation: 'win_flash', track: 2, loop: false, speed: 2 }]);
    expect(button.state).toBe('idle');
    expect(seen).not.toHaveBeenCalled();
    spine.log = [];
    spine.tracks.at(-1)?.end('complete');
    expect(await done).toBe('complete');
    expect(spine.log).toEqual([{ op: 'stop', track: 2, mix: 0.2 }]);
  });

  it('a state change leaves a running reaction alone', () => {
    const { spine, button } = make({ states: { idle: 'idle', hover: 'hover' } });
    void button.oneShot('win_flash');
    spine.take();
    stageWith(button).pointer('mouse').move('on');
    expect(spine.take()).toEqual(['play hover@0 loop']);
  });

  it('a second reaction takes the track: the first one does not free it', async () => {
    const { spine, button } = make({ states: { idle: 'idle' } });
    const first = button.oneShot('a');
    const firstTrack = spine.tracks.at(-1);
    void button.oneShot('b');
    spine.take();
    firstTrack?.end('complete'); // it reached its end while mixing out
    expect(await first).toBe('complete');
    expect(spine.take()).toEqual([]);
    const other = button.oneShot('c');
    spine.tracks.at(-1)?.end('interrupted');
    expect(await other).toBe('interrupted');
    expect(spine.take()).toEqual(['play c@1']);
  });

  it('refuses a track the states play on', () => {
    const { button } = make({ states: { idle: 'idle' } });
    expect(() => button.oneShot('win', { track: 0 })).toThrow(/track 0 belongs to the states.*overlay track is 1/);
  });
});

// ── checks and teardown ─────────────────────────────────────────────────────
describe('SpineButton: checks', () => {
  it('needs an idle animation', () => {
    expect(() => make({ states: { idle: { slots: {} } } })).toThrow(/`states.idle` needs an animation/);
  });

  it('checks every name against the skeleton’s own list, at once', () => {
    const spine = new FakeSpine();
    spine.info = { animations: [{ name: 'idle' }, { name: 'hover' }], skins: ['default'], slots: ['icon'] };
    expect(() =>
      make(
        {
          states: { idle: 'idle', hover: 'hovr', disabled: { skin: 'grey', slots: { icn: { alpha: 0.5 } } } },
          transitions: { '*>pressed': 'press_down' },
          mixes: [['idle', 'hoover', 0.2]],
        },
        spine,
      ),
    ).toThrow(/no animation "hovr" \(state "hover"\), no skin "grey" \(state "disabled"\), no slot "icn" \(state "disabled"\), no animation "press_down" \(transition "\*>pressed"\), no animation "hoover" \(mixes\)\. Its animations are "idle", "hover"\./);
    expect(() => make({ states: { idle: 'idle', hover: 'hover' } }, spine)).not.toThrow();
  });
});

describe('SpineButton: destroy', () => {
  it('removes its listeners and timers, and destroys the skeleton', () => {
    vi.useFakeTimers();
    const onPress = vi.fn();
    const onHold = vi.fn();
    const { spine, button } = make({ states: { idle: 'idle', hover: 'hover', pressed: 'pressed' }, onPress, onHold });
    const { stage, pointer } = stageWith(button);
    for (const name of ['pointerover', 'pointerout', 'pointerdown', 'pointerup', 'pointerupoutside', 'pointercancel']) expect(button.listenerCount(name), name).toBe(1);
    const mouse = pointer('mouse');
    mouse.move('on');
    mouse.down();
    button.press();
    button.destroy();
    expect(button.destroyed).toBe(true);
    expect(spine.destroyed).toBe(true);
    expect(stage.children).toHaveLength(0);
    for (const name of ['pointerover', 'pointerout', 'pointerdown', 'pointerup', 'pointerupoutside', 'pointercancel', 'press', 'hold', 'state']) expect(button.listenerCount(name), name).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    spine.log = [];
    vi.advanceTimersByTime(5000);
    mouse.up();
    // Nothing reaches a skeleton that is gone, by any road.
    button.mode = 'stop';
    button.enabled = false;
    button.setState(null);
    expect(button.press()).toBe(false);
    expect(onPress).toHaveBeenCalledTimes(1); // the press() before the destroy
    expect(onHold).not.toHaveBeenCalled();
    expect(spine.log).toEqual([]);
    expect(() => button.destroy()).not.toThrow();
  });

  it('a one-shot that ends after the destroy touches nothing', async () => {
    const { spine, button } = make({ states: { idle: 'idle' } });
    const done = button.oneShot('win');
    button.destroy();
    spine.log = [];
    spine.tracks.at(-1)?.end('complete');
    await done;
    expect(spine.log).toEqual([]);
    expect(await button.oneShot('win')).toBe('destroyed');
  });

  it('can leave the skeleton alive for a pool', () => {
    const { spine, button } = make({ states: { idle: 'idle' } });
    button.destroy({ children: false });
    expect(spine.destroyed).toBe(false);
  });
});

// ── as a HUD skin ───────────────────────────────────────────────────────────
describe('spineButtonSkin', () => {
  const states = { idle: 'idle', hover: 'hover', pressed: 'pressed', disabled: 'grey', 'stop.idle': 'stop_idle', 'stop.pressed': 'stop_pressed', 'active.idle': 'lit', busy: 'spinner' };
  const still = { state: 'idle', mode: '', busy: false, active: false } as const;

  it('is the button as a view, with its size', () => {
    const { button } = make({ states });
    const skin = spineButtonSkin(button);
    expect(skin.view).toBe(button);
    expect(skin.size).toEqual(SIZE);
    expect(spineButtonSkin(make({ states }).button, { size: { width: 10, height: 20 } }).size).toEqual({ width: 10, height: 20 });
  });

  it('maps update() to the states and the mode', () => {
    const { spine, button } = make({ states });
    const skin = spineButtonSkin(button);
    spine.take();
    skin.update({ ...still, state: 'hover' });
    expect(spine.take()).toEqual(['play hover@0 loop']);
    skin.update({ ...still, state: 'pressed' });
    expect(spine.take()).toEqual(['play pressed@0 loop']);
    skin.update({ ...still, state: 'pressed', mode: 'stop' });
    expect(spine.take()).toEqual(['play stop_pressed@0 loop']);
    skin.update({ ...still, mode: 'stop' });
    expect(spine.take()).toEqual(['play stop_idle@0 loop']);
    skin.update({ ...still, state: 'disabled' });
    expect(spine.take()).toEqual(['play grey@0 loop']);
    expect(button.enabled).toBe(false);
    skin.update(still);
    expect(spine.take()).toEqual(['play idle@0 loop']);
    expect(button.enabled).toBe(true);
    skin.update(still);
    expect(spine.take()).toEqual([]);
  });

  it('shows an active control as the face `active`, and a busy one in the state `busy`', () => {
    const { spine, button } = make({ states });
    const skin = spineButtonSkin(button);
    spine.take();
    skin.update({ ...still, active: true });
    expect(button.mode).toBe('active');
    expect(spine.take()).toEqual(['play lit@0 loop']);
    // A control with a face of its own keeps it.
    skin.update({ ...still, active: true, mode: 'stop' });
    expect(button.mode).toBe('stop');
    spine.take();
    skin.update({ ...still, busy: true, state: 'hover' });
    expect(button.state).toBe('busy');
    expect(spine.take()).toEqual(['play spinner@0 loop']);
    skin.update({ ...still, state: 'hover' });
    expect(spine.take()).toEqual(['play hover@0 loop']);
  });

  it('ignores busy and active for a button that declares neither, or when told to', () => {
    const plain = make({ states: { idle: 'idle' } });
    const skin = spineButtonSkin(plain.button);
    plain.spine.take();
    skin.update({ ...still, busy: true, active: true });
    expect(plain.spine.take()).toEqual([]);

    const off = make({ states });
    const quiet = spineButtonSkin(off.button, { busyState: null, activeMode: null });
    off.spine.take();
    quiet.update({ ...still, busy: true, active: true });
    expect(off.button.mode).toBe('');
    expect(off.spine.take()).toEqual([]);
  });

  it('takes one transition for a face and a pointer state that change together', () => {
    const { spine, button } = make({ states, transitions: { 'pressed>hover': 'release', '*>stop.*': 'morph' } });
    const skin = spineButtonSkin(button);
    skin.update({ ...still, state: 'pressed' });
    spine.take();
    skin.update({ ...still, state: 'hover', mode: 'stop' });
    expect(spine.take()).toEqual(['play morph@0', 'queue stop_idle@0 loop']);
  });

  it('never presses on its own: the HUD’s target under it gets the pointer', () => {
    const onPress = vi.fn();
    const { button } = make({ states, onPress });
    const pressed = vi.fn();
    button.on('press', pressed);
    const skin = spineButtonSkin(button);
    expect(button.ownInput).toBe(false);
    expect(button.eventMode).toBe('none');

    // The HUD's own hit target, under the skin as it would be in the HUD.
    const target = new Container();
    target.eventMode = 'static';
    target.hitArea = new Rectangle(-100, -50, 200, 100);
    const hudDown = vi.fn();
    target.on('pointerdown', hudDown);
    const mouse = stageWith(target, button).pointer('mouse');
    mouse.move('on');
    mouse.down();
    skin.update({ ...still, state: 'pressed' });
    mouse.up();
    skin.update({ ...still, state: 'hover' });
    skin.update({ ...still, state: 'disabled' });
    skin.update(still);
    expect(hudDown).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    expect(pressed).not.toHaveBeenCalled();
  });

  it('destroys the button and its skeleton', () => {
    const { spine, button } = make({ states });
    const skin = spineButtonSkin(button);
    skin.destroy();
    expect(button.destroyed).toBe(true);
    expect(spine.destroyed).toBe(true);
    expect(() => skin.update(still)).not.toThrow();
  });
});
