// The two cards that count money: the total of the free spins, and a big win climbing through
// its tiers. Both show the platform's amount; the count is only how it arrives.

import { Container } from 'pixi.js';
import { tweens } from '@artubeplate/core/motion';
import { announcerParts, tierPlan, type Announcement, type WinTier } from '@artubeplate/core/ui';
import { INK } from '../theme';
import { CARD } from '../timing';
import { type } from '../scene/type';
import { band, open, panel, prompt, shut, stamp } from './parts';
import { sayDefault, upper } from '@artubeplate/core';
import { t } from '../words';

const W = 900;

export interface TotalOptions {
  /** The round's win, in money, and how to write it. */
  amount: number;
  format: (amount: number) => string;
  /** The line under the amount ("IN 12 FREE SPINS"). */
  note: string;
  /** The card waits for the player: it says so. */
  tap: boolean;
}

/** TOTAL WIN: the amount counts up once, then waits. */
export function totalScreen(o: TotalOptions): Announcement {
  const h = 620;
  const view = new Container({ label: 'total' });
  const amount = type(o.format(0), 150, INK.lime, { tabularNumbers: true, maxWidth: W - 80 });
  const holder = new Container({ label: 'amount' });
  holder.addChild(amount);
  holder.y = -10;
  const note = type(o.note, 40, INK.dust, { letterSpacing: 4, maxWidth: W - 80 });
  note.y = 130;
  const tap = prompt(h / 2 - 44);
  view.addChild(panel(W, h, INK.ground, { color: INK.lime, width: 6 }), band(t('game.totalWin'), W, 120, INK.lime, INK.olive, -h / 2 + 60), holder, note, tap);
  const count = { value: 0 };
  let shown = '';
  const write = (value: number): void => {
    const text = o.format(value);
    if (text !== shown) amount.text = shown = text;
  };

  return {
    name: 'total',
    view,
    size: { width: W + 40, height: h + 40 },
    show: () => open(view),
    run() {
      const tl = tweens.timeline({ paused: true });
      tl.to(count, { value: o.amount, duration: CARD.count, ease: 'power2.out', onUpdate: () => write(count.value) }, 0);
      stamp(tl, holder, CARD.count, 1.18);
      return tl;
    },
    settle() {
      view.scale.set(1);
      holder.scale.set(1);
      write(o.amount);
      tap.visible = o.tap;
    },
    hide: () => shut(view),
  };
}

export interface BigWinOptions {
  amount: number;
  /** The win in bets: it picks the tier. */
  x: number;
  tiers: readonly WinTier[];
  format: (amount: number) => string;
}

/** A big win: the amount climbs, and the band changes its word as it passes each tier. */
export function bigWin(o: BigWinOptions): Announcement {
  const h = 520;
  const view = new Container({ label: 'big-win' });
  const plan = tierPlan(o.amount, o.x, o.tiers, { tierSeconds: CARD.tier, accelerate: CARD.accelerate });
  const word = (tier: number): string => upper(sayDefault(o.tiers[Math.max(0, tier)]?.title ?? 'Big win'));
  const title = type(word(0), 64, INK.olive, { letterSpacing: 8, maxWidth: W - 60 });
  const head = new Container({ label: 'tier' });
  head.addChild(panel(W, 130, INK.lime), title);
  head.y = -h / 2 + 65;
  const amount = type(o.format(0), 160, INK.paper, { tabularNumbers: true, maxWidth: W - 80 });
  const holder = new Container({ label: 'amount' });
  holder.addChild(amount);
  holder.y = 60;
  view.addChild(panel(W, h, INK.ground, { color: INK.lime, width: 6 }), head, holder);
  let shown = '';
  const write = (value: number): void => {
    const text = o.format(value);
    if (text !== shown) amount.text = shown = text;
  };

  return {
    name: 'big-win',
    view,
    size: { width: W + 40, height: h + 40 },
    show: () => open(view),
    run(ctx) {
      const tl = tweens.timeline({ paused: true });
      tl.call(() => ctx.tier(0, word(0)), [], 0);
      const end = announcerParts.climb(tl, plan, 0, write, (tier, at) => {
        tl.call(
          () => {
            title.text = word(tier);
            ctx.tier(tier, word(tier));
          },
          [],
          at,
        );
        stamp(tl, head, at, 1.25);
      });
      stamp(tl, holder, end, 1.2);
      return tl;
    },
    settle() {
      view.scale.set(1);
      head.scale.set(1);
      holder.scale.set(1);
      title.text = word(plan.top);
      write(o.amount);
    },
    hide: () => shut(view),
  };
}
