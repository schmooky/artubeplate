// The HTML view of a report: one self-contained string. Inline CSS, inline SVG, one small inline
// script, no request to another host. Dark, readable on a phone, printable.
//
// The order of the page is the order a newcomer reads in:
// 1. The verdict, with one line on what each mode feels like.
// 2. What to fix: the errors and the warnings, each with what the player feels and the change.
// 3. The headline numbers. Each card shows the number in every mode and its own explanation:
//    what it means, what is healthy and why, what the player feels when it is off, the lever.
// 4. The coverage checklist: warnings and failures first, the lines that pass folded.
// 5. Details on demand: every other measurement, folded, one block for each mode
//    (`report-sections.ts`).
// Chart primitives are in `report-charts.ts`, the style sheet and the script in `report-css.ts`.

import { kindWord } from './core';
import { overviewOf } from './overview';
import { count, dataTable, esc, facts, figure, mark, num, pct, plot, px, segments, stakes, textWidth } from './report-charts';
import { CSS, SCRIPT } from './report-css';
import { auditSection, checksSection, comparisonSection, featureSection, payoutSection, roundSection, sessionSection } from './report-sections';
import type { AnalysisReport, CoreNumber, CoverageItem, Fix, Issue, ModeReport, Overview, Status } from './types';

const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;
const GLYPH: Record<Overview['verdict']['status'], string> = { pass: '✓', warn: '▲', fail: '✕' };

/** The block of the details that explains each headline number. */
const DETAIL: Record<string, string> = { rtp: 'payout', featureShare: 'feature-details', hitRate: 'payout', realWinRate: 'payout', volatility: 'payout', maxWin: 'payout', triggerRate: 'feature-details', typicalFeature: 'feature-details', lasting: 'sessions' };

// ── the verdict ─────────────────────────────────────────────────────────────────────────

function verdict(o: Overview, report: AnalysisReport): string {
  const v = o.verdict;
  const profile = v.profile
    .map((p) => {
      const m = report.modes.find((x) => x.name === p.mode);
      return `<li><b>${esc(p.mode)}<small>${esc(kindWord(p.kind))}${m ? `, ${stakes(m.price)} a round` : ''}</small></b><span>${esc(p.text)}</span></li>`;
    })
    .join('');
  return `<section id="verdict" class="verdict ${v.status}"><p class="k">Verdict</p><p class="t">${GLYPH[v.status]} ${esc(v.title)}</p><p>${esc(v.summary)}</p>${profile ? `<ul class="profile" aria-label="What each mode feels like">${profile}</ul>` : ''}</section>`;
}

// ── what to fix ─────────────────────────────────────────────────────────────────────────

/** Where a fix points: the headline number that shows it, else its line of the coverage checklist. */
function fixTarget(f: Fix, o: Overview, issues: Issue[]): string | null {
  const number = o.core.find((c) => c.values.some((v) => v.finding === f.id));
  if (number) return `n-${number.id}`;
  if (f.id === 'thin-data') return 'c-trust';
  const line = issues.find((i) => i.id === f.id && !i.mode && o.coverage.some((c) => c.id === i.metric));
  return line ? `c-${line.metric}` : null;
}

