// The neon win: a sign that flickers on. A glowing tube frame, marquee bulbs chasing around it,
// the tier's name in tube lettering and the amount in digits under it: the slot-hall look.
//
//   await stage.announce(neonWin({ amount: win, x: win / bet, format: hud.format }));
//
//   o o o o o o o o o o o      bulbs chasing around the frame
//   ╭───────────────────╮      the tube frame, glowing in the tier's colour
//   │     MEGA WIN      │      (y −70)
//   │     1,250.00      │      (y +78)
//   ╰───────────────────╯
//
// THE CHOREOGRAPHY
//
//   show    the sign stutters on like a tube catching, the bulbs come on one after another
//   run     the amount counts through the tiers; at each threshold the sign blinks out, comes back
//           in the next tier's colour with its name, and the bulbs flash together    → onTier
//   settle  the exact amount, the final tier                                         → onCounted
//   hide    it stutters off
//
// The glow is drawn (blurred pixi-silk strokes and the type's own soft shadow), not filtered.

import { Container } from 'pixi.js';
import { tweens, type Playback, type Timeline } from '../../motion/clock';
import { SilkGraphics } from 'pixi-silk';
import { SilkText } from 'pixi-silk/text';
import { DEFAULT_WIN_TIERS } from '../announcer';
import { tierPlan } from '../announce-tiers';
import type { AnnounceContext, Announcement } from '../announce-stage';
import type { WinPresetOptions } from './big-win';
import { climb, punch, shade } from './parts';
import { announcerTheme, tierLook, type ResolvedTheme } from './theme';
import { say, sayDefault, upper } from '../../i18n';

export interface NeonWinOptions extends WinPresetOptions {
  /** The marquee bulbs around the frame. Default true. */
  bulbs?: boolean;
}

const W = 920;
const H = 430;
const R = 0;

/** Tube lettering: a pale core, the colour as a soft glow around it. */
function tube(theme: ResolvedTheme, size: number, color: number, maxWidth: number, tabular = false): SilkText {
  return new SilkText({
    text: '',
    anchor: 0.5,
    fontFamily: theme.fontFamily,
    fontWeight: theme.fontWeight,
    fontSize: size,
    fill: 0xffffff,
    letterSpacing: size * 0.03,
    tabularNumbers: tabular,
    outline: { width: size * 0.035, color },
    shadow: { color, alpha: 0.95, blur: size * 0.15, offsetY: 0 },
    maxWidth,
    shrinkToFit: true,
    ellipsis: null,
  });
}

/** The frame as three strokes of the same rounded box: a wide soft bloom, the coloured tube, a white-hot core. */
function drawFrame(g: SilkGraphics, color: number, theme: ResolvedTheme): void {
  g.clear();
  g.roundRect(-W / 2, -H / 2, W, H, R).stroke({ color, width: 34, alpha: 0.5, blur: 30, blend: theme.light });
  g.roundRect(-W / 2, -H / 2, W, H, R).stroke({ color, width: 13, alpha: 0.95, blur: 3, blend: theme.light });
  g.roundRect(-W / 2, -H / 2, W, H, R).stroke({ color: 0xffffff, width: 4, alpha: 0.9 });
}

/** Points around a box `gap` outside the frame, about `spacing` apart, starting at the top-left. */
function around(gap: number, spacing: number): Array<[number, number]> {
  const w = W + gap * 2;
  const h = H + gap * 2;
  const nx = Math.max(2, Math.round(w / spacing));
  const ny = Math.max(2, Math.round(h / spacing));
  const points: Array<[number, number]> = [];
  for (let i = 0; i < nx; i++) points.push([-w / 2 + (w * i) / nx, -h / 2]);
  for (let i = 0; i < ny; i++) points.push([w / 2, -h / 2 + (h * i) / ny]);
  for (let i = 0; i < nx; i++) points.push([w / 2 - (w * i) / nx, h / 2]);
  for (let i = 0; i < ny; i++) points.push([-w / 2, h / 2 - (h * i) / ny]);
  return points;
}

