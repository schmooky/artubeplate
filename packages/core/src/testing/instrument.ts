// Wiring a round machine to a timeline recorder.
//
// The recorder is switched on from the outside: this module wraps the seams a round already goes
// through (the machine's `transition`, the HUD port, the turbo clock, the transport, the stores,
// the audio port, the view's hooks) on the one game it is handed. Nothing in the engine knows
// about it, so a game that is not being recorded runs the exact code it always ran.
//
// `createArtubeGame` calls this in dev and test builds; the headless scenario runner (./scenario)
// calls it on its own rig. Both get the same events.

import type { FSM, Phase, PhaseContext } from '../engine/fsm';
import type { HudPort, HudStateName, NoticeRequest } from '../engine/hud-port';
import { IdlePhase, PresentPhase, SettlePhase, SpinPhase } from '../engine/phases';
import type { RgsEventName, RgsTransport } from '../rgs/network';
import { rgsErrorFrom } from '../rgs/errors';
import type { TimelineMeta, TimelineRecorder } from './timeline';

type AnyFn = (...args: never[]) => unknown;

/** Replace `obj[key]` with a wrapper around it; the undo puts the original back. */
function wrap<O extends object, K extends keyof O>(obj: O | null | undefined, key: K, make: (orig: O[K]) => O[K], undo: Array<() => void>): void {
  if (!obj) return;
  const orig = obj[key];
  if (typeof orig !== 'function') return;
  const own = Object.prototype.hasOwnProperty.call(obj, key);
  try {
    obj[key] = make((orig as unknown as AnyFn).bind(obj) as unknown as O[K]);
  } catch {
    return; // a frozen object: it goes unrecorded
  }
  undo.push(() => {
    try {
      if (own) obj[key] = orig;
      else delete obj[key];
    } catch {
      /* nothing to put back */
    }
  });
}

/** Where each phase of a machine comes from: the kit's own class, a subclass of it, or the game. */
export function phaseOrigins(phases: ReadonlyArray<{ name: string }>): TimelineMeta['phases'] {
  const core: Record<string, unknown> = { idle: IdlePhase, spin: SpinPhase, present: PresentPhase, settle: SettlePhase };
  const byName = new Map<string, { name: string }>();
  for (const p of phases) byName.set(p.name, p); // a later phase of the same name wins, as in the FSM
  return [...byName.values()].map((p) => {
    const cls = core[p.name] as (new () => unknown) | undefined;
    const origin = cls && p.constructor === cls ? 'core' : cls && p instanceof cls ? 'extends-core' : 'game';
    return { name: p.name, origin };
  });
}

/** What a notice on screen is, for the bridge. */
export interface OpenNotice {
  id: number;
  request: NoticeRequest;
  /** Answer it as the player would (the index of the action; -1 dismisses). */
  answer(index: number): void;
}

export interface InstrumentedRound {
  /** Take every wrapper off again. */
  dispose(): void;
  /** The notices that are up, oldest first. */
  notices(): OpenNotice[];
  /** The last state the bar was put in. */
  hudState(): HudStateName | null;
  /** The round button's face. */
  spinFace(): 'idle' | 'busy' | 'stoppable';
  /** A round is in play (the machine has left idle). */
  inRound(): boolean;
}

export interface InstrumentTargets<T = unknown, V = unknown, P = unknown> {
  recorder: TimelineRecorder;
  fsm: FSM<T, V, P>;
  ctx: PhaseContext<T, V, P>;
  /** The machine's phases, for the audit's "does the game replace spin or settle". */
  phases?: ReadonlyArray<Phase<T, V, P>>;
  /** The free rounds counter is recorded elsewhere (the kit taps the HUD it is written on). */
  counters?: boolean;
}

const NET_EVENTS: RgsEventName[] = ['reconnecting', 'reconnected', 'closed', 'sessionClosed', 'replaced', 'waiting', 'balanceChanged', 'connecting'] as RgsEventName[];

