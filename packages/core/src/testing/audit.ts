// The timeline audit: the timing and ordering parts of Artube's TRC, checked on what a game did.
//
// `auditTimeline(timeline)` runs a set of rules over a recorded timeline (./timeline) and returns a
// report. Each rule has an id, one line that says what must hold, and the TRC row or source it
// comes from. A game whose flow differs on purpose (an instant game with no reels, its own settle)
// waives a rule by id and says why (`GameConfig.audit.waive`): the rule is still checked and shows
// in the report as waived with that reason, so an exception is a decision someone wrote down and
// never a silent pass.
//
// Where the TRC sources give a number the rule uses it. Where they give none the limit is an
// assumption: it is listed in `ASSUMED_LIMITS`, said in the rule's `assumes`, and every one of
// them can be set per game (`GameConfig.audit.limits`).

import { roundsOf, type RoundView, type StepView, type Timeline, type TimelineEvent, type TimelineEventOf, type TimelineMeta } from './timeline';

export interface AuditLimits {
  /**
   * After a skip the part of the round it was pressed in is over within this, ms. ASSUMPTION: the
   * TRC says a round can be slam-stopped and names no time. Default 2 000.
   */
  skipHonouredMs: number;
  /**
   * No phase goes longer than this with nothing happening on the timeline, unless it waits for the
   * player (a notice with buttons, a screen marked `waits: 'player'`), ms. A long round is fine: a
   * bonus of fifty free spins keeps the timeline moving. ASSUMPTION. Default 60 000.
   */
  stuckMs: number;
  /**
   * During autoplay or free rounds a screen goes on by itself within this, ms. ASSUMPTION: the TRC
   * says such screens continue by themselves and names no time. Default 8 000.
   */
  autoContinueMs: number;
  /** The least a round may take, ms. `null` (the default): the game's own `minRoundMs`; 0: no floor. */
  minRoundMs: number | null;
  /** A spin unanswered this long shows a waiting notice, ms. From the RGS client: 5 000. */
  waitingNoticeMs: number;
  /** The waiting notice is up within this much of that moment, ms. ASSUMPTION. Default 1 000. */
  waitingNoticeSlackMs: number;
  /** The bar's WIN shows the round's win within this of the balance taking it, ms. ASSUMPTION. Default 100. */
  winBalanceGapMs: number;
  /**
   * The game can be played within this of the page opening, ms. ASSUMPTION: the TRC asks for a
   * load "without long delays" and names no time. Default 10 000.
   */
  loadMaxMs: number;
  /**
   * While it loads the game never goes this long without drawing a frame, ms. ASSUMPTION.
   * Default 2 000.
   */
  loadFrameGapMs: number;
  /** In a round the page never goes this long without drawing a frame, ms. ASSUMPTION. Default 1 000. */
  frameStallMs: number;
  /** Two amounts are the same within this. */
  moneyEpsilon: number;
}

export const DEFAULT_LIMITS: AuditLimits = {
  skipHonouredMs: 2000,
  stuckMs: 60_000,
  autoContinueMs: 8000,
  minRoundMs: null,
  waitingNoticeMs: 5000,
  waitingNoticeSlackMs: 1000,
  winBalanceGapMs: 100,
  loadMaxMs: 10_000,
  loadFrameGapMs: 2000,
  frameStallMs: 1000,
  moneyEpsilon: 1e-6,
};

/** The limits no TRC source gives a number for. Every one is a default a game may change. */
export const ASSUMED_LIMITS: ReadonlyArray<keyof AuditLimits> = ['skipHonouredMs', 'stuckMs', 'autoContinueMs', 'waitingNoticeSlackMs', 'winBalanceGapMs', 'loadMaxMs', 'loadFrameGapMs', 'frameStallMs'];

export interface AuditFinding {
  message: string;
  round?: number;
  /** When, ms on the timeline. */
  t?: number;
}

export interface AuditContext {
  timeline: Timeline;
  rounds: RoundView[];
  meta: TimelineMeta;
  limits: AuditLimits;
  /** The game's minimum round time in force: `limits.minRoundMs`, else the game's own. */
  minRoundMs: number;
}

export interface AuditRule {
  /** Stable id, `<area>.<what>`: the name a game waives it by. */
  id: string;
  /** One line: what must hold. */
  title: string;
  /** The TRC row, document or code the rule comes from. */
  source: string;
  /** The rows of Artube's checklist #2 it checks (./trc). */
  trc?: number[];
  /** The limit it takes on trust, when the sources give no number. */
  assumes?: string;
  /** `warn`: reported, never fails the audit. Default `error`. */
  level?: 'error' | 'warn';
  /**
   * Check it. `checked` is how many things the rule looked at (rounds, skips, requests): 0 means
   * the timeline had nothing for it, and the rule shows as skipped.
   */
  check(ctx: AuditContext): { checked: number; findings: AuditFinding[] };
}

export interface AuditConfig {
  /** Rules this game does not follow, by id, each with the reason. They show in the report as waived. */
  waive?: Record<string, string>;
  limits?: Partial<AuditLimits>;
}

export interface AuditOptions extends AuditConfig {
  /** The rule set. Default `DEFAULT_RULES`. */
  rules?: ReadonlyArray<AuditRule>;
  /** Rules of your own, run after the set. */
  extraRules?: ReadonlyArray<AuditRule>;
}

export type AuditStatus = 'pass' | 'fail' | 'warn' | 'waived' | 'skipped';

export interface AuditResult {
  id: string;
  title: string;
  source: string;
  trc?: number[];
  status: AuditStatus;
  /** How many things the rule looked at. */
  checked: number;
  findings: AuditFinding[];
  /** Why the game waives it (`status: 'waived'`). */
  reason?: string;
  assumes?: string;
}

export interface AuditReport {
  /** No rule failed. Waived rules and warnings do not count. */
  ok: boolean;
  rounds: number;
  results: AuditResult[];
  /** Ids of the rules that failed. */
  failed: string[];
  /** The waived rules with their reasons, and whether each would have failed. */
  waived: Array<{ id: string; reason: string; wouldFail: boolean }>;
  limits: AuditLimits;
}

const money = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(4).replace(/0+$/, ''));
const ms = (n: number): string => `${Math.round(n).toLocaleString('en-US')} ms`;
/**
 * How much of a stretch of the timeline the page spent drawing no frame (`stall` events: a busy
 * machine, a software renderer, a hidden tab). A rule that holds the game to a time takes it off:
 * a timer cannot fire, and a skip cannot land, while the page is not running.
 */
