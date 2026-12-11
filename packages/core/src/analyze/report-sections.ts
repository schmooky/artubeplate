// The sections of the HTML report, one for each level of a mode. Each figure answers one
// question (its title) and says in one line how to read it (its caption). A figure draws the data
// the report holds and nothing else: where a chart would need numbers the report does not hold,
// it shows the numbers that exist.

import { formatValue, headlineSpec } from './headline';
import {
  X,
  axisCell,
  axisFull,
  barCell,
  cellBar,
  cellDiverging,
  count,
  dataTable,
  decades,
  dot,
  esc,
  figure,
  hGrid,
  htmlTag,
  icon,
  logScale,
  markClass,
  niceMax,
  num,
  oddsOf,
  oddsShort,
  path,
  pct,
  pctx,
  plot,
  px,
  rowBars,
  segments,
  shareMax,
  signed,
  stakes,
  svgTag,
  svgTagAt,
  tagRows,
  textWidth,
  ticks,
  vGrid,
  ICON,
  placeLabels,
  type LabelMark,
  type LabelSpot,
  vRef,
  warnTag,
  xTitle,
  yTitle,
  type Hit,
  type Row,
  type Segment,
} from './report-charts';
import { FEEL_COLUMNS } from './sessions';
import type { ChainProspect, Check, Feel, Issue, ModeReport, RevealCurve, Severity, WinTier } from './types';

export type PartKind = NonNullable<Issue['where']>['kind'];

