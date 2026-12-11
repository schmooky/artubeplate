// The console view of a report: a few headline numbers for each mode, the prospect of the round
// (the feature, the chains, the mechanics), the tests that fail, then the findings. A finding is
// three lines: what is wrong, what the player feels, what to change. Plain text (the CLI adds
// colour through `paint`), so the same function serves a log file or a browser console.

import { odds, percent, plain } from './headline';
import type { AnalysisReport, Issue, ModeReport, Severity } from './types';

export interface SummaryPaint {
  bold: (s: string) => string;
  dim: (s: string) => string;
  red: (s: string) => string;
  yellow: (s: string) => string;
  green: (s: string) => string;
  cyan: (s: string) => string;
}

export interface SummaryOptions {
  /** List the findings of severity `info` too. Without it they are a count. */
  verbose?: boolean;
}

const same = (s: string): string => s;
const PLAIN: SummaryPaint = { bold: same, dim: same, red: same, yellow: same, green: same, cyan: same };

const TITLE: Record<Severity, string> = { error: 'Errors', warn: 'Warnings', info: 'To look at' };
const MARK: Record<Severity, string> = { error: '✕', warn: '▲', info: '-' };

/** The prospect of a mode: the feature, each chain and each mechanic on one line. */
function prospectLines(m: ModeReport, c: SummaryPaint): string[] {
  const p = m.prospect;
  if (!p) return [];
  const out: string[] = [];
  out.push(`  prospect: ${percent(p.deadSteps)} of the steps are played after the result is decided, ${percent(p.hopeTime)} with hope, ${percent(p.dreamTime)} with 100× still possible`);
  const f = p.feature;
  if (f) out.push(`    feature: ${c.bold(f.feel)}, 8 in 10 pay ${plain(f.p10)}× to ${plain(f.p90)}× (median ${plain(f.median)}×), the best 10% take ${percent(f.topShare)}, ${percent(f.delivers)} pay half of the mean or more`);
  for (const chain of p.chains) {
    const first = chain.links[0];
    const more = first && first.next !== null ? `one more after link 1 in ${percent(first.next)}` : 'never a second link';
    out.push(`    chain ${chain.name}: ${plain(chain.meanLinks)} links, ${more}, news ${chain.trend}`);
  }
  for (const channel of p.channels) {
    // A mechanic that pays nothing has no feel of its own: its role says what it does.
    const feel = channel.meanPays > 0 ? `, ${channel.feel}` : '';
    out.push(`    mechanic ${channel.mechanic}: ${c.bold(channel.role)}${feel}, ${percent(channel.time)} of the steps, ${percent(channel.money)} of the money, ${percent(channel.news)} of the news`);
  }
  for (const pair of p.pairs) {
    if (pair.verdict !== 'add') out.push(`    ${pair.a} and ${pair.b} ${pair.verdict} (correlation ${plain(pair.correlation)}, ${percent(pair.varianceShare)} of the variance)`);
  }
  return out;
}

