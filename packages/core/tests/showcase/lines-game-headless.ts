// The lines game the scaffolder gives a lines math (create-artubeplate/template-lines), without its
// scene: its real phases, its book reader and its finder of named rounds, on a stand-in scene that
// waits where the real one animates. Every wait goes through `ctx.turbo.delay`, so speed, autoplay
// and a press act on it as they do on the real thing. What lines-game.test.ts plays.
import type { ViewContext } from '../../src/game/createArtubeGame';
import type { GameConfig } from '../../src/game/config';
import type { ScenarioOptions } from '../../src/testing/scenario';
import { DEFAULT_WIN_TIERS, winTierIndex } from '../../src/ui/announcer';
import { makePhases } from '../../../create-artubeplate/template-lines/src/phases/round';
import { interpretBook, type SpinModel } from '../../../create-artubeplate/template-lines/src/game/model';
import type { Scene } from '../../../create-artubeplate/template-lines/src/scene/Scene';
import { CARD, FEATURE } from '../../../create-artubeplate/template-lines/src/timing';

export interface StandIn {
  slams: number;
  /** Cards that came up, by name, in order. */
  cards: string[];
  /** Reels held by each respin. */
  respins: number;
  /** Cells a sticky wild was held on, and whether they were let go. */
  held: number;
  released: boolean;
}

interface Slot {
  board?: { reels?: number; rows?: number };
  maxWin?: number;
  freeSpins?: { sticky?: boolean };
}

export function linesGame(config: Partial<GameConfig> = {}): { game: ScenarioOptions<SpinModel, Scene, unknown>['game']; standIn: StandIn } {
  const standIn: StandIn = { slams: 0, cards: [], respins: 0, held: 0, released: false };
  let rows = 0;

  const mountView = (host: HTMLElement, ctx: ViewContext): Scene => {
    const slot = (ctx.gameConfig ?? {}) as Slot;
    const reels = slot.board?.reels ?? 5;
    rows = slot.board?.rows ?? 0;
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
      for (let reel = 0; reel < reels; reel++) {
        await turbo.delay(reel === 0 ? 600 : 130);
        ctx.timeline?.reelStop(reel);
      }
    };
    const isBig = (amount: number, x: number): boolean => amount > 0 && winTierIndex(DEFAULT_WIN_TIERS, x) >= 0;

    const scene = {
      facts: { maxWin: slot.maxWin ?? 0, sticky: !!slot.freeSpins?.sticky },
      pace: { wait: seconds, beat: (s: number, floor: number) => turbo.beat(s * 1000, floor * 1000) },
      board: {
        spin() {},
        land,
        respin: () => {
          standIn.respins++;
          return land();
        },
        light: () => seconds(0.45),
        celebrate: () => seconds(0.5),
        hold: (cells: unknown[]) => void (standIn.held += cells.length),
        release: () => void (standIn.released = true),
        calm() {},
      },
      winBox: { set() {}, clear() {}, countTo: () => seconds(0.4) },
      spins: { show() {}, hide() {} },
      shows: {
        isBig,
        freeSpins: (_spins: number, auto: boolean) => card('free-spins-card', auto),
        total: (_amount: number, _note: string, auto: boolean) => card('total', auto),
        retrigger: () => timed('retrigger', FEATURE.note),
        topWin: () => timed('top-win', FEATURE.note * 1.4),
        bigWin: (amount: number, x: number) => (isBig(amount, x) ? timed('big-win', CARD.hold) : Promise.resolve()),
      },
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
      // What the game's config sets that the round machine reads: the free spins can be hurried.
      config: { title: 'Lines', bonusSkip: true, ...config },
      interpretBook: (payload, info) => interpretBook(payload, info, rows),
      phases: makePhases(),
      mountView,
    },
  };
}
