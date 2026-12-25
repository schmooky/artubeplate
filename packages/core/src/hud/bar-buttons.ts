// The default bar's own buttons: SOUND and TURBO, and the autoplay button as the run's STOP.
//
// open-slot-ui's bar has neither a sound button nor a speed button: both live in its ☰ menu only.
// Artube's TRC asks for them in the interface itself:
//   - "Sound can be switched on and off in the interface and in the settings";
//   - "A Speed Mode / Turbo button is available" and "shows whether it is active";
//   - "The remaining autoplay spins counter is displayed on the Stop button".
//
// `mountBarButtons(hud)` adds two real `<button>`s to the bar's markup, beside the ☰ button. They
// are HTML like every other control of the bar, so both HUDs get them at once: the HTML bar shows
// them styled by the skin (../skin), and the canvas bar paints them from the same boxes (./mirror
// makes a control of any button under `#UiWrapper`). Nothing is stored here: each button reads and
// writes the control its menu row drives, so the bar, the HTML menu, the canvas menu and the saved
// settings (open-slot-ui's `persist`) are one state.
//
//   SOUND   `ui.sfxSlider`, switched between zero and the level it last had (the menu rows' rule),
//           and it lifts a master mute (`ui.muted`) when it turns the sound on.
//   TURBO   `ui.speeds`: each press takes the next speed (off, TURBO, SUPER TURBO, off), one at a
//           time, in every scope the speed has. A change during a round counts from the next one:
//           the game's clock holds it (engine/turbo.ts `hold`), as it does for the menu's switches.
//
// `bindAutoplayStop(hud)` makes the autoplay button read as what it is during a run. With
// `autoplay.stopControl: 'autoplay-button'` that button counts the run down and stops it; here it
// gets a square stop glyph over the count and an accessible name that says so.

import { labelFor, type OpenUI } from '@open-slot-ui/core';
import { say } from '../i18n';

/** Which of the bar's own buttons a game keeps. Both are on by default. */
export interface BarButtonsOptions {
  /** The sound button. `false` when the game places its own. Default true. */
  sound?: boolean;
  /** The turbo button. `false` when the game places its own. Default true. */
  turbo?: boolean;
}

/** The mounted HUD, as far as these buttons need it: open-slot-ui's `DomHud` is one. */
export interface BarButtonsHud {
  readonly ui: OpenUI;
  readonly root: HTMLElement;
}

/** The box that holds the two buttons, and the buttons themselves. */
export const BAR_TOGGLES_CLASS = 'BarToggles';
export const BAR_SOUND_ID = 'BarSoundBtn';
export const BAR_TURBO_ID = 'BarTurboBtn';
/** The square stop glyph inside the autoplay button, shown while it counts a run down. */
export const AUTOPLAY_STOP_CLASS = 'AutoplayBtnStop';

/** The level the sound comes back at when nothing better is known (the menu rows' own fallback). */
const SOUND_FALLBACK = 0.5;

// ── sound ─────────────────────────────────────────────────────────────────────

/** Is the sound on: the effects slider above zero and no master mute. */
export function soundOn(ui: Pick<OpenUI, 'sfxSlider' | 'muted'>): boolean {
  return ui.sfxSlider.value.get() > 0 && !ui.muted.get();
}

/**
 * Switches the sound. Off is the effects slider at zero, which is what the menu's SOUND row does
 * (music follows it: audio/bind.ts). On lifts a master mute and, when the slider is at zero,
 * brings it back to `last` (the level it had; half when unknown).
 */
export function setSound(ui: Pick<OpenUI, 'sfxSlider' | 'muted' | 'setMuted'>, on: boolean, last = SOUND_FALLBACK): void {
  if (on === soundOn(ui)) return;
  if (!on) return void ui.sfxSlider.setNormalized(0);
  if (ui.muted.get()) ui.setMuted(false);
  if (!(ui.sfxSlider.value.get() > 0)) ui.sfxSlider.setNormalized(last > 0 ? last : SOUND_FALLBACK);
}

export interface SoundSwitch {
  readonly isOn: boolean;
  set(on: boolean): void;
  toggle(): void;
  /** Called with the new state whenever it changes, from here or from the menu. Returns the unsubscribe. */
  subscribe(fn: (on: boolean) => void): () => void;
  dispose(): void;
}

/**
 * The sound as one switch on the HUD's own controls (`setSound`), which remembers the level the
 * slider last had, whoever set it, and tells its listeners when the sound goes on or off.
 */
