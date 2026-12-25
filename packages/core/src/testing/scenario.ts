// Headless gameplay cases: a whole game, no browser, on a clock the test moves.
//
// `createScenario({ game, math })` boots the game exactly as `createArtubeGame` does (the real HUD
// logic, the real round machine, the real spin, slam and buy code) on the mock RGS playing a math
// folder, with the virtual clock (./clock) under every timer. A test then plays named rounds of
// the math, presses things at chosen moments, and reads the state, the money and the timeline.
//
//   const s = await createScenario({ game: { config, interpretBook, phases, mountView }, math });
//   const r = await s.play('base:big', { inputs: [{ at: { step: 'wins' }, do: 'skip' }] });
//   expect(r.problems).toEqual([]);
//
// It needs a DOM (the HUD mounts one): run the test file in jsdom (`// @vitest-environment jsdom`).
// The game's own scene is not needed: `mountView` may return a stand-in that waits with
// `ctx.turbo.delay` where the scene would animate.

import { createArtubeGame, type ArtubeGame, type CreateArtubeGameOptions, type ViewContext } from '../game/createArtubeGame';
import type { LoadedArtifact } from '../math/artifact';
import { MockRgs, type MockRgsOptions } from '../rgs/MockRgs';
import { auditTimeline, type AuditOptions, type AuditReport } from './audit';
import type { CaseScenario, CaseSelector, TestCase } from './cases';
import { installVirtualClock, type VirtualClock } from './clock';
import type { BridgeAction, BridgeNotice, BridgeProbe, BridgeResult, BridgeState, TestBridge, TestKit } from './kit';
import { roundsOf, TimelineRecorder, type RoundView, type StepKind, type Timeline, type TimelineEvent, type TimelineEventType } from './timeline';

/** A point in a round at which a test does something. */
export type Moment =
  | { step: StepKind; edge?: 'start' | 'end'; nth?: number }
  | { phase: string }
  | { event: TimelineEventType; where?: (e: TimelineEvent) => boolean; nth?: number }
  /** This long after the round started, ms. */
  | { afterMs: number }
  | ((e: TimelineEvent) => boolean);

export interface ScriptedInput {
  at: Moment;
  /** A bridge action, or anything else done with the scenario at that moment. */
  do: BridgeAction | ((scenario: Scenario) => void);
  args?: Record<string, unknown>;
  /** Do it this many times (default 1), `everyMs` apart (default 0: all at once). */
  times?: number;
  everyMs?: number;
}

export interface PlayScript {
  inputs?: ScriptedInput[];
  /** A notice with buttons: the index of the answer (default 0), or a function; `null` leaves it up. */
  notice?: number | ((notice: BridgeNotice) => number | null);
  /** Tap through screens that wait for the player (default true), this long after they open (`screenMs`, default 400). */
  screens?: boolean;
  screenMs?: number;
  /** Give up after this much time on the clock (default ten minutes). */
  maxMs?: number;
  audit?: AuditOptions;
}

export interface PlayedInput {
  do: string;
  /** When, ms on the timeline. */
  t: number;
  ok: boolean;
  reason?: string;
}

export interface PlayResult {
  case: TestCase | null;
  /** The round as the timeline shows it; null when none started. */
  round: RoundView | null;
  /** Everything recorded from the moment the case was armed. */
  timeline: Timeline;
  audit: AuditReport;
  /** The game's state after it. */
  state: BridgeState;
  inputs: PlayedInput[];
  /** What the math says the round pays, in money, at the bet it was played at. */
  expectedWin: number | null;
  /** What is wrong with how the round ended, in plain words. Empty: it ended right. */
  problems: string[];
}

export interface ScenarioOptions<T = unknown, V = unknown, P = unknown> {
  /** What the game passes to `createArtubeGame`, without the transport. `mountView` may be left out. */
  game: Omit<CreateArtubeGameOptions<T, V, P>, 'network' | 'mountView'> & { mountView?: CreateArtubeGameOptions<T, V, P>['mountView'] };
  /** The math to play (`loadArtifactDir` from `@artubeplate/core/node`). */
  math: LoadedArtifact;
  /** The mock RGS: balance, currency, seed, free rounds… Default: balance 1000, no latency, seed 1. */
  mock?: Omit<MockRgsOptions, 'math'>;
  /** `virtual` (default): time moves only when the test moves it. `real`: the game's own pace. */
  clock?: 'virtual' | 'real';
  /** Audit options for every round played (waivers, limits), on top of the game's `config.audit`. */
  audit?: AuditOptions;
  /** Rounds the game names (`{ name, mode, where }`): `play('trigger')` finds them, `pickCases` lists them. */
  scenarios?: ReadonlyArray<CaseScenario>;
  /** Boot at once (default true). `false`: call `boot()` yourself (a test of the intro). */
  boot?: boolean;
  /** How many events the recorder keeps (default 20 000). The round in play is kept whole past it. */
  limit?: number;
}

