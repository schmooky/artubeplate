// The first screen of a report: one verdict, what to fix, the headline numbers, the coverage
// checklist. Everything here is derived from the measured modes and the findings: no new number.
//
// - The verdict is `fail` when the math or the data is wrong, `warn` when it is valid and has
//   things to fix, `pass` when there is nothing to fix. Each mode gets one line of words taken
//   from its headline numbers: what it feels like to play.
// - "What to fix" is the errors and the warnings, the same finding in several modes as one
//   entry, in the order to work in: wrong data first, then too few books, then the headline
//   numbers in their order, then the rest.

import { coreNumbers, modeKind, rtpText, volatilityClass } from './core';
import { coverageOf } from './coverage';
import { plain, share as percent } from './headline';
import type { AnalysisReport, CoreNumber, CoverageItem, Fix, Issue, ModeReport, Overview } from './types';

/** Findings that are one problem with one fix. */
const GROUP: Record<string, string> = { 'law-1': 'thin-data', 'law-2': 'thin-data', 'small-groups': 'thin-data' };

/** The order to work in. A finding that is not listed comes after these, in the order of the report. */
const ORDER = [
  'contract', 'mode-empty', 'rtp-range', 'rtp-declared', 'payout-above-cap', 'trc-feature-buy',
  'modes-missing', 'no-events', 'unreadable-books', 'unexplained-payout', 'feature-no-spins', 'feature-unseen', 'contract-warning',
  'thin-data', 'feature-thin',
  'rtp-drift', 'mode-rtp', 'feature-heavy', 'feature-light', 'hit-rate-low', 'hit-rate-high', 'real-wins-rare', 'buy-below-price', 'volatility-class',
  'tail-share', 'top-win-unreachable', 'cap-not-reached', 'no-cap', 'trc-rules-inputs', 'feature-rare', 'feature-common', 'ante-no-better', 'buy-no-feature',
  'dud-rate', 'feature-skew', 'buy-median-low', 'bankroll-life',
];

const firstSentence = (s: string): string => /^(.*?[.!?])(\s|$)/.exec(s)?.[1] ?? s;
const list = (items: string[]): string => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** The errors and the warnings as a list of things to fix, one entry for each problem. */
export function fixesOf(issues: Issue[], modes: ModeReport[], core: CoreNumber[]): Fix[] {
  const groups = new Map<string, Issue[]>();
  for (const i of issues) {
    if (i.severity === 'info') continue;
    const key = GROUP[i.id] ?? i.id;
    const g = groups.get(key);
    if (g) g.push(i);
    else groups.set(key, [i]);
  }
  const out: Array<Fix & { at: number }> = [];
  let at = 0;
  for (const [id, group] of groups) {
    const first = group[0]!;
    const inModes = [...new Set(group.map((i) => i.mode).filter(Boolean))];
    const severity = group.some((i) => i.severity === 'error') ? 'error' : 'warn';
    let wrong = first.message;
    if (id === 'thin-data') {
      const books = inModes.map((name) => `${name} has ${(modes.find((m) => m.name === name)?.books ?? 0).toLocaleString('en-US')}`);
      wrong = `Too few books to trust the step by step numbers: ${list(books)}. The payout numbers are exact.`;
    } else if (inModes.length > 1) {
      const number = core.find((c) => c.values.some((v) => v.finding === id));
      const values = number?.values.filter((v) => v.finding === id) ?? [];
      wrong = number && values.length > 1 ? `${number.label} is ${list(values.map((v) => `${v.text} in ${v.mode}`))}. ${firstSentence(values[0]!.note)}` : `${first.message} The same in ${list(inModes.slice(1))}.`;
    }
    out.push({ id, severity, modes: inModes, wrong, feels: first.feel ?? '', change: first.knob, at: at++ });
  }
  const rank = (f: Fix & { at: number }): number => {
    const i = ORDER.indexOf(f.id);
    return (f.severity === 'error' ? 0 : 1000) + (i < 0 ? 500 + f.at : i);
  };
  return out.sort((a, b) => rank(a) - rank(b)).map(({ at: _at, ...fix }) => fix);
}

