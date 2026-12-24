// The showcase game without its scene: its real Present phases and its real book reader, on a
// stand-in scene that waits where the real one animates (through `ctx.turbo.delay`, so speed and
// skips act on it as they do on the real thing). What the headless tests play.
//
// THIS FOLDER IS THE ONE PLACE IN THE CORE'S TESTS THAT KNOWS THE SHOWCASE GAME. This file imports
// the template's phases and book reader; the tests next to it name its modes (`base`, `luckybet`,
// `buyfs`), its rows (`base:5`, `base:144`) and its payouts. When the showcase game is replaced,
// this file is rewritten for the new game (a stand-in scene for its Present phase) and the rows
// in the tests are renamed; nothing under src/testing knows any of it. gameplay.test.ts is also
// what answers the headless rows of the showcase's TRC report (e2e/trc.spec.ts reads its results).
import type { ViewContext } from '../../src/game/createArtubeGame';
import type { GameConfig } from '../../src/game/config';
import type { ScenarioOptions } from '../../src/testing/scenario';
import { makePresentPhases, type PresentDeps } from '../../../create-artubeplate/template/src/phases/present';
import { interpretBook, type SpinModel } from '../../../create-artubeplate/template/src/game/model';
import type { Scene } from '../../../create-artubeplate/template/src/scene/Scene';

export interface StandIn {
  slams: number;
  resizes: number;
  /** Screens that waited for a tap, by title. */
  screens: string[];
}

export interface ShowcaseOptions {
  config?: Partial<GameConfig>;
  /** The game opens with an intro that waits for a tap. */
  intro?: boolean;
  /** A pause that does not go through `ctx.turbo.delay` (a raw timer), ms: the accident a skip cannot hurry. */
  rawPauseMs?: number;
}

export function showcase(options: ShowcaseOptions = {}): { game: ScenarioOptions<SpinModel, Scene, unknown>['game']; standIn: StandIn } {
  const deps: PresentDeps = {};
  const standIn: StandIn = { slams: 0, resizes: 0, screens: [] };
  let rows = 3;

  const mountView = (host: HTMLElement, ctx: ViewContext): Scene => {
    rows = (ctx.gameConfig as { board?: { rows?: number } } | null)?.board?.rows ?? 3;
    const turbo = ctx.turbo;
    let tap: (() => void) | null = null;
    const onTap = (): void => {
      const t = tap;
      tap = null;
      t?.();
    };
    host.addEventListener('pointerdown', onTap);
    window.addEventListener('resize', () => standIn.resizes++);
    /** A screen that goes on at a tap, or by itself after `autoContinueMs`. */
    const screen = (title: string, autoContinueMs?: number): Promise<void> =>
      new Promise<void>((resolve) => {
        standIn.screens.push(title);
        let timer: ReturnType<typeof setTimeout> | null = null;
        const done = (): void => {
          if (timer !== null) clearTimeout(timer);
          tap = null;
          resolve();
        };
        tap = done;
        if (autoContinueMs !== undefined) timer = setTimeout(done, autoContinueMs);
      });
    const reels = async (firstMs: number): Promise<void> => {
      for (let reel = 0; reel < 5; reel++) {
        await turbo.delay(reel === 0 ? firstMs : 160);
        ctx.timeline?.reelStop(reel);
      }
      if (options.rawPauseMs) await new Promise((r) => setTimeout(r, options.rawPauseMs));
    };
    const intro = options.intro ? ctx.timeline?.during('intro', screen('intro'), { waits: 'player' }) ?? screen('intro') : null;
    const scene = {
      onSpinStart() {},
      onSpinAbort() {},
      slamStop() {
        standIn.slams++;
      },
      ...(intro ? { whenPlayable: () => intro } : {}),
      land: () => reels(700),
      spinTo: () => reels(500),
      showLines() {},
      clearLines() {},
      cycleWins() {},
      clearPins() {},
      stickyWild() {},
      cellRect: () => ({ x: 0, y: 0, width: 10, height: 10 }),
      flashWins: (_cells: unknown, holdMs: number, wait: (ms: number) => Promise<unknown>) => wait(holdMs).then(() => undefined),
      scattersToPlaque: () => turbo.delay(400),
      bonusIntro: (o: { title: string; autoContinueMs?: number }) => screen(o.title, o.autoContinueMs),
      totalWin: (o: { autoContinueMs?: number }) => screen('total win', o.autoContinueMs),
      enterFeature: () => turbo.delay(600),
      exitFeature: () => turbo.delay(600),
    };
    deps.overlay = {
      announcer: { skip() {} },
      clear() {},
      winLabel() {},
      flyWinLabel: () => turbo.delay(250),
      hitWin() {},
      settleWin: () => turbo.delay(150),
      hideWin: () => Promise.resolve(),
      announce: (_amount: number, x: number) => (x >= 15 ? turbo.delay(4000) : Promise.resolve()),
      show() {},
      hide() {},
      lastSpin() {},
    } as unknown as NonNullable<PresentDeps['overlay']>;
    return scene as unknown as Scene;
  };

  return {
    standIn,
    game: {
      config: { title: 'Whisker Pharaoh', ...options.config },
      interpretBook: (payload, info) => interpretBook(payload as never, info, rows),
      phases: makePresentPhases(deps),
      mountView,
    },
  };
}
