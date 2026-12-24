// @vitest-environment jsdom
// The default bar's own buttons, on the real HUD (open-slot-ui's `mountDomHud`, the spec the kit
// builds for a session of the showcase math): SOUND and TURBO beside ☰, and the autoplay button as
// the run's STOP. Artube TRC ("Checklist #2"): rows 52 (sound in the interface and in the
// settings), 54 and 55 (a turbo button that shows its state), 56 (a speed change during a spin
// counts from the next one), 8 and 9 (the count on the stop button; a press stops the run).
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mountDomHud, type DomHud } from '@open-slot-ui/dom';
import { BAR_SOUND_ID, BAR_TURBO_ID, bindAutoplayStop, cycleSpeed, mountBarButtons, scopeSpeedLevel, setSpeedLevel, soundOn, speedLevel, stopAutoplayLabel, type BarButtonsOptions } from '../src/hud/bar-buttons';
import { buildSpec, buyCardsFor } from '../src/game/spec';
import { resolveGameConfig, type GameConfig } from '../src/game/config';
import { artubeplateSkinCss } from '../src/skin';
import { TurboClock } from '../src/engine/turbo';
import { MockRgs } from '../src/rgs/MockRgs';
import type { SessionResponse } from '../src/rgs/protocol';
import { loadTemplateMath } from './helpers';

let session: SessionResponse;
beforeAll(async () => {
  session = await new MockRgs({ math: await loadTemplateMath(), latency: 0, seed: 3 }).session();
});

const disposers: Array<() => void> = [];
afterEach(() => {
  while (disposers.length) disposers.pop()!();
  document.body.innerHTML = '';
  localStorage.clear();
});

interface Rig {
  hud: DomHud;
  sound: HTMLButtonElement | null;
  turbo: HTMLButtonElement | null;
  autoplay: HTMLButtonElement;
  /** The glyph a button wears (`icon-sound-on` gives `sound-on`). */
  glyph: (b: Element | null) => string;
}

/** The HUD as `createArtubeGame` mounts it, with the bar's own buttons on it. */
function rig(opts: { config?: Partial<GameConfig>; buttons?: BarButtonsOptions | false; persist?: string } = {}): Rig {
  const config = resolveGameConfig({ title: 'Whisker Pharaoh', ...opts.config }, session);
  const hud = mountDomHud(buildSpec({ session, config, language: 'en', cards: buyCardsFor(session, config) }), {
    skin: { css: artubeplateSkinCss },
    ...(opts.persist ? { persist: opts.persist } : {}),
  });
  disposers.push(() => hud.dispose());
  if (opts.buttons !== false) disposers.push(mountBarButtons(hud, opts.buttons ?? {}));
  disposers.push(bindAutoplayStop(hud));
  return {
    hud,
    sound: hud.root.querySelector<HTMLButtonElement>(`#${BAR_SOUND_ID}`),
    turbo: hud.root.querySelector<HTMLButtonElement>(`#${BAR_TURBO_ID}`),
    autoplay: hud.root.querySelector<HTMLButtonElement>('#AutoplayBtn')!,
    glyph: (b) => b?.querySelector('[class^="icon-"]')?.className.replace(/^icon-/, '') ?? '',
  };
}

/** The HUD writes its settings a microtask after a change. */
const saved = (): Promise<void> => Promise.resolve().then(() => undefined);

const speedsOn = (hud: DomHud): string[] => hud.ui.speeds.flatMap((s) => [...(s.base.isOn ? [`${s.id}:base`] : []), ...(s.bonus.isOn ? [`${s.id}:bonus`] : [])]);