/** What a section knows about the findings of its mode. */
export interface ModeContext {
  mode: ModeReport;
  /** The finding that points at this part, as drawn by `chart` (the key of the chart that calls). The page decides which chart holds the anchor. */
  hit(kind: PartKind, names: string | string[], chart: string): Hit | null;
  /** The worst finding about one of these headline numbers. */
  flag(...metrics: string[]): Hit | null;
  /** The finding with this id. */
  byId(id: string): Hit | null;
  /** The id of a figure. The call says that the figure exists. */
  fig(chart: string): string;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const worse = (s: Severity | undefined): s is 'error' | 'warn' => s === 'error' || s === 'warn';
const fill = (hit: Hit | null, base: string): string => (hit && worse(hit.severity) ? (hit.severity === 'error' ? 'fe' : 'fw') : base);
/** The tag of a finding next to a figure title, when the finding is a warning or an error. */
const flagTag = (hit: Hit | null): string => (hit && worse(hit.severity) ? ` ${htmlTag(hit)}` : '');
const reference = (id: string): string => {
  const s = headlineSpec(id);
  return s && s.reference !== undefined ? `test game ${formatValue(s.reference, s.unit).replace('–', 'n/a')}` : '';
};

function tile(ctx: ModeContext, label: string, value: string, note = '', ...metrics: string[]): string {
  const hit = metrics.length ? ctx.flag(...metrics) : null;
  const bad = hit && worse(hit.severity);
  return `<div class="tile${bad ? ` ${hit.severity}` : ''}"><div class="l">${esc(label)}</div><div class="v">${bad ? `<a href="#${hit.card}" title="${esc(hit.ids.join(', '))}">${icon(hit.severity)}</a>` : ''}${esc(value)}</div>${note ? `<div class="r">${esc(note)}</div>` : ''}</div>`;
}
const tiles = (list: string[]): string => `<div class="tiles">${list.join('')}</div>`;
const WIDE = '<figure class="fig wide"';
/** The figures in a grid of two columns. A figure that would sit alone in its row takes the whole row: no empty half row. */
const figs = (list: string[]): string => {
  const shown = list.filter(Boolean);
  let col = 0;
  const out = shown.map((f, i) => {
    if (f.startsWith(WIDE)) {
      col = 0;
      return f;
    }
    const alone = col === 0 && (i + 1 >= shown.length || shown[i + 1]!.startsWith(WIDE));
    col = alone ? 0 : 1 - col;
    return alone ? f.replace('<figure class="fig"', WIDE) : f;
  });
  return out.length ? `<div class="figs">${out.join('')}</div>` : '';
};
/** The tag of a finding next to a part, when it is a warning or an error, or a note. */
const anyTag = (hit: Hit | null): string => (hit ? ` ${htmlTag(hit)}` : '');
/** The class of a marked table row or cell. */
const rowMark = (hit: Hit | null): string => (hit ? `part${markClass(hit)}` : '');
/** The fill of the bar a finding names: red or amber for an error or a warning, the base colour for a note. */
const cellFill = (hit: Hit | null, named: boolean, base = 's1'): string => (named ? fill(hit, base) : base);
const feelBadge = (f: Feel): string => `<span class="bd${f === 'explosive' ? ' s2' : ''}">${esc(f)}</span>`;

// ── level 0: the payout ─────────────────────────────────────────────────────────────────

/** "1 to 2×": the label of a tier from its limits (the label of the data uses a dash). */
export function tierLabel(t: WinTier): string {
  if (t.to !== null && t.to <= 0) return 'No win';
  if (t.from <= 0 && t.to !== null) return `Below ${num(t.to)}×`;
  if (t.to === null) return `${num(t.from)}× or more`;
  return `${num(t.from)} to ${num(t.to)}×`;
}

function tiersFigure(ctx: ModeContext): string {
  const p = ctx.mode.payout;
  if (!p.tiers.length) return '';
  const max = shareMax(Math.max(...p.tiers.map((t) => Math.max(t.rounds, t.rtp))));
  const rows: Row[] = p.tiers.map((t) => ({
    label: tierLabel(t),
    hit: ctx.hit('tier', [t.label, tierLabel(t)], 'tiers'),
    bars: [
      { v: t.rounds, cls: 's1 pr', text: pct(t.rounds), tip: `${tierLabel(t)}: ${pctx(t.rounds)} of the rounds` },
      { v: t.rtp, cls: 's2', text: pct(t.rtp), tip: `${tierLabel(t)}: ${pctx(t.rtp)} of the RTP` },
    ],
  }));
  return figure({
    id: ctx.fig('tiers'),
    chart: 'tiers',
    title: 'Win tiers: which wins carry the RTP?',
    caption: 'For each size of win, the upper bar is how often it comes and the lower bar how much of the RTP it pays.',
    badge: flagTag(ctx.flag('tail100', 'tierEntropy')),
    legend: [['s1', 'Share of the rounds'], ['s2', 'Share of the RTP']],
    body: rowBars({ rows, max, tick: pct, axis: 'Share, %', title: 'Win tiers', desc: `Share of the rounds and share of the RTP for each of ${p.tiers.length} win tiers.` }),
    table: dataTable(['Win, × the price', 'Share of the rounds', 'Share of the RTP'], p.tiers.map((t) => [tierLabel(t), pctx(t.rounds), pctx(t.rtp)])),
  });
}

function tailFigure(ctx: ModeContext): string {
  const m = ctx.mode;
  const p = m.payout;
  const points = new Map<number, number>();
  for (const t of p.tiers) {
    if (t.from < 1) continue;
    const chance = p.tiers.filter((u) => u.from >= t.from).reduce((s, u) => s + u.rounds, 0);
    if (chance > 0) points.set(t.from, chance);
  }
  for (const t of p.tail) if (t.x >= 1 && t.probability > 0) points.set(t.x, t.probability);
  const largest = m.price > 0 ? p.maxWin / m.price : 0;
  if (largest >= 1 && p.maxWinProbability > 0) points.set(largest, p.maxWinProbability);
  const list = [...points].sort((a, b) => a[0] - b[0]);
  if (list.length < 2) return '';
  const cap = p.winCap !== null && m.price > 0 ? p.winCap / m.price : null;
  const xTop = Math.max(list[list.length - 1]![0], cap !== null && cap <= list[list.length - 1]![0] * 20 ? cap : 0);
  const xHi = Math.pow(10, Math.ceil(Math.log10(xTop) - 1e-9)) || 10;
  const yLo = Math.pow(10, Math.floor(Math.log10(Math.min(...list.map((q) => q[1]))) + 1e-9));
  const fx = logScale(1, Math.max(xHi, 10));
  const fy = logScale(yLo, 1);
  const top = 36;
  const ph = 190;
  const y = (v: number): number => top + ph * (1 - fy(v));
  let rows = decades(yLo, 1);
  if (rows.length > 6) rows = rows.filter((_v, i) => (rows.length - 1 - i) % 2 === 0);
  const limits = [...new Set(p.tiers.map((t) => t.from).filter((v) => v >= 1 && v <= Math.max(xHi, 10)))];
  let body = hGrid(rows.map((v) => ({ y: y(v), label: oddsShort(v), axis: v === yLo }))) + vGrid(limits.map((v) => ({ f: fx(v), label: `${num(v)}×` })), top, top + ph);
  body += path(list.map(([x, c]) => [fx(x), y(c)]), 's1', top, ph);
  const over = p.booksAboveCap > 0;
  if (cap !== null && cap <= Math.max(xHi, 10)) body += vRef(fx(cap), top - 8, top + ph, `win cap ${num(cap)}×`, top - 10, over ? 'error' : '');
  // The curve falls to the right, so the space above it is free: a marked dot gets a pin up to its tag there.
  const pins: Array<{ f: number; y: number; tag: (yy: number) => string }> = [];
  list.forEach(([x, c], i) => {
    const last = i === list.length - 1;
    const tier = p.tiers.find((t) => t.from === x);
    const hit = tier ? ctx.hit('tier', [tier.label, tierLabel(tier)], 'tail') : null;
    const cls = hit ? fill(hit, 's1') : last && over ? 'fe' : 's1';
    const tip = `${num(x)}× or more: ${oddsOf(c)} rounds`;
    if (hit) {
      body += `<g class="part${markClass(hit)}"${hit.attrs}><circle class="hl" cx="${X(fx(x))}" cy="${px(y(c))}" r="10"/>${dot(fx(x), y(c), cls, 5.5, tip)}</g>`;
      pins.push({ f: fx(x), y: y(c), tag: (yy) => svgTagAt(hit, fx(x), yy, 'end', -6) });
    } else body += dot(fx(x), y(c), cls, last ? 5 : 4, tip);
    if (last && over && !hit) pins.push({ f: fx(x), y: y(c), tag: (yy) => `<svg class="o" x="${X(fx(x))}" y="0"><use href="#i-error" class="c-error" x="${px(-6 - textWidth('above the win cap', 11) - 16)}" y="${px(yy - 10)}" width="12" height="12"/><text class="tg ha" x="-6" y="${px(yy)}" text-anchor="end">above the win cap</text></svg>` });
  });
  // The rightmost pin gets the top row: each tag reaches left of its pin, and the pins further left start lower.
  pins.sort((a, b) => b.f - a.f).forEach((pin, k) => {
    const yy = top + 16 + k * 18;
    body += `<line class="ld" x1="${X(pin.f)}" x2="${X(pin.f)}" y1="${px(yy - 4)}" y2="${px(pin.y - 6)}"/>` + pin.tag(yy);
  });
  const end = list[list.length - 1]!;
  const hundred = list.find(([x]) => x === 100);
  body += yTitle('Chance of a win this large or larger', 62) + xTitle('Win, × the price of the round (log scale)', top + ph + 30);
  const facts =
    `<div class="kv"><span>largest win <b>${num(end[0])}×</b>, ${esc(oddsOf(end[1]))} rounds</span>` +
    (hundred && hundred !== end ? `<span>100× or more: <b>${esc(oddsOf(hundred[1]))}</b> rounds</span>` : '') +
    (cap !== null ? `<span>win cap <b>${num(cap)}×</b>${over ? `, ${icon('error')} <b>${count(p.booksAboveCap)} book${p.booksAboveCap === 1 ? '' : 's'} above it</b>` : ''}</span>` : '') +
    `</div>`;
  return figure({
    id: ctx.fig('tail'),
    chart: 'tail',
    title: 'The tail: how rare are the large wins?',
    caption: 'Each dot is the exact chance of a win of that size or more, on two log scales; the ticks below are the tier limits.',
    badge: flagTag(ctx.flag('maxWin')),
    body: facts + plot(top + ph + 36, 'The tail of the payout', `Chance of a win of x times the price or more, from ${oddsOf(list[0]![1])} at ${num(list[0]![0])}× to ${oddsOf(end[1])} at ${num(end[0])}×.`, body, 62, 12),
    table: dataTable(['Win of at least', 'Chance', 'Share of the RTP from it'], list.map(([x, c]) => [`${num(x)}×`, oddsOf(c), pctx(p.tail.find((t) => t.x === x)?.share ?? null)])),
  });
}

function belowFigure(ctx: ModeContext): string {
  const p = ctx.mode.payout;
  const hit = ctx.flag('ldwRate', 'ldwMoney');
  const none = Math.max(0, 1 - p.hitRate);
  const below = fill(hit, 's1');
  const dark = (cls: string): boolean => cls === 'tr2' || cls === 'fw';
  const rounds: Segment[] = [
    { v: none, cls: 'tr2', label: 'No win', text: pct(none) },
    { v: p.ldwRate, cls: below, label: 'Win below the price', text: pct(p.ldwRate) },
    { v: p.realWinRate, cls: 's2', label: 'Pays the price or more', text: pct(p.realWinRate) },
  ];
  const money: Segment[] = [
    { v: p.ldwMoney, cls: below, label: 'Win below the price', text: pct(p.ldwMoney) },
    { v: Math.max(0, 1 - p.ldwMoney), cls: 's2', label: 'Pays the price or more', text: pct(1 - p.ldwMoney) },
  ];
  const body =
    `<text class="lb" x="-8" y="25" text-anchor="end">Rounds</text>${segments(rounds, 8, 26, dark)}` +
    `<text class="lb" x="-8" y="71" text-anchor="end">RTP</text>${segments(p.rtp > 0 ? money : [], 54, 26, dark)}`;
  return figure({
    id: ctx.fig('below'),
    chart: 'below',
    title: 'How many wins pay less than the price of the round?',
    caption: 'The top bar splits the rounds and the bottom bar the money paid; a win below the price shows as a win while the balance falls.',
    badge: flagTag(hit),
    legend: [
      ['tr2', `No win ${pct(none)}`],
      [worse(hit?.severity) ? hit!.severity : 's1', `Win below the price ${pct(p.ldwRate)} of the rounds, ${pct(p.ldwMoney)} of the RTP`],
      ['s2', `The price or more ${pct(p.realWinRate)} of the rounds`],
    ],
    body: plot(88, 'Wins below the price', `${pct(p.ldwRate)} of the rounds pay above 0 and below the price. They hold ${pct(p.ldwMoney)} of the RTP. ${pct(p.realWinRate)} pay the price or more.`, body, 52, 2),
    table: dataTable(['Rounds', 'Share of the rounds', 'Share of the RTP'], [['No win', pctx(none), '0%'], ['Win below the price', pctx(p.ldwRate), pctx(p.ldwMoney)], ['Pays the price or more', pctx(p.realWinRate), pctx(1 - p.ldwMoney)]]),
  });
}

export function payoutSection(ctx: ModeContext): string {
  const m = ctx.mode;
  const p = m.payout;
  const all: string[][] = [
    ['RTP', pctx(p.rtp), `declared ${pctx(p.declaredRtp)}`],
    ['Mean payout', stakes(p.meanPayout), ''],
    ['Volatility (SD of the payout ÷ price)', num(p.volatility), reference('volatility')],
    ['Hit rate', pctx(p.hitRate), reference('hitRate')],
    ['Real-win rate (pays the price or more)', pctx(p.realWinRate), reference('realWinRate')],
    ['Wins below the price', pctx(p.ldwRate), reference('ldwRate')],
    ['Share of the RTP from wins below the price', pctx(p.ldwMoney), reference('ldwMoney')],
    ['Tier entropy (1: every tier pays the same share)', num(p.tierEntropy), reference('tierEntropy')],
    ['RTP of a player with no win of 100× or more', pctx(p.rtpWithoutTail), ''],
    ['Largest payout', stakes(p.maxWin), `${oddsOf(p.maxWinProbability)} rounds`],
    ['Win cap', p.winCap === null ? 'none stated' : stakes(p.winCap), `${count(p.booksAtCap)} books at the cap, ${count(p.booksAboveCap)} above`],
    ['Rounds between two real wins: median, 90th and 99th percentile', `${num(p.drySpell.median)}, ${num(p.drySpell.p90)}, ${num(p.drySpell.p99)}`, reference('drySpellP90')],
    [`Rounds to simulate for an RTP within ${pct(p.rtpError)}`, count(p.convergenceRounds), 'in 95% of runs'],
  ];
  return (
    `<h3 id="${ctx.fig('payout')}">Payout</h3>` +
    tiles([
      tile(ctx, 'RTP', pct(p.rtp), `declared ${pct(p.declaredRtp)}`, 'rtp'),
      tile(ctx, 'Volatility', num(p.volatility), reference('volatility'), 'volatility'),
      tile(ctx, 'Hit rate', pct(p.hitRate), `${pct(p.realWinRate)} pay the price or more`, 'hitRate', 'realWinRate'),
      tile(ctx, 'Largest payout', stakes(p.maxWin), `${oddsOf(p.maxWinProbability)} rounds${p.winCap !== null ? `, cap ${stakes(p.winCap)}` : ''}`, 'maxWin'),
      tile(ctx, 'Rounds between real wins', p.drySpell.median === null ? 'n/a' : `${num(p.drySpell.median)}`, p.drySpell.p90 === null ? '' : `median. 1 gap in 10 is longer than ${num(p.drySpell.p90)}`, 'drySpellP90'),
    ]) +
    figs([tiersFigure(ctx), tailFigure(ctx), belowFigure(ctx)]) +
    `<details><summary>All payout numbers</summary>${dataTable(['Number', 'Value', 'Reference'], all)}</details>`
  );
}

// ── level 1: the events ─────────────────────────────────────────────────────────────────

function waitFigure(ctx: ModeContext): string {
  const e = ctx.mode.events;
  if (!e || !(e.triggerRate > 0) || e.triggerRate >= 1 || e.waitMedian === null) return '';
  const q = 1 - e.triggerRate;
  const nMax = niceMax(Math.log(0.04) / Math.log(q));
  const top = 22;
  const ph = 160;
  const y = (share: number): number => top + ph * (1 - share);
  const curve: Array<[number, number]> = [];
  for (let i = 0; i <= 48; i++) curve.push([i / 48, y(Math.pow(q, (i / 48) * nMax))]);
  let body = hGrid([0, 0.25, 0.5, 0.75, 1].map((v) => ({ y: y(v), label: v === 0.25 || v === 0.75 ? '' : pct(v), axis: v === 0 }))) + vGrid(ticks(nMax, 4).map((v) => ({ f: v / nMax, label: count(v) })), top, top + ph);
  body += path(curve, 's1', top, ph);
  const minutes = (rounds: number): string => (e.meanSeconds > 0 ? `about ${num((rounds * e.meanSeconds) / 60)} min` : '');
  // The labels sit inside the plot, right of their line, where the curve has already fallen;
  // left of it when they would run past the edge of a phone-wide plot.
  const marks: Array<[number, number, string[], number]> = [[e.waitMedian, 0.5, [`half wait more than ${count(e.waitMedian)} rounds`, minutes(e.waitMedian)], top + 14]];
  if (e.waitP90 !== null && e.waitP90 <= nMax) marks.push([e.waitP90, 0.1, [`1 in 10 more than ${count(e.waitP90)} rounds`, minutes(e.waitP90)], top + 46]);
  for (const [n, share, label, ly] of marks) {
    const f = n / nMax;
    const lines = label.filter(Boolean);
    const w = Math.max(...lines.map((t) => textWidth(t, 12)));
    const end = f * 280 + 5 + w > 280 && f * 280 - 5 - w >= -30;
    body += `<line class="rf" x1="${X(f)}" x2="${X(f)}" y1="${px(ly - 12)}" y2="${px(top + ph)}"/>`;
    body += lines.map((t, k) => `<text class="lb ha" x="${X(f)}" dx="${end ? -5 : 5}" y="${ly + k * 13}" text-anchor="${end ? 'end' : 'start'}">${esc(t)}</text>`).join('') + dot(f, y(share), 's1', 4.5, lines.join(', '));
  }
  body += yTitle('Players still waiting, %', 36, 10) + xTitle('Rounds played since the last feature', top + ph + 30);
  return figure({
    id: ctx.fig('wait'),
    chart: 'wait',
    title: 'How long does a player wait for the feature?',
    caption: 'The share of players still waiting after each round, from the trigger rate, with two marks: half of the players, and 1 in 10.',
    badge: flagTag(ctx.flag('triggerRate')),
    body: plot(top + ph + 36, 'The wait for the feature', `The feature starts ${oddsOf(e.triggerRate)} rounds. Half of the players wait more than ${count(e.waitMedian)} rounds, 1 in 10 waits more than ${count(e.waitP90)}.`, body, 36, 12),
    table: dataTable(['Mark', 'Rounds'], [['Half of the players wait longer than', count(e.waitMedian)], ['1 player in 10 waits longer than', count(e.waitP90)], ['Trigger rate', oddsOf(e.triggerRate)]]),
  });
}

function featureFigure(ctx: ModeContext): string {
  const e = ctx.mode.events;
  if (!e || !finite(e.meanFeatureWin) || !finite(e.medianFeatureWin) || !(e.meanFeatureWin > 0)) return '';
  const f = ctx.mode.prospect?.feature ?? null;
  const values = [e.meanFeatureWin, e.medianFeatureWin, e.dudThreshold, e.waitCost, f?.p10, f?.p90].filter((v): v is number => finite(v) && v > 0);
  const lo = Math.pow(10, Math.floor(Math.log10(Math.min(...values) * 0.7)));
  const hi = Math.pow(10, Math.ceil(Math.log10(Math.max(...values) * 1.3)));
  const fx = logScale(lo, hi);
  const top = 36;
  const mid = 76;
  const bottom = 112;
  const dud = ctx.flag('dudRate');
  let body = vGrid(decades(lo, hi).map((v) => ({ f: fx(v), label: `${num(v)}×` })), top, bottom);
  body += `<rect class="tr" x="0" y="${mid - 9}" width="100%" height="18" rx="3"/>`;
  if (f && f.p90 > 0) body += `<rect class="tr2" x="${X(fx(Math.max(f.p10, lo)))}" y="${mid - 9}" width="${X(fx(f.p90) - fx(Math.max(f.p10, lo)))}" height="18" rx="3"><title>${esc(`8 in 10 features pay ${stakes(f.p10)} to ${stakes(f.p90)}`)}</title></rect>`;
  if (e.dudRate !== null && e.dudThreshold > lo) body += vRef(fx(e.dudThreshold), 16, bottom, `${pct(e.dudRate)} pay less than ${stakes(e.dudThreshold)}`, 11, worse(dud?.severity) ? dud!.severity : '');
  if (finite(e.waitCost) && e.waitCost > lo && e.refund !== null) body += vRef(fx(e.waitCost), 31, bottom, `${pct(e.refund)} pay back the wait of ${stakes(e.waitCost)}`, 26);
  const label = (v: number, text: string, yy: number): string => {
    const at = fx(v);
    return `<text class="lb ha" x="${X(at)}" y="${yy}" text-anchor="${at < 0.2 ? 'start' : at > 0.8 ? 'end' : 'middle'}">${esc(text)}</text>`;
  };
  body += dot(fx(e.medianFeatureWin), mid, 's1', 5.5, `Median ${stakes(e.medianFeatureWin)}`) + dot(fx(e.meanFeatureWin), mid, 's2', 5.5, `Mean ${stakes(e.meanFeatureWin)}`);
  body += label(e.medianFeatureWin, `median ${stakes(e.medianFeatureWin)}`, mid + 25) + label(e.meanFeatureWin, `mean ${stakes(e.meanFeatureWin)}`, mid - 16);
  body += xTitle('Feature win, stakes (log scale)', bottom + 30);
  const legend: Array<[string, string]> = [['dot', 'Median'], ['s2 dot', 'Mean']];
  if (f) legend.push(['tr2', `8 in 10 features: ${stakes(f.p10)} to ${stakes(f.p90)}`]);
  const rows: string[][] = [['Median', stakes(e.medianFeatureWin)], ['Mean', stakes(e.meanFeatureWin)], [`Features below ${stakes(e.dudThreshold)}`, pctx(e.dudRate)], ['Features below the mean', pctx(e.belowMeanRate)], ['Wait cost', stakes(e.waitCost)], ['Features that pay the wait back', pctx(e.refund)]];
  if (f) rows.push(['10th percentile', stakes(f.p10)], ['90th percentile', stakes(f.p90)], ['Share of the money in the best 10% of features', pctx(f.topShare)], ['Features that pay half the mean or more', pctx(f.delivers)]);
  return figure({
    id: ctx.fig('feature'),
    chart: 'feature',
    title: 'What does a feature pay?',
    caption: 'Feature wins on a log scale: a mean far right of the median means a few large features hold the value.',
    badge: (f ? ` ${feelBadge(f.feel)}` : '') + flagTag(ctx.flag('dudRate', 'meanToMedian', 'refund', 'meanFeatureWin')),
    legend,
    body: plot(bottom + 36, 'What a feature pays', `Median ${stakes(e.medianFeatureWin)}, mean ${stakes(e.meanFeatureWin)}. ${pct(e.dudRate)} of the features pay less than ${stakes(e.dudThreshold)}.`, body, 8, 8),
    table: dataTable(['Number', 'Value'], rows),
  });
}

function lengthsFigure(ctx: ModeContext): string {
  const e = ctx.mode.events;
  if (!e || e.lengths.length < 2) return '';
  const max = niceMax(Math.max(...e.lengths.map((l) => l.meanWin)));
  const rows: Row[] = e.lengths.map((l) => ({ label: `${count(l.spins)} spins, ${pct(l.share)}`, bars: [{ v: l.meanWin, cls: 's1', text: stakes(l.meanWin), tip: `${count(l.books)} books` }] }));
  return figure({
    id: ctx.fig('lengths'),
    chart: 'lengths',
    title: 'Does a longer feature pay more?',
    caption: `The mean win of a feature by the free spins it starts with (elasticity ${num(e.lengthElasticity)}; at 2 or more the long features hold the value).`,
    badge: flagTag(ctx.flag('lengthElasticity')),
    body: rowBars({ rows, max, tick: (v) => `${num(v)}×`, axis: 'Mean feature win, stakes', title: 'Feature win by length', desc: `Mean feature win for ${e.lengths.length} lengths of the feature.` }),
    table: dataTable(['Free spins at the start', 'Books', 'Share of features', 'Mean win'], e.lengths.map((l) => [count(l.spins), count(l.books), pctx(l.share), stakes(l.meanWin)])),
  });
}

function teaseFigure(ctx: ModeContext): string {
  const e = ctx.mode.events;
  if (!e || !(e.teaseRate > 0) || e.conversion === null) return '';
  const hit = ctx.flag('blankTeaseRate', 'tingle');
  const blank = e.blankTeaseShare ?? 0;
  const paid = Math.max(0, 1 - e.conversion - blank);
  const dark = (cls: string): boolean => cls === 'tr2' || cls === 'fw';
  const teases: Segment[] = [
    { v: e.conversion, cls: 's2', label: 'Starts the feature', text: pct(e.conversion) },
    { v: paid, cls: 's1', label: 'No feature, pays the price or more', text: pct(paid) },
    { v: blank, cls: fill(hit, 'tr2'), label: 'Blank: pays less than the price', text: pct(blank) },
  ];
  const teased = e.teaseProduct !== null && e.triggerRate > 0 ? Math.min(1, e.teaseProduct / e.triggerRate) : null;
  let body = `<text class="hd" x="0" y="11">Of all teases</text>${segments(teases, 18, 26, dark)}`;
  let height = 50;
  if (teased !== null) {
    body += `<text class="hd" x="0" y="71">Of all feature starts</text>${segments([{ v: teased, cls: 's2', label: 'A tease came first', text: pct(teased) }, { v: 1 - teased, cls: 's1', label: 'No tease before it', text: pct(1 - teased) }], 78, 26, dark)}`;
    height = 110;
  }
  const legend: Array<[string, string]> = [['s2', `Tease to feature ${pct(e.conversion)}`], ['s1', `No feature, pays the price or more ${pct(paid)}`], [worse(hit?.severity) ? hit!.severity : 'tr2', `Blank tease ${pct(blank)}`]];
  return figure({
    id: ctx.fig('tease'),
    chart: 'tease',
    title: 'The tease funnel: how many teases become a feature?',
    caption: `A tease comes ${oddsOf(e.teaseRate)} rounds: the top bar shows how a tease ends${teased !== null ? `, the bottom bar how a feature starts (${pct(1 - teased)} with no tease before)` : ''}.`,
    badge: flagTag(hit),
    legend,
    body: plot(height, 'The tease funnel', `${pct(e.conversion)} of the teases start the feature, ${pct(blank)} are blank.`, body, 2, 2),
    table: dataTable(['Number', 'Value'], [['Tease rate', pctx(e.teaseRate)], ['Teases that start the feature', pctx(e.conversion)], ['Blank teases, share of the teases', pctx(e.blankTeaseShare)], ['Blank teases, share of all rounds', pctx(e.blankTeaseRate)], ['Feature starts after a tease', pctx(teased)], ['Reels a tease lasts, mean', num(e.meanTeaseReels)]]),
  });
}

function teaseChanceFigure(ctx: ModeContext): string {
  const e = ctx.mode.events;
  if (!e || !e.teaseMoments.length) return '';
  const rows: Row[] = e.teaseMoments.map((t) => ({ label: `After ${t.step}`, hit: ctx.hit('step', t.step, 'tease-chance'), bars: [{ v: t.chance, cls: 's1', text: pct(t.chance), tip: `Tease on in ${pctx(t.rate)} of the rounds` }] }));
  return figure({
    id: ctx.fig('tease-chance'),
    chart: 'tease-chance',
    title: 'How likely is the feature while the tease is on?',
    caption: 'The chance that the feature starts after each reel that leaves the tease on; suspense is largest at 50%.',
    badge: flagTag(ctx.flag('uncertainty', 'conversion')),
    body: rowBars({ rows, max: 1, tick: pct, axis: 'Chance of the feature, %', title: 'The chance of the feature at the tease', desc: e.teaseMoments.map((t) => `${t.step}: ${pct(t.chance)}`).join(', '), refs: [{ v: 0.5, label: 'most suspense' }] }),
    table: dataTable(['Tease on after', 'Share of the rounds', 'Chance of the feature', 'Uncertainty 4p(1−p)'], e.teaseMoments.map((t) => [t.step, pctx(t.rate), pctx(t.chance), num(t.uncertainty)])),
  });
}

export function eventSection(ctx: ModeContext): string {
  const e = ctx.mode.events;
  if (!e) return '';
  const all: string[][] = [
    ['Trigger rate', e.triggerRate > 0 ? oddsOf(e.triggerRate) : 'no feature', 'test game 1 in 151'],
    ['Share of the RTP from the feature', pctx(e.featureShare), reference('featureShare')],
    ['RTP of the base game', pctx(e.baseRtp), ''],
    ['Mean feature win', stakes(e.meanFeatureWin), reference('meanFeatureWin')],
    ['Median feature win', stakes(e.medianFeatureWin), ''],
    ['Mean ÷ median', num(e.meanToMedian), reference('meanToMedian')],
    [`Features below ${stakes(e.dudThreshold)}`, pctx(e.dudRate), reference('dudRate')],
    ['Wait cost', stakes(e.waitCost), ''],
    ['Features that pay the wait back', pctx(e.refund), reference('refund')],
    ['Effective multiplier', num(e.effectiveMultiplier), reference('effectiveMultiplier')],
    ['Payout centroid (1: the money comes at the last spin)', num(e.payoutCentroid), reference('payoutCentroid')],
    ['Free spins, mean', num(e.meanFreeSpins), `${pctx(e.retriggerRate)} of features retrigger`],
    ['Length elasticity', num(e.lengthElasticity), reference('lengthElasticity')],
    ['Tease rate', pctx(e.teaseRate), reference('teaseRate')],
    ['Teases that start the feature', pctx(e.conversion), reference('conversion')],
    ['Blank teases, share of all rounds', pctx(e.blankTeaseRate), reference('blankTeaseRate')],
    ['Mean round', `${num(e.meanSeconds)} s`, ''],
    ['Books the reader could not read', count(e.unreadableBooks), ''],
  ];
  return (
    `<h3 id="${ctx.fig('events')}">Events</h3>` +
    tiles([
      tile(ctx, 'Trigger rate', e.triggerRate > 0 ? oddsOf(e.triggerRate) : 'no feature', e.triggerRate > 0 && e.triggerRate < 1 ? 'rounds' : '', 'triggerRate'),
      tile(ctx, 'RTP from the feature', pct(e.featureShare), `base game ${pct(e.baseRtp)}`, 'featureShare'),
      tile(ctx, 'Mean feature', stakes(e.meanFeatureWin), `median ${stakes(e.medianFeatureWin)}`, 'meanFeatureWin', 'meanToMedian'),
      tile(ctx, `Features below ${stakes(e.dudThreshold)}`, pct(e.dudRate), reference('dudRate'), 'dudRate'),
      tile(ctx, 'Tease rate', pct(e.teaseRate), e.conversion === null ? '' : `${pct(e.conversion)} start the feature`, 'teaseRate', 'conversion'),
    ]) +
    figs([waitFigure(ctx), featureFigure(ctx), lengthsFigure(ctx), teaseFigure(ctx), teaseChanceFigure(ctx)]) +
    `<details><summary>All event numbers</summary><p class="x">Reader: ${esc(e.reader)}.</p>${dataTable(['Number', 'Value', 'Reference'], all)}</details>`
  );
}

// ── level 2: belief ─────────────────────────────────────────────────────────────────────

function varianceFigure(ctx: ModeContext): string {
  const b = ctx.mode.belief;
  if (!b || !b.byGroup.length) return '';
  const max = shareMax(Math.max(...b.byGroup.map((g) => g.share)));
  const equal = 1 / b.byGroup.length;
  const rows: Row[] = b.byGroup.map((g) => ({
    label: g.group,
    hit: ctx.hit('step', [g.group, ...b.steps.filter((s) => s.group === g.group).map((s) => s.step)], 'variance') ?? ctx.hit('stage', [g.group, ...b.steps.filter((s) => s.group === g.group).map((s) => s.step)], 'variance'),
    bars: [{ v: g.share, cls: 's1', text: pct(g.share), tip: `${g.group}: ${num(g.variance)} squared stakes` }],
  }));
  return figure({
    id: ctx.fig('variance'),
    chart: 'variance',
    title: 'Which step tells the player the result?',
    caption: 'The share of the budget of variance that each step releases, in play order: one long bar means one step tells almost everything.',
    badge: flagTag(ctx.flag('T2', 'T3', 'smallGroupShare', 'largestStepShare', 'featureVarianceShare')),
    body: rowBars({ rows, max, tick: pct, axis: 'Share of the variance released, %', title: 'Variance by step', desc: b.byGroup.map((g) => `${g.group}: ${pct(g.share)}`).join(', '), refs: equal <= max ? [{ v: equal, label: 'equal steps' }] : [] }),
    table: dataTable(['Step', 'Rounds with it', 'Mean news', 'Mean size', 'Share of the variance'], b.steps.map((s) => [s.step, pctx(s.rounds), signed(s.meanNews), num(s.meanSize), pctx(s.share)])),
  });
}

function revealPlot(ctx: ModeContext, c: RevealCurve): string {
  const n = c.points.length;
  const total = c.points.reduce((s, q) => s + Math.max(0, q.share), 0);
  if (!n || !(total > 0)) return '';
  const top = 22;
  const ph = 150;
  const y = (v: number): number => top + ph * (1 - v);
  const line: Array<[number, number]> = [[0, y(0)]];
  let run = 0;
  let jump = 0;
  const at: number[] = [];
  c.points.forEach((q, i) => {
    run += Math.max(0, q.share) / total;
    at.push(run);
    line.push([(i + 1) / n, y(run)]);
    if (q.share > c.points[jump]!.share) jump = i;
  });
  let body = hGrid([0, 0.5, 1].map((v) => ({ y: y(v), label: pct(v), axis: v === 0 })));
  body += `<line class="gl" x1="100%" x2="100%" y1="${top}" y2="${top + ph}"/>` + `<line class="rf" x1="0" x2="100%" y1="${px(y(0))}" y2="${px(y(1))}"/>`;
  // A stage a finding names: a band over its step, its dot in the colour of the finding, its tag under the axis.
  let marks = '';
  const tagged: Array<{ hit: Hit; f: number }> = [];
  c.points.forEach((q, i) => {
    const hit = ctx.hit('stage', q.stage, 'reveal') ?? ctx.hit('step', q.stage, 'reveal');
    if (!hit) return;
    const f0 = i / n;
    marks += `<g class="part${markClass(hit)}"${hit.attrs}><rect class="mb" x="${X(f0)}" y="${top}" width="${X(1 / n)}" height="${ph}"/><rect class="hl" x="${X(f0)}" y="${top}" width="${X(1 / n)}" height="${ph}" rx="2"/></g>`;
    tagged.push({ hit, f: (i + 0.5) / n });
  });
  const tags = tagRows(tagged, top + ph + 50);
  marks += tags.svg;
  body = marks + body + path(line, 's1', top, ph);
  c.points.forEach((q, i) => {
    const hit = ctx.hit('stage', q.stage, 'reveal') ?? ctx.hit('step', q.stage, 'reveal');
    const f = (i + 1) / n;
    const tip = `${q.stage}: ${pctx(q.share)} of the variance, ${pctx(at[i]!)} so far`;
    if (hit) body += dot(f, y(at[i]!), fill(hit, 's1'), 5, tip);
    else if (n <= 24 || i === jump) body += dot(f, y(at[i]!), 's1', i === jump ? 4.5 : 3.5, tip);
  });
  const big = c.points[jump]!;
  const bf = (jump + 1) / n;
  // The curve only rises: below right of a point and above left of it are clear of it.
  const right = bf <= 0.5;
  body += `<text class="lb ha" x="${X(bf)}" dx="${right ? 8 : -8}" y="${px(y(at[jump]!) + (right ? 16 : -9))}" text-anchor="${right ? 'start' : 'end'}">${esc(`${big.stage}: ${pct(big.share / total)}`)}</text>`;
  body += `<text x="0" y="${top + ph + 14}">${esc(c.points[0]!.stage)}</text><text x="100%" y="${top + ph + 14}" text-anchor="end">${esc(c.points[n - 1]!.stage)}</text>` + xTitle('Stages in play order', top + ph + 30) + yTitle('Variance released so far, %', 36, 10);
  return `<div><h5>${esc(c.rounds)} <span>${num(c.effectiveSteps)} equal steps of ${n}, evenness ${num(c.evenness)}</span></h5>${plot(top + ph + 36 + (tags.rows ? tags.rows * 15 + 4 : 0), `Reveal curve, ${c.rounds}`, `Running share of the variance over ${n} stages. The largest step is ${big.stage} with ${pct(big.share / total)}.`, body, 36, 10)}</div>`;
}

function revealFigure(ctx: ModeContext): string {
  const curves = (ctx.mode.prospect?.reveal ?? []).map((c) => revealPlot(ctx, c)).filter(Boolean);
  if (!curves.length) return '';
  const reveal = ctx.mode.prospect!.reveal;
  return figure({
    id: ctx.fig('reveal'),
    chart: 'reveal',
    title: 'When does the round give its result away?',
    caption: 'The share of the variance released after each stage: on the dashed line every stage tells the same amount, a jump means one stage decides.',
    badge: flagTag(ctx.flag('evenness', 'effectiveSteps', 'revealShare')),
    legend: [['', 'Variance released so far'], ['rf', 'Equal steps']],
    wide: true,
    body: `<div class="sm">${curves.join('')}</div>`,
    table: dataTable(['Rounds', 'Stage', 'Mechanic', 'Share of the variance', 'Released so far'], reveal.flatMap((c) => c.points.map((q) => [c.rounds, q.stage, q.mechanic, pctx(q.share), pctx(q.released)]))),
  });
}

function newsFigure(ctx: ModeContext): string {
  const b = ctx.mode.belief;
  if (!b) return '';
  const groups: Array<[string, string, number | null, string, number | null, (v: number | null) => string]> = [
    ['Steps in a round, count', 'Up', b.stepsUp, 'Down', b.stepsDown, num],
    ['Mean size of a step, stakes', 'Up', b.meanStepUp, 'Down', b.meanStepDown, stakes],
    ['News in a round, stakes', 'Good', b.goodNews, 'Bad', b.badNews, stakes],
    ['End of the round against the highest belief, stakes', 'Delight', b.delight, 'Letdown', b.letdown, stakes],
  ];
  let y = 0;
  let body = '';
  for (const [title, upLabel, up, downLabel, down, format] of groups) {
    const max = Math.max(up ?? 0, down ?? 0);
    body += `<text class="hd" x="-58" y="${y + 12}">${esc(title)}</text>`;
    [[upLabel, up, 's2'] as const, [downLabel, down, 's1'] as const].forEach(([label, v, cls], i) => {
      const by = y + 20 + i * 16;
      const w = finite(v) && max > 0 ? Math.max(0.004, v / max) : 0;
      body += `<text class="lb" x="-8" y="${by + 10}" text-anchor="end">${esc(label)}</text>` + (w > 0 ? `<rect class="${cls}" x="0" y="${by}" width="${X(w)}" height="12" rx="2"/>` : '') + `<text class="vl" x="${X(w)}" dx="5" y="${by + 10}">${esc(format(v))}</text>`;
    });
    y += 62;
  }
  return figure({
    id: ctx.fig('news'),
    chart: 'news',
    title: 'Good news against bad news: rare and large, or frequent and small?',
    caption: `Each pair of bars has its own scale; good and bad news add up to the same amount, and form ${num(b.form)} means a step up is that many times a step down.`,
    badge: flagTag(ctx.flag('tingle', 'form', 'travel', 'letdown', 'delight')),
    legend: [['s2', 'Up: good news, delight'], ['s1', 'Down: bad news, letdown']],
    body: plot(y - 8, 'Good news against bad news', `Steps up ${num(b.stepsUp)} a round of ${stakes(b.meanStepUp)}, steps down ${num(b.stepsDown)} of ${stakes(b.meanStepDown)}. Delight ${stakes(b.delight)}, letdown ${stakes(b.letdown)}.`, body, 58, 62),
    table: dataTable(['Number', 'Up, good', 'Down, bad'], [['Steps in a round', num(b.stepsUp), num(b.stepsDown)], ['Mean size of a step', stakes(b.meanStepUp), stakes(b.meanStepDown)], ['News in a round', stakes(b.goodNews), stakes(b.badNews)], ['Delight and letdown', stakes(b.delight), stakes(b.letdown)]]),
  });
}

export function beliefSection(ctx: ModeContext): string {
  const b = ctx.mode.belief;
  if (!b) return '';
  const all: string[][] = [
    ['First belief', stakes(b.startValue), ''],
    ['Travel for each round', stakes(b.travel), reference('travel')],
    ['Letdown for each round', stakes(b.letdown), reference('letdown')],
    ['Delight for each round', stakes(b.delight), reference('delight')],
    ['Tingle (delight ÷ letdown in teased rounds)', num(b.tingle), reference('tingle')],
    ['Form of the news', num(b.form), reference('form')],
    ['Largest step ÷ travel', pctx(b.largestStepShare), `${pctx(b.oneStepRounds)} of the rounds have one step`],
    ['Variance released in the feature', pctx(b.featureVarianceShare), reference('featureVarianceShare')],
    ['Variance of the payout', `${num(b.budget)} squared stakes`, `the steps release ${num(b.released)}`],
    ['Thrill for each minute', stakes(b.thrillPerMinute), reference('thrillPerMinute')],
    ['Loss for each minute', stakes(b.lossPerMinute), reference('lossPerMinute')],
    ['Travel for each stake the game keeps', num(b.thrillPerStakeLost), reference('thrillPerStakeLost')],
    ['Belief groups', count(b.groups), `${pctx(b.smallGroupShare)} of the news from groups under ${count(b.minGroupBooks)} books`],
  ];
  return (
    `<h3 id="${ctx.fig('belief')}">Belief</h3>` +
    tiles([
      tile(ctx, 'Travel for each round', stakes(b.travel), reference('travel'), 'travel'),
      tile(ctx, 'Letdown', stakes(b.letdown), `delight ${stakes(b.delight)}`, 'letdown', 'delight'),
      tile(ctx, 'Tingle', num(b.tingle), 'delight ÷ letdown in teased rounds. Below 1: teases cost more than they give', 'tingle'),
      tile(ctx, 'Thrill for each minute', stakes(b.thrillPerMinute), `loss ${stakes(b.lossPerMinute)} a minute`, 'thrillPerMinute'),
      tile(ctx, 'Travel per stake lost', num(b.thrillPerStakeLost), reference('thrillPerStakeLost'), 'thrillPerStakeLost'),
    ]) +
    figs([varianceFigure(ctx), newsFigure(ctx)]) +
    `<details><summary>All belief numbers</summary>${dataTable(['Number', 'Value', 'Reference'], all)}</details>`
  );
}

// ── the prospect ────────────────────────────────────────────────────────────────────────

/** A stake amount in 3 digits for a dense line: "83.6×", "608×". */
const stake3 = (v: number): string => (finite(v) ? `${Math.abs(v) >= 100 ? count(v) : num(Number(v.toPrecision(3)))}×` : 'n/a');

/** The column of the stage table that the number of a finding is about. */
const STAGE_CELL: Record<string, string> = { foresight: 'foresight', deadSteps: 'open', dreamCloses: 'stack', dreamTime: 'stack', hopeTime: 'stack', next: 'reach' };

function stagesFigure(ctx: ModeContext): string {
  const stages = ctx.mode.prospect?.stages ?? [];
  if (!stages.length) return '';
  const groups: string[] = [];
  for (const s of stages) if (!groups.includes(s.mechanic)) groups.push(s.mechanic);
  let body = '';
  for (const g of groups) {
    const rows = stages.filter((s) => s.mechanic === g);
    // One scale for the stages of a mechanic: the base game and the feature differ by a factor of 100.
    const scale = niceMax(Math.max(1e-9, ...rows.map((s) => Math.max(0, s.banked) + Math.max(0, s.hope, s.dream))));
    body += `<tr class="gh"><th colspan="2">${esc(g)}</th>${axisFull(stakes(scale))}<th colspan="5"></th></tr>`;
    for (const s of rows) {
      const hit = ctx.hit('stage', s.stage, 'stages') ?? ctx.hit('step', s.stage, 'stages');
      const named = new Set((hit?.metrics ?? []).map((m) => STAGE_CELL[m] ?? ''));
      const mark = (c: string): string => (hit && named.has(c) ? `mk-${hit.severity}` : '');
      const share = (c: string, v: number | null): string => barCell(v === null ? 'n/a' : pct(v), cellBar(v, 1, cellFill(hit, named.has(c))), mark(c));
      const banked = Math.max(0, s.banked);
      const hope = Math.max(0, s.hope);
      const b = Math.min(1, banked / scale);
      const h = Math.min(1 - b, hope / scale);
      // The dream is where the round can still end: banked plus the 1 in 100 best rest. Label and marker say the same.
      const dream = banked + Math.max(0, s.dream);
      const d = Math.min(1, dream / scale);
      const stack =
        `<svg width="100%" height="16" aria-hidden="true"><rect class="tr" y="2" width="100%" height="12" rx="2"/>` +
        (b > 0 ? `<rect class="s1" y="2" width="${X(Math.max(b, 0.006))}" height="12"/>` : '') +
        (h > 0 ? `<rect class="${cellFill(hit, named.has('stack'), 's2')}" x="${X(b)}" y="2" width="${X(Math.max(h, 0.006))}" height="12"/>` : '') +
        (b > 0 && h > 0 ? `<line class="gap" x1="${X(b)}" x2="${X(b)}" y1="2" y2="14"/>` : '') +
        `<svg class="o" x="${X(d)}" y="0"><rect class="dm" x="-1.5" width="3" height="16" rx="1"/></svg></svg>`;
      body +=
        `<tr class="${rowMark(hit)}"${hit ? hit.attrs : ''}><td class="nw">${esc(s.stage)}${anyTag(hit)}</td>` +
        share('reach', s.reach) +
        `<td class="wd2${mark('stack') ? ` ${mark('stack')}` : ''}"><div class="x nw">banked <b>${stake3(s.banked)}</b>, hope <b>${stake3(s.hope)}</b>, dream <b>${stake3(dream)}</b></div>${stack}</td>` +
        share('open', s.open) +
        share('foresight', s.foresight) +
        share('blank', s.blank) +
        share('delivers', s.delivers) +
        `<td>${feelBadge(s.feel)}</td></tr>`;
    }
  }
  const head =
    `<tr><th>Stage</th><th>Reach<small>share of the rounds</small></th><th>Banked, hope and dream<small>stakes, one scale for each mechanic</small></th>` +
    `<th>Open<small>result not decided</small></th><th>Foresight<small>told by the screen</small></th><th>Blank<small>nothing more is paid</small></th><th>Delivers<small>half the hope or more</small></th><th>Feel</th></tr>`;
  return figure({
    id: ctx.fig('stages'),
    chart: 'stages',
    title: 'At each stage: what is won, what is hoped for, what can still be dreamed of?',
    caption: 'One row for each stage in play order, over the rounds that reach it: read the bar for the money, the shares for the suspense that is left.',
    key: [
      ['Banked', 'paid so far, it cannot be lost.'],
      ['Hope', 'the mean of what is still to come.'],
      ['Dream', 'banked plus the 1 in 100 best rest of the round.'],
      ['Foresight', 'how much of what is to come the screen already tells; near 100% the round is given away.'],
    ],
    badge: flagTag(ctx.flag('deadSteps', 'hopeTime', 'dreamTime', 'dreamCloses', 'foresight')),
    legend: [['s1', 'Banked'], ['s2', 'Hope'], ['dm', 'Dream']],
    wide: true,
    body: `<div class="scroll"><table class="st"><thead>${head}</thead><tbody>${body}</tbody></table></div>`,
    table: dataTable(
      ['Stage', 'Chain, link', 'Mechanic', 'Reach', 'One more', 'Banked', 'Hope', 'Spread', 'Blank', 'Delivers', 'Top 10% take', 'Best rest, 1 in 100', 'Dream: banked plus best rest', 'Ceiling', 'Open', 'Foresight', 'Round to come', 'News', 'Feel'],
      stages.map((s) => [s.stage, s.chain === null ? 'n/a' : `${s.chain}, ${num(s.link)}`, s.mechanic, pctx(s.reach), pctx(s.next), stakes(s.banked), stakes(s.hope), num(s.spread), pctx(s.blank), pctx(s.delivers), pctx(s.topShare), stakes(s.dream), stakes(Math.max(0, s.banked) + Math.max(0, s.dream)), stakes(s.ceiling), pctx(s.open), pctx(s.foresight), s.remaining === undefined ? 'n/a' : pctx(s.remaining), stakes(s.news), s.feel]),
    ),
  });
}

/** The panel and the link of a chain that a finding is about, from its number: 1 the chance of one more, 2 the news. */
function chainSpot(hit: Hit, links: ChainProspect['links']): { panel: number | null; link: number | null } {
  let panel: number | null = null;
  let link: number | null = null;
  hit.metrics.forEach((m, k) => {
    const v = hit.values[k];
    if (m === 'next') {
      panel = 1;
      const i = typeof v === 'number' ? links.findIndex((l) => l.next !== null && Math.abs(l.next - v) <= 1e-9 * Math.max(1, Math.abs(v))) : -1;
      if (i >= 0) link = i;
    } else if (m === 'lastLinkNews') {
      panel = 2;
      link = links.length - 1;
    } else if (m === 'newsCentre' && panel === null) panel = 2;
  });
  return { panel, link };
}

function chainFigure(ctx: ModeContext, c: ChainProspect, index: number): string {
  const links = c.links;
  const n = links.length;
  if (!n) return '';
  const hit = ctx.hit('chain', c.name, 'chain');
  const spot = hit ? chainSpot(hit, links) : { panel: null, link: null };
  const centre = (i: number): number => (i + 0.5) / n;
  const bw = 0.62 / n;
  const P = 66;
  const tops = [18, 18 + (P + 30), 18 + 2 * (P + 30), 18 + 3 * (P + 30)];
  const bottom = tops[3]! + P;
  const first = links[0]!.reach > 0 ? links[0]!.reach : 1;
  /** The fill of a mark in a panel: the colour of the finding at the link it names. */
  const markOf = (panel: number, i: number, base: string): string => (hit && spot.panel === panel && (spot.link === null || spot.link === i) ? fill(hit, base) : base);
  let body = '';
  const tagged: Array<{ hit: Hit; f: number }> = [];
  const heading = (i: number, text: string): string => `<text class="hd" x="-40" y="${tops[i]! - 7}">${esc(text)}</text>`;
  // The part a chain finding names: a band over its link (or its panel), behind the marks.
  if (hit && spot.panel !== null) {
    const y0 = tops[spot.panel]! - 2;
    const x0 = spot.link === null ? 0 : spot.link / n;
    const w = spot.link === null ? 1 : 1 / n;
    body += `<g class="part${markClass(hit)}"${hit.attrs}><rect class="mb" x="${X(x0)}" y="${y0}" width="${X(w)}" height="${P + 4}" rx="3"/><rect class="hl" x="${X(x0)}" y="${y0}" width="${X(w)}" height="${P + 4}" rx="3"/></g>`;
    tagged.push({ hit, f: spot.link === null ? 1 : centre(spot.link) });
  }
  // A stage of this chain that a finding names: a band over its link in all four panels.
  links.forEach((l, i) => {
    const stage = ctx.mode.prospect?.stages.find((s) => s.chain === c.name && s.link === l.link);
    const h = stage ? ctx.hit('stage', stage.stage, 'chain') : null;
    if (!h) return;
    body += `<g class="part${markClass(h)}"${h.attrs}><rect class="mb" x="${X(i / n)}" y="4" width="${X(1 / n)}" height="${bottom - 4}" rx="3"/><rect class="hl" x="${X(i / n)}" y="4" width="${X(1 / n)}" height="${bottom - 4}" rx="3"/></g>`;
    tagged.push({ hit: h, f: centre(i) });
  });
  const tags = tagRows(tagged, bottom + 48, 220);
  // 1. Reach, as a funnel around its middle line.
  const F = P - 28;
  body += heading(0, 'Reach: chains that get this far');
  if (c.medianLinks >= 1 && c.medianLinks < n) body += `<line class="rf" x1="${X(c.medianLinks / n)}" x2="${X(c.medianLinks / n)}" y1="${tops[0]! + 14 + F + 2}" y2="${tops[0]! + P + 3}"/><text class="lb ha" x="${X(c.medianLinks / n)}" dx="${c.medianLinks / n > 0.6 ? -5 : 5}" y="${tops[0]! + P}" text-anchor="${c.medianLinks / n > 0.6 ? 'end' : 'start'}">${esc(`half end by link ${num(c.medianLinks)}`)}</text>`;
  const lastReach = links[n - 1]!.reach / first;
  const labelled = Math.ceil(n / 5);
  links.forEach((l, i) => {
    const h = Math.max(1.5, (F * l.reach) / first);
    const y0 = tops[0]! + 14 + (F - h) / 2;
    body += `<rect class="s1" x="${X(centre(i) - bw / 2)}" y="${px(y0)}" width="${X(bw)}" height="${px(h)}" rx="2"><title>${esc(`Link ${l.link}: ${pctx(l.reach / first)} of the chains, ${pctx(l.reach)} of the rounds`)}</title></rect>`;
    const changed = i === 0 || Math.abs(l.reach - links[i - 1]!.reach) > 1e-9;
    if (i === n - 1 || (changed && i % labelled === 0 && n - 1 - i >= labelled)) body += `<text class="vl ha" x="${X(centre(i))}" y="${tops[0]! + 10}" text-anchor="middle">${esc(pct(l.reach / first))}</text>`;
  });
  // 2. The chance of one more link.
  const y2 = (v: number): number => tops[1]! + P * (1 - v);
  body += heading(1, 'Chance of one more link, %') + hGrid([0, 0.5, 1].map((v) => ({ y: y2(v), label: pct(v), axis: v === 0 })));
  const nexts = links.map((l, i) => [i, l.next] as const).filter((q): q is readonly [number, number] => finite(q[1]));
  body += path(nexts.map(([i, v]) => [centre(i), y2(v)]), 's1', tops[1]!, P) + nexts.map(([i, v]) => dot(centre(i), y2(v), markOf(1, i, 's1'), n > 14 ? 3.5 : 4, `Link ${links[i]!.link}: ${pctx(v)} go on`)).join('');
  // 3. The size of the news.
  const newsMax = niceMax(Math.max(1e-9, ...links.map((l) => l.news)));
  const y3 = (v: number): number => tops[2]! + P * (1 - v / newsMax);
  body += heading(2, 'News of the link, stakes') + hGrid([0, newsMax / 2, newsMax].map((v) => ({ y: y3(v), label: num(v), axis: v === 0 })));
  links.forEach((l, i) => {
    const h = Math.max(l.news > 0 ? 1.5 : 0, (P * l.news) / newsMax);
    if (h > 0) body += `<rect class="${markOf(2, i, 's1')}" x="${X(centre(i) - bw / 2)}" y="${px(tops[2]! + P - h)}" width="${X(bw)}" height="${px(h)}" rx="2"><title>${esc(`Link ${l.link}: news ${stakes(l.news)}, pays ${stakes(l.pays)}`)}</title></rect>`;
  });
  // 4. Lift.
  const lifts = links.map((l, i) => [i, l.lift] as const).filter((q): q is readonly [number, number] => finite(q[1]));
  const liftMax = niceMax(Math.max(2, ...lifts.map((q) => q[1])));
  const y4 = (v: number): number => tops[3]! + P * (1 - Math.min(v, liftMax) / liftMax);
  body += heading(3, 'Lift: belief after the link ÷ before') + hGrid([0, liftMax].map((v) => ({ y: y4(v), label: num(v), axis: v === 0 })));
  body += `<line class="rf" x1="0" x2="100%" y1="${px(y4(1))}" y2="${px(y4(1))}"/><text x="-7" y="${px(y4(1) + 3.5)}" text-anchor="end">1</text>`;
  body += path(lifts.map(([i, v]) => [centre(i), y4(v)]), 's2', tops[3]!, P) + lifts.map(([i, v]) => dot(centre(i), y4(v), 's2', n > 14 ? 3.5 : 4, `Link ${links[i]!.link}: lift ${num(v)}`)).join('');
  // The links under the last panel.
  const every = Math.ceil(n / 10);
  body += links.map((l, i) => ((i % every === 0 && n - 1 - i >= every) || i === n - 1 ? `<text x="${X(centre(i))}" y="${bottom + 14}" text-anchor="middle">${esc(num(l.link))}</text>` : '')).join('') + xTitle('Link of the chain, in play order', bottom + 30);
  const facts = `<div class="kv"><span><b>${pct(c.rounds)}</b> of the rounds have it</span><span><b>${num(c.meanLinks)}</b> links on average, median <b>${num(c.medianLinks)}</b>, 9 in 10 end by <b>${num(c.p90Links)}</b></span><span>news <b>${esc(c.trend)}</b></span>${c.lastLinkNews === null ? '' : `<span>last link brings <b>${pct(c.lastLinkNews)}</b> of the news</span>`}</div>`;
  const whole = !!hit && spot.panel === null;
  const height = bottom + 36 + (tags.rows ? tags.rows * 15 + 4 : 0);
  const inner = `${facts}${plot(height, `The chain ${c.name}`, `${n} links. ${pct(lastReach)} of the chains reach the last link. News is ${c.trend}.`, body + tags.svg, 40, 10)}`;
  return figure({
    id: ctx.fig(`chain-${index}`),
    chart: 'chain',
    title: `The chain ${c.name}: does each link earn the next?`,
    caption: 'Four views of the same links in play order: who gets this far, the chance of one more, how much the link tells, how belief moves.',
    badge: ` ${feelBadge(c.feel)}${whole ? anyTag(hit) : ''}`,
    body: whole ? `<div class="part${markClass(hit)} cw"${hit!.attrs}>${inner}</div>` : inner,
    table: dataTable(['Link', 'Reach', 'One more', 'Hope', 'Pays', 'News', 'Lift'], links.map((l) => [num(l.link), pctx(l.reach), pctx(l.next), stakes(l.hope), stakes(l.pays), stakes(l.news), num(l.lift)])),
  });
}

/** The column of the mechanic table that the number of a finding is about. */
const CHANNEL_CELL: Record<string, string> = { channelTime: 'time', role: 'time', meanFeatureWin: 'money', dudRate: 'money', meanToMedian: 'money' };

function channelsFigure(ctx: ModeContext): string {
  const channels = ctx.mode.prospect?.channels ?? [];
  if (!channels.length) return '';
  const max = shareMax(Math.max(...channels.map((c) => Math.max(c.time, c.money, c.news))));
  const rows = channels
    .map((c) => {
      const hit = ctx.hit('mechanic', c.mechanic, 'channels');
      const dead = c.role === 'dead';
      const named = new Set((hit?.metrics ?? []).map((m) => CHANNEL_CELL[m] ?? ''));
      // A dead mechanic is a warning the data states: its time is the problem.
      const cls = (cell: string): string => (hit && named.has(cell) ? fill(hit, 's1') : dead && cell === 'time' ? 'fw' : 's1');
      const mark = (cell: string): string => (hit && named.has(cell) ? `mk-${hit.severity}` : '');
      const role = dead ? warnTag('dead') : `<span class="bd">${esc(c.role)}</span>`;
      return (
        `<tr class="${hit ? rowMark(hit) : dead ? 'mk-warn' : ''}"${hit ? hit.attrs : ''}><td class="nw">${esc(c.mechanic)}${anyTag(hit)}</td><td>${role}</td>` +
        barCell(pct(c.time), cellBar(c.time, max, cls('time')), mark('time')) +
        barCell(pct(c.money), cellBar(c.money, max, cls('money')), mark('money')) +
        barCell(pct(c.news), cellBar(c.news, max, cls('news')), mark('news')) +
        `<td>${feelBadge(c.feel)}</td></tr>`
      );
    })
    .join('');
  const head = `<tr><th>Mechanic</th><th>Role</th><th>Time<small>share of the stages</small></th><th>Money<small>share of the RTP</small></th><th>News<small>share of the variance</small></th><th>Feel</th></tr><tr><td></td><td></td>${axisCell(pct(max))}${axisCell(pct(max))}${axisCell(pct(max))}<td></td></tr>`;
  return figure({
    id: ctx.fig('channels'),
    chart: 'channels',
    title: 'What does each mechanic give for the time it takes?',
    caption: 'Three bars for each mechanic on one scale: a mechanic should pay or tell in proportion to the time it takes.',
    key: [
      ['Floor', 'pays often and evenly.'],
      ['Ceiling', 'carries the big wins.'],
      ['Both', 'does the two.'],
      ['Pace', 'brings news and no money.'],
      ['Dead', 'takes time and brings neither.'],
    ],
    badge: flagTag(ctx.flag('channelTime', 'channelFeel')),
    wide: true,
    body: `<div class="scroll"><table><thead>${head}</thead><tbody>${rows}</tbody></table></div>`,
    table: dataTable(['Mechanic', 'Rounds with it', 'Time', 'Money', 'News', 'Mean pay', 'Spread', 'Blank', 'Top 10% take', 'Role', 'Feel'], channels.map((c) => [c.mechanic, pctx(c.rounds), pctx(c.time), pctx(c.money), pctx(c.news), stakes(c.meanPays), num(c.spread), pctx(c.blank), pctx(c.topShare), c.role, c.feel])),
  });
}

/** The names a finding may use for a pair of mechanics. */
const pairNames = (a: string, b: string): string[] => [' + ', ' × ', ' x ', ' / ', '/', ' and ', ', ', ' & ', '|', ' | ', ' with ', ' vs ', '+'].flatMap((j) => [`${a}${j}${b}`, `${b}${j}${a}`]);

function pairsFigure(ctx: ModeContext): string {
  const pairs = ctx.mode.prospect?.pairs ?? [];
  if (!pairs.length) return '';
  const sorted = [...pairs].sort((p, q) => (q.correlation ?? 0) - (p.correlation ?? 0));
  const rows = sorted
    .map((p) => {
      const hit = ctx.hit('pair', pairNames(p.a, p.b), 'pairs');
      const mark = hit ? `mk-${hit.severity}` : '';
      const corr = p.correlation === null ? `<td class="bc"><span class="x">too few rounds</span></td>` : barCell(signed(p.correlation), cellDiverging(p.correlation, 1, cellFill(hit, true)), mark);
      return (
        `<tr class="${rowMark(hit)}"${hit ? hit.attrs : ''}><td>${esc(p.a)} <span class="x">and</span> ${esc(p.b)}${anyTag(hit)}</td><td class="n">${pct(p.together)}</td>` +
        `${corr}<td class="n">${signed(p.varianceShare, pct)}</td><td><span class="bd">${esc(p.verdict)}</span></td></tr>`
      );
    })
    .join('');
  const head = `<tr><th>Mechanics</th><th class="n">Rounds with both</th><th>Correlation of their money</th><th class="n">Share of the variance</th><th>Verdict</th></tr><tr><td></td><td></td>${axisCell('+1 stack', '−1 trade', '0 add')}<td></td><td></td></tr>`;
  return figure({
    id: ctx.fig('pairs'),
    chart: 'pairs',
    title: 'Do two mechanics pay in the same rounds?',
    caption: 'One row for each two mechanics, over the rounds that have both: a bar to the right means they pay together, to the left one pays when the other does not.',
    key: [
      ['Stack', 'they pay in the same rounds: all or nothing.'],
      ['Add', 'independent.'],
      ['Trade', 'one makes up for the other: rounds end alike.'],
    ],
    badge: flagTag(ctx.flag('pairVariance')),
    body: `<div class="scroll"><table class="pr"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`,
    table: dataTable(['Mechanics', 'Rounds with both', 'Correlation', 'Share of the variance', 'Verdict'], sorted.map((p) => [`${p.a} and ${p.b}`, pctx(p.together), p.correlation === null ? 'n/a' : signed(p.correlation), pctx(p.varianceShare), p.verdict])),
  });
}

export function prospectSection(ctx: ModeContext): string {
  const p = ctx.mode.prospect;
  if (!p) return '';
  const list = [
    tile(ctx, 'Dead steps', pct(p.deadSteps), 'stages played after the result was decided', 'deadSteps'),
    tile(ctx, 'Hope time', pct(p.hopeTime), 'stages with the round worth 2 times its start or more, result open', 'hopeTime'),
    tile(ctx, 'Dream time', pct(p.dreamTime), 'stages where a win of 100 times the price is still possible', 'dreamTime'),
  ];
  if (p.dreamCloses !== null) list.push(tile(ctx, 'The dream closes', pct(p.dreamCloses), 'of a feature round is over when the 100 times win is gone', 'dreamCloses'));
  if (p.feature) list.push(tile(ctx, 'The feature feels', p.feature.feel, `best 10% take ${pct(p.feature.topShare)}, ${pct(p.feature.delivers)} pay half the mean or more`, 'featureDelivers', 'featureTopShare'));
  return (
    `<h3 id="${ctx.fig('prospect')}">Prospect: the round as the player lives it</h3>` +
    `<p class="x">What is banked and what is still hoped for at each stage, how each chain earns its next link, what each mechanic does for its time, and when the result is given away.</p>` +
    tiles(list) +
    figs([stagesFigure(ctx), revealFigure(ctx), ...p.chains.map((c, i) => chainFigure(ctx, c, i)), channelsFigure(ctx), pairsFigure(ctx)])
  );
}

// ── the round audit ─────────────────────────────────────────────────────────────────────

/** One line of a label in an SVG, with an icon before it, at `x` with `anchor`. */
function labelLine(text: string, cls: string, x: number, y: number, anchor: LabelSpot['anchor'], sev?: Severity): string {
  if (!sev) return `<text class="${cls} ha" x="${px(x)}" y="${px(y)}" text-anchor="${anchor}">${esc(text)}</text>`;
  const tw = textWidth(text, 11.5);
  const ic = (at: number): string => `<use href="#${ICON[sev]}" class="c-${sev}" x="${px(at)}" y="${px(y - 10)}" width="12" height="12"/>`;
  if (anchor === 'end') return `${ic(x - tw - 16)}<text class="${cls} ha" x="${px(x)}" y="${px(y)}" text-anchor="end">${esc(text)}</text>`;
  const left = anchor === 'start' ? x : x - (tw + 16) / 2;
  return `${ic(left)}<text class="${cls} ha" x="${px(left + 16)}" y="${px(y)}">${esc(text)}</text>`;
}

function clustersFigure(ctx: ModeContext): string {
  const a = ctx.mode.audit;
  if (!a || !a.clusters.length) return '';
  const floor = Math.min(...a.clusters.flatMap((c) => [c.time, c.news]).filter((v) => v > 0), 0.01);
  const lo = Math.max(1e-6, Math.pow(10, Math.floor(Math.log10(floor) + 1e-9)));
  const f = logScale(lo, 1);
  const top = 12;
  const ph = 320;
  const y = (v: number): number => top + ph * (1 - f(v));
  const share = (v: number): string => (v >= 0.01 ? pct(v) : `${num(v * 100)}%`);
  const grid = decades(lo, 1);
  let body = path([[f(2 * lo), y(lo)], [1, y(0.5)]], 'zone', top, ph, true);
  body += hGrid(grid.map((v) => ({ y: y(v), label: share(v), axis: v === lo }))) + vGrid(grid.map((v) => ({ f: f(v), label: share(v) })), top, top + ph);
  body += `<line class="rf" x1="0" x2="100%" y1="${top + ph}" y2="${top}"/>`;
  const radius = (money: number): number => 4 + 20 * Math.sqrt(Math.max(0, Math.min(1, money)));
  const items = a.clusters.map((c, i) => {
    const hit = ctx.hit('cluster', c.name, 'clusters');
    const bad = !!hit && worse(hit.severity);
    return { c, i, hit, bad, flagged: bad || c.lacksEngagement, mark: { f: f(Math.max(c.time, lo)), y: y(Math.max(c.news, lo)), r: radius(c.money) } as LabelMark };
  });
  // The large bubbles first, so a small one stays on top and visible.
  for (const it of [...items].sort((p, q) => q.mark.r - p.mark.r)) {
    const { c, i, hit, bad, mark } = it;
    const cx = X(mark.f);
    const tip = `<title>${esc(`${i + 1} ${c.name}: ${pctx(c.time)} of the time, ${pctx(c.news)} of the news, ${pctx(c.money)} of the money${c.lacksEngagement ? ', dead time' : ''}`)}</title>`;
    const circle =
      `<circle class="hl" cx="${cx}" cy="${px(mark.y)}" r="${px(mark.r + 6)}"/>` +
      (bad ? `<circle class="rg2" cx="${cx}" cy="${px(mark.y)}" r="${px(mark.r + 3.5)}"/>` : '') +
      `<circle class="bb${!bad && c.lacksEngagement ? ' fw' : ''}" cx="${cx}" cy="${px(mark.y)}" r="${px(mark.r)}">${tip}</circle>`;
    body += hit ? `<g class="part${markClass(hit)}"${hit.attrs}>${circle}</g>` : circle;
  }
  // Labels: names on a wide plot, numbers on a phone. A flagged type gets its icon and its finding.
  const tagOf = (it: (typeof items)[number]): { text: string; sev: Severity } => (it.bad ? { text: it.hit!.ids.join(', '), sev: it.hit!.severity } : { text: 'dead time', sev: 'warn' });
  const marks = items.map((it) => it.mark);
  const order = items.map((_it, k) => k).sort((p, q) => Number(items[q]!.flagged) - Number(items[p]!.flagged) || items[q]!.mark.r - items[p]!.mark.r);
  const area = { top, bottom: top + ph };
  const wide = placeLabels(
    marks,
    items.map((it) => {
      const n = String(it.i + 1);
      const name = `${n} ${it.c.name}`;
      if (!it.flagged) return [{ w: textWidth(name, 11.5), h: 14 }, { w: textWidth(n, 11.5), h: 14 }];
      const tag = textWidth(tagOf(it).text, 11.5) + 16;
      return [{ w: Math.max(textWidth(name, 11.5), tag), h: 28 }, { w: Math.max(textWidth(n, 11.5), tag), h: 28 }, { w: textWidth(n, 11.5) + 16, h: 14 }];
    }),
    area,
    [590, 1050],
    order,
  );
  const narrow = placeLabels(marks, items.map((it) => [{ w: textWidth(String(it.i + 1), 11.5) + (it.flagged ? 16 : 0), h: 14 }]), area, [220, 590], order);
  const labels = (spots: typeof wide, set: 'w' | 'n'): string =>
    items
      .map((it, k) => {
        const s = spots[k];
        if (!s) return '';
        const { spot, text } = s;
        const m = it.mark;
        const base = m.y + spot.dy;
        const n = String(it.i + 1);
        const tag = tagOf(it);
        const lines: Array<[string, string, Severity | undefined]> = [];
        if (set === 'n') lines.push(it.flagged ? [n, 'tg', tag.sev] : [n, 'lb', undefined]);
        else if (!it.flagged) lines.push([text === 0 ? `${n} ${it.c.name}` : n, 'lb', undefined]);
        else if (text <= 1) lines.push([text === 0 ? `${n} ${it.c.name}` : n, 'lb', undefined], [tag.text, 'tg', tag.sev]);
        else lines.push([n, 'tg', tag.sev]);
        let out = spot.lead ? `<line class="ld" x1="${px(Math.sign(spot.dx) * m.r)}" y1="${px(m.y)}" x2="${px(spot.dx - Math.sign(spot.dx) * 2)}" y2="${px(base - 4)}"/>` : '';
        lines.forEach(([t, cls, sev], j) => (out += labelLine(t, cls, spot.dx, base - (lines.length - 1 - j) * 14, spot.anchor, sev)));
        return `<svg class="o" x="${X(m.f)}" y="0">${out}</svg>`;
      })
      .join('');
  body += `<g class="lbw">${labels(wide, 'w')}</g><g class="lbn">${labels(narrow, 'n')}</g>`;
  body += yTitle('Share of the news (log scale)', 46, 4) + xTitle('Share of the time (log scale)', top + ph + 30);

  const max = shareMax(Math.max(...a.clusters.map((c) => Math.max(c.time, c.money, c.news))));
  const rows = items
    .map(({ c, i, bad }) => {
      const hit = ctx.hit('cluster', c.name, 'clusters');
      const sev: Severity | null = bad ? hit!.severity : c.lacksEngagement ? 'warn' : null;
      const cls = sev ? (sev === 'error' ? 'fe' : 'fw') : 's1';
      const tag = bad ? ` ${htmlTag(hit!)}` : c.lacksEngagement ? ` ${warnTag('dead time')}${anyTag(hit)}` : anyTag(hit);
      const ratio = c.newsPerTime === null ? 'n/a' : num(c.newsPerTime);
      return (
        `<tr class="${sev ? `mk-${sev}` : ''}"><td><span class="num${sev ? ` ${sev}` : ''}">${i + 1}</span>${esc(c.name)}${tag}</td>` +
        barCell(pct(c.time), cellBar(c.time, max, cls)) +
        barCell(pct(c.news), cellBar(c.news, max, cls)) +
        barCell(pct(c.money), cellBar(c.money, max, 's1')) +
        `<td class="n">${c.lacksEngagement ? `${icon('warn')} ` : ''}${ratio}</td><td class="n">${pct(c.rounds)}</td></tr>`
      );
    })
    .join('');
  const head = `<tr><th>Type of round</th><th>Time<small>share of the play time</small></th><th>News<small>share of the variance</small></th><th>Money<small>share of the RTP</small></th><th class="n">News ÷ time<small>below 0.5: dead time</small></th><th class="n">Rounds</th></tr><tr><td></td>${axisCell(pct(max))}${axisCell(pct(max))}${axisCell(pct(max))}<td></td><td></td></tr>`;
  const dead = a.deadTime.clusters.length ? `${pct(a.deadTime.time)} of the play time sits in ${count(a.deadTime.clusters.length)} dead type${a.deadTime.clusters.length === 1 ? '' : 's'} that give ${pct(a.deadTime.news)} of the news.` : 'No type of round is dead time.';
  const legend: Array<[string, string]> = [['dot', 'Type of round, size: its share of the money'], ['warn dot', 'Dead time or a warning']];
  if (items.some((it) => it.bad && it.hit!.severity === 'error')) legend.push(['error dot', 'Error']);
  legend.push(['rf', 'News = time'], ['zone', 'Dead time zone: news below half the time']);
  return figure({
    id: ctx.fig('clusters'),
    chart: 'clusters',
    title: 'The round audit: which types of round take time and tell nothing?',
    caption: 'Each bubble is a type of round: above the dashed line it tells more than its share of the time, in the shaded zone less than half of it.',
    badge: flagTag(ctx.flag('deadTime', 'T7', 'J')),
    legend,
    wide: true,
    body: `<div class="kv"><span>${esc(dead)}</span></div>${plot(top + ph + 36, 'Types of round: time against news', a.clusters.map((c, i) => `${i + 1} ${c.name}: time ${pct(c.time)}, news ${pct(c.news)}, money ${pct(c.money)}${c.lacksEngagement ? ', dead time' : ''}`).join('. '), body, 46, 14)}<div class="scroll"><table class="cl"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`,
    table:
      dataTable(['Type of round', 'Books', 'Rounds', 'Mean payout', 'Time', 'Money', 'News', 'News ÷ time', 'News ÷ money', 'Feature rounds', 'Tease rounds', 'Wins below the price', 'Share of all letdown', 'Share of all delight'], a.clusters.map((c, i) => [`${i + 1} ${c.name}`, count(c.books), pctx(c.rounds), stakes(c.meanPayout), pctx(c.time), pctx(c.money), pctx(c.news), num(c.newsPerTime), num(c.newsPerMoney), pctx(c.featureRounds), pctx(c.teaseRounds), pctx(c.ldwRounds), pctx(c.letdown), pctx(c.delight)])) +
      `<p class="x">${esc(`${count(a.k)} types${a.k < a.requestedK ? ` (asked: ${count(a.requestedK)})` : ''}. J ${num(a.J)} from ${count(a.starts)} starts and ${count(a.passes)} passes. Lloyd k-means on the same data: J ${num(a.lloydJ)}${a.lloydSampled ? ' (fitted on a sample)' : ''}. Mean silhouette ${num(a.silhouette)}. The names are a heuristic: read the numbers.`)}</p>`,
  });
}

/** The finding that belongs to a rule on one book. */
const RULE_ISSUE: Record<string, string> = { 'above-cap': 'payout-above-cap', 'at-cap': 'payout-at-cap', 'unexplained-payout': 'unexplained-payout', 'feature-no-spins': 'feature-no-spins', ldw: 'ldw', 'blank-tease': 'blank-teases', 'dud-feature': 'dud-rate' };

function rulesFigure(ctx: ModeContext): string {
  const a = ctx.mode.audit;
  if (!a || !a.rules.length) return '';
  const number = (name: string): number => a.clusters.findIndex((c) => c.name === name) + 1;
  const rows = a.rules
    .map((r) => {
      const hit = ctx.byId(RULE_ISSUE[r.id] ?? r.id);
      const bad = hit && worse(hit.severity) && r.books > 0;
      let where = '<span class="x">no book fails</span>';
      if (r.books > 0 && r.clusters.length) {
        let at = 0;
        let bar = '';
        let gaps = '';
        r.clusters.forEach((c, i) => {
          const w = Math.max(0, Math.min(1 - at, c.share));
          if (w <= 0) return;
          bar += `<rect class="${bad ? fill(hit, 's1') : 's1'}${i % 2 ? ' pr' : ''}" x="${X(at)}" width="${X(w)}" height="12"><title>${esc(`${c.cluster}: ${pctx(c.share)}`)}</title></rect>`;
          at += w;
          if (at < 0.995) gaps += `<line class="gap" x1="${X(at)}" x2="${X(at)}" y1="0" y2="12"/>`;
        });
        where = `<svg width="100%" height="12" aria-hidden="true"><rect class="tr" width="100%" height="12" rx="2"/>${bar}${gaps}</svg><div class="x">${r.clusters.slice(0, 3).map((c) => `${number(c.cluster) ? `<span class="num">${number(c.cluster)}</span>` : ''}${esc(c.cluster)} ${pct(c.share)}`).join(' ')}${r.clusters.length > 3 ? `, ${count(r.clusters.length - 3)} more` : ''}</div>`;
      }
      return `<tr class="${bad ? `mk-${hit.severity}` : ''}"><td><code>${esc(r.id)}</code>${bad ? ` ${htmlTag(hit)}` : ''}<div class="x">${esc(r.rule)}</div></td><td class="n">${count(r.books)}</td><td class="n">${pct(r.rounds)}</td><td class="n">${pct(r.money)}</td><td class="wd">${where}</td></tr>`;
    })
    .join('');
  return figure({
    id: ctx.fig('rules'),
    chart: 'rules',
    title: 'Which types of round hold the books that fail a rule?',
    caption: 'A rule is a test on one book; the bar splits the rounds that fail it by type of round, the largest part first.',
    wide: true,
    body: `<div class="scroll"><table class="rl"><thead><tr><th>Rule</th><th class="n">Books</th><th class="n">Rounds</th><th class="n">Money</th><th>Where the failing rounds sit</th></tr></thead><tbody>${rows}</tbody></table></div>`,
  });
}

function farFigure(ctx: ModeContext): string {
  const a = ctx.mode.audit;
  if (!a || !a.far.books.length) return '';
  const rows = a.far.books.map((b) => [count(b.row), b.cluster, num(b.distance), stakes(b.payout), stakes(b.values[1] ?? null), count(b.values[7] ?? null), b.rules.length ? b.rules.join(', ') : 'none']);
  return figure({
    id: ctx.fig('far'),
    chart: 'far',
    title: 'Which books sit far from every type?',
    caption: `The ${count(a.far.books.length)} listed of the ${count(a.far.count)} books farthest from the centre of their type, each a rare round or an error to read (the row is the 0-based line of the book).`,
    wide: true,
    body: dataTable(['Row', 'Type of round', 'Distance', 'Payout', 'Travel', 'Free spins', 'Rules it fails'], rows) + `<p class="x">${esc(`${pct(a.far.featureShare)} of the far books are feature rounds. The largest payout ${a.far.holdsMaxPayout ? 'is' : 'is not'} among them.`)}</p>`,
  });
}

export function auditSection(ctx: ModeContext): string {
  if (!ctx.mode.audit) return '';
  return `<h3 id="${ctx.fig('audit')}">The round audit</h3>` + figs([clustersFigure(ctx), rulesFigure(ctx), farFigure(ctx)]);
}

// ── level 3: sessions ───────────────────────────────────────────────────────────────────

function survivalFigure(ctx: ModeContext): string {
  const s = ctx.mode.sessions;
  if (!s || s.survival.length < 2) return '';
  const last = s.survival.length - 1;
  const top = 40;
  const ph = 170;
  const y = (v: number): number => top + ph * (1 - Math.max(0, Math.min(1, v)));
  const hit = ctx.flag('lasting', 'halfLife');
  let body = hGrid([0, 0.25, 0.5, 0.75, 1].map((v) => ({ y: y(v), label: v === 0.25 || v === 0.75 ? '' : pct(v), axis: v === 0 }))) + vGrid(ticks(last, 6).map((v) => ({ f: v / last, label: num(v) })), top, top + ph);
  body += path(s.survival.map((v, i) => [i / last, y(v)]), 's1', top, ph);
  if (s.halfLife !== null && s.halfLife <= last) body += vRef(s.halfLife / last, top - 8, top + ph, `half-life ${num(s.halfLife)} min: half the bankroll is gone`, top - 16, worse(hit?.severity) ? hit!.severity : '');
  body += dot(1, y(s.lasting), fill(hit, 's1'), 5, `${pctx(s.lasting)} in play at minute ${num(s.minutes)}`) + `<text class="lb ha" x="100%" dx="-9" y="${px(y(s.lasting) - 9)}" text-anchor="end">${esc(`${pct(s.lasting)} still in play`)}</text>`;
  body += xTitle('Minutes played', top + ph + 30) + yTitle('Sessions in play, %', 36, 9);
  const marks = ticks(last, 6);
  return figure({
    id: ctx.fig('survival'),
    chart: 'survival',
    title: 'How long does the money last?',
    caption: `Share of ${count(s.sessions)} simulated sessions still in play at each minute, with a bankroll of ${num(s.bankroll)} stakes.`,
    badge: flagTag(hit),
    body: plot(top + ph + 36, 'Sessions still in play', `${pct(s.lasting)} of the sessions are in play after ${num(s.minutes)} minutes. Bankroll half-life: ${s.halfLife === null ? 'more than half never fall to half' : `${num(s.halfLife)} minutes`}.`, body, 36, 12),
    table: dataTable(['Minute', ...marks.map((v) => num(v))], [['Sessions in play', ...marks.map((v) => pctx(s.survival[Math.round(v)] ?? null))]]),
  });
}

const SHORT_FEEL = ['Minutes played', 'Net result', 'Largest win', 'Thrill a minute', 'Letdown a minute', 'Delight a minute', 'Blank teases a minute', 'Longest drought', 'Time to first feature', 'Features', 'Largest drawdown', 'Last 3 minutes'];

function archetypesFigure(ctx: ModeContext): string {
  const a = ctx.mode.sessions?.archetypes;
  if (!a || !a.list.length) return '';
  const cards = a.list
    .map((t) => {
      const hit = ctx.hit('archetype', t.name, 'archetypes');
      const rows = FEEL_COLUMNS.map((name, j) => {
        const z = t.centre[j] ?? 0;
        return `<tr><td>${esc(SHORT_FEEL[j] ?? name)}</td><td class="bc">${cellDiverging(z, 3, Math.abs(z) >= 1 ? 's1' : 's1 pr')}</td><td class="n">${signed(Math.round(z * 10) / 10, (v) => v.toFixed(1))}</td></tr>`;
      }).join('');
      return (
        `<div class="ac${hit ? ` part${markClass(hit)}` : ''}"${hit ? hit.attrs : ''}><h4>${esc(t.name)}${hit ? ` ${htmlTag(hit)}` : ''}</h4><div class="big">${pct(t.share)}</div>` +
        `<div class="kv"><span>of the sessions</span><span><b>${num(t.minutes)}</b> min</span><span><b>${signed(t.net)}×</b> net</span><span><b>${num(t.features)}</b> features</span></div>` +
        `<table><tbody><tr><td></td>${axisFull('+3', '−3', 'mean')}<td class="x n">SD</td></tr>${rows}</tbody></table></div>`
      );
    })
    .join('');
  return figure({
    id: ctx.fig('archetypes'),
    chart: 'archetypes',
    title: 'Session types: what do the typical sessions look like?',
    caption: 'Archetype profiles: each bar is how far the session type is from the mean session in SDs, darker from 1 SD.',
    badge: flagTag(ctx.flag('noFeatureSessions', 'peakEnd')),
    wide: true,
    body: `<div class="acs">${cards}</div>`,
    table:
      `<p class="x">Silhouette by k: the largest k within 0.01 of the best value is kept (k = ${count(a.k)}, J ${num(a.J)}, Lloyd ${num(a.lloydJ)}).</p>` +
      dataTable(['k', 'Mean silhouette', 'J', ''], a.byK.map((r) => [count(r.k), num(r.silhouette), num(r.J), r.k === a.k ? 'kept' : ''])),
  });
}

export function sessionSection(ctx: ModeContext): string {
  const s = ctx.mode.sessions;
  if (!s) return '';
  const feel = dataTable(['The 12 numbers of a session', 'Unit', 'Mean', '10th percentile', 'Median', '90th percentile'], s.feel.map((f) => [f.name, f.unit, num(f.mean), num(f.p10), num(f.median), num(f.p90)]));
  return (
    `<h3 id="${ctx.fig('sessions')}">Sessions</h3>` +
    tiles([
      tile(ctx, `In play after ${num(s.minutes)} min`, pct(s.lasting), reference('lasting'), 'lasting'),
      tile(ctx, 'Bankroll half-life', s.halfLife === null ? 'n/a' : `${num(s.halfLife)} min`, s.halfLife === null ? 'more than half never fall to half' : reference('halfLife'), 'halfLife'),
      tile(ctx, 'Loss for each minute', stakes(s.lossPerMinuteFormula), `in the sessions ${stakes(s.lossPerMinute)}`, 'lossPerMinute'),
      tile(ctx, 'Mean session', `${num(s.meanMinutes)} min`, `${num(s.meanRounds)} rounds, result ${signed(s.meanNet)}×`),
      tile(ctx, 'Peak-end score', num(s.peakEnd), reference('peakEnd'), 'peakEnd'),
    ]) +
    figs([survivalFigure(ctx), archetypesFigure(ctx)]) +
    `<details><summary>The feel vector</summary>${feel}</details>`
  );
}

// ── against a baseline ──────────────────────────────────────────────────────────────────

function changeTable(title: string, rows: Array<{ name: string; before: number; after: number }>): string {
  if (!rows.length) return '';
  const sorted = [...rows].sort((p, q) => q.after - q.before - (p.after - p.before));
  const limit = niceMax(Math.max(0.001, ...sorted.map((r) => Math.abs(r.after - r.before))) * 100) / 100;
  const points = (v: number): string => `${signed(v * 100, (a) => (a >= 10 ? a.toFixed(0) : a.toFixed(1)).replace(/\.0$/, ''))} pt`;
  const body = sorted
    .map((r) => {
      const d = r.after - r.before;
      return `<tr><td>${esc(r.name)}</td><td class="n">${pct(r.before)}</td><td class="n">${pct(r.after)}</td><td class="bc">${cellDiverging(d, limit, d >= 0 ? 's2' : 's1')}</td><td class="n">${Math.abs(d) < 5e-5 ? 'same' : points(d)}</td></tr>`;
    })
    .join('');
  const scale = `${(limit * 100).toFixed(limit < 0.01 ? 1 : 0)} pt`;
  return `<div class="scroll"><table><thead><tr><th>${esc(title)}</th><th class="n">Baseline</th><th class="n">This version</th><th>Change, points of share</th><th></th></tr><tr><td></td><td></td><td></td>${axisFull(`+${scale}`, `−${scale}`, '0')}<td></td></tr></thead><tbody>${body}</tbody></table></div>`;
}

export function comparisonSection(ctx: ModeContext): string {
  const c = ctx.mode.comparison;
  if (!c) return '';
  const rel = c.metrics.map((r) => (finite(r.before) && finite(r.after) && Math.abs(r.before) > 1e-12 ? (r.after - r.before) / Math.abs(r.before) : null));
  const limit = Math.min(1, niceMax(Math.max(0.05, ...rel.map((v) => Math.abs(v ?? 0))) * 100) / 100);
  const change = (before: number | null, after: number | null, unit: 'share' | 'stakes' | 'number'): string => {
    if (!finite(before) || !finite(after)) return 'n/a';
    const d = after - before;
    if (Math.abs(d) < 1e-9) return 'same';
    return unit === 'share' ? `${signed(d * 100, (a) => num(a))} pt` : `${signed(d)}${unit === 'stakes' ? '×' : ''}`;
  };
  const fmt = (v: number | null, unit: 'share' | 'stakes' | 'number'): string => (unit === 'share' ? pct(v) : unit === 'stakes' ? stakes(v) : num(v));
  const rows = c.metrics
    .map((r, i) => {
      const v = rel[i] ?? null;
      let cell = '<span class="x">n/a</span>';
      if (v !== null) {
        const at = 50 + Math.max(-1, Math.min(1, v / limit)) * 50;
        const from = Math.min(50, at);
        cell = `<svg width="100%" height="14" aria-hidden="true"><line class="gl" x1="0" x2="100%" y1="7" y2="7"/><rect class="s2" x="${px(from)}%" y="6" width="${px(Math.abs(at - 50))}%" height="2"/><circle class="rg" cx="50%" cy="7" r="4"/><circle class="s2" cx="${px(at)}%" cy="7" r="4.5"/></svg>`;
      }
      return `<tr><td>${esc(r.label)}</td><td class="n">${fmt(r.before, r.unit)}</td><td class="n">${fmt(r.after, r.unit)}</td><td class="bc">${cell}</td><td class="n">${change(r.before, r.after, r.unit)}</td></tr>`;
    })
    .join('');
  const scale = pct(limit);
  const head = `<tr><th>Number</th><th class="n">Baseline</th><th class="n">This version</th><th>Change against the baseline</th><th></th></tr><tr><td></td><td></td><td></td>${axisFull(`+${scale}`, `−${scale}`, '0')}<td></td></tr>`;
  const notes = c.notes.length ? `<ul class="plain">${c.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
  const list = [
    figure({
      id: ctx.fig('compare'),
      chart: 'compare',
      title: 'Against the baseline: which headline numbers moved?',
      caption: 'The ring is the baseline and the dot this version, placed by its change as a share of the baseline value.',
      legend: [['ring', 'Baseline'], ['s2 dot', 'This version']],
      wide: true,
      body: `<div class="scroll"><table><thead>${head}</thead><tbody>${rows}</tbody></table></div>`,
    }),
  ];
  if (c.rounds && c.rounds.length)
    list.push(
      figure({
        id: ctx.fig('compare-rounds'),
        chart: 'compare-rounds',
        title: 'Which types of round grew or shrank?',
        caption: 'The share of the rounds in each type of round of the baseline, before and after, grown types first.',
        body: changeTable('Type of round', c.rounds.map((r) => ({ name: r.name, before: r.rounds[0], after: r.rounds[1] }))),
        table: dataTable(['Type of round', 'Rounds', 'Time', 'Money', 'News'], c.rounds.map((r) => [r.name, ...[r.rounds, r.time, r.money, r.news].map((v) => `${pctx(v[0])} to ${pctx(v[1])}`)])),
      }),
    );
  if (c.archetypes && c.archetypes.length)
    list.push(
      figure({
        id: ctx.fig('compare-archetypes'),
        chart: 'compare-archetypes',
        title: 'Which session types grew or shrank?',
        caption: 'The share of the sessions in each session type of the baseline, before and after, grown types first.',
        body: changeTable('Session type', c.archetypes.map((r) => ({ name: r.name, before: r.share[0], after: r.share[1] }))),
      }),
    );
  return `<h3 id="${ctx.fig('baseline')}">Against the baseline</h3>${notes}${figs(list)}`;
}

// ── the tests ───────────────────────────────────────────────────────────────────────────

export function checksBlock(checks: Check[]): string {
  if (!checks.length) return '';
  const failed = checks.filter((c) => c.pass === false);
  const passed = checks.filter((c) => c.pass === true).length;
  const body = checks
    .map((c) => {
      // An exact law that fails is an error of the math or of the calculation; the others are warnings.
      const sev: Severity = c.kind === 'exact' ? 'error' : 'warn';
      const result = c.pass === null ? 'does not apply' : c.pass ? `${icon('ok')} pass` : `${icon(sev)} <b>fail</b>`;
      return `<tr${c.pass === false ? ` class="mk-${sev}"` : ''}><td><code>${esc(c.id)}</code> ${esc(c.name)}</td><td class="nw">${result}</td><td class="n">${c.residual === null ? 'n/a' : signed(c.residual)}</td><td class="wd">${esc(c.detail)}${c.pass === false ? ` <span class="x">A failure means: ${esc(c.failureMeans)}</span>` : ''}</td></tr>`;
    })
    .join('');
  const table = `<div class="scroll"><table class="tt"><thead><tr><th>Test</th><th>Result</th><th class="n">Difference</th><th>What was compared</th></tr></thead><tbody>${body}</tbody></table></div>`;
  const summary = `Tests: ${count(passed)} pass${failed.length ? `, ${count(failed.length)} fail (${failed.map((c) => c.id).join(', ')})` : ''}`;
  // A failed test stays in view.
  return `<details${failed.length ? ' open' : ''}><summary>${esc(summary)}</summary>${table}</details>`;
}
