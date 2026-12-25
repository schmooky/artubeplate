// The announcers the kit ships, by name: every one returns an `Announcement` for the stage.
//
//   stage.announce(tieredBigWin({ amount, x, format }))        // or minimalWin / neonWin
//   stage.announce(totalWin({ amount, format }), { hold: 'tap' })
//   stage.announce(featureTrigger({ count: 12 }))
//   stage.toast(retrigger({ spins: 5 }))
//
// `ANNOUNCERS` lists them with one line each and a ready-made sample, so a gallery page can show
// every one without knowing their options.

import type { Announcement } from '../announce-stage';
import { banner, featureTrigger, lastSpin, maxWin, multiplierUp, retrigger, toast } from './banners';
import { tieredBigWin } from './big-win';
import { minimalWin } from './minimal';
import { neonWin } from './neon';
import { totalWin } from './total';

export * from './theme';
/** The drawing and motion pieces the presets are made of, for a preset of your own: `announcerParts.slam(tl, title, 0)`. */
export * as announcerParts from './parts';
export * from './big-win';
export * from './minimal';
export * from './neon';
export * from './total';
export * from './banners';

export interface AnnouncerEntry {
  /** One line for a gallery. */
  readonly description: string;
  /** `announce` stops the round until it is gone; `toast` plays over it. */
  readonly lane: 'announce' | 'toast';
  /** A sample with made-up numbers, formatted by `format`. */
  sample(format: (amount: number) => string): Announcement;
}

function build() {
  return {
    tieredBigWin: { lane: 'announce', description: 'BIG → MEGA → EPIC: rays, a title that slams in per tier, an accelerating count.', sample: (format) => tieredBigWin({ amount: 1250, x: 250, format }) },
    minimalWin: { lane: 'announce', description: 'A small caption, a hairline, a large amount: typography only.', sample: (format) => minimalWin({ amount: 420, x: 84, format }) },
    neonWin: { lane: 'announce', description: 'A neon sign that flickers on: tube frame, chasing bulbs, tube lettering.', sample: (format) => neonWin({ amount: 1250, x: 250, format }) },
    totalWin: { lane: 'announce', description: 'The feature-end summary: caption, counted amount, a note and rows, a tap prompt.', sample: (format) => totalWin({ amount: 3180, format, note: 'in 12 free spins' }) },
    featureTrigger: { lane: 'announce', description: 'The feature is won: its name slams in with the spin count under it.', sample: () => featureTrigger({ count: 12 }) },
    maxWin: { lane: 'announce', description: 'The win cap: stamped down hard, the screen shudders.', sample: () => maxWin({ cap: '5,000×' }) },
    banner: { lane: 'announce', description: 'Any two lines with the same entrances.', sample: () => banner({ title: 'Bonus round', sub: 'Pick a chest' }) },
    retrigger: { lane: 'toast', description: 'More spins mid-feature: "+5 SPINS" in the upper third, the game goes on.', sample: () => retrigger({ spins: 5 }) },
    multiplierUp: { lane: 'toast', description: 'The multiplier rolls up to its new value and punches.', sample: () => multiplierUp({ from: 2, to: 5 }) },
    lastSpin: { lane: 'toast', description: "The feature's last spin is next.", sample: () => lastSpin() },
    toast: { lane: 'toast', description: 'One small line on a dark strip.', sample: () => toast({ text: 'Autoplay stopped' }) },
  } satisfies Record<string, AnnouncerEntry>;
}

/** Every announcer preset by name, for a gallery. */
export const ANNOUNCERS = /* @__PURE__ */ build();

export type AnnouncerName = keyof typeof ANNOUNCERS;
