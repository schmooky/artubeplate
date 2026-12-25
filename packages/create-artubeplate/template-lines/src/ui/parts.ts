// What the game's cards are made of: hard panels, a band of colour, and the two moves they share
// (a card opens flat to full height, and shuts the same way). Everything is authored around the
// card's own origin, in the announcer stage's design units.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { tweens, type Timeline } from '@artubeplate/core/motion';
import { CARD } from '../timing';
import { type } from '../scene/type';

/** A filled rectangle centred on (0, y), with an optional inside stroke. */
export function panel(w: number, h: number, fill: number, stroke?: { color: number; width: number }, y = 0): SilkGraphics {
  const g = new SilkGraphics().rect(-w / 2, y - h / 2, w, h).fill(fill);
  if (stroke) g.rect(-w / 2, y - h / 2, w, h).stroke({ width: stroke.width, color: stroke.color, alignment: 'inside' });
  return g;
}

/** A band of colour with one line of spaced capitals on it. */
export function band(text: string, w: number, h: number, fill: number, ink: number, y: number): Container {
  const c = new Container({ label: 'band' });
  c.addChild(panel(w, h, fill), type(text, h * 0.5, ink, { letterSpacing: h * 0.06, maxWidth: w - 40 }));
  c.y = y;
  return c;
}

/** A card opens: flat to full height, hard. */
export function open(view: Container): Timeline {
  const tl = tweens.timeline({ paused: true });
  tl.fromTo(view.scale, { x: 1.04, y: 0 }, { x: 1, y: 1, duration: CARD.in, ease: CARD.easeIn }, 0);
  return tl;
}

/** A card shuts. */
export function shut(view: Container): Timeline {
  const tl = tweens.timeline({ paused: true });
  tl.to(view.scale, { x: 1.04, y: 0, duration: CARD.out, ease: CARD.easeOut }, 0);
  return tl;
}

/** One hard punch of `target` at `at` seconds on `tl`. */
export function stamp(tl: Timeline, target: Container, at: number, from = 1.3): void {
  tl.fromTo(target.scale, { x: from, y: from }, { x: 1, y: 1, duration: CARD.stamp, ease: 'power3.in', immediateRender: false }, at);
}
