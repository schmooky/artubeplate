// The moment matrix: do something at every interesting moment of a round, and check that the
// round still ends in the right state with the right money.
//
// The skip matrix presses skip while the reels spin, as they stop, during the win show, a big win
// count up, an announcer, a transition, on the way into and out of a bonus, twice at once, and
// over and over through the whole round. The resize matrix turns the screen at the same moments
// (TRC "Orientation Change"). A moment is found on the timeline, so it is the same moment on every
// run and in every game: where a game names its steps (`ctx.timeline?.step('wins')`) the matrix
// reaches them, and a moment a game never has is reported as not reached, never as passed.

import type { CaseTag, TestCase } from './cases';
import type { BridgeAction } from './kit';
import type { Moment, PlayResult, Scenario, ScriptedInput } from './scenario';
import type { RoundView } from './timeline';

export interface MatrixMoment {
  id: string;
  /** In plain words, for the report. */
  title: string;
  at: Moment;
  /** The kind of round that has this moment. */
  needs: 'any' | 'win' | 'big' | 'bonus' | 'retrigger';
  /** The round to play for it, when it is one in particular (`base:144`, a scenario's name): it overrules `needs`. */
  case?: string;
  /** How many presses, and how far apart. Default: one. */
  times?: number;
  everyMs?: number;
}

const stoppable: Moment = { event: 'hud:spin', where: (e) => e.type === 'hud:spin' && e.face === 'stoppable' };

/** The moments of the skip matrix. */
export const SKIP_MOMENTS: MatrixMoment[] = [
  { id: 'before-answer', title: 'the spin is sent, the server has not answered', at: { event: 'request', where: (e) => e.type === 'request' && e.method === 'spin' }, needs: 'any' },
  { id: 'reel-spin', title: 'the reels spin, the answer is in', at: stoppable, needs: 'any' },
  { id: 'reel-stop', title: 'the first reel has stopped', at: { event: 'reel:stop' }, needs: 'any' },
  { id: 'wins', title: 'the wins show', at: { step: 'wins' }, needs: 'win' },
  { id: 'bigwin', title: 'a big win counts up', at: { step: 'bigwin' }, needs: 'big' },
  { id: 'announce', title: 'an announcer is up', at: { step: 'announce' }, needs: 'bonus' },
  { id: 'bonus-enter', title: 'the bonus starts', at: { step: 'bonus:enter' }, needs: 'bonus' },
  { id: 'transition', title: 'one scene gives way to another', at: { step: 'transition' }, needs: 'bonus' },
  { id: 'free-spin', title: 'a free spin plays', at: { step: 'spin', nth: 2 }, needs: 'bonus' },
  { id: 'retrigger', title: 'the bonus retriggers', at: { step: 'announce', nth: 2 }, needs: 'retrigger' },
  { id: 'bonus-end', title: 'the bonus ends', at: { step: 'bonus:exit' }, needs: 'bonus' },
  { id: 'settle', title: 'the round settles', at: { phase: 'settle' }, needs: 'any' },
  { id: 'double', title: 'two presses at once while the reels spin', at: stoppable, needs: 'any', times: 2 },
  { id: 'spam', title: 'a press every 40 ms from the first frame', at: { event: 'round:start' }, needs: 'win', times: 60, everyMs: 40 },
];

/** The moments at which a phone is turned (TRC "Orientation Change": during a spin, during a win animation). */
export const RESIZE_MOMENTS: MatrixMoment[] = SKIP_MOMENTS.filter((m) => ['reel-spin', 'wins', 'bigwin', 'bonus-enter', 'free-spin', 'bonus-end'].includes(m.id));

export interface MatrixRow {
  moment: string;
  title: string;
  case: string;
  /** The round got to the moment. False: the game has no such moment in this case (or does not name it). */
  reached: boolean;
  /** How many of the presses the game took. A bonus that does not allow skipping takes none: that is right. */
  taken: number;
  presses: number;
  /** How long the round took, ms. */
  ms: number | null;
  ok: boolean;
  problems: string[];
}

export interface MatrixOptions {
  /** The cases to play. Default: picked from the math (a small win, a big win, a bonus, a retrigger). */
  cases?: TestCase[];
  moments?: MatrixMoment[];
  /** What is done at the moment. Default `skip`. */
  do?: BridgeAction | ((scenario: Scenario) => void);
  /** Only these modes when the cases are picked. */
  modes?: string[];
}

const NEEDS: Record<MatrixMoment['needs'], CaseTag[]> = { any: ['small', 'no-win', 'bonus', 'dead-bonus'], win: ['small', 'big', 'bonus'], big: ['big', 'max'], bonus: ['bonus', 'retrigger', 'dead-bonus'], retrigger: ['retrigger'] };

