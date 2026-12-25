// The coverage checklist: "analyse the math completely" as a list the tool fills in by itself.
//
// Thirteen lines, each `pass`, `warn`, `fail` or `skip` with one line of reason: the upload
// checks, every mode analysed, the RTP adds up, the RTP is inside Artube's range, the lookup
// tables and the books agree, every feature seen, every bonus feature can be bought, the max win
// reached and verified, the rules have their inputs, every mode worth its price, enough books to
// trust the step by step numbers, sessions simulated, and the analyzer's own sums. Three of them
// are rows of Artube's TRC (68, 39, 43 and 44): the same checks `math validate` runs. When every
// line passes, the analysis is complete. A line that warns or fails about the whole game (not
// one mode) also makes a finding, so the verdict and `--fail-on` see it.

import { baseMode, costOfFeature, modeKind } from './core';
import { odds, plain, share as percent } from './headline';
import { trcRtpRange, type TrcCheckId } from '../math/trc';
import type { ValidationReport } from '../math/types';
import type { ContractResult, CoverageItem, Issue, ModeReport, Status } from './types';

export const COVERAGE_IDS = ['contract', 'modes', 'rtp', 'rtpRange', 'books', 'features', 'featureBuy', 'maxWin', 'rulesInputs', 'price', 'trust', 'sessions', 'selfCheck'] as const;
export type CoverageId = (typeof COVERAGE_IDS)[number];

export interface CoverageInput {
  modes: ModeReport[];
  /** Every mode the manifest declares. Empty: unknown (an old report), the analysed modes count as all. */
  manifestModes?: string[];
  contract?: ContractResult;
  /** Sessions asked for each mode. 0: the session level was switched off. */
  sessions: number;
}

const LABEL: Record<CoverageId, string> = {
  contract: 'Passes the Hub upload checks',
  modes: 'Every mode analysed',
  rtp: 'The RTP adds up',
  rtpRange: "RTP inside Artube's 95% to 98% (TRC row 68)",
  books: 'Lookup tables and books agree',
  features: 'Every feature seen',
  featureBuy: 'Every bonus feature can be bought (TRC row 39)',
  maxWin: 'Max win reached and verified',
  rulesInputs: 'The rules have their inputs (TRC rows 43 and 44)',
  price: 'Every mode worth its price',
  trust: 'Enough books to trust the step by step numbers',
  sessions: 'Sessions simulated',
  selfCheck: "The analyzer's own sums hold",
};

const firstSentence = (s: string): string => /^(.*?[.!?])(\s|$)/.exec(s)?.[1] ?? s;
const names = (list: string[]): string => list.map((n) => `"${n}"`).join(', ');
const nOf = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/** The checks each line reads. Every other check of a mode belongs to `selfCheck`. */
const RTP_CHECKS = ['T1', 'L7', 'L8', 'L12'];
const TRUST_CHECKS = ['T2', 'T3'];
/** A failure of one of these is an error of the calculation; of the others, a doubt about a fit. */
const HARD_CHECKS = ['T4', 'T6', 'L13', 'L33', 'L34', 'L39'];

type Line = { status: Status; reason: string; issue?: Pick<Issue, 'id' | 'feel' | 'knob'> & { message?: string } };

function contract(c: ContractResult | undefined): Line {
  if (!c) return { status: 'skip', reason: 'Not run here. `artubeplate math analyze` runs them for you; from the library, pass the result of `validateArtifact` as `contract`.' };
  if (!c.ok || c.errors.length)
    return { status: 'fail', reason: `${nOf(c.errors.length, 'error')}: ${c.errors[0] ?? 'the set is not valid.'}${c.errors.length > 1 ? ' Run `artubeplate math validate` for the rest.' : ''}`, issue: { id: 'contract', message: `\`math validate\` fails: ${c.errors[0] ?? 'the set is not valid.'}${c.errors.length > 1 ? ` And ${nOf(c.errors.length - 1, 'more error')}.` : ''}`, feel: 'Nothing for the player yet: the Hub rejects the upload.', knob: 'Run `artubeplate math validate` on the folder and correct every error it lists.' } };
  if (c.warnings.length) return { status: 'warn', reason: `No error, ${nOf(c.warnings.length, 'warning')} from \`math validate\`. ${c.warnings.length > 1 ? 'The first: ' : ''}${firstSentence(c.warnings[0]!)}`, issue: { id: 'contract-warning', message: `\`math validate\` warns: ${c.warnings[0]}${c.warnings.length > 1 ? ` And ${nOf(c.warnings.length - 1, 'more warning')}.` : ''}`, feel: 'Legal, and worth a second look before the upload.', knob: 'Decide each warning of `artubeplate math validate` before the upload: correct it, or have a named person accept it.' } };
  return { status: 'pass', reason: 'The file set, the weights rules, the books envelope and the exact RTP all pass `math validate`.' };
}

