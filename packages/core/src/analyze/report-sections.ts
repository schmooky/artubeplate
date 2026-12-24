// The details of a mode: everything the analyzer measures that is not a headline number. The
// report keeps them collapsed, one block for each question a reviewer asks after the first
// screen. Five kinds of chart, each with its question as the title; every other number is a row
// of a table.

import { barCell, count, dataTable, decades, esc, facts, figure, hGrid, logScale, mark, niceMax, num, oddsOf, path, pct, pctx, plot, px, rowBars, shareMax, signed, stakes, textWidth, vGrid, vRef, X, xTitle, yTitle, type Cell } from './report-charts';
import type { Check, ModeReport, WinTier } from './types';

/** "5× to 20×": a tier in words, whatever label the data carries. */
export function tierLabel(t: WinTier): string {
  if (!/\d/.test(t.label)) return t.label;
  if (t.to === null) return `${num(t.from)}× and more`;
  return t.from <= 0 ? `under ${num(t.to)}×` : `${num(t.from)}× to ${num(t.to)}×`;
}

const minutes = (v: number | null | undefined): string => (v === null || v === undefined ? 'n/a' : `${num(v)} min`);
const block = (id: string, title: string, lead: string, body: string): string => `<details class="sec" id="${id}"><summary>${esc(title)}</summary><p class="x">${esc(lead)}</p>${body}</details>`;
const sub = (title: string, body: string): string => `<h5>${esc(title)}</h5>${body}`;

// ── the payout ──────────────────────────────────────────────────────────────────────────

export function payoutSection(m: ModeReport, key: string): string {
  const p = m.payout;
  const max = shareMax(Math.max(...p.tiers.map((t) => Math.max(t.rounds, t.rtp)), 0.01));
  const chart = figure({
    id: `${key}-tiers`,
    chart: 'tiers',
    title: 'Which win sizes pay the RTP?',
    caption: 'For each size of win: how many rounds end there, and how much of the RTP those rounds pay. Sizes are multiples of the price of the round.',
    legend: [
      ['s2', 'share of the rounds'],
      ['s1', 'share of the RTP'],
    ],
    body: rowBars({
      rows: p.tiers.map((t) => ({ label: tierLabel(t), bars: [{ v: t.rounds, cls: 's2', text: pct(t.rounds) }, { v: t.rtp, cls: 's1', text: pct(t.rtp) }] })),
      max,
      tick: (v) => pct(v),
      axis: 'share',
      title: `Win sizes of ${m.name}`,
      desc: p.tiers.map((t) => `${tierLabel(t)}: ${pct(t.rounds)} of the rounds, ${pct(t.rtp)} of the RTP`).join('. '),
    }),
    table: dataTable(['Win size', 'Rounds', 'RTP'], p.tiers.map((t) => [tierLabel(t), pctx(t.rounds), pctx(t.rtp)])),
  });
  const rows: Array<[string, string, string?]> = [
    ['Mean payout of a round', stakes(p.meanPayout)],
    ['Wins below the price of the round', `${pct(p.ldwRate)} of the rounds, ${pct(p.ldwMoney)} of the RTP`, 'A win on screen, a loss on the balance.'],
    ...p.tail.map((t): [string, string] => [`Wins of ${num(t.x)}× the price and more`, `${oddsOf(t.probability)} rounds, ${pct(t.share)} of the RTP`]),
    ['RTP without a win of 100× or more', pct(p.rtpWithoutTail), 'What a player who never hits one plays at.'],
    ['Rounds between two real wins', p.drySpell.median === null ? 'n/a' : `median ${num(p.drySpell.median)}, 1 in 10 over ${num(p.drySpell.p90)}, 1 in 100 over ${num(p.drySpell.p99)}`],
    ['Evenness of the win sizes', num(p.tierEntropy), '1: every size pays the same share of the RTP. Near 0: one size pays it all.'],
    ['Largest payout', `${stakes(p.maxWin)}, ${oddsOf(p.maxWinProbability)} rounds`],
    ['Win cap', p.winCap === null ? 'none stated' : `${stakes(p.winCap)}: ${count(p.booksAtCap)} books at it, ${count(p.booksAboveCap)} above it`],
    ['Rounds to simulate for a stable RTP', `${count(p.convergenceRounds)} for ±${pctx(p.rtpError)}`, 'Fewer rounds than this and a measured RTP is noise.'],
  ];
  return block(`${key}-payout`, 'Payout: the win sizes and the tail', 'Exact numbers from the weights. They explain the hit rate, the real win rate, the volatility and the top win.', chart + facts(rows));
}

