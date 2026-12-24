// In-canvas win presentation, from `@artubeplate/core/ui` (white, outlined type that reads over
// any art): the ANNOUNCER STAGE that every announcement goes through (FREE SPINS / RETRIGGER
// banners, a LAST SPIN toast, and the big win that dims the game and counts up through BIG → MEGA
// → EPIC: each tier slams in and calls `onTier`: a stinger, a burst), the WIN BOX that a base
// round's line amounts fly into and that counts them up, and LINE-WIN labels floating over
// winning cells.
//
// All of it lives in a SmartContainer canvas fitted into the play area, the same canvas as the
// board, so it is sized for the screen it is on: where the announcements and the win box sit (and
// how big they are) per orientation is in ../layout (`PINS.banner`, `PINS.winBox`, `LINE_WIN`).
//
// The announcers are the kit's presets in the `mono` theme (the showcase is black and white). To
// make them yours, swap one line: another preset (`neonWin`, `minimalWin`), another theme, or the
// animator's own Spine file: `this.announcer.announce(spineAnnouncer({ spine, amount: { value, x, format } }), { veil: true })`.

import { Container } from 'pixi.js';
import { tweens, type Timeline } from '@artubeplate/core/motion';
import { SmartContainer, windowViewport, type PinChildArgs, type SmartViewport } from '@artubeplate/core/scenes';
import { AnnouncerStage, DEFAULT_WIN_TIERS, WinBox, banner, lastSpin, lineWinLabel, tieredBigWin, winTierIndex, type OpenAnnouncement, type WinTier } from '@artubeplate/core/ui';
import type { Rect } from '../scene/Scene';
import { CANVAS, LINE_WIN, PINS } from '../layout';

export interface OverlayOptions {
  /** A big win entered a tier (BIG, MEGA, EPIC): play its stinger, fire its FX. */
  onTier?: (tier: WinTier, index: number) => void;
  /** The pins for the screen as it is now (the scene's `pins()`): where the HUD's controls move the
   *  board, the win box and the banner follow it. Default ../layout's PINS. */
  pins?: () => { winBox: PinChildArgs; banner: PinChildArgs };
}

/** How much the win box grows with each hit, and the most it grows (1 = as pinned). */
const GROW = { step: 0.07, max: 1.35 };

/** The frames the kit's announcers are drawn for; the stage scales them to the pinned slot. */
const FRAME = { landscape: { width: 1920, height: 1080 }, portrait: { width: 1080, height: 1920 } };

/** The veil under a big win: the game dims, the HUD above it stays lit, taps still reach the game. */
const VEIL = { alpha: 0.62, blockInput: false };

export class Overlay {
  readonly winBox: WinBox;
  /** The pinned slot the win box sits in: the pin sizes the slot, so the box's own scale is free to grow with the hits. */
  private readonly winSlot = new Container({ label: 'win-slot' });
  /** How far the box has grown with the hits (1 = as pinned). */
  private grow = 1;
  private growTween: Timeline | null = null;
  /** Where announcements go (banners, toasts, the big win); a slam-stop `skip()`s what is on it. */
  readonly announcer: AnnouncerStage;
  /** The pinned point the announcements are centred on: it follows the board like the win box does. */
  private readonly announceSlot = new Container({ label: 'announce-slot' });
  /** The banner that is up (`show` … `hide`). */
  private beat: OpenAnnouncement | null = null;
  /** The design canvas the announcements are pinned in. */
  readonly area: SmartContainer;
  private readonly labels = new Container({ label: 'line-wins' });
  /** Each live label's timeline, so a clear can stop it before the label is destroyed. */
  private readonly timelines = new Map<Container, Timeline>();
  private readonly format: (amount: number) => string;
  private readonly onTier: OverlayOptions['onTier'];

