// The canvas menu: settings, paytable and rules drawn with pixi-silk on the game's own canvas.
//
// `createSilkMenu(stage, options)` gives a menu that is closed and costs nothing: no display
// object, no ticker callback, no listener. `open()` builds it on `stage.modal`, freezes the game
// behind it (freeze.ts), mirrors it as a hidden HTML dialog for assistive technology (a11y.ts)
// and starts one small ticker callback; `close()` undoes all of that in the reverse order.
//
// This file is the menu's behaviour and holds no drawing code: it keeps the state (which section,
// what is hovered, pressed or focused, where the page is scrolled), asks layout.ts where things
// go, and tells the view (view.ts) what to show. A section is laid out once and kept until the
// column's width, the direction, the theme or the content changes; scrolling moves a container.
// While the menu is open and nothing moves, the ticker callback only checks the busy rule and
// the glyph atlas, and no frame is asked for (`stage.hold()` is taken only while the panel
// slides, the page scrolls or a switch's knob travels).
//
// Opening while a round runs follows `whenBusy`: `refuse` (the default, as the HTML menu's
// button is dead then), `defer` (open when the round is over) or `open`.

import type { Ticker } from 'pixi.js';
import { signal, type ReadSignal, type Signal } from 'pixi-silk/signal';
import { createMenuA11y, type MenuA11y, type MenuA11yEvents, type MenuA11yOptions, type MenuFocus } from './a11y';
import { freezeGame, prefersReducedMotion, stageAlive, type FreezeHandle, type FreezeOptions, type FreezeStage } from './freeze';
import {
  fitLine,
  hitPage,
  layoutFrame,
  layoutPage,
  layoutTabs,
  sliderAt,
  type MenuFrame,
  type MenuInsets,
  type MenuMeasure,
  type MenuMode,
  type MenuPage,
  type MenuRect,
  type TabBox,
  type TextSpec,
} from './layout';
import {
  bindingOf,
  blockText,
  flagOf,
  menuDir,
  resolveDir,
  sliderValueAt,
  type ActionBlock,
  type MenuDir,
  type MenuDirOption,
  type MenuReadable,
  type MenuSection,
  type MenuSpan,
  type MenuValue,
} from './model';
import { createSilkMeasure, type ChromeState, type ControlState, type MenuSkin } from './paint';
import { MenuScroller } from './scroll';
import { resolveMenuTheme, type MenuTheme, type MenuThemeInput } from './theme';
import { createMenuView, type MenuInput, type MenuScene, type MenuViewLike, type MenuViewOptions } from './view';

/** The stage the menu draws on: the kit's `GameStage` is one. */
export type SilkMenuStage = FreezeStage;

export interface SilkMenuOptions {
  sections?: readonly MenuSection[];
  /** The header's title. Default: none, or the section's own title when there is only one. */
  title?: string;
  /** Direction of the menu: its layout mirrors for `rtl`. `auto` reads the sections' text. Default `auto`. */
  dir?: MenuDirOption;
  /** Theme tokens that differ from the kit's skin. */
  theme?: MenuThemeInput;
  /** The font stack of every text. Short for `theme.font`. */
  font?: string;
  /** Painters of your own for the panel, the rows, the switch, the slider, the tabs, the close button. */
  skin?: MenuSkin;
  /** `auto` (the default) is full screen on a phone and a centred sheet elsewhere; `side` is a panel on one edge. */
  mode?: MenuMode | 'auto';
  /** The edge a `side` panel stands on. Default `end`. */
  side?: 'start' | 'end';
  /** What the notch and the home indicator take off each edge. Default: read from CSS `env(safe-area-inset-*)`. */
  safeArea?: Partial<MenuInsets> | (() => Partial<MenuInsets>);
  /** How the game freezes behind the menu, or `false` to leave it running under a plain veil. */
  freeze?: Omit<FreezeOptions, 'onFreeze' | 'busy'> | false;
  /**
   * The game is frozen (true) or live again (false). Pause idle loops, ambient particles and
   * background motion here, and duck the music if you like; do not pause the round's own timers.
   */
  onFreeze?: (frozen: boolean) => void;
  /** True while a round is running. */
  busy?: () => boolean;
  /** What `open()` does while `busy()`: refuse (default), open when the round is over, or open anyway. */
  whenBusy?: 'refuse' | 'defer' | 'open';
  /** A tap outside a sheet or a side panel closes the menu. Default true. */
  closeOnOutside?: boolean;
  /** Escape closes and the arrow keys, Page Up/Down, Home and End scroll. Default true. */
  keyboard?: boolean;
  /** The hidden HTML dialog for screen readers and keyboards, or `false` for none. */
  a11y?: MenuA11yOptions | false;
  /** No slide, no fade, no knob travel. Default: what `prefers-reduced-motion` says. */
  reducedMotion?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onSection?: (id: string) => void;
  /** The menu's pieces, replaceable: for tests, and for embeddings that draw or freeze their own way. */
  parts?: {
    view?: (options: MenuViewOptions) => MenuViewLike;
    freeze?: (stage: SilkMenuStage, options: FreezeOptions) => FreezeHandle;
    a11y?: (options: MenuA11yOptions, events: MenuA11yEvents) => MenuA11y;
    measure?: MenuMeasure;
  };
}

