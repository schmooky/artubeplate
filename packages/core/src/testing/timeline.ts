// The round timeline: what happened in a round, as typed, timestamped events on one line of time.
//
// One recorder per game. It is not there at all unless a test or a dev build asks for it (the core
// then wraps its own seams, see ./instrument), so a production game pays nothing for it. A game
// adds its own moments through `ctx.timeline?.step('wins')` and `ctx.timeline?.mark('my-thing')`.
//
// A timeline is plain data (`recorder.export()` is JSON): assert on it, diff two of them, draw it,
// or hand it to `auditTimeline` (./audit), which checks the timing and ordering rules of Artube's
// TRC on it.

import type { HudStateName } from '../engine/hud-port';
import type { AuditConfig } from './audit';

export const TIMELINE_VERSION = 1;

/** What the player (or a test standing in for the player) did. */
export type InputAction =
  | 'spin'
  | 'stop'
  | 'skip'
  | 'buy'
  | 'boost'
  | 'bet'
  | 'autoplay:start'
  | 'autoplay:stop'
  | 'hold:start'
  | 'hold:stop'
  | 'menu'
  | 'turbo'
  | 'notice'
  | 'continue'
  | 'click'
  | 'key';

/**
 * A stretch of the presentation a game names itself. The names below are the ones the skip matrix
 * and the review page know; any other string is kept as it is.
 *
 * - `reels`: the reels spin and land (ends when the last reel has stopped)
 * - `wins`: lines, ways or clusters show
 * - `bigwin`: a big win counts up
 * - `announce`: an announcer or banner holds the screen
 * - `transition`: one scene gives way to another
 * - `intro`: the game's intro screen
 * - `bonus:enter` / `bonus:exit`: the way into and out of a bonus
 * - `screen`: a screen that waits for the player (`data.waits: 'player'`) or for a timer
 * - `spin`: one spin inside the round (a free spin, a respin)
 */
export type StepKind = 'reels' | 'wins' | 'bigwin' | 'announce' | 'transition' | 'intro' | 'bonus:enter' | 'bonus:exit' | 'screen' | 'spin' | (string & {});

/** What a forced round is expected to be, from the math (see ./cases). */
export interface CaseFacts {
  id: string;
  mode: string;
  row: number;
  /** The payout, as a multiple of the base bet. */
  payout: number;
  tier?: string;
  feature?: boolean;
  freeSpins?: number;
  retriggers?: number;
  /** The scenario's name, when the game named the round, and its one line. */
  name?: string;
  about?: string;
  label?: string;
}

interface Base {
  /** Position in the recording, from 1. */
  seq: number;
  /** Milliseconds since the recording started. */
  t: number;
  /** The round the event belongs to, from 1; 0 between rounds and before the first one. */
  round: number;
}