  constructor(layer: Container, format: (amount: number) => string, viewport: SmartViewport, opts: OverlayOptions = {}) {
    this.area = SmartContainer.canvas(CANVAS, { viewport, label: 'overlay-area' });
    this.area.eventMode = 'none';
    this.format = format;
    this.onTier = opts.onTier;
    this.winBox = new WinBox({ format });
    this.area.addChild(this.labels);
    this.winSlot.addChild(this.winBox);
    const pins = opts.pins ?? ((): typeof PINS => PINS);
    const at = pins();
    this.area.pinChildAt(this.winSlot, at.winBox);
    this.area.pinChildAt(this.announceSlot, at.banner);
    viewport.subscribe(() => {
      const now = pins();
      this.area.repin(this.winSlot, now.winBox);
      this.area.repin(this.announceSlot, now.banner);
    });
    layer.addChild(this.area);
    // The stage fits its announcers into a viewport. This one is the pinned slot seen as a design
    // frame: centred on the slot, at the slot's scale, so an announcer sits exactly where the pin
    // says, at the size the pin says, on every screen. (Subscribed after the repin above, so it
    // reads the slot where it now is. `layer` sits at the stage's origin, unscaled: the same
    // assumption `winBoxPoint` makes.)
    const slot = this.announceSlot;
    const area = this.area;
    const frame = (): { x: number; y: number; width: number; height: number } => {
      const k = area.scale.x * slot.scale.x;
      const design = FRAME[area.orientation];
      const at = slot.getGlobalPosition();
      return { x: at.x - (design.width * k) / 2, y: at.y - (design.height * k) / 2, width: design.width * k, height: design.height * k };
    };
    // The veil covers the whole canvas: the window, or the play area where that reaches further
    // (a canvas taller than the window). Drawing past the canvas costs nothing.
    const win = windowViewport();
    this.announcer = new AnnouncerStage({
      viewport: {
        get x() {
          return frame().x;
        },
        get y() {
          return frame().y;
        },
        get width() {
          return frame().width;
        },
        get height() {
          return frame().height;
        },
        subscribe: (fn: () => void) => viewport.subscribe(fn),
      },
      screen: {
        x: 0,
        y: 0,
        get width() {
          return Math.max(win.width, viewport.x + viewport.width);
        },
        get height() {
          return Math.max(win.height, viewport.y + viewport.height);
        },
        subscribe: (fn: () => void) => {
          const offs = [win.subscribe(fn), viewport.subscribe(fn)];
          return () => offs.forEach((off) => off());
        },
      },
      margin: 0,
      tapToSkip: false, // the game's own slam-stop skips (main.ts)
    });
    // Nothing on the stage takes input: a tap during an announcement is the game's, as before.
    this.announcer.eventMode = 'none';
    layer.addChild(this.announcer);
  }

  /** An announcement that stays until `hide()`: a title and an optional line under it. */
  show(title: string, sub?: string, speed = 1): void {
    this.beat?.close();
    this.beat = this.announcer.open(banner({ title, ...(sub ? { sub } : {}), theme: 'mono', size: 120 }), { speed });
  }

  hide(): void {
    this.beat?.close();
    this.beat = null;
  }

  /** A short line that does not stop the game: the feature's last spin. */
  lastSpin(speed = 1): void {
    void this.announcer.toast(lastSpin({ theme: 'mono' }), { speed });
  }

  /**
   * A big win: the game dims and the win counts up through every tier it reaches (nothing below
   * the first, 15× by default). Resolves when it is gone.
   */
  async announce(amount: number, x: number, speed = 1): Promise<void> {
    if (winTierIndex(DEFAULT_WIN_TIERS, x) < 0) return;
    const onTier = this.onTier;
    await this.announcer.announce(tieredBigWin({ amount, x, format: this.format, theme: 'mono', ...(onTier ? { onTier } : {}) }), { veil: VEIL, speed });
  }

  /** Count a win up in the win box. If it is already up, keep counting. */
  async showWin(amount: number, speed = 1): Promise<void> {
    if (this.boxUp()) return this.winBox.countTo(amount, { speed });
    await this.winBox.show(amount, { speed });
  }

  /** Fade the win box away (resolves when it is gone); it comes back at its pinned size. */
  async hideWin(speed = 1): Promise<void> {
    this.growTween?.kill();
    await this.winBox.hide(speed);
    this.winBox.scale.set(1);
    this.grow = 1;
  }

  /** Where the win box is, on screen (the line amounts fly into it). */
  winBoxPoint(): { x: number; y: number } {
    return this.winSlot.getGlobalPosition();
  }