function stalled(timeline: Timeline, from: number, to: number): number {
  let total = 0;
  for (const e of timeline.events) {
    if (e.type !== 'stall') continue;
    const overlap = Math.min(e.t, to) - Math.max(e.t - e.ms, from);
    if (overlap > 0) total += overlap;
  }
  return total;
}

const isSpinResponse = (e: TimelineEvent): e is TimelineEventOf<'response'> => e.type === 'response' && e.method === 'spin';
const isSpinRequest = (e: TimelineEvent): e is TimelineEventOf<'request'> => e.type === 'request' && e.method === 'spin';

/** A round that moved money: the spin was answered and it is not a replay. */
const paid = (r: RoundView): boolean => r.answered && !r.replay;

/** The stretches of a round in which the game rightly waits for the player. */
function playerWaits(r: RoundView, upTo: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const open = new Map<number, number>();
  for (const e of r.events) {
    if (e.type === 'notice' && !e.busy && e.actions.length) open.set(e.id, e.t);
    else if (e.type === 'notice:end' && open.has(e.id)) {
      out.push([open.get(e.id)!, e.t]);
      open.delete(e.id);
    }
  }
  for (const t of open.values()) out.push([t, upTo]);
  for (const s of r.steps) if (s.data?.waits === 'player') out.push([s.start, s.end ?? upTo]);
  return out;
}

/** How much of [from, to] is covered by the spans. */
function covered(spans: Array<[number, number]>, from: number, to: number): number {
  const clipped = spans.map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as [number, number]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0;
  let edge = from;
  for (const [a, b] of clipped) {
    const start = Math.max(a, edge);
    if (b > start) {
      total += b - start;
      edge = b;
    }
  }
  return total;
}

/** Whether the bonus was marked (`ctx.turbo.feature`) at each moment of the timeline. */
function featureAt(timeline: Timeline): (t: number, seq: number) => boolean {
  const edges = timeline.events.filter((e): e is TimelineEventOf<'turbo'> => e.type === 'turbo' && e.what === 'feature');
  return (_t, seq) => {
    let on = false;
    for (const e of edges) {
      if (e.seq > seq) break;
      on = e.value === true;
    }
    return on;
  };
}

// ── the rules ────────────────────────────────────────────────────────────────────────────────

const balanceNeverAboveWallet: AuditRule = {
  id: 'balance.never-above-wallet',
  trc: [59, 60],
  title: 'During a round the balance on the bar never reads more than the last balance the server reported.',
  source: 'TRC Bet: Currency ("never more than the player has"); docs/ARTUBE_RGS.md Money',
  check({ rounds, limits }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (r.replay) continue;
      let ceiling = r.startBalance;
      for (const e of r.events) {
        if (e.type === 'response' && e.ok && typeof e.balance === 'number') ceiling = e.balance;
        else if (e.type === 'balance') {
          checked++;
          if (e.value > ceiling + limits.moneyEpsilon) findings.push({ round: r.n, t: e.t, message: `the bar showed ${money(e.value)} while the wallet held ${money(ceiling)}` });
        }
      }
    }
    return { checked, findings };
  },
};

const winBeforeBalance: AuditRule = {
  id: 'win.shown-before-balance',
  title: 'The balance takes a win only once the round has been presented (its last phase), and the bar shows the win with it.',
  source: 'docs/ARTUBE_RGS.md Money ("the bar keeps the lower of its own balance and the server\'s, then lands the real balance when Settle presents the win")',
  assumes: 'winBalanceGapMs (100 ms): how far apart the WIN readout and the balance may move',
  check({ rounds, limits }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!paid(r) || !(r.totalWin! > 0) || r.end === null) continue;
      const response = r.events.find(isSpinResponse);
      if (!response) continue;
      checked++;
      // The balance the player watched through the presentation: what the bar read at the answer.
      let shown = r.startBalance;
      let rise: TimelineEventOf<'balance'> | null = null;
      for (const e of r.events) {
        if (e.type !== 'balance') continue;
        if (e.seq <= response.seq + 1) shown = Math.min(shown, e.value);
        else if (e.value > shown + limits.moneyEpsilon) {
          rise = e;
          break;
        } else shown = Math.min(shown, e.value);
      }
      if (!rise) continue; // a balance that never takes the win is `money.settles-to-server`'s to report
      const last = r.phases[r.phases.length - 1];
      const during = [...r.phases].reverse().find((p) => p.start <= rise!.t);
      if (last && during && during !== last) {
        findings.push({ round: r.n, t: rise.t, message: `the balance went up to ${money(rise.value)} during "${during.name}", before the round's last phase "${last.name}": the player saw the win in the balance before the game showed it` });
        continue;
      }
      const winShown = r.events.find((e) => e.type === 'win' && e.target === 'win' && e.value > 0 && e.t <= rise!.t + limits.winBalanceGapMs);
      if (!winShown) findings.push({ round: r.n, t: rise.t, message: `the balance took the win of ${money(r.totalWin!)} but the bar's WIN did not show it within ${ms(limits.winBalanceGapMs)}` });
    }
    return { checked, findings };
  },
};

const moneySettles: AuditRule = {
  id: 'money.settles-to-server',
  trc: [59, 60],
  title: 'A round ends with the balance and the win the server answered with.',
  source: 'docs/ARTUBE_RGS.md Money ("The platform computes the money; show what it returns")',
  check({ rounds, limits }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!paid(r) || r.end === null || r.serverBalance === undefined) continue;
      // A reconnect in the round reads the session again: that is then the truth, not the answer.
      if (r.events.some((e) => e.type === 'response' && e.method === 'session')) continue;
      checked++;
      if (Math.abs((r.endBalance ?? NaN) - r.serverBalance) > limits.moneyEpsilon) findings.push({ round: r.n, t: r.end, message: `the round ended with ${money(r.endBalance ?? NaN)} on the bar; the server said ${money(r.serverBalance)}` });
      const wins = r.events.filter((e): e is TimelineEventOf<'win'> => e.type === 'win' && e.target === 'win');
      const lastWin = wins[wins.length - 1];
      if (!lastWin || Math.abs(lastWin.value - (r.totalWin ?? 0)) > limits.moneyEpsilon) findings.push({ round: r.n, t: r.end, message: `the bar's WIN ended at ${lastWin ? money(lastWin.value) : 'nothing'}; the server credited ${money(r.totalWin ?? 0)}` });
    }
    return { checked, findings };
  },
};

