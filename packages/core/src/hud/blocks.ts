// HUD blocks: the bar's controls as canvas Containers, each wired to open-slot-ui's logic, for a
// game that lays out a bar of its own (`bar: 'own'`, docs/LAYOUT.md).
//
//   const b = hudBlocks(ctx.hud, { invalidate: () => ctx.stage?.invalidate() });
//   const bar = new BlockLayout({ hud: ctx.hud });
//   bar.add([b.betDown, b.spin, b.betUp], { landscape: { anchor: 'right', direction: 'column' }, portrait: { anchor: 'bottom' } });
//   ctx.stage!.hud.addChild(bar);
//
// A block does what the stock button does: the same logic call, the same "may it be pressed now"
// (the HUD's input lock included), the same faces (spin's play, stop and auto). Where that logic
// lives only in the stock bar's markup (the buy sheet, START in the autoplay picker) the block
// presses the hidden stock button.
//
// The face is yours: a painter (the Silk HUD's `HudPainter`), a skin (`HudButtonSkin`: a Spine
// button, a sprite sheet), any display object, or one display object per state. The default faces
// are the stock bar's look, drawn with pixi-silk.

import { Container, Rectangle, type DestroyOptions, type FederatedPointerEvent, type Graphics, type Text, type TextStyleOptions } from 'pixi.js';
import { Graphics as PixiGraphics } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { formatAmount, labelFor, type OpenUI } from '@open-slot-ui/core';
import { drawPanel, label, setLabel, type PanelName, type PanelStyle } from '../ui/components';
import type { HudButtonSkin, HudButtonState } from '../spine/types';
import { setSound, soundOn } from './bar-buttons';
import { pressable, type Pressable, type SignalLike } from './bridge';
import { drawIcon } from './icons';
import type { Prim } from './mirror';
import type { HudControlView } from './silk-hud';
import { stack } from './block-layout';

// ── what a block is told and what it shows ────────────────────────────────────

/** A size in design units. */
export interface BlockSize {
  width: number;
  height: number;
}

/** What a face is told: the Silk HUD's control view, plus a value and the keyboard focus. */
export interface BlockView extends HudControlView {
  /** What the face may write on itself: the autoplay rounds left, the free spins left, BUY BONUS. `''` for nothing. */
  value: string;
  /** Its stock twin has the keyboard focus (`hudOptions: { focus: true }`): draw a ring. */
  focused: boolean;
}

/** A display object that shows the view it is told. `HudButtonSkin` (a Spine button) is one. */
export interface BlockSkin {
  /** Centred on its origin. */
  readonly view: Container;
  /** The size it was drawn for: it is scaled so this fits the block. */
  readonly size: BlockSize;
  update(view: Readonly<BlockView>): void;
  destroy(): void;
}

/** One display object per state, each centred on its origin. `idle` stands in for a state it lacks (dimmed when disabled). */
export interface BlockStateFaces {
  idle: Container;
  hover?: Container;
  pressed?: Container;
  disabled?: Container;
}

/**
 * Draws a block's face into `g`, whose origin is the block's centre. Return false for the default
 * face. A Silk HUD `HudPainter` is one (its prims are empty here).
 */
export type BlockPainter = (g: SilkGraphics, view: Readonly<BlockView>, prims: readonly Prim[]) => boolean | void;

/**
 * A block's look: a painter drawing into a SilkGraphics centred on the block (a Silk HUD
 * `HudPainter` works as it is), a skin (`HudButtonSkin`, `BlockSkin`), one display object (dimmed
 * while disabled; drive it from `onView`), or one display object per state.
 */
export type BlockFace = BlockPainter | BlockSkin | HudButtonSkin | Container | BlockStateFaces;

export interface BlockOptions {
  face?: BlockFace;
  /** The block's box in design units: the layout places it, the face fills it, a tap anywhere in it counts. */
  size?: Partial<BlockSize>;
  /** Scale of the face while pressed. Default 0.94; 1 for none. */
  press?: number;
  /** Called with the view whenever it changes: drive a Spine or a sprite face from here. */
  onView?: (view: Readonly<BlockView>) => void;
  /** Called after a press fired the logic (a sound, a log line). */
  onPress?: () => void;
  /** Replaces what a press does; the gate still applies. A buy button that buys one mode at once, say. */
  action?: (tap: BlockTap) => void;
  /** Asked for a frame after the look changed: the stage's `invalidate`, with render on demand. */
  invalidate?: () => void;
  label?: string;
}

/** What a block reads from the logic whenever something it watches changes. Every field is optional. */
export interface BlockRead {
  /** May it be pressed now. Default true. */
  enabled?: boolean;
  /** Is it on screen at all (a game without a buy feature has no buy button). Default true. */
  shown?: boolean;
  /** The face it shows: `play` | `stop` | `auto` | `start` for spin, `on` | `off` for a toggle, `''` otherwise. */
  mode?: string;
  /** Its panel is open, or its switch is on. */
  active?: boolean;
  /** A round or a run is going. */
  busy?: boolean;
  value?: string;
}

/** What a press knows about the tap that made it. */
export interface BlockTap {
  /**
   * This same tap closed the block's `panel`: the HUD closes the autoplay sheet and the HTML menu
   * on any tap outside them, before the block hears of it. The menu button then does nothing more;
   * spin starts the run picked in the sheet. False for `press()` from code.
   */
  closedPanel: boolean;
}

/** A control: what it watches, what it reads, what a press does. Every ready block is one. */
export interface BlockSpec {
  name: string;
  /** Signals whose change may change what `read` returns. */
  watch: ReadonlyArray<SignalLike<unknown>>;
  read(): BlockRead;
  press(tap: BlockTap): void;
  /** The stock button(s) it stands for, as a selector: their keyboard focus shows on the block. */
  twin?: string;
  /** A panel the HUD closes on any tap outside it, for `tap.closedPanel`. */
  panel?: { readonly isOpen: boolean; readonly state: SignalLike<unknown> };
  /** The face when the game gives none, and the size. */
  face?: () => BlockFace;
  size?: BlockSize;
  /** Where its twin lives. */
  root?: HTMLElement | null;
}

