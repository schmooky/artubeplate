// The scene: it builds the parts, puts each where ../layout says, and answers the core's hooks.
// It draws nothing itself and knows nothing about a round; the phases in ../phases drive the parts.
//
//   backdrop                 two tones, behind everything (the director's persistent layer)
//   view (the design)        masthead · ways · free spins counter · board · win bar · trail
//   shows                    the cards (free spins, total, big win) on the kit's announcer stage
//
// View hooks the core calls: `onSpinStart` (the reels start before the server answers),
// `onSpinAbort`, `slamStop`, `whenPlayable` (the intro holds the game until the player is past it).

import { Container, type Application } from 'pixi.js';
import type { ViewContext, ViewHooks } from '@artubeplate/core';
import { IntroScene, SceneDirector, dim, hudPlayArea, measureHudKeepOut, stageViewport, type IntroSceneOptions } from '@artubeplate/core/scenes';
import type { Facts } from '../game/slot';
import { arrange, gridSize, type Arrangement } from '../layout';
import { Pace } from '../pace';
import { FONT, INK } from '../theme';
import { Shows } from '../ui/Shows';
import { Backdrop } from './Backdrop';
import { Board } from './Board';
import { measureHudStrip } from './hud-strip';
import { Masthead } from './Masthead';
import { SpinsCounter } from './SpinsCounter';
import { Trail, type Mode } from './Trail';
import { WaysCounter } from './WaysCounter';
import { WinBar } from './WinBar';
import { count, type } from './type';

export interface SceneOptions {
  title: string;
  facts: Facts;
  /** Money as the bar writes it: the session's currency, rounded down. */
  format: (amount: number) => string;
  /** The top win in bets, for the masthead (0: not stated). */
  maxWin: number;
  /** `orientation: 'any'`: a wide screen gets the wide layout. Else the column is all there is. */
  wide: boolean;
  intro: Omit<IntroSceneOptions, 'logo'> | null;
}

export class Scene implements ViewHooks {
  readonly pace: Pace;
  readonly board: Board;
  readonly trail: Trail;
  readonly winBar: WinBar;
  readonly ways: WaysCounter;
  readonly spins: SpinsCounter;
  readonly shows: Shows;
  readonly facts: Facts;
  /** What the round's phases report for `inspect()`: the cascade on show (0: none). */
  cascade = 0;
  mode: Mode = 'base';

  private readonly app: Application;
  private readonly view = new Container({ label: 'game' });
  private readonly backdrop = new Backdrop();
  private readonly masthead: Masthead;
  private readonly nameTag;
  private readonly director: SceneDirector;
  private readonly playArea;
  private readonly grid: { w: number; h: number };
  private arrangement: Arrangement | null = null;
  /** The intro while it is up. The tests read its `promptUp` through `__SCENE__`. */
  intro: IntroScene | null = null;
  private revealed: Promise<void> = Promise.resolve();
  private sides = '';

  constructor(
    private readonly host: HTMLElement,
    private readonly ctx: ViewContext,
    private readonly o: SceneOptions,
  ) {
    if (!ctx.app || !ctx.stage) throw new Error('[{{name}}] no Pixi renderer could start on this device');
    this.app = ctx.app;
    this.facts = o.facts;
    const f = o.facts;
    this.pace = new Pace(ctx.turbo);
    this.grid = gridSize(f.reels, f.rows);
    this.board = new Board({ reels: f.reels, rows: f.rows, ids: f.ids, wild: f.wild, scatter: f.scatter, pace: this.pace, ticker: this.app.ticker, audio: ctx.audio });
    this.trail = new Trail(this.pace);
    this.winBar = new WinBar(this.pace);
    this.winBar.setFormat(o.format);
    this.ways = new WaysCounter(this.pace);
    this.ways.setTotal(f.ways);
    this.spins = new SpinsCounter(this.pace);
    this.masthead = new Masthead(o.title, [`${f.reels} × ${f.rows}`, `${count(f.ways)} WAYS`, ...(o.maxWin ? [`WIN UP TO ×${count(o.maxWin)}`] : [])]);
    this.nameTag = type(o.title.toUpperCase(), 30, INK.dust, { anchor: { x: 1, y: 0.5 }, fontWeight: FONT.weight.medium, letterSpacing: 5 });
    this.trail.setValues(f.trail.base, 'base');
    this.view.addChild(this.masthead, this.nameTag, this.ways, this.spins, this.board, this.winBar, this.trail);

    this.playArea = hudPlayArea(() => this.host);
    this.director = new SceneDirector(this.app, { speed: () => this.pace.speed });
    this.director.backdrop.addChild(this.backdrop);
    this.director.add({ id: 'game', view: this.view, resize: () => this.layout() });
    const layer = new Container({ label: 'shows' });
    this.app.stage.addChild(layer);
    this.shows = new Shows(layer, { viewport: this.playArea, screen: stageViewport(ctx.stage), pace: this.pace, format: o.format, audio: ctx.audio });
    if (o.intro) {
      this.intro = new IntroScene(o.intro);
      this.director.add(this.intro);
    }
    this.playArea.subscribe(() => this.layout());
    new ResizeObserver(() => this.layout()).observe(host);
    this.layout();
    // Compile the shaders and bake the type under the loader, not on the first spin.
    this.app.renderer.generateTexture({ target: this.view }).destroy(true);
    if (!this.intro) void this.director.go('game');
  }