/**
 * Row 68 of the TRC, from the analysed modes themselves: the same rule as `math validate`. Its
 * findings belong to the RTP headline number (`rtp-range`, `rtp-declared`, `rtp-drift`).
 */
function rtpRange(i: CoverageInput): Line {
  const check = trcRtpRange(i.modes.filter((m) => m.books > 0).map((m) => ({ name: m.name, declaredRtp: m.payout.declaredRtp * 100, actualRtp: m.payout.rtp * 100 })));
  return { status: check.status, reason: check.reason };
}

/** A row of the TRC that needs the manifest and every book: taken from the validation. */
function fromValidation(c: ContractResult | undefined, id: TrcCheckId, issue: NonNullable<Line['issue']>): Line {
  const check = c?.trc?.find((x) => x.id === id);
  if (!check) return { status: 'skip', reason: 'Not run here. `artubeplate math analyze` runs it for you; from the library, pass `contractFrom(await validateArtifact(source))` as `contract`.' };
  return { status: check.status, reason: check.reason, ...(check.status === 'warn' || check.status === 'fail' ? { issue } : {}) };
}

const FEATURE_BUY = {
  id: 'trc-feature-buy',
  feel: "The player cannot buy a feature the game has, and Artube's review asks for a purchase option for each bonus feature.",
  knob: 'Give each bonus feature its own mode of type Purchase whose rounds all start it, priced to return the RTP of the base game. If the reader does not see the feature of a purchase mode, describe its events with --reader.',
};
const RULES_INPUTS = {
  id: 'trc-rules-inputs',
  feel: "The paytable or the rules leave out something the player, and Artube's review, look for.",
  knob: 'Add the fields named here to settings.config in index.json (your generator writes it), then run `artubeplate math validate` again.',
};

/** The result of `validateArtifact` as the checklist reads it. The same message in several modes is one line. */
export function contractFrom(v: Pick<ValidationReport, 'ok' | 'issues' | 'trc'>): ContractResult {
  const lines = (level: 'error' | 'warn'): string[] => {
    const byText = new Map<string, string[]>();
    for (const i of v.issues) if (i.level === level) byText.set(i.message, [...(byText.get(i.message) ?? []), ...(i.mode ? [i.mode] : [])]);
    return [...byText].map(([message, modes]) => (modes.length ? `${modes.join(', ')}: ${message}` : message));
  };
  return { ok: v.ok, errors: lines('error'), warnings: lines('warn'), ...(v.trc ? { trc: v.trc } : {}) };
}

function everyMode(i: CoverageInput): Line {
  const analysed = i.modes.map((m) => m.name);
  const declared = i.manifestModes?.length ? i.manifestModes : analysed;
  const missing = declared.filter((n) => !analysed.includes(n));
  const empty = i.modes.filter((m) => m.books === 0).map((m) => m.name);
  if (empty.length) return { status: 'fail', reason: `${names(empty)} ${empty.length === 1 ? 'has' : 'have'} no books.`, issue: { id: 'mode-empty', feel: 'A mode the player can pick has no outcome.', knob: 'Write the books and the weights of the mode, or remove it from the manifest.' } };
  if (missing.length) return { status: 'warn', reason: `${analysed.length} of ${declared.length} modes analysed. Left out: ${names(missing)}.`, issue: { id: 'modes-missing', feel: 'Unknown: part of the game was not analysed.', knob: 'Run the analysis again without --mode before you call it complete.' } };
  return { status: 'pass', reason: `All ${nOf(declared.length, 'mode')} of the manifest: ${i.modes.map((m) => `${m.name} (${modeKind(m) === 'base' ? 'base game' : modeKind(m) === 'ante' ? 'ante bet' : 'feature buy'}, ${plain(m.price)}×)`).join(', ')}.` };
}