/** The HUD as the blocks use it: `ctx.hud` in `mountView`, or `game.hud`. */
export interface BlockHud {
  readonly ui: OpenUI;
  /** The stock bar's root: for the buy sheet, the autoplay START and the keyboard focus. */
  readonly root?: HTMLElement | null;
}

// ── faces ─────────────────────────────────────────────────────────────────────

interface MountedFace {
  update(view: Readonly<BlockView>): void;
  destroy(): void;
}

const isSkin = (f: BlockFace): f is BlockSkin => typeof f === 'object' && 'update' in f && 'view' in f && 'size' in f;
const isDisplay = (f: BlockFace): f is Container => typeof (f as Container).addChild === 'function';

/** Puts `face` in `holder`. `own`: the block made it (the default face) and destroys it with itself. */
function mountFace(face: BlockFace, holder: Container, size: BlockSize, fallback: () => BlockFace, own = false): MountedFace {
  if (typeof face === 'function') {
    const g = new SilkGraphics();
    holder.addChild(g);
    let spare: MountedFace | null = null;
    return {
      update(view) {
        g.clear();
        if (face(g, view, []) !== false) {
          if (spare) spare.destroy();
          spare = null;
          return;
        }
        // The painter declined: the default face draws it.
        spare ??= mountFace(fallback(), holder, size, fallback, true);
        spare.update(view);
      },
      destroy() {
        spare?.destroy();
        g.destroy();
      },
    };
  }
  if (isSkin(face)) {
    holder.addChild(face.view);
    face.view.scale.set(Math.min(size.width / face.size.width, size.height / face.size.height) || 1);
    return {
      update: (view) => face.update(view),
      // A skin the game gave is the game's: it goes back to the game, not to the bin.
      destroy: () => (own ? face.destroy() : void (face.view.parent === holder && holder.removeChild(face.view))),
    };
  }
  if (isDisplay(face)) {
    holder.addChild(face);
    return {
      update: (view) => void (face.alpha = view.state === 'disabled' ? 0.45 : 1),
      destroy: () => void (face.parent === holder && holder.removeChild(face)),
    };
  }
  const states = face;
  const all = [...new Set([states.idle, states.hover, states.pressed, states.disabled].filter((d): d is Container => !!d))];
  holder.addChild(...all);
  return {
    update(view) {
      const pick = states[view.state] ?? states.idle;
      for (const d of all) d.visible = d === pick;
      pick.alpha = view.state === 'disabled' && !states.disabled ? 0.45 : 1;
    },
    destroy: () => void all.forEach((d) => d.parent === holder && holder.removeChild(d)),
  };
}

// ── the block ─────────────────────────────────────────────────────────────────

const now = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());

/**
 * After a tap with a finger, the browser sends a click to whatever HTML is under it by then: a
 * sheet the tap just opened (autoplay, buy). That click was never meant for the sheet: drop it.
 */
function dropGhostClick(doc: Document): void {
  const until = now() + 450;
  const off = (): void => doc.removeEventListener('click', drop, true);
  function drop(e: MouseEvent): void {
    if (now() > until) return off();
    if (e.target instanceof HTMLCanvasElement) return;
    e.preventDefault();
    e.stopPropagation();
    off();
  }
  doc.addEventListener('click', drop, true);
  setTimeout(off, 500);
}

/**
 * One control on the canvas: a face, a hit box of `size`, and the logic it stands for. The ready
 * ones come from `spinButton`, `betUpButton` and the rest; `customBlock` makes one of your own.
 * Emits `relayout` when it shows or hides itself, so its layout closes the gap.
 */
export class HudBlock extends Container {
  /** Which control it is: `spin`, `betUp`, … */
  readonly control: string;
  readonly size: BlockSize;
  private readonly holder = new Container();
  private readonly spec: BlockSpec;
  private readonly opts: BlockOptions;
  private face: MountedFace;
  private pointer: HudButtonState = 'idle';
  private focused = false;
  private hiddenByGame = false;
  private shown = true;
  private key = '';
  private readonly offs: Array<() => void> = [];
  private readonly button: Pressable;
  /** The default face: the stock look, made fresh. */
  private readonly fallback = (): BlockFace => (this.spec.face ? this.spec.face() : plateFace(this.size, () => null));
  private closedAt = -Infinity;
  private downClosed = false;

  constructor(spec: BlockSpec, opts: BlockOptions = {}) {
    super({ label: opts.label ?? `block:${spec.name}` });
    this.control = spec.name;
    this.spec = spec;
    this.opts = opts;
    this.size = { width: opts.size?.width ?? spec.size?.width ?? 72, height: opts.size?.height ?? spec.size?.height ?? 72 };
    this.hitArea = new Rectangle(-this.size.width / 2, -this.size.height / 2, this.size.width, this.size.height);
    this.addChild(this.holder);
    this.face = opts.face ? mountFace(opts.face, this.holder, this.size, this.fallback) : mountFace(this.fallback(), this.holder, this.size, this.fallback, true);

    const panel = spec.panel;
    if (panel) {
      let open = panel.isOpen;
      this.offs.push(
        panel.state.subscribe(() => {
          if (open && !panel.isOpen) this.closedAt = now();
          open = panel.isOpen;
        }),
      );
      // The HUD's outside-tap closer runs first, in the capture phase of this same pointerdown.
      // The close belongs to one tap only.
      const onDown = (): void => {
        this.downClosed = now() - this.closedAt < 150;
        this.closedAt = -Infinity;
      };
      const onLeave = (): void => void (this.downClosed = false);
      this.on('pointerdown', onDown).on('pointerupoutside', onLeave);
      this.offs.push(() => void this.off('pointerdown', onDown).off('pointerupoutside', onLeave));
    }

    const self = this;
    this.button = pressable(
      this,
      {
        get interactable() {
          const r = self.readNow();
          return r.enabled && r.shown;
        },
        activate: () => this.fire(),
      },
      {
        watch: spec.watch,
        onState: (s) => {
          this.pointer = s;
          this.paint();
        },
        ...(opts.onPress ? { onPress: opts.onPress } : {}),
      },
    );
    for (const s of spec.watch) this.offs.push(s.subscribe(() => this.refresh()));
    const onUp = (e: FederatedPointerEvent): void => {
      if (e.pointerType !== 'mouse' && typeof document !== 'undefined') dropGhostClick(document);
    };
    this.on('pointerup', onUp);
    this.offs.push(() => void this.off('pointerup', onUp));
    this.watchFocus();
    this.refresh();
  }

