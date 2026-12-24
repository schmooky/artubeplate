// The console view of a report, made to fit one screen: the verdict and what each mode feels
// like, what to fix, the headline numbers of every mode with one line on what each means, and
// the coverage checklist with its warnings and failures. Everything else is in the HTML report.
// Plain text (the CLI adds colour through `paint`), so the same function serves a log file or a
// browser console.

import { overviewOf } from './overview';
import type { AnalysisReport, CoreNumber, CoverageItem, Fix, Issue, Status } from './types';

export interface SummaryPaint {
  bold: (s: string) => string;
  dim: (s: string) => string;
  red: (s: string) => string;
  yellow: (s: string) => string;
  green: (s: string) => string;
  cyan: (s: string) => string;
}

export interface SummaryOptions {
  /** Every fix, the full explanation of every headline number, every coverage line and the notes. Without it: the first screen. */
  verbose?: boolean;
}

const same = (s: string): string => s;
const PLAIN: SummaryPaint = { bold: same, dim: same, red: same, yellow: same, green: same, cyan: same };

const MARK: Record<Status, string> = { pass: '✓', warn: '▲', fail: '✕', skip: ' ' };
const WORD: Record<Status, string> = { pass: 'pass', warn: 'warn', fail: 'fail', skip: 'skip' };
/** Fixes listed without `verbose`. */
const FIXES_SHOWN = 3;

const colourOf = (s: Status, c: SummaryPaint): ((t: string) => string) => (s === 'fail' ? c.red : s === 'warn' ? c.yellow : s === 'pass' ? c.green : c.dim);
const pad = (s: string, n: number): string => (s.length >= n ? s : s + ' '.repeat(n - s.length));

function fixLines(f: Fix, n: number, c: SummaryPaint): string[] {
  const colour = f.severity === 'error' ? c.red : c.yellow;
  const where = f.modes.length ? c.dim(` [${f.modes.join(', ')}]`) : '';
  const lines = [`  ${colour(`${n} ${f.severity === 'error' ? MARK.fail : MARK.warn}`)} ${f.wrong}${where}`];
  if (f.feels) lines.push(`      ${c.dim('feels:')} ${f.feels}`);
  lines.push(`      ${c.dim('change:')} ${f.change}`);
  return lines;
}

/** The headline numbers as a table: one row for each number, one column for each mode, then the healthy range. */
function numberLines(core: CoreNumber[], modes: string[], c: SummaryPaint, verbose: boolean): string[] {
  const label = Math.max(22, ...core.map((n) => n.label.length)) + 2;
  const width = modes.map((name, i) => Math.max(name.length, ...core.map((n) => (n.values[i]?.text.length ?? 3) + 2)) + 2);
  const out = [`  ${pad('', label)}${modes.map((name, i) => c.bold(pad(name, width[i]!))).join('')}${c.dim('healthy')}`];
  for (const n of core) {
    const cells = modes.map((_name, i) => {
      const v = n.values[i];
      if (!v) return pad('n/a', width[i]!);
      return colourOf(v.status, c)(pad(`${v.text}${v.status === 'skip' ? '' : ` ${MARK[v.status]}`}`, width[i]!));
    });
    out.push(`  ${c.bold(pad(n.label, label))}${cells.join('')}${c.dim(n.range)}`);
    out.push(`  ${c.dim(`  ${n.means}`)}`);
    if (!verbose) continue;
    out.push(`  ${c.dim('  healthy:')} ${n.healthy}`);
    out.push(`  ${c.dim('  when off:')} ${n.feels}`);
    out.push(`  ${c.dim('  lever:')} ${n.lever}`);
    for (const v of n.values) if (v.note) out.push(`  ${c.dim(`  ${v.mode}:`)} ${v.note}`);
  }
  return out;
}