function rtp(i: CoverageInput): Line {
  const bad: string[] = [];
  for (const m of i.modes) for (const c of m.checks) if (RTP_CHECKS.includes(c.id) && c.pass === false) bad.push(`${m.name}: ${c.detail}`);
  if (bad.length) return { status: 'fail', reason: bad.join(' ') };
  const split = i.modes.every((m) => m.checks.some((c) => c.id === 'L12'));
  const list = i.modes.map((m) => `${m.name} ${percent(m.payout.rtp)}`).join(', ');
  return { status: 'pass', reason: `${list}: each within 0.5 points of its declared RTP${split ? ', and base game + feature = total in every mode' : ''}.` };
}

function books(i: CoverageInput): Line {
  const bad: string[] = [];
  let total = 0;
  for (const m of i.modes) {
    total += m.books;
    const e = m.events;
    if (!e) {
      if (m.books > 0) bad.push(`"${m.name}" has no events the reader understands, so only its payouts are analysed.`);
      continue;
    }
    if (e.unexplainedBooks > 0) bad.push(`In ${nOf(e.unexplainedBooks, 'book')} of "${m.name}" the events do not add up to the payout of the row.`);
    if (e.unreadableBooks > 0) bad.push(`${nOf(e.unreadableBooks, 'book')} of "${m.name}" cannot be read.`);
    if (e.featureWithoutSpins > 0) bad.push(`${nOf(e.featureWithoutSpins, 'book')} of "${m.name}" ${e.featureWithoutSpins === 1 ? 'starts' : 'start'} the feature and ${e.featureWithoutSpins === 1 ? 'has' : 'have'} no free spins.`);
  }
  if (bad.length) return { status: 'warn', reason: bad.join(' ') };
  return { status: 'pass', reason: `${nOf(total, 'book')} read. In every one the events add up to the payout of its row in the lookup table.` };
}

/** A feature in fewer books than this is seen, and not described. */
const FEW_FEATURE_BOOKS = 30;

function features(i: CoverageInput): Line {
  const read = i.modes.filter((m) => m.events);
  if (!read.length) return { status: 'skip', reason: 'The books carry no events the reader understands: a feature cannot be seen.' };
  const withFeature = read.filter((m) => m.events!.featureBooks > 0);
  if (!withFeature.length) return { status: 'skip', reason: 'No book starts a feature. If the game has one, tell the reader how it starts (--reader).' };
  const without = read.filter((m) => m.events!.featureBooks === 0).map((m) => m.name);
  const few = withFeature.filter((m) => m.events!.featureBooks < FEW_FEATURE_BOOKS);
  const mechanics = [...new Set(read.flatMap((m) => m.prospect?.channels.map((c) => c.mechanic) ?? []))];
  const seen = `The feature is in ${withFeature.map((m) => `${nOf(m.events!.featureBooks, 'book')} of ${m.name}`).join(', ')}.${mechanics.length ? ` Mechanics in the books: ${mechanics.join(', ')}.` : ''}`;
  if (without.length) return { status: 'warn', reason: `No book of ${names(without)} starts the feature. ${seen}`, issue: { id: 'feature-unseen', feel: 'Unknown: the books of a mode never show the feature.', knob: 'Add books with the feature to the mode, or check the trigger in the reader (--reader).' } };
  if (few.length) return { status: 'warn', reason: `Seen in too few books to describe it: ${few.map((m) => `${m.events!.featureBooks} of ${m.name}`).join(', ')} (${FEW_FEATURE_BOOKS} or more are needed). ${seen}`, issue: { id: 'feature-thin', feel: 'Unknown: too few features to say how one feels.', knob: 'Simulate more books, so that each mode holds at least a few hundred features.' } };
  return { status: 'pass', reason: seen };
}

