// A small cascading game for the tests of the kit itself: no showcase, no scene, no art.
//
// Its books speak the dialect a cascading game writes: `reveal` (a spin lands, `gameType` "base"
// or "free"), pairs of `winInfo` and `cascade`, `featureStart`, `freeSpinTrigger` (a retrigger),
// `freeSpinEnd`, `maxWin`, `finalWin`. One Present phase walks them and waits where a scene would
// animate, through `ctx.turbo.delay`, so speed and skips act on it as on a real game. A round can
// be one step or a few hundred: the long free spins round here runs for minutes at normal speed.
//
// Nothing under src/testing knows this game. It is here to prove that: modes, prices and rounds
// are read from the math and from the scenario list below.
import type { Phase } from '../src/engine/fsm';
import type { ViewContext } from '../src/game/createArtubeGame';
import type { GameConfig } from '../src/game/config';
import type { LoadedArtifact } from '../src/math/artifact';
import { loadArtifactDir } from '../src/node';
import type { CaseScenario } from '../src/testing/cases';
import type { ScenarioOptions } from '../src/testing/scenario';
import { artifact, onDisk, type ModeSpec } from './helpers';

export type Ev = { type: string } & Record<string, unknown>;
export interface CascadeModel {
  events: Ev[];
}
interface View {
  screen(autoContinueMs?: number): Promise<void>;
  slamStop(): void;
}

const BOARD = [
  ['A', 'B', 'C'],
  ['B', 'A', 'C'],
  ['C', 'B', 'A'],
];
const reveal = (gameType: 'base' | 'free' = 'base'): Ev => ({ type: 'reveal', gameType, board: BOARD });
/** `n` paying cascades of `each` x the bet: a winInfo and the cascade that follows it, `n` times. */
const chain = (n: number, each: number): Ev[] =>
  Array.from({ length: n }, (_, i) => [
    { type: 'winInfo', step: Math.min(i + 1, 4), multiplier: i + 1, totalWin: each, wins: [{ symbol: 'A', count: 3, ways: 1, win: each, mult: i + 1, positions: [] }] },
    { type: 'cascade', multiplier: i + 2, drops: [[], [], []] },
  ]).flat();
const free = (spins: number, cascades: number, each: number): Ev[] => Array.from({ length: spins }, () => [reveal('free'), ...chain(cascades, each)]).flat();
const start = (totalSpins: number): Ev => ({ type: 'featureStart', totalSpins, count: 3, positions: [] });
const end = (total: number): Ev => ({ type: 'freeSpinEnd', total });
const final = (amount: number): Ev => ({ type: 'finalWin', amount });

interface Row {
  w: number;
  /** x the bet. */
  x: number;
  events: Ev[];
}

/** The base game's rows, by what they are for. The order is the row number; the weights give an RTP of 96%. */
export const BASE: Record<string, Row> = {
  dead: { w: 38804, x: 0, events: [reveal(), final(0)] },
  small: { w: 30000, x: 0.5, events: [reveal(), ...chain(1, 0.5), final(0.5)] },
  chain3: { w: 3000, x: 6, events: [reveal(), ...chain(3, 2), final(6)] },
  big: { w: 400, x: 40, events: [reveal(), ...chain(4, 10), final(40)] },
  trigger: { w: 600, x: 15, events: [reveal(), start(3), ...free(3, 1, 5), end(15), final(15)] },
  // the spin that triggers also wins: the round pays more than the free spins did
  retrigger: {
    w: 300,
    x: 16,
    events: [reveal(), ...chain(1, 1), start(2), reveal('free'), ...chain(2, 3), { type: 'freeSpinTrigger', add: 2, total: 4, count: 3, positions: [] }, ...free(3, 1, 3), end(15), final(16)],
  },
  // 40 free spins of three cascades each: over a minute at normal speed, a few hundred steps
  long: { w: 20, x: 120, events: [reveal(), start(40), ...free(40, 3, 1), end(120), final(120)] },
  cap: { w: 1, x: 5000, events: [reveal(), ...chain(4, 1250), { type: 'maxWin', amount: 5000 }, final(5000)] },
};
/** The bought round costs 75 bets. */
export const BUY: Record<string, Row> = {
  dead: { w: 717, x: 30, events: [reveal(), start(3), ...free(3, 1, 10), end(30), final(30)] },
  trigger: { w: 300, x: 120, events: [reveal(), start(3), ...free(3, 2, 20), end(120), final(120)] },
  retrigger: { w: 100, x: 180, events: [reveal(), start(2), reveal('free'), ...chain(1, 30), { type: 'freeSpinTrigger', add: 1, total: 3, count: 3, positions: [] }, ...free(2, 1, 75), end(180), final(180)] },
  cap: { w: 1, x: 5000, events: [reveal(), start(1), reveal('free'), ...chain(4, 1250), { type: 'maxWin', amount: 5000 }, end(5000), final(5000)] },
};

