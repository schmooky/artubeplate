// A block of type: the one symbol class of the game. A flat rectangle, one character, hard
// strokes, drawn with pixi-silk and animated in code on the kit's tweener. No texture, no Spine.
//
// pixi-reels pools these: one instance is many symbols in its life, so it repaints on
// `onActivate` and goes back to rest on `onDeactivate`. Its parts are four SilkGraphics, which
// batch with every other block on the board into one draw call:
//
//   view   the reel moves this; nothing here touches its position
//     body     scales and fades around the block's centre
//       block    the fill and the edge
//       frame    the second, inset stroke of a framed symbol
//       glyph    the character
//       flash    the stroke of a win, off at rest
//
// Every animation returns a promise, plays at the game's pace (../pace), can be hurried to its
// last frame, and is killed when the symbol goes back to the pool. Timings are in ../timing.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { SdfAtlas, drawText } from 'pixi-silk/text';
import { ReelSymbol, type ReelLandingContext } from 'pixi-reels';
import { tweens, type Timeline } from '@artubeplate/core/motion';
import { rebindSilkGlyphs } from '@artubeplate/core/silk';
import type { Pace } from '../pace';
import { FONT, INK, STROKE, lookOf, type SymbolLook } from '../theme';
import { SYMBOL } from '../timing';

export interface TypeSymbolOptions {
  pace: Pace;
}

/** What a cell's payload says (`ColumnTarget.data`): the symbol stands in a frame. */
export interface CellData {
  framed?: boolean;
}

export class TypeSymbol extends ReelSymbol {
  private readonly pace: Pace;
  private readonly body = new Container({ label: 'body' });
  private readonly block = new SilkGraphics();
  private readonly frame = new SilkGraphics();
  private readonly glyph = new SilkGraphics();
  private readonly flash = new SilkGraphics();
  private w = 0;
  private h = 0;
  private look: SymbolLook = lookOf('');
  private framed = false;
  /** The block is painted blank (the middle of a pop). */
  private blank = false;
  /** The one-shot in flight (land, win, pop, toWild, celebrate), the dim, and the tease loop. */
  private anim: Timeline | null = null;
  private fade: Timeline | null = null;
  private loop: Timeline | null = null;
  private endTease: (() => void) | null = null;

  constructor(options: TypeSymbolOptions) {
    super();
    this.pace = options.pace;
    this.body.addChild(this.block, this.frame, this.glyph, this.flash);
    this.view.addChild(this.body);
  }

  // ── pixi-reels' side ───────────────────────────────────────────────────────
  protected onActivate(symbolId: string): void {
    // A symbol waits in the pool off the stage, where the kit's glyph guard cannot reach it: if
    // the text atlas grew meanwhile (a menu full of new characters), point its shapes at the new one.
    rebindSilkGlyphs(this.view, SdfAtlas.shared.source);
    this.look = lookOf(symbolId);
    this.rest();
    this.paint();
  }

  protected onDeactivate(): void {
    this.rest();
  }

  protected override onDataChange(data: unknown): void {
    const framed = !!(data as CellData | undefined)?.framed;
    if (framed === this.framed) return;
    this.framed = framed;
    this.paint();
  }

  resize(width: number, height: number): void {
    if (width === this.w && height === this.h) return;
    this.w = width;
    this.h = height;
    this.body.position.set(width / 2, height / 2);
    this.paint();
  }

  override onReelLanded(_ctx?: ReelLandingContext): void {
    void this.trackLanding(this.land());
  }

  playWin(): Promise<void> {
    return this.win();
  }

  stopAnimation(): void {
    this.rest();
  }

  /** The cascade's exit (`reelSet.destroySymbols`). The engine brings `view` back for the next symbol. */
  override playDestroy(opts: { delay?: number; signal?: AbortSignal } = {}): Promise<void> {
    const done = this.pop(opts.delay ?? 0);
    if (opts.signal?.aborted) this.hurry();
    else opts.signal?.addEventListener('abort', () => this.hurry(), { once: true });
    return done;
  }

  override applyDim(alpha: number): void {
    void (alpha < 1 ? this.dim() : this.undim());
  }