function modeLines(m: ModeReport, c: SummaryPaint): string[] {
  const p = m.payout;
  const out: string[] = [];
  const levels = ['payout only', 'events', 'belief', 'sessions'];
  out.push(`${c.bold(m.name)} ${c.dim(`price ${plain(m.price)}×, ${m.books.toLocaleString('en-US')} books, level ${m.level} (${levels[m.level]})`)}`);
  out.push(`  RTP ${percent(p.rtp)} (declared ${percent(p.declaredRtp)}), volatility ${plain(p.volatility)}, hit ${percent(p.hitRate)}, real win ${percent(p.realWinRate)}, below the price ${percent(p.ldwRate)}, max ${plain(p.maxWin)}× (${odds(p.maxWinProbability)})`);
  const e = m.events;
  if (e) {
    const feature = e.triggerRate > 0 ? `feature ${odds(e.triggerRate)}, ${percent(e.featureShare)} of the RTP, mean ${plain(e.meanFeatureWin)}×` : 'no feature';
    out.push(`  ${feature}; teases ${percent(e.teaseRate)}, ${percent(e.conversion)} start the feature, blank ${percent(e.blankTeaseRate)}`);
  }
  const b = m.belief;
  if (b) out.push(`  travel ${plain(b.travel)}, letdown ${plain(b.letdown)}, delight ${plain(b.delight)}, tingle ${plain(b.tingle)}, travel per stake lost ${plain(b.thrillPerStakeLost)}`);
  out.push(...prospectLines(m, c));
  const a = m.audit;
  if (a) {
    const dead = a.deadTime.clusters.length ? `${percent(a.deadTime.time)} of the time gives ${percent(a.deadTime.news)} of the news` : 'no type of round lacks engagement';
    out.push(`  ${a.k} type${a.k === 1 ? '' : 's'} of round (J ${plain(a.J)}, Lloyd ${plain(a.lloydJ)}), ${dead}`);
  }
  const s = m.sessions;
  if (s) {
    const types = s.archetypes ? `; ${s.archetypes.k} archetypes: ${s.archetypes.list.map((x) => `${x.name} ${percent(x.share)}`).join(', ')}` : '';
    out.push(`  sessions: ${percent(s.lasting)} in play after ${s.minutes} min, half-life ${s.halfLife === null ? 'not reached' : `${plain(s.halfLife)} min`}, loss ${plain(s.lossPerMinuteFormula)}× per minute${types}`);
  }
  const failed = m.checks.filter((k) => k.pass === false);
  const passed = m.checks.filter((k) => k.pass === true).length;
  out.push(failed.length ? `  ${c.yellow(`tests: ${passed} pass, ${failed.length} fail (${failed.map((k) => k.id).join(', ')})`)}` : `  ${c.green(`tests: ${passed} pass`)}`);
  for (const note of m.notes) out.push(`  ${c.dim(`note: ${note}`)}`);
  return out;
}

/** A finding in three lines: what is wrong, what the player feels, what to change. */
function issueLines(i: Issue, c: SummaryPaint): string[] {
  const colour = i.severity === 'error' ? c.red : i.severity === 'warn' ? c.yellow : c.dim;
  const lines = [`  ${colour(MARK[i.severity])} ${c.bold(i.mode)} ${i.message}`];
  if (i.feel) lines.push(`      ${c.dim('feels:')} ${i.feel}`);
  lines.push(`      ${c.dim('change:')} ${i.knob}`);
  return lines;
}

/** The summary the CLI prints. `paint` adds colour; leave it out for plain text. */
export function renderSummary(report: AnalysisReport, paint: SummaryPaint = PLAIN, options: SummaryOptions = {}): string {
  const out: string[] = [];
  out.push(paint.bold(`Math analysis${report.title ? `: ${report.title}` : ''}`) + paint.dim(` (seed ${report.settings.seed}, ${report.settings.sessions.toLocaleString('en-US')} sessions)`));
  out.push('');
  for (const m of report.modes) {
    out.push(...modeLines(m, paint));
    out.push('');
  }
  for (const severity of ['error', 'warn', 'info'] as const) {
    const list = report.issues.filter((i) => i.severity === severity);
    if (!list.length) continue;
    if (severity === 'info' && !options.verbose) {
      out.push(paint.dim(`${TITLE.info}: ${list.length} more finding${list.length === 1 ? '' : 's'} (--verbose lists them, the report has them all)`));
      out.push('');
      continue;
    }
    out.push(paint.bold(`${TITLE[severity]} (${list.length})`));
    for (const i of list) out.push(...issueLines(i, paint));
    out.push('');
  }
  if (!report.issues.length) {
    out.push(paint.green('No findings.'));
    out.push('');
  }
  return out.join('\n');
}

/** True when the report holds a finding at or above `level`. */
export function hasIssueAtLeast(report: AnalysisReport, level: 'error' | 'warn'): boolean {
  return report.issues.some((i) => i.severity === 'error' || (level === 'warn' && i.severity === 'warn'));
}
