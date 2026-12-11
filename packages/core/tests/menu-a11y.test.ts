// @vitest-environment jsdom
// The canvas menu's hidden HTML twin: what a screen reader and a keyboard get while the menu is
// open. Real headings, lists and tables for the copy, real inputs for the controls bound to the
// same values, focus moved in and given back, and the HUD behind made inert.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMenuA11y, type MenuA11y, type MenuA11yEvents, type MenuA11yInput, type MenuFocus } from '../src/menu/a11y';
import { createSilkMenu } from '../src/menu/menu';
import { menuValue, type MenuSection } from '../src/menu/model';
import { createFakeFreeze, createFakeStage, createFakeView, fakeMeasure } from '../src/menu/testing';

const ARABIC = 'تدفع الرموز من اليسار إلى اليمين.';

interface Rig {
  a11y: MenuA11y;
  hud: HTMLElement;
  spin: HTMLButtonElement;
  events: { [K in keyof MenuA11yEvents]: ReturnType<typeof vi.fn> };
  focus: MenuFocus[];
  sound: ReturnType<typeof menuValue<boolean>>;
  soundEnabled: ReturnType<typeof menuValue<boolean>>;
  volume: ReturnType<typeof menuValue<number>>;
  quality: ReturnType<typeof menuValue<string>>;
  input: MenuA11yInput;
  q<T extends HTMLElement>(selector: string): T;
}