const roundAlwaysEnds: AuditRule = {
  id: 'round.always-ends',
  title: 'A round whose phase throws still ends at idle, and a round the server answered is still settled.',
  source: 'engine/roundGuard.ts (`playGuarded`); TRC Errors ("Every dialog that stops the game has a way on")',
  check({ rounds, timeline }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!r.failed) continue;
      checked++;
      const error = r.events.find((e): e is TimelineEventOf<'phase:error'> => e.type === 'phase:error');
      if (r.end === null) findings.push({ round: r.n, t: timeline.takenAt, message: `"${error?.name}" threw (${error?.message}) and the round had not ended ${ms(timeline.takenAt - (error?.t ?? r.start))} later` });
    }
    return { checked, findings };
  },
};

/** What shows a round is going on. A press, a lost frame or the network coming back is not the round moving. */
const MOVES = new Set<TimelineEvent['type']>(['phase', 'step', 'reel:stop', 'sound', 'view', 'win', 'counter', 'balance', 'report', 'notice', 'notice:end', 'request', 'response', 'hud:state', 'hud:spin', 'mark']);

const phaseNeverStuck: AuditRule = {
  id: 'phase.never-stuck',
  title: 'A round keeps moving: no phase goes longer than the limit with nothing happening, unless it waits for the player.',
  source: 'TRC Spin: State recovery; the accident list ("nothing times a stuck phase out")',
  assumes: 'stuckMs (60 000 ms): the longest a phase may go with nothing on the timeline',
  check({ rounds, limits, timeline }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      const upTo = r.end ?? timeline.takenAt;
      const waits = playerWaits(r, upTo);
      // A round may be long (free spins with dozens of steps, a cascade chain): what is measured
      // is the longest silence in a phase, not how long the phase took.
      const moves = r.events.filter((e) => MOVES.has(e.type) || (e.type === 'turbo' && e.what !== 'skip')).map((e) => e.t);
      for (const p of r.phases) {
        checked++;
        const end = p.end ?? upTo;
        const marks = [p.start, ...moves.filter((t) => t > p.start && t < end), end];
        let worst = 0;
        let at = p.start;
        for (let i = 1; i < marks.length; i++) {
          const quiet = marks[i]! - marks[i - 1]! - covered(waits, marks[i - 1]!, marks[i]!) - stalled(timeline, marks[i - 1]!, marks[i]!);
          if (quiet > worst) {
            worst = quiet;
            at = marks[i - 1]!;
          }
        }
        if (worst > limits.stuckMs) findings.push({ round: r.n, t: at, message: `nothing happened in "${p.name}" for ${ms(worst)}${p.end === null ? ', and it was still running when the timeline was taken' : ''} (limit ${ms(limits.stuckMs)})` });
      }
    }
    return { checked, findings };
  },
};

const autoplayNeverWaits: AuditRule = {
  id: 'autoplay.never-waits',
  trc: [26],
  title: 'During autoplay or free rounds no screen waits for the player: it goes on by itself.',
  source: 'TRC Free rounds: FRC Auto-play ("Screens that wait for a click continue by themselves when ctx.turbo.autoplay is true")',
  assumes: 'autoContinueMs (8 000 ms): how long such a screen may stay up',
  check({ rounds, limits, timeline }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!(r.autoplay || r.freeRound) || r.replay) continue;
      // "Stop on feature" ends the run inside the round: from there the screens wait again.
      const stopped = r.events.find((e) => (e.type === 'turbo' && e.what === 'autoplay' && e.value === false) || (e.type === 'input' && e.action === 'autoplay:stop'));
      const autoUntil = r.freeRound ? Infinity : (stopped?.t ?? Infinity);
      for (const s of r.steps) {
        if (s.kind !== 'screen' && s.data?.waits !== 'player') continue;
        if (s.start >= autoUntil) continue;
        checked++;
        const end = s.end ?? timeline.takenAt;
        if (end - s.start - stalled(timeline, s.start, end) > limits.autoContinueMs) findings.push({ round: r.n, t: s.start, message: `the screen "${s.label ?? s.kind}" stayed up for ${ms(end - s.start)} in a round that plays by itself (limit ${ms(limits.autoContinueMs)}): give it an autoContinueMs when ctx.turbo.autoplay is true` });
      }
    }
    return { checked, findings };
  },
};

const skipHonoured: AuditRule = {
  id: 'skip.honoured',
  title: 'After a skip, no step left of the part it was pressed in lasts longer than the limit.',
  source: 'TRC Spin: Spin, slam-stop, spacebar ("Use ctx.turbo.delay for every pause")',
  assumes: 'skipHonouredMs (2 000 ms): the TRC names no time for a slam-stop',
  check({ rounds, limits, timeline, minRoundMs }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      for (const at of r.skips) {
        checked++;
        // What ends the part a skip belongs to: the round, a bonus's edge, the next spin inside the
        // round (a free spin, a respin: `ctx.turbo.spin()`), or a wait for the player. A game may
        // hurry the whole bonus after one skip or only the spin it was pressed in: both pass.
        const pressed = r.events.findIndex((e) => e.type === 'turbo' && e.what === 'skip' && e.t === at);
        const boundary = r.events.find(
          (e, i) =>
            e.t >= at &&
            (e.type === 'round:end' ||
              (e.type === 'turbo' && e.what === 'feature' && e.t > at) ||
              (e.type === 'turbo' && e.what === 'spin' && i > pressed) ||
              (e.type === 'notice' && !e.busy && e.actions.length > 0) ||
              (e.type === 'step' && e.edge === 'start' && e.data?.waits === 'player')),
        );
        const until = boundary?.t ?? timeline.takenAt;
        // A market's minimum round time is not the game's to skip.
        const floor = minRoundMs > 0 ? Math.max(0, r.start + minRoundMs - at) : 0;
        const allowed = limits.skipHonouredMs + floor;
        // The part is cut where a step starts or ends, and each piece has the limit: a hurried spin
        // of five cascades and a win card is five short steps and a short card, however long they
        // are together (the math decides how many there are). A pause that ignores the skip is one
        // long piece. A game that marks no steps has one piece: the whole part.
        const cuts = [at, ...r.events.filter((e) => e.type === 'step' && e.t > at && e.t < until).map((e) => e.t), until];
        let worst = { from: at, to: until, took: 0 };
        for (let i = 1; i < cuts.length; i++) {
          const took = cuts[i]! - cuts[i - 1]! - stalled(timeline, cuts[i - 1]!, cuts[i]!);
          if (took > worst.took) worst = { from: cuts[i - 1]!, to: cuts[i]!, took };
        }
        if (worst.took > allowed) {
          // The innermost step open through the piece names it; with none, it is the round.
          const open: Array<{ id: number; name: string }> = [];
          for (const e of r.events) {
            if (e.type !== 'step' || e.t > worst.from) continue;
            if (e.edge === 'start') open.push({ id: e.id, name: e.label ?? e.kind });
            else if (open.some((o) => o.id === e.id)) open.splice(open.findIndex((o) => o.id === e.id), 1);
          }
          const what = open.length ? `"${open[open.length - 1]!.name}"` : 'the round';
          const still = !boundary && worst.to === until ? ' and was still going' : '';
          findings.push({ round: r.n, t: at, message: `a skip at ${ms(at - r.start)} into the round was not honoured: ${what} went on for ${ms(worst.took)}${still} (limit ${ms(allowed)}). A pause that does not go through ctx.turbo.delay ignores a skip.` });
        }
      }
    }
    return { checked, findings };
  },
};