  /** What the face shows now. */
  get view(): Readonly<BlockView> {
    const r = this.readNow();
    const state: HudButtonState = !r.enabled ? 'disabled' : this.pointer === 'disabled' ? 'idle' : this.pointer;
    const { width, height } = this.size;
    return { id: this.control, name: this.control, mode: r.mode, state, busy: r.busy, active: r.active, x: 0, y: 0, width, height, rotation: 0, alpha: 1, value: r.value, focused: this.focused };
  }

  /** Fire the logic as a tap would. False (and nothing fired) while it may not be pressed. */
  press(): boolean {
    this.downClosed = false;
    return this.button.press();
  }

  /** Take it off screen (or put it back) whatever the logic says; its layout closes the gap. */
  setHidden(hidden: boolean): void {
    this.hiddenByGame = hidden;
    this.refresh();
  }

  /** Read the logic again and repaint what changed. */
  refresh(): void {
    if (this.destroyed) return;
    const shown = this.readNow().shown;
    this.visible = shown;
    this.paint();
    if (shown !== this.shown) {
      this.shown = shown;
      this.emit('relayout', this);
    }
  }

  /** Put another face on, or the default one back (no argument). The old face is taken off; one the block made is destroyed. */
  setFace(face?: BlockFace): void {
    this.face.destroy();
    this.face = face ? mountFace(face, this.holder, this.size, this.fallback) : mountFace(this.fallback(), this.holder, this.size, this.fallback, true);
    this.key = '';
    this.paint();
  }

  override destroy(options?: DestroyOptions): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.button.destroy();
    this.face.destroy();
    super.destroy(options);
  }

  private readNow(): Required<BlockRead> {
    const r = this.spec.read();
    return {
      enabled: r.enabled ?? true,
      shown: (r.shown ?? true) && !this.hiddenByGame,
      mode: r.mode ?? '',
      active: r.active ?? false,
      busy: r.busy ?? false,
      value: r.value ?? '',
    };
  }

  private fire(): void {
    const tap: BlockTap = { closedPanel: this.downClosed };
    this.downClosed = false;
    if (this.opts.action) this.opts.action(tap);
    else this.spec.press(tap);
  }

  private paint(): void {
    if (this.destroyed) return;
    const view = this.view;
    this.holder.scale.set(view.state === 'pressed' ? (this.opts.press ?? 0.94) : 1);
    const key = `${view.state}|${view.mode}|${view.busy}|${view.active}|${view.value}|${view.focused}`;
    if (key === this.key) return;
    this.key = key;
    this.face.update(view);
    this.opts.onView?.(view);
    this.opts.invalidate?.();
  }

  /** The stock twin's keyboard focus shows on the block. */
  private watchFocus(): void {
    const root = this.spec.root;
    const twin = this.spec.twin;
    if (!root || !twin || typeof root.addEventListener !== 'function') return;
    const doc = root.ownerDocument;
    const update = (): void => {
      const el = doc.activeElement;
      const focused = !!el && root.contains(el) && el.matches(twin);
      if (focused === this.focused) return;
      this.focused = focused;
      this.paint();
    };
    // On focusout the new element is not focused yet: look a moment later.
    const later = (): void => queueMicrotask(update);
    root.addEventListener('focusin', update);
    root.addEventListener('focusout', later);
    this.offs.push(() => {
      root.removeEventListener('focusin', update);
      root.removeEventListener('focusout', later);
    });
  }
}

/** A block of your own: `customBlock({ name: 'maxBet', watch: [ui.betStepper.index, ui.locked], read, press })`. */
export function customBlock(spec: BlockSpec, opts: BlockOptions = {}): HudBlock {
  return new HudBlock(spec, opts);
}

// ── the ready controls ────────────────────────────────────────────────────────

const countText = (n: number): string => (Number.isFinite(n) ? String(n) : '∞');
const twinIn = (hud: BlockHud, sel: string): HTMLElement | null => hud.root?.querySelector<HTMLElement>(sel) ?? null;

/**
 * The spin button, as the stock one behaves. `play` spins; `stop` slam-stops the round in play;
 * `auto` stops an autoplay run (when the spin button is its stop); `start` starts the run picked
 * in the open autoplay sheet. While autoplay runs with the autoplay button as its stop, it only
 * skips the round in play. `value` is the free spins left, or the autoplay rounds left in `auto`.
 */
export function spinSpec(hud: BlockHud): BlockSpec {
  const ui = hud.ui;
  const read = (): BlockRead => {
    const auto = ui.autoplay.isActive;
    const roundStops = ui.autoplay.stopControl !== 'autoplay-button';
    const state = ui.spin.current;
    const busy = state === 'spinning' || state === 'stop' || auto;
    if (auto && roundStops) return { mode: 'auto', busy, value: countText(ui.autoplay.count.get()) };
    if (ui.autoplayPanel.isOpen && !auto) return { mode: 'start', busy, enabled: !ui.locked.get() };
    if (state === 'stop' && ui.spin.allowSlamStop.get()) return { mode: 'stop', busy, enabled: ui.spin.interactable };
    const fs = ui.spin.freeSpins.get();
    return { mode: 'play', busy, enabled: ui.spin.interactable && state !== 'spinning' && !(auto && !roundStops), value: fs > 0 ? String(fs) : '' };
  };
  return {
    name: 'spin',
    root: hud.root ?? null,
    twin: '#PlaceBetBtn, #StopBtn, #StartAutoplayBtn, #StopAutoplayBtn',
    watch: [ui.spin.state, ui.spin.allowSlamStop, ui.spin.freeSpins, ui.autoplay.state, ui.autoplay.count, ui.autoplayPanel.state, ui.locked],
    read,
    panel: ui.autoplayPanel,
    press(tap) {
      const mode = read().mode;
      if (mode === 'auto') return ui.autoplay.stop();
      // START: the sheet is open, or was until this tap (a tap outside the sheet closes it first).
      if (mode === 'start' || (tap.closedPanel && !ui.autoplay.isActive)) {
        // The sheet's picked count and limits live in its markup: its own START knows them.
        const start = twinIn(hud, '#StartAutoplayBtn');
        if (start) return start.click();
        ui.autoplayPanel.closePanel();
        return ui.autoplay.begin(ui.autoplay.options[0] ?? Infinity);
      }
      if (ui.autoplay.isActive && ui.autoplay.stopControl === 'autoplay-button') {
        if (ui.spin.allowSlamStop.get()) ui.bus.emit('skipRequested', undefined);
        return;
      }
      ui.spin.activate();
    },
    size: { width: 120, height: 120 },
    face: () => spinFace({ width: 120, height: 120 }),
  };
}

