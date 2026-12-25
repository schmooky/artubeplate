// The game's one card: a band with a caption, one big line, a note under it and, when it waits
// for the player, a prompt. The free spins award, the retrigger, the top win, the total and the
// big win are all this card with other words. A card with an `amount` counts up to it.
//
//   ┌ FREE SPINS ─────────┐
//   │         12          │
//   │    TAP TO START     │
//   └─────────────────────┘

import { Container } from 'pixi.js';
import { tweens } from '@artubeplate/core/motion';
import type { Announcement } from '@artubeplate/core/ui';
import { FONT, INK, STROKE } from '../theme';
import { CARD } from '../timing';
import { type } from '../scene/type';
import { band, open, panel, shut, stamp } from './parts';

export interface CardOptions {
  /** The name `inspect()` reports while the card is up. */
  name: string;
  caption: string;
  /** The big line: a text, or an amount of money that counts up. */
  title?: string;
  amount?: { value: number; format: (amount: number) => string };
  note?: string;
  /** The line shown once the card waits for the player. */
  prompt?: string;
}

const W = 860;

export function card(o: CardOptions): Announcement {
  const h = 420 + (o.note ? 70 : 0) + (o.prompt ? 70 : 0);
  const view = new Container({ label: o.name });
  const big = type(o.amount ? o.amount.format(0) : (o.title ?? ''), 150, INK.paper, { tabularNumbers: true, maxWidth: W - 80 });
  const holder = new Container({ label: 'title' });
  holder.addChild(big);
  holder.y = -h / 2 + 250;
  view.addChild(panel(W, h, INK.ground, { color: INK.lime, width: STROKE.panel }), band(o.caption, W, 110, INK.lime, INK.olive, -h / 2 + 55), holder);
  let y = -h / 2 + 380;
  if (o.note) {
    const note = type(o.note, 40, INK.dust, { letterSpacing: 4, maxWidth: W - 80 });
    note.y = y;
    y += 70;
    view.addChild(note);
  }
  const prompt = o.prompt ? type(o.prompt, 30, INK.dust, { fontWeight: FONT.weight.medium, letterSpacing: 5, maxWidth: W - 80 }) : null;
  if (prompt) {
    prompt.y = y;
    prompt.visible = false;
    view.addChild(prompt);
  }
  const count = { value: 0 };
  let shown = '';
  const write = (value: number): void => {
    const text = o.amount!.format(value);
    if (text !== shown) big.text = shown = text;
  };

  return {
    name: o.name,
    view,
    size: { width: W + 40, height: h + 40 },
    show() {
      const tl = open(view);
      if (!o.amount) stamp(tl, holder, CARD.in);
      return tl;
    },
    ...(o.amount
      ? {
          run() {
            const tl = tweens.timeline({ paused: true });
            tl.to(count, { value: o.amount!.value, duration: CARD.count, ease: 'power2.out', onUpdate: () => write(count.value) }, 0);
            stamp(tl, holder, CARD.count, 1.18);
            return tl;
          },
        }
      : {}),
    settle() {
      view.scale.set(1);
      holder.scale.set(1);
      if (o.amount) write(o.amount.value);
      if (prompt) prompt.visible = true;
    },
    hide: () => shut(view),
  };
}
