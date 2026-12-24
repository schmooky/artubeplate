// @vitest-environment jsdom
// mountSilkMenu: the canvas menu on the HUD's own controls. A stand-in shaped like open-slot-ui's
// model plays the HUD: the tests check that the sections come from it, that every row reads and
// writes the control the HTML row drives, that the menu and the HUD's panels stay in step, and
// that the attribute and stylesheet that hide the HTML menu come and go with the mount.

import type { DomHud } from '@open-slot-ui/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MENU_ATTR, MENU_OPEN_ATTR, mountSilkMenu, silkMenuCss, type MountSilkMenuOptions, type MountedSilkMenu, type SilkMenuHud, type SilkMenuUi } from '../src/menu/bind';
import { KEYBOARDLESS_QUERY, keyboardless } from '../src/menu/keyboard';
import type { SilkMenuStage } from '../src/menu/menu';
import type { GameStage } from '../src/pixi/stage';
import { blocksFromSpec, factVars, modeStats, specText } from '../src/menu/from-spec';
import { bindingOf, flagOf, type ActionBlock, type MenuBlock, type MenuSection, type SliderBlock, type TableBlock, type ToggleBlock } from '../src/menu/model';
import { createFakeFreeze, createFakeStage, createFakeView, fakeMeasure, type FakeStage, type FakeView } from '../src/menu/testing';

// open-slot-ui's real HUD and the kit's real stage are accepted as they are: these lines fail to
// compile if they ever are not.
export const acceptsDomHud = (hud: DomHud): SilkMenuHud => hud;
export const acceptsGameStage = (stage: GameStage): SilkMenuStage => stage;

// ── a HUD model, as far as the menu reads it ────────────────────────────────

interface Sig<T> {
  get(): T;
  set(next: T): void;
  subscribe(fn: (value: T) => void): () => void;
}
function sig<T>(initial: T): Sig<T> {
  let value = initial;
  const subs = new Set<(value: T) => void>();
  return {
    get: () => value,
    set(next) {
      value = next;
      for (const fn of [...subs]) fn(next);
    },
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
  };
}

function panel() {
  let open = false;
  const state = sig('closed');
  return {
    get isOpen() {
      return open;
    },
    openPanel() {
      if (open) return;
      open = true;
      state.set('open');
    },
    closePanel() {
      if (!open) return;
      open = false;
      state.set('closed');
    },
    toggle() {
      if (open) this.closePanel();
      else this.openPanel();
    },
    state,
  };
}

function toggle(initial = false) {
  let on = initial;
  const state = sig(on ? 'on' : 'off');
  return {
    get isOn() {
      return on;
    },
    set(next: boolean) {
      if (next === on) return;
      on = next;
      state.set(on ? 'on' : 'off');
    },
    toggle() {
      this.set(!on);
    },
    state,
  };
}

function slider(initial: number) {
  const value = sig(initial);
  return { value, setNormalized: (v: number) => value.set(v) };
}

function speed(id: string, scopes: Array<'base' | 'bonus'>) {
  const base = toggle();
  const bonus = toggle();
  const of = (scope: 'base' | 'bonus') => (scope === 'base' ? base : bonus);
  return {
    id,
    name: id,
    icon: id,
    scopes,
    base,
    bonus,
    get isOn() {
      return scopes.some((s) => of(s).isOn);
    },
    set(on: boolean) {
      for (const s of scopes) of(s).set(on);
    },
  };
}

const ARABIC: Record<string, string> = { Settings: 'الإعدادات', Paytable: 'جدول الدفع', Rules: 'القواعد', Sound: 'الصوت', Music: 'الموسيقى', Close: 'إغلاق', 'Symbols pay left to right. RTP is {rtp.base}.': 'تدفع الرموز من اليسار إلى اليمين. نسبة العائد {rtp.base}.' };