/** Bet up, as the stock `+`: one step up the ladder; off at the top, during a round, an autoplay run or free rounds. */
export function betUpSpec(hud: BlockHud): BlockSpec {
  const ui = hud.ui;
  return {
    name: 'betUp',
    root: hud.root ?? null,
    twin: '#BetAmountIncrease',
    watch: [ui.betPlus.state, ui.betStepper.index, ui.locked],
    read: () => ({ enabled: ui.betPlus.interactable }),
    press: () => ui.betPlus.activate(),
    size: { width: 64, height: 64 },
    face: () => plateFace({ width: 64, height: 64 }, () => 'plus'),
  };
}

/** Bet down, as the stock `-`. */
export function betDownSpec(hud: BlockHud): BlockSpec {
  const ui = hud.ui;
  return {
    name: 'betDown',
    root: hud.root ?? null,
    twin: '#BetAmountDecrease',
    watch: [ui.betMinus.state, ui.betStepper.index, ui.locked],
    read: () => ({ enabled: ui.betMinus.interactable }),
    press: () => ui.betMinus.activate(),
    size: { width: 64, height: 64 },
    face: () => plateFace({ width: 64, height: 64 }, () => 'minus'),
  };
}

/**
 * The autoplay button, as the stock one: opens and closes the autoplay sheet; while a run goes it
 * stops it (and shows the rounds left, when it is the run's stop). `active` while the sheet is open
 * or a run goes. Not shown where the HUD has no autoplay (a jurisdiction, the config).
 */
export function autoplaySpec(hud: BlockHud): BlockSpec {
  const ui = hud.ui;
  const has = !ui.isDisabled('autoplay') && (!hud.root || !!twinIn(hud, '#AutoplayBtn'));
  return {
    name: 'autoplay',
    root: hud.root ?? null,
    twin: '#AutoplayBtn',
    watch: [ui.autoplay.state, ui.autoplay.count, ui.autoplayMenuButton.state, ui.autoplayPanel.state, ui.locked],
    read() {
      const running = ui.autoplay.isActive;
      const counting = running && ui.autoplay.stopControl === 'autoplay-button';
      return {
        shown: has,
        mode: running ? 'on' : 'off',
        active: running || ui.autoplayPanel.isOpen,
        busy: running,
        enabled: running || ui.autoplayMenuButton.interactable,
        value: counting ? countText(ui.autoplay.count.get()) : '',
      };
    },
    press(tap) {
      if (ui.autoplay.isActive) return ui.autoplay.stop();
      // This tap closed the sheet: that was the whole of it.
      if (tap.closedPanel || !ui.autoplayMenuButton.interactable) return;
      ui.autoplayMenuButton.activate();
      ui.autoplayPanel.toggle();
      if (ui.autoplayPanel.isOpen) ui.autoplay.openPicker();
      else ui.autoplay.cancelPicker();
    },
    panel: ui.autoplayPanel,
    size: { width: 64, height: 64 },
    face: () => autoplayFace({ width: 64, height: 64 }),
  };
}

/**
 * The sound switch: the HUD's SOUND, the one its menu row moves (off is the effects slider at
 * zero, on the level it last had; a master mute counts as off). `mode` is `on` or `off`, `active`
 * while the sound is on. For a bar of the game's own: the stock bar has this button already
 * (./bar-buttons). Not in `hudBlocks()`: make it with `soundButton(hud)` and place it yourself.
 */
export function soundSpec(hud: BlockHud): BlockSpec {
  const ui = hud.ui;
  // The level to come back to: the last one the slider had, seen on every change of it.
  let last = 0;
  const note = (): boolean => {
    const level = ui.sfxSlider.value.get();
    if (level > 0) last = level;
    return soundOn(ui);
  };
  return {
    name: 'sound',
    root: hud.root ?? null,
    watch: [ui.sfxSlider.value, ui.muted],
    read() {
      const on = note();
      return { mode: on ? 'on' : 'off', active: on };
    },
    press: () => setSound(ui, !note(), last),
    size: { width: 64, height: 64 },
    face: () => soundFace({ width: 64, height: 64 }),
  };
}

/**
 * The speed switch: each press takes the next speed the HUD has (TURBO, then SUPER TURBO, then
 * off), the same switches the menu's speed rows move. `mode` is the speed's id or `off`, `value`
 * its level (1, 2, …). Not shown where the HUD has no speeds or a jurisdiction bans turbo.
 */
export function turboSpec(hud: BlockHud): BlockSpec {
  const ui = hud.ui;
  const speeds = ui.speeds;
  const level = (): number => speeds.reduce((at, s, i) => (s.isOn ? i + 1 : at), 0);
  return {
    name: 'turbo',
    root: hud.root ?? null,
    watch: [...speeds.flatMap((s) => [s.base.state, s.bonus.state]), ui.locked],
    read() {
      const l = level();
      return { shown: speeds.length > 0 && !ui.isDisabled('turbo'), mode: l ? (speeds[l - 1]?.id ?? 'on') : 'off', active: l > 0, value: l ? String(l) : '', enabled: !ui.locked.get() };
    },
    press() {
      const next = (level() + 1) % (speeds.length + 1);
      speeds.forEach((s, i) => s.set(i + 1 === next));
    },
    size: { width: 64, height: 64 },
    face: () => turboFace({ width: 64, height: 64 }),
  };
}