const skipNotInBonus: AuditRule = {
  id: 'skip.not-in-bonus',
  title: 'A bonus is not skipped unless the game allows it (bonusSkip).',
  source: 'TRC Spin: Spin, slam-stop, spacebar ("A bonus is not slammed unless bonusSkip: true")',
  check({ timeline, meta }) {
    const findings: AuditFinding[] = [];
    const inFeature = featureAt(timeline);
    let checked = 0;
    for (const e of timeline.events) {
      if (e.type !== 'turbo' || e.what !== 'skip') continue;
      checked++;
      if (!meta.bonusSkip && inFeature(e.t, e.seq)) findings.push({ round: e.round, t: e.t, message: 'a skip landed inside the bonus of a game that does not allow skipping it' });
    }
    return { checked, findings };
  },
};

const inputLocked: AuditRule = {
  id: 'input.locked-states',
  trc: [14, 36, 61],
  title: 'The bet does not change during a round, and no spin is sent while a blocking notice is up.',
  source: 'TRC Bet: Locked during a round',
  check({ rounds, timeline }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      checked++;
      // Free rounds put the campaign's bet on and the player's own back; a reconnect reads the ladder again.
      if (r.freeRound || r.events.some((e) => e.type === 'response' && e.method === 'session')) continue;
      for (const e of r.events) if (e.type === 'bet') findings.push({ round: r.n, t: e.t, message: `the bet changed to ${money(e.value)} while the round was in play` });
    }
    const blocking = new Set<number>();
    for (const e of timeline.events) {
      if (e.type === 'notice' && e.blocking && !e.busy) blocking.add(e.id);
      else if (e.type === 'notice:end') blocking.delete(e.id);
      else if (isSpinRequest(e) && blocking.size) findings.push({ round: e.round, t: e.t, message: 'a spin was sent while a blocking notice was up' });
    }
    return { checked, findings };
  },
};

const spinNeverTwice: AuditRule = {
  id: 'spin.never-twice',
  trc: [62, 63],
  title: 'A spin is sent once a round, and after a spin with no answer nothing is sent until the session was read again.',
  source: 'TRC Spin: A spin is never sent twice; docs/ARTUBE_RGS.md Errors ("spin: never" retried)',
  check({ rounds, timeline }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      const sent = r.events.filter(isSpinRequest);
      checked += sent.length;
      if (sent.length > 1) findings.push({ round: r.n, t: sent[1]!.t, message: `the spin was sent ${sent.length} times in one round` });
    }
    let unknown: TimelineEvent | null = null;
    for (const e of timeline.events) {
      if (isSpinResponse(e) && !e.ok && (e.errorId === undefined || e.errorId === 500)) unknown = e;
      else if (e.type === 'response' && e.method === 'session' && e.ok) unknown = null;
      else if (isSpinRequest(e) && unknown) {
        findings.push({ round: e.round, t: e.t, message: `a spin was sent after one whose outcome is unknown (at ${ms(unknown.t)}) and before the session was read again` });
        unknown = null;
      }
    }
    return { checked, findings };
  },
};

const roundButton: AuditRule = {
  id: 'hud.round-button',
  title: 'The spin button waits for the server before it can stop the reels, and the bar is back at idle when the round ends.',
  source: 'engine/hud-port.ts (`spinBusy`: "no slam yet"); TRC Spin: Spin, slam-stop',
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (r.replay) continue;
      checked++;
      const response = r.events.find(isSpinResponse);
      const early = r.events.find((e) => e.type === 'hud:spin' && e.face === 'stoppable' && (!response || e.seq < response.seq));
      if (early) findings.push({ round: r.n, t: early.t, message: 'the spin button could stop the reels before the server had answered' });
      if (r.end === null) continue;
      const faces = r.events.filter((e): e is TimelineEventOf<'hud:spin'> => e.type === 'hud:spin');
      const states = r.events.filter((e): e is TimelineEventOf<'hud:state'> => e.type === 'hud:state');
      if (faces.length && faces[faces.length - 1]!.face !== 'idle') findings.push({ round: r.n, t: r.end, message: `the round ended with the spin button "${faces[faces.length - 1]!.face}"` });
      if (states.length && states[states.length - 1]!.state !== 'idle') findings.push({ round: r.n, t: r.end, message: `the round ended with the bar in "${states[states.length - 1]!.state}"` });
    }
    return { checked, findings };
  },
};

const featureClosed: AuditRule = {
  id: 'turbo.feature-edges',
  title: 'A bonus is marked at both edges: ctx.turbo.feature(true) where it starts and feature(false) before the round ends.',
  source: 'TRC Speed mode: A separate bonus speed; TRC Autoplay: stop on a special feature',
  check({ rounds, timeline }) {
    const findings: AuditFinding[] = [];
    const inFeature = featureAt(timeline);
    let checked = 0;
    for (const r of rounds) {
      if (r.end === null) continue;
      checked++;
      const end = r.events[r.events.length - 1]!;
      if (inFeature(end.t, end.seq)) findings.push({ round: r.n, t: r.end, message: 'the round ended with the bonus still marked (ctx.turbo.feature(false) was not called): the next round plays at the bonus speed and ignores a skip' });
      if (r.case?.feature && r.answered && !r.failed && !r.feature) findings.push({ round: r.n, t: r.start, message: `the book ${r.case.id} starts a feature, and ctx.turbo.feature(true) was never called: stop on feature and the bonus speed switch cannot work` });
    }
    return { checked, findings };
  },
};

const spinPerFreeSpin: AuditRule = {
  id: 'turbo.spin-per-free-spin',
  title: 'Every free spin starts with ctx.turbo.spin(), so a speed switched during one counts from the next.',
  source: 'TRC Free spins: Speed Mode Toggle During Spin, in the bonus',
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      const expected = r.case?.freeSpins ?? 0;
      if (!r.case?.feature || expected <= 0 || !r.answered || r.failed || r.end === null) continue;
      checked++;
      const calls = r.events.filter((e) => e.type === 'turbo' && e.what === 'spin').length;
      if (calls < expected) findings.push({ round: r.n, t: r.start, message: `the book ${r.case.id} plays ${expected} free spins and ctx.turbo.spin() was called ${calls} times` });
    }
    return { checked, findings };
  },
};