export interface Scenario {
  readonly game: ArtubeGame;
  readonly rgs: MockRgs;
  readonly clock: VirtualClock | null;
  readonly kit: TestKit;
  readonly bridge: TestBridge;
  readonly recorder: TimelineRecorder;
  /** Start the game and run until it can be played (or the boot failed). */
  boot(): Promise<BridgeState>;
  state(): BridgeState;
  act(action: BridgeAction, args?: Record<string, unknown>): BridgeResult;
  /** Run the clock until `done()`; false when it never was. */
  until(done: () => boolean, maxMs?: number): Promise<boolean>;
  /**
   * Run the clock until the moment comes; null when the round (or the wait) ended first. A screen
   * that waits for the player on the way is tapped, as `play` taps it (`screens: false` leaves it up).
   */
  when(moment: Moment, maxMs?: number, opts?: { screens?: boolean }): Promise<TimelineEvent | null>;
  /** Run the clock until no round is in play. Notices and screens are left alone. */
  idle(maxMs?: number): Promise<BridgeState>;
  advance(ms: number): Promise<void>;
  /** Arm a case and start its round the way a player reaches that mode. */
  start(what: CaseSelector): Promise<TestCase>;
  /** Play one case to its end. */
  play(what: CaseSelector | null, script?: PlayScript): Promise<PlayResult>;
  /** The page is reloaded: the same server, a new game. Runs until the new game can be played. */
  refresh(): Promise<BridgeState>;
  probe(): BridgeProbe & { timers: number };
  timeline(opts?: { since?: number; round?: number }): Timeline;
  audit(opts?: AuditOptions): AuditReport;
  dispose(): void;
}

const EPS = 1e-6;

function matcher(moment: Moment): { test: (e: TimelineEvent) => boolean; afterMs?: number } {
  if (typeof moment === 'function') return { test: moment };
  if ('afterMs' in moment) return { test: () => false, afterMs: moment.afterMs };
  let seen = 0;
  const nth = ('nth' in moment ? moment.nth : undefined) ?? 1;
  const count = (hit: boolean): boolean => hit && ++seen === nth;
  if ('step' in moment) return { test: (e) => count(e.type === 'step' && e.kind === moment.step && e.edge === (moment.edge ?? 'start')) };
  if ('phase' in moment) return { test: (e) => e.type === 'phase' && e.name === moment.phase };
  return { test: (e) => count(e.type === moment.event && (!moment.where || moment.where(e))) };
}

/** What is wrong with how a round ended. Used by `play`, the matrices and the Playwright suites. */
export function roundProblems(round: RoundView | null, state: Pick<BridgeState, 'idle' | 'phase' | 'balance' | 'lastWin' | 'spin'>, expectedWin: number | null, audit: AuditReport | null): string[] {
  const problems: string[] = [];
  if (!round) return ['no round started'];
  if (round.end === null) problems.push(`the round did not end (the machine is in "${state.phase}")`);
  if (!state.idle) problems.push(`the game is not idle after the round (phase "${state.phase}")`);
  if (round.answered && !round.replay) {
    if (round.serverBalance !== undefined && Math.abs(state.balance - round.serverBalance) > EPS) problems.push(`the balance is ${state.balance}; the server said ${round.serverBalance}`);
    if (round.totalWin !== undefined && Math.abs(state.lastWin - round.totalWin) > EPS) problems.push(`the last win reads ${state.lastWin}; the round won ${round.totalWin}`);
    if (expectedWin !== null && round.totalWin !== undefined && !round.maxWinReached && Math.abs(round.totalWin - expectedWin) > 1e-4) problems.push(`the round won ${round.totalWin}; the math says ${expectedWin}`);
  }
  if (state.spin !== 'idle' && round.end !== null) problems.push(`the round button is "${state.spin}" after the round`);
  if (audit && !audit.ok) for (const r of audit.results) if (r.status === 'fail') problems.push(`audit ${r.id}: ${r.findings[0]?.message ?? r.title}`);
  return problems;
}

/**
 * Boot a game headless on the mock RGS. See the top of this file.
 */