/** The menu button: opens the menu (the canvas menu, or the HTML one with `menu: 'dom'`); `active` while it is open. */
export function menuSpec(hud: BlockHud): BlockSpec {
  const ui = hud.ui;
  return {
    name: 'menu',
    root: hud.root ?? null,
    twin: '#MainMenuToggle',
    watch: [ui.mainMenuPanel.state, ui.locked],
    read: () => ({ active: ui.mainMenuPanel.isOpen, enabled: !ui.locked.get() }),
    press: (tap) => void (tap.closedPanel || ui.mainMenuPanel.toggle()),
    panel: ui.mainMenuPanel,
    size: { width: 64, height: 64 },
    face: () => plateFace({ width: 64, height: 64 }, (v) => (v.active ? 'menu-close' : 'menu')),
  };
}

/**
 * The buy button: opens the stock buy sheet (it presses the hidden stock buy button, which owns the
 * sheet), or turns a bet modifier off while one is on (`mode: 'disable'`). `value` is its word,
 * translated (BUY BONUS, DISABLE). Off while a round, a run or free rounds go. Not shown where
 * the game has no buy feature, unless `action` gives it another job.
 */
export function buySpec(hud: BlockHud, opts: { action?: boolean } = {}): BlockSpec {
  const ui = hud.ui;
  const has = (!!twinIn(hud, '#FeatureBuyToggle') || !!opts.action) && !ui.isDisabled('buyFeature');
  return {
    name: 'buy',
    root: hud.root ?? null,
    twin: '#FeatureBuyToggle',
    watch: [ui.bonusButton.state, ui.betModifier, ui.locked, ui.locale],
    read() {
      const modifier = !!ui.betModifier.get();
      return { shown: has, mode: modifier ? 'disable' : 'buy', enabled: ui.bonusButton.interactable, value: labelFor(ui, modifier ? 'disable_uc' : 'feature_buy_action_uc') };
    },
    press: () => void twinIn(hud, '#FeatureBuyToggle')?.click(),
    size: { width: 104, height: 104 },
    face: () => buyFace({ width: 104, height: 104 }),
  };
}

export const spinButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(spinSpec(hud), opts);
export const betUpButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(betUpSpec(hud), opts);
export const betDownButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(betDownSpec(hud), opts);
export const autoplayButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(autoplaySpec(hud), opts);
export const turboButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(turboSpec(hud), opts);
export const soundButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(soundSpec(hud), opts);
export const menuButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(menuSpec(hud), opts);
export const buyButton = (hud: BlockHud, opts: BlockOptions = {}): HudBlock => new HudBlock(buySpec(hud, { action: !!opts.action }), opts);

// ── readouts ──────────────────────────────────────────────────────────────────

/** A text the readout shows, or null to hide itself. */
export interface ReadoutSpec {
  name: string;
  /** The caption over the value (already translated), or null for none. */
  caption: () => string | null;
  text: () => string | null;
  watch: ReadonlyArray<SignalLike<unknown>>;
  /** The value wears the accent colour (the bet while a bet modifier raises it). */
  emphasized?: () => boolean;
  size?: BlockSize;
}

export interface ReadoutOptions {
  size?: Partial<BlockSize>;
  /** Replace the caption (`false` for none). Default the HUD's own word, translated. */
  caption?: string | false;
  /** Replace how the value reads. Default the HUD's: money at the currency's minimal unit. */
  format?: (value: number) => string;
  /** The plate behind it (`drawPanel`'s styles), or false for none. Default `pill`. */
  plate?: PanelName | Partial<PanelStyle> | false;
  captionStyle?: Partial<TextStyleOptions>;
  valueStyle?: Partial<TextStyleOptions>;
  /** Off screen while the value is 0 (a WIN readout between wins). */
  hideZero?: boolean;
  invalidate?: () => void;
  label?: string;
}

const ACCENT = 0xffc529;

/**
 * A caption over a value, on a plate: balance, bet, win. Emits `relayout` when it shows or hides
 * itself. `caption` and `value` are pixi Texts: restyle them as you like.
 */
export class HudReadout extends Container {
  readonly control: string;
  readonly size: BlockSize;
  readonly plate: Graphics | null;
  readonly caption: Text | null;
  readonly value: Text;
  private readonly spec: ReadoutSpec;
  private readonly opts: ReadoutOptions;
  private readonly offs: Array<() => void>;
  private shown = true;
  private hiddenByGame = false;
  private readonly baseFill: unknown;

  constructor(spec: ReadoutSpec, opts: ReadoutOptions = {}) {
    super({ label: opts.label ?? `readout:${spec.name}` });
    this.control = spec.name;
    this.spec = spec;
    this.opts = opts;
    const width = opts.size?.width ?? spec.size?.width ?? 200;
    const height = opts.size?.height ?? spec.size?.height ?? 60;
    this.size = { width, height };
    const plate = opts.plate === undefined ? 'pill' : opts.plate;
    this.plate = plate === false ? null : drawPanel(new PixiGraphics(), -width / 2, -height / 2, width, height, plate);
    const hasCaption = opts.caption !== false && spec.caption() !== null;
    this.caption = hasCaption ? label('caption', '', { fontSize: Math.round(height * 0.24), ...opts.captionStyle }) : null;
    this.value = label('heading', '', { fontSize: Math.round(height * (hasCaption ? 0.4 : 0.55)), ...opts.valueStyle });
    this.baseFill = this.value.style.fill;
    if (this.caption) this.caption.y = -height * 0.2;
    this.value.y = hasCaption ? height * 0.14 : 0;
    if (this.plate) this.addChild(this.plate);
    if (this.caption) this.addChild(this.caption);
    this.addChild(this.value);
    this.offs = spec.watch.map((s) => s.subscribe(() => this.refresh()));
    this.refresh();
  }