const reportedOnce: AuditRule = {
  id: 'round.reported-once',
  title: 'Every paid round is reported to the HUD once, with its win and its stake; a replay is never reported.',
  source: 'engine/hud-port.ts (`reportRound`): the net position and the autoplay limits count every report',
  check({ rounds, limits }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (r.end === null) continue;
      const reports = r.events.filter((e): e is TimelineEventOf<'report'> => e.type === 'report');
      if (r.replay) {
        checked++;
        if (reports.length) findings.push({ round: r.n, t: reports[0]!.t, message: 'a replayed round was reported again: it counts twice in the net position and the autoplay limits' });
        continue;
      }
      if (!r.answered) continue;
      checked++;
      if (reports.length !== 1) findings.push({ round: r.n, t: r.end, message: `the round was reported ${reports.length} times (net position and autoplay limits count every report)` });
      else if (Math.abs(reports[0]!.win - (r.totalWin ?? 0)) > limits.moneyEpsilon || (r.stake !== undefined && Math.abs(reports[0]!.stake - r.stake) > limits.moneyEpsilon))
        findings.push({ round: r.n, t: reports[0]!.t, message: `the round was reported as win ${money(reports[0]!.win)} for ${money(reports[0]!.stake)}; it was ${money(r.totalWin ?? 0)} for ${money(r.stake ?? 0)}` });
    }
    return { checked, findings };
  },
};

const minDuration: AuditRule = {
  id: 'round.min-duration',
  title: 'A round takes at least the minimum round time, where the market sets one.',
  source: 'GameConfig.minRoundMs ("a compliance floor some markets set"); the TRC names no number',
  check({ rounds, minRoundMs }) {
    const findings: AuditFinding[] = [];
    if (!(minRoundMs > 0)) return { checked: 0, findings };
    let checked = 0;
    for (const r of rounds) {
      if (!paid(r) || r.ms === null) continue;
      checked++;
      if (r.ms < minRoundMs - 1) findings.push({ round: r.n, t: r.end ?? r.start, message: `the round took ${ms(r.ms)}; the minimum is ${ms(minRoundMs)}` });
    }
    return { checked, findings };
  },
};

const maxWinNotice: AuditRule = {
  id: 'maxwin.blocking-notice',
  title: 'A win the platform capped ends with a blocking notice, after the presentation and before the round ends.',
  source: 'docs/ARTUBE_RGS.md Max win; TRC Spin: Max win',
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!r.maxWinReached || !paid(r) || r.end === null) continue;
      checked++;
      const response = r.events.find(isSpinResponse)!;
      const notice = r.events.find((e) => e.type === 'notice' && e.blocking && !e.busy && e.seq > response.seq);
      if (!notice) findings.push({ round: r.n, t: r.end, message: 'the win was capped by the platform and no blocking notice said so' });
    }
    return { checked, findings };
  },
};

const corePhases: AuditRule = {
  id: 'phases.core-money',
  title: 'The game does not replace the core\'s spin or settle phase: the money, the round report, the minimum round time and the max win notice live there.',
  source: 'engine/phases.ts; the accident list ("naming a custom phase spin or settle silently replaces the money and max win logic")',
  check({ meta }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const name of ['spin', 'settle']) {
      const phase = meta.phases.find((p) => p.name === name);
      if (!phase) continue;
      checked++;
      if (phase.origin === 'game') findings.push({ message: `the phase "${name}" is the game's own and not the core's or a subclass of it. Extend ${name === 'spin' ? 'SpinPhase' : 'SettlePhase'}, or give the phase another name and transition to "${name}".` });
    }
    return { checked, findings };
  },
};

const waitingNotice: AuditRule = {
  id: 'net.waiting-notice',
  title: 'A spin the server has not answered for 5 s shows a waiting notice.',
  source: 'rgs/network.ts (`DEFAULT_ANSWER_TIMES.slowMs` 5 000); TRC Errors: Connection loss',
  assumes: 'waitingNoticeSlackMs (1 000 ms): how soon after the 5 s the notice must be up',
  check({ timeline, limits }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    const events = timeline.events;
    for (let i = 0; i < events.length; i++) {
      const req = events[i]!;
      if (!isSpinRequest(req)) continue;
      const res = events.slice(i + 1).find(isSpinResponse);
      const answered = res?.t ?? timeline.takenAt;
      const waited = answered - req.t;
      // The notice is the client's own timer: it cannot fire while the page is not running.
      const lost = stalled(timeline, req.t, answered);
      if (waited - lost <= limits.waitingNoticeMs + limits.waitingNoticeSlackMs) continue;
      checked++;
      const deadline = req.t + limits.waitingNoticeMs + limits.waitingNoticeSlackMs + lost;
      if (!events.some((e) => e.type === 'notice' && e.busy && e.t >= req.t && e.t <= deadline)) findings.push({ round: req.round, t: req.t, message: `the spin went ${ms(waited)} without an answer and no waiting notice was up after ${ms(limits.waitingNoticeMs)}` });
    }
    return { checked, findings };
  },
};

const formattedByHud: AuditRule = {
  id: 'money.formatted-by-hud',
  title: 'A round that shows a win formats its amounts through ctx.hud.format (the session currency, rounded down).',
  source: 'TRC Bet: Currency ("Format your own amounts with ctx.hud.format")',
  level: 'warn',
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!paid(r) || !(r.totalWin! > 0)) continue;
      const shows = r.steps.filter((s) => s.kind === 'wins' || s.kind === 'bigwin');
      if (!shows.length) continue;
      checked++;
      const formats = r.events.find((e) => e.type === 'mark' && e.name === 'hud.format');
      if (!formats) findings.push({ round: r.n, t: shows[0]!.start, message: 'the round showed a win and nothing was formatted through ctx.hud.format: an amount drawn on the canvas may read differently from the bar' });
    }
    return { checked, findings };
  },
};

const artubeLoader: AuditRule = {
  id: 'loader.artube-logo',
  trc: [40],
  title: 'The Artube loading screen is on: it carries the logo the platform requires.',
  source: 'TRC Loader: Artube logo',
  check({ meta }) {
    const loader = (meta as TimelineMeta & { loader?: { artube: boolean } }).loader;
    if (!loader) return { checked: 0, findings: [] };
    return { checked: 1, findings: loader.artube ? [] : [{ message: 'the game turns the Artube loading screen off (loader.artube: false): only where the platform has agreed to that' }] };
  },
};