/** The case of a list that has the moment: the first whose tags fit. */
export function caseFor(cases: TestCase[], needs: MatrixMoment['needs']): TestCase | null {
  for (const tag of NEEDS[needs]) {
    const found = cases.find((c) => c.tags.includes(tag) && (needs !== 'big' || !c.feature || tag === 'max'));
    if (found) return found;
  }
  return null;
}

async function run(scenario: Scenario, moments: MatrixMoment[], options: MatrixOptions): Promise<MatrixRow[]> {
  const cases = options.cases ?? (await scenario.bridge.cases(options.modes ? { modes: options.modes } : {}));
  const rows: MatrixRow[] = [];
  for (const moment of moments) {
    const c = moment.case !== undefined ? { id: moment.case } : caseFor(cases, moment.needs);
    if (!c) {
      rows.push({ moment: moment.id, title: moment.title, case: '-', reached: false, taken: 0, presses: 0, ms: null, ok: true, problems: [] });
      continue;
    }
    await scenario.idle();
    const input: ScriptedInput = { at: moment.at, do: options.do ?? 'skip', ...(moment.times ? { times: moment.times } : {}), ...(moment.everyMs ? { everyMs: moment.everyMs } : {}) };
    const result: PlayResult = await scenario.play(c.id, { inputs: [input] });
    rows.push({
      moment: moment.id,
      title: moment.title,
      case: c.id,
      reached: result.inputs.length > 0,
      taken: result.inputs.filter((i) => i.ok).length,
      presses: result.inputs.length,
      ms: result.round?.ms ?? null,
      ok: result.problems.length === 0,
      problems: result.problems,
    });
  }
  return rows;
}

/**
 * The moments a played round names itself: every kind of step on its timeline, the first time it
 * came and the last. A game whose round is a chain of steps of its own (cascades, a multiplier
 * trail, respins) plays the round once, and gets a matrix row for each without listing them:
 *
 *   const { round } = await s.play('retrigger');
 *   const rows = await skipMatrix(s, { moments: momentsOf(round!) });
 */
export function momentsOf(round: RoundView, id?: string): MatrixMoment[] {
  const play = id ?? round.case?.id;
  const counts = new Map<string, number>();
  for (const step of round.steps) counts.set(step.kind, (counts.get(step.kind) ?? 0) + 1);
  const out: MatrixMoment[] = [];
  for (const [kind, n] of counts) {
    const base = { needs: 'any' as const, ...(play !== undefined ? { case: play } : {}) };
    out.push({ ...base, id: `step:${kind}`, title: `the step "${kind}" starts`, at: { step: kind } });
    if (n > 1) out.push({ ...base, id: `step:${kind}:last`, title: `the last "${kind}" of ${n} starts`, at: { step: kind, nth: n } });
  }
  return out;
}

/**
 * Press skip at every moment of `SKIP_MOMENTS` and check each round ends right. A row is `ok`
 * when the round ended at idle with the server's balance and win and the timeline audit passed;
 * `reached: false` says the game never got to that moment.
 */
export function skipMatrix(scenario: Scenario, options: MatrixOptions = {}): Promise<MatrixRow[]> {
  return run(scenario, options.moments ?? SKIP_MOMENTS, options);
}

/**
 * Turn the screen at every moment of `RESIZE_MOMENTS`. Headless this fires the window's `resize`
 * (the Playwright suite really changes the viewport); pass `do` for anything else.
 */
export function resizeMatrix(scenario: Scenario, options: MatrixOptions = {}): Promise<MatrixRow[]> {
  const turn = (): void => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as { innerWidth: number; innerHeight: number };
    try {
      const { innerWidth, innerHeight } = w;
      Object.defineProperty(w, 'innerWidth', { configurable: true, writable: true, value: innerHeight });
      Object.defineProperty(w, 'innerHeight', { configurable: true, writable: true, value: innerWidth });
    } catch {
      /* a window whose size cannot be set still hears the event */
    }
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('orientationchange'));
  };
  return run(scenario, options.moments ?? RESIZE_MOMENTS, { ...options, do: options.do ?? turn });
}

/** The matrix as text, one row a line. */
export function formatMatrix(rows: MatrixRow[]): string {
  return rows
    .map((r) => {
      const status = !r.reached ? 'not reached' : r.ok ? 'ok' : 'FAIL';
      const head = `  ${status.padEnd(11)} ${r.moment.padEnd(14)} ${r.case.padEnd(12)} ${r.reached ? `${r.taken}/${r.presses} taken, ${r.ms === null ? 'did not end' : `${Math.round(r.ms)} ms`}` : r.title}`;
      return r.problems.length ? `${head}\n${r.problems.map((p) => `      ${p}`).join('\n')}` : head;
    })
    .join('\n');
}