function fixes(o: Overview, report: AnalysisReport): string {
  const notes = report.issues.filter((i) => i.severity === 'info');
  const cards = o.fixes
    .map((f) => {
      const target = fixTarget(f, o, report.issues);
      const chips = f.modes.length ? `<span class="chips">${f.modes.map((m) => `<span class="chip">${esc(m)}</span>`).join('')}</span>` : '';
      const lines = (f.feels ? `<dt>Player feels</dt><dd>${esc(f.feels)}</dd>` : '') + `<dt>Change</dt><dd>${esc(f.change)}</dd>` + (target ? `<dt>See</dt><dd><a href="#${target}">${target.startsWith('n-') ? 'the headline number' : 'the coverage line'}</a></dd>` : '');
      return `<li class="${f.severity}" data-fix="${esc(f.id)}"><div class="fx"><h3>${esc(f.wrong)}${chips}</h3><dl>${lines}</dl></div></li>`;
    })
    .join('');
  const also = notes.length
    ? `<details class="more"><summary>Also noted: ${esc(plural(notes.length, 'smaller finding'))}, none a problem by itself</summary><div><ul class="notes">${notes.map((i) => `<li>${i.mode ? `<b>${esc(i.mode)}</b> ` : ''}${esc(i.message)}<small>${i.feel ? `${esc(i.feel)} ` : ''}${esc(i.knob)}</small></li>`).join('')}</ul></div></details>`
    : '';
  const errors = o.fixes.filter((f) => f.severity === 'error').length;
  const head = o.fixes.length ? `<small>${errors ? `${esc(plural(errors, 'error'))} first, then ` : ''}${esc(plural(o.fixes.length - errors, 'warning'))}, in the order to work in</small>` : '';
  return `<section id="fix"><h2>What to fix${head}</h2>${o.fixes.length ? `<ol class="fixes">${cards}</ol>` : '<p>Nothing to fix.</p>'}${also}</section>`;
}

// ── the headline numbers ────────────────────────────────────────────────────────────────

/** The one chart of the first screen: each mode's RTP split into base game and feature. */
function moneyChart(modes: ModeReport[]): string {
  if (!modes.some((m) => m.events && m.events.featureShare !== null)) return '';
  const l = Math.max(40, Math.ceil(Math.max(...modes.map((m) => textWidth(m.name, 11.5)))) + 12);
  let y = 4;
  let body = '';
  const rows: string[][] = [];
  for (const m of modes) {
    const e = m.events;
    body += `<text class="lb" x="-8" y="${px(y + 15)}" text-anchor="end">${esc(m.name)}</text>`;
    if (!e || e.featureShare === null) {
      body += `<rect class="tr" x="0" y="${px(y)}" width="100%" height="22"/><text x="6" y="${px(y + 15)}">${e ? 'no feature' : 'no events to read'}</text>`;
      rows.push([m.name, 'n/a', 'n/a']);
    } else {
      const feature = e.featureShare;
      body += segments([{ v: 1 - feature, cls: 's2', label: 'base game', text: pct(1 - feature) }, { v: feature, cls: 's1', label: 'feature', text: pct(feature) }], y, 22);
      rows.push([m.name, pct(1 - feature), pct(feature)]);
    }
    y += 30;
  }
  return figure({
    id: 'money',
    chart: 'money',
    title: 'Where does the RTP come from?',
    caption: 'Each bar is everything a mode pays back, split into ordinary spins and the feature.',
    legend: [
      ['s2', 'base game'],
      ['s1', 'feature'],
    ],
    body: plot(y, 'Share of the RTP from the base game and from the feature', rows.map((r) => `${r[0]}: base game ${r[1]}, feature ${r[2]}`).join('. '), body, l, 4),
    table: dataTable(['Mode', 'Base game', 'Feature'], rows),
  });
}

function numberCard(n: CoreNumber, keys: Map<string, string>): string {
  const rank: Record<Status, number> = { fail: 0, warn: 1, pass: 2, skip: 3 };
  const worst = n.values.reduce<Status>((w, v) => (rank[v.status] < rank[w] ? v.status : w), 'skip');
  const rows = n.values
    .map((v) => {
      const key = keys.get(v.mode);
      const name = key ? `<a href="#${key}-${DETAIL[n.id] ?? 'payout'}">${esc(v.mode)}</a>` : esc(v.mode);
      return `<tr class="${v.status}"><td class="m">${name}</td><td class="v">${esc(v.text)}${v.status === 'skip' ? '' : mark(v.status)}</td></tr>${v.note ? `<tr class="note"><td colspan="2">${esc(v.note)}</td></tr>` : ''}`;
    })
    .join('');
  const why = `<dt>Means</dt><dd>${esc(n.means)}</dd><dt>Healthy</dt><dd>${esc(n.healthy)}</dd><dt>When off</dt><dd>${esc(n.feels)}</dd><dt>Lever</dt><dd>${esc(n.lever)}</dd>`;
  return `<article class="num ${worst}" id="n-${esc(n.id)}" data-number="${esc(n.id)}"><h3>${esc(n.label)}</h3><p class="q">${esc(n.question)}</p><table class="vals"><tbody>${rows}</tbody></table><dl class="why">${why}</dl></article>`;
}