function rig(): Rig {
  document.body.innerHTML = '<div id="open-slot-ui"><button id="SpinButton">Spin</button></div>';
  const hud = document.getElementById('open-slot-ui') as HTMLElement;
  const spin = document.getElementById('SpinButton') as HTMLButtonElement;
  const sound = menuValue(true);
  const soundEnabled = menuValue(true);
  const volume = menuValue(0.5);
  const quality = menuValue('high');
  const focus: MenuFocus[] = [];
  const events = {
    onClose: vi.fn(),
    onSection: vi.fn(),
    onFocus: vi.fn((target: MenuFocus) => void focus.push(target)),
    onAction: vi.fn(),
    onLink: vi.fn(),
    onKey: vi.fn((event: KeyboardEvent) => event.key === 'Escape' || event.key === 'PageDown'),
  };
  const sections: MenuSection[] = [
    {
      id: 'settings',
      title: 'Settings',
      content: [
        { type: 'toggle', id: 'sound', label: 'Sound', hint: 'Effects and music', value: sound, enabled: soundEnabled },
        { type: 'slider', id: 'volume', label: 'Volume', value: volume },
        { type: 'choice', id: 'quality', label: 'Quality', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], value: quality },
        { type: 'action', id: 'history', label: 'Bet history', onPress: () => {} },
      ],
    },
    {
      id: 'rules',
      title: 'Rules',
      content: [
        { type: 'heading', text: 'How to play' },
        { type: 'heading', text: 'Wilds', level: 2 },
        { type: 'paragraph', text: [{ text: 'Land ' }, { text: 'three scatters', bold: true }, { text: ', ' }, { text: 'really', italic: true }, { text: '. ' }, { text: 'Terms', href: 'https://example.test/terms' }, { image: 'coin.png', alt: 'coin' }] },
        { type: 'paragraph', text: ARABIC, dir: 'rtl' },
        { type: 'list', items: ['First', [{ text: 'Second', bold: true }]], ordered: true },
        { type: 'table', columns: ['3', '4', '5'], rows: [{ image: 'crown.png', label: 'Crown', cells: ['2×', '10×', '50×'] }] },
        { type: 'callout', title: 'Note', text: 'No retrigger.' },
        { type: 'divider' },
        { type: 'image', source: 'wild.png', alt: 'The wild symbol', caption: 'Wild' },
        { type: 'custom', height: 40, alt: '20 paylines', paint: () => {} },
        { type: 'group', title: 'More', content: [{ type: 'paragraph', text: 'Inside the group.' }] },
      ],
    },
  ];
  const a11y = createMenuA11y({ inert: [hud], labels: { close: 'Close menu' } }, events);
  return {
    a11y,
    hud,
    spin,
    events,
    focus,
    sound,
    soundEnabled,
    volume,
    quality,
    input: { title: 'Golden Rush', dir: 'ltr', sections, active: 'settings' },
    q: <T extends HTMLElement>(selector: string): T => {
      const found = a11y.element?.querySelector<T>(selector);
      if (!found) throw new Error(`nothing matches ${selector}`);
      return found;
    },
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the dialog', () => {
  it('is a modal dialog beside the HUD, hidden from the eye only', () => {
    const r = rig();
    expect(r.a11y.element).toBeNull();
    r.a11y.open(r.input);
    const dialog = r.a11y.element;
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBe('Golden Rush');
    expect(dialog?.getAttribute('dir')).toBe('ltr');
    expect(dialog?.parentElement).toBe(document.body);
    expect(r.hud.contains(dialog ?? null)).toBe(false);
    // Clipped to a pixel, not display:none: assistive technology still reads it.
    expect(dialog?.style.width).toBe('1px');
    expect(dialog?.style.overflow).toBe('hidden');
    expect(dialog?.style.display).toBe('');
    expect(dialog?.hasAttribute('hidden')).toBe(false);
    expect(dialog?.hasAttribute('aria-hidden')).toBe(false);
    expect(r.q('h2').textContent).toBe('Golden Rush');
    expect(r.q('[data-menu-close]').textContent).toBe('Close menu');
  });

  it('makes the HUD inert while open, and leaves it as it was', () => {
    const r = rig();
    r.a11y.open(r.input);
    expect(r.hud.hasAttribute('inert')).toBe(true);
    r.a11y.close();
    expect(r.hud.hasAttribute('inert')).toBe(false);
    expect(r.a11y.element).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // Inert already (the intro is up): it stays inert afterwards.
    r.hud.setAttribute('inert', '');
    r.a11y.open(r.input);
    r.a11y.close();
    expect(r.hud.hasAttribute('inert')).toBe(true);
  });

  it('takes focus in and gives it back', () => {
    const r = rig();
    r.spin.focus();
    expect(document.activeElement).toBe(r.spin);
    r.a11y.open(r.input);
    expect(document.activeElement).toBe(r.a11y.element);
    r.a11y.focusFirst();
    expect(document.activeElement).toBe(r.q('[data-menu-close]'));
    r.a11y.close();
    expect(document.activeElement).toBe(r.spin);
  });

  it('keeps Tab inside', () => {
    const r = rig();
    r.a11y.open(r.input);
    const stops = [...(r.a11y.element?.querySelectorAll<HTMLElement>('button,input') ?? [])];
    const first = stops[0] as HTMLElement;
    const last = stops[stops.length - 1] as HTMLElement;
    last.focus();
    const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    last.dispatchEvent(forward);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    const back = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    first.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    // In the middle the browser does its own thing.
    const middle = stops[2] as HTMLElement;
    middle.focus();
    const plain = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    middle.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    expect(r.events.onKey).not.toHaveBeenCalled();
  });

  it('hands keys to the menu and keeps them from the page behind', () => {
    const r = rig();
    const page = vi.fn();
    document.addEventListener('keydown', page);
    r.a11y.open(r.input);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    r.q('[data-menu-close]').dispatchEvent(escape);
    expect(r.events.onKey).toHaveBeenCalledTimes(1);
    expect(escape.defaultPrevented).toBe(true);
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    r.q('[data-menu-control="history"]').dispatchEvent(space);
    // Not used by the menu: the button gets its click, and the HUD's shortcut never sees it.
    expect(space.defaultPrevented).toBe(false);
    expect(page).not.toHaveBeenCalled();
    document.removeEventListener('keydown', page);
  });

  it('reports what has the focus, so the canvas can ring it', () => {
    const r = rig();
    r.a11y.open(r.input);
    r.q<HTMLInputElement>('[data-menu-control="sound"]').focus();
    expect(r.focus[r.focus.length - 1]).toEqual({ kind: 'control', id: 'sound' });
    r.q('[data-menu-tab="1"]').focus();
    expect(r.focus[r.focus.length - 1]).toEqual({ kind: 'tab', index: 1 });
    r.q('[data-menu-close]').focus();
    expect(r.focus[r.focus.length - 1]).toEqual({ kind: 'close' });
    r.q<HTMLElement>('[data-menu-close]').blur();
    expect(r.focus[r.focus.length - 1]).toBeNull();
  });

  it('does nothing twice, or when closed', () => {
    const r = rig();
    r.a11y.close();
    r.a11y.update(r.input);
    r.a11y.focusFirst();
    expect(r.a11y.contains(document.body)).toBe(false);
    r.a11y.open(r.input);
    const dialog = r.a11y.element;
    r.a11y.open(r.input);
    expect(r.a11y.element).toBe(dialog);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(r.a11y.contains(r.q('h2'))).toBe(true);
    expect(r.a11y.contains(r.spin)).toBe(false);
  });
});