export async function createScenario<T = unknown, V = unknown, P = unknown>(options: ScenarioOptions<T, V, P>): Promise<Scenario> {
  // The books are read up front: a file read in the middle of a round would land at whatever
  // time the virtual clock had got to.
  await Promise.all([...options.math.modes.values()].map((m) => m.books.load()));
  const clock = options.clock === 'real' ? null : installVirtualClock();
  const recorder = new TimelineRecorder({ clock: clock ? 'virtual' : 'real', ...(options.limit ? { limit: options.limit } : {}) });
  const rgs = new MockRgs({ balance: 1000, latency: 0, seed: 1, ...options.mock, math: options.math });
  // A reload disposes the page's connection, never the server.
  const realDispose = rgs.dispose.bind(rgs);
  rgs.dispose = async () => {};
  let game!: ArtubeGame;
  let started: Promise<void> | null = null;
  let bootFailure: unknown = null;
  let disposed = false;
  const waitingScreens = new Map<number, number>();
  /** Where the round in play (or the last one) starts on the recording. */
  let roundSeq = 0;
  /** How long a screen that waits for the player stays up before `play` taps it. */
  let screenMs = 400;
  recorder.on((e) => {
    if (e.type === 'round:start') roundSeq = e.seq;
    if (e.type !== 'step') return;
    if (e.edge === 'start' && e.data?.waits === 'player') {
      waitingScreens.set(e.id, e.t);
      // A screen that waits moves no timer: put one on the clock for the tap that sends it on.
      setTimeout(() => {}, screenMs);
    } else if (e.edge === 'end') waitingScreens.delete(e.id);
  });

  const make = (): ArtubeGame => {
    const g = options.game;
    return createArtubeGame<T, V, P>({
      // No renderer, no dev isles, no loading screen: the round is what is under test.
      pixi: false,
      dev: false,
      ...g,
      mountView: g.mountView ?? ((_host: HTMLElement, _ctx: ViewContext) => ({}) as V),
      loader: { ...g.loader, artube: false, studio: false, manual: false },
      network: rgs,
      testing: {
        recorder,
        meta: { loader: { artube: g.loader?.artube !== false } },
        // the game's own named rounds, and the test's
        scenarios: [...((typeof g.testing === 'object' && g.testing.scenarios) || []), ...(options.scenarios ?? [])],
      },
    });
  };

  const sleepReal = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const until = async (done: () => boolean, maxMs = 600_000): Promise<boolean> => {
    if (clock) return clock.runUntil(() => disposed || done(), { maxMs });
    const limit = Date.now() + maxMs;
    while (!done() && !disposed) {
      if (Date.now() > limit) return false;
      await sleepReal(5);
    }
    return true;
  };
  const kit = (): TestKit => {
    const k = game.testing;
    if (!k) throw new Error('[artubeplate] the scenario has not booted: call boot() first');
    return k;
  };
  const state = (): BridgeState => kit().bridge.state();

  const boot = async (): Promise<BridgeState> => {
    game = make();
    bootFailure = null;
    const run = (started = game.start().catch((e) => {
      bootFailure = e;
    }));
    let over = false;
    void run.then(() => (over = true));
    // `start()` itself returns only once the offers after the boot are answered: ready is enough.
    // An intro that waits for a tap is as far as a boot goes by itself.
    await until(() => over || !!bootFailure || waitingScreens.size > 0 || (!!game.testing && (state().ready || !!state().error)), 120_000);
    if (bootFailure) throw bootFailure;
    if (!game.testing) throw new Error('[artubeplate] the game started without its test kit');
    if (clock) await clock.flush();
    return state();
  };

  const when = async (moment: Moment, maxMs = 600_000, opts: { screens?: boolean } = {}): Promise<TimelineEvent | null> => {
    const m = matcher(moment);
    let hit: TimelineEvent | null = null;
    let ended = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (m.afterMs !== undefined) timer = setTimeout(() => (hit = recorder.last ?? null), m.afterMs);
    // A step or a phase belongs to the round in play: when that round ends without it, it never came.
    // An event is waited for across rounds (the third `round:end` of an autoplay run).
    const bounded = state().inRound && typeof moment === 'object' && !('event' in moment) && !('afterMs' in moment);
    const off = recorder.on((e) => {
      if (!hit && m.test(e)) hit = e;
      if (bounded && e.type === 'round:end') ended = true;
    });
    const limit = recorder.time() + maxMs;
    const screenDue = (): boolean => opts.screens !== false && [...waitingScreens.values()].some((t) => recorder.time() - t >= screenMs);
    const taps: Array<ReturnType<typeof setTimeout>> = [];
    for (;;) {
      const more = await until(() => !!hit || ended || screenDue() || recorder.time() >= limit, Math.max(1, limit - recorder.time()));
      if (hit || ended || !more || disposed || recorder.time() >= limit || !screenDue()) break;
      for (const id of [...waitingScreens.keys()]) waitingScreens.set(id, recorder.time()); // one tap per `screenMs`
      taps.push(setTimeout(() => {}, screenMs));
      kit().bridge.act('continue');
    }
    off();
    for (const t of taps) clearTimeout(t);
    if (timer !== null) clearTimeout(timer);
    return hit;
  };

  const idle = async (maxMs = 600_000): Promise<BridgeState> => {
    await until(() => state().idle && !state().inRound, maxMs);
    return state();
  };

  const act = (action: BridgeAction, args?: Record<string, unknown>): BridgeResult => kit().bridge.act(action, args);

  const start = async (what: CaseSelector): Promise<TestCase> => {
    const res = await kit().bridge.play(what);
    if (!res.ok || !res.case) throw new Error(`[artubeplate] the case ${JSON.stringify(what)} did not start: ${res.reason ?? 'unknown'}`);
    return res.case;
  };

  const scenario: Scenario = {
    get game() {
      return game;
    },
    rgs,
    clock,
    get kit() {
      return kit();
    },
    get bridge() {
      return kit().bridge;
    },
    recorder,
    boot,
    state,
    act,
    until,
    when,
    idle,
    advance: async (ms) => {
      if (clock) await clock.advance(ms);
      else await sleepReal(ms);
    },
    start,
    async play(what, script = {}) {
      const before = state();
      // `play(null)`: the round that is in play already, or the next one to start.
      const joining = what === null && before.inRound;
      const since = joining ? roundSeq - 1 : recorder.position;
      const roundsBefore = joining ? recorder.rounds - 1 : recorder.rounds;
      const inputs: PlayedInput[] = [];
      const due: ScriptedInput[] = [];
      const timers: Array<ReturnType<typeof setTimeout>> = [];
      const pending = (script.inputs ?? []).map((input) => ({ input, m: matcher(input.at), fired: false }));
      const fire = (input: ScriptedInput): void => {
        const times = Math.max(1, input.times ?? 1);
        const every = Math.max(0, input.everyMs ?? 0);
        for (let i = 0; i < times; i++) {
          if (every > 0 && i > 0) timers.push(setTimeout(() => due.push(input), i * every));
          else due.push(input);
        }
      };
      const off = recorder.on((e) => {
        if (e.type === 'round:start') {
          for (const p of pending) if (p.m.afterMs !== undefined && !p.fired) ((p.fired = true), timers.push(setTimeout(() => fire(p.input), p.m.afterMs)));
        }
        for (const p of pending) if (!p.fired && p.m.afterMs === undefined && p.m.test(e)) ((p.fired = true), fire(p.input));
      });
      let found: TestCase | null = null;
      let startError: string | null = null;
      try {
        if (what !== null) found = await start(what);
      } catch (e) {
        startError = e instanceof Error ? e.message : String(e);
      }
      const limit = recorder.time() + (script.maxMs ?? 600_000);
      const roundOver = (): boolean => recorder.rounds > roundsBefore && !state().inRound && state().idle;
      const noticeUp = (): BridgeNotice | undefined => (script.notice === undefined || script.notice !== null ? state().notices.find((n) => !n.busy && n.actions.length > 0) : undefined);
      screenMs = script.screenMs ?? 400;
      const screenDue = (): boolean => script.screens !== false && [...waitingScreens.values()].some((t) => recorder.time() - t >= screenMs);
      const leftAlone = new Set<number>();
      while (!startError && !disposed) {
        const more = await until(() => due.length > 0 || roundOver() || (!!noticeUp() && !leftAlone.has(noticeUp()!.id)) || screenDue() || recorder.time() >= limit, Math.max(1, limit - recorder.time()));
        if (due.length) {
          for (const input of due.splice(0)) {
            if (typeof input.do === 'function') {
              input.do(scenario);
              inputs.push({ do: 'fn', t: recorder.time(), ok: true });
            } else {
              const res = act(input.do, input.args);
              inputs.push({ do: input.do, t: recorder.time(), ok: res.ok, ...(res.reason ? { reason: res.reason } : {}) });
            }
          }
          continue;
        }
        if (roundOver()) break;
        const notice = noticeUp();
        if (notice && !leftAlone.has(notice.id)) {
          const answer = typeof script.notice === 'function' ? script.notice(notice) : (script.notice ?? 0);
          if (answer === null) leftAlone.add(notice.id);
          else act('answer', { id: notice.id, index: answer });
          continue;
        }
        if (screenDue()) {
          for (const id of [...waitingScreens.keys()]) waitingScreens.set(id, recorder.time()); // one tap per `screenMs`
          timers.push(setTimeout(() => {}, screenMs));
          act('continue');
          continue;
        }
        if (!more || recorder.time() >= limit) break;
      }
      off();
      for (const t of timers) clearTimeout(t);
      if (clock) await clock.flush();
      const timeline = recorder.export({ since });
      const round = roundsOf(timeline).find((r) => r.n > roundsBefore) ?? null;
      const audit = auditTimeline(timeline, { ...options.audit, ...script.audit, waive: { ...options.audit?.waive, ...script.audit?.waive }, limits: { ...options.audit?.limits, ...script.audit?.limits } });
      const after = state();
      const baseBet = before.bets[before.betIndex] ?? before.bet;
      const expectedWin = found ? Math.round(found.payout * baseBet * 1e6) / 1e6 : null;
      const problems = startError ? [startError] : roundProblems(round, after, expectedWin, audit);
      return { case: found, round, timeline, audit, state: after, inputs, expectedWin, problems };
    },
    async refresh() {
      recorder.mark('refresh');
      game.dispose();
      waitingScreens.clear(); // the page they were on is gone
      void started;
      if (clock) await clock.flush();
      return boot();
    },
    probe: () => ({ ...kit().bridge.probe(), timers: clock?.pending() ?? 0 }),
    timeline: (opts) => recorder.export(opts),
    audit: (opts) => auditTimeline(recorder.export(), { ...options.audit, ...opts }),
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        game?.dispose();
      } finally {
        void realDispose();
        clock?.uninstall();
      }
    },
  };

  if (options.boot !== false) await boot();
  return scenario;
}