function fakeUi(overrides: { speedRow?: string; menu?: Array<Record<string, unknown>>; rules?: unknown[]; paytable?: unknown[] } = {}) {
  const locale = sig('en');
  const facts = sig({ modes: [{ id: 'base', name: 'Base game', rtp: 96.5, maxWinX: 5000 }], volatility: 'high' });
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const own = toggle(false);
  const controls: Record<string, unknown> = { 'menu-quick': own };
  const ui = {
    mainMenuPanel: panel(),
    settingsPanel: panel(),
    historyPanel: panel(),
    noticePanel: panel(),
    autoplayPanel: panel(),
    musicSlider: slider(0.7),
    sfxSlider: slider(0.5),
    speeds: [speed('turbo', ['base', 'bonus']), speed('super-turbo', ['base'])],
    turbo: toggle(false),
    spacebar: toggle(true),
    chrome: {
      speedRow: overrides.speedRow ?? 'toggle',
      menu: overrides.menu ?? [
        { id: 'sound', kind: 'sound', label: 'Sound', target: '_blank' },
        { id: 'music', kind: 'music', label: 'Music', target: '_blank' },
        { id: 'turbo', kind: 'speed', label: 'Turbo', speed: 'turbo', target: '_blank' },
        { id: 'super-turbo', kind: 'speed', label: 'Super turbo', target: '_blank' },
        { id: 'spacebar', kind: 'spacebar', label: 'Spacebar to spin', target: '_blank' },
        { id: 'quick', kind: 'toggle', label: 'Quick stop', target: '_blank' },
        { id: 'history', kind: 'history', label: 'History', target: '_blank' },
        { id: 'info', kind: 'info', label: 'Game info', target: '_blank' },
        { id: 'lobby', kind: 'lobby', label: 'Lobby', target: '_self' },
        { id: 'bonus-terms', kind: 'action', label: 'Bonus terms', target: '_blank' },
        { id: 'nothing', kind: 'link', label: 'Leads nowhere', target: '_blank' },
      ],
    },
    spec: {
      rules: [{ kind: 'text', id: 'old', text: 'Old rules.' }],
      menu: {
        settings: [],
        paytable: overrides.paytable ?? [
          { kind: 'heading', id: 'h', text: 'Symbols' },
          {
            kind: 'paytable',
            id: 'pays',
            rows: [
              { symbol: 'Crown', icon: 'crown.png', payouts: '3: 2×\n4: 10×\n5: 50×' },
              { symbol: 'Ace', payouts: '4: 1×\n5: 5×' },
            ],
          },
        ],
        rules: overrides.rules ?? [
          { kind: 'heading', id: 'r1', text: 'Rules' },
          { kind: 'text', id: 'r2', text: 'Symbols pay left to right. RTP is {rtp.base}.' },
          { kind: 'mode-stats', id: 'r3' },
        ],
      },
    },
    facts,
    gameInfo: { name: 'Golden Rush', version: '1.2.0' },
    locale,
    theme: { color: { menu: '#101418', surface: '#202428', text: '#ffffff', textDim: '#9aa0a6', accent: '#00d084', accentText: '#001a10', danger: '#ff4d4f' }, type: { family: 'Inter, sans-serif' } },
    bus: { emit: (event: string, payload: unknown) => void emitted.push({ event, payload }) },
    t(text: string, vars: Record<string, string | number> = {}): string {
      const source = locale.get() === 'ar' ? (ARABIC[text] ?? text) : text;
      return source.replace(/\{([\w.]+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));
    },
    control: (id: string) => controls[id],
  };
  return { ui, emitted, own, locale, facts };
}

interface Rig {
  menu: MountedSilkMenu;
  ui: ReturnType<typeof fakeUi>['ui'];
  fake: FakeStage;
  view: FakeView;
  root: HTMLElement;
  log: string[];
  emitted: ReturnType<typeof fakeUi>['emitted'];
  own: ReturnType<typeof toggle>;
  locale: Sig<string>;
  facts: ReturnType<typeof fakeUi>['facts'];
  sections: () => readonly MenuSection[];
  block: <T extends MenuBlock>(section: string, id: string) => T;
}

function rig(options: MountSilkMenuOptions = {}, model = fakeUi()): Rig {
  document.body.innerHTML = '<div id="game"><canvas></canvas><div id="open-slot-ui"><button id="MainMenuToggle"></button><div id="MainMenu"></div></div></div>';
  const root = document.getElementById('open-slot-ui') as HTMLElement;
  const fake = createFakeStage();
  const view = createFakeView();
  const log: string[] = [];
  let seen: readonly MenuSection[] = [];
  const customize = options.sections;
  const menu = mountSilkMenu(fake.stage, { ui: model.ui as unknown as SilkMenuUi, root }, {
    reducedMotion: true,
    safeArea: {},
    ...options,
    // Every build of the sections passes through here: the tests read what the menu was given.
    sections: (defaults, ui) => (seen = customize ? customize(defaults, ui) : defaults),
    parts: { view: view.factory, freeze: createFakeFreeze(log).factory, measure: fakeMeasure, ...options.parts },
  });
  const sections = (): readonly MenuSection[] => seen;
  const flat = (blocks: readonly MenuBlock[]): MenuBlock[] => blocks.flatMap((b) => (b.type === 'group' ? [b, ...flat(b.content)] : [b]));
  return {
    menu,
    ui: model.ui,
    fake,
    view,
    root,
    log,
    emitted: model.emitted,
    own: model.own,
    locale: model.locale,
    facts: model.facts,
    sections,
    block<T extends MenuBlock>(section: string, id: string): T {
      const found = flat(sections().find((s) => s.id === section)?.content ?? []).find((b) => 'id' in b && b.id === id);
      if (!found) throw new Error(`no block ${section}/${id}`);
      return found as T;
    },
  };
}

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('what it hides', () => {
  it('marks the HUD’s root and adds one scoped stylesheet, and takes both away', () => {
    const r = rig();
    expect(r.root.getAttribute(MENU_ATTR)).toBe('silk');
    const style = document.getElementById('artubeplate-silk-menu');
    expect(style?.tagName).toBe('STYLE');
    expect(style?.textContent).toContain('#open-slot-ui[data-menu="silk"] #MainMenu');
    expect(style?.textContent).toContain('#open-slot-ui[data-menu="silk"] #GameInfoWindow');
    r.menu.unmount();
    expect(r.root.hasAttribute(MENU_ATTR)).toBe(false);
    expect(r.root.hasAttribute(MENU_OPEN_ATTR)).toBe(false);
    expect(document.getElementById('artubeplate-silk-menu')).toBeNull();
  });

  it('hides only the menu and the info window, and nothing without the attribute', () => {
    const css = silkMenuCss('open-slot-ui', true);
    // Every rule is scoped: removing the attribute brings the HTML menu back.
    for (const rule of css.split('}').filter((s) => s.trim())) {
      for (const selector of (rule.split('{')[0] ?? '').split(',')) expect(selector.trim().startsWith('#open-slot-ui[data-menu="silk"]')).toBe(true);
    }
    for (const kept of ['BetHistoryWindow', 'DialogWindow', 'FeatureBuyWindow', 'MainMenuToggle', 'DataPanel']) expect(css).not.toContain(kept);
    expect(silkMenuCss('open-slot-ui', false)).not.toContain('GameInfoWindow');
    expect(silkMenuCss('', true)).toContain('[data-menu="silk"] #MainMenu');
  });

  it('keeps the HUD from showing through or taking taps while the menu is up', async () => {
    const r = rig();
    expect(r.root.hasAttribute(MENU_OPEN_ATTR)).toBe(false);
    r.menu.open();
    expect(r.root.hasAttribute(MENU_OPEN_ATTR)).toBe(true);
    expect(r.root.hasAttribute('inert')).toBe(true);
    await r.menu.close();
    expect(r.root.hasAttribute(MENU_OPEN_ATTR)).toBe(false);
    expect(r.root.hasAttribute('inert')).toBe(false);
  });

  it('puts the dialog beside the HUD’s root, not inside it', () => {
    const r = rig();
    r.menu.open();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.parentElement?.id).toBe('game');
    expect(r.root.contains(dialog)).toBe(false);
    expect(dialog?.querySelector('[data-menu-close]')?.textContent).toBe('Close');
  });
});

