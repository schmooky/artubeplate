// What the game's cards are made of: hard panels, bands of colour, lines of type, and the two
// moves they all share (a card opens like a press closing in reverse, and shuts the same way).
// Everything is authored around the card's own origin, in the announcer stage's design units.

import { Container } from 'pixi.js';
import { SilkGraphics } from 'pixi-silk';
import { drawText } from 'pixi-silk/text';
import type { SilkText } from 'pixi-silk/text';
import { tweens, type Timeline } from '@artubeplate/core/motion';
import { FONT, INK, lookOf } from '../theme';
import { CARD } from '../timing';
import { type } from '../scene/type';
import { t } from '../words';

/** A filled rectangle centred on (0, y), with an optional inside stroke. */
export function panel(w: number, h: number, fill: number, stroke?: { color: number; width: number }, y = 0): SilkGraphics {
  const g = new SilkGraphics().rect(-w / 2, y - h / 2, w, h).fill(fill);
  if (stroke) g.rect(-w / 2, y - h / 2, w, h).stroke({ width: stroke.width, color: stroke.color, alignment: 'inside' });
  return g;
}

/** A band of colour with one line of spaced capitals on it. */
export function band(text: string, w: number, h: number, fill: number, ink: number, y: number): Container {
  const c = new Container({ label: 'band' });
  const line = type(text, h * 0.5, ink, { letterSpacing: h * 0.06, maxWidth: w - 40 });
  c.addChild(panel(w, h, fill), line);
  c.y = y;
  return c;
}

/** A symbol block as the board draws it, `size` high, its top left at the origin: for a line of rich text. */
export function block(id: string, size: number): Container {
  const look = lookOf(id);
  const w = size * 0.95;
  const g = new SilkGraphics().rect(0, 0, w, size).fill(look.block);
  drawText(g, look.glyph, w / 2, size / 2 + size * look.dy, { fontFamily: FONT.stack, fontWeight: look.weight, fontSize: size * look.size, anchor: 0.5 }).fill(look.ink);
  const c = new Container({ label: `block-${id}` });
  c.addChild(g);
  return c;
}

/** The line under a card that waits for the player. */
export function prompt(y: number): SilkText {
  const line = type(t('game.tapContinue'), 30, INK.dust, { fontWeight: FONT.weight.medium, letterSpacing: 5 });
  line.y = y;
  line.visible = false;
  return line;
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
export function stamp(tl: Timeline, target: Container, at: number, from = 1.35): void {
  tl.fromTo(target.scale, { x: from, y: from }, { x: 1, y: 1, duration: CARD.stamp, ease: 'power3.in', immediateRender: false }, at);
}
