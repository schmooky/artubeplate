// The tiered big win, drawn in code: BIG → MEGA → EPIC… with the amount counting up through them.
//
//   await stage.announce(tieredBigWin({ amount: win, x: win / bet, format: hud.format }));
//
// WHAT IS ON SCREEN (design units around the origin, about 1060 × 520):
//
//   a soft dark patch, a fan of light rays turning slowly, a breathing halo
//   the tier's title, big, with a colour ramp and an outline     (y −78)
//   the amount under it, in digits of one width                  (y +92)
//   a flash ring and a burst of sparks on every slam
//
// THE CHOREOGRAPHY
//
//   show    the light opens, the title of the first tier slams in (ring, sparks), the amount rises
//   run     the amount counts through the tiers, each leg a little faster than the one before; at
//           each threshold the title slams in again with the next tier's name and colours, the
//           light grows and changes colour, sparks fly, the amount punches       → onTier
//   settle  the exact amount, the final tier                                     → onCounted
//   hide    it swells a little and fades
//
// A win below the first tier shows the amount alone (or under `plainTitle`). Tier names and
// thresholds come from the game's config (`tiers`); the colours of each tier from the theme. A
// tier with `art` shows that Container (word art, a Spine) in place of the text title.

import { Container } from 'pixi.js';
import { tweens, type Playback } from '../../motion/clock';
import { SilkGraphics } from 'pixi-silk';
import { DEFAULT_WIN_TIERS, type WinTier } from '../announcer';
import { tierPlan } from '../announce-tiers';
import type { AnnounceContext, AnnounceHold, Announcement } from '../announce-stage';
import type { VeilOptions } from '../announce-veil';
import { Sparks, aside, climb, drawHalo, drawRays, flash, punch, recolor, ring, rise, shade, slam, type } from './parts';
import { announcerTheme, tierLook, type ThemeInput } from './theme';
import { sayDefault, upper } from '../../i18n';

export interface WinPresetOptions {
  /** The win. */
  amount: number;
  /** The win in × bet: it picks the tier. */
  x: number;
  /** Formats the amount (the HUD's currency formatter). */
  format: (amount: number) => string;
  /** Lowest first. Default BIG 15×, MEGA 50×, EPIC 200×. */
  tiers?: readonly WinTier[];
  /** Colours and font: a name, or fields over a named theme. */
  theme?: ThemeInput;
  /** Seconds the count spends in the first tier. Default 1.3. */
  tierSeconds?: number;
  /** Each next tier takes this fraction of the one before. Default 0.9. */
  accelerate?: number;
  /** A title for a win below the first tier. Default: none (the amount alone). */
  plainTitle?: string;
  /** How long it stays after the count. Default: the stage's (1.4 s). */
  hold?: AnnounceHold;
  /** The veil under it. Default true (the stage's veil); `false` for none. */
  veil?: boolean | VeilOptions;
  /** The count entered tier `index` (the game's stinger, a burst of coins from its own fx). */
  onTier?: (tier: WinTier, index: number) => void;
  /** The count reached the amount (or was skipped onto it). */
  onCounted?: (amount: number) => void;
}

export interface BigWinOptions extends WinPresetOptions {
  /** The fan of light rays behind. Default true. */
  rays?: boolean;
  /** Sparks on every slam. Default true. */
  sparks?: boolean;
  /** The soft dark patch behind. Default true. */
  shade?: boolean;
}