describe('sections', () => {
  it('are the HTML menu’s: settings, paytable, rules', () => {
    const r = rig();
    expect(r.sections().map((s) => `${s.id}:${s.title}:${String(s.icon)}`)).toEqual(['settings:Settings:settings', 'paytable:Paytable:paytable', 'rules:Rules:rules']);
    const ids = r.sections()[0]?.content.map((b) => ('id' in b ? b.id : b.type));
    // The info row is gone (its content is in the tabs); a row that does nothing is not listed.
    expect(ids).toEqual(['sound', 'music', 'turbo', 'super-turbo', 'spacebar', 'quick', 'history', 'lobby', 'bonus-terms', 'spacer', 'about']);
    expect(r.block<ToggleBlock>('settings', 'sound').icon).toEqual({ on: 'sound', off: 'sound-off' });
    expect(r.block<ToggleBlock>('settings', 'super-turbo').icon).toBe('super-turbo');
    expect(r.block<MenuBlock>('settings', 'about')).toMatchObject({ type: 'paragraph', text: 'Golden Rush, v1.2.0' });
  });

  it('translate the paytable and the rules, with the game’s facts filled in', () => {
    const r = rig();
    const table = r.block<TableBlock>('paytable', 'pays');
    expect(table.columns).toEqual(['3', '4', '5']);
    expect(table.rows).toEqual([
      { image: 'crown.png', label: 'Crown', cells: ['2×', '10×', '50×'] },
      { label: 'Ace', cells: ['', '1×', '5×'] },
    ]);
    const rules = r.sections()[2]?.content ?? [];
    expect(rules[0]).toMatchObject({ type: 'heading', text: 'Rules' });
    expect(rules[1]).toMatchObject({ type: 'paragraph', text: 'Symbols pay left to right. RTP is 96.50%.' });
    expect(rules[2]).toMatchObject({ type: 'table', rows: [{ label: 'RTP, Base game', cells: ['96.50%'] }, { label: 'Max win, Base game', cells: ['5,000×'] }, { label: 'Volatility', cells: ['high'] }] });
  });

  it('use the old rules list when the menu has none of its own', () => {
    const model = fakeUi();
    (model.ui.spec.menu as { rules?: unknown }).rules = undefined;
    const r = rig({}, model);
    expect(r.sections()[2]?.content[0]).toMatchObject({ type: 'paragraph', text: 'Old rules.' });
  });

  it('show the rules audit on top of the rules only when asked', () => {
    const model = fakeUi({ rules: [{ kind: 'text', id: 'r', text: 'Symbols pay left to right.' }] });
    const quiet = rig({}, model);
    expect(quiet.sections()[2]?.content.some((b) => b.type === 'callout')).toBe(false);
    quiet.menu.unmount();
    const loud = rig({ audit: true }, model);
    const rules = loud.sections()[2]?.content ?? [];
    expect(rules[0]).toMatchObject({ type: 'callout', tone: 'warning', title: expect.stringContaining('Rules incomplete') });
    expect(String((rules[0] as { text: unknown }).text)).toMatch(/^(Required|Recommended): /);
    loud.menu.unmount();
  });

  it('can be changed by the game', () => {
    const r = rig({ sections: (defaults) => [...defaults.filter((s) => s.id !== 'paytable'), { id: 'bonus', title: 'Bonus', content: [{ type: 'paragraph', text: 'Mine.' }] }] });
    expect(r.sections().map((s) => s.id)).toEqual(['settings', 'rules', 'bonus']);
    r.menu.open('bonus');
    expect(r.view.pageKey).toBe('bonus');
    // The info button lands on what is left of the info window's content.
    void r.menu.close();
    r.ui.settingsPanel.openPanel();
    expect(r.menu.section.value).toBe('rules');
  });

  it('follow the language: titles, rows, direction', () => {
    const r = rig();
    r.menu.open();
    expect(r.view.scene?.dir).toBe('ltr');
    r.locale.set('ar');
    expect(r.sections().map((s) => s.title)).toEqual(['الإعدادات', 'جدول الدفع', 'القواعد']);
    expect(r.block<ToggleBlock>('settings', 'sound').label).toBe('الصوت');
    expect(r.sections()[2]?.content[1]).toMatchObject({ text: 'تدفع الرموز من اليسار إلى اليمين. نسبة العائد 96.50%.' });
    // The open menu was laid out again, mirrored.
    expect(r.view.scene?.dir).toBe('rtl');
    expect(r.view.page?.controls[0]?.rtl).toBe(true);
    expect(document.querySelector('[role="dialog"]')?.getAttribute('dir')).toBe('rtl');
  });

  it('follow the game’s facts', () => {
    const r = rig();
    r.facts.set({ modes: [{ id: 'base', name: 'Base game', rtp: 94, maxWinX: 5000 }], volatility: 'high' });
    expect(r.sections()[2]?.content[1]).toMatchObject({ text: 'Symbols pay left to right. RTP is 94.00%.' });
  });

  it('keep the info window HTML when asked, with a row that opens it', () => {
    const r = rig({ info: false });
    expect(r.sections().map((s) => s.id)).toEqual(['settings']);
    expect(document.getElementById('artubeplate-silk-menu')?.textContent).not.toContain('GameInfoWindow');
    r.menu.open();
    r.block<ActionBlock>('settings', 'info').onPress();
    expect(r.ui.settingsPanel.isOpen).toBe(true);
    // And the info button no longer opens the canvas menu.
    void r.menu.close();
    r.ui.settingsPanel.closePanel();
    r.ui.settingsPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(false);
  });

  it('take the HUD’s colours and font, under the caller’s own', () => {
    const r = rig({ theme: { color: { accent: 0xff00ff }, radius: { panel: 4 } } });
    r.menu.open();
    const theme = r.view.scene?.theme;
    expect(theme?.color.panel).toBe(0x101418);
    expect(theme?.color.text).toBe(0xffffff);
    expect(theme?.color.accent).toBe(0xff00ff);
    expect(theme?.font).toBe('Inter, sans-serif');
    expect(theme?.radius.panel).toBe(4);
    expect(r.view.scene?.title?.text).toBe('GOLDEN RUSH');
    const plain = rig({ hudTheme: false });
    plain.menu.open();
    expect(plain.view.scene?.theme.color.panel).toBe(0x0d0d0d);
  });
});

