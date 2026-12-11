// The HTML view of a report: one self-contained string. Inline CSS, inline SVG, one small inline
// script, no request to another host. Light and dark by `prefers-color-scheme`, readable on a
// phone, printable.
//
// The order of the page is the order of a review:
// 1. The verdict: for each mode the findings, worst first, as cards (what is wrong, what the
//    player feels, what to change). A card links to the part of a chart that shows the problem.
// 2. The numbers of every mode on one page.
// 3. Each mode, level by level, one question for each chart (`report-sections.ts`).
// 4. The limits of the method.
//
// A part of the game that a finding points at (`Issue.where`) is drawn in the error or the
// warning colour and carries the id of the finding, in every chart that shows it. One of those
// charts holds the anchor the card links to: the chart of the finding's number when it draws the
// part, else the first chart of its kind. The sections are rendered twice: the first pass only
// records which charts draw which part. The marks are in the static SVG: the page reads the same
// with scripts off. Chart primitives are in `report-charts.ts`, the style sheet and the script in
// `report-css.ts`.

import { ONE_PAGE, formatValue, headline, headlineSpec, type Unit } from './headline';
import { SEVERITY_WORD, count, dataTable, esc, icon, num, oddsOf, pct, stakes, type Hit } from './report-charts';
import { CSS, SCRIPT, SPRITE } from './report-css';
import { auditSection, beliefSection, checksBlock, comparisonSection, eventSection, payoutSection, prospectSection, sessionSection, tierLabel, type ModeContext, type PartKind } from './report-sections';
import type { AnalysisReport, Issue, ModeReport, Severity } from './types';

const RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };
const norm = (s: string): string => s.trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

interface Finding {
  issue: Issue;
  /** The id of its card. */
  card: string;
}

interface Part {
  kind: PartKind;
  severity: Severity;
  findings: Issue[];
  card: string;
  anchor: string;
  /** The charts that draw the part, in the order of the page (first pass). */
  charts: string[];
  /** The chart that holds the anchor (second pass). */
  home: string | null;
  placed: boolean;
}

/**
 * The chart that shows a headline number, the result of a test or the number of a feel rule.
 * A key is the `chart` a section passes to `hit` and the name of its figure, except `chain`:
 * the figures of the chains are `chain-0`, `chain-1`.
 */
const METRIC_CHART: Record<string, string> = {
  rtp: 'tiers',
  tail100: 'tiers',
  tierEntropy: 'tiers',
  maxWin: 'tail',
  ldwRate: 'below',
  ldwMoney: 'below',
  hitRate: 'below',
  realWinRate: 'below',
  triggerRate: 'wait',
  meanFeatureWin: 'feature',
  dudRate: 'feature',
  meanToMedian: 'feature',
  refund: 'feature',
  featureDelivers: 'feature',
  featureTopShare: 'feature',
  lengthElasticity: 'lengths',
  teaseRate: 'tease',
  conversion: 'tease',
  blankTeaseRate: 'tease',
  uncertainty: 'tease-chance',
  travel: 'news',
  letdown: 'news',
  delight: 'news',
  tingle: 'news',
  form: 'news',
  largestStepShare: 'variance',
  featureVarianceShare: 'variance',
  smallGroupShare: 'variance',
  T2: 'variance',
  T3: 'variance',
  revealShare: 'reveal',
  evenness: 'reveal',
  effectiveSteps: 'reveal',
  deadSteps: 'stages',
  hopeTime: 'stages',
  dreamTime: 'stages',
  dreamCloses: 'stages',
  foresight: 'stages',
  next: 'chain',
  newsCentre: 'chain',
  lastLinkNews: 'chain',
  channelTime: 'channels',
  channelFeel: 'channels',
  role: 'channels',
  pairVariance: 'pairs',
  correlation: 'pairs',
  deadTime: 'clusters',
  T7: 'clusters',
  J: 'clusters',
  lasting: 'survival',
  halfLife: 'survival',
  lossPerMinute: 'survival',
  T5: 'survival',
  L32: 'survival',
  peakEnd: 'archetypes',
  noFeatureSessions: 'archetypes',
};
/** The charts that show a kind of part, in the order they are preferred. */
const KIND_CHART: Record<PartKind, string[]> = {
  stage: ['stages', 'reveal', 'chain', 'variance'],
  step: ['variance', 'tease-chance', 'stages', 'reveal'],
  chain: ['chain', 'stages'],
  mechanic: ['channels', 'pairs'],
  pair: ['pairs'],
  cluster: ['clusters'],
  tier: ['tiers', 'tail'],
  archetype: ['archetypes'],
};
const KIND_WORD: Record<PartKind, string> = { stage: 'stage', step: 'step', chain: 'chain', mechanic: 'mechanic', pair: 'pair', cluster: 'type of round', tier: 'win tier', archetype: 'session type' };

