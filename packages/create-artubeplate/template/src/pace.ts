// The pace of the game: how fast its animations play right now, and the one place a slam is
// handled. Everything the game animates goes through `play` (a timeline of the kit's tweener) or
// `wait` (a pause on the same clock), so three things hold everywhere:
//
//   turbo   the kit's turbo level scales every duration (`ctx.turbo.speed`: 1, 0.4, 0.12)
//   a slam  ends what is playing at its last frame, and the rest of the spin runs HURRY times
//           faster; the result is the same, only shown sooner
//   a spin  starts clean: `reset()` clears the slam (in free spins too, where the core keeps its
//           own flag up until the bonus ends)
//
// Nothing here uses a timer of its own: the waits are calls on the tweener's clock, which the
// stage's ticker drives, so a hidden tab or a paused game holds them like any animation.

import { tweens, type Timeline } from '@artubeplate/core/motion';
import type { TurboState } from '@artubeplate/core';
import { HURRY } from './timing';

interface Wait {
  end(): void;
}

export class Pace {
  private slammed = false;
  private readonly live = new Set<Timeline>();
  private readonly waits = new Set<Wait>();

  constructor(private readonly turbo: TurboState) {}

  /** A slam landed in this spin. */
  get skipped(): boolean {
    return this.slammed;
  }

  /** How many times faster than authored the game plays now. */
  get rate(): number {
    return (this.slammed ? HURRY : 1) / Math.max(0.02, this.turbo.speed);
  }

  /** The same as a duration multiplier, for the kit's pieces that take one (below 1 is faster). */
  get speed(): number {
    return 1 / this.rate;
  }

  /** The turbo level: 0 off, 1 turbo, 2 super turbo. */
  get level(): number {
    return this.turbo.level;
  }

  /** Rounds start by themselves (autoplay, an operator's free rounds): screens must not wait for a tap. */
  get auto(): boolean {
    return this.turbo.autoplay;
  }

  /**
   * Play a paused timeline at the current pace. Resolves when it ends, however it ends: played
   * out, jumped to its last frame by a slam, or killed by its owner.
   */
  play(tl: Timeline): Promise<void> {
    return new Promise<void>((resolve) => {
      const done = (): void => {
        this.live.delete(tl);
        resolve();
      };
      tl.eventCallback('onComplete', done);
      tl.eventCallback('onInterrupt', done);
      this.live.add(tl);
      tl.timeScale(this.rate);
      tl.play();
    });
  }

  /** A pause of `seconds` at the current pace. A slam ends it. */
  wait(seconds: number): Promise<void> {
    return this.hold(seconds / this.rate);
  }

  /**
   * A pause that turbo shortens but never under `floor` seconds of real time: for what must be
   * read at any speed (a win and its amount). A slam still ends it.
   */
  beat(seconds: number, floor: number): Promise<void> {
    return this.hold(this.slammed ? seconds / this.rate : Math.max(floor, seconds / this.rate));
  }

  private hold(seconds: number): Promise<void> {
    if (!(seconds > 0)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let over = false;
      const wait: Wait = {
        end: () => {
          if (over) return;
          over = true;
          this.waits.delete(wait);
          call.kill();
          resolve();
        },
      };
      const call = tweens.delayedCall(seconds, () => {
        if (over) return;
        over = true;
        this.waits.delete(wait);
        resolve();
      });
      this.waits.add(wait);
    });
  }

  /** A slam: everything in flight lands on its last frame, and the spin hurries from here. */
  skip(): void {
    this.slammed = true;
    for (const tl of [...this.live]) tl.progress(1);
    for (const wait of [...this.waits]) wait.end();
  }

  /** A new spin: the slam of the last one is over. */
  reset(): void {
    this.slammed = false;
  }
}