describe('SOUND on the bar (TRC row 52: sound in the interface and in the settings)', () => {
  it('is a button of the bar itself, so the HTML bar and its canvas copy both have it', () => {
    const r = rig();
    expect(r.sound).not.toBeNull();
    // Inside the bar the Silk HUD mirrors (`#UiWrapper`), beside ☰, and a real button with a name.
    expect(r.sound!.closest('#UiWrapper #DataPanel')).not.toBeNull();
    expect(r.sound!.tagName).toBe('BUTTON');
    expect(r.sound!.getAttribute('aria-label')).toBe('SOUND');
    expect(r.sound!.getAttribute('aria-pressed')).toBe('true');
    expect(r.glyph(r.sound)).toBe('sound-on');
  });

  it('mutes and unmutes, shows its state, and comes back at the level the sound had', () => {
    const r = rig();
    r.hud.ui.sfxSlider.setNormalized(0.8);
    r.sound!.click();
    expect(r.hud.ui.sfxSlider.value.get()).toBe(0);
    expect(soundOn(r.hud.ui)).toBe(false);
    expect(r.sound!.getAttribute('aria-pressed')).toBe('false');
    expect(r.sound!.classList.contains('is-active')).toBe(false);
    expect(r.glyph(r.sound)).toBe('sound-off');
    r.sound!.click();
    expect(r.hud.ui.sfxSlider.value.get()).toBe(0.8);
    expect(r.sound!.getAttribute('aria-pressed')).toBe('true');
    expect(r.glyph(r.sound)).toBe('sound-on');
  });

  it('stays in step with the menu row, both ways', () => {
    const r = rig();
    const row = r.hud.root.querySelector<HTMLElement>('#SoundToggle')!;
    expect(row).not.toBeNull();
    row.click(); // the HTML menu's SOUND row
    expect(r.sound!.getAttribute('aria-pressed')).toBe('false');
    expect(r.glyph(r.sound)).toBe('sound-off');
    r.sound!.click(); // the bar
    expect(r.hud.ui.sfxSlider.value.get()).toBeGreaterThan(0);
    expect(row.querySelector('[class^="icon-"]')!.className).toContain('sound-on');
  });

  it('lifts a master mute when it turns the sound on', () => {
    const r = rig();
    r.hud.ui.setMuted(true);
    expect(r.sound!.getAttribute('aria-pressed')).toBe('false');
    r.sound!.click();
    expect(r.hud.ui.muted.get()).toBe(false);
    expect(r.hud.ui.sfxSlider.value.get()).toBeGreaterThan(0);
    expect(r.sound!.getAttribute('aria-pressed')).toBe('true');
  });

  it('is the saved setting: a sound turned off on the bar is off on the next visit', async () => {
    const first = rig({ persist: 'artubeplate.hud.test' });
    first.sound!.click();
    await saved();
    while (disposers.length) disposers.pop()!();
    document.body.innerHTML = '';
    const next = rig({ persist: 'artubeplate.hud.test' });
    expect(next.hud.ui.sfxSlider.value.get()).toBe(0);
    expect(next.sound!.getAttribute('aria-pressed')).toBe('false');
    expect(next.glyph(next.sound)).toBe('sound-off');
  });
});