const debitsStake: AuditRule = {
  id: 'balance.debits-stake',
  title: 'The bet leaves the balance when the round starts, not when it ends.',
  source: 'TRC 58 Spin / Bet Button State',
  trc: [58],
  check({ rounds, limits }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!paid(r) || r.freeRound || r.stake === undefined || !(r.stake > 0)) continue;
      checked++;
      const response = r.events.find(isSpinResponse);
      const first = r.events.find((e): e is TimelineEventOf<'balance'> => e.type === 'balance');
      const want = r.startBalance - r.stake;
      if (!first || (response && first.seq > response.seq + 1)) findings.push({ round: r.n, t: r.start, message: `the balance stayed at ${money(r.startBalance)} while the round played: the bet of ${money(r.stake)} was not taken off when the round started` });
      else if (first.value > want + limits.moneyEpsilon) findings.push({ round: r.n, t: first.t, message: `the balance read ${money(first.value)} after the press; with the bet of ${money(r.stake)} off it is ${money(want)}` });
    }
    return { checked, findings };
  },
};

const frcCounter: AuditRule = {
  id: 'frc.counter',
  title: 'The free rounds counter goes down by one with every campaign round.',
  source: 'TRC 27 FRC Counter',
  trc: [27],
  check({ rounds, timeline }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    const counters = timeline.events.filter((e): e is TimelineEventOf<'counter'> => e.type === 'counter' && e.target === 'freeRounds');
    for (let i = 0; i < rounds.length; i++) {
      const r = rounds[i]!;
      if (!r.freeRound || !r.answered || r.end === null) continue;
      const startSeq = r.events[0]!.seq;
      const nextSeq = rounds[i + 1]?.events[0]?.seq ?? Infinity;
      const before = [...counters].reverse().find((c) => c.seq < startSeq);
      const after = [...counters].reverse().find((c) => c.seq > startSeq && c.seq < nextSeq);
      if (!before) continue; // the campaign started before the recording did
      checked++;
      if (!after) findings.push({ round: r.n, t: r.end, message: `the counter still read ${before.value} after a campaign round was played` });
      else if (after.value !== before.value - 1) findings.push({ round: r.n, t: after.t, message: `the counter went from ${before.value} to ${after.value} over one campaign round` });
    }
    return { checked, findings };
  },
};

/** A step that says what it is about (`ctx.timeline.step('announce', { about: 'free-spins', count })`). */
const about = (r: RoundView, what: string): StepView[] => r.steps.filter((st) => st.data?.about === what);
/** The rounds whose bonus the audit can read: the game marked a feature and names its steps. */
const featureRounds = (rounds: RoundView[]): RoundView[] => rounds.filter((r) => r.feature && r.answered && !r.failed && r.end !== null && r.steps.length > 0);
const freeSpinCounters = (r: RoundView): Array<TimelineEventOf<'counter'>> => r.events.filter((e): e is TimelineEventOf<'counter'> => e.type === 'counter' && e.target === 'freeSpins');

const fsAnnouncer: AuditRule = {
  id: 'fs.announcer',
  title: 'Free spins open with an announcer that says how many.',
  source: 'TRC 32 FS Announcer',
  trc: [32],
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of featureRounds(rounds)) {
      checked++;
      const announced = about(r, 'free-spins')[0];
      if (!announced) {
        findings.push({ round: r.n, t: r.start, message: "the bonus started with no free spins announcer on the timeline. Mark it: ctx.timeline?.step('announce', { about: 'free-spins', count })" });
        continue;
      }
      const first = freeSpinCounters(r).find((c) => c.value > 0);
      if (typeof announced.data?.count === 'number' && first && first.value !== announced.data.count) findings.push({ round: r.n, t: announced.start, message: `the announcer said ${announced.data.count} free spins and the counter started at ${first.value}` });
    }
    return { checked, findings };
  },
};

const fsCounter: AuditRule = {
  id: 'fs.counter',
  title: 'During free spins the remaining count is on screen: set before the first one, never below zero, zero at the end.',
  source: 'TRC 33 FS Counter',
  trc: [33],
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!r.feature || !r.answered || r.failed || r.end === null) continue;
      checked++;
      const counters = freeSpinCounters(r);
      const firstSpin = r.events.find((e) => e.type === 'turbo' && e.what === 'spin');
      const first = counters.find((c) => c.value > 0);
      if (!first) {
        findings.push({ round: r.n, t: r.start, message: 'the bonus played with no free spins counter (ctx.hud.setFreeSpins was never called with a count)' });
        continue;
      }
      if (firstSpin && first.seq > firstSpin.seq) findings.push({ round: r.n, t: first.t, message: 'the counter came up only after the first free spin had started' });
      const negative = counters.find((c) => c.value < 0);
      if (negative) findings.push({ round: r.n, t: negative.t, message: `the counter read ${negative.value}` });
      const last = counters[counters.length - 1]!;
      if (last.value !== 0) findings.push({ round: r.n, t: last.t, message: `the bonus ended with the counter at ${last.value}` });
    }
    return { checked, findings };
  },
};

const fsTotalWin: AuditRule = {
  id: 'fs.total-win',
  title: 'Free spins end with an announcer that shows the total win.',
  source: 'TRC 34 FS Total Win Announcer',
  trc: [34],
  check({ rounds, limits }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of featureRounds(rounds)) {
      checked++;
      const total = about(r, 'total-win')[0];
      if (!total) {
        findings.push({ round: r.n, t: r.end ?? r.start, message: "the bonus ended with no total win announcer on the timeline. Mark it: ctx.timeline?.step('screen', { about: 'total-win', amount })" });
        continue;
      }
      const amount = total.data?.amount;
      if (typeof amount !== 'number' || r.totalWin === undefined || r.maxWinReached) continue;
      const eps = Math.max(limits.moneyEpsilon, 1e-4);
      // A game whose screen shows what the free spins paid, without the spin that triggered them,
      // says so (`of: 'feature'`): that amount can be under the round's win, never over it.
      if (total.data?.of === 'feature' ? amount > r.totalWin + eps : Math.abs(amount - r.totalWin) > eps) findings.push({ round: r.n, t: total.start, message: `the total win announcer showed ${money(amount)}; the round won ${money(r.totalWin)}` });
    }
    return { checked, findings };
  },
};