  // ── the core's hooks ───────────────────────────────────────────────────────
  /** A round starts: the reels turn before the server answers. */
  onSpinStart(): void {
    this.newSpin();
    this.winBar.clear();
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
    this.pace.skip();
    this.board.hurry();
  }

  /** Hold the intro until this resolves (the loader's fade out). */
  startAfter(revealed: Promise<void>): void {
    this.revealed = revealed;
  }

  async whenPlayable(): Promise<void> {
    await this.revealed;
    if (!this.intro) return;
    await this.director.go('intro');
    await this.intro.done;
    await this.director.go('game', { transition: dim({ color: INK.ground, duration: 0.16, hold: 0.04 }) });
    this.intro = null;
  }

  // ── what the phases call ───────────────────────────────────────────────────
  /** A spin begins (the round's, or a free spin): the slam of the last one is over, the trail is back at its first step. */
  newSpin(): void {
    this.pace.reset();
    this.cascade = 0;
    this.trail.reset();
    this.ways.reset();
    this.winBar.detail('');
  }

  /** The base game or the free spins: the trail's values, the accent, the backdrop. */
  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.trail.setValues(mode === 'free' ? this.facts.trail.free : this.facts.trail.base, mode);
    this.winBar.setMode(mode);
    this.board.setMode(mode);
    this.backdrop.setMode(mode);
    if (mode === 'base') this.spins.hide();
    this.layout();
  }

  /** The accent of the mode in play. */
  get accent(): number {
    return this.mode === 'free' ? INK.fuchsia : INK.lime;
  }

  /** For `__GAME__.inspect()`: what a test needs to know without reading pixels. */
  inspect(): Record<string, unknown> {
    return {
      mode: this.mode,
      layout: this.arrangement?.wide ? 'wide' : 'upright',
      cascade: this.cascade,
      trailStep: this.trail.step,
      freeSpins: { played: this.spins.played, total: this.spins.total, left: Math.max(0, this.spins.total - this.spins.played) },
      overlay: this.shows.current,
      overlayWaiting: this.shows.waiting,
      rest: this.board.atRest,
      tease: this.board.anticipating,
      slammed: this.pace.skipped,
      moving: this.board.moving,
      board: this.board.grid,
      winBar: this.winBar.value,
    };
  }

  // ── layout ─────────────────────────────────────────────────────────────────
  /** Put every part in its box for the screen as it is now. Safe at any moment of a round. */
  layout(): void {
    const { width, height } = this.app.screen;
    const pa = this.playArea;
    if (!(pa.width > 0) || !(pa.height > 0)) return;
    const area = { x: pa.x, y: pa.y, width: pa.width, height: pa.height };
    const a = arrange(area, this.grid, this.o.wide, { controls: this.o.wide ? measureHudKeepOut(this.host) : [], strip: measureHudStrip(this.host) });
    this.arrangement = a;
    this.view.position.set(a.x, a.y);
    this.view.scale.set(a.scale);
    this.board.position.set(a.board.x, a.board.y);
    this.masthead.layout(a.masthead, a.wide);
    this.winBar.layout(a.winBar, a.wide);
    this.trail.layout(a.trail, a.wide);
    const free = this.mode === 'free';
    if (a.wide) {
      this.ways.layout(true, 84);
      this.ways.position.set(a.strip.x, a.strip.y + 42);
      this.spins.layout(a.strip.w, 104, false);
      this.spins.position.set(a.strip.x, a.strip.y + a.strip.h - 104);
      this.nameTag.visible = false;
    } else {
      this.ways.layout(false, 50);
      this.ways.position.set(a.strip.x + 4, a.strip.y + a.strip.h / 2);
      const w = Math.min(440, a.strip.w * 0.44);
      this.spins.layout(w, a.strip.h, false);
      this.spins.position.set(a.strip.x + a.strip.w - w, a.strip.y);
      // The name stands in the strip when there is no room for the masthead (and no counter in its place).
      this.nameTag.visible = !a.masthead && !free;
      this.nameTag.position.set(a.strip.x + a.strip.w - 4, a.strip.y + a.strip.h / 2);
    }
    // The second tone lies behind the board: across the screen in the column, down it in the wide layout.
    if (a.wide) this.backdrop.draw(width, height, a.x + (a.board.x - 14) * a.scale, a.x + (a.board.x + a.board.w + 14) * a.scale, false);
    else this.backdrop.draw(width, height, a.y + (a.strip.y - 10) * a.scale, a.y + (a.trail.y + a.trail.h + 16) * a.scale, true);
    // A portrait game on a wide window: the same picture fills the sides (docs/PORTRAIT.md).
    const sides = this.ctx.portrait ? this.backdrop.image() : '';
    if (sides && sides !== this.sides) this.ctx.portrait?.update({ backdrop: sides });
    this.sides = sides;
  }
}