function numbers(o: Overview, report: AnalysisReport, keys: Map<string, string>): string {
  return `<section id="numbers"><h2>Headline numbers<small>${esc(plural(o.core.length, 'number'))}, each with what it means. A mode name opens the details behind it.</small></h2><div class="nums">${o.core.map((n) => numberCard(n, keys)).join('')}</div>${moneyChart(report.modes)}</section>`;
}

// ── the coverage checklist ──────────────────────────────────────────────────────────────

function coverage(items: CoverageItem[]): string {
  const line = (c: CoverageItem): string => `<li id="c-${esc(c.id)}" data-coverage="${esc(c.id)}" data-status="${c.status}">${mark(c.status)}<div><b>${esc(c.label)}</b><p>${esc(c.reason)}</p></div></li>`;
  const n = (s: Status): number => items.filter((c) => c.status === s).length;
  const open = items.filter((c) => c.status !== 'pass').sort((a, b) => ['fail', 'warn', 'skip'].indexOf(a.status) - ['fail', 'warn', 'skip'].indexOf(b.status));
  const passed = items.filter((c) => c.status === 'pass');
  const tally = [`${n('pass')} pass`, `${n('warn')} warn`, `${n('fail')} fail`, ...(n('skip') ? [`${n('skip')} skipped`] : [])].join(', ');
  const lead = open.length ? '' : `<p>Every line passes: the analysis is complete.</p>`;
  const folded = passed.length ? `<details class="more"><summary>${esc(plural(passed.length, 'line'))} that ${passed.length === 1 ? 'passes' : 'pass'}</summary><div><ul class="cov">${passed.map(line).join('')}</ul></div></details>` : '';
  return `<section id="coverage"><h2>Coverage<small>is the analysis complete?</small> <span class="tally">${tally}</span></h2>${lead}${open.length ? `<ul class="cov">${open.map(line).join('')}</ul>` : ''}${folded}</section>`;
}

// ── details on demand ───────────────────────────────────────────────────────────────────

