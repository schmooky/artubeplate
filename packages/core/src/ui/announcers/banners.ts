// The short announcers: everything a round says that is not a win count.
//
//   featureTrigger({ title: 'Free spins', count: 12 })   "FREE SPINS" slams in, "12" punches in under it
//   retrigger({ spins: 5 })                              "+5 SPINS", a toast: it does not stop the game
//   multiplierUp({ to: 5, from: 3 })                     "×3" rolls up to "×5" with a ring
//   maxWin({ amount, format })                           "MAX WIN" stamped down hard, the screen's biggest moment
//   lastSpin()                                           "LAST SPIN", a toast
//   banner({ title, sub })                               any two lines, with the same entrance options
//   toast({ text })                                      one small line in a pill, anywhere on screen
//
// Blocking ones go through `stage.announce()`; the toasts through `stage.toast()`, which neither
// waits for the main announcement nor dims the game:
//
//   await stage.announce(featureTrigger({ title: 'Free spins', count: 12 }));
//   stage.toast(retrigger({ spins: 5 }));
//
// Each is one `banner()` with its own words, sizes, entrance and place on screen.

import { Container } from 'pixi.js';
import { tweens, type Playback } from '../../motion/clock';
import { SilkGraphics } from 'pixi-silk';
import type { AnnounceHold, Announcement } from '../announce-stage';
import type { VeilOptions } from '../announce-veil';
import { Sparks, aside, drawHalo, drawRays, flash, punch, ring, rise, shade, slam, type } from './parts';
import { announcerTheme, type ThemeInput } from './theme';
import { say, upper } from '../../i18n';

export interface BannerOptions {
  /** The big line. */
  title: string;
  /** A second line under it (smaller), or over it with `subAbove`. */
  sub?: string;
  subAbove?: boolean;
  /** How it arrives: `slam` (from big, with a flash), `rise`, `drop`, `stamp` (slam with a shake and sparks), `pop`. Default `slam`. */
  enter?: 'slam' | 'rise' | 'drop' | 'stamp' | 'pop';
  /** The title's size in design units. Default 132. */
  size?: number;
  /** The sub line's size. Default 0.5 × `size`. */
  subSize?: number;
  /** Light behind it: a halo, a halo with rays, or nothing. Default `halo`. */
  light?: 'none' | 'halo' | 'rays';
  /** The soft dark patch behind. Default true. */
  shade?: boolean;
  /** Sparks on arrival. Default: only for `stamp`. */
  sparks?: boolean;
  theme?: ThemeInput;
  /** Seconds it stays. Default 1.2. */
  hold?: AnnounceHold;
  /** Default: none (the stage's own). */
  veil?: boolean | VeilOptions;
  /** Where it goes, as fractions of the viewport. Default the middle. */
  at?: { x: number; y: number };
  name?: string;
}

