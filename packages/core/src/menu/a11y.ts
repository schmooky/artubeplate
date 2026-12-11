// The canvas menu for people who cannot see or point at a canvas.
//
// A canvas is one opaque picture to a screen reader, and nothing on it can take keyboard focus.
// So while the menu is open the same sections exist a second time, as a real HTML dialog that is
// visually hidden: headings, paragraphs, lists and tables for the rules, a real checkbox for each
// switch, a range input for each slider, radio buttons for each choice, a button for each action,
// each tab and the close button. The proxies read and write the very values the canvas controls
// do, so there is one state and two ways to it.
//
// Focus moves into the dialog when it opens and back to where it was when it closes. Whatever
// sits behind the menu (the HUD) is made `inert` for that time, so neither Tab nor a screen
// reader's cursor walks into it; the dialog itself therefore lives outside the HUD's root. When a
// proxy takes focus the menu is told, and it rings the matching row on the canvas and scrolls it
// into view: a sighted keyboard user sees where they are.
//
// Needs a DOM. Where there is none (`document` undefined) every method does nothing.

import {
  bindingOf,
  controlId,
  flagOf,
  sliderText,
  type ActionBlock,
  type MenuBlock,
  type MenuControlBlock,
  type MenuDir,
  type MenuSection,
  type MenuSpan,
  type MenuText,
} from './model';

export type MenuFocus = { kind: 'control'; id: string } | { kind: 'tab'; index: number } | { kind: 'close' } | null;

export interface MenuA11yEvents {
  onClose(): void;
  onSection(id: string): void;
  /** A proxy took the keyboard focus, or focus left the dialog (null). */
  onFocus(target: MenuFocus): void;
  onAction(block: ActionBlock): void;
  onLink(span: MenuSpan): void;
  /** A key pressed inside the dialog. Return true when the menu used it. */
  onKey(event: KeyboardEvent): boolean;
}

export interface MenuA11yOptions {
  /** Where the dialog is added. Default `document.body`. It must not be inside anything made inert. */
  host?: HTMLElement | null;
  /** What becomes inert while the menu is open: the HUD's root. */
  inert?: readonly HTMLElement[] | (() => readonly HTMLElement[]);
  /** Words a screen reader says for the parts that have no caption on the canvas. */
  labels?: { close?: string; sections?: string };
}

export interface MenuA11yInput {
  title: string;
  dir: MenuDir;
  sections: readonly MenuSection[];
  /** The id of the section that shows. */
  active: string;
}

export interface MenuA11y {
  /** The dialog, while the menu is open. */
  readonly element: HTMLElement | null;
  open(input: MenuA11yInput): void;
  /** Write the dialog again after a change of section or content. Focus stays on its proxy when that still exists. */
  update(input: MenuA11yInput): void;
  close(): void;
  /** Move focus to the first thing in the dialog that takes it. */
  focusFirst(): void;
  contains(node: unknown): boolean;
}

/** A box one pixel big that clips its content: there for assistive technology, not for the eye. */
const HIDDEN = 'position:fixed;left:0;top:0;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;';

const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';

let serial = 0;

