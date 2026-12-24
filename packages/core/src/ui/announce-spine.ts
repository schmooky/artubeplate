// A Spine announcer: the animator's own file on the announcer stage. The animator makes the
// celebration in Spine; the game loads it and writes one line. Nothing here imports a Spine
// runtime: the skeleton is typed by the calls made on it, so pixi-marrow's `MarrowSpine` fits and
// a fake one tests it.
//
//   const spine = await loadSpine({ skeleton: 'big-win.skel', atlas: 'big-win.atlas' });
//   await stage.announce(spineAnnouncer({ spine, amount: { value: win, format } }), { veil: true });
//
// THE ANIMATOR'S CONTRACT (docs/ANNOUNCERS.md has the long form). Every name can be changed in
// the options; with these defaults the file works with no code beyond its path:
//
//   animations   `intro`  plays once, ends in the pose `loop` starts from (0.6 to 1.5 s)
//                `loop`   loops while the amount counts and the announcer holds (1 to 3 s, seamless)
//                `outro`  plays once and ends with nothing visible (0.3 to 0.8 s)
//                `loop` and `outro` are optional: without them the last frame holds and it fades.
//   slots        `amount` where the win amount goes, `title` where a title goes: an empty slot
//                on a bone, animated like any other (the text follows its bone, colour and alpha)
//   events       any name: the game maps them to sounds and bursts. `count` (when the count
//                should start) is honoured with `amount.startOn: 'count'`.
//   skins        optional, one per tier (`big`, `mega`, `epic`) when one file serves every tier
//   frame        authored centred on the origin for a 1920 × 1080 frame (`size` says otherwise)
//
// THE CHOREOGRAPHY
//
//   show    skin on, texts attached, `intro` plays                (Spine events → `events`, `onEvent`)
//   run     `loop` starts; the amount counts up inside the animation, through the tiers when
//           there are any: each tier switches skin / plays its own intro and loop, and tells the
//           stage (`onTier`)
//   settle  the exact amount, the final tier's loop
//   hold    the stage's (seconds, a tap, the game's promise)
//   hide    `outro` plays, or a fade when the file has none
//
// A skip lands on the final amount in the final loop at once. Turbo plays the animations faster
// (`1 / speed`). A missing optional animation, a missing slot or a `play()` that throws is
// survived with a warning: the announcement still shows, holds and leaves.

import { Container } from 'pixi.js';
import { tweens, type Timeline, type Tween } from '../motion/clock';
import type { SpinePlayOptions, SpineTrackLike } from '../spine/types';
import { label } from './components';
import { tierPlan } from './announce-tiers';
import type { AnnounceContext, AnnounceHold, AnnouncePhase, Announcement } from './announce-stage';
import type { VeilOptions } from './announce-veil';

/** A Spine event as the runtime reports it (pixi-marrow's shape). */
export interface SpineEventLike {
  readonly name: string;
  readonly int?: number;
  readonly float?: number;
  readonly string?: string;
  readonly volume?: number;
  readonly balance?: number;
  readonly time?: number;
}

/**
 * The skeleton calls a Spine announcer makes. Only `play` is required; the rest is used when it
 * is there (a runtime without `attach` gets its texts laid over the skeleton instead).
 */
export interface AnnouncerSpine {
  play(animation: string, options?: SpinePlayOptions): SpineTrackLike;
  stop?(options?: { track?: number; mix?: number }): void;
  /** The active skin (written to switch). */
  skin?: string | null;
  /** Put a display object into a slot: it follows the slot's bone, draw order, colour and alpha. */
  attach?(slot: string, object: Container, options?: { followAttachment?: boolean; followColor?: boolean }): void;
  detach?(object: Container): void;
  /** Make a display object follow a bone. */
  follow?(bone: string, object: Container): void;
  unfollow?(object: Container): void;
  on?(event: 'event', fn: (event: SpineEventLike) => void): unknown;
  off?(event: 'event', fn: (event: SpineEventLike) => void): unknown;
  /** The names the skeleton has: when present, options are checked against them. */
  readonly info?: {
    readonly animations?: ReadonlyArray<string | { readonly name: string }>;
    readonly slots?: readonly string[];
    readonly skins?: readonly string[];
  };
}