// ── the feature ─────────────────────────────────────────────────────────────────────────

function featureChart(m: ModeReport, key: string): string {
  const e = m.events!;
  const f = m.prospect?.feature;
  if (!f || e.meanFeatureWin === null) return '';
  const marks = [f.p10, f.median, f.p90, e.meanFeatureWin, ...(e.waitCost !== null && e.waitCost > 0 ? [e.waitCost] : [])].filter((v) => v > 0);
  if (!marks.length) return '';
  const lo = Math.pow(10, Math.floor(Math.log10(Math.max(0.01, Math.min(...marks) * 0.7))));
  const hi = niceMax(Math.max(...marks) * 1.6);
  const x = logScale(lo, hi);
  const top = 34;
  const bottom = 70;
  const a = x(Math.max(f.p10, lo));
  const b = x(f.p90);
  let body = vGrid(decades(lo, hi).map((d) => ({ f: x(d), label: `${num(d)}×` })), top, bottom);
  body += `<rect class="s2" x="${X(a)}" y="${px(top + 10)}" width="${X(Math.max(0.004, b - a))}" height="16"/>`;
  body += `<rect class="s1" x="${X(x(f.median))}" y="${px(top + 4)}" width="4" height="28"/>`;
  body += vRef(x(e.meanFeatureWin), top - 6, bottom, `mean ${stakes(e.meanFeatureWin)}`, top - 22);
  if (e.waitCost !== null && e.waitCost > 0) body += vRef(x(e.waitCost), top - 6, bottom, `the wait costs ${stakes(e.waitCost)}`, top - 10);
  body += xTitle('feature win, × the bet (each line is 10 times the one before)', bottom + 30);
  return figure({
    id: `${key}-feature`,
    chart: 'feature',
    title: 'What does one feature pay?',
    caption: `8 in 10 features pay between ${stakes(f.p10)} and ${stakes(f.p90)}. The best 10% take ${pct(f.topShare)} of all feature money, and ${pct(f.delivers)} of the features pay at least half of the mean.`,
    legend: [
      ['s2', '8 in 10 features'],
      ['s1', `median ${stakes(f.median)}`],
    ],
    body: plot(bottom + 36, `Feature wins of ${m.name}`, `10th percentile ${stakes(f.p10)}, median ${stakes(f.median)}, 90th percentile ${stakes(f.p90)}, mean ${stakes(e.meanFeatureWin)}.`, body, 4, 4),
  });
}

