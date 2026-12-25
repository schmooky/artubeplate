// The minimal win: a small spaced caption, a hairline, a large amount. No rays, no sparks, nothing
// that competes with the game's own art: for a clean, typographic game.
//
//   await stage.announce(minimalWin({ amount: win, x: win / bet, format: hud.format }));
//
//   BIG WIN          the tier's name, small, letter-spaced        (y −92)
//   ────────         a hairline that draws out from the middle    (y −38)
//   1,250.00         the amount, large                            (y +52)
//
// THE CHOREOGRAPHY
//
//   show    the hairline draws out, the caption settles down onto it, the amount rises under it
//   run     the amount counts through the tiers; at each threshold the caption cross-fades to the
//           next name and the hairline ticks wider for a moment                    → onTier
//   settle  the exact amount, the final name                                       → onCounted
//   hide    the hairline closes, the type fades

import { Container } from 'pixi.js';
import { tweens } from '../../motion/clock';
import { DEFAULT_WIN_TIERS } from '../announcer';
import { tierPlan } from '../announce-tiers';
import type { AnnounceContext, Announcement } from '../announce-stage';
import type { WinPresetOptions } from './big-win';
import { climb, punch, recolor, rise, rule, shade, type } from './parts';
import { announcerTheme, tierLook } from './theme';
import { sayDefault, upper } from '../../i18n';

export interface MinimalWinOptions extends WinPresetOptions {
  /** A faint dark patch behind, for a busy background. Default false. */
  shade?: boolean;
}

/** The minimal win: caption, hairline, amount. Default theme `mono`, default veil on. */
export function minimalWin(o: MinimalWinOptions): Announcement {
  const theme = announcerTheme(o.theme, 'mono');
  const tiers = o.tiers ?? DEFAULT_WIN_TIERS;
  const plan = tierPlan(o.amount, o.x, tiers, { tierSeconds: o.tierSeconds ?? 1.1, accelerate: o.accelerate ?? 0.9 });
  const opening = Math.min(plan.top, 0);
  const first = tierLook(theme, opening);

  const view = new Container({ label: 'minimal-win' });
  const back = o.shade ? shade(theme.shade, 560, 300, 0.55) : null;
  const caption = type('', theme, { size: 44, colors: [first.title[0] ?? 0xffffff], letterSpacing: 16, weight: 700, outline: 0.05, maxWidth: 900 });
  caption.y = -92;
  const line = rule(first.accent, 560);
  line.y = -38;
  const amountHolder = new Container({ label: 'amount' });
  amountHolder.y = 52;
  const amount = type(o.format(0), theme, { size: 132, colors: theme.amount, maxWidth: 940, tabular: true, outline: 0.04 });
  amountHolder.addChild(amount);
  if (back) view.addChild(back);
  view.addChild(line, caption, amountHolder);

  let ctx: AnnounceContext | null = null;
  let shown = -2;
  const write = (value: number): void => {
    amount.text = o.format(value);
  };
  const dress = (i: number): void => {
    if (i === shown) return;
    shown = i;
    const look = tierLook(theme, i);
    caption.text = upper(sayDefault((i >= 0 ? tiers[i]?.title : undefined) ?? o.plainTitle ?? ''));
    recolor(caption, [look.title[0] ?? 0xffffff]);
    line.tint = look.accent;
  };
  const tell = (i: number): void => {
    const tier = i >= 0 ? tiers[i] : undefined;
    if (!tier) return;
    ctx?.tier(i, tier.title);
    o.onTier?.(tier, i);
  };

  return {
    name: 'minimalWin',
    view,
    size: { width: 980, height: 360 },
    veil: o.veil ?? true,
    ...(o.hold !== undefined ? { hold: o.hold } : {}),

    show(context) {
      ctx = context;
      dress(opening);
      tell(opening);
      const tl = tweens.timeline({ paused: true });
      if (back) tl.fromTo(back, { alpha: 0 }, { alpha: 1, duration: 0.3, ease: 'none' }, 0);
      tl.fromTo(line.scale, { x: 0 }, { x: 1, duration: 0.5, ease: 'power3.out' }, 0);
      rise(tl, caption, 0.12, -18, 0.4);
      rise(tl, amountHolder, 0.18, 34, 0.42);
      return tl;
    },

    run() {
      const tl = tweens.timeline({ paused: true });
      const end = climb(tl, plan, 0, write, (i, at) => {
        // The caption changes while it is out of sight: out, new name, in.
        tl.to(caption, { alpha: 0, duration: 0.1, ease: 'none' }, at);
        tl.call(
          () => {
            dress(i);
            tell(i);
          },
          [],
          at + 0.1,
        );
        tl.to(caption, { alpha: 1, duration: 0.2, ease: 'none' }, at + 0.1);
        tl.fromTo(line.scale, { x: 1 }, { x: 1.3, duration: 0.14, ease: 'power2.out', immediateRender: false }, at);
        tl.to(line.scale, { x: 1, duration: 0.4, ease: 'power2.inOut' }, at + 0.14);
        punch(tl, amountHolder, at + 0.05, 1.06, 0.3);
      });
      punch(tl, amountHolder, end, 1.08, 0.3);
      return tl;
    },

    settle(context) {
      if (shown !== plan.top) {
        dress(plan.top);
        tell(plan.top);
      }
      write(o.amount);
      caption.alpha = 1;
      line.scale.x = 1;
      amountHolder.alpha = 1;
      amountHolder.scale.set(1);
      o.onCounted?.(o.amount);
      context.cue('counted', o.amount);
    },

    hide() {
      const tl = tweens.timeline({ paused: true });
      tl.to(line.scale, { x: 0, duration: 0.26, ease: 'power2.in' }, 0);
      tl.to(view, { alpha: 0, duration: 0.26, ease: 'power1.in' }, 0);
      return tl;
    },

    dispose() {
      ctx = null;
      if (!view.destroyed) view.destroy({ children: true });
    },
  };
}