  // ── the animations ─────────────────────────────────────────────────────────
  /** Settle on a stop or after a fall: the block squashes onto its bottom edge and springs back. */
  land(): Promise<void> {
    const t = SYMBOL.land;
    const y = this.h / 2;
    const tl = tweens.timeline({ paused: true });
    tl.to(this.body.scale, { x: t.scaleX, y: t.scaleY, duration: t.squash, ease: 'power2.out' }, 0)
      .to(this.body, { y: y + (this.h * (1 - t.scaleY)) / 2, duration: t.squash, ease: 'power2.out' }, 0)
      .to(this.body.scale, { x: 1, y: 1, duration: t.back, ease: t.ease }, t.squash)
      .to(this.body, { y, duration: t.back, ease: t.ease }, t.squash);
    return this.run(tl);
  }

  /** A win: the block pulses and its stroke flashes. It stays lit until it pops or is put to rest. */
  win(): Promise<void> {
    const t = SYMBOL.win;
    const tl = tweens.timeline({ paused: true });
    for (let i = 0; i < t.beats; i++) {
      const at = i * (t.up + t.down + t.gap);
      tl.set(this.flash, { alpha: 1 }, at)
        .to(this.body.scale, { x: t.scale, y: t.scale, duration: t.up, ease: t.easeUp }, at)
        .to(this.glyph.scale, { x: t.glyph, y: t.glyph, duration: t.up, ease: t.easeUp }, at)
        .to(this.body.scale, { x: 1, y: 1, duration: t.down, ease: t.easeDown }, at + t.up)
        .to(this.glyph.scale, { x: 1, y: 1, duration: t.down, ease: t.easeDown }, at + t.up)
        .set(this.flash, { alpha: i === t.beats - 1 ? 1 : 0 }, at + t.up + t.down);
    }
    return this.run(tl);
  }

  /** Leave the board: the block goes blank for a beat, then shuts flat. Ends hidden, at rest. */
  pop(delay = 0): Promise<void> {
    const t = SYMBOL.pop;
    const tl = tweens.timeline({ paused: true });
    tl.call(() => this.paint(true), [], delay)
      .to(this.body.scale, { x: 1.06, y: 0, duration: t.shut, ease: t.ease }, delay + t.flash)
      .call(
        () => {
          // Hidden where the engine looks (it shows `view` again for the symbol that drops in here).
          this.view.alpha = 0;
          this.body.scale.set(1);
          this.flash.alpha = 0;
          this.paint();
        },
        [],
        delay + t.flash + t.shut,
      );
    return this.run(tl);
  }

  /** A framed winner turns into `to`: the frame collapses, the character flips over, the ink changes. */
  toWild(to: string): Promise<void> {
    const t = SYMBOL.toWild;
    const swap = t.frame + t.out;
    const tl = tweens.timeline({ paused: true });
    tl.to(this.frame.scale, { x: 0, y: 0, duration: t.frame, ease: t.easeIn }, 0)
      .to(this.glyph.scale, { y: 0, duration: t.out, ease: t.easeIn }, t.frame)
      .call(
        () => {
          this.look = lookOf(to);
          this.framed = false;
          // The reel's record of the cell follows (a no-op for the drawing: the frame is gone already).
          this.setData(undefined);
          this.flash.alpha = 0;
          this.frame.scale.set(1);
          this.paint();
        },
        [],
        swap,
      )
      .fromTo(this.glyph.scale, { x: 1, y: 0 }, { x: 1, y: 1, duration: t.in, ease: t.easeOut, immediateRender: false }, swap)
      .fromTo(this.body.scale, { x: t.punch, y: t.punch }, { x: 1, y: 1, duration: t.in, ease: 'power2.out', immediateRender: false }, swap);
    return this.run(tl);
  }

  /** The scatter's anticipation: a hard blink until `stopTease()`. Resolves when it stops. */
  tease(): Promise<void> {
    this.stopTease();
    const t = SYMBOL.tease;
    const loop = tweens.timeline({ repeat: -1 });
    loop
      .set(this.flash, { alpha: 1 }, 0)
      .fromTo(this.body.scale, { x: t.scale, y: t.scale }, { x: 1, y: 1, duration: t.beat, ease: 'power2.out', immediateRender: false }, 0)
      .set(this.flash, { alpha: 0 }, t.beat)
      .set(this.flash, { alpha: 0 }, t.beat * 2);
    this.loop = loop;
    return new Promise<void>((resolve) => (this.endTease = resolve));
  }

