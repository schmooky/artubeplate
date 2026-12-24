// What the scene stories share: a SceneDirector with a backdrop on a story's stage, a plain
// full-screen scene to move between, card art drawn in code, and the intro's demo loop.

import { Container, Graphics, Sprite, Texture, type Text } from 'pixi.js';
import type { Timeline } from '@artubeplate/core/motion';
import type { GameStage } from '@artubeplate/core/pixi';
import { IntroScene, SceneContainer, SceneDirector, morph, scaleIn, type Fit, type IntroSceneOptions, type IntroSlide } from '@artubeplate/core/scenes';
import { drawBackdrop, label, type BackdropName } from '@artubeplate/core/ui';
import { landscapeCanvas } from './demo-art';

export interface DirectorKit {
  director: SceneDirector;
  setBackdrop(look: BackdropName): void;
  destroy(): void;
}

/** A director on the stage with a backdrop in its persistent layer, redrawn on resize. */
export function makeDirector(stage: GameStage, look: BackdropName = 'graphite', speed?: () => number): DirectorKit {
  const director = new SceneDirector(stage.app, speed ? { speed } : {});
  const backdrop = new Graphics();
  director.backdrop.addChild(backdrop);
  let current = look;
  const paint = (): void => void drawBackdrop(backdrop, stage.width, stage.height, current);
  const off = stage.onResize(paint);
  paint();
  return {
    director,
    setBackdrop(next) {
      current = next;
      paint();
    },
    destroy() {
      off();
      director.destroy();
    },
  };
}

/** A scene that is one word on a plate: what the intro and the screens hand over to. */
export class WordScene extends SceneContainer {
  private readonly plate = new Graphics();
  private readonly word: Text;
  private readonly group = new Container();

  constructor(id: string, text: string, private readonly color = 0x15181e) {
    super(id);
    this.word = label('display', text);
    this.word.anchor.set(0.5);
    this.plate.roundRect(-520, -200, 1040, 400, 36).fill({ color: this.color, alpha: 0.92 }).stroke({ color: 0xffffff, alpha: 0.25, width: 3 });
    this.group.addChild(this.plate, this.word);
    this.addChild(this.group);
  }

  override layout(fit: Fit): void {
    // The plate is drawn for the landscape frame; upright it is shown smaller, in the middle.
    const p = fit.toScreen(this.design.width / 2, this.design.height / 2);
    this.group.position.set(p.x, p.y);
    this.group.scale.set(Math.min(fit.scale, (fit.width * 0.9) / 1040));
  }

  /** For `morph()`: the plate scales in while the backdrop stays. */
  intro(tl: Timeline): void {
    scaleIn(tl, this.group);
  }

  outro(tl: Timeline): void {
    tl.to(this.group, { alpha: 0, duration: 0.25 });
  }

  /** Before every entry: undo what the last `outro` left behind. */
  enter(): void {
    this.group.alpha = 1;
  }
}

/** Card art as a data URI: a gradient tile with a glyph (stands in for a symbol's art). */
export function tileArt(glyph: string, from: string, to: string): string {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="360" height="300" rx="28" fill="url(#g)"/><text x="180" y="200" font-family="system-ui,sans-serif" font-size="150" font-weight="900" text-anchor="middle" fill="#fff" stroke="rgba(0,0,0,0.45)" stroke-width="10" paint-order="stroke">${glyph}</text></svg>`,
  )}`;
}

const SLIDES: IntroSlide[] = [
  { title: 'Wild', text: 'Substitutes for every symbol except the scatter.', image: tileArt('W', '#f2994a', '#c0392b') },
  { title: 'Free spins', text: 'Three scatters award ten free spins.', image: tileArt('★', '#56ccf2', '#2f80ed') },
  { title: 'Max win', text: 'Win up to 5,000 times your bet.', badge: '5,000×' },
  { title: 'Sticky wilds', text: 'Wilds stay in place for the rest of the feature.', image: tileArt('S', '#6fcf97', '#219653') },
  { title: 'Multipliers', text: 'Every cascade raises the multiplier by one.', image: tileArt('×', '#bb6bd9', '#6c2bd9') },
  { title: 'Buy bonus', text: 'Go straight to the free spins for 100 bets.', image: tileArt('B', '#f2c94c', '#f2994a') },
  { title: 'Respins', text: 'Two scatters hold and the other reels spin again.', image: tileArt('R', '#eb5757', '#9b1c1c') },
  { title: 'Jackpot', text: 'Fill the board to win the grand prize.', image: tileArt('J', '#2d9cdb', '#1b4f72') },
];

/** The first `count` demo cards (1 to 8). */
export const demoSlides = (count: number): IntroSlide[] => SLIDES.slice(0, Math.max(1, Math.min(SLIDES.length, Math.round(count))));

export interface IntroDemo {
  director: SceneDirector;
  /** Show a new intro (the one on screen leaves first). Resolves once it has been continued and the game is in. */
  play(options: IntroSceneOptions): Promise<void>;
  /** The intro on screen, if any. */
  readonly intro: IntroScene | null;
  destroy(): void;
}

/**
 * The loop every intro story runs: the intro enters, the player continues, `morph()` plays the
 * intro's exit and the game scene's entrance over a backdrop that stays.
 */
export function introDemo(stage: GameStage, log: (text: string) => void): IntroDemo {
  const kit = makeDirector(stage, 'midnight');
  const { director } = kit;
  director.add(new WordScene('game', 'The game'));
  let intro: IntroScene | null = null;
  let token = 0;
  return {
    director,
    get intro() {
      return intro && !intro.destroyed ? intro : null;
    },
    async play(options) {
      const mine = ++token;
      // The one on screen leaves at once (its `left()` destroys it).
      if (director.current?.id === 'intro') await director.go('game');
      if (mine !== token) return;
      const scene = (intro = new IntroScene(options));
      director.add(scene);
      await director.go('intro');
      if (mine !== token) return;
      log('the intro is in: click it, or press Space');
      await scene.done;
      if (mine !== token) return;
      log('intro.done resolved → director.go("game", { transition: morph() })');
      await director.go('game', { transition: morph() });
    },
    destroy() {
      token++;
      // `left()` is the intro's own teardown: it drops its key listener and its tweens.
      if (intro && !intro.destroyed) intro.left();
      kit.destroy();
    },
  };
}

/**
 * A scene that is a full-screen picture with a word on it: what the transition stories move
 * between. Two of them with different hues make every blend, wipe and cover easy to read.
 */
export class PictureScene extends SceneContainer {
  private readonly picture: Sprite;
  private readonly word: Text;
  private readonly texture: Texture;

  constructor(id: string, text: string, hue: number) {
    super(id);
    this.texture = Texture.from(landscapeCanvas(1280, 720, hue));
    this.picture = new Sprite(this.texture);
    this.picture.anchor.set(0.5);
    this.word = label('display', text);
    this.addChild(this.picture, this.word);
  }

  override layout(fit: Fit): void {
    // The picture covers the screen; the word is in design units.
    this.picture.position.set(fit.width / 2, fit.height / 2);
    this.picture.scale.set(Math.max(fit.width / 1280, fit.height / 720));
    const p = fit.toScreen(this.design.width / 2, this.design.height / 2);
    this.word.position.set(p.x, p.y);
    this.word.scale.set(Math.min(fit.scale * 1.6, (fit.width * 0.9) / Math.max(1, this.word.width / this.word.scale.x)));
  }

  override destroy(options?: Parameters<SceneContainer['destroy']>[0]): void {
    super.destroy(options);
    this.texture.destroy(true);
  }
}