export interface SoakSample {
  round: number;
  domNodes: number;
  timers: number;
  displayObjects: number | null;
  tickerListeners: number | null;
  heapBytes: number | null;
}

export interface SoakResult {
  rounds: number;
  samples: SoakSample[];
  /** What grew between the first quarter of the run and the last, in plain words. Empty: flat. */
  problems: string[];
}

/** What grew over a run of samples: each measure's median in the last quarter against the first. */
export function soakProblems(samples: SoakSample[], opts: { tolerance?: number } = {}): string[] {
  const problems: string[] = [];
  const q = Math.max(1, Math.floor(samples.length / 4));
  const median = (list: number[]): number => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
  const tolerance = opts.tolerance ?? 0;
  for (const key of ['domNodes', 'timers', 'displayObjects', 'tickerListeners'] as const) {
    const first = samples.slice(0, q).map((s) => s[key]).filter((v): v is number => typeof v === 'number');
    const last = samples.slice(-q).map((s) => s[key]).filter((v): v is number => typeof v === 'number');
    if (!first.length || !last.length) continue;
    const a = median(first);
    const b = median(last);
    if (b > a + Math.max(2, a * tolerance)) problems.push(`${key} grew from ${a} to ${b} over ${samples.length} rounds: something is not let go of after a round`);
  }
  return problems;
}

