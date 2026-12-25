// The scene: it builds the parts, puts each where ../layout says, and answers the core's hooks.
// It knows nothing about a round: the phases in ../phases drive the parts.
//
//   ground     one flat tone behind everything
//   view       the design: the free spins counter, the board, the win box
//   shows      the cards (free spins, total, big win) on the kit's announcer stage
//
// View hooks the core calls: `onSpinStart` (the reels start before the server answers),
// `onSpinAbort` and `slamStop`.

import { Container, type Application } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import type { ViewContext, ViewHooks } from '@artubeplate/core';
import { hudPlayArea, measureHudKeepOut, stageViewport } from '@artubeplate/core/scenes';
import type { Facts } from '../game/slot';
import { arrange, gridSize } from '../layout';
import { Pace } from '../pace';
import { INK } from '../theme';
import { Shows } from '../ui/Shows';
import { Board } from './Board';
import { measureHudStrip } from './hud-strip';
import { SpinsCounter } from './SpinsCounter';
import { WinBox } from './WinBox';

export interface SceneOptions {
  facts: Facts;
  /** Money as the bar writes it: the session's currency, rounded down. */
  format: (amount: number) => string;
}

export class Scene implements ViewHooks {
  readonly pace: Pace;
  readonly board: Board;
  readonly winBox: WinBox;
  readonly spins: SpinsCounter;
  readonly shows: Shows;
  readonly facts: Facts;
  /** Presses the board took in the spin in play (a card takes its own). */
  private presses = 0;
  private scale = 0;

  private readonly app: Application;
  private readonly ground = new SilkGraphics();
  private readonly view = new Container({ label: 'game' });
  private readonly playArea;
  private readonly grid: { w: number; h: number };

  constructor(
    private readonly host: HTMLElement,
    ctx: ViewContext,
    o: SceneOptions,
  ) {
    if (!ctx.app || !ctx.stage) throw new Error('[{{name}}] no Pixi renderer could start on this device');
    this.app = ctx.app;
    this.facts = o.facts;
    const f = o.facts;
    this.pace = new Pace(ctx.turbo);
    this.grid = gridSize(f.reels, f.rows);
    this.board = new Board({ reels: f.reels, rows: f.rows, ids: f.ids, wild: f.wild, scatter: f.scatter, pace: this.pace, ticker: this.app.ticker, audio: ctx.audio });
    this.winBox = new WinBox(this.pace);
    this.winBox.setFormat(o.format);
    this.spins = new SpinsCounter(this.pace);
    // The win box comes up over the board's bottom edge: it is drawn last.
    this.view.addChild(this.spins, this.board, this.winBox);
    const layer = new Container({ label: 'shows' });
    this.app.stage.addChild(this.ground, this.view, layer);

    this.playArea = hudPlayArea(() => this.host);
    this.shows = new Shows(layer, { viewport: this.playArea, screen: stageViewport(ctx.stage), pace: this.pace, format: o.format, audio: ctx.audio });
    this.playArea.subscribe(() => this.layout());
    new ResizeObserver(() => this.layout()).observe(host);
    this.layout();
    // Compile the shaders and bake the type under the loader, not on the first spin.
    this.app.renderer.generateTexture({ target: this.view }).destroy(true);
  }

  // The core's hooks.
  /** A round starts: the reels turn before the server answers. */
  onSpinStart(): void {
    this.presses = 0;
    this.winBox.clear();
    this.board.spin();
  }

  onSpinAbort(): void {
    void this.board.abort();
  }

  /** The round button, the spacebar, in the feature a tap: a card takes it, else the board does. */
  slamStop(): void {
    if (this.shows.up) {
      this.shows.skip();
      return;
    }
    this.presses++;
    this.pace.skip();
    this.board.hurry();
  }

  /** For `__GAME__.inspect()`: what a test needs to know without reading pixels. */
  inspect(): Record<string, unknown> {
    return {
      scale: this.scale,
      freeSpins: { played: this.spins.played, total: this.spins.total },
      overlay: this.shows.current,
      overlayWaiting: this.shows.waiting,
      rest: this.board.atRest,
      moving: this.board.moving,
      lines: this.board.lines.count,
      slammed: this.presses > 0,
      hurried: this.pace.skipped,
      board: this.board.grid,
      winBox: this.winBox.value,
    };
  }

  /** Put every part in its box for the screen as it is now. Safe at any moment of a round. */
  layout(): void {
    const { width, height } = this.app.screen;
    const pa = this.playArea;
    if (!(pa.width > 0) || !(pa.height > 0)) return;
    const a = arrange({ x: pa.x, y: pa.y, width: pa.width, height: pa.height }, this.grid, { controls: measureHudKeepOut(this.host), strip: measureHudStrip(this.host) });
    this.scale = a.scale;
    this.view.position.set(a.x, a.y);
    this.view.scale.set(a.scale);
    this.board.position.set(a.board.x, a.board.y);
    this.winBox.layout(a.win);
    this.spins.layout(Math.min(440, a.top.w), a.top.h);
    this.spins.position.set(a.top.x, a.top.y);
    this.ground.clear().rect(0, 0, width, height).fill(INK.ground);
  }
}