const fsRetrigger: AuditRule = {
  id: 'fs.retrigger',
  title: 'Free spins won during free spins raise the counter and show an announcer.',
  source: 'TRC 35 FS Retrigger',
  trc: [35],
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!r.feature || !r.answered || r.failed || r.end === null) continue;
      const counters = freeSpinCounters(r);
      let rises = 0;
      for (let i = 1; i < counters.length; i++) if (counters[i]!.value > counters[i - 1]!.value) rises++;
      const expected = r.case?.retriggers ?? 0;
      if (!rises && !expected) continue;
      checked++;
      if (expected > 0 && rises === 0) findings.push({ round: r.n, t: r.start, message: `the book ${r.case!.id} retriggers and the free spins counter never went up` });
      if (r.steps.length && about(r, 'retrigger').length < rises) findings.push({ round: r.n, t: r.start, message: `the counter went up ${rises} time${rises === 1 ? '' : 's'} and ${about(r, 'retrigger').length} retrigger announcer${about(r, 'retrigger').length === 1 ? ' was' : 's were'} shown. Mark it: ctx.timeline?.step('announce', { about: 'retrigger', count })` });
    }
    return { checked, findings };
  },
};

const winDetails: AuditRule = {
  id: 'win.details',
  title: 'A round that wins shows what won: a win step is on its timeline.',
  source: 'TRC 66 Win Details',
  trc: [66],
  check({ rounds }) {
    const findings: AuditFinding[] = [];
    let checked = 0;
    for (const r of rounds) {
      if (!paid(r) || !(r.totalWin! > 0) || r.failed || r.end === null || !r.steps.length) continue;
      checked++;
      if (!r.steps.some((st) => st.kind === 'wins' || st.kind === 'bigwin' || st.data?.about === 'total-win')) findings.push({ round: r.n, t: r.start, message: `the round won ${money(r.totalWin!)} and no win was shown on the timeline (ctx.timeline?.step('wins'))` });
    }
    return { checked, findings };
  },
};

const soundPlays: AuditRule = {
  id: 'sound.plays',
  title: 'A winning round plays a sound.',
  source: 'TRC 53 Sound Playback',
  trc: [53],
  check({ rounds, timeline }) {
    const findings: AuditFinding[] = [];
    // No sound on the whole timeline: the game runs without its audio (a headless test).
    if (!timeline.events.some((e) => e.type === 'sound')) return { checked: 0, findings };
    let checked = 0;
    for (const r of rounds) {
      if (!paid(r) || !(r.totalWin! > 0) || r.end === null) continue;
      checked++;
      if (!r.events.some((e) => e.type === 'sound')) findings.push({ round: r.n, t: r.start, message: `the round won ${money(r.totalWin!)} without a sound` });
    }
    return { checked, findings };
  },
};

const firstAttempt: AuditRule = {
  id: 'load.first-attempt',
  title: 'The game connects on the first attempt while it loads.',
  source: 'TRC 23 Game Loading Stability; rgs/network.ts (the first connection is tried up to 5 times over about 4 s)',
  trc: [23],
  level: 'warn',
  check({ timeline }) {
    const ready = timeline.events.find((e) => e.type === 'boot' && e.stage === 'ready');
    if (!ready) return { checked: 0, findings: [] };
    const retries = timeline.events.filter((e) => e.type === 'net' && e.event === 'connecting' && e.seq < ready.seq);
    return { checked: 1, findings: retries.length ? [{ t: retries[0]!.t, message: `the first connection took ${retries.length + 1} attempts` }] : [] };
  },
};

const loadTime: AuditRule = {
  id: 'load.no-long-delay',
  title: 'The game can be played soon after the page opens, and draws frames all the while.',
  source: 'TRC 23 Game Loading Stability (no long delays)',
  trc: [23],
  assumes: 'loadMaxMs (10 000 ms) and loadFrameGapMs (2 000 ms): the TRC names no time',
  // A warning: the time is the machine's as much as the game's. A browser drawing WebGL in
  // software, or a busy machine, is slow whatever the game does.
  level: 'warn',
  check({ timeline, limits }) {
    const ready = timeline.events.find((e): e is TimelineEventOf<'boot'> => e.type === 'boot' && e.stage === 'ready');
    if (!ready || ready.sinceLoadMs === undefined) return { checked: 0, findings: [] };
    const findings: AuditFinding[] = [];
    if (ready.sinceLoadMs > limits.loadMaxMs) findings.push({ t: ready.t, message: `the game took ${ready.sinceLoadMs} ms to its first idle (limit ${limits.loadMaxMs} ms)` });
    if ((ready.longestFrameMs ?? 0) > limits.loadFrameGapMs) findings.push({ t: ready.t, message: `the game drew no frame for ${ready.longestFrameMs} ms while it loaded (limit ${limits.loadFrameGapMs} ms)` });
    return { checked: 1, findings };
  },
};

const noStall: AuditRule = {
  id: 'frames.no-stall',
  title: 'During a round the game keeps drawing: no long stretch without a frame.',
  source: 'TRC 49 Long Session (no FPS drop); TRC 23',
  trc: [49],
  assumes: 'frameStallMs (1 000 ms): the TRC names no frame time',
  // A warning, for the reason `load.no-long-delay` is one.
  level: 'warn',
  check({ timeline, rounds, limits }) {
    const stalls = timeline.events.filter((e): e is TimelineEventOf<'stall'> => e.type === 'stall' && e.round > 0 && !e.hidden);
    if (timeline.clock !== 'real') return { checked: 0, findings: [] };
    const long = stalls.filter((e) => e.ms > limits.frameStallMs);
    return { checked: rounds.length, findings: long.map((e) => ({ round: e.round, t: e.t - e.ms, message: `no frame for ${ms(e.ms)} (limit ${ms(limits.frameStallMs)})` })) };
  },
};

const stepsNamed: AuditRule = {
  id: 'timeline.steps-named',
  title: 'The game names the steps of its presentation, so the audit and the skip matrix can see them.',
  source: 'docs/TESTING.md (ctx.timeline?.step)',
  level: 'warn',
  check({ rounds }) {
    const played = rounds.filter((r) => paid(r) && r.end !== null && !r.failed);
    if (!played.length) return { checked: 0, findings: [] };
    return { checked: played.length, findings: played.some((r) => r.steps.length) ? [] : [{ message: "no round named a step: the free spins rows (32 to 35), the win details row (66) and most of the skip matrix cannot be checked. Call ctx.timeline?.step('reels' | 'wins' | 'bigwin' | 'announce' | 'screen' | …) in the Present phase." }] };
  },
};