export function soundSwitch(ui: Pick<OpenUI, 'sfxSlider' | 'muted' | 'setMuted'>): SoundSwitch {
  const slider = ui.sfxSlider;
  let last = slider.value.get() > 0 ? slider.value.get() : 0;
  const subs = new Set<(on: boolean) => void>();
  let was = soundOn(ui);
  const changed = (): void => {
    const level = slider.value.get();
    if (level > 0) last = level;
    const now = soundOn(ui);
    if (now === was) return;
    was = now;
    for (const fn of [...subs]) fn(now);
  };
  const offs = [slider.value.subscribe(changed), ui.muted.subscribe(changed)];
  return {
    get isOn() {
      return soundOn(ui);
    },
    set(on) {
      setSound(ui, on, last);
    },
    toggle() {
      this.set(!soundOn(ui));
    },
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    dispose() {
      for (const off of offs.splice(0)) off();
      subs.clear();
    },
  };
}

// ── speed ─────────────────────────────────────────────────────────────────────

type SpeedUi = Pick<OpenUI, 'speeds' | 'turbo'>;

/** The speed that is on: 0 for none, 1 for the HUD's first speed (TURBO), 2 for its second (SUPER TURBO). */
export function speedLevel(ui: Pick<OpenUI, 'speeds'>): number {
  return ui.speeds.reduce((at, s, i) => (s.isOn ? i + 1 : at), 0);
}

/**
 * Turns one speed on and every other off (0: all off), in each scope the speed has, and keeps the
 * HUD's one turbo control in step, as the menu's switches do. Never two speeds on together.
 */
export function setSpeedLevel(ui: SpeedUi, level: number): void {
  const next = Math.max(0, Math.min(ui.speeds.length, Math.trunc(level) || 0));
  // Off first: open-slot-ui lets one speed be on per scope, and turning one on turns the others off.
  ui.speeds.forEach((s, i) => {
    if (i + 1 !== next && s.isOn) s.set(false);
  });
  ui.speeds[next - 1]?.set(true);
  const want = ui.speeds.some((s) => s.isOn);
  if (ui.turbo.isOn !== want) ui.turbo.set(want);
}

/**
 * The speed on in one scope (the base game, the bonus), as the game's clock takes it
 * (`TurboClock.setLevel`): the menu has a switch per scope under each speed, and the bar's
 * button moves them all at once.
 */
export function scopeSpeedLevel(ui: Pick<OpenUI, 'speeds'>, scope: 'base' | 'bonus'): number {
  let level = 0;
  ui.speeds.forEach((s, i) => {
    if (s[scope].isOn || (s.scopes.length === 0 && s.isOn)) level = Math.max(level, i + 1);
  });
  return level;
}

/** The next speed in the cycle: off, each speed in the HUD's order, off again. Returns the new level. */
export function cycleSpeed(ui: SpeedUi): number {
  const next = (speedLevel(ui) + 1) % (ui.speeds.length + 1);
  setSpeedLevel(ui, next);
  return next;
}

// ── the buttons ───────────────────────────────────────────────────────────────

const glyph = (doc: Document, name: string): HTMLSpanElement => {
  const span = doc.createElement('span');
  span.className = `icon-${name}`;
  return span;
};

const button = (doc: Document, id: string, kind: string, like: Element | null): HTMLButtonElement => {
  const b = doc.createElement('button');
  b.id = id;
  b.type = 'button';
  b.className = `Button BarToggle BarToggle--${kind}`;
  // In or out of the Tab order as the bar's own buttons are (open-slot-ui's `focus` option).
  const tab = like?.getAttribute('tabindex');
  if (tab !== null && tab !== undefined) b.setAttribute('tabindex', tab);
  b.appendChild(glyph(doc, kind));
  return b;
};

/** The glyph of a speed that is on: the HUD's own icon stem with `-on` (`icon-turbo` gives `turbo-on`). */
const speedGlyph = (icon: string | undefined, fallback: string): string => `${(icon || fallback).replace(/^icon-/, '').replace(/-(on|off)$/, '')}-on`;

/**
 * Adds the sound and the turbo button to the bar (see the top of this file) and keeps them in
 * step with the HUD. A button the options turn off is not made; the turbo button is not made
 * where the HUD has no speeds or a jurisdiction bans turbo. Returns the undo.
 */