describe('sections', () => {
  it('are tabs, with the one that shows selected', () => {
    const r = rig();
    r.a11y.open(r.input);
    const tabs = [...(r.a11y.element?.querySelectorAll('[role="tab"]') ?? [])];
    expect(tabs.map((t) => t.textContent)).toEqual(['Settings', 'Rules']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(r.q('[role="tabpanel"]').getAttribute('aria-label')).toBe('Settings');
    (tabs[1] as HTMLElement).click();
    expect(r.events.onSection).toHaveBeenCalledWith('rules');
  });

  it('are written again on a change, and focus stays on the tab that was pressed', () => {
    const r = rig();
    r.a11y.open(r.input);
    r.q('[data-menu-tab="1"]').focus();
    r.a11y.update({ ...r.input, active: 'rules' });
    expect(r.q('[data-menu-tab="1"]').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(r.q('[data-menu-tab="1"]'));
    expect(r.a11y.element?.querySelector('[data-menu-control="sound"]')).toBeNull();
    expect(r.q('h3').textContent).toBe('How to play');
  });

  it('a single section needs no tabs', () => {
    const r = rig();
    r.a11y.open({ ...r.input, sections: r.input.sections.slice(1), active: 'rules' });
    expect(r.a11y.element?.querySelector('[role="tablist"]')).toBeNull();
    expect(r.q('[role="region"]').getAttribute('aria-label')).toBe('Rules');
  });
});

describe('the copy', () => {
  it('is real headings, paragraphs, lists and tables', () => {
    const r = rig();
    r.a11y.open({ ...r.input, active: 'rules' });
    const panel = r.q('[role="tabpanel"]');
    // Under the dialog's h2: sections start at h3.
    expect([...panel.querySelectorAll('h3,h4')].map((h) => `${h.tagName}:${h.textContent}`)).toEqual(['H3:How to play', 'H4:Wilds', 'H4:More']);
    const p = panel.querySelector('p') as HTMLElement;
    expect(p.querySelector('strong')?.textContent).toBe('three scatters');
    expect(p.querySelector('em')?.textContent).toBe('really');
    expect(p.querySelector('a')?.getAttribute('href')).toBe('https://example.test/terms');
    expect(p.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('coin');
    expect(p.textContent).toBe('Land three scatters, really. Terms');
    const arabic = [...panel.querySelectorAll('p')].find((node) => node.textContent === ARABIC);
    expect(arabic?.getAttribute('dir')).toBe('rtl');

    const items = [...panel.querySelectorAll('ol > li')];
    expect(items.map((li) => li.textContent)).toEqual(['First', 'Second']);
    expect(items[1]?.querySelector('strong')).not.toBeNull();

    const table = panel.querySelector('table') as HTMLTableElement;
    expect([...table.querySelectorAll('thead th')].map((th) => `${th.getAttribute('scope')}:${th.textContent}`)).toEqual(['col:3', 'col:4', 'col:5']);
    expect(table.querySelector('tbody th')?.getAttribute('scope')).toBe('row');
    expect(table.querySelector('tbody th')?.textContent).toBe('Crown');
    expect([...table.querySelectorAll('tbody td')].map((td) => td.textContent)).toEqual(['2×', '10×', '50×']);
    // The header row has a cell over the row captions, so columns line up for a reader.
    expect(table.querySelectorAll('thead tr > *')).toHaveLength(4);

    expect(panel.querySelector('[role="note"]')?.textContent).toBe('NoteNo retrigger.');
    expect(panel.querySelector('hr')).not.toBeNull();
    expect(panel.querySelector('div > [role="img"]')?.getAttribute('aria-label')).toBe('The wild symbol');
    expect([...panel.querySelectorAll('p')].some((node) => node.textContent === '20 paylines')).toBe(true);
    const group = panel.querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe('More');
    expect(group?.querySelector('p')?.textContent).toBe('Inside the group.');
  });

  it('lets the menu open a link, as a tap on the canvas does', () => {
    const r = rig();
    r.a11y.open({ ...r.input, active: 'rules' });
    const link = r.q<HTMLAnchorElement>('a');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(r.events.onLink).toHaveBeenCalledTimes(1);
    expect(r.events.onLink.mock.calls[0]?.[0]).toMatchObject({ href: 'https://example.test/terms' });
  });

  it('follows the menu’s direction', () => {
    const r = rig();
    r.a11y.open({ ...r.input, dir: 'rtl' });
    expect(r.a11y.element?.getAttribute('dir')).toBe('rtl');
  });
});

describe('the controls', () => {
  it('a switch is a checkbox bound both ways', () => {
    const r = rig();
    r.a11y.open(r.input);
    const input = r.q<HTMLInputElement>('[data-menu-control="sound"]');
    expect(input.type).toBe('checkbox');
    expect(input.getAttribute('role')).toBe('switch');
    expect(input.checked).toBe(true);
    expect(input.labels?.[0]?.textContent).toBe('Sound');
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Effects and music');
    // From the keyboard to the value…
    input.click();
    expect(r.sound.get()).toBe(false);
    // …and from the value (the canvas switch was tapped) to the checkbox.
    r.sound.set(true);
    expect(input.checked).toBe(true);
    r.soundEnabled.set(false);
    expect(input.disabled).toBe(true);
  });

  it('shows what the value holds when it refuses a change', () => {
    const r = rig();
    const stubborn = { get: () => false, set: () => {}, subscribe: () => () => {} };
    r.a11y.open({ ...r.input, sections: [{ id: 'a', title: 'A', content: [{ type: 'toggle', id: 'music', label: 'Music', value: stubborn }] }], active: 'a' });
    const input = r.q<HTMLInputElement>('[data-menu-control="music"]');
    input.click();
    expect(input.checked).toBe(false);
  });

  it('a slider is a range with its value in words', () => {
    const r = rig();
    r.a11y.open(r.input);
    const input = r.q<HTMLInputElement>('[data-menu-control="volume"]');
    expect(input.type).toBe('range');
    expect(input.min).toBe('0');
    expect(input.max).toBe('1');
    expect(input.value).toBe('0.5');
    expect(input.getAttribute('aria-valuetext')).toBe('50%');
    expect(input.labels?.[0]?.textContent).toBe('Volume');
    input.value = '0.8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(r.volume.get()).toBe(0.8);
    expect(input.getAttribute('aria-valuetext')).toBe('80%');
    r.volume.set(0.25);
    expect(input.value).toBe('0.25');
    expect(input.getAttribute('aria-valuetext')).toBe('25%');
  });

  it('a choice is a group of radios', () => {
    const r = rig();
    r.a11y.open(r.input);
    const radios = [...(r.a11y.element?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? [])];
    expect(radios.map((radio) => radio.value)).toEqual(['low', 'high']);
    expect(radios.map((radio) => radio.checked)).toEqual([false, true]);
    expect(r.q('fieldset > legend').textContent).toBe('Quality');
    (radios[0] as HTMLInputElement).click();
    expect(r.quality.get()).toBe('low');
    r.quality.set('high');
    expect(radios.map((radio) => radio.checked)).toEqual([false, true]);
  });

  it('an action is a button', () => {
    const r = rig();
    r.a11y.open(r.input);
    const button = r.q<HTMLButtonElement>('[data-menu-control="history"]');
    expect(button.tagName).toBe('BUTTON');
    expect(button.textContent).toBe('Bet history');
    button.click();
    expect(r.events.onAction).toHaveBeenCalledTimes(1);
    expect(r.events.onAction.mock.calls[0]?.[0]).toMatchObject({ id: 'history' });
    r.q<HTMLButtonElement>('[data-menu-close]').click();
    expect(r.events.onClose).toHaveBeenCalledTimes(1);
  });

  it('stops listening to the values when it closes', () => {
    const r = rig();
    let watchers = 0;
    const counted = { get: () => true, set: () => {}, subscribe: () => (watchers++, () => void watchers--) };
    r.a11y.open({ ...r.input, sections: [{ id: 'a', title: 'A', content: [{ type: 'toggle', label: 'Counted', value: counted }] }], active: 'a' });
    expect(watchers).toBe(1);
    r.a11y.update({ ...r.input, sections: [{ id: 'a', title: 'A', content: [{ type: 'toggle', label: 'Counted', value: counted }] }], active: 'a' });
    expect(watchers).toBe(1);
    r.a11y.close();
    expect(watchers).toBe(0);
  });
});

describe('with the menu', () => {
  const mount = (): { menu: ReturnType<typeof createSilkMenu>; fake: ReturnType<typeof createFakeStage>; view: ReturnType<typeof createFakeView>; sound: ReturnType<typeof menuValue<boolean>>; hud: HTMLElement; spin: HTMLButtonElement; pressed: string[] } => {
    document.body.innerHTML = '<div id="open-slot-ui"><button id="SpinButton">Spin</button></div>';
    const hud = document.getElementById('open-slot-ui') as HTMLElement;
    const spin = document.getElementById('SpinButton') as HTMLButtonElement;
    const fake = createFakeStage();
    const view = createFakeView();
    const sound = menuValue(false);
    const pressed: string[] = [];
    const menu = createSilkMenu(fake.stage, {
      title: 'Golden Rush',
      reducedMotion: true,
      safeArea: {},
      a11y: { inert: [hud] },
      parts: { view: view.factory, freeze: createFakeFreeze().factory, measure: fakeMeasure },
      sections: [
        {
          id: 'settings',
          title: 'Settings',
          content: [
            { type: 'toggle', id: 'sound', label: 'Sound', value: sound },
            { type: 'action', id: 'history', label: 'History', closes: true, onPress: () => pressed.push('history') },
          ],
        },
        { id: 'rules', title: 'Rules', content: Array.from({ length: 60 }, (_, i) => ({ type: 'paragraph' as const, text: `Rule ${i}. ${'More words. '.repeat(12)}` })) },
      ],
    });
    return { menu, fake, view, sound, hud, spin, pressed };
  };
  const dialog = (): HTMLElement | null => document.querySelector('[data-artubeplate-menu]');

  it('exists only while the menu is open', async () => {
    const m = mount();
    expect(dialog()).toBeNull();
    m.spin.focus();
    m.menu.open();
    expect(dialog()?.getAttribute('aria-label')).toBe('Golden Rush');
    expect(m.hud.hasAttribute('inert')).toBe(true);
    expect(dialog()?.contains(document.activeElement)).toBe(true);
    await m.menu.close();
    expect(dialog()).toBeNull();
    expect(m.hud.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(m.spin);
  });

  it('Escape closes, from the dialog and from anywhere else', () => {
    const m = mount();
    m.menu.open();
    dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(m.menu.isOpen.value).toBe(false);
    m.menu.open();
    // Focus was lost to the page (a click on the canvas): the key still reaches the menu.
    (document.activeElement as HTMLElement | null)?.blur();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(m.menu.isOpen.value).toBe(false);
  });

  it('keeps the game’s shortcuts from firing behind it, and gives them back', async () => {
    const m = mount();
    const shortcut = vi.fn();
    document.addEventListener('keydown', shortcut);
    m.menu.open();
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(shortcut).not.toHaveBeenCalled();
    await m.menu.close();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(shortcut).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', shortcut);
  });

  it('scrolls the page with the keyboard', () => {
    const m = mount();
    m.menu.open('rules');
    const key = (name: string): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
      dialog()?.dispatchEvent(event);
      m.fake.step(16, 120);
      return event;
    };
    expect(key('PageDown').defaultPrevented).toBe(true);
    const page = m.view.scroll;
    expect(page).toBeGreaterThan(300);
    key('ArrowDown');
    expect(m.view.scroll).toBe(page + 48);
    key('End');
    const end = m.view.scroll;
    expect(end).toBeGreaterThan(page + 48);
    key('ArrowDown');
    expect(m.view.scroll).toBe(end);
    key('Home');
    expect(m.view.scroll).toBe(0);
    expect(key('a').defaultPrevented).toBe(false);
  });

  it('a proxy and the canvas row are one switch', () => {
    const m = mount();
    m.menu.open();
    const input = dialog()?.querySelector<HTMLInputElement>('[data-menu-control="sound"]');
    if (!input) throw new Error('no proxy');
    input.focus();
    m.fake.step(16);
    // The canvas shows where the keyboard is.
    expect(m.view.states[0]?.focus).toBe(true);
    input.click();
    expect(m.sound.get()).toBe(true);
    m.fake.step(16, 60);
    expect(m.view.states[0]?.value).toBe(true);
    // And the other way: a tap on the canvas row moves the checkbox.
    const box = m.view.page?.controls[0];
    const frame = m.view.scene?.frame;
    if (!box || !frame) throw new Error('not laid out');
    const x = frame.view.x + frame.column.x + box.x + 20;
    const y = frame.view.y + frame.padTop + box.y + box.h / 2;
    m.view.input.down(x, y, 1, true, 1);
    m.view.input.up(x, y, 1, 1.05);
    expect(m.sound.get()).toBe(false);
    expect(input.checked).toBe(false);
  });

  it('a tab proxy switches the section and the dialog follows', () => {
    const m = mount();
    m.menu.open();
    dialog()?.querySelector<HTMLElement>('[data-menu-tab="1"]')?.click();
    expect(m.menu.section.value).toBe('rules');
    expect(m.view.pageKey).toBe('rules');
    expect(dialog()?.querySelector('[data-menu-tab="1"]')?.getAttribute('aria-selected')).toBe('true');
    expect(dialog()?.querySelectorAll('[role="tabpanel"] p').length).toBe(60);
  });

  it('an action proxy runs the action and closes when the action leads away', () => {
    const m = mount();
    m.menu.open();
    dialog()?.querySelector<HTMLElement>('[data-menu-control="history"]')?.click();
    expect(m.pressed).toEqual(['history']);
    expect(m.menu.isOpen.value).toBe(false);
    expect(dialog()).toBeNull();
  });

  it('can be turned off', () => {
    const fake = createFakeStage();
    const menu = createSilkMenu(fake.stage, {
      a11y: false,
      reducedMotion: true,
      safeArea: {},
      parts: { view: createFakeView().factory, freeze: createFakeFreeze().factory, measure: fakeMeasure },
      sections: [{ id: 'a', title: 'A', content: [{ type: 'paragraph', text: 'x' }] }],
    });
    menu.open();
    expect(dialog()).toBeNull();
    menu.destroy();
  });
});