describe('TURBO on the bar (TRC rows 54 and 55: the button is there and shows its state)', () => {
  it('is a button of the bar itself, off at first', () => {
    const r = rig();
    expect(r.turbo).not.toBeNull();
    expect(r.turbo!.closest('#UiWrapper #DataPanel')).not.toBeNull();
    expect(r.turbo!.getAttribute('aria-pressed')).toBe('false');
    expect(r.turbo!.dataset.speed).toBe('off');
    expect(r.turbo!.getAttribute('aria-label')).toBe('TURBO');
    expect(r.glyph(r.turbo)).toBe('turbo-off');
  });

  it('cycles off, turbo, super turbo, off, and never has two speeds on together', () => {
    const r = rig();
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      r.turbo!.click();
      seen.push(`${r.turbo!.dataset.speed}|${r.turbo!.getAttribute('aria-pressed')}|${r.glyph(r.turbo)}|${r.turbo!.getAttribute('aria-label')}`);
      // One speed at most, in each scope.
      for (const scope of ['base', 'bonus'] as const) expect(r.hud.ui.speeds.filter((s) => s[scope].isOn).length).toBeLessThanOrEqual(1);
      expect(r.hud.ui.turbo.isOn).toBe(speedLevel(r.hud.ui) > 0);
    }
    expect(seen).toEqual(['turbo|true|turbo-on|TURBO', 'super-turbo|true|super-turbo-on|SUPER TURBO', 'off|false|turbo-off|TURBO', 'turbo|true|turbo-on|TURBO']);
    expect(speedsOn(r.hud)).toEqual(['turbo:base', 'turbo:bonus']);
  });

  it('stays in step with the menu switches, both ways', () => {
    const r = rig();
    // The menu's SUPER TURBO, BASE GAME switch.
    r.hud.ui.speeds[1]!.base.set(true);
    expect(r.turbo!.dataset.speed).toBe('super-turbo');
    expect(r.turbo!.getAttribute('aria-pressed')).toBe('true');
    expect(r.glyph(r.turbo)).toBe('super-turbo-on');
    // The bar: the next step after the last speed is off, in every scope.
    r.turbo!.click();
    expect(speedsOn(r.hud)).toEqual([]);
    expect(r.turbo!.getAttribute('aria-pressed')).toBe('false');
    // The HTML menu's own switch shows what the bar set.
    r.turbo!.click();
    expect(r.hud.ui.turboBase.isOn).toBe(true);
    expect(r.hud.ui.turboBonus.isOn).toBe(true);
  });

  it('is the saved setting: a speed chosen on the bar is on again on the next visit', async () => {
    const first = rig({ persist: 'artubeplate.hud.test' });
    first.turbo!.click();
    first.turbo!.click();
    await saved();
    while (disposers.length) disposers.pop()!();
    document.body.innerHTML = '';
    const next = rig({ persist: 'artubeplate.hud.test' });
    expect(next.turbo!.dataset.speed).toBe('super-turbo');
    expect(next.glyph(next.turbo)).toBe('super-turbo-on');
  });

  it('a press during a spin counts from the next spin (TRC row 56)', () => {
    const r = rig();
    const clock = new TurboClock([1, 0.4, 0.12]);
    // The game's own wiring (createArtubeGame): the HUD's switches set the clock's level per scope.
    const sync = (): void => {
      clock.setLevel(scopeSpeedLevel(r.hud.ui, 'base'), 'base');
      clock.setLevel(scopeSpeedLevel(r.hud.ui, 'bonus'), 'bonus');
    };
    for (const s of r.hud.ui.speeds) disposers.push(s.base.state.subscribe(sync), s.bonus.state.subscribe(sync));
    clock.hold(true); // a round is running at turbo off
    r.turbo!.click();
    expect(r.turbo!.dataset.speed).toBe('turbo'); // the button shows the choice at once
    expect(clock.speed).toBe(1); // the round finishes at the pace it started with
    clock.hold(false); // the round is over
    expect(clock.speed).toBe(0.4);
  });

  it('follows the HUD lock, and the levels are plain functions for a bar of the game’s own', () => {
    const r = rig();
    expect(cycleSpeed(r.hud.ui)).toBe(1);
    setSpeedLevel(r.hud.ui, 2);
    expect(speedLevel(r.hud.ui)).toBe(2);
    setSpeedLevel(r.hud.ui, 0);
    expect(speedsOn(r.hud)).toEqual([]);
    r.hud.ui.lock();
    expect(r.turbo!.disabled).toBe(true);
    r.turbo!.click();
    expect(speedLevel(r.hud.ui)).toBe(0);
    r.hud.ui.unlock();
    expect(r.turbo!.disabled).toBe(false);
  });
});

describe('a game can remove either button (config.barButtons)', () => {
  it('drops the one that is turned off, and both with false', () => {
    const noSound = rig({ buttons: { sound: false } });
    expect(noSound.sound).toBeNull();
    expect(noSound.turbo).not.toBeNull();
    while (disposers.length) disposers.pop()!();
    document.body.innerHTML = '';
    const noTurbo = rig({ buttons: { turbo: false } });
    expect(noTurbo.sound).not.toBeNull();
    expect(noTurbo.turbo).toBeNull();
    while (disposers.length) disposers.pop()!();
    document.body.innerHTML = '';
    const none = rig({ buttons: { sound: false, turbo: false } });
    expect(none.hud.root.querySelector('.BarToggles')).toBeNull();
    // The config field takes the same options, or false for neither.
    const typed: GameConfig = { title: 'T', barButtons: { turbo: false } };
    const off: GameConfig = { title: 'T', barButtons: false };
    expect([typed.barButtons, off.barButtons]).toEqual([{ turbo: false }, false]);
  });

  it('has no turbo button where turbo is banned or the game has no speeds, and unmounts cleanly', () => {
    const banned = rig({ config: { jurisdiction: { disabledTurbo: true } } });
    expect(banned.turbo).toBeNull();
    expect(banned.sound).not.toBeNull();
    while (disposers.length) disposers.pop()!();
    expect(document.querySelector('.BarToggles')).toBeNull();
    document.body.innerHTML = '';
    const none = rig({ config: { hud: { features: { turbo: false, superTurbo: false } } } });
    expect(none.turbo).toBeNull();
  });
});