export function featureSection(m: ModeReport, key: string): string {
  const e = m.events;
  if (!e || !(e.featureBooks > 0)) return '';
  const rows: Array<[string, string, string?]> = [
    ['Books with the feature', count(e.featureBooks)],
    ['The feature starts', `${oddsOf(e.triggerRate)}${e.triggerRate < 0.5 ? ' rounds' : ' of the rounds'}`],
    ...(e.waitMedian !== null ? [['Rounds until the feature', `half wait more than ${count(e.waitMedian)}, 1 in 10 more than ${count(e.waitP90)}`] as [string, string]] : []),
    ...(e.waitCost !== null ? [['What the wait costs', `${stakes(e.waitCost)} on average; ${pct(e.refund)} of the features pay it back`] as [string, string]] : []),
    ['Mean and median feature win', `${stakes(e.meanFeatureWin)} and ${stakes(e.medianFeatureWin)} (mean ÷ median ${num(e.meanToMedian)})`],
    ['Features below the mean', pct(e.belowMeanRate)],
    [`Features under ${stakes(e.dudThreshold)}`, pct(e.dudRate), 'Duds: the feature came and paid next to nothing.'],
    ['Free spins in a feature', `${num(e.meanFreeSpins)} on average; ${pct(e.retriggerRate)} of the features retrigger`],
    ['Multiplier at work', num(e.effectiveMultiplier), 'Feature wins ÷ the same wins at multiplier 1. n/a: the books state no multiplier.'],
    ['Where the money of a feature sits', num(e.payoutCentroid), '0: all in the first free spin. 1: all in the last.'],
    ['Value against length', num(e.lengthElasticity), 'At 2 or more, long features hold most of the value. An estimate from the lengths in the books.'],
    ['Teases', `${pct(e.teaseRate)} of the rounds; ${pct(e.conversion)} of them start the feature`],
    ['Blank teases', `${pct(e.blankTeaseRate)} of the rounds, ${pct(e.blankTeaseShare)} of the teases`, 'A tease that pays less than the price.'],
  ];
  let body = featureChart(m, key) + facts(rows);
  if (e.lengths.length > 1) body += sub('By announced length', dataTable(['Free spins', 'Share of the features', 'Mean win', 'Books'], e.lengths.map((l) => [count(l.spins), pctx(l.share), stakes(l.meanWin), count(l.books)])));
  if (e.teaseMoments.length) body += sub('The tease, step by step', dataTable(['After', 'Tease is on', 'Chance of the feature then'], e.teaseMoments.map((t) => [t.step, pctx(t.rate), pctx(t.chance)])));
  return block(`${key}-feature-details`, 'Feature: the wait, the size, the teases', 'They explain the feature frequency, the typical feature and the money from the feature.', body);
}

// ── the round, step by step ─────────────────────────────────────────────────────────────

const ROLE: Record<string, string> = { floor: 'pays often and evenly', ceiling: 'carries the big wins', both: 'pays often and carries the big wins', pace: 'brings news and no money', dead: 'takes time and brings nothing' };

