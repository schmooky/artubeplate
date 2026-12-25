// A small game for the stories that need a whole one (the HUD, the dev tools, the play area): the
// showcase slot's math on the mock RGS, shown as one number. There are no reels: what those
// stories show is AROUND the game (the bar, the isles, the cheats), so the game stays out of the
// way. For a game written to be read, see stories/start/pick-a-card.story.ts.

import { Graphics, Sprite, Texture, type Text } from 'pixi.js';
import { tweens } from '@artubeplate/core/motion';
import { createArtubeGame, type ArtubeGame, type CreateArtubeGameOptions, type GameConfig, type GameRound, type Phase, type ViewHooks } from '@artubeplate/core';
import { loadArtifact, type LoadedArtifact } from '@artubeplate/core/math';
import type { GameStage } from '@artubeplate/core/pixi';
import { SmartContainer, hudPlayArea, type HudPlayArea } from '@artubeplate/core/scenes';
import { drawBackdrop, ensureFonts, label, type BackdropName } from '@artubeplate/core/ui';
import type { StoryContext } from '../story';
import { disposeGame } from './dispose-game';

/** A round as the mini game sees it: how many bets it pays. */
export interface MiniRound {
  x: number;
}

type Options = CreateArtubeGameOptions<MiniRound, Readout>;

export interface MiniGameOptions {
  /** `all` keeps the showcase math's bought modes, so the HUD has its buy button; `base` keeps the base mode only. Default `all`. */
  modes?: 'all' | 'base';
  /** Merged over the mini game's config. */
  config?: Partial<GameConfig>;
  /** The studio theme, compiled (`compileTheme` of `@artubeplate/core/theme`). */
  theme?: Options['theme'];
  paint?: Options['paint'];
  /** `own`: the stock bar is off and the story lays out its own (stories/hud/build-your-own). */
  bar?: Options['bar'];
  dev?: Options['dev'];
  runtime?: Options['runtime'];
  mock?: Options['mock'];
  pixi?: Options['pixi'];
  hudOptions?: Options['hudOptions'];
  dir?: Options['dir'];
  orientation?: Options['orientation'];
  portrait?: Options['portrait'];
  loader?: Options['loader'];
  backdrop?: BackdropName;
  /** A picture (an image URL) drawn to cover the canvas, in place of `backdrop`. */
  picture?: string;
  /** Called as each round is shown. */
  onRound?: (round: GameRound<MiniRound>, format: (amount: number) => string) => void;
}

export interface MiniGame {
  game: ArtubeGame;
  /** The core's stage (never null here: the stories need a renderer). */
  stage: GameStage;
  view: Readout;
  /** The box the scene and the HUD were mounted in. */
  hudHost: HTMLElement;
  sceneHost: HTMLElement;
  destroy(): void;
}

const DESIGN = { landscape: [820, 330] as [number, number], portrait: [560, 460] as [number, number] };

/** The mini game's view: a backdrop and the last round's result, fitted into the room over the bar. */
export class Readout implements ViewHooks {
  readonly area: HudPlayArea;
  readonly root: SmartContainer;
  private readonly backdrop = new Graphics();
  private readonly picture: Sprite | null;
  private readonly caption: Text = label('caption', 'Last round');
  private readonly big: Text = label('badge', '×?');
  private readonly note: Text = label('body', 'Press the round button');
  private readonly offResize: () => void;

  constructor(
    private readonly stage: GameStage,
    host: HTMLElement,
    private readonly look: BackdropName,
    picture?: Texture,
  ) {
    this.area = hudPlayArea(host);
    // `onLayout` runs once inside the constructor, before `this.root` exists: use its argument.
    this.root = SmartContainer.canvas(DESIGN, { viewport: this.area, onLayout: (c) => this.layout(c) });
    for (const t of [this.caption, this.big, this.note]) t.anchor.set(0.5);
    this.root.addChild(this.caption, this.big, this.note);
    this.picture = picture ? new Sprite({ texture: picture, anchor: 0.5 }) : null;
    stage.app.stage.addChild(this.picture ?? this.backdrop, this.root);
    this.offResize = stage.onResize(() => this.paint());
    this.paint();
  }

  private paint(): void {
    const { width, height } = this.stage;
    if (!this.picture) return void drawBackdrop(this.backdrop, width, height, this.look);
    // "cover", as a CSS `background-size: cover` does: the side backdrop of a portrait game matches it.
    const t = this.picture.texture;
    this.picture.scale.set(Math.max(width / t.width, height / t.height));
    this.picture.position.set(width / 2, height / 2);
  }