export type TimelineEventBody =
  | { type: 'input'; action: InputAction; accepted: boolean; via: 'hud' | 'bridge' | 'test' | 'auto'; detail?: string; x?: number; y?: number }
  | { type: 'request'; method: 'spin' | 'session' | 'balance' | 'activateFreeRoundCampaign'; mode?: string; betIndex?: number | null }
  | {
      type: 'response';
      method: 'spin' | 'session' | 'balance' | 'activateFreeRoundCampaign';
      ok: boolean;
      /** How long the answer took. */
      ms: number;
      roundId?: string;
      mode?: string;
      bet?: number;
      totalWin?: number;
      balance?: number;
      multiplier?: number;
      maxWinReached?: boolean;
      errorId?: number;
      message?: string;
    }
  | { type: 'round:start'; balance: number; replay: boolean; autoplay: boolean; freeRound: boolean }
  | {
      type: 'round:end';
      /** How long the round took, start to idle. */
      ms: number;
      balance: number;
      /** The spin was sent and answered. */
      answered: boolean;
      /** A phase threw on the way. */
      failed: boolean;
      mode?: string;
      stake?: number;
      totalWin?: number;
      /** The balance the server answered with. */
      serverBalance?: number;
      freeRound?: boolean;
      replay?: boolean;
    }
  | { type: 'phase'; name: string; from: string }
  | { type: 'phase:error'; name: string; message: string }
  | { type: 'hud:state'; state: HudStateName }
  | { type: 'hud:spin'; face: 'idle' | 'busy' | 'stoppable' }
  | { type: 'hud:lock'; locked: boolean }
  | { type: 'balance'; value: number }
  | { type: 'bet'; value: number; index: number }
  | { type: 'win'; target: 'win' | 'totalWin' | 'lastWin'; value: number }
  | { type: 'counter'; target: 'freeSpins' | 'freeRounds'; value: number }
  | { type: 'report'; win: number; stake: number }
  | { type: 'notice'; id: number; title?: string; message: string; blocking: boolean; busy: boolean; actions: string[] }
  | { type: 'notice:end'; id: number; answer: number }
  | { type: 'error'; code: string }
  | { type: 'turbo'; what: 'skip' | 'feature' | 'spin' | 'level' | 'autoplay' | 'freeRounds'; value?: number | boolean; scope?: string }
  | { type: 'step'; kind: StepKind; edge: 'start' | 'end'; id: number; label?: string; data?: Record<string, unknown> }
  | { type: 'reel:stop'; reel: number }
  | { type: 'sound'; kind: 'play' | 'music' | 'stopMusic' | 'loop' | 'ambience'; name?: string; bus?: string }
  | { type: 'view'; hook: 'onSpinStart' | 'onSpinAbort' | 'slamStop' | 'onFreeze'; value?: boolean }
  | { type: 'net'; event: string; detail?: string }
  | {
      type: 'boot';
      stage: 'error' | 'playable' | 'ready';
      title?: string;
      message?: string;
      /** `ready`: from the page's navigation start to the first idle, ms (a real browser only). */
      sinceLoadMs?: number;
      /** `ready`: the longest gap between two animation frames while the game loaded, ms. */
      longestFrameMs?: number;
      /** `ready`: animation frames drawn while the game loaded. */
      frames?: number;
    }
  /** The page drew no frame for `ms`, up to now: a busy main thread, a slow renderer, or (`hidden`) a tab in the background. */
  | { type: 'stall'; ms: number; hidden?: boolean }
  | { type: 'case'; facts: CaseFacts }
  | { type: 'mark'; name: string; data?: Record<string, unknown> };

export type TimelineEvent = Base & TimelineEventBody;
export type TimelineEventType = TimelineEvent['type'];
export type TimelineEventOf<K extends TimelineEventType> = Extract<TimelineEvent, { type: K }>;

/** Facts about the game the audit needs beside the events. */
export interface TimelineMeta {
  game?: string;
  transport?: 'mock' | 'artube';
  /** `config.minRoundMs`, 0 when the game sets none. */
  minRoundMs: number;
  /** `config.bonusSkip`. */
  bonusSkip: boolean;
  turboSpeeds: number[];
  autoplayGapMs: number;
  /** The machine's phases. `core` is the kit's own class, `extends-core` a subclass of it, `game` anything else. */
  phases: Array<{ name: string; origin: 'core' | 'extends-core' | 'game' }>;
  /** What the game declares for the audit (`GameConfig.audit`): waived rules and limits. */
  audit?: AuditConfig;
  /** The loading screens the game asked for. `artube: false`: the platform's own screen is off. */
  loader?: { artube: boolean };
}

export interface Timeline {
  version: typeof TIMELINE_VERSION;
  /** `virtual`: recorded on the scenario runner's clock, so durations are exact and repeatable. */
  clock: 'real' | 'virtual';
  startedAt: string;
  meta: TimelineMeta;
  /** Events the ring buffer let go of before these. */
  dropped: number;
  /** The recorder's clock when the timeline was taken, ms: how long an open phase has run. */
  takenAt: number;
  events: TimelineEvent[];
}

