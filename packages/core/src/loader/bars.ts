// Progress bars for the canvas loading screen. A bar is a display object centred on its origin
// and a function of the progress: write your own, or take one of these.
//
//   flatBar()                         the default: a flat square bar drawn with pixi-silk
//   textureBar(track, fill)           two pictures, the fill revealed from its left edge
//   spineBar(spine, { animation })    a Spine animation held at the progress's place in it
//   spineBar(spine, { steps })        a Spine animation per stretch of the progress

import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';

/** A progress bar: what is drawn, and how it shows a progress. */
export interface LoaderBar {
  /** Centred on its origin. The screen places and scales it, and destroys it when it leaves. */
  view: Container;
  /** Show this progress, 0..1. Called as the bar moves, not only at the boot's milestones. */
  update(progress: number): void;
}

export interface FlatBarOptions {
  /** Design units (the screen's frame is 720 wide upright, 1280 on its side). Default 420. */
  width?: number;
  /** Default 14. */
  height?: number;
  /** The fill. Default the screen's accent, lime `#dcfa43`. */
  color?: number;
  /** The surface under the fill. Default `#14170f`. */
  track?: number;
  /** The hard line around the track, or `false` for none. Default off white `#f3f6e8`. */
  stroke?: number | false;
}

/** The default bar: a dark square track with a hard line around it and a flat fill. */
export function flatBar(options: FlatBarOptions = {}): LoaderBar {
  const w = options.width ?? 420;
  const h = options.height ?? 14;
  const line = options.stroke === false ? null : (options.stroke ?? 0xf3f6e8);
  const view = new Container({ label: 'loader-bar' });
  const track = new SilkGraphics();
  track.rect(-w / 2, -h / 2, w, h).fill({ color: options.track ?? 0x14170f });
  if (line !== null) track.stroke({ width: 2, color: line, alignment: 'outside' });
  // Drawn from its left edge, so its scale is the progress.
  const fill = new SilkGraphics();
  fill.rect(0, -h / 2, w, h).fill({ color: options.color ?? 0xdcfa43 });
  fill.x = -w / 2;
  fill.scale.x = 0;
  view.addChild(track, fill);
  return {
    view,
    update(p) {
      fill.scale.x = p;
    },
  };
}

export interface TextureBarOptions {
  /** Where the fill sits against the track's centre. Default 0, 0. */
  offsetX?: number;
  offsetY?: number;
}

/** A bar of two pictures: the track whole, the fill shown from its left edge up to the progress. */
export function textureBar(track: Texture, fill: Texture, options: TextureBarOptions = {}): LoaderBar {
  const view = new Container({ label: 'loader-bar' });
  const under = new Sprite(track);
  under.anchor.set(0.5);
  const over = new Sprite(fill);
  over.anchor.set(0.5);
  over.position.set(options.offsetX ?? 0, options.offsetY ?? 0);
  const w = fill.width;
  const h = fill.height;
  const mask = new Graphics().rect(0, -h / 2, w, h).fill(0xffffff);
  mask.position.set(over.x - w / 2, over.y);
  mask.scale.x = 0;
  over.mask = mask;
  view.addChild(under, over, mask);
  return {
    view,
    update(p) {
      mask.scale.x = p;
    },
  };
}

/** What a Spine bar needs of a skeleton. A `MarrowSpine` of pixi-marrow has it. */
export type SpineBarView = Container & {
  play(animation: string, options?: { loop?: boolean; mix?: number; speed?: number }): { configure?(fields: { trackTime: number }): void };
  /** Pose now, without waiting for a frame. */
  update?(seconds: number): void;
  readonly info?: { readonly animations: ReadonlyArray<{ readonly name: string; readonly duration?: number }> };
};

export interface SpineBarOptions {
  /** One animation that goes from empty to full: it is held at the progress's place in it. */
  animation?: string;
  /** Seconds the `animation` lasts. Default: read from the skeleton. */
  duration?: number;
  /**
   * In place of `animation`: one animation per stretch of the progress, in order. The first
   * plays from 0, the last once the progress is 1. Each plays through and holds its last frame.
   */
  steps?: string[];
}

/** A bar that is a Spine skeleton: one animation scrubbed by the progress, or one per step. */
export function spineBar(spine: SpineBarView, options: SpineBarOptions): LoaderBar {
  const steps = options.steps ?? [];
  let step = -1;
  let track: ReturnType<SpineBarView['play']> | null = null;
  const length = options.duration ?? spine.info?.animations.find((a) => a.name === options.animation)?.duration ?? 1;
  return {
    view: spine,
    update(p) {
      if (steps.length) {
        const n = steps.length;
        const next = n === 1 || p >= 1 ? n - 1 : Math.min(n - 2, Math.floor(p * (n - 1)));
        if (next > step) spine.play(steps[(step = next)]!);
        return;
      }
      if (!options.animation) return;
      // Held (speed 0) and moved by hand: the animation never plays by itself.
      track ??= spine.play(options.animation, { speed: 0, mix: 0 });
      track.configure?.({ trackTime: Math.max(0, Math.min(1, p)) * length });
      spine.update?.(0);
    },
  };
}