class Context implements ModeContext {
  readonly figures = new Set<string>();
  private readonly parts = new Map<string, Part>();
  private second = false;

  constructor(
    readonly mode: ModeReport,
    readonly key: string,
    readonly findings: Finding[],
  ) {
    for (const f of findings) {
      const w = f.issue.where;
      if (!w) continue;
      const k = `${w.kind}\n${norm(w.name)}`;
      const part = this.parts.get(k);
      if (!part) this.parts.set(k, { kind: w.kind, severity: f.issue.severity, findings: [f.issue], card: f.card, anchor: `${key}-p${this.parts.size + 1}`, charts: [], home: null, placed: false });
      else {
        part.findings.push(f.issue);
        if (RANK[f.issue.severity] < RANK[part.severity]) {
          part.severity = f.issue.severity;
          part.card = f.card;
        }
      }
    }
  }

  hit(kind: PartKind, names: string | string[], chart: string): Hit | null {
    for (const name of typeof names === 'string' ? [names] : names) {
      const part = this.parts.get(`${kind}\n${norm(name)}`);
      if (!part) continue;
      if (!this.second && !part.charts.includes(chart)) part.charts.push(chart);
      const ids = [...new Set(part.findings.map((f) => f.id))];
      const data = ` data-finding="${esc(ids.join(' '))}"`;
      const first = this.second && part.home === chart && !part.placed;
      if (first) part.placed = true;
      return { severity: part.severity, ids, metrics: part.findings.map((f) => f.metric), values: part.findings.map((f) => f.value), card: part.card, attrs: first ? ` id="${part.anchor}"${data}` : data };
    }
    return null;
  }

  /** Ends the first pass: each part gets the chart its card links to. */
  settle(): void {
    for (const part of this.parts.values()) {
      const worst = [...part.findings].sort((a, b) => RANK[a.severity] - RANK[b.severity]);
      const prefer = [...worst.map((f) => METRIC_CHART[f.metric]).filter((c): c is string => !!c), ...KIND_CHART[part.kind]];
      part.home = prefer.find((c) => part.charts.includes(c)) ?? part.charts[0] ?? null;
    }
    this.second = true;
    this.figures.clear();
  }

  flag(...metrics: string[]): Hit | null {
    return this.pick((f) => metrics.includes(f.issue.metric));
  }

  byId(id: string): Hit | null {
    return this.pick((f) => f.issue.id === id);
  }

  fig(chart: string): string {
    this.figures.add(chart);
    return `${this.key}-${chart}`;
  }

  /** The figure of a chart key: `chain` is the first chain. */
  private figureOf(chart: string): string | null {
    if (this.figures.has(chart)) return `${this.key}-${chart}`;
    const first = [...this.figures].find((f) => f.startsWith(`${chart}-`));
    return first ? `${this.key}-${first}` : null;
  }

  /** Where the card of a finding links to: its part when a chart drew it, else the chart of its number, else the chart of its kind. */
  target(issue: Issue): { href: string; part: boolean } | null {
    const w = issue.where;
    const part = w ? this.parts.get(`${w.kind}\n${norm(w.name)}`) : undefined;
    if (part?.placed) return { href: part.anchor, part: true };
    const charts = [METRIC_CHART[issue.metric], ...(w ? KIND_CHART[w.kind] : [])].filter((c): c is string => !!c);
    for (const c of charts) {
      const href = this.figureOf(c);
      if (href) return { href, part: false };
    }
    return null;
  }

  private pick(test: (f: Finding) => boolean): Hit | null {
    let best: Finding | null = null;
    for (const f of this.findings) if (test(f) && (!best || RANK[f.issue.severity] < RANK[best.issue.severity])) best = f;
    return best ? { severity: best.issue.severity, ids: [best.issue.id], metrics: [best.issue.metric], values: [best.issue.value], card: best.card, attrs: '' } : null;
  }
}

// ── the verdict ─────────────────────────────────────────────────────────────────────────