export function roundSection(m: ModeReport, key: string): string {
  const pr = m.prospect;
  const b = m.belief;
  if (!pr || !b) return '';
  let body = '';
  if (pr.stages.length) {
    const hope = Math.max(...pr.stages.map((s) => s.hope), 1e-9);
    const news = new Map(b.steps.map((s) => [s.step, s.share]));
    const newsMax = shareMax(Math.max(...b.steps.map((s) => s.share), 0.01));
    const rows: Cell[][] = pr.stages.map((s) => [s.stage, barCell(pct(s.reach), s.reach, 1, 's2'), barCell(stakes(s.hope), s.hope, hope), barCell(pct(news.get(s.stage) ?? 0), news.get(s.stage) ?? 0, newsMax, 's3'), pct(s.blank), s.feel]);
    body += figure({
      id: `${key}-stages`,
      chart: 'stages',
      title: 'What can the player still hope for at each step?',
      caption: 'Reach: the rounds that get to the step. Still to come: the mean of what the round pays after it. Tells: how much of the uncertainty of the round the step settles. Nothing more: the chance that the rest pays 0.',
      body: dataTable(['Step', 'Reach', 'Still to come', 'Tells', 'Nothing more', 'Feels'], rows, 'bars'),
    });
  }
  if (pr.channels.length) {
    const max = shareMax(Math.max(...pr.channels.map((c) => Math.max(c.time, c.money, c.news)), 0.01));
    body += figure({
      id: `${key}-channels`,
      chart: 'channels',
      title: 'Which mechanic does the work?',
      caption: 'Each mechanic by its share of the steps played, of the money paid and of the news. A mechanic with time and neither money nor news is dead weight.',
      legend: [
        ['s2', 'time'],
        ['s1', 'money'],
        ['s3', 'news'],
      ],
      body: rowBars({
        rows: pr.channels.map((c) => ({ label: c.mechanic, bars: [{ v: c.time, cls: c.role === 'dead' ? 'fw' : 's2', text: pct(c.time) }, { v: c.money, cls: 's1', text: pct(c.money) }, { v: c.news, cls: 's3', text: pct(c.news) }] })),
        max,
        tick: (v) => pct(v),
        axis: 'share',
        title: `Mechanics of ${m.name}`,
        desc: pr.channels.map((c) => `${c.mechanic}: ${pct(c.time)} of the time, ${pct(c.money)} of the money, ${pct(c.news)} of the news`).join('. '),
      }),
      table: dataTable(['Mechanic', 'What it does', 'In rounds', 'Mean pay', 'Pays nothing', 'Feels'], pr.channels.map((c) => [c.mechanic, ROLE[c.role] ?? c.role, pctx(c.rounds), stakes(c.meanPays), pctx(c.blank), c.meanPays > 0 ? c.feel : 'n/a'])),
    });
  }
  if (pr.chains.length) {
    body += sub('Chains: free spins, cascades, respins', dataTable(['Chain', 'In rounds', 'Links (mean, median, 9 in 10 under)', 'One more after link 1', 'News', 'Feels'], pr.chains.map((c) => [c.name, pctx(c.rounds), `${num(c.meanLinks)}, ${num(c.medianLinks)}, ${num(c.p90Links)}`, c.links[0]?.next === null || c.links[0] === undefined ? 'never' : pctx(c.links[0].next), c.trend, c.feel])));
    for (const c of pr.chains) {
      if (c.links.length < 2) continue;
      body += `<details class="tb"><summary>Every link of ${esc(c.name)}</summary>${dataTable(['Link', 'Reach', 'One more', 'Still to come', 'Pays', 'News'], c.links.map((l) => [count(l.link), pctx(l.reach), l.next === null ? 'last' : pctx(l.next), stakes(l.hope), stakes(l.pays), stakes(l.news)]))}</details>`;
    }
  }
  if (pr.pairs.length) body += sub('Mechanics in the same rounds', dataTable(['Pair', 'Together in', 'They', 'Correlation', 'Share of the variance'], pr.pairs.map((p) => [`${p.a} and ${p.b}`, pctx(p.together), p.verdict === 'stack' ? 'pay in the same rounds' : p.verdict === 'trade' ? 'make up for each other' : 'pay independently', num(p.correlation), pctx(p.varianceShare)])));
  const rows: Array<[string, string, string?]> = [
    ['Steps played after the result is decided', pct(pr.deadSteps), 'Dead steps: nothing can change any more, and the round still plays.'],
    ['Steps played with something to hope for', pct(pr.hopeTime), 'The round is worth twice its start or more, and still open.'],
    ['Steps played while a 100× win is still possible', pct(pr.dreamTime)],
    ['The 100× win stops being possible', pr.dreamCloses === null ? 'n/a' : `after ${pct(pr.dreamCloses)} of a feature round`],
    ...pr.reveal.map((r): [string, string, string] => [`Evenness of the reveal, ${r.rounds.toLowerCase()}`, `${num(r.evenness)} (${num(r.effectiveSteps)} steps that count)`, '1: every step tells the same amount. Near 0: one step tells everything.']),
    ['Rounds where one step tells everything', pct(b.oneStepRounds)],
    ['Travel of a round', stakes(b.travel), 'How far the expected result of the round moves between its start and its end, added up over the steps.'],
    ['Bad news and good news of a round', `${stakes(b.letdown)} letdown, ${stakes(b.delight)} delight`],
    ['Delight ÷ letdown in teased rounds', num(b.tingle), 'Below 1: teases hurt more than they thrill.'],
    ['Mean step up ÷ mean step down', num(b.form)],
    ['Travel in a minute, and for each bet lost', `${stakes(b.thrillPerMinute)} and ${num(b.thrillPerStakeLost)}`],
    ['Uncertainty settled inside the feature', pct(b.featureVarianceShare)],
    ['Groups of alike books behind these numbers', `${count(b.groups)}; ${pct(b.smallGroupShare)} of the news from groups under ${count(b.minGroupBooks)} books`, 'Above 10%, read this whole block as a sketch.'],
  ];
  body += sub('The round in numbers', facts(rows));
  return block(`${key}-round`, 'The round, step by step: what the player sees and when', 'For a headline number that is off, this shows where in the round it happens. It rests on the events in the books.', body);
}

// ── sessions ────────────────────────────────────────────────────────────────────────────