describe('the rows drive the HUD’s own controls', () => {
  it('sound is the effects slider, switched between zero and its last level', () => {
    const r = rig();
    const sound = bindingOf(r.block<ToggleBlock>('settings', 'sound').value);
    expect(sound.get()).toBe(true);
    r.ui.sfxSlider.setNormalized(0.8);
    sound.set(false);
    expect(r.ui.sfxSlider.value.get()).toBe(0);
    sound.set(true);
    expect(r.ui.sfxSlider.value.get()).toBe(0.8);
    // Changed in the HUD (the mute key): the row is told.
    const seen: boolean[] = [];
    const off = sound.subscribe((on) => seen.push(on));
    r.ui.sfxSlider.setNormalized(0);
    expect(seen).toEqual([false]);
    off();
    // Never had a level: back to the default one.
    const fresh = fakeUi();
    fresh.ui.sfxSlider.value.set(0);
    const r2 = rig({}, fresh);
    bindingOf(r2.block<ToggleBlock>('settings', 'sound').value).set(true);
    expect(fresh.ui.sfxSlider.value.get()).toBe(0.5);
  });

  it('music is its slider, and is dead while the sound is off', () => {
    const r = rig();
    const block = r.block<ToggleBlock>('settings', 'music');
    const music = bindingOf(block.value);
    const enabled = flagOf(block.enabled);
    expect(music.get()).toBe(true);
    expect(enabled.get()).toBe(true);
    music.set(false);
    expect(r.ui.musicSlider.value.get()).toBe(0);
    r.ui.sfxSlider.setNormalized(0);
    expect(enabled.get()).toBe(false);
    music.set(true);
    expect(r.ui.musicSlider.value.get()).toBe(0);
    r.ui.sfxSlider.setNormalized(0.5);
    music.set(true);
    expect(r.ui.musicSlider.value.get()).toBe(0.7);
  });

  it('a speed row sets the speed in all its scopes and keeps the turbo button in step', () => {
    const r = rig();
    const turbo = bindingOf(r.block<ToggleBlock>('settings', 'turbo').value);
    const seen: boolean[] = [];
    turbo.subscribe((on) => seen.push(on));
    turbo.set(true);
    expect(r.ui.speeds[0]?.base.isOn).toBe(true);
    expect(r.ui.speeds[0]?.bonus.isOn).toBe(true);
    expect(r.ui.turbo.isOn).toBe(true);
    expect(seen[seen.length - 1]).toBe(true);
    turbo.set(false);
    expect(r.ui.speeds[0]?.isOn).toBe(false);
    expect(r.ui.turbo.isOn).toBe(false);
  });

  it('a speed row becomes one switch per scope when the menu expands them', () => {
    const r = rig({}, fakeUi({ speedRow: 'expand' }));
    const ids = r.sections()[0]?.content.map((b) => ('id' in b ? b.id : b.type)) ?? [];
    expect(ids.slice(2, 5)).toEqual(['turbo-base', 'turbo-bonus', 'super-turbo-base']);
    const bonus = r.block<ToggleBlock>('settings', 'turbo-bonus');
    expect(bonus.hint).toBe('Bonus game');
    bindingOf(bonus.value).set(true);
    expect(r.ui.speeds[0]?.bonus.isOn).toBe(true);
    expect(r.ui.speeds[0]?.base.isOn).toBe(false);
    expect(r.ui.turbo.isOn).toBe(true);
  });

  it('the spacebar option and a game’s own toggle are their controls', () => {
    const r = rig();
    const space = bindingOf(r.block<ToggleBlock>('settings', 'spacebar').value);
    expect(space.get()).toBe(true);
    space.set(false);
    expect(r.ui.spacebar.isOn).toBe(false);
    const quick = bindingOf(r.block<ToggleBlock>('settings', 'quick').value);
    quick.set(true);
    expect(r.own.isOn).toBe(true);
    r.own.set(false);
    expect(quick.get()).toBe(false);
  });

  it('history closes the menu and opens the HTML window', () => {
    const r = rig();
    r.ui.mainMenuPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(true);
    const box = r.view.page?.controls.find((c) => c.id === 'history');
    const frame = r.view.scene?.frame;
    if (!box || !frame) throw new Error('not laid out');
    const x = frame.view.x + frame.column.x + box.x + 20;
    const y = frame.view.y + frame.padTop + box.y + box.h / 2 - r.view.scroll;
    r.view.input.down(x, y, 1, true, 1);
    r.view.input.up(x, y, 1, 1.05);
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.ui.historyPanel.isOpen).toBe(true);
    expect(r.ui.mainMenuPanel.isOpen).toBe(false);
  });

  it('the operator’s rows tell the host what was pressed', () => {
    const r = rig();
    const lobby = r.block<ActionBlock>('settings', 'lobby');
    expect(lobby.closes).toBe(true);
    expect(lobby.icon).toBe('home');
    lobby.onPress();
    r.block<ActionBlock>('settings', 'bonus-terms').onPress();
    expect(r.emitted).toEqual([
      { event: 'buttonActivated', payload: { id: 'lobby' } },
      { event: 'buttonActivated', payload: { id: 'bonus-terms' } },
    ]);
  });

  it('a row with a link opens it', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const r = rig({}, fakeUi({ menu: [{ id: 'terms', kind: 'link', label: 'Terms', href: 'https://example.test/terms', target: '_blank' }] }));
    const row = r.block<ActionBlock>('settings', 'terms');
    expect(row.icon).toBe('external');
    row.onPress();
    expect(open).toHaveBeenCalledWith('https://example.test/terms', '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });
});

describe('the menu and the HUD’s panels', () => {
  it('opens on settings when the menu button’s panel opens, and closes with it', () => {
    const r = rig();
    r.ui.mainMenuPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(true);
    expect(r.menu.section.value).toBe('settings');
    expect(r.log).toEqual(['freeze']);
    r.ui.mainMenuPanel.closePanel();
    expect(r.menu.isOpen.value).toBe(false);
  });

  it('closes the panel when the canvas menu closes itself', async () => {
    const r = rig();
    r.ui.mainMenuPanel.openPanel();
    await r.menu.close();
    expect(r.ui.mainMenuPanel.isOpen).toBe(false);
    // And the next press of the button opens it again.
    r.ui.mainMenuPanel.toggle();
    expect(r.menu.isOpen.value).toBe(true);
  });

  it('opens on the paytable when the info button’s panel opens', async () => {
    const r = rig();
    r.ui.settingsPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(true);
    expect(r.menu.section.value).toBe('paytable');
    await r.menu.close();
    expect(r.ui.settingsPanel.isOpen).toBe(false);
    r.ui.settingsPanel.openPanel();
    r.ui.settingsPanel.closePanel();
    expect(r.menu.isOpen.value).toBe(false);
  });

  it('makes way for the windows that stay HTML', () => {
    for (const name of ['historyPanel', 'noticePanel', 'autoplayPanel'] as const) {
      const r = rig();
      r.menu.open();
      r.ui[name].openPanel();
      expect(r.menu.isOpen.value).toBe(false);
      expect(r.ui[name].isOpen).toBe(true);
    }
  });

  it('refuses while a round runs, and puts the panel back', () => {
    const r = rig();
    r.root.dataset['roundBusy'] = 'true';
    r.ui.mainMenuPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.ui.mainMenuPanel.isOpen).toBe(false);
    expect(r.log).toEqual([]);
    r.root.dataset['roundBusy'] = 'false';
    r.ui.mainMenuPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(true);
    // A round that starts under the open menu closes it, and the panel with it.
    r.root.dataset['roundBusy'] = 'true';
    r.fake.step(16);
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.ui.mainMenuPanel.isOpen).toBe(false);
  });

  it('takes the caller’s own busy rule instead', () => {
    const r = rig({ busy: () => false });
    r.root.dataset['roundBusy'] = 'true';
    r.ui.mainMenuPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(true);
  });

  it('is not closed by the HUD’s tap-outside listener when the canvas is tapped', async () => {
    vi.useFakeTimers();
    try {
      const r = rig();
      // What open-slot-ui does: any press outside the HTML menu closes the menu panel.
      const closer = (): void => r.ui.mainMenuPanel.closePanel();
      document.addEventListener('pointerdown', closer, true);
      r.ui.mainMenuPanel.openPanel();
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      canvas.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(r.ui.mainMenuPanel.isOpen).toBe(false);
      expect(r.menu.isOpen.value).toBe(true);
      vi.runAllTimers();
      // The panel is closed already; the canvas menu closing later leaves it so.
      await r.menu.close();
      expect(r.ui.mainMenuPanel.isOpen).toBe(false);
      // With no tap in flight a close of the panel is a real one again.
      r.ui.mainMenuPanel.openPanel();
      expect(r.menu.isOpen.value).toBe(true);
      document.removeEventListener('pointerdown', closer, true);
      r.ui.mainMenuPanel.closePanel();
      expect(r.menu.isOpen.value).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets go of everything on unmount', () => {
    const r = rig();
    r.menu.open();
    r.menu.unmount();
    expect(r.view.destroyed).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(r.root.hasAttribute('inert')).toBe(false);
    expect(r.fake.tickers).toBe(0);
    // The HUD is as it was: its panels open and nothing follows.
    r.ui.mainMenuPanel.openPanel();
    expect(r.menu.isOpen.value).toBe(false);
    expect(r.ui.mainMenuPanel.isOpen).toBe(true);
    r.locale.set('ar');
    expect(r.root.hasAttribute(MENU_ATTR)).toBe(false);
  });
});