const chip = (s: Severity, n: number): string => `<span class="cnt ${n ? s : 'zero'}">${icon(s)}${esc(plural(n, s === 'error' ? 'error' : s === 'warn' ? 'warning' : 'note'))}</span>`;

function whereText(mode: ModeReport | undefined, w: NonNullable<Issue['where']>): string {
  // A tier label of the data uses a dash for its range: print the same limits in words.
  const tier = w.kind === 'tier' ? mode?.payout.tiers.find((t) => norm(t.label) === norm(w.name)) : undefined;
  return `${KIND_WORD[w.kind]}: ${tier ? tierLabel(tier) : w.name}`;
}

function card(f: Finding, ctx: Context | undefined): string {
  const i = f.issue;
  const target = ctx?.target(i) ?? null;
  const lines =
    `<dt>Wrong</dt><dd class="m">${esc(i.message)}</dd>` +
    (i.feel ? `<dt>Player feels</dt><dd>${esc(i.feel)}</dd>` : '') +
    `<dt>Change</dt><dd>${esc(i.knob)}</dd>`;
  const foot = (target ? `<a class="go" href="#${target.href}">${target.part ? 'Show the part in its chart' : 'Show the chart'}</a>` : '') + (i.expected ? `<span>Expected: ${esc(i.expected)}</span>` : '');
  return (
    `<article class="fd ${i.severity}" id="${f.card}"${target ? ` data-go="${target.href}"` : ''}><header><span class="sev">${icon(i.severity)}${SEVERITY_WORD[i.severity]}</span><code>${esc(i.id)}</code>${i.where ? `<span class="wh">${esc(whereText(ctx?.mode, i.where))}</span>` : ''}</header>` +
    `<dl>${lines}</dl>${foot ? `<footer>${foot}</footer>` : ''}</article>`
  );
}

/** What each limit of the feel rules says, in the words of the report. */
const FEEL_LIMIT_TEXT: Record<string, (v: number) => string> = {
  explosiveTopShare: (v) => `A stage, a chain or a mechanic feels explosive when its best 10% of rounds take ${pct(v)} of its value or more.`,
  reliableDelivers: (v) => `It feels reliable when ${pct(v)} of its rounds or more pay half of its mean or more.`,
  deadSteps: (v) => `Dead steps: at most ${pct(v)} of the steps are played after the result is decided.`,
  oneJump: (v) => `One jump: no step releases more than ${pct(v)} of the variance.`,
  evenness: (v) => `Reveal: the evenness of the reveal curve is ${num(v)} or more.`,
  cliff: (v) => `Cliff: the last link of a chain brings at most ${pct(v)} of the news of the chain.`,
  chainNextLow: (v) => `A chain goes on after its first link in ${pct(v)} of the cases or more.`,
  chainNextHigh: (v) => `A chain adds one more link in at most ${pct(v)} of the cases.`,
  spoiler: (v) => `Spoiler: the screen tells less than ${pct(v)} of what is to come while half of the round is still to play.`,
  hopeTime: (v) => `Hope time: ${pct(v)} of the steps or more are played with the round worth 2 times its start and the result open.`,
  dreamCloses: (v) => `The 100 times win stays possible for ${pct(v)} of a feature round or more.`,
};

/** The limits the feel rules used, when the report records them. */
function feelLimits(feel: AnalysisReport['settings']['feel']): string {
  if (!feel) return '';
  const items = Object.entries(feel)
    .filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]))
    .map(([key, v]) => `<li>${esc(FEEL_LIMIT_TEXT[key]?.(v) ?? `${key}: ${num(v)}.`)}</li>`);
  if (!items.length) return '';
  return `<h3>Limits of the feel rules</h3><p class="x">A value past one of these limits makes a finding. They are this tool's own values: set yours with the feel option.</p><ul class="plain">${items.join('')}</ul>`;
}

function verdictBlock(name: string, findings: Finding[], ctx: Context | undefined, href: string | null): string {
  const of = (s: Severity): Finding[] => findings.filter((f) => f.issue.severity === s);
  const errors = of('error');
  const warns = of('warn');
  const notes = of('info');
  const title = href ? `<a href="#${href}">${esc(name)}</a>` : esc(name);
  let out = `<div class="vm"><h3>${title} ${chip('error', errors.length)}${chip('warn', warns.length)}${chip('info', notes.length)}</h3>`;
  if (errors.length + warns.length) out += `<div class="cards">${[...errors, ...warns].map((f) => card(f, ctx)).join('')}</div>`;
  else out += `<p class="sub">No errors and no warnings.</p>`;
  if (notes.length) out += `<details><summary>${esc(plural(notes.length, 'note'))}: numbers to look at before you tune</summary><div class="cards">${notes.map((f) => card(f, ctx)).join('')}</div></details>`;
  return `${out}</div>`;
}