function maxWin(i: CoverageInput): Line {
  const withBooks = i.modes.filter((m) => m.books > 0);
  if (!withBooks.length) return { status: 'skip', reason: 'No mode has books.' };
  const top = withBooks.reduce((a, b) => (b.payout.maxWin > a.payout.maxWin ? b : a));
  const cap = top.payout.winCap;
  const largest = `The largest payout is ${plain(top.payout.maxWin)}× in "${top.name}" (${odds(top.payout.maxWinProbability)} rounds)`;
  const above = withBooks.filter((m) => m.payout.booksAboveCap > 0);
  if (above.length) return { status: 'fail', reason: `${above.map((m) => `${nOf(m.payout.booksAboveCap, 'book')} of "${m.name}"`).join(', ')} ${above.length === 1 && above[0]!.payout.booksAboveCap === 1 ? 'pays' : 'pay'} more than the cap of ${plain(cap)}×. ${largest}.` };
  if (cap === null) return { status: 'warn', reason: `The config states no max win (settings.config.maxWin). ${largest}.`, issue: { id: 'no-cap', feel: 'The rules name no largest win.', knob: 'State the max win in settings.config.maxWin, and pay no book above it.' } };
  const at = withBooks.filter((m) => m.payout.booksAtCap > 0);
  if (at.length) return { status: 'pass', reason: `The cap of ${plain(cap)}× is paid by ${at.map((m) => `${nOf(m.payout.booksAtCap, 'book')} of ${m.name} (${odds(m.payout.maxWinProbability)} rounds)`).join(', ')}. No book pays more.` };
  return { status: 'warn', reason: `No book pays the stated cap of ${plain(cap)}×. ${largest}.`, issue: { id: 'cap-not-reached', feel: 'The rules promise a win the game cannot pay.', knob: 'Lower settings.config.maxWin to the largest payout in the books, or add books that pay the cap.' } };
}

function price(i: CoverageInput): Line {
  const base = baseMode(i.modes);
  const others = i.modes.filter((m) => m !== base);
  if (!base || !others.length) return { status: 'skip', reason: 'One mode: no price to compare.' };
  const bad: string[] = [];
  const good: string[] = [];
  for (const m of others) {
    const kind = modeKind(m);
    const gap = Math.abs(m.payout.rtp - base.payout.rtp);
    if (gap > 0.005 + 1e-9) bad.push(`"${m.name}" returns ${percent(m.payout.rtp)} against ${percent(base.payout.rtp)} in "${base.name}".`);
    const cost = costOfFeature(m);
    const baseCost = costOfFeature(base);
    if (kind === 'ante' && cost !== null && baseCost !== null) {
      if (cost > baseCost * (1 + 1e-9)) bad.push(`One feature costs ${plain(cost)} bets in "${m.name}" and ${plain(baseCost)} in "${base.name}": the dearer round buys no cheaper feature.`);
      else good.push(`one feature costs ${plain(cost)} bets in ${m.name} against ${plain(baseCost)} in ${base.name}`);
    }
    if (kind === 'buy' && m.events) {
      if (m.events.triggerRate < 1 - 1e-9) bad.push(`${percent(1 - m.events.triggerRate)} of the purchases of "${m.name}" start no feature.`);
      else good.push(`every purchase of ${m.name} starts the feature`);
    }
  }
  if (bad.length) return { status: 'warn', reason: bad.join(' ') };
  return { status: 'pass', reason: `Every mode returns within 0.5 points of "${base.name}" (${percent(base.payout.rtp)})${good.length ? `; ${good.join('; ')}` : ''}.` };
}

