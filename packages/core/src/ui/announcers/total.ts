// The total win: the summary at the end of a feature. "TOTAL WIN", the amount counted up quickly,
// a line about where it came from, and (when the stage waits for a tap) the prompt to go on.
//
//   await stage.announce(totalWin({ amount: total, format: hud.format, note: 'in 12 free spins' }), { hold: 'tap' });
//
//   TOTAL WIN            the caption                                        (y −150)
//   ───────────
//   12,500.00            the amount, large                                  (y −20)
//   in 12 free spins     the note, and `rows` under it when there are any   (y +92 …)
//   TAP TO CONTINUE      only when the hold waits for a tap                 (below)
//
// THE CHOREOGRAPHY
//
//   show    the light opens, the caption drops in, the hairline draws out, the amount rises
//   run     the amount counts up (1.4 s whatever its size); the rows arrive one by one under it
//   settle  the exact amount, everything in place; the prompt starts to pulse      → onCounted
//   hide    it sinks a little and fades

import { Container } from 'pixi.js';
import { tweens, type Playback } from '../../motion/clock';
import { SilkGraphics } from 'pixi-silk';
import type { AnnounceHold, Announcement } from '../announce-stage';
import type { VeilOptions } from '../announce-veil';
import { drawHalo, punch, rise, rule, shade, type } from './parts';
import { announcerTheme, type ThemeInput } from './theme';
import { say, upper } from '../../i18n';

export interface TotalWinOptions {
  /** The total. */
  amount: number;
  /** Formats the amount (the HUD's currency formatter). */
  format: (amount: number) => string;
  /** The caption. Default `Total win`. */
  title?: string;
  /** A line under the amount: "in 12 free spins". */
  note?: string;
  /** A short breakdown under the note: label on the left, value on the right. */
  rows?: ReadonlyArray<{ label: string; value: string }>;
  /** The line shown while the stage waits for a tap. Default `Tap to continue`. */
  prompt?: string;
  /** Seconds the count takes. Default 1.4. */
  seconds?: number;
  theme?: ThemeInput;
  /** Default 2.4 s. `'tap'` waits for the player. */
  hold?: AnnounceHold;
  /** Default true. */
  veil?: boolean | VeilOptions;
  onCounted?: (amount: number) => void;
}

/** The feature-end summary. */
export function totalWin(o: TotalWinOptions): Announcement {
  const theme = announcerTheme(o.theme, 'gold');
  const rows = o.rows ?? [];
  const view = new Container({ label: 'total-win' });
  const back = shade(theme.shade, 680, 420);
  const halo = drawHalo(new SilkGraphics(), theme.glow, 420, 200, theme, 0.38);
  halo.y = -20;
  const caption = type(upper(o.title ?? say('announce.totalWin')), theme, { size: 62, colors: theme.title, letterSpacing: 10, maxWidth: 940 });
  caption.y = -150;
  const line = rule(theme.accent, 520);
  line.y = -100;
  const amountHolder = new Container({ label: 'amount' });
  amountHolder.y = -14;
  const amount = type(o.format(0), theme, { size: 128, colors: theme.amount, maxWidth: 960, tabular: true });
  amountHolder.addChild(amount);
  view.addChild(back, halo, caption, line, amountHolder);

  // Under the amount, top to bottom: the note, the rows, the prompt.
  let y = 84;
  const note = o.note ? type(o.note, theme, { size: 40, colors: [0xffffff], weight: 700, outline: 0.07, maxWidth: 900 }) : null;
  if (note) {
    note.y = y;
    view.addChild(note);
    y += 58;
  }
  const lines: Container[] = [];
  for (const row of rows) {
    const holder = new Container({ label: 'row' });
    const label = type(row.label, theme, { size: 34, colors: [0xffffff], weight: 600, outline: 0.07, maxWidth: 420 });
    const value = type(row.value, theme, { size: 34, colors: theme.amount, weight: 800, outline: 0.07, maxWidth: 320, tabular: true });
    label.anchor.set(0, 0.5);
    label.x = -330;
    value.anchor.set(1, 0.5);
    value.x = 330;
    holder.addChild(label, value);
    holder.y = y;
    y += 46;
    lines.push(holder);
    view.addChild(holder);
  }
  const prompt = type(upper(o.prompt ?? say('intro_tap')), theme, { size: 34, colors: [0xffffff], weight: 800, letterSpacing: 6, outline: 0.07, maxWidth: 900 });
  prompt.y = y + 34;
  prompt.visible = false;
  view.addChild(prompt);

  const loops: Playback[] = [];
  const write = (value: number): void => {
    amount.text = o.format(value);
  };

  return {
    name: 'totalWin',
    view,
    size: { width: 1020, height: Math.max(520, (y + 90) * 2) },
    veil: o.veil ?? true,
    hold: o.hold ?? 2.4,

    show() {
      const tl = tweens.timeline({ paused: true });
      tl.fromTo(back, { alpha: 0 }, { alpha: 1, duration: 0.25, ease: 'none' }, 0);
      tl.fromTo(halo, { alpha: 0 }, { alpha: 1, duration: 0.4, ease: 'none' }, 0);
      rise(tl, caption, 0.05, -40, 0.4);
      tl.fromTo(line.scale, { x: 0 }, { x: 1, duration: 0.45, ease: 'power3.out' }, 0.15);
      rise(tl, amountHolder, 0.2, 50, 0.4);
      if (note) rise(tl, note, 0.32, 24, 0.35);
      for (const row of lines) row.alpha = 0;
      loops.push(tweens.to(halo.scale, { x: 1.08, y: 1.08, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
      return tl;
    },

    run() {
      const tl = tweens.timeline({ paused: true });
      const state = { value: 0 };
      const seconds = o.seconds ?? 1.4;
      tl.to(state, { value: o.amount, duration: seconds, ease: 'power2.out', onUpdate: () => write(state.value) }, 0);
      lines.forEach((row, i) => {
        const at = 0.15 + i * 0.16;
        const rest = row.y;
        tl.fromTo(row, { alpha: 0, y: rest + 18 }, { alpha: 1, y: rest, duration: 0.3, ease: 'power3.out', immediateRender: false }, at);
      });
      punch(tl, amountHolder, seconds, 1.14, 0.36);
      return tl;
    },

    settle(context) {
      write(o.amount);
      amountHolder.scale.set(1);
      for (const row of lines) row.alpha = 1;
      if (context.waitsForTap) {
        prompt.visible = true;
        prompt.alpha = 1;
        loops.push(tweens.to(prompt, { alpha: 0.35, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
      }
      o.onCounted?.(o.amount);
      context.cue('counted', o.amount);
    },

    hide() {
      const tl = tweens.timeline({ paused: true });
      tl.to(view, { alpha: 0, y: view.y + 30, duration: 0.3, ease: 'power2.in' }, 0);
      return tl;
    },

    dispose() {
      for (const loop of loops.splice(0)) loop.kill();
      if (!view.destroyed) view.destroy({ children: true });
    },
  };
}