export interface SilkMenu {
  /** True from `open()` until `close()` is called (the closing animation is not "open"). */
  readonly isOpen: ReadSignal<boolean>;
  /** The id of the section that shows. Write it to switch. */
  readonly section: Signal<string>;
  /** Asked for while a round ran (`whenBusy: 'defer'`) and not open yet: it opens when the round ends. */
  readonly pending: boolean;
  /** Open, on a section if one is named. False when refused or deferred by the busy rule. */
  open(sectionId?: string): boolean;
  /** Close. Resolves when the panel is gone and the game is live again. */
  close(): Promise<void>;
  toggle(): void;
  /** Replace the content. An open menu shows it at once. */
  setSections(sections: readonly MenuSection[]): void;
  /** Change the title, the direction, the theme or the font: a language switch calls this with the new sections. */
  configure(options: Pick<SilkMenuOptions, 'title' | 'dir' | 'theme' | 'font'>): void;
  /** The content of the sections changed in place: lay it out again. */
  update(): void;
  destroy(): void;
}

type Phase = 'closed' | 'opening' | 'open' | 'closing';

type Target =
  | { kind: 'outside' }
  | { kind: 'panel' }
  | { kind: 'page' }
  | { kind: 'close' }
  | { kind: 'tab'; index: number }
  | { kind: 'control'; index: number; option: number }
  | { kind: 'link'; span: MenuSpan };

interface Press {
  pointer: number;
  x: number;
  y: number;
  touch: boolean;
  target: Target;
  mode: 'pending' | 'scroll' | 'slider' | 'dead';
}

interface Bound {
  value: MenuValue<boolean | number | string> | null;
  enabled: MenuReadable<boolean>;
  /** A switch's knob, 0 to 1. */
  t: number;
}

const inRect = (r: MenuRect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

const sameTarget = (a: Target, b: Target): boolean => {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'tab' && b.kind === 'tab') return a.index === b.index;
  if (a.kind === 'control' && b.kind === 'control') return a.index === b.index && a.option === b.option;
  if (a.kind === 'link' && b.kind === 'link') return a.span === b.span;
  return true;
};

/** The insets CSS reports for the notch and the home indicator, taken off the edges the canvas shares with the window. */
function readSafeArea(canvas: unknown): Partial<MenuInsets> {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function' || !document.body) return {};
  try {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const env = { top: parseFloat(style.paddingTop) || 0, right: parseFloat(style.paddingRight) || 0, bottom: parseFloat(style.paddingBottom) || 0, left: parseFloat(style.paddingLeft) || 0 };
    probe.remove();
    const rect = (canvas as { getBoundingClientRect?: () => { left: number; top: number; right: number; bottom: number } } | undefined)?.getBoundingClientRect?.();
    if (!rect || typeof innerWidth !== 'number') return env;
    // A canvas that stops short of the window's edge is already clear of that edge's inset.
    return {
      top: Math.max(0, env.top - rect.top),
      left: Math.max(0, env.left - rect.left),
      right: Math.max(0, env.right - (innerWidth - rect.right)),
      bottom: Math.max(0, env.bottom - (innerHeight - rect.bottom)),
    };
  } catch {
    return {};
  }
}