/** The neon win: a sign with a tube frame and marquee bulbs. Default theme `neon`, default veil on. */
export function neonWin(o: NeonWinOptions): Announcement {
  const theme = announcerTheme(o.theme, 'neon');
  const tiers = o.tiers ?? DEFAULT_WIN_TIERS;
  const plan = tierPlan(o.amount, o.x, tiers, { tierSeconds: o.tierSeconds ?? 1.3, accelerate: o.accelerate ?? 0.9 });
  const opening = Math.min(plan.top, 0);
  const first = tierLook(theme, opening);

  const view = new Container({ label: 'neon-win' });
  const back = shade(theme.shade, 640, 360, 0.82);
  // Everything that is "the sign" flickers together.
  const sign = new Container({ label: 'sign' });
  const frame = new SilkGraphics();
  drawFrame(frame, first.glow, theme);
  const title = tube(theme, 124, first.glow, W - 120);
  title.y = -70;
  const amountHolder = new Container({ label: 'amount' });
  amountHolder.y = 78;
  const amount = tube(theme, 96, first.accent, W - 140, true);
  amount.text = o.format(0);
  amountHolder.addChild(amount);
  sign.addChild(frame, title, amountHolder);
  const bulbs: SilkGraphics[] = [];
  const bulbLayer = new Container({ label: 'bulbs' });
  if (o.bulbs !== false) {
    for (const [x, y] of around(40, 62)) {
      const b = new SilkGraphics();
      b.circle(0, 0, 16).fill({ color: first.accent, alpha: 0.55, blur: 12, blend: theme.light });
      b.circle(0, 0, 8).fill({ color: 0xffffff, alpha: 0.95 });
      b.position.set(x, y);
      bulbs.push(b);
      bulbLayer.addChild(b);
    }
  }
  view.addChild(back, bulbLayer, sign);

  const loops: Playback[] = [];
  let ctx: AnnounceContext | null = null;
  let shown = -2;
  const write = (value: number): void => {
    amount.text = o.format(value);
  };
  const dress = (i: number): void => {
    if (i === shown) return;
    shown = i;
    const look = tierLook(theme, i);
    drawFrame(frame, look.glow, theme);
    title.text = upper(sayDefault((i >= 0 ? tiers[i]?.title : undefined) ?? o.plainTitle ?? say('win_uc')));
    title.outline = { width: 124 * 0.035, color: look.glow };
    title.shadow = { color: look.glow, alpha: 0.95, blur: 124 * 0.15, offsetY: 0 };
    amount.outline = { width: 96 * 0.035, color: look.accent };
    amount.shadow = { color: look.accent, alpha: 0.95, blur: 96 * 0.15, offsetY: 0 };
    for (const b of bulbs) b.tint = look.accent;
  };
  const tell = (i: number): void => {
    const tier = i >= 0 ? tiers[i] : undefined;
    if (!tier) return;
    ctx?.tier(i, tier.title);
    o.onTier?.(tier, i);
  };
  /** A tube catching: a few uneven blinks that end lit (or dark). */
  const flicker = (tl: Timeline, at: number, lit: boolean, eager = false): void => {
    const steps = lit ? [0, 0.85, 0.15, 1, 0.45, 1] : [1, 0.35, 0.9, 0.1, 0.5, 0];
    steps.forEach((alpha, k) => {
      if (k === 0) tl.set(sign, { alpha, immediateRender: eager }, at);
      else tl.to(sign, { alpha, duration: 0.055, ease: 'steps(1)' }, at + (k - 1) * 0.075 + 0.02);
    });
  };

  return {
    name: 'neonWin',
    view,
    size: { width: W + 140, height: H + 140 },
    veil: o.veil ?? true,
    ...(o.hold !== undefined ? { hold: o.hold } : {}),

    show(context) {
      ctx = context;
      dress(opening);
      tell(opening);
      const tl = tweens.timeline({ paused: true });
      tl.fromTo(back, { alpha: 0 }, { alpha: 1, duration: 0.2, ease: 'none' }, 0);
      flicker(tl, 0.05, true, true);
      // The bulbs come on around the frame, then chase for as long as the sign is up.
      bulbs.forEach((b, i) => tl.fromTo(b, { alpha: 0 }, { alpha: 1, duration: 0.08, ease: 'none' }, 0.1 + (i / Math.max(1, bulbs.length)) * 0.45));
      if (bulbs.length) loops.push(tweens.to(bulbs.map((b) => b.scale), { x: 0.55, y: 0.55, duration: 0.28, ease: 'sine.inOut', yoyo: true, repeat: -1, stagger: { each: 0.07, repeat: -1, yoyo: true } }));
      return tl;
    },

    run() {
      const tl = tweens.timeline({ paused: true });
      const end = climb(tl, plan, 0, write, (i, at) => {
        // Out, re-dressed in the dark, back on in the new colour.
        tl.set(sign, { alpha: 0.08 }, at);
        tl.call(
          () => {
            dress(i);
            tell(i);
          },
          [],
          at + 0.04,
        );
        flicker(tl, at + 0.06, true);
        for (const b of bulbs) {
          tl.fromTo(b, { alpha: 1 }, { alpha: 0.2, duration: 0.07, ease: 'none', immediateRender: false, yoyo: true, repeat: 3 }, at);
        }
        punch(tl, amountHolder, at + 0.2, 1.14, 0.3);
      });
      punch(tl, amountHolder, end, 1.16, 0.34);
      return tl;
    },

    settle(context) {
      if (shown !== plan.top) {
        dress(plan.top);
        tell(plan.top);
      }
      write(o.amount);
      sign.alpha = 1;
      amountHolder.scale.set(1);
      for (const b of bulbs) b.alpha = 1;
      o.onCounted?.(o.amount);
      context.cue('counted', o.amount);
    },

    hide() {
      const tl = tweens.timeline({ paused: true });
      flicker(tl, 0, false);
      tl.to([bulbLayer, back], { alpha: 0, duration: 0.3, ease: 'none' }, 0.1);
      return tl;
    },

    dispose() {
      for (const loop of loops.splice(0)) loop.kill();
      ctx = null;
      if (!view.destroyed) view.destroy({ children: true });
    },
  };
}