export function sessionSection(m: ModeReport, key: string): string {
  const s = m.sessions;
  if (!s) return '';
  let body = '';
  if (s.survival.length > 1) {
    const top = 22;
    const h = 150;
    const last = s.survival.length - 1;
    const y = (v: number): number => top + (1 - v) * h;
    const points = s.survival.map((v, i): [number, number] => [i / last, y(v)]);
    const step = last > 20 ? 10 : 5;
    const cols: Array<{ f: number; label: string }> = [];
    for (let i = 0; i <= last; i += step) cols.push({ f: i / last, label: `${i}` });
    let plotBody = hGrid([0, 0.25, 0.5, 0.75, 1].map((v) => ({ y: y(v), label: pct(v), axis: v === 0 }))) + vGrid(cols, top, top + h);
    plotBody += path(points, 's1a', top, h, true) + path(points, 's1', top, h);
    if (s.halfLife !== null && s.halfLife <= last) plotBody += vRef(s.halfLife / last, top, top + h, `half of the players are at half their money: ${minutes(s.halfLife)}`, top + h * 0.72);
    plotBody += xTitle('minutes of play', top + h + 30) + yTitle('players still in play', 44);
    body += figure({
      id: `${key}-survival`,
      chart: 'survival',
      title: 'How long does the bankroll last?',
      caption: `${count(s.sessions)} simulated players start with ${num(s.bankroll)} bets and play one stake until the money or the ${num(s.minutes)} minutes run out. ${pct(s.lasting)} are still in play at the end.`,
      body: plot(top + h + 36, `Players still in play in ${m.name}`, s.survival.map((v, i) => `minute ${i}: ${pct(v)}`).join(', '), plotBody, 44, Math.ceil(textWidth('100%')) + 4),
      table: dataTable(['Minute', 'Still in play'], s.survival.map((v, i) => [String(i), pctx(v)])),
    });
  }
  const rows: Array<[string, string, string?]> = [
    ['A session', `${num(s.meanRounds)} rounds in ${minutes(s.meanMinutes)} on average`],
    ['Result of a session', `${signed(s.meanNet)} bets on average`],
    ['Cost of play', `${num(s.lossPerMinuteFormula)} bets a minute (measured in the sessions: ${num(s.lossPerMinute)})`],
    ['Half of the players are at half their money after', s.halfLife === null ? 'more than half never get there' : minutes(s.halfLife)],
    ...(s.noFeature !== undefined ? [['Sessions without one feature', pct(s.noFeature)] as [string, string]] : []),
    ['What a player remembers', num(s.peakEnd), 'Half the largest win, half the result, in bankrolls: a rough model of memory.'],
  ];
  body += facts(rows);
  if (s.archetypes) body += sub(`${s.archetypes.k} kinds of session`, dataTable(['Kind', 'Share', 'Minutes', 'Result', 'Features'], s.archetypes.list.map((a) => [a.name, pctx(a.share), num(a.minutes), `${signed(a.net)}×`, num(a.features)])) + `<p class="x">Sessions sorted into the kinds that are most alike. The names are a guess from the numbers: read the numbers.</p>`);
  if (s.feel.length) body += `<details class="tb"><summary>Twelve numbers of a session</summary>${dataTable(['Number', 'Mean', '1 in 10 below', 'Median', '1 in 10 above'], s.feel.map((f) => [`${f.name}${f.unit ? ` (${f.unit})` : ''}`, num(f.mean), num(f.p10), num(f.median), num(f.p90)]))}</details>`;
  return block(`${key}-sessions`, 'Sessions: how long the money lasts', 'They explain the sessions that last. A model: one stake, one bankroll, a fixed clock.', body);
}

// ── rounds to read ──────────────────────────────────────────────────────────────────────