/** A text the announcer writes into: anything with a `text`. */
export type SpineText = Container & { text: string | number };

export interface SpineTextSlot {
  /** The slot the text goes into. Defaults `amount` / `title`. */
  slot?: string;
  /** A bone to follow instead of a slot. */
  bone?: string;
  /** Your own text object (a SilkText, a BitmapText) instead of the kit's label. It is not destroyed. */
  object?: SpineText;
  /** A scale for the text inside the skeleton. Default 1. */
  scale?: number;
}

export interface SpineAmount extends SpineTextSlot {
  /** The win. */
  value: number;
  /** The win in × bet: picks the tier when there are `tiers`. */
  x?: number;
  /** Formats the amount (the HUD's currency formatter). Default: two decimals. */
  format?: (amount: number) => string;
  /** When the count starts: with the `loop` (default), with the `intro`, or on a Spine event of this name. */
  startOn?: 'loop' | 'intro' | (string & {});
  /** Seconds the count takes without tiers. Default 1.6. With tiers each takes `tierSeconds`. */
  seconds?: number;
  /** The count reached the amount (or was skipped onto it). */
  onCounted?: (amount: number) => void;
}

export interface SpineTier {
  /** The smallest win (× bet) that reaches this tier. */
  at: number;
  /** For `onTier`, and the title text when there is a title slot. */
  title?: string;
  /** The skin of this tier. */
  skin?: string;
  /** Animations of this tier, instead of the announcer's own. `intro` plays when the count enters it. */
  intro?: string;
  loop?: string;
  outro?: string;
}

export interface SpineAnnouncerOptions {
  /** The skeleton, loaded by the game (`loadSpine`). */
  spine: Container & AnnouncerSpine;
  /** Plays once on the way in. Default `intro`. */
  intro?: string | null;
  /** Loops while it counts and holds. Default `loop`, when the file has one. */
  loop?: string | null;
  /** Plays once on the way out. Default `outro`, when the file has one; else a fade. */
  outro?: string | null;
  /** The win amount, counted up in a slot of the skeleton. */
  amount?: SpineAmount;
  /** A title in a slot of the skeleton (the tier's `title` replaces it as the count climbs). */
  title?: SpineTextSlot & { text: string };
  /** One skin for the whole announcement. */
  skin?: string;
  /** Tiers, lowest first: skins and animations per tier, reached by `amount.x`. */
  tiers?: readonly SpineTier[];
  /** Seconds the count spends in the first tier (each next one a little less). Default 1.3. */
  tierSeconds?: number;
  /** Seconds to mix between animations. Default 0.15. */
  mix?: number;
  /** The track the animations play on. Default 0. */
  track?: number;
  /** Spine events by name: a sound cue, a burst of particles. */
  events?: Readonly<Record<string, (event: SpineEventLike) => void>>;
  /** Every Spine event. (They also reach the stage's `onEvent`.) */
  onEvent?: (event: SpineEventLike) => void;
  /** The frame the animation was made for, centred on the skeleton's origin. Default 1920 × 1080. */
  size?: { width: number; height: number };
  /** Defaults for the stage: how long it holds after the count, and the veil. */
  hold?: AnnounceHold;
  veil?: boolean | VeilOptions;
  /** Afterwards: `keep` (default) stops the skeleton and hands it back hidden, to be used again; `destroy` destroys it. */
  dispose?: 'keep' | 'destroy';
  name?: string;
}

const twoDecimals = (n: number): string => n.toFixed(2);

const names = (list: ReadonlyArray<string | { readonly name: string }> | undefined): string[] | null => (list ? list.map((a) => (typeof a === 'string' ? a : a.name)) : null);

/** A skeleton the stage was handed bare: an announcer by the contract's default names, or null when it is not a skeleton. */
export function asSpineAnnouncement(thing: Container): Announcement | null {
  const s = thing as Container & Partial<AnnouncerSpine> & { isMarrowSpine?: boolean };
  if (typeof s.play !== 'function') return null;
  if (!s.isMarrowSpine && !s.info && typeof s.attach !== 'function') return null;
  return spineAnnouncer({ spine: s as Container & AnnouncerSpine });
}

