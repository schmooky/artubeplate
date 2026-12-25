// The free spins card: what the scatters awarded, before the first free spin. The sentence under
// the number is rich text: the scatter block stands in the line like a character.
//
//   ┌ FREE SPINS ─────────┐
//   │         12          │
//   │   5 [!] LANDED      │
//   │ TRAIL ×2 ×4 ×6 ×10  │
//   └─────────────────────┘

import { Container } from 'pixi.js';
import { SilkRichText } from 'pixi-silk/text';
import type { Announcement } from '@artubeplate/core/ui';
import { FONT, INK } from '../theme';
import { CARD } from '../timing';
import { times, type } from '../scene/type';
import { band, block, open, panel, prompt, shut, stamp } from './parts';
import { t, WORDS } from '../words';

export interface FreeSpinsCardOptions {
  /** Free spins awarded. */
  spins: number;
  /** The scatters that awarded them, and the scatter's symbol id. */
  scatters: number;
  scatterId: string;
  /** The trail of the free spins (×2 ×4 ×6 ×10). */
  trail: readonly number[];
  /** The card waits for the player: it says so. */
  tap: boolean;
}

const W = 900;
const H = 860;

export function freeSpinsCard(o: FreeSpinsCardOptions): Announcement {
  const view = new Container({ label: 'free-spins-card' });
  const number = new Container({ label: 'number' });
  number.addChild(type(String(o.spins), 400, INK.paper, { tabularNumbers: true }));
  number.y = -70;
  const sentence = new SilkRichText({
    text: t('game.landed', { count: o.scatters, scatter: '{scatter}' }),
    fontFamily: WORDS,
    fontWeight: FONT.weight.bold,
    fontSize: 54,
    fill: INK.paper,
    anchor: 0.5,
    letterSpacing: 3,
    inlines: { scatter: { object: () => block(o.scatterId, 84), height: 84, margin: 14 } },
  });
  sentence.y = 190;
  const trail = type(`${t('game.trail')}  ${o.trail.map(times).join('  ')}`, 42, INK.fuchsia, { letterSpacing: 2, maxWidth: W - 80 });
  trail.y = 300;
  const tap = prompt(H / 2 - 44);
  tap.text = t('game.tapStart');
  view.addChild(panel(W, H, INK.ground, { color: INK.fuchsia, width: 6 }), band(t('game.freeSpins'), W, 120, INK.fuchsia, INK.ground, -H / 2 + 60), number, sentence, trail, tap);

  return {
    name: 'free-spins-card',
    view,
    size: { width: W + 40, height: H + 40 },
    show() {
      const tl = open(view);
      stamp(tl, number, CARD.in);
      return tl;
    },
    settle() {
      view.scale.set(1);
      number.scale.set(1);
      tap.visible = o.tap;
    },
    hide: () => shut(view),
  };
}

export interface SlabOptions {
  /** The band's caption and the big line. */
  caption: string;
  title: string;
  /** A sentence under the title, with `{scatter}` where the scatter block goes. */
  sentence?: string;
  scatterId?: string;
  /** The band's colour and the type on it. */
  color: number;
  ink: number;
}

/** A short card: a band, one big line and a sentence. The retrigger, the last spin, the top win. */
export function slab(o: SlabOptions): Announcement {
  const w = 820;
  const h = o.sentence ? 440 : 340;
  const view = new Container({ label: 'slab' });
  const title = new Container({ label: 'title' });
  title.addChild(type(o.title, 130, INK.paper, { maxWidth: w - 80, tabularNumbers: true }));
  title.y = o.sentence ? -10 : 40;
  view.addChild(panel(w, h, INK.ground, { color: o.color, width: 6 }), band(o.caption, w, 96, o.color, o.ink, -h / 2 + 48), title);
  if (o.sentence) {
    const sentence = new SilkRichText({
      text: o.sentence,
      fontFamily: WORDS,
      fontWeight: FONT.weight.bold,
      fontSize: 44,
      fill: INK.paper,
      anchor: 0.5,
      letterSpacing: 3,
      inlines: o.scatterId ? { scatter: { object: () => block(o.scatterId!, 68), height: 68, margin: 12 } } : {},
    });
    sentence.y = 130;
    view.addChild(sentence);
  }
  return {
    name: 'slab',
    view,
    size: { width: w + 40, height: h + 40 },
    show() {
      const tl = open(view);
      stamp(tl, title, CARD.in);
      return tl;
    },
    settle() {
      view.scale.set(1);
      title.scale.set(1);
    },
    hide: () => shut(view),
  };
}
