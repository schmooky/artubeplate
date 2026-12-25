// Everything that takes the screen from the board: the free spins card, the retrigger, the total,
// a big win, the top win. They are the game's own card (./cards) on the kit's announcer stage,
// which gives them the veil, the fit to the screen, the queue and the skip.
//
// One door for skips: `skip()`. A press (the round button, the spacebar, in the feature a tap on
// the game) and a tap on the veil both come through it, and one gesture counts once:
//
//   while a card arrives or counts    it jumps to its end state
//   while a card waits for the player it leaves
//   while a timed card holds          it leaves

import type { Container } from 'pixi.js';
import { sayDefault, upper, type AudioPort } from '@artubeplate/core';
import { AnnouncerStage, DEFAULT_WIN_TIERS, winTierIndex, type Announcement, type AnnounceHold, type StageViewport } from '@artubeplate/core/ui';
import type { Pace } from '../pace';
import { INK } from '../theme';
import { CARD, FEATURE } from '../timing';
import { times } from '../scene/type';
import { t } from '../words';
import { card } from './cards';

export interface ShowsOptions {
  /** Where cards are fitted (the play area) and what the veil covers (the canvas). */
  viewport: StageViewport;
  screen: StageViewport;
  pace: Pace;
  format: (amount: number) => string;
  audio: AudioPort | null;
}

const VEIL = { color: INK.ground, alpha: 0.82, fadeIn: 0.12, fadeOut: 0.14 };
/** Two skips closer than this are one gesture (a tap is a pointerdown for the core and a tap for the veil). */
const ONE_GESTURE_MS = 250;

export class Shows {
  readonly stage: AnnouncerStage;
  private readonly o: ShowsOptions;
  /** Ends the wait of the card that is up and waiting for the player. */
  private release: (() => void) | null = null;
  private lastSkip = 0;
  /** The name of the card on screen, or null. */
  current: string | null = null;

  constructor(layer: Container, options: ShowsOptions) {
    this.o = options;
    // Skips come through `skip()` only: see the top of the file.
    this.stage = new AnnouncerStage({ viewport: options.viewport, screen: options.screen, speed: () => options.pace.speed, veil: VEIL, tapToSkip: false });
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
  freeSpins(spins: number, auto: boolean): Promise<void> {
    this.o.audio?.play('fs-start', { bus: 'wins' });
    return this.waits(card({ name: 'free-spins-card', caption: t('game.freeSpins'), title: String(spins), ...(auto ? {} : { prompt: t('game.tapStart') }) }), auto);
  }

  /** More spins during the free spins. */
  retrigger(add: number): Promise<void> {
    this.o.audio?.play('retrigger', { bus: 'wins' });
    return this.run(card({ name: 'retrigger', caption: t('game.retrigger'), title: t('game.moreSpins', { count: add }) }), FEATURE.note);
  }

  /** The round reached the top win of `x` bets. */
  topWin(x: number): Promise<void> {
    this.o.audio?.play('big-win', { bus: 'wins' });
    return this.run(card({ name: 'top-win', caption: t('game.topWin'), title: t('game.xBet', { x: times(x) }), note: t('game.roundEnds') }), FEATURE.note * 1.4);
  }

  /** The free spins are over: what the round paid. */
  total(amount: number, note: string, auto: boolean): Promise<void> {
    this.o.audio?.play('fs-end', { bus: 'wins' });
    return this.waits(card({ name: 'total', caption: t('game.totalWin'), amount: { value: amount, format: this.o.format }, note, ...(auto ? {} : { prompt: t('game.tapContinue') }) }), auto);
  }

  /** A win of `x` bets reaches one of the kit's big win tiers. */
  isBig(amount: number, x: number): boolean {
    return amount > 0 && winTierIndex(DEFAULT_WIN_TIERS, x) >= 0;
  }

  /** The big win card: the tier's name and the amount counting up. A smaller win gets nothing here. */
  bigWin(amount: number, x: number): Promise<void> {
    const tier = DEFAULT_WIN_TIERS[winTierIndex(DEFAULT_WIN_TIERS, x)];
    if (!tier || !(amount > 0)) return Promise.resolve();
    this.o.audio?.play('big-win', { bus: 'wins' });
    return this.run(card({ name: 'big-win', caption: upper(sayDefault(tier.title)), amount: { value: amount, format: this.o.format } }), CARD.hold);
  }

  /** A card that waits for the player, or for `FEATURE.autoContinue` when nobody is there. */
  private waits(item: Announcement, auto: boolean): Promise<void> {
    if (auto) return this.run(item, FEATURE.autoContinue);
    let done!: () => void;
    const hold = new Promise<void>((resolve) => (done = resolve));
    // It can leave once it has landed on its end state, not before.
    return this.run(item, hold, () => (this.release = done));
  }

  private async run(item: Announcement, hold: AnnounceHold, onSettled?: () => void): Promise<void> {
    this.current = item.name ?? 'card';
    await this.stage.announce(item, { veil: true, hold, ...(onSettled ? { onSettled } : {}) });
    this.release = null;
    this.current = null;
  }
}