  private layout(root: SmartContainer): void {
    const [w, h] = root.orientation === 'portrait' ? DESIGN.portrait : DESIGN.landscape;
    this.caption.position.set(w / 2, h / 2 - 96);
    this.big.position.set(w / 2, h / 2);
    this.note.position.set(w / 2, h / 2 + 92);
  }

  onSpinStart(): void {
    tweens.killTweensOf(this.big.scale);
    this.big.text = '…';
    this.big.scale.set(1);
    this.note.text = 'waiting for the RGS';
  }

  onSpinAbort(): void {
    this.big.text = '×?';
    this.note.text = 'the round did not start';
  }

  show(x: number, amount: string, mode: string): void {
    this.big.text = x > 0 ? `×${Number(x.toFixed(2))}` : '×0';
    this.note.text = x > 0 ? `${amount}, mode "${mode}"` : `no win, mode "${mode}"`;
    tweens.fromTo(this.big.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2)' });
  }

  destroy(): void {
    tweens.killTweensOf(this.big.scale);
    this.offResize();
    this.area.dispose();
    if (!this.root.destroyed) this.root.destroy({ children: true });
    if (!this.backdrop.destroyed) this.backdrop.destroy();
    if (this.picture && !this.picture.destroyed) this.picture.destroy();
  }
}

/** A picture by URL. Not through `Assets.load`: its resolver reads `{a,b}` in a path as choices,
 *  and the showcase's art sits in folders named like `game{m}`. */
async function loadPicture(url: string): Promise<Texture> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return Texture.from(img);
}

async function baseModeOnly(url: string): Promise<LoadedArtifact> {
  const art = await loadArtifact(url);
  const base = art.gameModes.find((m) => m.type === 'None') ?? art.gameModes[0]!;
  return { ...art, modes: new Map([[base.id, art.modes.get(base.id)!]]), gameModes: [base] };
}

/** Start the mini game in the story's box. Call `destroy()` from the story's clean-up. */
export async function startMiniGame(ctx: Pick<StoryContext, 'host' | 'mathUrl' | 'expose'>, options: MiniGameOptions = {}): Promise<MiniGame> {
  const sceneHost = document.createElement('div');
  sceneHost.style.cssText = 'position:absolute;inset:0';
  const hudHost = document.createElement('div');
  ctx.host.append(sceneHost, hudHost);

  let view: Readout | null = null;
  const present: Phase<MiniRound, Readout> = {
    name: 'present',
    async enter(c) {
      const round = c.round!;
      await c.turbo.delay(350);
      c.view.show(round.data.x, c.hud.format(round.totalWin), round.mode);
      options.onRound?.(round, (n) => c.hud.format(n));
      await c.turbo.delay(round.totalWin > 0 ? 550 : 200);
      await c.fsm.transition('settle');
    },
  };

  const game = createArtubeGame<MiniRound, Readout>({
    config: { title: 'Storybook mini game', version: '0.0.0', freeSpins: false, ...options.config },
    interpretBook: (_payload, info) => ({ x: info.multiplier }),
    phases: [present],
    sceneHost,
    hudHost,
    mock: { math: options.modes === 'base' ? () => baseModeOnly(ctx.mathUrl) : ctx.mathUrl, balance: 1000, ...options.mock },
    ...(options.theme ? { theme: options.theme } : {}),
    ...(options.paint !== undefined ? { paint: options.paint } : {}),
    ...(options.bar ? { bar: options.bar } : {}),
    ...(options.dev !== undefined ? { dev: options.dev } : {}),
    ...(options.runtime ? { runtime: options.runtime } : {}),
    ...(options.pixi !== undefined ? { pixi: options.pixi } : {}),
    ...(options.hudOptions ? { hudOptions: options.hudOptions } : {}),
    ...(options.dir ? { dir: options.dir } : {}),
    ...(options.orientation ? { orientation: options.orientation } : {}),
    ...(options.portrait ? { portrait: options.portrait } : {}),
    ...(options.loader ? { loader: options.loader } : {}),
    mountView: async (host, v) => {
      const [picture] = await Promise.all([
        options.picture ? loadPicture(options.picture) : undefined,
        ensureFonts(['600 1em Montserrat', '700 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat']),
      ]);
      if (!v.stage) throw new Error('no Pixi renderer could start on this device');
      return (view = new Readout(v.stage, host, options.backdrop ?? 'graphite', picture));
    },
  });
  ctx.expose('game', game);
  await game.start();
  if (!view || !game.stage) {
    disposeGame(game);
    throw new Error('the mini game did not start (see the console)');
  }
  const readout: Readout = view;
  return {
    game,
    stage: game.stage,
    view: readout,
    hudHost,
    sceneHost,
    destroy: () => {
      readout.destroy();
      disposeGame(game);
      sceneHost.remove();
      hudHost.remove();
    },
  };
}