/**
 * Play many rounds in a row and watch what a leak would grow: DOM nodes, pending timers, display
 * objects, ticker callbacks. TRC "Long Session Stability" asks for 200 or more.
 */
export async function soak(scenario: Scenario, opts: { rounds?: number; tolerance?: number; script?: PlayScript } = {}): Promise<SoakResult> {
  const rounds = opts.rounds ?? 200;
  const samples: SoakSample[] = [];
  const problems: string[] = [];
  for (let i = 0; i < rounds; i++) {
    const before = scenario.recorder.rounds;
    const res = scenario.act('spin');
    if (!res.ok) {
      problems.push(`round ${i + 1} did not start: ${res.reason}`);
      break;
    }
    const play = await scenario.play(null, { ...opts.script, maxMs: opts.script?.maxMs ?? 300_000 });
    if (scenario.recorder.rounds === before || play.state.phase !== 'idle') {
      problems.push(`round ${i + 1} did not end`);
      break;
    }
    const p = scenario.probe();
    samples.push({ round: i + 1, domNodes: p.domNodes, timers: p.timers, displayObjects: p.displayObjects, tickerListeners: p.tickerListeners, heapBytes: p.heapBytes });
    // A long run must not fill the recorder: the soak looks at counts, not at events.
    scenario.recorder.clear();
  }
  problems.push(...soakProblems(samples, opts.tolerance !== undefined ? { tolerance: opts.tolerance } : {}));
  return { rounds: samples.length, samples, problems };
}