describe('the skin draws them as plain squares with hard edges', () => {
  it('has no rounding on the buttons or on the stop glyph', () => {
    const rules = artubeplateSkinCss.split('}').filter((rule) => /\.BarToggle\b|\.AutoplayBtnStop/.test(rule.split('{')[0] ?? ''));
    expect(rules.length).toBeGreaterThan(8);
    for (const rule of rules) expect(rule).not.toMatch(/border-radius:\s*(?!0\b)\S/);
    expect(artubeplateSkinCss).toMatch(/\.BarToggle \{[^}]*border-radius: 0;/);
    expect(artubeplateSkinCss).toMatch(/#AutoplayBtn\.is-counting \.AutoplayBtnStop \{[^}]*border-radius: 0;/);
  });

  it('gives each a full touch target on a phone: 44 by 44 at least, as ☰ and the autoplay button have', () => {
    const body = (selector: string): string => new RegExp(`\\[data-channel="mobile"\\] ${selector} \\{([^}]*)\\}`).exec(artubeplateSkinCss)?.[1] ?? '';
    const px = (rule: string, prop: string): number => Number(new RegExp(`(?:^|[;\\s])${prop}:\\s*([\\d.]+)px`).exec(rule)?.[1]);
    const button = body('\\.BarToggle');
    expect(px(button, 'width')).toBeGreaterThanOrEqual(44);
    expect(px(button, 'height')).toBeGreaterThanOrEqual(44);
    // The row is as tall as its buttons, and stays a row of squares.
    expect(px(body('\\.BarToggles'), 'height')).toBe(px(button, 'height'));
    expect(button).not.toMatch(/border-radius/);
  });
});

describe('the autoplay button is the run’s STOP (TRC rows 8 and 9)', () => {
  it('reads as autoplay between runs', () => {
    const r = rig();
    expect(r.autoplay.getAttribute('aria-label')).toBe('Autoplay');
    expect(r.autoplay.classList.contains('is-counting')).toBe(false);
    expect(r.autoplay.dataset.stop).toBeUndefined();
    // The stop glyph is in the button, hidden by the skin until a run counts down.
    expect(r.autoplay.querySelector('.AutoplayBtnStop')).not.toBeNull();
    expect(artubeplateSkinCss).toContain('#AutoplayBtn .AutoplayBtnStop { display: none; }');
  });

  it('through a run it wears the stop glyph with the count, and its name says stop', () => {
    const r = rig();
    r.hud.ui.autoplay.begin(25);
    expect(r.hud.ui.autoplay.isActive).toBe(true);
    expect(r.autoplay.classList.contains('is-counting')).toBe(true);
    expect(r.autoplay.dataset.stop).toBe('autoplay');
    expect(r.autoplay.querySelector('#AutoplayBtnCounter')!.textContent).toBe('25');
    expect(r.autoplay.getAttribute('aria-label')).toBe('Stop autoplay, 25 left');
    // The skin shows the square over the count only while the button counts.
    expect(artubeplateSkinCss).toMatch(/#AutoplayBtn\.is-counting \.AutoplayBtnStop \{[^}]*display: block;[^}]*background: currentColor;/);
    r.hud.ui.autoplay.setCount(24);
    expect(r.autoplay.getAttribute('aria-label')).toBe('Stop autoplay, 24 left');
  });

  it('a press stops the run, and the button is autoplay again', () => {
    const r = rig();
    r.hud.ui.autoplay.begin(10);
    r.autoplay.click();
    expect(r.hud.ui.autoplay.isActive).toBe(false);
    expect(r.autoplay.getAttribute('aria-label')).toBe('Autoplay');
    expect(r.autoplay.dataset.stop).toBeUndefined();
    expect(r.autoplay.classList.contains('is-counting')).toBe(false);
  });

  it('names the stop with or without a count', () => {
    expect(stopAutoplayLabel(3)).toBe('Stop autoplay, 3 left');
    expect(stopAutoplayLabel(0)).toBe('Stop autoplay');
    expect(stopAutoplayLabel(Number.POSITIVE_INFINITY)).toBe('Stop autoplay');
  });
});