/** Two lines of type with an entrance: the base of every short announcer. */
export function banner(o: BannerOptions): Announcement {
  const theme = announcerTheme(o.theme, 'gold');
  const size = o.size ?? 132;
  const subSize = o.subSize ?? size * 0.5;
  const enter = o.enter ?? 'slam';
  const lightKind = o.light ?? 'halo';
  const view = new Container({ label: o.name ?? 'banner' });
  const width = Math.min(1040, Math.max(520, size * 7.4));
  const back = o.shade === false ? null : shade(theme.shade, width * 0.62, size * 2.1);
  const light = new Container({ label: 'light' });
  const rays = lightKind === 'rays' ? drawRays(new SilkGraphics(), theme.glow, width * 0.6, theme) : null;
  if (rays) light.addChild(rays);
  if (lightKind !== 'none') light.addChild(drawHalo(new SilkGraphics(), theme.glow, width * 0.4, size * 1.3, theme, 0.42));
  const flashRing = ring(theme.accent, size, theme, Math.max(6, size * 0.07));
  // Both lines sit in one block centred on the origin.
  const gap = o.sub ? subSize * 0.62 + size * 0.1 : 0;
  const titleHolder = new Container({ label: 'title' });
  titleHolder.addChild(type(upper(o.title), theme, { size, colors: theme.title, maxWidth: width, letterSpacing: size * 0.03 }));
  const subHolder = o.sub ? new Container({ label: 'sub' }) : null;
  subHolder?.addChild(type(upper(o.sub!), theme, { size: subSize, colors: theme.amount, maxWidth: width, letterSpacing: subSize * 0.05, tabular: true }));
  const sign = o.subAbove ? -1 : 1;
  titleHolder.y = o.sub ? -sign * gap : 0;
  if (subHolder) subHolder.y = sign * (size * 0.5 + gap * 0.2);
  const sparks = (o.sparks ?? enter === 'stamp') ? new Sparks(14, theme.accent, theme, size * 0.13) : null;
  // The block the entrance moves; the light stays put behind it.
  const block = new Container({ label: 'block' });
  block.addChild(titleHolder);
  if (subHolder) block.addChild(subHolder);
  if (back) view.addChild(back);
  view.addChild(light, flashRing, block);
  if (sparks) view.addChild(sparks);
  const loops: Playback[] = [];

  return {
    name: o.name ?? 'banner',
    view,
    size: { width: width + 60, height: size * 2 + (o.sub ? subSize * 1.4 : 0) },
    hold: o.hold ?? 1.2,
    ...(o.veil !== undefined ? { veil: o.veil } : {}),
    ...(o.at ? { at: o.at } : {}),

    show(context) {
      const tl = tweens.timeline({ paused: true });
      // The ring and the sparks play beside the entrance: the hold does not wait for them to burn out.
      const burst = (delay: number, reach: number, ringTo = 2.6): void => {
        const fx = aside(context.speed, loops, delay);
        flash(fx, flashRing, 0, 0.4, ringTo);
        sparks?.burst(fx, 0, reach);
      };
      if (back) tl.fromTo(back, { alpha: 0 }, { alpha: 1, duration: 0.2, ease: 'none' }, 0);
      tl.fromTo(light, { alpha: 0 }, { alpha: 1, duration: 0.3, ease: 'none' }, 0);
      tl.fromTo(light.scale, { x: 0.4, y: 0.4 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(1.5)' }, 0);
      if (enter === 'slam' || enter === 'stamp') {
        slam(tl, titleHolder, 0.04, enter === 'stamp' ? 3.4 : 2.4, enter === 'stamp' ? 0.26 : 0.34, true);
        const hit = enter === 'stamp' ? 0.2 : 0.22;
        burst(hit, width * 0.55, enter === 'stamp' ? 4 : 2.6);
        if (enter === 'stamp') {
          // The stamp lands: the whole announcer shudders for a moment.
          tl.fromTo(view, { x: 0, y: 0 }, { x: 10, y: -8, duration: 0.04, ease: 'none', yoyo: true, repeat: 5, immediateRender: false }, hit);
          tl.set(view, { x: 0, y: 0 }, hit + 0.26);
        }
        if (subHolder) {
          tl.fromTo(subHolder, { alpha: 0 }, { alpha: 1, duration: 0.12, ease: 'none' }, hit + 0.06);
          tl.fromTo(subHolder.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.34, ease: 'back.out(3)' }, hit + 0.06);
        }
      } else if (enter === 'pop') {
        tl.fromTo(block, { alpha: 0 }, { alpha: 1, duration: 0.14, ease: 'none' }, 0);
        tl.fromTo(block.scale, { x: 0.5, y: 0.5 }, { x: 1, y: 1, duration: 0.38, ease: 'back.out(2.4)' }, 0);
        if (sparks) burst(0.1, width * 0.5);
      } else {
        rise(tl, block, 0, enter === 'rise' ? 70 : -70, 0.4);
        if (sparks) burst(0.2, width * 0.5);
      }
      if (rays) loops.push(tweens.to(rays, { rotation: Math.PI * 2, duration: 24, ease: 'none', repeat: -1 }));
      return tl;
    },

    settle() {
      block.alpha = 1;
      block.scale.set(1);
      titleHolder.alpha = 1;
      titleHolder.scale.set(1);
      if (subHolder) {
        subHolder.alpha = 1;
        subHolder.scale.set(1);
      }
      view.position.set(0, 0);
    },

    hide() {
      const tl = tweens.timeline({ paused: true });
      tl.to(view, { alpha: 0, duration: 0.24, ease: 'power1.in' }, 0);
      tl.to(block.scale, { x: 0.86, y: 0.86, duration: 0.24, ease: 'power2.in' }, 0);
      return tl;
    },

    dispose() {
      for (const loop of loops.splice(0)) loop.kill();
      if (!view.destroyed) view.destroy({ children: true });
    },
  };
}

type Shared = Pick<BannerOptions, 'theme' | 'hold' | 'veil' | 'at' | 'enter'>;

export interface FeatureTriggerOptions extends Shared {
  /** The feature's name. Default `Free spins`. */
  title?: string;
  /** How many spins (or picks, or anything): shown big under the name. */
  count?: number | string;
  /** What comes before the count. Default nothing ("12"); `×` gives "×12". */
  prefix?: string;
}

/** The feature is won: "FREE SPINS" slams in with its count under it, rays behind. Blocking; veil on by default. */
export function featureTrigger(o: FeatureTriggerOptions = {}): Announcement {
  return banner({
    name: 'featureTrigger',
    title: o.title ?? say('name.freeSpins'),
    ...(o.count !== undefined ? { sub: `${o.prefix ?? ''}${o.count}`, subSize: 150 } : {}),
    size: 124,
    light: 'rays',
    sparks: true,
    enter: o.enter ?? 'slam',
    hold: o.hold ?? 1.5,
    veil: o.veil ?? true,
    ...(o.theme ? { theme: o.theme } : {}),
    ...(o.at ? { at: o.at } : {}),
  });
}

export interface RetriggerOptions extends Shared {
  /** The spins added. */
  spins: number;
  /** What they are called. Default `spins` ("+5 SPINS"). */
  unit?: string;
  /** A line over it. Default `Retrigger`. `''` for none. */
  title?: string;
}

/** More spins won mid-feature: "+5 SPINS" in the upper third. Made for `stage.toast()`: short, no veil. */
export function retrigger(o: RetriggerOptions): Announcement {
  const over = o.title ?? say('announce.retrigger');
  return banner({
    name: 'retrigger',
    title: `+${o.spins} ${o.unit ?? 'spins'}`,
    ...(over ? { sub: over, subAbove: true, subSize: 44 } : {}),
    size: 96,
    enter: o.enter ?? 'pop',
    sparks: true,
    hold: o.hold ?? 0.9,
    at: o.at ?? { x: 0.5, y: 0.3 },
    ...(o.veil !== undefined ? { veil: o.veil } : {}),
    ...(o.theme ? { theme: o.theme } : {}),
  });
}

/** The feature's last spin is next: "LAST SPIN", a toast in the upper third. */
export function lastSpin(o: Shared & { title?: string } = {}): Announcement {
  return banner({
    name: 'lastSpin',
    title: o.title ?? say('announce.lastSpin'),
    size: 88,
    enter: o.enter ?? 'drop',
    light: 'none',
    hold: o.hold ?? 0.9,
    at: o.at ?? { x: 0.5, y: 0.3 },
    ...(o.veil !== undefined ? { veil: o.veil } : {}),
    ...(o.theme ? { theme: o.theme } : {}),
  });
}

export interface MaxWinOptions extends Shared {
  /** Default `Max win`. */
  title?: string;
  /** The amount, shown under the title when given (with `format`), or the cap as text ("5,000×"). */
  amount?: number;
  format?: (amount: number) => string;
  cap?: string;
}

/** The win cap is reached: "MAX WIN" stamped down, the screen shudders, sparks fly. Blocking; veil on; holds 2.4 s. */
export function maxWin(o: MaxWinOptions = {}): Announcement {
  const sub = o.amount !== undefined ? (o.format ? o.format(o.amount) : o.amount.toFixed(2)) : o.cap;
  return banner({
    name: 'maxWin',
    title: o.title ?? say('rules.maxWin'),
    ...(sub ? { sub, subSize: 92 } : {}),
    size: 164,
    enter: o.enter ?? 'stamp',
    light: 'rays',
    sparks: true,
    hold: o.hold ?? 2.4,
    veil: o.veil ?? true,
    ...(o.theme ? { theme: o.theme } : {}),
    ...(o.at ? { at: o.at } : {}),
  });
}

export interface MultiplierUpOptions extends Pick<BannerOptions, 'theme' | 'hold' | 'veil' | 'at'> {
  /** The new multiplier. */
  to: number;
  /** The one before: the number rolls up from it. Default: it just pops in. */
  from?: number;
  /** A line over it. Default `Multiplier`. `''` for none. */
  title?: string;
  /** Default `×`. */
  prefix?: string;
}

/** The multiplier grows: "×3" rolls up to "×5" and punches, a ring opens behind it. A toast by default (upper third, no veil). */
export function multiplierUp(o: MultiplierUpOptions): Announcement {
  const theme = announcerTheme(o.theme, 'gold');
  const prefix = o.prefix ?? '×';
  const from = o.from ?? o.to;
  const view = new Container({ label: 'multiplier-up' });
  const back = shade(theme.shade, 330, 250);
  const halo = drawHalo(new SilkGraphics(), theme.glow, 230, 170, theme, 0.45);
  const flashRing = ring(theme.accent, 120, theme, 9);
  const caption = o.title === '' ? null : type(upper(o.title ?? say('announce.multiplier')), theme, { size: 40, colors: [0xffffff], weight: 800, letterSpacing: 8, outline: 0.07, maxWidth: 560 });
  if (caption) caption.y = -118;
  const numberHolder = new Container({ label: 'number' });
  const number = type(`${prefix}${from}`, theme, { size: 190, colors: theme.title, maxWidth: 560, tabular: true });
  numberHolder.addChild(number);
  numberHolder.y = caption ? 12 : 0;
  flashRing.y = numberHolder.y;
  view.addChild(back, halo, flashRing);
  if (caption) view.addChild(caption);
  view.addChild(numberHolder);
  const write = (value: number): void => {
    number.text = `${prefix}${Math.round(value)}`;
  };

  return {
    name: 'multiplierUp',
    view,
    size: { width: 640, height: 420 },
    hold: o.hold ?? 0.8,
    at: o.at ?? { x: 0.5, y: 0.32 },
    ...(o.veil !== undefined ? { veil: o.veil } : {}),

    show() {
      const tl = tweens.timeline({ paused: true });
      tl.fromTo([back, halo], { alpha: 0 }, { alpha: 1, duration: 0.2, ease: 'none' }, 0);
      if (caption) rise(tl, caption, 0, -20, 0.3);
      tl.fromTo(numberHolder, { alpha: 0 }, { alpha: 1, duration: 0.12, ease: 'none' }, 0);
      tl.fromTo(numberHolder.scale, { x: 0.4, y: 0.4 }, { x: 1, y: 1, duration: 0.34, ease: 'back.out(2.6)' }, 0);
      return tl;
    },

    run() {
      const tl = tweens.timeline({ paused: true });
      if (from === o.to) return tl;
      // The number rolls up one step at a time, then lands with a punch and a ring.
      const state = { value: from };
      const seconds = Math.min(0.7, 0.14 * Math.abs(o.to - from) + 0.2);
      tl.to(state, { value: o.to, duration: seconds, ease: 'power1.in', onUpdate: () => write(state.value) }, 0.1);
      punch(tl, numberHolder, 0.1 + seconds, 1.32, 0.36);
      flash(tl, flashRing, 0.1 + seconds, 0.5, 2.8, 0.55);
      return tl;
    },

    settle() {
      write(o.to);
      numberHolder.alpha = 1;
      numberHolder.scale.set(1);
    },

    hide() {
      const tl = tweens.timeline({ paused: true });
      tl.to(view, { alpha: 0, y: view.y - 40, duration: 0.26, ease: 'power2.in' }, 0);
      return tl;
    },

    dispose() {
      if (!view.destroyed) view.destroy({ children: true });
    },
  };
}

export interface ToastOptions {
  /** The line. */
  text: string;
  /** Its size in design units. Default 44. */
  size?: number;
  /** The strip behind it: its colour and alpha, or `false` for none. Default near-black at 0.78. */
  pill?: { color?: number; alpha?: number } | false;
  /** Where it comes from. Default `rise` (from below). */
  enter?: 'rise' | 'drop' | 'pop';
  theme?: ThemeInput;
  /** Seconds it stays. Default 1.1. */
  hold?: AnnounceHold;
  /** Where it goes, as fractions of the viewport. Default the lower third (0.5, 0.72). */
  at?: { x: number; y: number };
}

/** One small line on a dark strip: "Autoplay stopped", "Bet raised", anything. For `stage.toast()`. */
export function toast(o: ToastOptions): Announcement {
  const theme = announcerTheme(o.theme, 'mono');
  const size = o.size ?? 44;
  const view = new Container({ label: 'toast' });
  const text = type(o.text, theme, { size, colors: [theme.title[0] ?? 0xffffff], weight: 800, outline: 0.06, maxWidth: 980, letterSpacing: size * 0.03 });
  // The strip is sized for the widest the line may get; the type shrinks to stay inside it.
  const width = Math.min(1040, Math.max(size * 5, o.text.length * size * 0.64 + size * 2));
  if (o.pill !== false) {
    const strip = new SilkGraphics();
    strip.rect(-width / 2, -size * 0.95, width, size * 1.9).fill({ color: o.pill?.color ?? 0x0b0d11, alpha: o.pill?.alpha ?? 0.78 });
    strip.rect(-width / 2, -size * 0.95, width, size * 1.9).stroke({ color: theme.accent, width: 2, alpha: 0.35 });
    view.addChild(strip);
  }
  view.addChild(text);
  const enter = o.enter ?? 'rise';

  return {
    name: 'toast',
    view,
    size: { width: width + 40, height: size * 2.4 },
    hold: o.hold ?? 1.1,
    at: o.at ?? { x: 0.5, y: 0.72 },

    show() {
      const tl = tweens.timeline({ paused: true });
      if (enter === 'pop') {
        tl.fromTo(view, { alpha: 0 }, { alpha: 1, duration: 0.12, ease: 'none' }, 0);
        tl.fromTo(view.scale, { x: 0.6, y: 0.6 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(2.2)' }, 0);
      } else rise(tl, view, 0, enter === 'rise' ? 40 : -40, 0.3);
      return tl;
    },

    settle() {
      view.alpha = 1;
      view.scale.set(1);
      view.y = 0;
    },

    hide() {
      return tweens.to(view, { alpha: 0, y: enter === 'drop' ? -30 : 30, duration: 0.22, ease: 'power2.in', paused: true });
    },

    dispose() {
      if (!view.destroyed) view.destroy({ children: true });
    },
  };
}