describe('open-slot-ui blocks as menu blocks', () => {
  type Spec = Parameters<typeof blocksFromSpec>[0];
  const from = (blocks: unknown[], ctx: Parameters<typeof blocksFromSpec>[1] = {}): MenuBlock[] => blocksFromSpec(blocks as unknown as Spec, ctx);

  it('reads bold out of the rules copy', () => {
    expect(specText('plain')).toBe('plain');
    expect(specText('Win **up to 5,000×** now')).toEqual([{ text: 'Win ' }, { text: 'up to 5,000×', bold: true }, { text: ' now' }]);
  });

  it('builds the placeholders from the facts', () => {
    const vars = factVars({ modes: [{ id: 'base', name: 'Base', rtp: 96.5, maxWinX: 5000 }, { id: 'buy', name: 'Bonus buy', kind: 'buy', cost: 100, rtp: 96.6 }, { id: 'ante', name: 'Ante', cost: 0.25 }], freeSpins: { count: 10, retrigger: false }, maxWinCapX: 10000 } as never, { 'game.name': 'Golden Rush' });
    expect(vars).toMatchObject({ 'rtp.base': '96.50%', 'maxWin.base': '5,000×', 'cost.buy': '100×', 'price.buy': '100×', 'price.ante': '1.25×', 'name.buy': 'Bonus buy', 'freeSpins.count': 10, 'freeSpins.retrigger': 'cannot', maxWinCap: '10,000×', 'game.name': 'Golden Rush' });
    expect(modeStats({ modes: [{ id: 'base', name: 'Base', rtp: 96.5 }] } as never, (s) => s)).toEqual([{ label: 'RTP, Base', value: '96.50%' }]);
    expect(factVars(undefined)).toEqual({});
  });

  it('translates the kinds a rules page is made of', () => {
    const out = from([
      { kind: 'heading', id: 'a', text: 'Features' },
      { kind: 'subheading', id: 'b', text: 'Wild' },
      { kind: 'text', id: 'c', text: 'The **wild** substitutes.' },
      { kind: 'callout', id: 'd', title: 'Bonus', text: 'Three scatters.', tone: 'bonus' },
      { kind: 'steps', id: 'e', items: ['One', 'Two'], ordered: true },
      { kind: 'kv', id: 'f', items: [{ term: 'Wild', text: 'Substitutes.' }] },
      { kind: 'symbols', id: 'g', counts: ['3', '4'], rows: [{ symbol: 'crown', name: 'Crown', pays: ['2×', '10×'] }] },
      { kind: 'paylines', id: 'h', reels: 5, rows: 3, lines: [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0]] },
      { kind: 'legal', id: 'i', text: 'Malfunction voids all pays.' },
      { kind: 'link', id: 'j', text: 'Terms', href: 'https://example.test' },
      { kind: 'divider', id: 'k' },
      { kind: 'media', id: 'l', src: 'wild.png', title: 'Wild', text: 'Substitutes.', side: 'right' },
      { kind: 'stepper', id: 'm' },
    ], { symbolImage: (symbol) => `${symbol}.png` });
    expect(out.map((b) => b.type)).toEqual(['heading', 'heading', 'paragraph', 'callout', 'list', 'table', 'table', 'custom', 'paragraph', 'paragraph', 'divider', 'image']);
    expect(out[0]).toMatchObject({ level: 1 });
    expect(out[1]).toMatchObject({ level: 2 });
    expect(out[2]).toMatchObject({ text: [{ text: 'The ' }, { text: 'wild', bold: true }, { text: ' substitutes.' }] });
    expect(out[3]).toMatchObject({ tone: 'accent', title: 'Bonus' });
    expect(out[4]).toMatchObject({ ordered: true, items: ['One', 'Two'] });
    expect(out[5]).toMatchObject({ wrap: true });
    expect(out[6]).toMatchObject({ columns: ['3', '4'], rows: [{ image: 'crown.png', label: 'Crown', cells: ['2×', '10×'] }] });
    expect(out[7]).toMatchObject({ alt: '2 paylines' });
    expect(out[8]).toMatchObject({ tone: 'small' });
    expect(out[9]).toMatchObject({ text: [{ text: 'Terms', href: 'https://example.test' }] });
    expect(out[11]).toMatchObject({ side: 'end', title: 'Wild' });
  });

  it('drops a heading with nothing under it, keeps one over a smaller heading', () => {
    const out = from([
      { kind: 'heading', id: 'a', text: 'Kept' },
      { kind: 'subheading', id: 'b', text: 'Kept too' },
      { kind: 'text', id: 'c', text: 'Body.' },
      { kind: 'heading', id: 'd', text: 'Empty' },
      { kind: 'heading', id: 'e', text: 'Last and empty' },
    ]);
    expect(out.map((b) => (b.type === 'heading' ? b.text : b.type))).toEqual(['Kept', 'Kept too', 'paragraph']);
  });

  it('binds control blocks to the HUD’s controls, and skips the ones it cannot find', () => {
    const volume = slider(0.4);
    const haptics = toggle(true);
    const pressed = vi.fn();
    const controls: Record<string, unknown> = { volume, haptics, reset: { activate: pressed } };
    const out = from([
      { kind: 'slider', id: 'volume', label: 'Volume' },
      { kind: 'toggle', id: 'haptics', label: 'Haptics', hint: 'Vibrate on a win' },
      { kind: 'button', id: 'reset', label: 'Reset' },
      { kind: 'toggle', id: 'unknown', label: 'Unknown' },
    ], { control: (id) => controls[id] });
    expect(out.map((b) => b.type)).toEqual(['slider', 'toggle', 'action']);
    const s = bindingOf((out[0] as SliderBlock).value);
    s.set(0.9);
    expect(volume.value.get()).toBe(0.9);
    const t = bindingOf((out[1] as ToggleBlock).value);
    t.set(false);
    expect(haptics.isOn).toBe(false);
    expect((out[1] as ToggleBlock).hint).toBe('Vibrate on a win');
    (out[2] as ActionBlock).onPress();
    expect(pressed).toHaveBeenCalledTimes(1);
  });
});