/**
 * Record everything a round does on `recorder`. Call it once the context is bound and before the
 * first `transition('idle')`.
 */
export function instrumentRound<T, V, P>(targets: InstrumentTargets<T, V, P>): InstrumentedRound {
  const { recorder: rec, fsm, ctx } = targets;
  const undo: Array<() => void> = [];
  const stores = ctx.stores;
  let roundOpen = false;
  let roundStart = 0;
  let roundBefore: unknown = null;
  let roundFailed = false;
  let hudState: HudStateName | null = null;
  let face: 'idle' | 'busy' | 'stoppable' = 'idle';
  const thrown = new WeakSet<object>();
  const notices: OpenNotice[] = [];
  let noticeId = 0;

  if (targets.phases) rec.meta.phases = phaseOrigins(targets.phases);
  rec.meta.minRoundMs = ctx.config.minRoundMs ?? 0;
  rec.meta.bonusSkip = !!ctx.config.bonusSkip;
  rec.meta.autoplayGapMs = ctx.config.autoplayGapMs ?? 250;
  if (ctx.config.turboSpeeds?.length) rec.meta.turboSpeeds = [...ctx.config.turboSpeeds];
  rec.meta.transport = ctx.network.kind;
  rec.meta.game ??= ctx.config.title;
  if (ctx.config.audit) rec.meta.audit = ctx.config.audit;

  // ── the machine: phases, and the rounds they make up ─────────────────────────────────────────
  /** The round that is on its way into idle, by its number; 0 when none is. */
  let closing = 0;
  const close = (): void => {
    roundOpen = false;
    closing = 0;
    const r = ctx.round;
    const answered = r !== null && r !== roundBefore;
    const now = rec.time();
    rec.record({
      type: 'round:end',
      ms: Math.round((now - roundStart) * 1000) / 1000,
      balance: stores.balance.balance.get(),
      answered,
      failed: roundFailed,
      ...(r && (answered || r.replay) ? { mode: r.mode, stake: r.stake, totalWin: r.totalWin, serverBalance: r.balance, freeRound: r.freeRound, replay: !!r.replay } : {}),
    });
    rec.round = 0;
  };
  wrap(
    fsm,
    'transition',
    (orig) =>
      async function transition(name: string): Promise<void> {
        const from = fsm.current;
        // The next round starts from inside idle (an autoplay run after a slam, a campaign) before
        // the transition to idle has returned: the round that is ending ends here, not later.
        if (roundOpen && closing === rec.rounds && from === 'idle' && name !== 'idle') close();
        // A round is the machine's trip away from idle: a spin, a buy, a replay.
        if (!roundOpen && from === 'idle' && name !== 'idle') {
          roundOpen = true;
          roundFailed = false;
          roundBefore = ctx.round;
          rec.round = ++rec.rounds;
          roundStart = rec.time();
          const replay = name !== 'spin' && !!ctx.round?.replay;
          rec.record({ type: 'round:start', balance: stores.balance.balance.get(), replay, autoplay: safe(() => ctx.hud.autoplay.active(), false), freeRound: stores.frc.active });
        }
        rec.record({ type: 'phase', name, from });
        // What idle does as it enters (the bar back to idle, the lock off) is still the round's.
        const closes = roundOpen && name === 'idle' ? rec.rounds : 0;
        if (closes) closing = closes;
        try {
          await orig(name);
        } catch (e) {
          // One error passes every `transition` on its way up: it is recorded where it was thrown.
          if (roundOpen) roundFailed = true;
          if (typeof e !== 'object' || e === null || !thrown.has(e)) {
            if (typeof e === 'object' && e !== null) thrown.add(e);
            rec.record({ type: 'phase:error', name, message: e instanceof Error ? e.message : String(e) });
          }
          throw e;
        } finally {
          if (closes && roundOpen && closing === closes) close();
        }
      } as typeof orig,
    undo,
  );

  // ── the stores: what the bar shows ───────────────────────────────────────────────────────────
  undo.push(stores.balance.balance.subscribe((value) => rec.record({ type: 'balance', value })));
  undo.push(stores.balance.bet.subscribe((value) => rec.record({ type: 'bet', value, index: stores.balance.betIndex.get() })));
  undo.push(stores.balance.lastWin.subscribe((value) => rec.record({ type: 'win', target: 'lastWin', value })));

  // ── the HUD port: every write the round makes to the bar ─────────────────────────────────────
  const hud = ctx.hud as HudPort;
  wrap(hud, 'setWin', (orig) => (n) => (rec.record({ type: 'win', target: 'win', value: n }), orig(n)), undo);
  wrap(hud, 'setTotalWin', (orig) => (n) => (rec.record({ type: 'win', target: 'totalWin', value: n }), orig(n)), undo);
  wrap(hud, 'setFreeSpins', (orig) => (n) => (rec.record({ type: 'counter', target: 'freeSpins', value: n }), orig(n)), undo);
  // The core writes the campaign counter on the HUD itself (`counters`): a port that is not that HUD is tapped here.
  if (!targets.counters) wrap(hud, 'setFreeRounds', (orig) => (n) => (rec.record({ type: 'counter', target: 'freeRounds', value: n }), orig(n)), undo);
  wrap(
    hud,
    'setHudState',
    (orig) => (s) => {
      hudState = s;
      rec.record({ type: 'hud:state', state: s });
      orig(s);
    },
    undo,
  );
  const spinFace = (key: 'spinBusy' | 'spinStoppable' | 'spinIdle', to: typeof face): void =>
    wrap(
      hud,
      key,
      (orig) => () => {
        face = to;
        rec.record({ type: 'hud:spin', face: to });
        orig();
      },
      undo,
    );
  spinFace('spinBusy', 'busy');
  spinFace('spinStoppable', 'stoppable');
  spinFace('spinIdle', 'idle');
  wrap(hud, 'reportRound', (orig) => (win, stake) => (rec.record({ type: 'report', win, stake }), orig(win, stake)), undo);
  wrap(hud, 'showRgsError', (orig) => (code, opts) => (rec.record({ type: 'error', code }), orig(code, opts)), undo);
  wrap(hud, 'lock', (orig) => () => (rec.record({ type: 'hud:lock', locked: true }), orig()), undo);
  wrap(hud, 'unlock', (orig) => () => (rec.record({ type: 'hud:lock', locked: false }), orig()), undo);
  // Amounts the game draws itself go through `format`: the first one of a round is noted.
  let formattedIn = -1;
  wrap(
    hud,
    'format',
    (orig) =>
      ((...args: Parameters<HudPort['format']>) => {
        if (roundOpen && formattedIn !== rec.rounds) {
          formattedIn = rec.rounds;
          rec.mark('hud.format');
        }
        return orig(...args);
      }) as HudPort['format'],
    undo,
  );
  let hideNotice: () => void = () => {};
  wrap(
    hud,
    'notice',
    (orig) => (req) => {
      const id = ++noticeId;
      rec.record({ type: 'notice', id, message: req.message, blocking: !!req.blocking || !!req.busy, busy: !!req.busy, actions: (req.actions ?? (req.busy ? [] : [{ label: 'OK' }])).map((a) => a.label), ...(req.title ? { title: req.title } : {}) });
      return new Promise<number>((resolve, reject) => {
        let done = false;
        const finish = (answer: number): void => {
          if (done) return;
          done = true;
          const i = notices.indexOf(entry);
          if (i >= 0) notices.splice(i, 1);
          rec.record({ type: 'notice:end', id, answer });
          resolve(answer);
        };
        const entry: OpenNotice = {
          id,
          request: req,
          // The test answers first, then the dialog is taken down (which settles the HUD's own promise as dismissed).
          answer: (index) => {
            finish(index);
            hideNotice();
          },
        };
        notices.push(entry);
        orig(req).then(finish, (e) => {
          const i = notices.indexOf(entry);
          if (i >= 0) notices.splice(i, 1);
          reject(e);
        });
      });
    },
    undo,
  );
  hideNotice = () => safe(() => hud.hideNotice(), undefined);

  // ── the turbo clock: skips, the bonus's edges, the pace ──────────────────────────────────────
  const turbo = ctx.turbo as unknown as {
    skip?: () => void;
    feature?: (active: boolean) => void;
    spin?: () => void;
    setLevel?: (index: number, scope?: string) => void;
    setAutoplay?: (active: boolean) => void;
    setFreeRounds?: (active: boolean) => void;
    inFeature?: boolean;
    autoplay?: boolean;
  };
  wrap(turbo, 'skip', (orig) => () => (rec.record({ type: 'turbo', what: 'skip' }), orig!()), undo);
  let inFeature = !!turbo.inFeature;
  wrap(
    turbo,
    'feature',
    (orig) => (active: boolean) => {
      if (active !== inFeature) {
        inFeature = active;
        rec.record({ type: 'turbo', what: 'feature', value: active });
      }
      orig!(active);
    },
    undo,
  );
  wrap(turbo, 'spin', (orig) => () => (rec.record({ type: 'turbo', what: 'spin' }), orig!()), undo);
  const levels: Record<string, number> = {};
  wrap(
    turbo,
    'setLevel',
    (orig) => (index: number, scope = 'base') => {
      if (levels[scope] !== index) {
        // The first write only says where the switches stand; it is recorded when a level is on.
        if (levels[scope] !== undefined || index !== 0) rec.record({ type: 'turbo', what: 'level', value: index, scope });
        levels[scope] = index;
      }
      orig!(index, scope);
    },
    undo,
  );
  let auto = false;
  wrap(
    turbo,
    'setAutoplay',
    (orig) => (active: boolean) => {
      if (active !== auto) rec.record({ type: 'turbo', what: 'autoplay', value: (auto = active) });
      orig!(active);
    },
    undo,
  );
  let free = false;
  wrap(
    turbo,
    'setFreeRounds',
    (orig) => (active: boolean) => {
      if (active !== free) rec.record({ type: 'turbo', what: 'freeRounds', value: (free = active) });
      orig!(active);
    },
    undo,
  );

  // ── the transport: every request and its answer ──────────────────────────────────────────────
  const net = ctx.network as RgsTransport;
  const call = <K extends 'spin' | 'session' | 'balance' | 'activateFreeRoundCampaign'>(method: K): void =>
    wrap(
      net,
      method,
      (orig) =>
        (async (...args: unknown[]) => {
          const req = method === 'spin' ? (args[0] as { gameMode?: string; betIndex?: number | null } | undefined) : undefined;
          rec.record({ type: 'request', method, ...(req?.gameMode !== undefined ? { mode: req.gameMode } : {}), ...(req ? { betIndex: req.betIndex ?? null } : {}) });
          const t = rec.time();
          const took = (): number => Math.round((rec.time() - t) * 1000) / 1000;
          try {
            const res = (await (orig as unknown as (...a: unknown[]) => Promise<unknown>)(...args)) as Record<string, unknown> | null;
            if (method === 'spin' && res) {
              const r = res as { roundId?: string; gameMode?: string; bet?: number; totalWin?: number; balance?: number; maxWinReached?: boolean; spinResult?: { winMultiplier?: number } };
              rec.record({
                type: 'response',
                method,
                ok: true,
                ms: took(),
                ...(r.roundId !== undefined ? { roundId: r.roundId } : {}),
                ...(r.gameMode !== undefined ? { mode: r.gameMode } : {}),
                ...(r.bet !== undefined ? { bet: r.bet } : {}),
                ...(r.totalWin !== undefined ? { totalWin: r.totalWin } : {}),
                ...(r.balance !== undefined ? { balance: r.balance } : {}),
                ...(r.spinResult?.winMultiplier !== undefined ? { multiplier: r.spinResult.winMultiplier } : {}),
                maxWinReached: !!r.maxWinReached,
              });
            } else {
              const balance = (res as { balance?: unknown } | null)?.balance;
              rec.record({ type: 'response', method, ok: true, ms: took(), ...(typeof balance === 'number' ? { balance } : {}) });
            }
            return res;
          } catch (e) {
            const err = rgsErrorFrom(e, method);
            rec.record({ type: 'response', method, ok: false, ms: took(), message: err.message, ...(err.errorId !== undefined ? { errorId: err.errorId } : {}) });
            throw e;
          }
        }) as unknown as RgsTransport[K],
      undo,
    );
  call('spin');
  call('session');
  call('balance');
  call('activateFreeRoundCampaign');
  for (const event of NET_EVENTS) {
    try {
      undo.push(
        net.on(event, (payload) => {
          const p = payload as { on?: boolean; balance?: number; retrying?: boolean } | undefined;
          const detail = p?.on !== undefined ? (p.on ? 'on' : 'off') : p?.balance !== undefined ? String(p.balance) : p?.retrying ? 'retrying' : undefined;
          rec.record({ type: 'net', event, ...(detail ? { detail } : {}) });
        }),
      );
    } catch {
      /* a transport that does not know the event */
    }
  }

  // ── sound, where the port is there ───────────────────────────────────────────────────────────
  const audio = ctx.audio;
  wrap(audio, 'play', (orig) => (name, opts) => (rec.record({ type: 'sound', kind: 'play', name, ...(opts?.bus ? { bus: opts.bus } : {}) }), orig(name, opts)), undo);
  wrap(audio, 'music', (orig) => (name, opts) => (rec.record({ type: 'sound', kind: 'music', name }), orig(name, opts)), undo);
  wrap(audio, 'stopMusic', (orig) => (opts) => (rec.record({ type: 'sound', kind: 'stopMusic' }), orig(opts)), undo);
  wrap(audio, 'loop', (orig) => ((name, opts) => (rec.record({ type: 'sound', kind: 'loop', name, ...(opts?.bus ? { bus: opts.bus } : {}) }), orig!(name, opts))) as typeof orig, undo);
  wrap(audio, 'ambience', (orig) => ((name, opts) => (rec.record({ type: 'sound', kind: 'ambience', name }), orig!(name, opts))) as typeof orig, undo);

  // ── the view's hooks, as the core calls them ─────────────────────────────────────────────────
  const view = ctx.view as { onSpinStart?: () => void; onSpinAbort?: () => void; slamStop?: () => void; onFreeze?: (frozen: boolean) => void } | null;
  if (view && typeof view === 'object') {
    wrap(view, 'onSpinStart', (orig) => () => (rec.record({ type: 'view', hook: 'onSpinStart' }), orig!()), undo);
    wrap(view, 'onSpinAbort', (orig) => () => (rec.record({ type: 'view', hook: 'onSpinAbort' }), orig!()), undo);
    wrap(view, 'slamStop', (orig) => () => (rec.record({ type: 'view', hook: 'slamStop' }), orig!()), undo);
    wrap(view, 'onFreeze', (orig) => (frozen: boolean) => (rec.record({ type: 'view', hook: 'onFreeze', value: frozen }), orig!(frozen)), undo);
  }

  return {
    dispose() {
      for (const u of undo.splice(0).reverse()) u();
    },
    notices: () => [...notices],
    hudState: () => hudState,
    spinFace: () => face,
    inRound: () => roundOpen,
  };
}

function safe<R>(fn: () => R, fallback: R): R {
  try {
    return fn();
  } catch {
    return fallback;
  }
}