const spec = (name: string, cost: number, type: string, rows: Record<string, Row>): ModeSpec => {
  const list = Object.values(rows);
  return {
    name,
    cost,
    type,
    rows: list.map((r, i) => [i, r.w, Math.round(r.x * 100)]),
    books: list.map((r, i) => JSON.stringify({ id: i, payoutMultiplier: Math.round(r.x * 100), events: r.events })),
  };
};

/** The math as files: `onDisk(cascadeFiles())` is a folder the CLI can read. */
export const cascadeFiles = (): ReturnType<typeof artifact> =>
  artifact([spec('base', 100, 'None', BASE), spec('feature', 7500, 'Purchase', BUY)], {
    config: { schema: 'artubeplate/slot@1', title: 'Cascade', board: { reels: 3, rows: 3 }, symbols: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], maxWin: 5000 },
  });

export function cascadeMath(): Promise<LoadedArtifact> {
  return loadArtifactDir(onDisk(cascadeFiles()));
}

/**
 * The rounds this game names, the way a game keeps them in a file: `where` is the text of an
 * expression over the book line and the row's payout in credits. The same name is used in both
 * modes. The last one is written as a function, the other form the kit takes.
 */
export const SCENARIOS: CaseScenario[] = [
  { name: 'chain3', mode: 'base', about: 'Three cascades in a row', where: `(book.match(/"cascade"/g) || []).length === 3 && !book.includes('featureStart')` },
  { name: 'trigger', mode: 'base', about: 'Free spins from the base game', where: `book.includes('featureStart') && !book.includes('freeSpinTrigger') && mult < 5000` },
  { name: 'trigger', mode: 'feature', about: 'The bought free spins', where: `book.includes('featureStart') && mult >= 7500 && mult < 500000 && !book.includes('freeSpinTrigger')` },
  { name: 'retrigger', mode: 'base', where: `book.includes('freeSpinTrigger')` },
  { name: 'cap', mode: 'base', about: 'The 5,000x cap', where: 'mult === 500000' },
  { name: 'cap', mode: 'feature', where: 'payout === 5000' },
  { name: 'long', mode: 'base', about: 'Forty free spins', where: (book) => (book as { events: Ev[] }).events.filter((e) => e.type === 'reveal').length > 30 },
];

export interface CascadeOptions {
  config?: Partial<GameConfig>;
  /** Wait this long, once, after the first cascade, with nothing on the timeline: a round that hangs. */
  silenceMs?: number;
  /** Tell the core nothing: no `ctx.turbo.feature`, no `ctx.turbo.spin`, no step on the timeline. */
  unmarked?: boolean;
  /** The total win screen shows what the free spins paid (`of: 'feature'`) and not the round's win. */
  featureTotal?: boolean;
}

