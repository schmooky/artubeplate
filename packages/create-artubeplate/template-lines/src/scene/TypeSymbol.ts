// A block of type: the one symbol class of the game. A flat square with the symbol's id on it,
// drawn with pixi-silk and animated in code on the kit's tweener. No texture, no Spine.
//
// pixi-reels pools these: one instance is many symbols in its life, so it repaints on
// `onActivate` and goes back to rest on `onDeactivate`. Its parts batch with every other block
// on the board into one draw call:
//
//   view   the reel moves this. Nothing here touches its position
//     body     scales and fades around the block's centre
//       block    the fill and the edge
//       glyph    the id, and a wild's multiplier under it
//       flash    the stroke of a win, off at rest
//
// Every animation returns a promise, plays at the game's pace (../pace), can be hurried to its
// last frame, and is killed when the symbol goes back to the pool. Timings are in ../timing.
// To draw art instead of type, change `paint` and keep the rest.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { SdfAtlas, drawText } from 'pixi-silk/text';
import { ReelSymbol, type ReelLandingContext } from 'pixi-reels';
import { tweens, type Timeline } from '@artubeplate/core/motion';
import { rebindSilkGlyphs } from '@artubeplate/core/silk';
import type { Pace } from '../pace';
import { FONT, INK, STROKE, lookOf, type SymbolLook } from '../theme';
import { SYMBOL } from '../timing';
import type { CellData } from './board-grid';
import { times } from './type';

export interface TypeSymbolOptions {
  pace: Pace;
}

export class TypeSymbol extends ReelSymbol {
  private readonly pace: Pace;
  private readonly body = new Container({ label: 'body' });
  private readonly block = new SilkGraphics();
  private readonly glyph = new SilkGraphics();
  private readonly flash = new SilkGraphics();
  private w = 0;
  private h = 0;
  private look: SymbolLook = lookOf('');
  /** A wild's multiplier, 1 for none. */
  private mult = 1;
  /** The one-shot in flight (land, win, celebrate) and the dim. */
  private anim: Timeline | null = null;
  private fade: Timeline | null = null;

  constructor(options: TypeSymbolOptions) {
    super();
    this.pace = options.pace;
    this.body.addChild(this.block, this.glyph, this.flash);
    this.view.addChild(this.body);
  }

  // The reel's side.
  protected onActivate(symbolId: string): void {
    // A symbol waits in the pool off the stage, where the kit's glyph guard cannot reach it: if
    // the text atlas grew meanwhile, point its shapes at the new one.
    rebindSilkGlyphs(this.view, SdfAtlas.shared.source);
    this.look = lookOf(symbolId);
    this.rest();
    this.paint();
  }

  protected onDeactivate(): void {
    this.rest();
  }

  protected override onDataChange(data: unknown): void {
    const mult = (data as CellData | undefined)?.mult ?? 1;
    if (mult === this.mult) return;
    this.mult = mult;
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

  override applyDim(alpha: number): void {
    void (alpha < 1 ? this.dim() : this.undim());
  }

  // The animations.
  /** Settle on a stop: the block squashes onto its bottom edge and springs back. */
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

  /** A win: the block pulses and its stroke flashes. It stays lit until it is put to rest. */
  win(): Promise<void> {
    return this.pulse(SYMBOL.win.beats, SYMBOL.win.up, SYMBOL.win.down, SYMBOL.win.gap, SYMBOL.win.scale);
  }

  /** A scatter that pays or starts the free spins: three hard punches, lit. */
  celebrate(): Promise<void> {
    return this.pulse(SYMBOL.celebrate.beats, SYMBOL.celebrate.up, SYMBOL.celebrate.down, 0, SYMBOL.celebrate.scale);
  }

  /** Step back while other symbols win. */
  dim(): Promise<void> {
    return this.fadeTo(SYMBOL.dim.alpha);
  }

  undim(): Promise<void> {
    return this.fadeTo(1);
  }

  /** The still block: nothing playing, nothing lit, nothing dimmed. */
  get resting(): boolean {
    return !this.anim && !this.fade && this.body.alpha === 1 && this.body.scale.x === 1 && this.body.scale.y === 1 && this.flash.alpha === 0;
  }

  /** Back to the still block: every tween killed, nothing lit, nothing dimmed. */
  rest(): void {
    this.anim?.kill();
    this.fade?.kill();
    this.anim = this.fade = null;
    this.body.scale.set(1);
    this.body.alpha = 1;
    this.body.y = this.h / 2;
    this.flash.alpha = 0;
  }

  private pulse(beats: number, up: number, down: number, gap: number, scale: number): Promise<void> {
    const tl = tweens.timeline({ paused: true });
    for (let i = 0; i < beats; i++) {
      const at = i * (up + down + gap);
      tl.set(this.flash, { alpha: 1 }, at)
        .to(this.body.scale, { x: scale, y: scale, duration: up, ease: SYMBOL.win.easeUp }, at)
        .to(this.body.scale, { x: 1, y: 1, duration: down, ease: SYMBOL.win.easeDown }, at + up)
        .set(this.flash, { alpha: i === beats - 1 ? 1 : 0 }, at + up + down);
    }
    return this.run(tl);
  }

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
    this.fade = null;
    if (this.body.alpha === alpha) return Promise.resolve();
    const tl = tweens.timeline({ paused: true });
    tl.to(this.body, { alpha, duration: SYMBOL.dim.seconds, ease: 'none' }, 0);
    this.fade = tl;
    return this.pace.play(tl).then(() => {
      if (this.fade === tl) this.fade = null;
    });
  }

  /** Draw the block around its own centre, for the look and the multiplier it has now. */
  private paint(): void {
    const { w, h, look, mult } = this;
    if (!w || !h) return;
    const x = -w / 2;
    const y = -h / 2;
    this.block.clear().rect(x, y, w, h).fill(look.block);
    if (look.edge !== null) this.block.rect(x, y, w, h).stroke({ width: STROKE.block, color: look.edge, alignment: 'inside' });
    this.flash.clear().rect(x, y, w, h).stroke({ width: STROKE.flash, color: look.edge === null ? INK.ground : INK.paper, alignment: 'inside' });
    this.glyph.clear();
    const font = { fontFamily: FONT.stack, fontWeight: FONT.weight.bold, anchor: 0.5 };
    // A multiplier stands under the id, and the id moves up to make room.
    const tagged = mult > 1;
    drawText(this.glyph, look.text, 0, tagged ? -h * 0.15 : 0, { ...font, fontSize: h * look.size * (tagged ? 0.8 : 1) }).fill(look.ink);
    if (tagged) drawText(this.glyph, times(mult), 0, h * 0.26, { ...font, fontSize: h * 0.3 }).fill(look.ink);
  }
}