function verdict(report: AnalysisReport, findings: Finding[], contexts: Context[]): string {
  const n = (s: Severity): number => findings.filter((f) => f.issue.severity === s).length;
  const worst: Severity | null = n('error') ? 'error' : n('warn') ? 'warn' : null;
  const lead = worst === 'error' ? 'The math or the data is wrong. Correct the errors first.' : worst === 'warn' ? 'No errors. The warnings name what to test next.' : 'No errors and no warnings.';
  let out = `<section id="verdict"><h2>Verdict</h2><p>${lead}</p><div class="banner" aria-label="Findings in all modes">${chip('error', n('error'))}${chip('warn', n('warn'))}${chip('info', n('info'))}</div><p class="x">Findings in ${esc(plural(report.modes.length, 'mode'))}. A card names what is wrong, what the player feels and what to change. A card with a chart link: click it to see the part.</p>`;
  contexts.forEach((ctx) => (out += verdictBlock(ctx.mode.name, ctx.findings, ctx, ctx.key)));
  const known = new Set(report.modes.map((m) => m.name));
  const other = findings.filter((f) => !known.has(f.issue.mode));
  if (other.length) out += verdictBlock('Other', other, undefined, null);
  return `${out}</section>`;
}

// ── the numbers on one page ─────────────────────────────────────────────────────────────

const UNIT_WORD: Record<Unit, string> = { share: 'share', stakes: 'stakes', number: 'ratio', rounds: 'rounds', minutes: 'minutes' };
const cell = (v: number | null | undefined, unit: Unit, id: string): string => {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  if (id === 'triggerRate') return oddsOf(v);
  return unit === 'share' ? pct(v) : unit === 'stakes' ? stakes(v) : unit === 'minutes' ? `${num(v)} min` : num(v);
};

function onePage(report: AnalysisReport, contexts: Context[]): string {
  const ids = [...new Set([...ONE_PAGE, 'dreamTime', 'hitRate', 'triggerRate', 'featureShare', 'lossPerMinute'])];
  const values = report.modes.map((m) => headline(m));
  const head = `<tr><th>Number</th><th>Unit</th>${report.modes.map((m, i) => `<th class="n"><a href="#${contexts[i]!.key}">${esc(m.name)}</a></th>`).join('')}<th class="n">Test game<small>a reference, not a target</small></th></tr>`;
  const flagged = (ctx: Context, id: string, text: string): string => {
    const hit = ctx.flag(id);
    if (!hit || hit.severity === 'info') return esc(text);
    const target = hit.ids.some((x) => x.startsWith('target-'));
    return `<a href="#${hit.card}" title="${esc(hit.ids.join(', '))}">${icon(hit.severity)}${esc(text)}</a><small>${target ? 'outside your target' : hit.severity === 'error' ? 'error' : 'warning'}</small>`;
  };
  const body = ids
    .map((id) => {
      const spec = headlineSpec(id);
      // A number no mode has (the prospect below level 2) is not a row.
      if (!spec || values.every((v) => v[id] === undefined)) return '';
      const cells = report.modes.map((m, i) => {
        let text = flagged(contexts[i]!, id, cell(values[i]![id], spec.unit, id));
        if (id === 'rtp' && !contexts[i]!.flag('rtp')) text += `<small>${Math.abs(m.payout.rtp - m.payout.declaredRtp) <= 0.005 ? 'inside' : 'outside'} the declared ${esc(pct(m.payout.declaredRtp))}</small>`;
        return `<td class="n">${text}</td>`;
      });
      const ref = id === 'triggerRate' ? oddsOf(spec.reference) : spec.reference === undefined ? '' : formatValue(spec.reference, spec.unit).replace('–', 'n/a');
      return `<tr><td>${esc(spec.label)}</td><td class="x">${UNIT_WORD[spec.unit]}</td>${cells.join('')}<td class="n x">${esc(ref)}</td></tr>`;
    })
    .join('');
  return `<section id="one-page"><h2>The numbers on one page</h2><p class="x">Amounts are in stakes, × the base bet. A marked number has a finding: click it.</p><div class="scroll op"><table class="sticky"><thead>${head}</thead><tbody>${body}</tbody></table></div></section>`;
}