/** What a game's phases and scene are handed (`ctx.timeline`): a few calls, no types to import. */
export interface RoundTimeline {
  /** A point in time with a name of your own. */
  mark(name: string, data?: Record<string, unknown>): void;
  /** A stretch of the presentation: call the returned function when it is over. */
  step(kind: StepKind, data?: Record<string, unknown> & { label?: string }): () => void;
  /**
   * `step` around a promise: `await timeline.during('reels', scene.land(board))`. Only on a
   * timeline you know is there. `ctx.timeline?.during('reels', scene.land(board))` never calls
   * `scene.land` when the recorder is off, which is every release build.
   */
  during<T>(kind: StepKind, work: Promise<T> | (() => Promise<T>), data?: Record<string, unknown> & { label?: string }): Promise<T>;
  /** One reel has stopped. */
  reelStop(reel: number): void;
}

export const DEFAULT_META: TimelineMeta = { minRoundMs: 0, bonusSkip: false, turboSpeeds: [1, 0.4, 0.12], autoplayGapMs: 250, phases: [] };

export interface TimelineRecorderOptions {
  /** Milliseconds, monotonic. Default `performance.now()`. */
  now?: () => number;
  clock?: 'real' | 'virtual';
  /** Most events kept; the oldest go first, and the round in play is kept whole. Default 20 000. */
  limit?: number;
  meta?: Partial<TimelineMeta>;
}