function trust(i: CoverageInput): Line {
  const deep = i.modes.filter((m) => m.belief);
  if (!deep.length) return { status: 'skip', reason: 'No mode has events: there are no step by step numbers.' };
  const thin = deep.filter((m) => m.belief!.smallGroupShare > 0.1 || m.checks.some((c) => TRUST_CHECKS.includes(c.id) && c.pass === false));
  if (!thin.length) return { status: 'pass', reason: `${deep.map((m) => `${m.name} ${nOf(m.books, 'book')}`).join(', ')}: the belief laws hold, and small groups of books carry under 10% of the news.` };
  return {
    status: 'warn',
    reason: `${thin.map((m) => `${m.name} has ${nOf(m.books, 'book')}`).join(', ')}: up to ${percent(Math.max(...thin.map((m) => m.belief!.smallGroupShare)))} of the news of a round rests on groups of under ${thin[0]!.belief!.minGroupBooks} books. The payout numbers are exact; the round and session details are a sketch.`,
  };
}

function sessions(i: CoverageInput): Line {
  if (!(i.sessions > 0)) return { status: 'skip', reason: 'Switched off (--sessions 0): there is no session number.' };
  const without = i.modes.filter((m) => !m.sessions).map((m) => m.name);
  const any = i.modes.find((m) => m.sessions)?.sessions;
  if (without.length || !any) return { status: 'warn', reason: `No sessions for ${names(without)}: a mode needs readable events for them.` };
  const short = i.modes.filter((m) => m.sessions && m.price > 0 && m.sessions.bankroll / m.price < 10).map((m) => m.name);
  return { status: 'pass', reason: `${nOf(any.sessions, 'session')} of ${plain(any.minutes)} minutes on ${plain(any.bankroll)} bets for each mode.${short.length ? ` That bankroll pays few rounds of ${names(short)}: its session numbers say little.` : ''}` };
}

function selfCheck(i: CoverageInput): Line {
  let passed = 0;
  let applicable = 0;
  const hard: string[] = [];
  const soft: string[] = [];
  for (const m of i.modes)
    for (const c of m.checks) {
      if (RTP_CHECKS.includes(c.id) || TRUST_CHECKS.includes(c.id) || c.pass === null) continue;
      applicable++;
      if (c.pass) passed++;
      else (HARD_CHECKS.includes(c.id) ? hard : soft).push(`${m.name} ${c.id} (${c.name})`);
    }
  if (hard.length) return { status: 'fail', reason: `${hard.join('; ')}. This is an error of the calculation, not of the game: report it.` };
  if (soft.length) return { status: 'warn', reason: `${soft.join('; ')}. The types of round or the session model do not fit these books well.` };
  if (!applicable) return { status: 'skip', reason: 'Only the payout was analysed: its sums are in "The RTP adds up".' };
  return { status: 'pass', reason: `${passed} of ${applicable} checks of the calculation pass in ${nOf(i.modes.length, 'mode')}.` };
}

/** The checklist, in its fixed order, and the findings it makes about the whole game. */
export function coverageOf(i: CoverageInput): { items: CoverageItem[]; issues: Issue[] } {
  const lines: Record<CoverageId, Line> = {
    contract: contract(i.contract),
    modes: everyMode(i),
    rtp: rtp(i),
    rtpRange: rtpRange(i),
    books: books(i),
    features: features(i),
    featureBuy: fromValidation(i.contract, 'feature-buy', FEATURE_BUY),
    maxWin: maxWin(i),
    rulesInputs: fromValidation(i.contract, 'rules-inputs', RULES_INPUTS),
    price: price(i),
    trust: trust(i),
    sessions: sessions(i),
    selfCheck: selfCheck(i),
  };
  const items = COVERAGE_IDS.map((id) => ({ id, label: LABEL[id], status: lines[id].status, reason: lines[id].reason }));
  const issues: Issue[] = [];
  for (const id of COVERAGE_IDS) {
    const line = lines[id];
    if (!line.issue || (line.status !== 'warn' && line.status !== 'fail')) continue;
    issues.push({ id: line.issue.id, severity: line.status === 'fail' ? 'error' : 'warn', mode: '', metric: id, value: null, message: line.issue.message ?? line.reason, knob: line.issue.knob, ...(line.issue.feel ? { feel: line.issue.feel } : {}) });
  }
  return { items, issues };
}

/** True when no line warns or fails and none was skipped for want of data: the analysis is complete. */
export function coverageComplete(items: CoverageItem[]): boolean {
  return items.every((c) => c.status === 'pass');
}