// Artube TRC, rows 16 and 46: "Spin on Spacebar" is a desktop option and is not offered on mobile.
// The canvas menu follows the rule the HTML menu removes its row by (src/menu/keyboard.ts).
describe('SPACEBAR TO SPIN is not offered on a touch device (TRC rows 16 and 46)', () => {
  const settingIds = (r: Rig): unknown[] => r.sections()[0]?.content.map((b) => ('id' in b ? b.id : b.type)) ?? [];
  /** A device whose answer to every media query in `yes` is "matches". */
  const device = (...yes: string[]): void => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: yes.includes(query), media: query, addEventListener() {}, removeEventListener() {} }));
  };
  afterEach(() => vi.unstubAllGlobals());

  it('a HUD forced to the touch layout (?channel=mobile, a portrait only game) has no row', () => {
    const ids = settingIds(rig({ channel: 'mobile' }));
    expect(ids).not.toContain('spacebar');
    expect(ids).toEqual(['sound', 'music', 'turbo', 'super-turbo', 'quick', 'history', 'lobby', 'bonus-terms', 'spacer', 'about']);
  });

  it('a phone (a finger for a pointer, no hover) has no row, whatever its size', () => {
    device(KEYBOARDLESS_QUERY);
    expect(settingIds(rig())).not.toContain('spacebar');
    expect(keyboardless()).toBe(true);
  });

  it('a desktop keeps the row: by its pointer, and when the operator says desktop on a touch screen', () => {
    device();
    expect(settingIds(rig())).toContain('spacebar');
    // A laptop with a touch screen still has a mouse and a keyboard: (pointer: coarse) alone is not a phone.
    device('(pointer: coarse)', '(any-pointer: coarse)');
    expect(settingIds(rig())).toContain('spacebar');
    device(KEYBOARDLESS_QUERY);
    expect(settingIds(rig({ channel: 'desktop' }))).toContain('spacebar');
    expect(keyboardless('desktop')).toBe(false);
    expect(keyboardless('mobile')).toBe(true);
  });

  it('with no matchMedia at all (a server, a test) the row stays', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(keyboardless()).toBe(false);
    expect(settingIds(rig())).toContain('spacebar');
  });
});