// ── a mode ──────────────────────────────────────────────────────────────────────────────

const LEVELS = ['the payout only', 'the events', 'belief', 'sessions'];

function modeSection(ctx: Context): string {
  const m = ctx.mode;
  const parts: Array<[string, string, string]> = [
    ['payout', 'Payout', payoutSection(ctx)],
    ['events', 'Events', eventSection(ctx)],
    ['belief', 'Belief', beliefSection(ctx)],
    ['prospect', 'Prospect', prospectSection(ctx)],
    ['audit', 'Round audit', auditSection(ctx)],
    ['sessions', 'Sessions', sessionSection(ctx)],
    ['baseline', 'Baseline', comparisonSection(ctx)],
  ];
  const shown = parts.filter((p) => p[2]);
  const nav = shown.length > 1 ? `<nav class="lv" aria-label="Levels of ${esc(m.name)}">${shown.map(([id, label]) => `<a href="#${ctx.key}-${id}">${label}</a>`).join('')}</nav>` : '';
  const notes = m.notes.length ? `<ul class="plain">${m.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
  return (
    `<section id="${ctx.key}"><h2>Mode: ${esc(m.name)}</h2><p class="sub">Price of a round ${stakes(m.price)}. ${count(m.books)} books, worth ${count(m.effectiveBooks)} equally weighted rounds. Measured up to level ${m.level}: ${LEVELS[m.level]}.</p>` +
    `${notes}${nav}${checksBlock(m.checks)}${shown.map((p) => p[2]).join('')}</section>`
  );
}

/** The report as one HTML document. No external request. */
export function renderReportHtml(report: AnalysisReport): string {
  const title = `Math analysis${report.title ? `: ${report.title}` : ''}`;
  const s = report.settings;
  const findings: Finding[] = report.issues.map((issue, n) => ({ issue, card: `f${n + 1}` }));
  const contexts = report.modes.map((mode, i) => new Context(mode, `m${i + 1}`, findings.filter((f) => f.issue.mode === mode.name)));
  // The sections first, twice: the first pass finds the charts that draw each part, the second
  // puts the anchor of the part in one of them. The cards link to the anchors.
  contexts.forEach(modeSection);
  contexts.forEach((c) => c.settle());
  const sections = contexts.map(modeSection);
  const nav = [`<a href="#verdict">Verdict</a>`, `<a href="#one-page">One page</a>`, ...contexts.map((c) => `<a href="#${c.key}">${esc(c.mode.name)}</a>`), `<a href="#limits">Limits</a>`].join('');
  const settings = dataTable(
    ['Setting', 'Value'],
    [
      ['Seed', count(s.seed)],
      ['Types of round asked for', count(s.k)],
      ['Sessions for each mode', count(s.sessions)],
      ['Bankroll', `${num(s.bankroll)} stakes`],
      ['Clock', `${num(s.sessionMinutes)} minutes`],
      ['Round time', `${num(s.timing.spin)} s a spin, ${num(s.timing.respin)} s a respin, ${num(s.timing.featureStart)} s for a feature start, ${num(s.timing.freeSpin)} s a free spin${s.timing.cascade === undefined ? '' : `, ${num(s.timing.cascade)} s a cascade step`}`],
      ['A feature is a dud below', stakes(s.dudThreshold)],
      ['Books a belief group needs', count(s.minGroupBooks)],
      ['Reader', s.reader],
      ['Facts', s.facts.join('; ') || 'none stated'],
    ],
  );
  return (
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>${SPRITE}<main>` +
    `<header><h1>${esc(title)}</h1><p class="sub">${esc(plural(report.modes.length, 'mode'))}, ${count(report.modes.reduce((n, m) => n + m.books, 0))} books, seed ${count(s.seed)}, ${count(s.sessions)} sessions for each mode.</p><nav aria-label="Sections">${nav}</nav></header>` +
    verdict(report, findings, contexts) +
    onePage(report, contexts) +
    sections.join('') +
    `<section id="limits"><h2>Limits</h2><ul class="plain">${report.limits.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${feelLimits(s.feel)}</section>` +
    `<footer class="pg"><details><summary>Settings of this run</summary>${settings}</details><p>Made by ${esc(report.generator)}, report version ${count(report.version)}.</p></footer>` +
    `</main><script>${SCRIPT}</script></body></html>\n`
  );
}