export function createMenuA11y(options: MenuA11yOptions, events: MenuA11yEvents): MenuA11y {
  const hasDom = typeof document !== 'undefined';
  let dialog: HTMLElement | null = null;
  let disposers: Array<() => void> = [];
  let inerted: Array<{ el: HTMLElement; had: boolean }> = [];
  let returnTo: Element | null = null;
  const uid = `artubeplate-menu-${++serial}`;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const inline = (parent: HTMLElement, text: MenuText | undefined): void => {
    if (text === undefined) return;
    if (typeof text === 'string') {
      parent.append(text);
      return;
    }
    for (const span of text) {
      if (span.icon !== undefined || span.image !== undefined) {
        if (span.alt) parent.append(el('span', { role: 'img', 'aria-label': span.alt }));
        continue;
      }
      const words = span.text ?? '';
      let node: HTMLElement | null = null;
      if (span.href) node = el('a', { href: span.href, target: '_blank', rel: 'noopener noreferrer' }, words);
      else if (span.onPress) {
        node = el('button', { type: 'button' }, words);
        node.addEventListener('click', () => events.onLink(span));
      } else if (span.bold) node = el('strong', {}, words);
      else if (span.italic) node = el('em', {}, words);
      if (span.href && node) {
        node.addEventListener('click', (event) => {
          // The menu opens the link itself, the same way a tap on the canvas does.
          event.preventDefault();
          events.onLink(span);
        });
      }
      parent.append(node ?? words);
    }
  };

  const withDir = <T extends HTMLElement>(node: T, block: MenuBlock): T => {
    if ('dir' in block && block.dir) node.setAttribute('dir', block.dir);
    return node;
  };

  const control = (block: MenuControlBlock, index: number): HTMLElement => {
    const id = controlId(block, index);
    const domId = `${uid}-${id}`;
    const wrap = el('div', { 'data-menu-row': id });
    const enabled = flagOf(block.enabled);
    const hint = block.hint ? el('span', { id: `${domId}-hint` }, block.hint) : null;
    const describe = (node: HTMLElement): void => {
      if (hint) node.setAttribute('aria-describedby', hint.id);
    };

    if (block.type === 'action') {
      const button = el('button', { type: 'button', id: domId, 'data-menu-control': id }, block.label);
      describe(button);
      button.disabled = !enabled.get();
      disposers.push(enabled.subscribe((on) => (button.disabled = !on)));
      button.addEventListener('click', () => events.onAction(block));
      wrap.append(button);
    } else if (block.type === 'toggle') {
      const value = bindingOf(block.value);
      const input = el('input', { type: 'checkbox', role: 'switch', id: domId, 'data-menu-control': id });
      describe(input);
      input.checked = value.get();
      input.disabled = !enabled.get();
      disposers.push(
        value.subscribe((on) => (input.checked = on)),
        enabled.subscribe((on) => (input.disabled = !on)),
      );
      input.addEventListener('change', () => {
        value.set(input.checked);
        // The value may refuse the change (music with the sound off): show what it holds.
        input.checked = value.get();
      });
      const label = el('label', { for: domId }, block.label);
      wrap.append(input, label);
    } else if (block.type === 'slider') {
      const value = bindingOf(block.value);
      const min = block.min ?? 0;
      const max = block.max ?? 1;
      const input = el('input', { type: 'range', id: domId, 'data-menu-control': id, min: String(min), max: String(max), step: String(block.step ?? (max - min) / 20) });
      describe(input);
      const show = (v: number): void => {
        input.value = String(v);
        input.setAttribute('aria-valuetext', sliderText(block, v));
      };
      show(value.get());
      input.disabled = !enabled.get();
      disposers.push(value.subscribe(show), enabled.subscribe((on) => (input.disabled = !on)));
      input.addEventListener('input', () => value.set(Number(input.value)));
      const label = el('label', { for: domId }, block.label);
      wrap.append(label, input);
    } else {
      const value = bindingOf(block.value);
      const group = el('fieldset', { id: domId });
      describe(group);
      group.append(el('legend', {}, block.label));
      const radios: HTMLInputElement[] = [];
      block.options.forEach((option, i) => {
        const radio = el('input', { type: 'radio', name: domId, id: `${domId}-${i}`, value: option.value, 'data-menu-control': id });
        radio.checked = value.get() === option.value;
        radio.disabled = !enabled.get();
        radio.addEventListener('change', () => {
          if (radio.checked) value.set(option.value);
        });
        radios.push(radio);
        group.append(radio, el('label', { for: `${domId}-${i}` }, option.label));
      });
      disposers.push(
        value.subscribe((v) => radios.forEach((radio) => (radio.checked = radio.value === v))),
        enabled.subscribe((on) => radios.forEach((radio) => (radio.disabled = !on))),
      );
      wrap.append(group);
    }
    if (hint) wrap.append(hint);
    return withDir(wrap, block);
  };

  const blocksInto = (parent: HTMLElement, blocks: readonly MenuBlock[], counter: { n: number }): void => {
    for (const block of blocks) {
      switch (block.type) {
        case 'heading':
          // The dialog's own title is the h2, so sections start at h3.
          parent.append(withDir(el(`h${Math.min(6, (block.level ?? 1) + 2)}` as 'h3', {}, block.text), block));
          break;
        case 'paragraph': {
          const p = withDir(el('p'), block);
          inline(p, block.text);
          parent.append(p);
          break;
        }
        case 'list': {
          const list = withDir(el(block.ordered ? 'ol' : 'ul'), block);
          for (const item of block.items) {
            const li = el('li');
            inline(li, item);
            list.append(li);
          }
          parent.append(list);
          break;
        }
        case 'table': {
          const table = withDir(el('table'), block);
          const hasLead = block.rows.some((r) => r.label || r.image !== undefined);
          if (block.columns?.length) {
            const head = el('tr');
            if (hasLead) head.append(el('td'));
            for (const caption of block.columns) head.append(el('th', { scope: 'col' }, caption));
            const thead = el('thead');
            thead.append(head);
            table.append(thead);
          }
          const body = el('tbody');
          for (const row of block.rows) {
            const tr = el('tr');
            if (hasLead) tr.append(el('th', { scope: 'row' }, row.label ?? ''));
            for (const cell of row.cells) tr.append(el('td', {}, cell));
            body.append(tr);
          }
          table.append(body);
          parent.append(table);
          break;
        }
        case 'image': {
          const figure = withDir(el('div'), block);
          if (block.alt) figure.append(el('span', { role: 'img', 'aria-label': block.alt }));
          if (block.title) figure.append(el('h5', {}, block.title));
          if (block.text !== undefined) {
            const p = el('p');
            inline(p, block.text);
            figure.append(p);
          }
          if (block.caption) figure.append(el('p', {}, block.caption));
          if (figure.childNodes.length) parent.append(figure);
          break;
        }
        case 'toggle':
        case 'slider':
        case 'choice':
        case 'action':
          parent.append(control(block, counter.n++));
          break;
        case 'divider':
          parent.append(el('hr'));
          break;
        case 'callout': {
          const note = withDir(el('div', { role: 'note' }), block);
          if (block.title) note.append(el('strong', {}, block.title));
          const p = el('p');
          inline(p, block.text);
          note.append(p);
          parent.append(note);
          break;
        }
        case 'group': {
          const group = withDir(el('div', { role: 'group' }), block);
          if (block.title) {
            group.setAttribute('aria-label', block.title);
            group.append(el('h4', {}, block.title));
          }
          blocksInto(group, block.content, counter);
          parent.append(group);
          break;
        }
        case 'custom':
          if (block.alt) parent.append(el('p', {}, block.alt));
          break;
        default:
          break;
      }
    }
  };

  const fill = (input: MenuA11yInput): void => {
    if (!dialog) return;
    for (const dispose of disposers) dispose();
    disposers = [];
    const keep = document.activeElement instanceof HTMLElement && dialog.contains(document.activeElement) ? document.activeElement.id : '';
    dialog.replaceChildren();
    dialog.setAttribute('dir', input.dir);
    dialog.setAttribute('aria-label', input.title);

    dialog.append(el('h2', {}, input.title));
    const close = el('button', { type: 'button', 'data-menu-close': '' }, options.labels?.close ?? 'Close');
    close.addEventListener('click', () => events.onClose());
    dialog.append(close);

    const active = input.sections.find((s) => s.id === input.active) ?? input.sections[0];
    if (input.sections.length > 1) {
      const tabs = el('div', { role: 'tablist', 'aria-label': options.labels?.sections ?? input.title });
      input.sections.forEach((section, index) => {
        const on = section === active;
        const tab = el('button', { type: 'button', role: 'tab', id: `${uid}-tab-${index}`, 'data-menu-tab': String(index), 'aria-selected': String(on), 'aria-controls': `${uid}-panel` }, section.title);
        tab.addEventListener('click', () => events.onSection(section.id));
        tabs.append(tab);
      });
      dialog.append(tabs);
    }
    const panel = el('div', { id: `${uid}-panel`, role: input.sections.length > 1 ? 'tabpanel' : 'region', 'aria-label': active?.title ?? input.title });
    if (active) {
      if (active.dir) panel.setAttribute('dir', active.dir);
      blocksInto(panel, active.content, { n: 0 });
    }
    dialog.append(panel);

    // Writing the dialog again dropped the focused proxy: focus goes to its successor, or to the dialog.
    if (keep) (dialog.querySelector<HTMLElement>(`#${cssId(keep)}`) ?? dialog).focus({ preventScroll: true });
  };

  const focusOf = (node: EventTarget | null): MenuFocus => {
    if (!(node instanceof Element)) return null;
    const controlNode = node.closest('[data-menu-control]');
    if (controlNode) return { kind: 'control', id: controlNode.getAttribute('data-menu-control') ?? '' };
    const tab = node.closest('[data-menu-tab]');
    if (tab) return { kind: 'tab', index: Number(tab.getAttribute('data-menu-tab')) };
    if (node.closest('[data-menu-close]')) return { kind: 'close' };
    return null;
  };

  const onFocusIn = (event: FocusEvent): void => events.onFocus(focusOf(event.target));
  const onFocusOut = (event: FocusEvent): void => {
    if (!dialog || !(event.relatedTarget instanceof Node) || !dialog.contains(event.relatedTarget)) events.onFocus(null);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!dialog) return;
    // Nothing typed in the menu reaches the HUD's shortcuts behind it (space would spin).
    event.stopPropagation();
    if (event.key === 'Tab') {
      // Focus stays in the dialog: past its last stop it starts again at the first.
      const stops = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) return;
      const at = document.activeElement;
      if (event.shiftKey && (at === first || at === dialog)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && at === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
      return;
    }
    if (events.onKey(event)) event.preventDefault();
  };

  return {
    get element() {
      return dialog;
    },
    open(input) {
      if (!hasDom || dialog) return;
      const host = options.host ?? document.body;
      if (!host) return;
      returnTo = document.activeElement;
      dialog = el('div', { role: 'dialog', 'aria-modal': 'true', tabindex: '-1', 'data-artubeplate-menu': '', style: HIDDEN });
      dialog.addEventListener('focusin', onFocusIn);
      dialog.addEventListener('focusout', onFocusOut);
      dialog.addEventListener('keydown', onKeyDown);
      host.append(dialog);
      fill(input);
      const targets = typeof options.inert === 'function' ? options.inert() : (options.inert ?? []);
      inerted = targets.map((target) => ({ el: target, had: target.hasAttribute('inert') }));
      for (const { el: target } of inerted) target.setAttribute('inert', '');
      dialog.focus({ preventScroll: true });
    },
    update(input) {
      if (dialog) fill(input);
    },
    close() {
      if (!dialog) return;
      for (const dispose of disposers) dispose();
      disposers = [];
      // The HUD takes input again before focus goes back to it: an inert element cannot be focused.
      for (const { el: target, had } of inerted) if (!had) target.removeAttribute('inert');
      inerted = [];
      const had = dialog.contains(document.activeElement) || document.activeElement === document.body;
      dialog.remove();
      dialog = null;
      if (had && returnTo instanceof HTMLElement && returnTo.isConnected) returnTo.focus({ preventScroll: true });
      returnTo = null;
    },
    focusFirst() {
      (dialog?.querySelector<HTMLElement>(FOCUSABLE) ?? dialog)?.focus({ preventScroll: true });
    },
    contains(node) {
      return !!dialog && typeof Node !== 'undefined' && node instanceof Node && dialog.contains(node);
    },
  };
}

/** An id as a CSS selector fragment: ids here hold letters, digits and dashes, anything else is escaped. */
const cssId = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`);