  /** Take it off screen (or put it back); its layout closes the gap. */
  setHidden(hidden: boolean): void {
    this.hiddenByGame = hidden;
    this.refresh();
  }

  /** Read the logic again. */
  refresh(): void {
    if (this.destroyed) return;
    const text = this.spec.text();
    const shown = text !== null && !this.hiddenByGame;
    if (this.caption) {
      const c = typeof this.opts.caption === 'string' ? this.opts.caption : (this.spec.caption() ?? '');
      setLabel(this.caption, 'caption', c);
      fit(this.caption, this.size.width * 0.86);
    }
    if (text !== null && this.value.text !== text) this.value.text = text;
    this.value.style.fill = (this.spec.emphasized?.() ? ACCENT : this.baseFill) as never;
    fit(this.value, this.size.width * 0.86);
    this.visible = shown;
    this.opts.invalidate?.();
    if (shown !== this.shown) {
      this.shown = shown;
      this.emit('relayout', this);
    }
  }

  override destroy(options?: DestroyOptions): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    super.destroy(options);
  }
}

/** Shrink a text to `max` wide (it never grows past its style's size). */
function fit(t: Text, max: number): void {
  t.scale.set(1);
  const w = t.width;
  if (w > max && w > 0) t.scale.set(max / w);
}

/** What a readout can show from the HUD. */
export type ReadoutSource = 'balance' | 'bet' | 'win' | 'totalWin' | 'freeSpins' | 'freeRounds';

/** The spec of a ready readout: the HUD's value, its word and its format. */
export function readoutSpec(hud: BlockHud, source: ReadoutSource, opts: Pick<ReadoutOptions, 'format' | 'hideZero'> = {}): ReadoutSpec {
  const ui = hud.ui;
  const zero = (v: number): boolean => !!opts.hideZero && !(v > 0);
  const money = (box: OpenUI['balance'], key: string, down: boolean): ReadoutSpec => ({
    name: source,
    caption: () => labelFor(ui, key),
    text: () => {
      const v = box.value.get();
      if (zero(v)) return null;
      return opts.format ? opts.format(v) : formatAmount(v, box.currency.get(), down ? { round: 'down' } : {});
    },
    watch: [box.value, box.currency, box.emphasized, ui.locale],
    emphasized: () => box.emphasized.get(),
  });
  const count = (signal: SignalLike<number>, key: string): ReadoutSpec => ({
    name: source,
    caption: () => labelFor(ui, key),
    text: () => {
      const v = signal.get();
      return zero(v) ? null : opts.format ? opts.format(v) : String(v);
    },
    watch: [signal, ui.locale],
  });
  switch (source) {
    // BALANCE and WIN read at the minimal unit, rounded down, as the stock bar reads them.
    case 'balance':
      return money(ui.balance, 'balance', true);
    case 'win':
      return money(ui.win, 'win_uc', true);
    case 'totalWin':
      return money(ui.totalWin, 'total_win_uc', true);
    case 'bet':
      return money(ui.bet, 'bet_past', false);
    case 'freeSpins':
      return count(ui.spin.freeSpins, 'free_spins_label_uc');
    case 'freeRounds':
      return count(ui.freeRounds, 'free_rounds_uc');
  }
}

/** A ready readout: `readout(hud, 'balance')`. */
export function readout(hud: BlockHud, source: ReadoutSource, opts: ReadoutOptions = {}): HudReadout {
  return new HudReadout(readoutSpec(hud, source, opts), opts);
}

/** A readout of your own: any text, any signals. */
export function customReadout(spec: ReadoutSpec, opts: ReadoutOptions = {}): HudReadout {
  return new HudReadout(spec, opts);
}

/** The HUD's one-line message (PRESS PLAY TO SPIN!, BET INCREASED), translated; hidden while there is none. */
export function messageLine(hud: BlockHud, opts: ReadoutOptions = {}): HudReadout {
  const ui = hud.ui;
  return new HudReadout(
    {
      name: 'message',
      caption: () => null,
      text: () => {
        const m = ui.feedback.get();
        return m ? labelFor(ui, m.text) : null;
      },
      watch: [ui.feedback, ui.locale],
      size: { width: 560, height: 40 },
    },
    { plate: false, valueStyle: { fontSize: 26 }, ...opts },
  );
}

// ── the bet stepper ───────────────────────────────────────────────────────────

export interface BetStepperOptions {
  /** `row`: down, bet, up from left to right. `column`: up over the bet over down. Default `row`. */
  direction?: 'row' | 'column';
  /** Room between the parts, design units. Default 8. */
  gap?: number;
  down?: BlockOptions;
  up?: BlockOptions;
  /** The bet readout between them, or false for none. */
  value?: ReadoutOptions | false;
  invalidate?: () => void;
}

/** Bet down, the bet, bet up: one piece for a layout. Its parts are `down`, `value` and `up`. */
export class BetStepper extends Container {
  readonly control = 'betStepper';
  readonly size: BlockSize;
  readonly down: HudBlock;
  readonly up: HudBlock;
  readonly value: HudReadout | null;

  constructor(hud: BlockHud, opts: BetStepperOptions = {}) {
    super({ label: 'block:betStepper' });
    const inv = opts.invalidate ? { invalidate: opts.invalidate } : {};
    this.down = betDownButton(hud, { ...inv, ...opts.down });
    this.up = betUpButton(hud, { ...inv, ...opts.up });
    this.value = opts.value === false ? null : readout(hud, 'bet', { size: { width: 170, height: 60 }, ...inv, ...opts.value });
    const column = opts.direction === 'column';
    const parts: Container[] = column ? [this.up, ...(this.value ? [this.value] : []), this.down] : [this.down, ...(this.value ? [this.value] : []), this.up];
    const sized = parts as Array<Container & { size: BlockSize }>;
    const s = stack(
      sized.map((p) => p.size),
      { direction: column ? 'column' : 'row', gap: opts.gap ?? 8 },
    );
    this.size = { width: s.width, height: s.height };
    sized.forEach((p, i) => p.position.set(s.centers[i]!.x - s.width / 2, s.centers[i]!.y - s.height / 2));
    this.addChild(...parts);
  }
}