export function auditSection(m: ModeReport, key: string): string {
  const a = m.audit;
  if (!a) return '';
  let body = dataTable(
    ['Kind of round', 'Books', 'Rounds', 'Time', 'Money', 'News', 'Mean payout', 'Note'],
    a.clusters.map((c) => [c.name, count(c.books), pctx(c.rounds), pctx(c.time), pctx(c.money), pctx(c.news), stakes(c.meanPayout), c.lacksEngagement ? 'much time, little news' : '']),
  );
  body += `<p class="x">The books sorted into ${count(a.k)} kinds of round that are most alike. Time: share of the time of play. News: share of what changes the expected result. The names are a guess from the numbers.</p>`;
  if (a.rules.length) body += sub('Rules a book can break', dataTable(['Rule', 'Books', 'Rounds', 'Money'], a.rules.map((r) => [r.rule, count(r.books), pctx(r.rounds), pctx(r.money)])));
  if (a.far.books.length)
    body += sub('Books unlike the others', dataTable(['Row in the lookup table', 'Kind', 'Payout', 'Feature', 'Breaks'], a.far.books.map((f) => [count(f.row), f.cluster, stakes(f.payout), f.feature ? 'yes' : 'no', f.rules.join(', ') || 'no rule'])) + `<p class="x">${count(a.far.count)} ${a.far.count === 1 ? 'book is' : 'books are'} far from every kind (the 0.1% farthest). Read them by hand: a bug in the simulation shows here first. The row is 0-based.</p>`);
  body += facts([
    ['Fit of the kinds', `${count(a.k)} of ${count(a.requestedK)} asked; spread ${num(a.J)}${a.lloydJ === null ? '' : `, against ${num(a.lloydJ)} for plain k-means`}; separation ${num(a.silhouette)}`],
    ['Time in kinds with little news', `${pct(a.deadTime.time)} of the time for ${pct(a.deadTime.news)} of the news`],
  ]);
  return block(`${key}-rounds`, 'Rounds to read: the kinds of round and the odd books', 'For a review by hand: which rounds make up the game, and which books to open first.', body);
}

// ── the calculation ─────────────────────────────────────────────────────────────────────

export function checksSection(checks: Check[], key: string): string {
  if (!checks.length) return '';
  const rows: Cell[][] = checks.map((c) => [`${c.id} ${c.name}`, { html: `<td class="n">${c.pass === null ? 'does not apply' : `${mark(c.pass ? 'pass' : 'fail')} ${c.pass ? 'pass' : 'fail'}`}</td>` }, c.detail]);
  const failed = checks.filter((c) => c.pass === false).length;
  return block(`${key}-checks`, `Checks of the calculation: ${failed ? `${failed} of ${checks.length} fail` : `${checks.filter((c) => c.pass).length} pass`}`, 'Sums that must hold whatever the game is. Law 1 and Law 2 fail when there are too few books for the step by step numbers: the coverage line on trust says so. Any other failure is an error of the data or of the analyzer, not a matter of taste.', dataTable(['Check', 'Result', 'What was compared'], rows, 'wrap'));
}

// ── against the baseline ────────────────────────────────────────────────────────────────

export function comparisonSection(m: ModeReport, key: string): string {
  const c = m.comparison;
  if (!c) return '';
  const show = (v: number | null, unit: string): string => (v === null ? 'n/a' : unit === 'share' ? pctx(v) : unit === 'stakes' ? stakes(v) : num(v));
  const change = (x: { before: number | null; after: number | null; unit: string }): string => (x.before === null || x.after === null ? 'n/a' : x.unit === 'share' ? `${signed((x.after - x.before) * 100)} points` : signed(x.after - x.before));
  let body = figure({
    id: `${key}-compare`,
    chart: 'compare',
    title: 'What moved since the baseline?',
    caption: 'The headline numbers and the details behind them, before and after. Correct the RTP before you compare anything else.',
    body: dataTable(['Number', 'Before', 'After', 'Change'], c.metrics.map((x) => [x.label, show(x.before, x.unit), show(x.after, x.unit), change(x)])),
  });
  if (c.rounds) body += sub('Kinds of round of the baseline', dataTable(['Kind', 'Rounds before', 'Rounds after', 'Money before', 'Money after'], c.rounds.map((r) => [r.name, pctx(r.rounds[0]), pctx(r.rounds[1]), pctx(r.money[0]), pctx(r.money[1])])));
  if (c.archetypes) body += sub('Kinds of session of the baseline', dataTable(['Kind', 'Before', 'After'], c.archetypes.map((r) => [r.name, pctx(r.share[0]), pctx(r.share[1])])));
  if (c.notes.length) body += `<ul class="plain">${c.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
  return block(`${key}-baseline`, 'Baseline: what changed since the last version', 'The new books measured with the scale and the kinds of round of the baseline.', body);
}