export function createSilkMenu(stage: SilkMenuStage, options: SilkMenuOptions = {}): SilkMenu {
  const parts = options.parts ?? {};
  let sections: readonly MenuSection[] = options.sections ?? [];
  let config = { title: options.title, dir: options.dir, theme: options.theme, font: options.font };
  let theme: MenuTheme = resolveMenuTheme({ ...config.theme, ...(config.font ? { font: config.font } : {}) });
  let dir: MenuDir = 'ltr';

  const isOpen = signal(false);
  const section = signal(sections[0]?.id ?? '');

  let phase: Phase = 'closed';
  let progress = 0;
  let deferred = false;
  let destroyed = false;
  let view: MenuViewLike | null = null;
  let a11y: MenuA11y | null = null;
  let measure: MenuMeasure | null = null;
  let frozen: FreezeHandle | null = null;
  let frame: MenuFrame | null = null;
  let tabs: TabBox[] = [];
  let page: MenuPage | null = null;
  let layoutKey = '';
  const pageCache = new Map<string, MenuPage>();
  const scrollMemo = new Map<string, number>();
  const scroller = new MenuScroller();
  let bounds: Bound[] = [];
  let unbind: Array<() => void> = [];
  let controlsDirty = false;
  let chromeDirty = false;
  let hover: Target = { kind: 'outside' };
  let press: Press | null = null;
  let focus: MenuFocus = null;
  let ticking = false;
  let unhold: (() => void) | null = null;
  let unresize: (() => void) | null = null;
  let keysOn = false;
  let reduced = false;
  let closing: Promise<void> | null = null;
  let closed: (() => void) | null = null;
  let shownScroll = Number.NaN;

  /** Asked through a function so that a check after `close()` is not narrowed away by the compiler. */
  const isClosed = (): boolean => phase === 'closed';
  const activeIndex = (): number => Math.max(0, sections.findIndex((s) => s.id === section.value));
  const activeSection = (): MenuSection | undefined => sections[activeIndex()];
  const titleText = (): string => config.title ?? (sections.length === 1 ? (sections[0]?.title ?? '') : '');

  // ── painting requests ─────────────────────────────────────────────────────
  const chromeState = (): ChromeState => ({
    active: activeIndex(),
    hoverTab: hover.kind === 'tab' ? hover.index : -1,
    pressTab: press && press.mode === 'pending' && press.target.kind === 'tab' ? press.target.index : -1,
    focusTab: focus?.kind === 'tab' ? focus.index : -1,
    close: { hover: hover.kind === 'close', press: !!press && press.mode === 'pending' && press.target.kind === 'close', focus: focus?.kind === 'close', enabled: true },
  });

  const controlStates = (): ControlState[] => {
    if (!page) return [];
    return page.controls.map((box, i) => {
      const bound = bounds[i];
      const pressed = press && (press.mode === 'pending' || press.mode === 'slider') && press.target.kind === 'control' && press.target.index === i ? press.target.option : null;
      return {
        value: bound?.value ? bound.value.get() : false,
        enabled: bound ? bound.enabled.get() : true,
        hover: hover.kind === 'control' && hover.index === i ? hover.option : null,
        press: pressed,
        focus: focus?.kind === 'control' && focus.id === box.id,
        t: bound?.t ?? 0,
      };
    });
  };

  const paintControls = (): void => {
    controlsDirty = false;
    view?.paintControls(controlStates());
    stage.invalidate();
  };

  const paintChrome = (): void => {
    chromeDirty = false;
    view?.paintChrome(chromeState());
    stage.invalidate();
  };

  // ── layout ────────────────────────────────────────────────────────────────
  const getMeasure = (): MenuMeasure => (measure ??= parts.measure ?? createSilkMeasure());

  const sectionDir = (s: MenuSection): MenuDir => (s.dir ? resolveDir(s.dir, `${s.title}\n${s.content.map(blockText).join('\n')}`, dir) : dir);

  const pageOf = (s: MenuSection): MenuPage => {
    let made = pageCache.get(s.id);
    if (!made && frame) {
      made = layoutPage(s.content, { width: frame.column.w, theme, dir: sectionDir(s), measure: getMeasure() });
      pageCache.set(s.id, made);
    }
    return made ?? { width: 0, height: 0, dir, ops: [], controls: [], hits: [], outline: [] };
  };

  const unbindControls = (): void => {
    for (const off of unbind) off();
    unbind = [];
    bounds = [];
  };

  const bindControls = (): void => {
    unbindControls();
    if (!page) return;
    bounds = page.controls.map((box) => {
      const block = box.block;
      const value: MenuValue<boolean | number | string> | null = block.type === 'toggle' ? bindingOf(block.value) : block.type === 'slider' ? bindingOf(block.value) : block.type === 'choice' ? bindingOf(block.value) : null;
      const enabled = flagOf(block.enabled);
      const bound: Bound = { value, enabled, t: value && block.type === 'toggle' && value.get() === true ? 1 : 0 };
      if (value) unbind.push(value.subscribe(() => (controlsDirty = true)));
      unbind.push(enabled.subscribe(() => (controlsDirty = true)));
      return bound;
    });
  };

  const a11yInput = (): { title: string; dir: MenuDir; sections: readonly MenuSection[]; active: string } => ({ title: titleText() || (activeSection()?.title ?? ''), dir, sections, active: section.value });

  /** Show the active section: its page (laid out once and kept), its controls and its scroll position. */
  const showSection = (keepScroll: boolean): void => {
    const s = activeSection();
    if (!frame || !view || !s) return;
    page = pageOf(s);
    bindControls();
    view.setPage(s.id, page);
    scroller.setBounds(frame.view.h, page.height + frame.padTop + frame.padBottom);
    scroller.reset(keepScroll ? (scrollMemo.get(s.id) ?? 0) : 0);
    shownScroll = scroller.y;
    view.setScroll(scroller.y);
    view.paintControls(controlStates());
    controlsDirty = false;
  };

  const relayout = (): void => {
    if (!view) return;
    // A page that is laid out again (a resize, new content) comes back where it was scrolled to.
    const shown = activeSection();
    if (shown && page) scrollMemo.set(shown.id, scroller.clamp(scroller.y));
    dir = menuDir(config.dir, sections, config.title ?? '');
    const safe = typeof options.safeArea === 'function' ? options.safeArea() : (options.safeArea ?? readSafeArea(stage.app.canvas));
    frame = layoutFrame({ width: stage.width, height: stage.height, safe, theme, dir, sections: sections.length, ...(options.mode ? { mode: options.mode } : {}), ...(options.side ? { side: options.side } : {}) });
    tabs = layoutTabs(frame, sections, theme, getMeasure());
    // Pages are kept while they would come out the same: same column, same direction.
    const key = `${frame.column.w}|${dir}`;
    if (key !== layoutKey) {
      layoutKey = key;
      pageCache.clear();
      view.dropPages();
    }
    const text = theme.text.uppercase ? titleText().toLocaleUpperCase() : titleText();
    let title: MenuScene['title'] = null;
    if (text) {
      const spec: TextSpec = { font: theme.font, size: frame.phone ? Math.min(theme.text.title, 18) : theme.text.title, weight: theme.text.headingWeight, italic: false, lineHeight: Math.round(theme.text.title * 1.25), letterSpacing: theme.text.uppercase ? theme.text.tracking : 0, dir: resolveDir('auto', text, dir) };
      title = { text, spec: fitLine(text, spec, frame.title.w, getMeasure(), theme.text.minScale).spec };
    }
    view.setScene({ frame, tabs, title, theme, dir, scrim: !frozen }, chromeState());
    showSection(true);
    view.setProgress(progress);
  };

  /** Everything that was laid out is stale: content, theme or font changed. */
  const invalidateContent = (): void => {
    pageCache.clear();
    view?.dropPages();
    layoutKey = '';
    measure = parts.measure ?? null;
  };

  // ── the ticker ────────────────────────────────────────────────────────────
  const startTicking = (): void => {
    if (ticking) return;
    ticking = true;
    stage.app.ticker.add(tick);
  };

  const stopTicking = (): void => {
    if (!ticking) return;
    ticking = false;
    // The stage may have been destroyed before the menu was (a game torn down with it open).
    if (stageAlive(stage)) stage.app.ticker.remove(tick);
    unhold?.();
    unhold = null;
  };

  const finishClose = (): void => {
    phase = 'closed';
    progress = 0;
    const s = activeSection();
    if (s) scrollMemo.set(s.id, scroller.clamp(scroller.y));
    scroller.reset(scroller.y);
    unbindControls();
    view?.setVisible(false);
    unresize?.();
    unresize = null;
    if (!deferred) stopTicking();
    if (stageAlive(stage)) stage.invalidate();
    const done = closed;
    closed = null;
    closing = null;
    done?.();
  };

  function tick(ticker: Ticker): void {
    const dt = Math.min(0.1, ticker.deltaMS / 1000);
    const rule = options.whenBusy ?? 'refuse';

    if (deferred && phase === 'closed') {
      if (!options.busy?.()) doOpen();
      return;
    }
    // A round that starts under an open menu (autoplay, a free round) is the player's to watch.
    if ((phase === 'open' || phase === 'opening') && rule !== 'open' && options.busy?.()) {
      void close();
      // With no animation the menu is already gone: there is nothing left to step.
      if (isClosed()) return;
    }

    let moving = false;
    if (phase === 'opening') {
      progress = reduced ? 1 : Math.min(1, progress + (dt * 1000) / Math.max(1, theme.motion.open));
      view?.setProgress(progress);
      if (progress >= 1) phase = 'open';
      else moving = true;
    } else if (phase === 'closing') {
      progress = reduced ? 0 : Math.max(0, progress - (dt * 1000) / Math.max(1, theme.motion.close));
      view?.setProgress(progress);
      if (progress <= 0) {
        finishClose();
        return;
      }
      moving = true;
    }

    if (scroller.moving) {
      scroller.step(dt);
      moving = true;
    }
    if (scroller.y !== shownScroll) {
      shownScroll = scroller.y;
      view?.setScroll(scroller.y);
      stage.invalidate();
    }

    // Knobs travel towards their values.
    for (const bound of bounds) {
      if (!bound.value) continue;
      const v = bound.value.get();
      if (typeof v !== 'boolean') continue;
      const to = v ? 1 : 0;
      if (bound.t === to) continue;
      const step = reduced ? 1 : (dt * 1000) / Math.max(1, theme.motion.toggle);
      bound.t = to > bound.t ? Math.min(to, bound.t + step) : Math.max(to, bound.t - step);
      controlsDirty = true;
      if (bound.t !== to) moving = true;
    }

    if (view?.refresh()) stage.invalidate();
    if (controlsDirty) paintControls();
    if (chromeDirty) paintChrome();

    if (moving && !unhold) unhold = stage.hold();
    else if (!moving && unhold) {
      unhold();
      unhold = null;
    }
  }

  // ── input ─────────────────────────────────────────────────────────────────
  const pagePoint = (x: number, y: number): { x: number; y: number } | null => {
    if (!frame) return null;
    return { x: x - (frame.view.x + frame.column.x), y: y - (frame.view.y + frame.padTop) + scroller.y };
  };

  const targetAt = (x: number, y: number): Target => {
    if (!frame) return { kind: 'outside' };
    if (!inRect(frame.panel, x, y)) return { kind: 'outside' };
    if (inRect(frame.close, x, y)) return { kind: 'close' };
    for (const tab of tabs) if (inRect(tab, x, y)) return { kind: 'tab', index: tab.index };
    if (inRect(frame.view, x, y) && page) {
      const p = pagePoint(x, y);
      const hit = p ? hitPage(page, p.x, p.y) : null;
      if (hit?.kind === 'control') return { kind: 'control', index: hit.index, option: hit.option };
      if (hit?.kind === 'link') return { kind: 'link', span: hit.span };
      return { kind: 'page' };
    }
    return { kind: 'panel' };
  };

  const isEnabled = (index: number): boolean => bounds[index]?.enabled.get() ?? true;

  const setSlider = (index: number, x: number): void => {
    const box = page?.controls[index];
    const bound = bounds[index];
    if (!box || !bound?.value || box.block.type !== 'slider' || !frame) return;
    const p = pagePoint(x, 0);
    if (!p) return;
    bound.value.set(sliderValueAt(box.block, sliderAt(box, p.x)));
    controlsDirty = true;
  };

  const openLink = (span: MenuSpan): void => {
    if (span.onPress) span.onPress();
    else if (span.href && typeof window !== 'undefined') window.open(span.href, '_blank', 'noopener,noreferrer');
  };

  const runAction = (block: ActionBlock): void => {
    // A row that leads elsewhere (the history, the lobby) takes the menu down first.
    if (block.closes) void close();
    block.onPress();
  };

  const activate = (target: Target): void => {
    switch (target.kind) {
      case 'close':
        void close();
        break;
      case 'outside':
        if (options.closeOnOutside !== false) void close();
        break;
      case 'tab': {
        const s = sections[target.index];
        if (s) section.value = s.id;
        break;
      }
      case 'link':
        openLink(target.span);
        break;
      case 'control': {
        const box = page?.controls[target.index];
        const bound = bounds[target.index];
        if (!box || !isEnabled(target.index)) break;
        const block = box.block;
        if (block.type === 'toggle' && bound?.value) bound.value.set(bound.value.get() !== true);
        else if (block.type === 'choice' && bound?.value) {
          const option = block.options[target.option];
          if (option) bound.value.set(option.value);
        } else if (block.type === 'action') runAction(block);
        controlsDirty = true;
        break;
      }
      default:
        break;
    }
  };

  const setHover = (next: Target): void => {
    if (sameTarget(hover, next)) return;
    const touchesChrome = hover.kind === 'tab' || hover.kind === 'close' || next.kind === 'tab' || next.kind === 'close';
    const touchesPage = hover.kind === 'control' || next.kind === 'control';
    hover = next;
    if (touchesChrome) chromeDirty = true;
    if (touchesPage) controlsDirty = true;
    if (view) view.root.cursor = next.kind === 'close' || next.kind === 'tab' || next.kind === 'link' || (next.kind === 'control' && isEnabled(next.index)) ? 'pointer' : 'default';
  };

  const endPress = (): void => {
    press = null;
    chromeDirty = true;
    controlsDirty = true;
  };

  const input: MenuInput = {
    down(x, y, pointer, touch, time) {
      if (phase !== 'open' && phase !== 'opening') return;
      if (press) return;
      const target = targetAt(x, y);
      press = { pointer, x, y, touch, target, mode: 'pending' };
      const onPage = target.kind === 'page' || target.kind === 'control' || target.kind === 'link';
      if (onPage && (scroller.velocity !== 0 || scroller.target !== null)) {
        // A finger on a moving page stops it, and that touch is not a tap on what it landed on.
        scroller.dragStart(y, time);
        press.mode = 'scroll';
      } else if (!touch && target.kind === 'control' && page?.controls[target.index]?.block.type === 'slider' && isEnabled(target.index)) {
        // A mouse on a track drags the thumb at once; a finger first has to show it is not scrolling.
        press.mode = 'slider';
        setSlider(target.index, x);
      }
      chromeDirty = true;
      controlsDirty = true;
    },
    move(x, y, pointer, time) {
      if (!press || press.pointer !== pointer) return;
      if (press.mode === 'scroll') {
        scroller.dragMove(y, time);
        return;
      }
      if (press.mode === 'slider') {
        if (press.target.kind === 'control') setSlider(press.target.index, x);
        return;
      }
      if (press.mode !== 'pending') return;
      const dx = x - press.x;
      const dy = y - press.y;
      const slop = press.touch ? 10 : 5;
      if (Math.abs(dx) < slop && Math.abs(dy) < slop) return;
      const target = press.target;
      const onPage = target.kind === 'page' || target.kind === 'control' || target.kind === 'link';
      if (target.kind === 'control' && page?.controls[target.index]?.block.type === 'slider' && Math.abs(dx) > Math.abs(dy) && isEnabled(target.index)) {
        press.mode = 'slider';
        setSlider(target.index, x);
      } else if (onPage && Math.abs(dy) >= Math.abs(dx)) {
        press.mode = 'scroll';
        scroller.dragStart(press.y, time);
        scroller.dragMove(y, time);
      } else if (onPage) {
        // A sideways drag on the page is neither a tap nor a scroll.
        press.mode = 'dead';
      } else return;
      chromeDirty = true;
      controlsDirty = true;
    },
    up(x, y, pointer, time) {
      if (!press || press.pointer !== pointer) return;
      const was = press;
      endPress();
      if (was.mode === 'scroll') scroller.dragEnd(time);
      else if (was.mode === 'pending' && phase === 'open') {
        const target = was.target;
        // A tap counts when the pointer is still on what it went down on.
        if (target.kind === 'control' && page?.controls[target.index]?.block.type === 'slider') {
          if (isEnabled(target.index)) setSlider(target.index, x);
        } else if (sameTarget(targetAt(x, y), target)) activate(target);
      }
      if (!was.touch) setHover(targetAt(x, y));
    },
    cancel(pointer) {
      if (!press || press.pointer !== pointer) return;
      if (press.mode === 'scroll') scroller.dragCancel();
      endPress();
    },
    hover(x, y) {
      if (phase === 'open') setHover(targetAt(x, y));
    },
    leave() {
      setHover({ kind: 'outside' });
    },
    wheel(x, y, deltaY, deltaMode) {
      if (phase !== 'open' || !frame || !inRect(frame.panel, x, y)) return;
      scroller.wheel(deltaY, deltaMode);
    },
  };

  /** A key, wherever focus is. True when the menu used it. */
  const handleKey = (event: KeyboardEvent): boolean => {
    if (phase !== 'open' && phase !== 'opening') return false;
    if (event.key === 'Escape') {
      void close();
      return true;
    }
    const target = event.target as { tagName?: string; type?: string } | null;
    const tag = target?.tagName ?? '';
    const type = target?.type ?? '';
    // A range, a radio or a select uses the arrows itself; a button or a checkbox uses space.
    if (tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && (type === 'range' || type === 'radio'))) return false;
    if (event.key === ' ' && (tag === 'BUTTON' || tag === 'INPUT' || tag === 'A')) return false;
    if (event.key === 'Tab' && a11y && !a11y.contains(event.target)) {
      a11y.focusFirst();
      return true;
    }
    return scroller.key(event.key, event.shiftKey);
  };

  const onWindowKey = (event: KeyboardEvent): void => {
    // Keys pressed inside the dialog are handled there (it also keeps them from the HUD).
    if (a11y?.contains(event.target)) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (handleKey(event)) event.preventDefault();
    // The game's shortcuts must not fire behind a modal: space would spin.
    event.stopPropagation();
  };

  const listenKeys = (on: boolean): void => {
    if (typeof window === 'undefined' || options.keyboard === false || on === keysOn) return;
    keysOn = on;
    if (on) window.addEventListener('keydown', onWindowKey, true);
    else window.removeEventListener('keydown', onWindowKey, true);
  };

  const onFocus = (next: MenuFocus): void => {
    focus = next;
    chromeDirty = true;
    controlsDirty = true;
    if (next?.kind === 'control' && page && frame) {
      const box = page.controls.find((c) => c.id === next.id);
      // The row the keyboard is on comes into the window.
      if (box) scroller.reveal(box.y + frame.padTop, box.h);
    }
  };

  // ── open and close ────────────────────────────────────────────────────────
  function doOpen(): void {
    deferred = false;
    phase = 'opening';
    reduced = options.reducedMotion ?? prefersReducedMotion();
    if (!view) {
      view = (parts.view ?? createMenuView)({ input, ...(options.skin ? { skin: options.skin } : {}), onChange: () => stage.invalidate() });
      stage.modal.addChild(view.root);
    }
    // The picture of the game is taken before the menu shows, so the menu is never in it.
    if (!frozen && options.freeze !== false) {
      frozen = (parts.freeze ?? freezeGame)(stage, { ...options.freeze, reducedMotion: reduced, ...(options.onFreeze ? { onFreeze: options.onFreeze } : {}) });
    }
    hover = { kind: 'outside' };
    press = null;
    focus = null;
    relayout();
    view.setVisible(true);
    if (reduced) {
      progress = 1;
      phase = 'open';
    }
    view.setProgress(progress);
    unresize ??= stage.onResize(() => {
      if (phase !== 'closed') relayout();
    });
    if (options.a11y !== false && !a11y) a11y = (parts.a11y ?? createMenuA11y)(options.a11y || {}, { onClose: () => void close(), onSection: (id) => (section.value = id), onFocus, onAction: runAction, onLink: openLink, onKey: handleKey });
    a11y?.open(a11yInput());
    listenKeys(true);
    // A close that was still playing is over: whoever awaited it is told.
    const interrupted = closed;
    closed = null;
    closing = null;
    interrupted?.();
    isOpen.value = true;
    startTicking();
    stage.invalidate();
    options.onOpen?.();
  }

  function open(sectionId?: string): boolean {
    if (destroyed) return false;
    if (sectionId !== undefined && sections.some((s) => s.id === sectionId)) section.value = sectionId;
    if (phase === 'open' || phase === 'opening') return true;
    if (sections.length === 0) return false;
    const rule = options.whenBusy ?? 'refuse';
    if (rule !== 'open' && options.busy?.()) {
      if (rule === 'defer') {
        deferred = true;
        startTicking();
      }
      return false;
    }
    doOpen();
    return true;
  }

  function close(): Promise<void> {
    if (deferred) {
      deferred = false;
      if (phase === 'closed') stopTicking();
    }
    if (phase === 'closed') return Promise.resolve();
    if (phase === 'closing' && closing) return closing;
    phase = 'closing';
    isOpen.value = false;
    // The HUD takes input and focus again at once, while the panel is still leaving.
    a11y?.close();
    listenKeys(false);
    if (press?.mode === 'scroll') scroller.dragCancel();
    press = null;
    hover = { kind: 'outside' };
    focus = null;
    const thaw = frozen ? frozen.release() : Promise.resolve();
    frozen = null;
    const gone = new Promise<void>((resolve) => (closed = resolve));
    const done = Promise.all([gone, thaw]).then(() => {
      if (phase === 'closed') options.onClose?.();
    });
    closing = done;
    if (reduced || progress <= 0) finishClose();
    else startTicking();
    return done;
  }

  section.subscribe((id, previous) => {
    if (id === previous) return;
    if (!sections.some((s) => s.id === id)) return;
    const from = sections.find((s) => s.id === previous);
    if (from && phase !== 'closed') scrollMemo.set(from.id, scroller.clamp(scroller.y));
    options.onSection?.(id);
    if (phase === 'closed' || !view) return;
    press = null;
    showSection(true);
    view.paintChrome(chromeState());
    a11y?.update(a11yInput());
    stage.invalidate();
  });

  const refreshOpen = (): void => {
    if (phase === 'closed' || !view) return;
    relayout();
    a11y?.update(a11yInput());
    stage.invalidate();
  };

  return {
    isOpen,
    section,
    get pending() {
      return deferred && !destroyed;
    },
    open,
    close,
    toggle() {
      if (phase === 'open' || phase === 'opening') void close();
      else open();
    },
    setSections(next) {
      sections = next;
      invalidateContent();
      scrollMemo.clear();
      if (!sections.some((s) => s.id === section.value)) section.value = sections[0]?.id ?? '';
      if (sections.length === 0) void close();
      else refreshOpen();
    },
    configure(next) {
      config = { ...config, ...next };
      theme = resolveMenuTheme({ ...config.theme, ...(config.font ? { font: config.font } : {}) });
      invalidateContent();
      refreshOpen();
    },
    update() {
      invalidateContent();
      refreshOpen();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      deferred = false;
      reduced = true;
      if (phase !== 'closed') void close();
      stopTicking();
      listenKeys(false);
      unresize?.();
      unresize = null;
      unbindControls();
      view?.destroy();
      view = null;
      a11y = null;
      pageCache.clear();
    },
  };
}