export const betStepper = (hud: BlockHud, opts: BetStepperOptions = {}): BetStepper => new BetStepper(hud, opts);

// ── every block at once ───────────────────────────────────────────────────────

/** The names of the ready buttons. */
export type BlockName = 'spin' | 'betUp' | 'betDown' | 'autoplay' | 'turbo' | 'menu' | 'buy';

export interface HudBlocksOptions {
  /** A face per button; the rest keep the stock look. */
  faces?: Partial<Record<BlockName, BlockFace>>;
  /** A size per button or readout, design units. */
  sizes?: Partial<Record<BlockName | 'balance' | 'bet' | 'win' | 'message', Partial<BlockSize>>>;
  /** More options per button (onPress, action, onView). */
  options?: Partial<Record<BlockName, BlockOptions>>;
  invalidate?: () => void;
}

export interface HudBlockSet {
  spin: HudBlock;
  betUp: HudBlock;
  betDown: HudBlock;
  autoplay: HudBlock;
  turbo: HudBlock;
  menu: HudBlock;
  buy: HudBlock;
  balance: HudReadout;
  bet: HudReadout;
  win: HudReadout;
  message: HudReadout;
  /** Every one of the above. */
  readonly all: Container[];
  /** Destroy every block (and its subscriptions). */
  destroy(): void;
}

/** Every ready block for `hud`, with the stock look unless `faces` says otherwise. */
export function hudBlocks(hud: BlockHud, opts: HudBlocksOptions = {}): HudBlockSet {
  const inv = opts.invalidate ? { invalidate: opts.invalidate } : {};
  const button = (name: BlockName, make: (hud: BlockHud, o: BlockOptions) => HudBlock): HudBlock => {
    const face = opts.faces?.[name];
    const size = opts.sizes?.[name];
    return make(hud, { ...inv, ...(face ? { face } : {}), ...(size ? { size } : {}), ...opts.options?.[name] });
  };
  const value = (name: 'balance' | 'bet' | 'win'): HudReadout => {
    const size = opts.sizes?.[name];
    return readout(hud, name, { ...inv, ...(size ? { size } : {}) });
  };
  const set = {
    spin: button('spin', spinButton),
    betUp: button('betUp', betUpButton),
    betDown: button('betDown', betDownButton),
    autoplay: button('autoplay', autoplayButton),
    turbo: button('turbo', turboButton),
    menu: button('menu', menuButton),
    buy: button('buy', buyButton),
    balance: value('balance'),
    bet: value('bet'),
    win: value('win'),
    message: messageLine(hud, { ...inv, ...(opts.sizes?.message ? { size: opts.sizes.message } : {}) }),
  };
  const all: Container[] = Object.values(set);
  return {
    ...set,
    all,
    destroy: () => all.forEach((b) => !b.destroyed && b.destroy({ children: true })),
  };
}

// ── the default faces: the stock bar's look ───────────────────────────────────

const INK = 0xfafafa;
const SURFACE = 0x262626;
const BUY = 0xff5e00;

/** The square plate every stock button sits on: the surface, a hard dark rim, the hover light, the focus frame. `r` is half its side. */
export function paintPlate(g: SilkGraphics, v: Readonly<BlockView>, r: number, fill = SURFACE): void {
  const off = v.state === 'disabled';
  g.rect(-r, -r, r * 2, r * 2).fill({ color: fill, alpha: off ? 0.55 : 0.94 });
  g.rect(-r, -r, r * 2, r * 2).stroke({ width: Math.max(2, r * 0.05), color: 0x000000, alpha: 0.9, alignment: 'inside' });
  if (v.state === 'hover') g.rect(-r, -r, r * 2, r * 2).fill({ color: 0xffffff, alpha: 0.08 });
  if (v.focused) g.rect(-r - 4, -r - 4, (r + 4) * 2, (r + 4) * 2).stroke({ width: 3, color: ACCENT });
}

/** The glyph's colour: white, the accent while on, faint while disabled. */
const inkOf = (v: Readonly<BlockView>): { color: number; alpha: number } => (v.state === 'disabled' ? { color: INK, alpha: 0.4 } : { color: v.active ? ACCENT : INK, alpha: 1 });

/** A square plate with a glyph from the HUD's icon set, or the view's value written on it. */
function plateFace(size: BlockSize, glyph: (v: Readonly<BlockView>) => string | null, scale = 1.1): BlockSkin {
  const view = new Container();
  const g = new SilkGraphics();
  const r = Math.min(size.width, size.height) / 2;
  const text = label('counter', '', { fontSize: Math.round(r * 0.8) });
  view.addChild(g, text);
  return {
    view,
    size,
    update(v) {
      g.clear();
      paintPlate(g, v, r);
      const c = inkOf(v);
      text.visible = !!v.value;
      if (v.value) {
        text.text = v.value;
        text.alpha = c.alpha;
        fit(text, r * 1.5);
      } else {
        const name = glyph(v);
        if (name) drawIcon(g, name, 0, 0, r * scale, c.color, c.alpha);
      }
    },
    destroy: () => view.destroy({ children: true }),
  };
}

/**
 * The autoplay button: ⟳ with ▶, ✕ while its sheet is open, and through a run it counts down a
 * plain square stop glyph over the rounds left, so it reads as the run's stop (Artube TRC: "the
 * remaining autoplay spins counter is displayed on the Stop button").
 */