  /**
   * A line's amount pops over its cells, holds a beat, then flies into the win box along a small
   * arc, shrinking as it goes. Resolves when it hits (the caller counts the box up then). `to`
   * sends it somewhere else on screen, `hold` scales the beat over the line, `onLaunch` fires as
   * the flight begins (sparks that leave with it).
   */
  flyWinLabel(rects: Rect[], text: string, speed = 1, opts: { to?: () => { x: number; y: number }; hold?: number; onLaunch?: () => void } = {}): Promise<void> {
    if (!rects.length) return Promise.resolve();
    const cx = rects.reduce((s, r) => s + r.x + r.w / 2, 0) / rects.length;
    const cy = rects.reduce((s, r) => s + r.y + r.h / 2, 0) / rects.length;
    const ui = this.area;
    const from = ui.toLocal({ x: cx, y: cy });
    const t = lineWinLabel(text);
    const k = LINE_WIN.scale[ui.orientation];
    t.scale.set(k * 0.6);
    t.position.set(from.x, from.y);
    t.alpha = 0;
    this.labels.addChild(t);
    return new Promise((resolve) => {
      const tl = tweens.timeline({
        onComplete: () => {
          this.timelines.delete(t);
          t.destroy({ children: true });
        },
      });
      // Pop and hold over the line.
      const hold = opts.hold ?? 1;
      const lift = from.y - LINE_WIN.rise * 0.6;
      tl.to(t, { alpha: 1, duration: 0.12 * speed }, 0);
      tl.to(t.scale, { x: k, y: k, duration: 0.32 * speed * hold, ease: 'back.out(2.2)' }, 0);
      tl.to(t, { y: lift, duration: 0.5 * speed * hold, ease: 'power1.out' }, 0);
      // Then into the box: a quadratic arc bowing upward, the label shrinking into it. The target
      // is read every frame, so a box that moves with the layout is still hit.
      const flight = 0.42 * speed;
      const launch = Math.max(0, 0.5 * speed * hold - 0.05 * speed);
      const prog = { p: 0 };
      tl.to(
        prog,
        {
          p: 1,
          duration: flight,
          ease: 'power2.in',
          onUpdate: () => {
            const to = ui.toLocal(opts.to?.() ?? this.winBoxPoint());
            const mx = (from.x + to.x) / 2;
            const my = Math.min(lift, to.y) - 90;
            const u = prog.p;
            const v = 1 - u;
            t.position.set(v * v * from.x + 2 * v * u * mx + u * u * to.x, v * v * lift + 2 * v * u * my + u * u * to.y);
          },
        },
        launch,
      );
      tl.to(t.scale, { x: k * 0.35, y: k * 0.35, duration: flight, ease: 'power2.in' }, '<');
      tl.to(t, { alpha: 0, duration: 0.08 * speed }, `>-${0.08 * speed}`);
      tl.call(() => resolve(), [], `>-${0.04 * speed}`);
      if (opts.onLaunch) tl.call(opts.onLaunch, [], launch);
      this.timelines.set(t, tl);
    });
  }

  /**
   * The win box takes a hit: it appears on the first one, counts up to `amount` and grows a
   * notch with every hit (up to `GROW.max`), so the total swells as the lines come in.
   */
  hitWin(amount: number, speed = 1): void {
    if (this.boxUp()) void this.winBox.countTo(amount, { duration: 0.35, speed });
    else void this.winBox.show(amount, { duration: 0.35, speed });
    this.grow = Math.min(GROW.max, this.grow + GROW.step);
    this.growTween?.kill();
    const punch = this.grow * 1.08;
    this.growTween = tweens.timeline()
      .to(this.winBox.scale, { x: punch, y: punch, duration: 0.09 * speed, ease: 'power2.out' })
      .to(this.winBox.scale, { x: this.grow, y: this.grow, duration: 0.22 * speed, ease: 'back.out(1.6)' });
  }

  /** The hits are in: a beat for the box to settle at its grown size (it shrinks back when it hides). */
  async settleWin(speed = 1): Promise<void> {
    await new Promise((r) => tweens.delayedCall(0.3 * speed, r));
  }

  /** Float a win amount over a group of cells (screen rects, e.g. `scene.cellRect`). */
  winLabel(rects: Rect[], text: string): void {
    if (!rects.length) return;
    const cx = rects.reduce((s, r) => s + r.x + r.w / 2, 0) / rects.length;
    const cy = rects.reduce((s, r) => s + r.y + r.h / 2, 0) / rects.length;
    const at = this.area.toLocal({ x: cx, y: cy });
    const t = lineWinLabel(text);
    t.scale.set(LINE_WIN.scale[this.area.orientation]);
    t.position.set(at.x, at.y);
    t.alpha = 0;
    this.labels.addChild(t);
    const tl = tweens.timeline({
      onComplete: () => {
        this.timelines.delete(t);
        t.destroy({ children: true });
      },
    });
    tl.to(t, { alpha: 1, duration: 0.15 }).to(t, { y: at.y - LINE_WIN.rise, duration: 0.9, ease: 'power1.out' }, 0).to(t, { alpha: 0, duration: 0.3 }, 0.75);
    this.timelines.set(t, tl);
  }

  clear(): void {
    for (const [t, tl] of this.timelines) {
      tl.kill();
      t.destroy({ children: true });
    }
    this.timelines.clear();
    this.labels.removeChildren();
  }

  /** The win box is showing (not hidden, not fading out). */
  private boxUp(): boolean {
    return this.winBox.visible && this.winBox.alpha > 0.5;
  }
}