export function cascadeGame(options: CascadeOptions = {}): { game: ScenarioOptions<CascadeModel, View, unknown>['game']; view: { slams: number } } {
  const seen = { slams: 0 };

  const mountView = (host: HTMLElement, _ctx: ViewContext): View => {
    let tap: (() => void) | null = null;
    host.addEventListener('pointerdown', () => {
      const t = tap;
      tap = null;
      t?.();
    });
    return {
      slamStop: () => void seen.slams++,
      screen: (autoContinueMs) =>
        new Promise<void>((resolve) => {
          let timer: ReturnType<typeof setTimeout> | null = null;
          const done = (): void => {
            if (timer !== null) clearTimeout(timer);
            tap = null;
            resolve();
          };
          tap = done;
          if (autoContinueMs !== undefined) timer = setTimeout(done, autoContinueMs);
        }),
    };
  };

  const present: Phase<CascadeModel, View, unknown> = {
    name: 'present',
    async enter(ctx) {
      const tl = options.unmarked ? undefined : ctx.timeline;
      const during = <R>(kind: string, work: Promise<R>, data?: Record<string, unknown>): Promise<R> => (tl ? tl.during(kind, work, data) : work);
      const reels = async (): Promise<void> => {
        for (let reel = 0; reel < 3; reel++) {
          await ctx.turbo.delay(reel === 0 ? 500 : 150);
          ctx.timeline?.reelStop(reel);
        }
      };
      const auto = ctx.turbo.autoplay || !!ctx.round?.replay;
      const bet = ctx.round?.bet ?? 0;
      let left = 0;
      let inFeature = false;
      let featureWin = 0;
      let silent = options.silenceMs ?? 0;
      let spun: (() => void) | undefined;
      let exit: (() => void) | undefined;

      for (const ev of ctx.round?.data.events ?? []) {
        if (ev.type === 'reveal') {
          spun?.();
          spun = undefined;
          if (ev.gameType === 'free') {
            if (!options.unmarked) ctx.turbo.spin();
            left = Math.max(0, left - 1);
            ctx.hud.setFreeSpins(left);
            spun = tl?.step('spin', { label: 'free spin' });
          }
          await during('reels', reels());
        } else if (ev.type === 'winInfo') {
          if (inFeature) featureWin += Number(ev.totalWin);
          await during('wins', ctx.turbo.delay(600), { count: (ev.wins as unknown[]).length, multiplier: ev.multiplier });
        } else if (ev.type === 'cascade') {
          await during('cascade', ctx.turbo.delay(450), { multiplier: ev.multiplier });
          if (silent) {
            const ms = silent;
            silent = 0;
            await ctx.turbo.delay(ms);
          }
        } else if (ev.type === 'featureStart') {
          const total = Number(ev.totalSpins);
          inFeature = true;
          if (!options.unmarked) ctx.turbo.feature(true);
          const entered = tl?.step('bonus:enter');
          await during('announce', ctx.turbo.delay(1300), { about: 'free-spins', count: total });
          ctx.hud.setHudState('hidden');
          await during('screen', ctx.view.screen(auto ? 2500 : undefined), { label: 'bonus rules', waits: auto ? 'timer' : 'player' });
          left = total;
          ctx.hud.setFreeSpins(left);
          ctx.hud.setHudState('featurePlay');
          await during('transition', ctx.turbo.delay(600), { label: 'into the bonus' });
          entered?.();
        } else if (ev.type === 'freeSpinTrigger') {
          left += Number(ev.add);
          ctx.hud.setFreeSpins(left);
          await during('announce', ctx.turbo.delay(1000), { about: 'retrigger', count: Number(ev.add) });
        } else if (ev.type === 'maxWin') {
          await during('announce', ctx.turbo.delay(1500), { about: 'max-win', label: 'MAX WIN' });
        } else if (ev.type === 'freeSpinEnd') {
          spun?.();
          spun = undefined;
          exit = tl?.step('bonus:exit');
          ctx.hud.setHudState('hidden');
          const amount = options.featureTotal ? featureWin * bet : (ctx.round?.totalWin ?? 0);
          await during('screen', ctx.view.screen(auto ? 3000 : undefined), { label: 'total win', about: 'total-win', amount, ...(options.featureTotal ? { of: 'feature' } : {}), waits: auto ? 'timer' : 'player' });
          ctx.hud.setFreeSpins(0);
          ctx.hud.setHudState('play');
          await during('transition', ctx.turbo.delay(600), { label: 'back to the base game' });
          exit?.();
          inFeature = false;
          if (!options.unmarked) ctx.turbo.feature(false);
        }
      }
      spun?.();
      await ctx.fsm.transition('settle');
    },
  };

  return {
    view: seen,
    game: {
      config: { title: 'Cascade', ...options.config },
      interpretBook: (payload) => ({ events: (payload as { events?: Ev[] } | null)?.events ?? [] }),
      phases: [present],
      mountView,
    },
  };
}