function autoplayFace(size: BlockSize): BlockSkin {
  const view = new Container();
  const g = new SilkGraphics();
  const r = Math.min(size.width, size.height) / 2;
  const text = label('counter', '', { fontSize: Math.round(r * 0.56) });
  view.addChild(g, text);
  return {
    view,
    size,
    update(v) {
      g.clear();
      paintPlate(g, v, r);
      const c = inkOf(v);
      text.visible = !!v.value;
      if (v.value) {
        const side = r * 0.46;
        g.rect(-side / 2, -r * 0.6, side, side).fill({ color: c.color, alpha: c.alpha });
        text.text = v.value;
        text.alpha = c.alpha;
        text.position.set(0, r * 0.3);
        fit(text, r * 1.4);
      } else drawIcon(g, v.active && v.mode === 'off' ? 'menu-close' : 'autoplay2', 0, 0, r * 1.1, c.color, c.alpha);
    },
    destroy: () => view.destroy({ children: true }),
  };
}

/**
 * The sound switch: a plain square with a hard edge, the speaker on it. Sound waves while it is
 * on; off, the speaker is dim and struck through corner to corner.
 */
function soundFace(size: BlockSize): BlockSkin {
  const view = new Container();
  const g = new SilkGraphics();
  const w = size.width;
  const h = size.height;
  const k = Math.min(w, h) / 64;
  view.addChild(g);
  return {
    view,
    size,
    update(v) {
      g.clear();
      const off = v.state === 'disabled';
      const on = v.mode !== 'off';
      const ink = { color: INK, alpha: off ? 0.4 : on ? 1 : 0.55 };
      g.rect(-w / 2, -h / 2, w, h).fill({ color: SURFACE, alpha: off ? 0.55 : 0.94 });
      g.rect(-w / 2, -h / 2, w, h).stroke({ width: Math.max(2, 2 * k), color: 0x000000, alpha: 0.9, alignment: 'inside' });
      if (v.state === 'hover') g.rect(-w / 2, -h / 2, w, h).fill({ color: 0xffffff, alpha: 0.08 });
      if (v.focused) g.rect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8).stroke({ width: 3, color: ACCENT });
      // The speaker: a box and a cone, on a 24-unit grid centred on the block.
      const u = (Math.min(w, h) * 0.6) / 24;
      g.save();
      g.translateTransform(-12 * u, -12 * u);
      g.scaleTransform(u, u);
      g.svgPath('M3 9h4.5L13 4.5v15L7.5 15H3z').fill(ink);
      if (on) {
        g.svgPath('M16 9a4.5 4.5 0 0 1 0 6').stroke({ width: 2.2, ...ink, cap: 'butt' });
        g.svgPath('M18.6 6.2a8.2 8.2 0 0 1 0 11.6').stroke({ width: 2.2, ...ink, cap: 'butt' });
      } else g.svgPath('M16 9l5.5 6M21.5 9L16 15').stroke({ width: 2.4, ...ink, cap: 'butt' });
      g.restore();
    },
    destroy: () => view.destroy({ children: true }),
  };
}

/** The spin button: ↻ to play, ■ to stop, the rounds left over ■ in autoplay, ▶ to start a run. */
function spinFace(size: BlockSize): BlockSkin {
  const view = new Container();
  const g = new SilkGraphics();
  const r = Math.min(size.width, size.height) / 2;
  const text = label('counter', '', { fontSize: Math.round(r * 0.62) });
  view.addChild(g, text);
  return {
    view,
    size,
    update(v) {
      g.clear();
      paintPlate(g, v, r);
      const c = inkOf({ ...v, active: false });
      text.visible = !!v.value;
      if (v.mode === 'stop') drawIcon(g, 'stop', 0, 0, r * 1.2, c.color, c.alpha);
      else if (v.mode === 'auto') {
        drawIcon(g, 'stop', 0, 0, r * 1.2, c.color, c.alpha);
        text.style.fill = 0x000000;
      } else if (v.mode === 'start') drawIcon(g, 'autoplay2', 0, 0, r * 1.5, ACCENT, c.alpha);
      else if (!v.value) drawIcon(g, 'spin', 0, 0, r * 1.6, c.color, c.alpha);
      if (v.mode !== 'auto') text.style.fill = INK;
      if (v.value) {
        text.text = v.value;
        fit(text, r * (v.mode === 'auto' ? 0.95 : 1.5));
      }
    },
    destroy: () => view.destroy({ children: true }),
  };
}

/** The speed switch: a bolt, in the accent while a speed is on, a dot per level under it. */
function turboFace(size: BlockSize): BlockSkin {
  const view = new Container();
  const g = new SilkGraphics();
  const r = Math.min(size.width, size.height) / 2;
  view.addChild(g);
  return {
    view,
    size,
    update(v) {
      g.clear();
      paintPlate(g, v, r);
      const c = inkOf(v);
      const k = (r * 1.05) / 24;
      g.save();
      g.translateTransform(-12 * k, -12 * k - r * 0.06);
      g.scaleTransform(k, k);
      g.svgPath('M13.5 1.5L4 13.6h6.6L9.4 22.5l9.6-12.4h-6.6z').fill({ color: c.color, alpha: c.alpha });
      g.restore();
      const n = Number(v.value) || 0;
      for (let i = 0; i < n; i++) g.rect((i - (n - 1) / 2) * r * 0.22 - r * 0.07, r * 0.55, r * 0.14, r * 0.14).fill({ color: ACCENT, alpha: c.alpha });
    },
    destroy: () => view.destroy({ children: true }),
  };
}

/** The buy button: the buy colour, its word (BUY BONUS, DISABLE) on two lines. */
function buyFace(size: BlockSize): BlockSkin {
  const view = new Container();
  const g = new SilkGraphics();
  const r = Math.min(size.width, size.height) / 2;
  const text = label('heading', '', { fontSize: Math.round(r * 0.3), align: 'center', lineHeight: Math.round(r * 0.34) });
  view.addChild(g, text);
  return {
    view,
    size,
    update(v) {
      g.clear();
      paintPlate(g, v, r, BUY);
      const words = v.value.trim().split(/\s+/);
      text.text = words.length > 1 ? `${words[0]}\n${words.slice(1).join(' ')}` : v.value;
      text.alpha = v.state === 'disabled' ? 0.5 : 1;
      fit(text, r * 1.55);
    },
    destroy: () => view.destroy({ children: true }),
  };
}