const realNow = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class TimelineRecorder implements RoundTimeline {
  private events: TimelineEvent[] = [];
  private seq = 0;
  private stepId = 0;
  private dropped = 0;
  private readonly now: () => number;
  private readonly t0: number;
  private readonly limit: number;
  private readonly listeners = new Set<(e: TimelineEvent) => void>();
  private startedAt = new Date().toISOString();
  readonly clock: 'real' | 'virtual';
  /** The round new events are filed under, 0 between rounds (the instrumenting code moves it). */
  round = 0;
  /** Rounds started so far. */
  rounds = 0;
  meta: TimelineMeta;

  constructor(opts: TimelineRecorderOptions = {}) {
    this.now = opts.now ?? realNow;
    this.t0 = this.now();
    this.clock = opts.clock ?? 'real';
    this.limit = Math.max(100, opts.limit ?? 20_000);
    this.meta = { ...DEFAULT_META, ...opts.meta };
  }

  /**
   * Drop the oldest events. The round in play stays whole however long it is (a bonus of dozens of
   * free spins, each a chain of cascades): a round cut in the middle could not be audited. Only a
   * round that runs away, past five times the limit, is cut.
   */
  private trim(): void {
    let cut = this.events.length - this.limit;
    if (this.round > 0 && this.events.length < this.limit * 5) {
      let first = this.events.findIndex((e) => e.round === this.round);
      // The case the round was armed with sits just before it, with the press that started it.
      for (let i = first - 1; i >= 0 && i >= first - 16 && this.events[i]!.round === 0; i--) {
        if (this.events[i]!.type === 'case') {
          first = i;
          break;
        }
      }
      if (first >= 0) cut = Math.min(cut, first);
    }
    if (cut <= 0) return;
    this.events.splice(0, cut);
    this.dropped += cut;
  }

  /** Milliseconds since the recording started. */
  time(): number {
    return Math.round((this.now() - this.t0) * 1000) / 1000;
  }

  record<E extends TimelineEventBody>(body: E): Base & E {
    const event = { seq: ++this.seq, t: this.time(), round: this.round, ...body };
    this.events.push(event as unknown as TimelineEvent);
    if (this.events.length > this.limit) this.trim();
    for (const fn of [...this.listeners]) {
      try {
        fn(event as unknown as TimelineEvent);
      } catch {
        /* a listener never breaks the game */
      }
    }
    return event;
  }

  mark(name: string, data?: Record<string, unknown>): void {
    this.record({ type: 'mark', name, ...(data ? { data } : {}) });
  }

  step(kind: StepKind, data?: Record<string, unknown> & { label?: string }): () => void {
    const id = ++this.stepId;
    const { label, ...rest } = data ?? {};
    const extra = Object.keys(rest).length ? { data: rest } : {};
    this.record({ type: 'step', kind, edge: 'start', id, ...(label ? { label } : {}), ...extra });
    let open = true;
    return () => {
      if (!open) return;
      open = false;
      this.record({ type: 'step', kind, edge: 'end', id, ...(label ? { label } : {}) });
    };
  }

  async during<T>(kind: StepKind, work: Promise<T> | (() => Promise<T>), data?: Record<string, unknown> & { label?: string }): Promise<T> {
    const end = this.step(kind, data);
    try {
      return await (typeof work === 'function' ? work() : work);
    } finally {
      end();
    }
  }

  reelStop(reel: number): void {
    this.record({ type: 'reel:stop', reel });
  }

  /** Hear every event as it is recorded. Returns the unsubscribe. */
  on(fn: (e: TimelineEvent) => void): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /** The last event recorded, if any. */
  get last(): TimelineEvent | undefined {
    return this.events[this.events.length - 1];
  }

  /** The number of the last event recorded (0 before the first). */
  get position(): number {
    return this.seq;
  }

  /** The recording as data. `since`: only events after that `seq`; `round`: only that round's. */
  export(opts: { since?: number; round?: number } = {}): Timeline {
    let events = this.events;
    if (opts.since !== undefined) events = events.filter((e) => e.seq > opts.since!);
    if (opts.round !== undefined) events = events.filter((e) => e.round === opts.round);
    return {
      version: TIMELINE_VERSION,
      clock: this.clock,
      startedAt: this.startedAt,
      meta: structuredCloneSafe(this.meta),
      dropped: this.dropped,
      takenAt: this.time(),
      events: events.map((e) => ({ ...e })),
    };
  }

  /** Forget what was recorded so far. The clock and the round counter go on. */
  clear(): void {
    this.events = [];
    this.dropped = 0;
  }
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// ── reading a timeline ───────────────────────────────────────────────────────────────────────

/** A step with both its edges, or still open when the timeline was taken. */
export interface StepView {
  id: number;
  kind: StepKind;
  label?: string;
  data?: Record<string, unknown>;
  start: number;
  /** null: still running when the timeline was taken. */
  end: number | null;
  round: number;
}

/** One phase's stay: from its start to the next phase's. */
export interface PhaseView {
  name: string;
  start: number;
  /** null: the machine was still in it when the timeline was taken. */
  end: number | null;
}

/** One round, read out of the timeline. */
export interface RoundView {
  n: number;
  start: number;
  /** null: the round had not ended when the timeline was taken. */
  end: number | null;
  ms: number | null;
  events: TimelineEvent[];
  /** The spin was sent. */
  requested: boolean;
  /** The spin was answered with a round. */
  answered: boolean;
  /** A phase threw. */
  failed: boolean;
  replay: boolean;
  autoplay: boolean;
  freeRound: boolean;
  mode?: string;
  stake?: number;
  totalWin?: number;
  /** The balance the server answered with (the win is in it). */
  serverBalance?: number;
  /** The balance on the bar when the round started. */
  startBalance: number;
  /** The balance on the bar when the round ended. */
  endBalance?: number;
  maxWinReached: boolean;
  phases: PhaseView[];
  steps: StepView[];
  /** When a skip landed (`ctx.turbo.skip()` ran), ms. */
  skips: number[];
  /** `ctx.turbo.feature(true)` was called in it. */
  feature: boolean;
  /** What the math says the round is, when it was forced by a case. */
  case?: CaseFacts;
}

/** Pair up the step edges of a list of events. */
export function stepsOf(events: readonly TimelineEvent[]): StepView[] {
  const open = new Map<number, StepView>();
  const out: StepView[] = [];
  for (const e of events) {
    if (e.type !== 'step') continue;
    if (e.edge === 'start') {
      const s: StepView = { id: e.id, kind: e.kind, start: e.t, end: null, round: e.round, ...(e.label ? { label: e.label } : {}), ...(e.data ? { data: e.data } : {}) };
      open.set(e.id, s);
      out.push(s);
    } else {
      const s = open.get(e.id);
      if (s) s.end = e.t;
    }
  }
  return out;
}

/** The rounds of a timeline, in order. A round cut off at the front (the ring buffer) is left out. */
export function roundsOf(timeline: Timeline): RoundView[] {
  const byRound = new Map<number, TimelineEvent[]>();
  for (const e of timeline.events) {
    if (e.round <= 0) continue;
    const list = byRound.get(e.round);
    if (list) list.push(e);
    else byRound.set(e.round, [e]);
  }
  // A case is recorded when the round is armed, so it sits before the round it names.
  let armed: CaseFacts | undefined;
  const cases = new Map<number, CaseFacts>();
  for (const e of timeline.events) {
    if (e.type === 'case') armed = e.facts;
    else if (e.type === 'round:start' && armed) {
      cases.set(e.round, armed);
      armed = undefined;
    }
  }
  const out: RoundView[] = [];
  for (const [n, events] of [...byRound].sort((a, b) => a[0] - b[0])) {
    const start = events.find((e): e is TimelineEventOf<'round:start'> => e.type === 'round:start');
    if (!start) continue;
    const end = events.find((e): e is TimelineEventOf<'round:end'> => e.type === 'round:end');
    const response = events.find((e): e is TimelineEventOf<'response'> => e.type === 'response' && e.method === 'spin');
    const phases: PhaseView[] = [];
    for (const e of events) {
      if (e.type !== 'phase') continue;
      const prev = phases[phases.length - 1];
      if (prev && prev.end === null) prev.end = e.t;
      phases.push({ name: e.name, start: e.t, end: null });
    }
    // The round ends at idle: idle's own stay is not part of it.
    const last = phases[phases.length - 1];
    if (end && last && last.name === 'idle') phases.pop();
    const facts = cases.get(n);
    out.push({
      n,
      start: start.t,
      end: end ? end.t : null,
      ms: end ? end.ms : null,
      events,
      requested: events.some((e) => e.type === 'request' && e.method === 'spin'),
      answered: !!response?.ok,
      failed: events.some((e) => e.type === 'phase:error'),
      replay: start.replay,
      autoplay: start.autoplay,
      freeRound: start.freeRound,
      startBalance: start.balance,
      maxWinReached: !!response?.maxWinReached,
      phases,
      steps: stepsOf(events),
      skips: events.filter((e) => e.type === 'turbo' && e.what === 'skip').map((e) => e.t),
      feature: events.some((e) => e.type === 'turbo' && e.what === 'feature' && e.value === true),
      ...(end?.mode !== undefined ? { mode: end.mode } : response?.mode !== undefined ? { mode: response.mode } : {}),
      ...(end?.stake !== undefined ? { stake: end.stake } : {}),
      ...(end?.totalWin !== undefined ? { totalWin: end.totalWin } : response?.totalWin !== undefined ? { totalWin: response.totalWin } : {}),
      ...(end?.serverBalance !== undefined ? { serverBalance: end.serverBalance } : response?.balance !== undefined ? { serverBalance: response.balance } : {}),
      ...(end ? { endBalance: end.balance } : {}),
      ...(facts ? { case: facts } : {}),
    });
  }
  return out;
}

/** The timeline's last moment, ms. */
export function timelineEnd(timeline: Timeline): number {
  return timeline.events.length ? timeline.events[timeline.events.length - 1]!.t : 0;
}

/**
 * One line per event, for a log or a failed assertion:
 * `  1204.0  r3  phase         present  (from spin)`.
 */
export function formatTimeline(timeline: Timeline, opts: { round?: number; types?: TimelineEventType[] } = {}): string {
  const lines: string[] = [];
  for (const e of timeline.events) {
    if (opts.round !== undefined && e.round !== opts.round) continue;
    if (opts.types && !opts.types.includes(e.type)) continue;
    lines.push(`${e.t.toFixed(1).padStart(9)}  r${String(e.round).padEnd(3)} ${e.type.padEnd(12)} ${describeEvent(e)}`);
  }
  return lines.join('\n');
}

/** What an event says, without its time and round. */
export function describeEvent(e: TimelineEvent): string {
  switch (e.type) {
    case 'input':
      return `${e.action}${e.detail ? ` ${e.detail}` : ''} via ${e.via}${e.accepted ? '' : ' (not taken)'}`;
    case 'request':
      return `${e.method}${e.mode ? ` ${e.mode}` : ''}${e.betIndex !== undefined ? ` betIndex ${e.betIndex}` : ''}`;
    case 'response':
      return e.ok ? `${e.method} ok in ${e.ms} ms${e.totalWin !== undefined ? `, win ${e.totalWin}, balance ${e.balance}` : ''}` : `${e.method} failed in ${e.ms} ms${e.errorId ? ` (${e.errorId})` : ''}: ${e.message ?? ''}`;
    case 'round:start':
      return `balance ${e.balance}${e.replay ? ', replay' : ''}${e.autoplay ? ', autoplay' : ''}${e.freeRound ? ', free round' : ''}`;
    case 'round:end':
      return `${e.ms} ms, balance ${e.balance}${e.totalWin !== undefined ? `, win ${e.totalWin}` : ''}${e.failed ? ', a phase threw' : ''}${e.answered ? '' : ', no round played'}`;
    case 'phase':
      return `${e.name}  (from ${e.from || 'boot'})`;
    case 'phase:error':
      return `${e.name}: ${e.message}`;
    case 'hud:state':
      return e.state;
    case 'hud:spin':
      return e.face;
    case 'hud:lock':
      return e.locked ? 'locked' : 'unlocked';
    case 'balance':
      return String(e.value);
    case 'bet':
      return `${e.value} (index ${e.index})`;
    case 'win':
      return `${e.target} ${e.value}`;
    case 'counter':
      return `${e.target} ${e.value}`;
    case 'report':
      return `win ${e.win}, stake ${e.stake}`;
    case 'notice':
      return `${e.busy ? 'busy' : e.blocking ? 'blocking' : 'notice'}: ${e.title ?? e.message}`;
    case 'notice:end':
      return `answer ${e.answer}`;
    case 'error':
      return e.code;
    case 'turbo':
      return `${e.what}${e.value !== undefined ? ` ${e.value}` : ''}${e.scope ? ` (${e.scope})` : ''}`;
    case 'step':
      return `${e.kind} ${e.edge}${e.label ? ` "${e.label}"` : ''}`;
    case 'reel:stop':
      return `reel ${e.reel}`;
    case 'sound':
      return `${e.kind}${e.name ? ` ${e.name}` : ''}${e.bus ? ` on ${e.bus}` : ''}`;
    case 'view':
      return `${e.hook}${e.value !== undefined ? ` ${e.value}` : ''}`;
    case 'net':
      return `${e.event}${e.detail ? ` ${e.detail}` : ''}`;
    case 'boot':
      return `${e.stage}${e.title ? `: ${e.title}` : ''}${e.sinceLoadMs !== undefined ? ` ${Math.round(e.sinceLoadMs)} ms after the page opened` : ''}${e.longestFrameMs !== undefined ? `, longest frame gap ${Math.round(e.longestFrameMs)} ms` : ''}`;
    case 'stall':
      return `no frame for ${e.ms} ms${e.hidden ? ' (the tab was hidden)' : ''}`;
    case 'case':
      return `${e.facts.id} (${e.facts.payout}x)`;
    case 'mark':
      return e.name;
  }
}