function coverageLines(items: CoverageItem[], c: SummaryPaint, verbose: boolean): string[] {
  const count = (s: Status): number => items.filter((i) => i.status === s).length;
  const tally = [`${count('pass')} pass`, `${count('warn')} warn`, `${count('fail')} fail`, ...(count('skip') ? [`${count('skip')} skipped`] : [])].join(', ');
  const out = [`${c.bold('Coverage')}  ${tally}`];
  const order: Status[] = ['fail', 'warn', 'skip', 'pass'];
  for (const s of order) {
    for (const i of items.filter((x) => x.status === s)) {
      if (s === 'pass' && !verbose) continue;
      out.push(`  ${colourOf(s, c)(`${MARK[s] === ' ' ? '-' : MARK[s]} ${i.label}`)}${c.dim(` (${WORD[s]})`)}: ${i.reason}`);
    }
  }
  return out;
}

function noteLines(notes: Issue[], c: SummaryPaint): string[] {
  const out = [c.bold(`Also noted (${notes.length})`)];
  for (const i of notes) out.push(`  ${c.dim('-')} ${i.mode ? `${c.bold(i.mode)} ` : ''}${i.message}`);
  return out;
}

/** The summary the CLI prints. `paint` adds colour; leave it out for plain text. */
export function renderSummary(report: AnalysisReport, paint: SummaryPaint = PLAIN, options: SummaryOptions = {}): string {
  const verbose = options.verbose === true;
  const o = overviewOf(report);
  const books = report.modes.reduce((n, m) => n + m.books, 0);
  const out: string[] = [];
  out.push(paint.bold(`Math analysis${report.title ? `: ${report.title}` : ''}`) + paint.dim(` (${report.modes.length} ${report.modes.length === 1 ? 'mode' : 'modes'}, ${books.toLocaleString('en-US')} books, seed ${report.settings.seed}, ${report.settings.sessions.toLocaleString('en-US')} sessions)`));
  out.push('');

  const v = o.verdict;
  const colour = v.status === 'fail' ? paint.red : v.status === 'warn' ? paint.yellow : paint.green;
  out.push(`${colour(paint.bold(`${MARK[v.status]} ${v.title}`))}  ${v.summary}`);
  const name = Math.max(0, ...v.profile.map((p) => p.mode.length)) + 2;
  for (const p of v.profile) out.push(`  ${paint.bold(pad(p.mode, name))}${p.text}`);
  out.push('');

  if (o.fixes.length) {
    const shown = verbose ? o.fixes : o.fixes.slice(0, FIXES_SHOWN);
    out.push(paint.bold(`What to fix (${shown.length < o.fixes.length ? `first ${shown.length} of ${o.fixes.length}` : o.fixes.length})`));
    shown.forEach((f, i) => out.push(...fixLines(f, i + 1, paint)));
    if (shown.length < o.fixes.length) out.push(paint.dim(`  ${o.fixes.length - shown.length} more in the report (--verbose lists them here).`));
  } else out.push(paint.green('Nothing to fix.'));
  out.push('');

  out.push(paint.bold('Headline numbers'));
  out.push(...numberLines(o.core, report.modes.map((m) => m.name), paint, verbose));
  if (!verbose) out.push(paint.dim('  --verbose adds, for each number: the healthy range and why, what the player feels when it is off, the lever.'));
  out.push('');

  out.push(...coverageLines(o.coverage, paint, verbose));
  out.push('');

  const notes = report.issues.filter((i) => i.severity === 'info');
  if (notes.length) {
    if (verbose) out.push(...noteLines(notes, paint));
    else out.push(paint.dim(`Also noted: ${notes.length} smaller ${notes.length === 1 ? 'finding' : 'findings'}, in the report.`));
    out.push('');
  }
  return out.join('\n');
}

/** True when the report holds a finding at or above `level`. */
export function hasIssueAtLeast(report: AnalysisReport, level: 'error' | 'warn'): boolean {
  return report.issues.some((i) => i.severity === 'error' || (level === 'warn' && i.severity === 'warn'));
}