export function mountBarButtons(hud: BarButtonsHud, options: BarButtonsOptions = {}): () => void {
  const { ui, root } = hud;
  const doc = root.ownerDocument;
  const panel = root.querySelector<HTMLElement>('#DataPanel');
  const wantSound = options.sound !== false;
  const wantTurbo = options.turbo !== false && ui.speeds.length > 0 && !ui.isDisabled('turbo');
  if (!panel || !(wantSound || wantTurbo)) return () => {};

  const disposers: Array<() => void> = [];
  const like = root.querySelector('#MainMenuToggle');
  const box = doc.createElement('div');
  box.className = BAR_TOGGLES_CLASS;
  /** The HUD's own word for a label key (SOUND, TURBO, SUPER TURBO), in the session's language. */
  const say = (key: string): string => labelFor(ui, key);

  if (wantSound) {
    const b = button(doc, BAR_SOUND_ID, 'sound', like);
    const sound = soundSwitch(ui);
    const paint = (): void => {
      const on = sound.isOn;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', say('sound'));
      b.classList.toggle('is-active', on);
      b.dataset.sound = on ? 'on' : 'off';
      (b.firstElementChild as HTMLElement).className = `icon-sound-${on ? 'on' : 'off'}`;
    };
    const press = (): void => sound.toggle();
    b.addEventListener('click', press);
    disposers.push(sound.subscribe(paint), ui.locale.subscribe(paint), () => b.removeEventListener('click', press), () => sound.dispose());
    paint();
    box.appendChild(b);
  }

  if (wantTurbo) {
    const b = button(doc, BAR_TURBO_ID, 'turbo', like);
    const paint = (): void => {
      const level = speedLevel(ui);
      const speed = ui.speeds[level - 1];
      const first = ui.speeds[0];
      b.setAttribute('aria-pressed', String(level > 0));
      b.setAttribute('aria-label', say((speed ?? first)?.name ?? 'turbo'));
      b.classList.toggle('is-active', level > 0);
      b.dataset.level = String(level);
      b.dataset.speed = speed ? speed.id : 'off';
      // Off shows the first speed struck through; on, the glyph of the speed that is on.
      (b.firstElementChild as HTMLElement).className = `icon-${speed ? speedGlyph(speed.icon, speed.id) : speedGlyph(first?.icon, 'turbo').replace(/-on$/, '-off')}`;
      b.disabled = ui.locked.get();
    };
    const press = (): void => {
      if (ui.locked.get()) return;
      cycleSpeed(ui);
    };
    b.addEventListener('click', press);
    for (const s of ui.speeds) disposers.push(s.base.state.subscribe(paint), s.bonus.state.subscribe(paint));
    disposers.push(ui.locked.subscribe(paint), ui.locale.subscribe(paint), () => b.removeEventListener('click', press));
    paint();
    box.appendChild(b);
  }

  // Beside ☰, before the readouts (after the rule that follows ☰ on the desktop plate).
  panel.insertBefore(box, panel.querySelector(':scope > .DataPanel__container'));
  root.setAttribute('data-bar-toggles', String(box.childElementCount));
  return () => {
    for (const off of disposers.splice(0)) off();
    box.remove();
    root.removeAttribute('data-bar-toggles');
  };
}

// ── autoplay's button as the run's STOP ───────────────────────────────────────

/** What the autoplay button is called while it counts a run down. */
export const stopAutoplayLabel = (left: number): string => (left > 0 && Number.isFinite(left) ? say('aria.autoplay.left', { count: left }) : say('aria.autoplay.stop'));

/**
 * While a run goes and the autoplay button is its stop (`autoplay.stopControl: 'autoplay-button'`,
 * the kit's setting), the button says so: a square stop glyph is added to it for the skin to show
 * over the count (`.AutoplayBtnStop`), and its accessible name becomes "Stop autoplay, N left".
 * Out of a run the name is `idle` again. Returns the undo.
 */
export function bindAutoplayStop(hud: BarButtonsHud, idle = say('aria.autoplay')): () => void {
  const { ui, root } = hud;
  const b = root.querySelector<HTMLElement>('#AutoplayBtn');
  if (!b) return () => {};
  const stop = root.ownerDocument.createElement('span');
  stop.className = AUTOPLAY_STOP_CLASS;
  stop.setAttribute('aria-hidden', 'true');
  b.insertBefore(stop, b.querySelector('.AutoplayBtnCounter'));
  const paint = (): void => {
    const stopping = ui.autoplay.isActive && ui.autoplay.stopControl === 'autoplay-button';
    b.setAttribute('aria-label', stopping ? stopAutoplayLabel(ui.autoplay.count.get()) : idle);
    if (stopping) b.dataset.stop = 'autoplay';
    else delete b.dataset.stop;
  };
  const offs = [ui.autoplay.state.subscribe(paint), ui.autoplay.count.subscribe(paint)];
  paint();
  return () => {
    for (const off of offs.splice(0)) off();
    stop.remove();
    delete b.dataset.stop;
    b.setAttribute('aria-label', idle);
  };
}
