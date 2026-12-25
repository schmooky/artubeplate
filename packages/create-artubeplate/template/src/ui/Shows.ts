// Everything that takes the screen from the board: the free spins card, the retrigger, the total,
// a big win, the top win. They are the game's own cards (./FreeSpinsCard, ./TotalScreen) on the
// kit's announcer stage, which gives them the veil, the fit to the screen, the queue and the skip.
//
// One door for skips: `skip()`. A slam (the round button, the spacebar, in the feature a tap on
// the game) and a tap on the veil both come through it, and one gesture counts once:
//
//   while a card arrives or counts    it jumps to its end state
//   while a card waits for the player it leaves
//   while a timed card holds          it leaves

import type { Container } from 'pixi.js';
import { AnnouncerStage, DEFAULT_WIN_TIERS, winTierIndex, type Announcement, type AnnounceHold, type StageViewport, type WinTier } from '@artubeplate/core/ui';
import type { AudioPort } from '@artubeplate/core';
import type { Pace } from '../pace';
import { INK } from '../theme';
import { CARD, FEATURE } from '../timing';
import { times } from '../scene/type';
import { freeSpinsCard, slab, type FreeSpinsCardOptions } from './FreeSpinsCard';
import { bigWin, totalScreen } from './TotalScreen';
import { t } from '../words';

export interface ShowsOptions {
  /** Where cards are fitted (the play area) and what the veil covers (the canvas). */
  viewport: StageViewport;
  screen: StageViewport;
  pace: Pace;
  format: (amount: number) => string;
  audio: AudioPort | null;
  tiers?: readonly WinTier[];
}

const VEIL = { color: INK.ground, alpha: 0.82, fadeIn: 0.12, fadeOut: 0.14 };
/** Two skips closer than this are one gesture (a tap is a pointerdown for the core and a tap for the veil). */
const ONE_GESTURE_MS = 250;

export class Shows {
  readonly stage: AnnouncerStage;
  private readonly o: ShowsOptions;
  private readonly tiers: readonly WinTier[];
  /** Ends the wait of the card that is up and waiting for the player. */
  private release: (() => void) | null = null;
  private lastSkip = 0;
  /** The name of the card on screen, or null. */
  current: string | null = null;

  constructor(layer: Container, options: ShowsOptions) {
    this.o = options;
    this.tiers = options.tiers ?? DEFAULT_WIN_TIERS;
    this.stage = new AnnouncerStage({
      viewport: options.viewport,
      screen: options.screen,
      speed: () => options.pace.speed,
      veil: VEIL,
      // Skips come through `skip()` only: see the top of the file.
      tapToSkip: false,
    });
    this.stage.eventMode = 'static';
    this.stage.on('pointerdown', () => this.skip());
    layer.addChild(this.stage);
  }

  /** A card is on screen (or about to be). */
  get up(): boolean {
    return this.stage.busy;
  }

  /** The card that is up has landed and waits for the player. */
  get waiting(): boolean {
    return !!this.release;
  }

  skip(): void {
    if (!this.stage.busy) return;
    const now = performance.now();
    if (now - this.lastSkip < ONE_GESTURE_MS) return;
    this.lastSkip = now;
    if (this.release) this.release();
    else this.stage.skip();
  }

  /** The award, before the first free spin. `auto`: nobody is there to tap (autoplay, a replay). */
  freeSpins(o: Omit<FreeSpinsCardOptions, 'tap'>, auto: boolean): Promise<void> {
    this.o.audio?.play('fs-start', { bus: 'wins' });
    return this.card(freeSpinsCard({ ...o, tap: !auto }), auto);
  }

  /** More spins during the free spins. */
  retrigger(add: number, scatters: number, scatterId: string): Promise<void> {
    this.o.audio?.play('retrigger', { bus: 'wins' });
    return this.timed(slab({ caption: t('game.retrigger'), title: t('game.moreSpins', { count: add }), sentence: t('game.landed', { count: scatters, scatter: '{scatter}' }), scatterId, color: INK.fuchsia, ink: INK.ground }), FEATURE.retrigger);
  }

  /** The round stopped at the top win. */
  topWin(x: number): Promise<void> {
    this.o.audio?.play('big-win', { bus: 'wins' });
    return this.timed(slab({ caption: t('game.topWin'), title: t('game.xBet', { x: times(x) }), sentence: t('game.roundEnds'), color: INK.lime, ink: INK.olive }), FEATURE.retrigger * 1.4);
  }

  /** The free spins are over: what the round paid. */
  total(amount: number, note: string, auto: boolean): Promise<void> {
    this.o.audio?.play('fs-end', { bus: 'wins' });
    return this.card(totalScreen({ amount, note, format: this.o.format, tap: !auto }), auto);
  }

  /** A win of `x` bets reaches a tier. */
  isBig(amount: number, x: number): boolean {
    return amount > 0 && winTierIndex(this.tiers, x) >= 0;
  }

  /** A win of `x` bets that reaches a tier gets its card; a smaller one gets nothing here. */
  bigWin(amount: number, x: number): Promise<void> {
    if (!this.isBig(amount, x)) return Promise.resolve();
    return this.timed(bigWin({ amount, x, tiers: this.tiers, format: this.o.format }), CARD.hold, () => this.o.audio?.play('big-win', { bus: 'wins' }));
  }

  /** Take everything off now (the round was dropped). */
  clear(): void {
    this.release = null;
    this.current = null;
    this.stage.clear();
  }

  /** A card that waits for the player, or for `FEATURE.autoContinue` when nobody is there. */
  private card(item: Announcement, auto: boolean): Promise<void> {
    if (auto) return this.timed(item, FEATURE.autoContinue);
    let done!: () => void;
    const hold = new Promise<void>((resolve) => (done = resolve));
    return this.run(item, hold, {
      // It can leave once it has landed on its end state, not before.
      onSettled: () => (this.release = done),
    });
  }

  private timed(item: Announcement, seconds: number, onTier?: () => void): Promise<void> {
    return this.run(item, seconds, onTier ? { onTier } : {});
  }

  private async run(item: Announcement, hold: AnnounceHold, hooks: { onSettled?: () => void; onTier?: () => void }): Promise<void> {
    // A card is a step of its own (`ctx.step` in src/phases): a slam of the step before it is over.
    this.current = item.name ?? 'card';
    await this.stage.announce(item, { veil: true, hold, ...hooks });
    this.release = null;
    this.current = null;
  }
}
