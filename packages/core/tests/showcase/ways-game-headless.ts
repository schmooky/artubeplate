// Artube Rush, the showcase game, without its scene: its real phases (template/src/phases), its
// real book reader and its named rounds, on a stand-in scene that waits where the real one
// animates. Every wait goes through `ctx.turbo.delay`, so speed, autoplay and a slam act on it as
// they do on the real thing. What ways-game.test.ts plays.
//
// The stand-in has the parts the phases call and nothing else: a board that lands reel by reel,
// cards that wait for a tap or go on by themselves, counters that remember what they were told.
import type { ViewContext } from '../../src/game/createArtubeGame';
import type { GameConfig } from '../../src/game/config';
import type { ScenarioOptions } from '../../src/testing/scenario';
import { DEFAULT_WIN_TIERS, winTierIndex } from '../../src/ui/announcer';
import { makePhases } from '../../../create-artubeplate/template/src/phases/round';
import { interpretBook, type SpinModel } from '../../../create-artubeplate/template/src/game/model';
import { SCENARIOS } from '../../../create-artubeplate/template/src/game/scenarios';
import type { Scene } from '../../../create-artubeplate/template/src/scene/Scene';
import { CARD, FEATURE } from '../../../create-artubeplate/template/src/timing';

export { SCENARIOS };

export interface StandIn {
  slams: number;
  /** Cards that came up, by name, in order. */
  cards: string[];
}

export interface WaysGameOptions {
  config?: Partial<GameConfig>;
}

const REELS = 6;

export function waysGame(options: WaysGameOptions = {}): { game: ScenarioOptions<SpinModel, Scene, unknown>['game']; standIn: StandIn } {
  const standIn: StandIn = { slams: 0, cards: [] };

  const mountView = (host: HTMLElement, ctx: ViewContext): Scene => {
    const turbo = ctx.turbo;
    const seconds = (s: number): Promise<void> => turbo.delay(s * 1000);
    /** Ends the wait of the card that is up. */
    let release: (() => void) | null = null;
    const tap = (): void => {
      const done = release;
      release = null;
      done?.();
    };
    host.addEventListener('pointerdown', tap);

    /** A card that waits for a tap, or goes on by itself when nobody is there. */
    const card = (name: string, auto: boolean): Promise<void> => {
      standIn.cards.push(name);
      if (auto) return seconds(FEATURE.autoContinue);
      return new Promise<void>((resolve) => (release = resolve));
    };
    const timed = (name: string, hold: number): Promise<void> => {
      standIn.cards.push(name);
      return seconds(hold);
    };
    const land = async (): Promise<void> => {
      for (let reel = 0; reel < REELS; reel++) {
        await turbo.delay(reel === 0 ? 600 : 130);
        ctx.timeline?.reelStop(reel);
      }
    };
    const isBig = (amount: number, x: number): boolean => amount > 0 && winTierIndex(DEFAULT_WIN_TIERS, x) >= 0;

    const spins = {
      played: 0,
      show(played: number): void {
        this.played = played;
      },
    };
    const scene = {
      cascade: 0,
      mode: 'base',
      accent: 0,
      // Only what the phases read: the counts go to the board (which ignores them here) and the cards.
      facts: { trigger: 4, retrigger: 3, scatter: 'S', trail: { base: [1, 2, 3, 5], free: [2, 4, 6, 10] } },
      pace: {
        wait: seconds,
        beat: (s: number, floor: number) => turbo.beat(s * 1000, floor * 1000),
        reset() {},
        skip() {},
      },
      board: {
        size: { w: 100, h: 100 },
        stamp: { show: () => seconds(0.15), hide: () => Promise.resolve(), fallTo: () => seconds(0.16) },
        spin() {},
        show() {},
        calm() {},
        land,
        light: () => seconds(0.2),
        leave: () => seconds(0.25),
        refill: () => seconds(0.35),
        celebrate: () => seconds(0.5),
        middleOf: () => ({ x: 0, y: 0 }),
      },
      trail: { light: () => Promise.resolve() },
      winBox: { detail() {}, set() {}, clear() {}, countTo: () => seconds(0.3) },
      winTarget: () => ({ x: 0, y: 0 }),
      spins,
      shows: {
        isBig,
        freeSpins: (_o: unknown, auto: boolean) => card('free-spins-card', auto),
        total: (_amount: number, _note: string, auto: boolean) => card('total', auto),
        retrigger: () => timed('retrigger', FEATURE.retrigger),
        topWin: () => timed('top-win', FEATURE.retrigger * 1.4),
        bigWin: (amount: number, x: number) => (isBig(amount, x) ? timed('big-win', CARD.hold) : Promise.resolve()),
      },
      setMode(mode: string): void {
        this.mode = mode;
      },
      newSpin() {},
      onSpinStart() {},
      onSpinAbort() {},
      // The spin button, the spacebar, in the feature a tap: a card that waits takes it.
      slamStop(): void {
        standIn.slams++;
        tap();
      },
    };
    return scene as unknown as Scene;
  };

  return {
    standIn,
    game: {
      // What the template's config sets that the round machine reads: the free spins can be hurried.
      config: { title: 'Artube Rush', bonusSkip: true, ...options.config },
      interpretBook,
      phases: makePhases(),
      mountView,
    },
  };
}