/** The tiered big win: rays, halo, a title that slams in per tier, an accelerating count. */
export function tieredBigWin(o: BigWinOptions): Announcement {
  const theme = announcerTheme(o.theme, 'gold');
  const tiers = o.tiers ?? DEFAULT_WIN_TIERS;
  const plan = tierPlan(o.amount, o.x, tiers, { tierSeconds: o.tierSeconds ?? 1.3, accelerate: o.accelerate ?? 0.9 });
  const opening = Math.min(plan.top, 0);
  const first = tierLook(theme, opening);

  const view = new Container({ label: 'big-win' });
  const back = o.shade === false ? null : shade(theme.shade, 660, 350);
  // The light is in a holder of its own: the phases move the holder, the idle loops the parts.
  const light = new Container({ label: 'light' });
  const rays = o.rays === false ? null : drawRays(new SilkGraphics(), first.glow, 640, theme);
  const halo = drawHalo(new SilkGraphics(), first.glow, 430, 230, theme);
  if (rays) light.addChild(rays);
  light.addChild(halo);
  light.y = -10;
  const flashRing = ring(first.accent, 150, theme);
  flashRing.y = -78;
  const titleHolder = new Container({ label: 'title' });
  titleHolder.y = -78;
  const title = type('', theme, { size: 150, colors: first.title, maxWidth: 1000, letterSpacing: 4 });
  titleHolder.addChild(title);
  const amountHolder = new Container({ label: 'amount' });
  amountHolder.y = 92;
  const amount = type(o.format(0), theme, { size: 104, colors: theme.amount, maxWidth: 900, tabular: true });
  amountHolder.addChild(amount);
  const sparks = o.sparks === false ? null : new Sparks(20, first.accent, theme, 26);
  if (sparks) sparks.y = -40;
  if (back) view.addChild(back);
  view.addChild(light, flashRing, titleHolder, amountHolder);
  if (sparks) view.addChild(sparks);

  const loops: Playback[] = [];
  let ctx: AnnounceContext | null = null;
  let shown = -2;
  let art: Container | null = null;

  const write = (value: number): void => {
    amount.text = o.format(value);
  };

  /** Dress the announcer for tier `i`: the title (text or art), its colours, the light. No motion. */
  const dress = (i: number): void => {
    if (i === shown) return;
    shown = i;
    const look = tierLook(theme, i);
    const tier = i >= 0 ? tiers[i] : undefined;
    art?.destroy({ children: true });
    art = null;
    if (tier?.art) {
      art = tier.art();
      titleHolder.addChild(art);
      title.visible = false;
    } else {
      title.visible = true;
      title.text = upper(sayDefault(tier?.title ?? o.plainTitle ?? ''));
      recolor(title, look.title);
    }
    const heat = Math.max(0, i);
    drawHalo(halo, look.glow, 430 + 36 * heat, 230 + 18 * heat, theme, Math.min(0.8, 0.5 + 0.08 * heat));
    if (rays) drawRays(rays, look.glow, 640, theme, 14, Math.min(0.7, 0.42 + 0.07 * heat));
    flashRing.tint = look.accent;
    // Without a title the amount takes the middle.
    const bare = !tier && !o.plainTitle;
    amountHolder.y = bare ? 0 : 92;
  };

  const tell = (i: number): void => {
    const tier = i >= 0 ? tiers[i] : undefined;
    if (!tier) return;
    ctx?.tier(i, tier.title);
    o.onTier?.(tier, i);
  };

  /** The ring and the sparks of a slam, beside the phase: the count does not wait for them to burn out. */
  const burst = (delay: number, reach: number): void => {
    const fx = aside(ctx?.speed ?? 1, loops, delay);
    flash(fx, flashRing, 0);
    sparks?.burst(fx, 0, reach);
  };

  return {
    name: 'tieredBigWin',
    view,
    size: { width: 1060, height: 520 },
    veil: o.veil ?? true,
    ...(o.hold !== undefined ? { hold: o.hold } : {}),

    show(context) {
      ctx = context;
      dress(opening);
      tell(opening);
      const tl = tweens.timeline({ paused: true });
      if (back) tl.fromTo(back, { alpha: 0 }, { alpha: 1, duration: 0.25, ease: 'none' }, 0);
      tl.fromTo(light, { alpha: 0 }, { alpha: 1, duration: 0.3, ease: 'none' }, 0);
      tl.fromTo(light.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.55, ease: 'back.out(1.5)' }, 0);
      slam(tl, titleHolder, 0.06, 2.6, 0.36, true);
      burst(0.24, 520);
      rise(tl, amountHolder, 0.2, 60);
      // Idle motion, apart from the phases: the rays turn, the halo breathes. Killed in `dispose`.
      if (rays) loops.push(tweens.to(rays, { rotation: Math.PI * 2, duration: 28, ease: 'none', repeat: -1 }));
      loops.push(tweens.to(halo.scale, { x: 1.07, y: 1.07, duration: 1.2, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
      return tl;
    },

    run() {
      const tl = tweens.timeline({ paused: true });
      const end = climb(tl, plan, 0, write, (i, at) => {
        tl.call(
          () => {
            dress(i);
            tell(i);
            burst(0.14, 520 + 70 * i);
          },
          [],
          at,
        );
        slam(tl, titleHolder, at, 2.1, 0.32);
        punch(tl, amountHolder, at + 0.1);
        tl.to(light.scale, { x: 1 + 0.08 * i, y: 1 + 0.08 * i, duration: 0.45, ease: 'back.out(2.5)' }, at);
      });
      // The count lands: one last swell of the amount.
      punch(tl, amountHolder, end, 1.2, 0.36);
      return tl;
    },

    settle(context) {
      // The end state, whether the count played or was skipped: the final tier (told once), the exact amount.
      if (shown !== plan.top) {
        dress(plan.top);
        tell(plan.top);
      }
      write(o.amount);
      titleHolder.alpha = 1;
      titleHolder.scale.set(1);
      amountHolder.alpha = 1;
      amountHolder.scale.set(1);
      const heat = Math.max(0, plan.top);
      light.scale.set(1 + 0.08 * heat);
      o.onCounted?.(o.amount);
      context.cue('counted', o.amount);
    },

    hide() {
      const tl = tweens.timeline({ paused: true });
      tl.to(view.scale, { x: 1.1, y: 1.1, duration: 0.28, ease: 'power2.in' }, 0);
      tl.to(view, { alpha: 0, duration: 0.28, ease: 'power1.in' }, 0);
      return tl;
    },

    dispose() {
      for (const loop of loops.splice(0)) loop.kill();
      ctx = null;
      if (!view.destroyed) view.destroy({ children: true });
    },
  };
}