/** The animator's Spine file as an announcer: intro → loop (the amount counts inside it) → outro. */
export function spineAnnouncer(opts: SpineAnnouncerOptions): Announcement {
  const spine = opts.spine;
  const mix = opts.mix ?? 0.15;
  const track = opts.track ?? 0;
  const known = names(spine.info?.animations);
  const warned = new Set<string>();
  const warn = (message: string): void => {
    if (warned.has(message)) return;
    warned.add(message);
    console.warn(`[spineAnnouncer] ${message}`);
  };
  /** An animation the file has: a name the options gave, or the contract's default when it exists. */
  const pick = (given: string | null | undefined, fallback: string, required: boolean): string | null => {
    if (given === null) return null;
    const name = given ?? fallback;
    if (!known) return name; // no list to check: try it (`play` survives a name the file lacks)
    if (known.includes(name)) return name;
    if (given !== undefined || required) warn(`the skeleton has no animation "${name}" (it has: ${known.join(', ')})`);
    return null;
  };
  const tiers = opts.tiers ?? [];
  const amount = opts.amount;
  const plan = amount ? tierPlan(amount.value, amount.x ?? 0, tiers, { tierSeconds: opts.tierSeconds ?? 1.3, plainSeconds: amount.seconds ?? 1.6 }) : null;
  const top = plan ? plan.top : -1;
  const format = amount?.format ?? twoDecimals;
  const found = { parent: spine.parent, x: spine.x, y: spine.y, alpha: spine.alpha, visible: spine.visible, skin: spine.skin };

  // Animations of a tier fall back on the announcer's own.
  const anim = (tier: number, part: 'intro' | 'loop' | 'outro'): string | null => {
    const own = tier >= 0 ? tiers[tier]?.[part] : undefined;
    if (own !== undefined) return pick(own, own, true);
    return pick(opts[part], part, part === 'intro' && opts.intro !== undefined);
  };

  let alive = false;
  let ctx: AnnounceContext | null = null;
  let shownTier = -2; // -2: nothing entered yet
  let looping: string | null = null;
  let count: Timeline | null = null;
  let counted = false;
  let endCount: (() => void) | null = null;
  let introDone: Promise<void> = Promise.resolve();
  let fade: Tween | null = null;
  /** A one-shot (the intro, a tier's own intro) is playing: its loop follows it. */
  let entering = false;
  const made: Container[] = [];
  const holders: Container[] = [];
  let amountText: SpineText | null = null;
  let titleText: SpineText | null = null;

  const play = (name: string | null, loop: boolean, mixSeconds: number): SpineTrackLike | null => {
    if (!name) return null;
    try {
      return spine.play(name, { track, loop, mix: mixSeconds, speed: 1 / Math.max(0.05, ctx?.speed ?? 1) });
    } catch (error) {
      warn(`play("${name}") threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };

  const startLoop = (tier: number, mixSeconds = mix): void => {
    const name = anim(tier, 'loop');
    if (!name || looping === name) return;
    if (play(name, true, mixSeconds)) looping = name;
  };

  const setSkin = (name: string | undefined): void => {
    if (name === undefined || !('skin' in spine)) return;
    if (spine.info?.skins && !spine.info.skins.includes(name)) return warn(`the skeleton has no skin "${name}"`);
    try {
      spine.skin = name;
    } catch (error) {
      warn(`skin "${name}" could not be set: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  /** Put a text into its slot (or on its bone); over the skeleton when the runtime cannot attach. */
  const place = (spec: SpineTextSlot, fallbackSlot: string, role: 'bigWinAmount' | 'bigWin'): SpineText => {
    let text = spec.object;
    if (!text) {
      text = label(role, '');
      made.push(text);
    }
    // The text sits in a holder: the runtime drives the holder's transform, the text keeps its own scale.
    const holder = new Container({ label: `spine-text:${spec.slot ?? spec.bone ?? fallbackSlot}` });
    if (spec.scale !== undefined) text.scale.set(spec.scale);
    holder.addChild(text);
    holders.push(holder);
    const slot = spec.slot ?? (spec.bone ? undefined : fallbackSlot);
    const hasSlot = slot !== undefined && (!spine.info?.slots || spine.info.slots.includes(slot));
    try {
      if (slot !== undefined && hasSlot && spine.attach) {
        spine.attach(slot, holder, { followColor: true });
        return text;
      }
      if (spec.bone && spine.follow) {
        spine.follow(spec.bone, holder);
        if (!holder.parent) spine.addChild(holder);
        return text;
      }
    } catch (error) {
      warn(`could not attach a text to "${slot ?? spec.bone}": ${error instanceof Error ? error.message : String(error)}`);
    }
    if (slot !== undefined && !hasSlot) warn(`the skeleton has no slot "${slot}": the text is laid over the middle of it`);
    else if (!spine.attach) warn('this skeleton cannot attach display objects: the text is laid over the middle of it');
    spine.addChild(holder);
    return text;
  };

  const write = (value: number): void => {
    if (amountText && !amountText.destroyed) amountText.text = format(value);
  };

  /** The count (or a skip) reached tier `i`: its skin, its animations, its title, and tell the game. */
  const enter = (i: number, landing: boolean): void => {
    if (i === shownTier) return;
    const first = shownTier === -2;
    shownTier = i;
    const tier = i >= 0 ? tiers[i] : undefined;
    setSkin(tier?.skin ?? (first ? opts.skin : undefined));
    if (tier?.title !== undefined && titleText && !titleText.destroyed) titleText.text = tier.title;
    if (!first) {
      // A tier's own intro plays over the count; a skip lands straight in its loop.
      const own = tier?.intro !== undefined ? pick(tier.intro, tier.intro, true) : null;
      const t = landing ? null : play(own, false, mix);
      if (t) {
        looping = null;
        entering = true;
        const mine = i;
        void Promise.resolve(t.finished).then((reason) => {
          if (!alive || shownTier !== mine) return;
          entering = false;
          if (reason === 'complete') startLoop(mine);
        });
      } else {
        entering = false;
        startLoop(i, landing ? Math.min(mix, 0.1) : mix);
      }
    }
    if (i >= 0) ctx?.tier(i, tier?.title ?? `tier ${i + 1}`);
  };

  const startCount = (): void => {
    if (!plan || count || counted || !alive) return;
    const state = { value: 0 };
    const tl = tweens.timeline({
      paused: true,
      onComplete: () => {
        counted = true;
        endCount?.();
      },
    });
    for (const leg of plan.legs) {
      if (leg.tier > 0) tl.call(() => enter(leg.tier, false));
      // `to`, not `fromTo`: the legs follow one another, and a `fromTo` would write its start at once.
      tl.to(state, { value: leg.to, duration: leg.seconds, ease: leg.ease, onUpdate: () => write(state.value) });
    }
    count = tl;
    tl.timeScale(1 / Math.max(0.01, ctx?.speed ?? 1)).play();
  };

  const onSpineEvent = (event: SpineEventLike): void => {
    if (!alive || !event) return;
    try {
      opts.events?.[event.name]?.(event);
      opts.onEvent?.(event);
    } catch (error) {
      console.error('[spineAnnouncer] an event handler threw', error);
    }
    ctx?.cue(event.name, event);
    if (amount?.startOn === event.name) startCount();
  };

  return {
    name: opts.name ?? 'spine',
    view: spine,
    size: opts.size ?? { width: 1920, height: 1080 },
    ...(opts.hold !== undefined ? { hold: opts.hold } : {}),
    ...(opts.veil !== undefined ? { veil: opts.veil } : {}),

    show(context: AnnounceContext) {
      ctx = context;
      alive = true;
      spine.position.set(0, 0);
      spine.visible = true;
      spine.alpha = found.alpha || 1;
      spine.on?.('event', onSpineEvent);
      if (opts.title) {
        titleText = place(opts.title, 'title', 'bigWin');
        titleText.text = opts.title.text;
      }
      if (amount) {
        amountText = place(amount, 'amount', 'bigWinAmount');
        write(0);
      }
      // The announcement opens in its first tier (or as a plain one below the first threshold).
      const opening = plan ? Math.min(top, 0) : -1;
      enter(opening, false);
      const intro = play(anim(opening, 'intro'), false, 0);
      if (intro) {
        entering = true;
        introDone = Promise.resolve(intro.finished).then(() => {
          if (!alive || shownTier !== opening) return;
          entering = false;
          if (!context.skipped) startLoop(opening);
        });
      } else {
        // No intro in the file: it fades in on its loop (or on its setup pose).
        startLoop(opening, 0);
        const target = spine.alpha;
        spine.alpha = 0;
        introDone = new Promise((resolve) => {
          fade = tweens.to(spine, { alpha: target, duration: 0.25 * context.speed, ease: 'none', onComplete: resolve, onInterrupt: resolve });
        });
      }
      if (amount?.startOn === 'intro') {
        startCount();
        return undefined; // `run` waits for both
      }
      return introDone;
    },

    run(context: AnnounceContext) {
      if (context.skipped) return undefined;
      if (!plan) return introDone;
      // `startOn: <event>`: an intro that ended without firing it must not leave the amount at zero.
      startCount();
      if (counted) return introDone;
      const done = new Promise<void>((resolve) => (endCount = resolve));
      return Promise.all([done, introDone]);
    },

    settle() {
      // The end state, however it was reached: the exact amount, the final tier, its loop.
      count?.kill();
      count = null;
      endCount?.();
      endCount = null;
      if (fade) {
        fade.kill();
        fade = null;
        spine.alpha = found.alpha || 1;
      }
      const landing = !counted && !!plan;
      if (plan) {
        enter(top, landing);
        write(amount!.value);
        counted = true;
      }
      // A tier's own intro that is still playing keeps playing (its loop follows); a skip cuts to the loop.
      if (ctx?.skipped || !entering) {
        entering = false;
        startLoop(shownTier, ctx?.skipped ? Math.min(mix, 0.1) : mix);
      }
      if (amount) {
        amount.onCounted?.(amount.value);
        ctx?.cue('counted', amount.value);
      }
    },

    hide() {
      const out = play(anim(shownTier, 'outro'), false, mix);
      if (out) {
        looping = null;
        return out.finished;
      }
      return tweens.to(spine, { alpha: 0, duration: 0.25, ease: 'power1.in', paused: true });
    },

    skip(phase: AnnouncePhase) {
      // Show and run are landed by `settle`, which the stage calls next. A skipped exit has
      // nothing left to show.
      if (phase === 'hide') spine.alpha = 0;
    },

    dispose() {
      alive = false;
      count?.kill();
      count = null;
      endCount?.();
      endCount = null;
      fade?.kill();
      fade = null;
      spine.off?.('event', onSpineEvent);
      if (spine.destroyed) return;
      tweens.killTweensOf(spine);
      for (const holder of holders.splice(0)) {
        try {
          spine.detach?.(holder);
          spine.unfollow?.(holder);
        } catch {
          // a runtime that never attached it has nothing to undo
        }
        if (holder.destroyed) continue;
        // The game's own text objects go back to it; the ones made here go with the holder.
        for (const child of [...holder.children]) if (!made.includes(child as Container)) holder.removeChild(child);
        holder.parent?.removeChild(holder);
        holder.destroy({ children: true });
      }
      made.length = 0;
      amountText = null;
      titleText = null;
      try {
        spine.stop?.({ track, mix: 0 });
      } catch {
        // nothing was playing
      }
      spine.parent?.removeChild(spine);
      if (opts.dispose === 'destroy') {
        spine.destroy({ children: true });
        return;
      }
      // Handed back as it was found, ready for the next win.
      spine.position.set(found.x, found.y);
      spine.alpha = found.alpha;
      spine.visible = found.visible;
      if (found.skin !== undefined && 'skin' in spine) {
        try {
          spine.skin = found.skin;
        } catch {
          // the skin it had is gone: leave the current one
        }
      }
      if (found.parent && !found.parent.destroyed) found.parent.addChild(spine);
      looping = null;
      shownTier = -2;
      counted = false;
      entering = false;
    },
  };
}