/** The default rule set: the timing and ordering parts of Artube's TRC. */
export const DEFAULT_RULES: ReadonlyArray<AuditRule> = Object.freeze([
  balanceNeverAboveWallet,
  debitsStake,
  winBeforeBalance,
  moneySettles,
  reportedOnce,
  spinNeverTwice,
  inputLocked,
  roundButton,
  skipHonoured,
  skipNotInBonus,
  featureClosed,
  spinPerFreeSpin,
  autoplayNeverWaits,
  frcCounter,
  fsAnnouncer,
  fsCounter,
  fsTotalWin,
  fsRetrigger,
  winDetails,
  soundPlays,
  phaseNeverStuck,
  roundAlwaysEnds,
  minDuration,
  maxWinNotice,
  waitingNotice,
  corePhases,
  artubeLoader,
  firstAttempt,
  loadTime,
  noStall,
  formattedByHud,
  stepsNamed,
]);

/** A rule by its id, from the default set. */
export function auditRule(id: string): AuditRule | undefined {
  return DEFAULT_RULES.find((r) => r.id === id);
}

/**
 * Check a timeline against a rule set. What the game declared for itself (`GameConfig.audit`,
 * carried in the timeline) applies first; `options` add to it and win where both speak.
 */
export function auditTimeline(timeline: Timeline, options: AuditOptions | ReadonlyArray<AuditRule> = {}): AuditReport {
  const opts: AuditOptions = Array.isArray(options) ? { rules: options as ReadonlyArray<AuditRule> } : (options as AuditOptions);
  const declared = timeline.meta.audit ?? {};
  const limits: AuditLimits = { ...DEFAULT_LIMITS, ...declared.limits, ...opts.limits };
  const waive: Record<string, string> = { ...declared.waive, ...opts.waive };
  const rules = [...(opts.rules ?? DEFAULT_RULES), ...(opts.extraRules ?? [])];
  const rounds = roundsOf(timeline);
  const ctx: AuditContext = { timeline, rounds, meta: timeline.meta, limits, minRoundMs: limits.minRoundMs ?? timeline.meta.minRoundMs ?? 0 };
  const results: AuditResult[] = [];
  const waived: AuditReport['waived'] = [];
  for (const rule of rules) {
    let outcome: { checked: number; findings: AuditFinding[] };
    try {
      outcome = rule.check(ctx);
    } catch (e) {
      outcome = { checked: 1, findings: [{ message: `the rule itself threw: ${e instanceof Error ? e.message : String(e)}` }] };
    }
    const failing = outcome.findings.length > 0;
    const reason = waive[rule.id];
    let status: AuditStatus;
    if (reason !== undefined) {
      status = 'waived';
      waived.push({ id: rule.id, reason, wouldFail: failing });
    } else if (failing) status = rule.level === 'warn' ? 'warn' : 'fail';
    else status = outcome.checked === 0 ? 'skipped' : 'pass';
    results.push({
      id: rule.id,
      title: rule.title,
      source: rule.source,
      ...(rule.trc ? { trc: rule.trc } : {}),
      status,
      checked: outcome.checked,
      findings: outcome.findings,
      ...(reason !== undefined ? { reason } : {}),
      ...(rule.assumes ? { assumes: rule.assumes } : {}),
    });
  }
  // A waiver for a rule that does not exist is a typo that would hide nothing and help no one.
  for (const id of Object.keys(waive)) {
    if (!rules.some((r) => r.id === id)) results.push({ id, title: 'A waived rule must exist.', source: 'GameConfig.audit.waive', status: 'fail', checked: 1, findings: [{ message: `"${id}" is waived and no rule has that id` }] });
  }
  const failed = results.filter((r) => r.status === 'fail').map((r) => r.id);
  return { ok: failed.length === 0, rounds: rounds.length, results, failed, waived, limits };
}

/** The report as text: one line a rule, the findings under the ones that failed. */
export function formatAudit(report: AuditReport, opts: { all?: boolean } = {}): string {
  const mark: Record<AuditStatus, string> = { pass: 'pass  ', fail: 'FAIL  ', warn: 'warn  ', waived: 'waived', skipped: '-     ' };
  const lines: string[] = [`audit: ${report.ok ? 'ok' : `${report.failed.length} rule${report.failed.length === 1 ? '' : 's'} failed`}, ${report.rounds} round${report.rounds === 1 ? '' : 's'}`];
  for (const r of report.results) {
    if (!opts.all && (r.status === 'pass' || r.status === 'skipped')) continue;
    lines.push(`  ${mark[r.status]} ${r.id}: ${r.title}`);
    if (r.status === 'waived') lines.push(`         waived: ${r.reason}${r.findings.length ? ' (it would fail)' : ''}`);
    for (const f of r.findings.slice(0, 5)) lines.push(`         ${f.round ? `round ${f.round}: ` : ''}${f.message}`);
    if (r.findings.length > 5) lines.push(`         … and ${r.findings.length - 5} more`);
  }
  return lines.join('\n');
}

/**
 * Several audits as one: the audits of the pages of a test run, each with its own clock. A rule
 * fails when it failed anywhere, passes when it passed somewhere, and is skipped when no page had
 * what it looks at.
 */
export function mergeAudits(reports: ReadonlyArray<AuditReport>): AuditReport {
  const order: string[] = [];
  const byId = new Map<string, AuditResult>();
  const rank: Record<AuditStatus, number> = { skipped: 0, waived: 1, pass: 2, warn: 3, fail: 4 };
  for (const report of reports) {
    for (const r of report.results) {
      const have = byId.get(r.id);
      if (!have) {
        order.push(r.id);
        byId.set(r.id, { ...r, findings: [...r.findings] });
        continue;
      }
      have.checked += r.checked;
      have.findings.push(...r.findings);
      if (rank[r.status] > rank[have.status]) {
        have.status = r.status;
        if (r.reason !== undefined) have.reason = r.reason;
      }
    }
  }
  const results = order.map((id) => byId.get(id)!);
  const waived = new Map<string, { id: string; reason: string; wouldFail: boolean }>();
  for (const report of reports) for (const w of report.waived) waived.set(w.id, { ...w, wouldFail: w.wouldFail || !!waived.get(w.id)?.wouldFail });
  const failed = results.filter((r) => r.status === 'fail').map((r) => r.id);
  return { ok: failed.length === 0, rounds: reports.reduce((n, r) => n + r.rounds, 0), results, failed, waived: [...waived.values()], limits: reports[0]?.limits ?? { ...DEFAULT_LIMITS } };
}

/** Throw with the report's text when a rule failed: `assertAudit(auditTimeline(timeline))`. */
export function assertAudit(report: AuditReport): void {
  if (!report.ok) throw new Error(formatAudit(report));
}