/** What a mode feels like, in words taken from its numbers. */
function profileOf(m: ModeReport): string {
  const kind = modeKind(m);
  const p = m.payout;
  const e = m.events;
  const parts: string[] = [];
  const feel = m.prospect?.feature?.feel;
  if (kind === 'buy') {
    parts.push(`the feature for ${plain(m.price)}×`);
    if (feel) parts.push(feel);
    parts.push(`${percent(p.realWinRate)} of the purchases pay their price back`);
  } else {
    parts.push(`${volatilityClass(p.volatility).toLowerCase()} volatility`);
    parts.push(`${p.hitRate >= 0.4 ? 'frequent' : p.hitRate < 0.2 ? 'rare' : 'regular'} hits${p.realWinRate < 0.1 ? ' and few real wins' : ''}`);
    if (!e) parts.push('payouts only, no events to read');
    else if (!(e.triggerRate > 0) || e.featureShare === null) parts.push('no feature');
    else {
      parts.push(e.featureShare > 0.6 ? 'the feature carries the game' : e.featureShare < 0.25 ? 'the base game carries the game' : 'base game and feature share the pay');
      if (feel) parts.push(`${feel === 'decided' ? 'a fixed' : feel === 'explosive' ? 'an explosive' : `a ${feel}`} feature`);
    }
    const s = m.sessions;
    if (s && m.price > 0 && s.bankroll / m.price >= 10) parts.push(s.lasting < 0.25 ? 'short sessions' : s.lasting > 0.6 ? 'long sessions' : 'sessions of normal length');
  }
  const text = parts.join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function verdictOf(modes: ModeReport[], issues: Issue[], fixes: Fix[], coverage: CoverageItem[]): Overview['verdict'] {
  const errors = fixes.filter((f) => f.severity === 'error').length;
  const failed = coverage.filter((c) => c.status === 'fail').length;
  const warned = coverage.filter((c) => c.status === 'warn').length;
  const passed = coverage.filter((c) => c.status === 'pass').length;
  const skipped = coverage.filter((c) => c.status === 'skip').length;
  const status = errors || failed || issues.some((i) => i.severity === 'error') ? 'fail' : fixes.length || warned ? 'warn' : 'pass';
  const rates = [...new Set(modes.map((m) => rtpText(m.payout.rtp)))];
  const rtp = !modes.length ? 'No mode was analysed' : rates.length === 1 ? `The RTP is ${rates[0]}${modes.length > 2 ? ` in all ${modes.length} modes` : modes.length === 2 ? ' in both modes' : ''}` : `The RTP is ${list(modes.map((m) => `${rtpText(m.payout.rtp)} in ${m.name}`))}`;
  const lines = `${passed} of ${coverage.length} coverage lines pass${skipped ? `, ${skipped} skipped` : ''}`;
  const things = (n: number): string => `${n} ${n === 1 ? 'thing' : 'things'} to fix`;
  const title = status === 'fail' ? 'Not sound' : status === 'warn' ? 'Valid, needs work' : skipped ? 'Sound, as far as it was analysed' : 'Sound';
  const summary =
    status === 'fail'
      ? `The math or the data is wrong: ${errors || failed} ${(errors || failed) === 1 ? 'error' : 'errors'} to correct before anything else. ${lines}.`
      : status === 'warn'
        ? `${rtp} and the sums add up. ${things(fixes.length)}. ${lines}.`
        : `${rtp} and the sums add up. Nothing to fix. ${lines}.`;
  return { status, title, summary, profile: modes.map((m) => ({ mode: m.name, kind: modeKind(m), text: profileOf(m) })) };
}

/** The overview of measured modes and their findings. */
export function buildOverview(modes: ModeReport[], issues: Issue[], core: CoreNumber[], coverage: CoverageItem[]): Overview {
  const fixes = fixesOf(issues, modes, core);
  return { verdict: verdictOf(modes, issues, fixes, coverage), fixes, core, coverage };
}

/** The overview of a report: its own, or one built from its modes when it was made before version 3. */
export function overviewOf(report: AnalysisReport): Overview {
  if (report.overview) return report.overview;
  const core = coreNumbers(report.modes);
  const coverage = coverageOf({ modes: report.modes, manifestModes: report.manifestModes ?? [], sessions: report.settings.sessions }).items;
  return buildOverview(report.modes, report.issues, core, coverage);
}