function modeDetails(m: ModeReport, key: string, kind: string): string {
  const notes = m.notes.length ? `<ul class="plain x">${m.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
  const body = payoutSection(m, key) + featureSection(m, key) + roundSection(m, key) + sessionSection(m, key) + auditSection(m, key) + checksSection(m.checks, key) + comparisonSection(m, key);
  return `<details class="mode" id="${key}"><summary>${esc(m.name)}<small>${esc(kind)}, ${stakes(m.price)} a round, ${esc(plural(m.books, 'book'))}</small></summary><div>${notes}${body}</div></details>`;
}

/** What each limit of the feel rules says, in the words of the report. */
const FEEL_LIMIT_TEXT: Record<string, (v: number) => string> = {
  explosiveTopShare: (v) => `A step, a chain or a mechanic feels explosive when its best 10% of rounds take ${pct(v)} of its value or more.`,
  reliableDelivers: (v) => `It feels reliable when ${pct(v)} of its rounds or more pay half of its mean or more.`,
  deadSteps: (v) => `Dead steps: at most ${pct(v)} of the steps are played after the result is decided.`,
  oneJump: (v) => `One jump: no step settles more than ${pct(v)} of the uncertainty.`,
  evenness: (v) => `Reveal: the evenness of the reveal is ${num(v)} or more.`,
  cliff: (v) => `Cliff: the last link of a chain brings at most ${pct(v)} of the news of the chain.`,
  chainNextLow: (v) => `A chain goes on after its first link in ${pct(v)} of the cases or more.`,
  chainNextHigh: (v) => `A chain adds one more link in at most ${pct(v)} of the cases.`,
  spoiler: (v) => `Spoiler: the screen tells less than ${pct(v)} of what is to come while half of the round is still to play.`,
  hopeTime: (v) => `Hope time: ${pct(v)} of the steps or more are played with the round worth 2 times its start and the result open.`,
  dreamCloses: (v) => `The 100 times win stays possible for ${pct(v)} of a feature round or more.`,
};

function footer(report: AnalysisReport): string {
  const s = report.settings;
  const settings = facts([
    ['Seed', count(s.seed)],
    ['Kinds of round asked for', count(s.k)],
    ['Sessions for each mode', count(s.sessions)],
    ['Bankroll', `${num(s.bankroll)} bets`],
    ['Clock', `${num(s.sessionMinutes)} minutes`],
    ['Round time', `${num(s.timing.spin)} s a spin, ${num(s.timing.respin)} s a respin, ${num(s.timing.featureStart)} s for a feature start, ${num(s.timing.freeSpin)} s a free spin${s.timing.cascade === undefined ? '' : `, ${num(s.timing.cascade)} s a cascade step`}`],
    ['A feature is a dud below', stakes(s.dudThreshold)],
    ['Books a group needs', count(s.minGroupBooks)],
    ['Reader', s.reader],
    ['Facts', s.facts.join('; ') || 'none stated'],
  ]);
  const feel = Object.entries(s.feel ?? {})
    .filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]))
    .map(([key, v]) => `<li>${esc(FEEL_LIMIT_TEXT[key]?.(v) ?? `${key}: ${num(v)}.`)}</li>`);
  return (
    `<footer class="pg">` +
    `<details class="more"><summary>What these numbers do not measure</summary><div><ul class="plain">${report.limits.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div></details>` +
    (feel.length ? `<details class="more"><summary>Limits of the smaller findings on the round</summary><div><p>A value past one of these makes a note or a warning. They are this tool's own values: set yours with --feel.</p><ul class="plain">${feel.join('')}</ul></div></details>` : '') +
    `<details class="more"><summary>Settings of this run</summary><div>${settings}</div></details>` +
    `<p>The healthy ranges are this tool's own, for a slot with one main feature: set yours with --targets. Amounts are in bets, × the base bet.</p>` +
    `<p>Made with artubeplate, a community kit for slot games on the Artube RGS (${esc(report.generator)}, report version ${count(report.version)}).</p></footer>`
  );
}

/** The report as one HTML document. No external request. */
export function renderReportHtml(report: AnalysisReport): string {
  const title = `Math analysis${report.title ? `: ${report.title}` : ''}`;
  const o = overviewOf(report);
  const keys = new Map(report.modes.map((m, i) => [m.name, `m${i + 1}`]));
  const kinds = new Map(o.verdict.profile.map((p) => [p.mode, kindWord(p.kind)]));
  const s = report.settings;
  const nav = `<a href="#fix">What to fix</a> <a href="#numbers">Headline numbers</a> <a href="#coverage">Coverage</a> <a href="#details">Details</a>`;
  return (
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>` +
    `<header><h1>${esc(title)}</h1><p class="sub">${esc(plural(report.modes.length, 'mode'))}, ${esc(plural(report.modes.reduce((n, m) => n + m.books, 0), 'book'))}, seed ${count(s.seed)}, ${esc(plural(s.sessions, 'session'))} for each mode.</p><nav class="sub" aria-label="Sections">${nav}</nav></header>` +
    verdict(o, report) +
    fixes(o, report) +
    numbers(o, report, keys) +
    coverage(o.coverage) +
    `<section id="details"><h2>Details<small>every other measurement, folded. Open what a headline number sends you to.</small></h2>${report.modes.map((m) => modeDetails(m, keys.get(m.name)!, kinds.get(m.name) ?? '')).join('')}</section>` +
    footer(report) +
    `</main><script>${SCRIPT}</script></body></html>\n`
  );
}