  stopTease(): void {
    if (!this.loop) return;
    this.loop.kill();
    this.loop = null;
    this.body.scale.set(1);
    this.flash.alpha = 0;
    this.endTease?.();
    this.endTease = null;
  }

  /** Step back while other symbols win. */
  dim(): Promise<void> {
    return this.fadeTo(SYMBOL.dim.alpha);
  }

  undim(): Promise<void> {
    return this.fadeTo(1);
  }

  /** The scatters that start the free spins: three hard punches, lit. */
  celebrate(): Promise<void> {
    const t = SYMBOL.celebrate;
    const tl = tweens.timeline({ paused: true });
    for (let i = 0; i < t.beats; i++) {
      const at = i * (t.up + t.down);
      tl.set(this.flash, { alpha: 1 }, at)
        .to(this.body.scale, { x: t.scale, y: t.scale, duration: t.up, ease: 'power3.out' }, at)
        .to(this.body.scale, { x: 1, y: 1, duration: t.down, ease: 'power2.in' }, at + t.up)
        .set(this.flash, { alpha: i === t.beats - 1 ? 1 : 0 }, at + t.up + t.down - 0.02);
    }
    return this.run(tl);
  }

  /** The still block: nothing playing, nothing lit, nothing dimmed or hidden. */
  get resting(): boolean {
    return !this.anim && !this.fade && !this.loop && this.view.alpha === 1 && this.body.alpha === 1 && this.body.scale.x === 1 && this.body.scale.y === 1 && this.flash.alpha === 0;
  }

  /** Jump whatever is playing to its last frame (a slam). */
  hurry(): void {
    this.anim?.progress(1);
    this.fade?.progress(1);
  }

  /** Back to the still block: every tween killed, nothing lit, nothing dimmed. */
  rest(): void {
    this.anim?.kill();
    this.fade?.kill();
    this.anim = this.fade = null;
    this.stopTease();
    this.body.scale.set(1);
    this.body.alpha = 1;
    this.body.y = this.h / 2;
    this.glyph.scale.set(1);
    this.frame.scale.set(1);
    this.flash.alpha = 0;
    if (this.blank) this.paint();
  }

  // ── internals ──────────────────────────────────────────────────────────────
  /** One one-shot at a time: the one before lands on its last frame first. */
  private run(tl: Timeline): Promise<void> {
    this.anim?.progress(1);
    this.anim = tl;
    return this.pace.play(tl).then(() => {
      if (this.anim === tl) this.anim = null;
    });
  }

  private fadeTo(alpha: number): Promise<void> {
    this.fade?.kill();
    if (this.body.alpha === alpha) return Promise.resolve();
    const tl = tweens.timeline({ paused: true });
    tl.to(this.body, { alpha, duration: SYMBOL.dim.seconds, ease: 'none' }, 0);
    this.fade = tl;
    return this.pace.play(tl).then(() => {
      if (this.fade === tl) this.fade = null;
    });
  }

  /** Draw the block for the look it has now. `blank`: the paper flash of a pop. */
  private paint(blank = false): void {
    const { w, h, look } = this;
    this.blank = blank;
    if (!w || !h) return;
    const x = -w / 2;
    const y = -h / 2;
    this.block.clear().rect(x, y, w, h).fill(blank ? INK.paper : look.block);
    if (look.edge !== null && !blank) this.block.rect(x, y, w, h).stroke({ width: STROKE.block, color: look.edge, alignment: 'inside' });
    this.frame.clear();
    this.glyph.clear();
    this.flash.clear().rect(x, y, w, h).stroke({ width: STROKE.flash, color: look.tier === 'low' ? INK.paper : INK.ground, alignment: 'inside' });
    if (blank) return;
    const inset = STROKE.frameInset;
    if (this.framed) this.frame.rect(x + inset, y + inset, w - 2 * inset, h - 2 * inset).stroke({ width: STROKE.frame, color: look.ink, alignment: 'inside' });
    // A framed character is a size smaller: it has to stand inside the frame.
    const size = h * look.size * (this.framed ? 0.8 : 1);
    drawText(this.glyph, look.glyph, 0, h * look.dy * (this.framed ? 0.8 : 1), { fontFamily: FONT.stack, fontWeight: look.weight, fontSize: size, anchor: 0.5 }).fill(look.ink);
  }
}
