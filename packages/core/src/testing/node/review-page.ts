// The review page: one static HTML file that shows every representative round of a game.
//
// `artubeplate test review` plays the cases the math has (../cases) in a real browser, records a
// video of each with a ring wherever the test pressed, and hands what it recorded to this file.
// The page is one card a case: the video, what the math says the round pays, what the game paid,
// the timeline drawn as lanes (click a lane to jump the video there) and the audit. A reviewer
// reads a whole game here without playing it.
//
// Pure: data in, a string out. No file is read, nothing is fetched; the videos are linked by
// relative path and everything else is inline.

import type { AuditReport, AuditResult } from '../audit';
import type { TestCase } from '../cases';
import { roundsOf, stepsOf, type RoundView, type Timeline, type TimelineEvent } from '../timeline';
import type { TrcReport } from '../trc';

export interface ReviewCase {
  /** `base:119`, or `base:119+skips` for the pass that presses skip at every step. */
  id: string;
  /** What the math says of the round. */
  case: TestCase;
  /** `normal`: played as a player watches it. `skips`: a press at every moment that can be skipped. */
  variant: 'normal' | 'skips';
  /** The video, relative to the page. Null when the browser recorded none. */
  video: string | null;
  /** The video's time, ms, at the timeline's 0. */
  videoOffsetMs: number;
  timeline: Timeline | null;
  audit: AuditReport | null;
  /** The bet the round was played at, and the balance around it. */
  bet: number;
  balanceBefore: number;
  balanceAfter: number | null;
  /** The case could not be played to its end: why. */
  error?: string;
}

export interface ReviewData {
  title: string;
  url: string;
  math: string;
  generatedAt: string;
  /** What drew WebGL in the browser, and whether that was a software renderer. */
  renderer: string | null;
  software: boolean;
  viewport: { width: number; height: number };
  cases: ReviewCase[];
  /** The 68 rows of the checklist, when a report of them is at hand. */
  trc?: TrcReport | null;
  /** Where that report came from, in a few words. */
  trcSource?: string;
  /** Anything the reader should know about this run. */
  notes?: string[];
}

const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const num = (n: number, digits = 2): string => (Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '?');
const x = (n: number): string => `${Number.isInteger(n) ? n : +n.toFixed(2)}x`;
const secs = (ms: number): string => `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
const odds = (p: number): string => (p >= 0.1 ? `${(p * 100).toFixed(0)}% of rounds` : p > 0 ? `1 in ${Math.round(1 / p).toLocaleString('en-US')}` : 'never');
const anchor = (id: string): string => `case-${id.replace(/[^a-z0-9]+/gi, '-')}`;

const TIER: Record<string, string> = { 'no-win': 'No win', small: 'Small win', big: 'Big win', max: 'Largest win', bonus: 'Bonus', retrigger: 'Bonus with a retrigger', 'dead-bonus': 'Bonus that pays least' };

/** How a case did: what the game paid against what the math says, and the audit. */
export function verdict(c: ReviewCase): { ok: boolean; money: 'match' | 'mismatch' | 'unknown'; text: string } {
  if (c.error) return { ok: false, money: 'unknown', text: `Not played: ${c.error}` };
  const round = c.timeline ? roundsOf(c.timeline).find((r) => !r.replay) : undefined;
  if (!round || round.end === null) return { ok: false, money: 'unknown', text: 'The round did not end.' };
  const expected = c.case.payout * c.bet;
  const paid = round.totalWin ?? Number.NaN;
  const match = Math.abs(paid - expected) < 1e-6;
  const failed = c.audit?.failed ?? [];
  if (!match) return { ok: false, money: 'mismatch', text: `The math says ${num(expected)}, the game paid ${num(paid)}.` };
  if (failed.length) return { ok: false, money: 'match', text: `Paid what the math says. ${failed.length} audit rule${failed.length === 1 ? '' : 's'} failed.` };
  return { ok: true, money: 'match', text: 'Paid what the math says. The audit passed.' };
}

// ── the lanes ───────────────────────────────────────────────────────────────

interface Bar {
  from: number;
  to: number;
  label: string;
  tip: string;
  /** `accent`: lime. `strong`: white. `hatch`: a problem. Default: grey. */
  look?: 'accent' | 'strong' | 'hatch' | 'hollow';
}
interface Lane {
  name: string;
  bars: Bar[];
  /** Bars that may overlap are stacked on rows of their own. */
  stack?: boolean;
}

function lanesOf(timeline: Timeline, round: RoundView | undefined): { lanes: Lane[]; from: number; to: number } {
  const events = timeline.events;
  const from = Math.max(0, (round?.start ?? events[0]?.t ?? 0) - 400);
  const to = (round?.end ?? events[events.length - 1]?.t ?? from) + 600;
  const within = events.filter((e) => e.t >= from && e.t <= to);
  const tick = (e: TimelineEvent, label: string, tip: string, look?: Bar['look']): Bar => ({ from: e.t, to: e.t, label, tip: `${secs(e.t - from)}  ${tip}`, ...(look ? { look } : {}) });

  const phases: Bar[] = (round?.phases ?? []).map((p) => ({ from: p.start, to: p.end ?? to, label: p.name, tip: `phase ${p.name}: ${secs((p.end ?? to) - p.start)}`, look: 'strong' as const }));
  const steps: Bar[] = stepsOf(within).map((s) => {
    const about = s.data ? Object.entries(s.data).map(([k, v]) => `${k} ${String(v)}`).join(', ') : '';
    return { from: s.start, to: s.end ?? to, label: s.label ?? s.kind, tip: `${s.kind}${s.label ? ` "${s.label}"` : ''}: ${secs((s.end ?? to) - s.start)}${about ? ` (${about})` : ''}${s.end === null ? ', still open' : ''}`, look: 'accent' as const };
  });
  const input: Bar[] = within.filter((e) => e.type === 'input').map((e) => tick(e, e.action, `${e.action}${e.detail ? ` ${e.detail}` : ''} by ${e.via}: ${e.accepted ? 'taken' : 'refused'}`, e.accepted ? 'accent' : 'hollow'));
  for (const e of within) if (e.type === 'turbo' && e.what === 'skip') input.push(tick(e, 'skip lands', 'the game took a skip', 'strong'));
  const server: Bar[] = [];
  for (const e of within) {
    if (e.type !== 'request') continue;
    const answer = within.find((r) => r.type === 'response' && r.method === e.method && r.seq > e.seq);
    server.push({ from: e.t, to: answer?.t ?? to, label: e.method, tip: `${e.method}${answer && answer.type === 'response' ? `: ${answer.ok ? 'answered' : 'failed'} in ${secs(answer.t - e.t)}` : ': no answer'}`, look: answer && answer.type === 'response' && answer.ok ? 'strong' : 'hatch' });
  }
  for (const e of within) if (e.type === 'net') server.push(tick(e, e.event, `connection: ${e.event}${e.detail ? ` (${e.detail})` : ''}`));
  const money: Bar[] = [];
  for (const e of within) {
    if (e.type === 'balance') money.push(tick(e, `bal ${num(e.value)}`, `balance reads ${num(e.value)}`, 'strong'));
    else if (e.type === 'win' && e.value > 0) money.push(tick(e, `win ${num(e.value)}`, `${e.target} reads ${num(e.value)}`, 'accent'));
    else if (e.type === 'report') money.push(tick(e, 'reported', `round reported: win ${num(e.win)}, stake ${num(e.stake)}`));
    else if (e.type === 'counter') money.push(tick(e, `${e.target === 'freeSpins' ? 'fs' : 'frc'} ${e.value}`, `${e.target} counter reads ${e.value}`));
  }
  const notices: Bar[] = [];
  for (const e of within) {
    if (e.type === 'notice') {
      const closed = within.find((n) => n.type === 'notice:end' && n.id === e.id);
      notices.push({ from: e.t, to: closed?.t ?? to, label: e.title ?? e.message, tip: `notice "${e.title ?? e.message}"${e.busy ? ' (a spinner)' : ''}${e.actions.length ? `: ${e.actions.join(' / ')}` : ''}`, look: e.busy ? 'hollow' : 'strong' });
    } else if (e.type === 'error') notices.push(tick(e, `error ${e.code}`, `the server sent error ${e.code}`, 'hatch'));
    else if (e.type === 'phase:error') notices.push(tick(e, 'phase threw', `phase ${e.name} threw: ${e.message}`, 'hatch'));
  }
  const sound: Bar[] = within.filter((e) => e.type === 'sound').map((e) => tick(e, e.type === 'sound' ? (e.name ?? e.kind) : '', e.type === 'sound' ? `${e.kind} ${e.name ?? ''}`.trim() : ''));
  const reels: Bar[] = within.filter((e) => e.type === 'reel:stop').map((e) => tick(e, e.type === 'reel:stop' ? `reel ${e.reel}` : '', e.type === 'reel:stop' ? `reel ${e.reel} stopped` : '', 'strong'));
  const stalls: Bar[] = within.filter((e) => e.type === 'stall').map((e) => ({ from: e.t - (e.type === 'stall' ? e.ms : 0), to: e.t, label: 'no frame', tip: e.type === 'stall' ? `no frame for ${secs(e.ms)}${e.hidden ? ' (tab hidden)' : ''}` : '', look: 'hatch' as const }));

  const lanes: Lane[] = [
    { name: 'phase', bars: phases },
    { name: 'step', bars: steps, stack: true },
    { name: 'input', bars: input },
    { name: 'server', bars: server },
    { name: 'money', bars: money },
    { name: 'notice', bars: notices, stack: true },
    { name: 'reels', bars: reels },
    { name: 'sound', bars: sound },
    { name: 'stall', bars: stalls },
  ].filter((l) => l.bars.length > 0);
  return { lanes, from, to };
}

/** The timeline of a round as lanes, in SVG. `data-t` is the timeline's ms: the page's script seeks the video there. */
export function lanesSvg(timeline: Timeline, round: RoundView | undefined, width = 1180): string {
  const { lanes, from, to } = lanesOf(timeline, round);
  if (!lanes.length) return '';
  const LABEL = 76;
  const ROW = 22;
  const span = Math.max(1, to - from);
  const px = (t: number): number => LABEL + ((Math.min(Math.max(t, from), to) - from) / span) * (width - LABEL - 8);
  let y = 22;
  const parts: string[] = [];
  // the axis: a mark every second, or every 5 on a long round
  const stepMs = span > 60_000 ? 10_000 : span > 20_000 ? 5000 : span > 8000 ? 2000 : 1000;
  const grid: string[] = [];
  for (let t = Math.ceil(from / stepMs) * stepMs; t <= to; t += stepMs) {
    grid.push(`<line class="grid" x1="${px(t).toFixed(1)}" x2="${px(t).toFixed(1)}" y1="16" y2="{H}"/><text class="axis" x="${(px(t) + 3).toFixed(1)}" y="12">${((t - from) / 1000).toFixed(0)}s</text>`);
  }
  for (const lane of lanes) {
    // rows inside a stacked lane: each bar on the first row it does not overlap
    const rows: Bar[][] = [];
    for (const bar of [...lane.bars].sort((a, b) => a.from - b.from || b.to - a.to)) {
      const row = lane.stack ? rows.find((r) => r[r.length - 1]!.to <= bar.from) : rows[0];
      if (row) row.push(bar);
      else rows.push([bar]);
    }
    parts.push(`<text class="lane" x="0" y="${y + 15}">${esc(lane.name)}</text>`);
    for (const row of rows) {
      for (const bar of row) {
        const x0 = px(bar.from);
        const w = Math.max(px(bar.to) - x0, 0);
        const look = bar.look ?? 'plain';
        const tip = `<title>${esc(bar.tip)}</title>`;
        if (w < 3) parts.push(`<g class="seek" data-t="${Math.round(bar.from)}">${tip}<rect class="tick ${look}" x="${(x0 - 1.5).toFixed(1)}" y="${y + 2}" width="3" height="${ROW - 6}"/></g>`);
        else {
          const text = w > 34 ? `<text class="bar-label ${look}" x="${(x0 + 5).toFixed(1)}" y="${y + 14}">${esc(bar.label.length * 6.4 > w - 8 ? `${bar.label.slice(0, Math.max(1, Math.floor((w - 14) / 6.4)))}…` : bar.label)}</text>` : '';
          parts.push(`<g class="seek" data-t="${Math.round(bar.from)}">${tip}<rect class="bar ${look}" x="${x0.toFixed(1)}" y="${y + 2}" width="${w.toFixed(1)}" height="${ROW - 6}"/>${text}</g>`);
        }
      }
      y += ROW;
    }
    parts.push(`<line class="rule" x1="0" x2="${width}" y1="${y}" y2="${y}"/>`);
    y += 2;
  }
  const height = y + 4;
  return `<svg class="lanes" viewBox="0 0 ${width} ${height}" width="100%" preserveAspectRatio="xMinYMin meet" data-from="${Math.round(from)}" data-to="${Math.round(to)}" data-label="${LABEL}" data-width="${width}" role="img" aria-label="The round's timeline">
<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#0b0b0b"/><line x1="0" y1="0" x2="0" y2="6" stroke="#fff" stroke-width="3"/></pattern></defs>
${grid.join('').replace(/\{H\}/g, String(height))}
${parts.join('\n')}
<line class="playhead" x1="${LABEL}" x2="${LABEL}" y1="14" y2="${height}"/>
</svg>`;
}

// ── the page ────────────────────────────────────────────────────────────────

const CSS = `
:root{--bg:#0b0b0b;--panel:#121212;--line:#3a3a3a;--text:#f2f2f2;--dim:#9a9a9a;--lime:#dcfa43}
*{box-sizing:border-box;border-radius:0}
html{background:var(--bg);color:var(--text);font:15px/1.5 ui-sans-serif,system-ui,"Helvetica Neue",Arial,sans-serif}
body{margin:0 auto;padding:32px 24px 96px;max-width:1280px}
h1{font-size:34px;line-height:1.1;margin:0 0 6px;letter-spacing:-.01em}
h2{font-size:22px;margin:56px 0 14px;padding-top:14px;border-top:2px solid var(--text)}
h3{font-size:18px;margin:0}
a{color:var(--lime)}
code,.mono,td.n,svg text{font-family:ui-monospace,Menlo,Consolas,monospace}
.sub{color:var(--dim);margin:0 0 20px}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:0;border:2px solid var(--text);margin:20px 0}
.facts div{padding:12px 14px;border-right:2px solid var(--line)}
.facts div:last-child{border-right:0}
.facts b{display:block;font-size:26px;line-height:1.1}
.facts span{color:var(--dim);font-size:13px}
.note{border:2px solid var(--lime);padding:10px 14px;margin:10px 0}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--dim);font-weight:600;border-bottom:2px solid var(--text);font-size:12px;text-transform:uppercase;letter-spacing:.06em}
td.n{white-space:nowrap}
.tag{display:inline-block;padding:1px 8px;border:2px solid var(--text);font:700 12px/1.5 ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase;white-space:nowrap}
.tag.pass{background:var(--lime);border-color:var(--lime);color:#0b0b0b}
.tag.fail{background:var(--text);color:#0b0b0b}
.tag.dim{border-color:var(--line);color:var(--dim)}
.card{border:2px solid var(--text);margin:28px 0;background:var(--panel)}
.card.bad{border-color:var(--text);outline:6px solid var(--text);outline-offset:-8px}
.card>header{display:flex;gap:14px;align-items:baseline;flex-wrap:wrap;padding:12px 16px;border-bottom:2px solid var(--text)}
.card>header .id{color:var(--dim)}
.card>header .tag{margin-left:auto}
.split{display:grid;grid-template-columns:minmax(0,3fr) minmax(280px,2fr)}
@media(max-width:900px){.split{grid-template-columns:1fr}}
.media{border-right:2px solid var(--text);background:#000}
@media(max-width:900px){.media{border-right:0;border-bottom:2px solid var(--text)}}
video{display:block;width:100%;background:#000;cursor:pointer}
.vbar{display:flex;gap:8px;align-items:center;padding:6px 10px;border-top:2px solid var(--text);background:var(--panel)}
.vbar button{font:700 12px/1.5 ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase;background:transparent;color:var(--text);border:2px solid var(--text);padding:1px 8px;cursor:pointer;white-space:nowrap}
.vbar button:hover{background:var(--lime);border-color:var(--lime);color:#0b0b0b}
.vbar .play{min-width:64px}
.vbar .time{color:var(--dim);font-size:12px;white-space:nowrap}
.scrub{flex:1;min-width:60px;-webkit-appearance:none;appearance:none;height:14px;margin:0;background:transparent;cursor:pointer}
.scrub::-webkit-slider-runnable-track{height:4px;background:var(--line)}
.scrub::-webkit-slider-thumb{-webkit-appearance:none;width:8px;height:14px;margin-top:-5px;background:var(--lime)}
.scrub::-moz-range-track{height:4px;background:var(--line)}
.scrub::-moz-range-thumb{width:8px;height:14px;background:var(--lime);border:0}
.novideo{padding:40px 16px;color:var(--dim);border-right:2px solid var(--text)}
.side{padding:14px 16px}
.side dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:0 0 14px}
.side dt{color:var(--dim)}
.side dd{margin:0;font-family:ui-monospace,Menlo,Consolas,monospace}
.side h4{margin:14px 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--dim)}
.verdict{font-weight:700;padding:8px 10px;border:2px solid var(--text);margin-bottom:14px}
.verdict.ok{border-color:var(--lime);color:var(--lime)}
.verdict.bad{background:var(--text);color:#0b0b0b}
.rules{list-style:none;margin:0;padding:0;font-size:13px}
.rules li{padding:5px 0;border-top:1px solid var(--line)}
.rules li:first-child{border-top:0}
.rules small{display:block;color:var(--dim)}
.lanes-wrap{border-top:2px solid var(--text);padding:10px 16px 12px;overflow-x:auto}
.lanes{display:block;min-width:760px;cursor:pointer}
.lanes .lane{fill:var(--dim);font-size:11px;text-transform:uppercase;letter-spacing:.06em}
.lanes .axis{fill:var(--dim);font-size:10px}
.lanes .grid{stroke:#242424;stroke-width:1}
.lanes .rule{stroke:var(--line);stroke-width:1}
.lanes .bar,.lanes .tick{fill:#555;stroke:#0b0b0b;stroke-width:1}
.lanes .bar.strong,.lanes .tick.strong{fill:#f2f2f2}
.lanes .bar.accent,.lanes .tick.accent{fill:#dcfa43}
.lanes .bar.hollow,.lanes .tick.hollow{fill:#0b0b0b;stroke:#f2f2f2;stroke-width:2}
.lanes .bar.hatch,.lanes .tick.hatch{fill:url(#hatch);stroke:#f2f2f2;stroke-width:2}
.lanes .bar-label{font-size:11px;fill:#f2f2f2;pointer-events:none}
.lanes .bar-label.strong,.lanes .bar-label.accent{fill:#0b0b0b;font-weight:700}
.lanes .playhead{stroke:#dcfa43;stroke-width:2}
.lanes .seek:hover .bar,.lanes .seek:hover .tick{stroke:#dcfa43;stroke-width:2}
.key{color:var(--dim);font-size:12px;margin:6px 0 0}
.key i{display:inline-block;width:14px;height:10px;margin:0 5px 0 12px;vertical-align:baseline;border:1px solid #0b0b0b}
details{margin-top:8px}
summary{cursor:pointer;color:var(--lime);font-size:13px}
pre{overflow:auto;max-height:340px;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;background:#000;border:1px solid var(--line);padding:10px;margin:8px 0 0}
tr.fail td{background:#1d1d1d}
footer{margin-top:64px;color:var(--dim);font-size:13px;border-top:1px solid var(--line);padding-top:14px}
`;

const SCRIPT = `
for (const card of document.querySelectorAll('.card')) {
  const video = card.querySelector('video');
  const svg = card.querySelector('svg.lanes');
  if (!video || !svg) continue;
  const offset = Number(card.dataset.offset || 0);
  const from = Number(svg.dataset.from), to = Number(svg.dataset.to);
  const label = Number(svg.dataset.label), width = Number(svg.dataset.width);
  const head = svg.querySelector('.playhead');
  const xOf = (t) => label + ((Math.min(Math.max(t, from), to) - from) / (to - from)) * (width - label - 8);
  const seek = (t) => { video.currentTime = Math.max(0, (t + offset) / 1000); };
  svg.addEventListener('click', (e) => {
    const hit = e.target.closest('.seek');
    if (hit) return seek(Number(hit.dataset.t));
    const box = svg.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * width;
    if (x >= label) seek(from + ((x - label) / (width - label - 8)) * (to - from));
  });
  const move = () => { const x = xOf(video.currentTime * 1000 - offset); head.setAttribute('x1', x); head.setAttribute('x2', x); };
  video.addEventListener('timeupdate', move);
  video.addEventListener('seeked', move);
  video.addEventListener('loadedmetadata', () => seek(from));
  // the bar under the video
  const play = card.querySelector('.play'), scrub = card.querySelector('.scrub'), time = card.querySelector('.time');
  const presses = (card.dataset.presses || '').split(',').filter(Boolean).map(Number);
  const one = (s) => (isFinite(s) ? s : 0).toFixed(1);
  const toggle = () => (video.paused ? video.play() : video.pause());
  const show = () => {
    time.textContent = one(video.currentTime) + ' / ' + one(video.duration) + ' s';
    if (isFinite(video.duration) && video.duration > 0) scrub.value = String(Math.round((video.currentTime / video.duration) * 1000));
    play.textContent = video.paused ? 'Play' : 'Pause';
  };
  play.addEventListener('click', toggle);
  video.addEventListener('click', toggle);
  scrub.addEventListener('input', () => { if (isFinite(video.duration)) video.currentTime = (Number(scrub.value) / 1000) * video.duration; });
  // jump to just after a press lands: its ring is on screen by then, and for a while after
  const now = () => video.currentTime * 1000 - offset;
  const jump = (t) => { if (t !== undefined) { video.pause(); seek(t + 80); } };
  card.querySelector('.next').addEventListener('click', () => jump(presses.find((p) => p > now() - 40)));
  card.querySelector('.prev').addEventListener('click', () => jump(presses.filter((p) => p < now() - 120).pop()));
  for (const name of ['timeupdate', 'seeked', 'play', 'pause', 'loadedmetadata', 'durationchange']) video.addEventListener(name, show);
}
`;

function ruleList(audit: AuditReport): string {
  const show = (r: AuditResult): boolean => r.status === 'fail' || r.status === 'warn' || r.status === 'waived';
  const shown = audit.results.filter(show);
  const passed = audit.results.filter((r) => r.status === 'pass').length;
  const skipped = audit.results.filter((r) => r.status === 'skipped').length;
  const word: Record<string, string> = { fail: 'FAIL', warn: 'WARN', waived: 'WAIVED' };
  const items = shown.map(
    (r) =>
      `<li><span class="tag ${r.status === 'fail' ? 'fail' : 'dim'}">${word[r.status]}</span> <code>${esc(r.id)}</code><small>${esc(r.title)}</small>${r.status === 'waived' ? `<small>Waived: ${esc(r.reason)}</small>` : ''}${r.findings
        .slice(0, 3)
        .map((f) => `<small>${esc(f.message)}</small>`)
        .join('')}</li>`,
  );
  return `<ul class="rules">${items.join('')}<li><span class="tag ${audit.ok ? 'pass' : 'dim'}">${passed} pass</span> <small>${skipped} rule${skipped === 1 ? '' : 's'} had nothing to check in this round.</small></li></ul>`;
}

function card(c: ReviewCase): string {
  const v = verdict(c);
  const round = c.timeline ? roundsOf(c.timeline).find((r) => !r.replay) : undefined;
  const t = c.case;
  const expected = t.payout * c.bet;
  const tier = TIER[t.tier] ?? t.tier;
  const inputs = (c.timeline?.events ?? []).filter((e) => e.type === 'input' && e.via !== 'auto');
  const facts: Array<[string, string]> = [
    ['Mode', `${t.mode} (${t.modeType === 'None' ? 'the base game' : t.modeType === 'LuckyBet' ? 'a boost' : 'a bought feature'})`],
    ['Book', `row ${t.row}${t.bookId !== undefined && t.bookId !== t.row ? `, id ${t.bookId}` : ''}`],
    ['Chance', odds(t.probability)],
    ['Math says', `${x(t.payout)} the bet = ${num(expected)}`],
    ['Game paid', round?.totalWin !== undefined ? num(round.totalWin) : 'nothing recorded'],
    ['Stake', `${num(t.cost * c.bet)} (${x(t.cost)} a bet of ${num(c.bet)})`],
    ['Balance', `${num(c.balanceBefore)} to ${c.balanceAfter === null ? '?' : num(c.balanceAfter)}`],
    ...(t.feature ? ([['Free spins', `${t.freeSpins ?? '?'}${t.retriggers ? `, ${t.retriggers} retrigger${t.retriggers === 1 ? '' : 's'}` : ''}`]] as Array<[string, string]>) : []),
    ['Round took', round?.ms != null ? secs(round.ms) : 'did not end'],
    ['Presses', inputs.length ? inputs.map((e) => (e.type === 'input' ? e.action : '')).join(', ') : 'none'],
  ];
  const media = c.video
    ? // The page's own bar under the picture: the browser's controls lie over the bottom of the
      // video, which is where a game keeps its buttons and where most presses land.
      `<div class="media"><video src="${esc(c.video)}" preload="metadata" playsinline muted></video><div class="vbar"><button type="button" class="play">Play</button><button type="button" class="prev" title="The press before this moment">&lt; press</button><button type="button" class="next" title="The next press">press &gt;</button><input class="scrub" type="range" min="0" max="1000" value="0" aria-label="Position in the video"><span class="time mono">0.0 / 0.0 s</span></div></div>`
    : `<div class="novideo">No video was recorded for this case.</div>`;
  const lanes = c.timeline ? lanesSvg(c.timeline, round) : '';
  return `<section class="card${v.ok ? '' : ' bad'}" id="${anchor(c.id)}" data-offset="${Math.round(c.videoOffsetMs)}" data-presses="${inputs.map((e) => Math.round(e.t)).join(',')}">
<header><h3>${esc(tier)}${c.variant === 'skips' ? ', with a press at every step' : ''}</h3><span class="id mono">${esc(c.id)}</span><span>${esc(t.mode)} ${esc(x(t.payout))}</span><span class="tag ${v.ok ? 'pass' : 'fail'}">${v.ok ? 'OK' : 'LOOK'}</span></header>
<div class="split">
${media}
<div class="side">
<div class="verdict ${v.ok ? 'ok' : 'bad'}">${esc(v.text)}</div>
<dl>${facts.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('')}</dl>
${c.audit ? `<h4>Audit of this round</h4>${ruleList(c.audit)}` : ''}
</div>
</div>
${lanes ? `<div class="lanes-wrap">${lanes}<p class="key">Click a lane to jump the video there.<i style="background:#f2f2f2"></i>phases, answers, balance<i style="background:#dcfa43"></i>steps, presses taken, wins<i style="background:#0b0b0b;border-color:#f2f2f2"></i>presses refused, spinners<i style="background:repeating-linear-gradient(45deg,#fff 0 2px,#0b0b0b 2px 5px)"></i>problems</p>
<details><summary>The events of this round as text</summary><pre>${esc(eventsText(c.timeline!, round))}</pre></details></div>` : ''}
</section>`;
}

function eventsText(timeline: Timeline, round: RoundView | undefined): string {
  const events = round ? timeline.events.filter((e) => e.round === round.n || (e.t >= round.start - 400 && e.t <= (round.end ?? Infinity) + 600)) : timeline.events;
  const from = round?.start ?? 0;
  return events
    .slice(0, 600)
    .map((e) => {
      const { seq: _seq, t, round: _round, type, ...rest } = e as TimelineEvent & Record<string, unknown>;
      const body = Object.entries(rest)
        .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' ');
      return `${((t - from) / 1000).toFixed(3).padStart(8)}  ${type.padEnd(12)} ${body}`;
    })
    .join('\n');
}

function trcTable(report: TrcReport, source: string | undefined): string {
  const word: Record<string, string> = { pass: 'PASS', fail: 'FAIL', known: 'KNOWN', waived: 'WAIVED', manual: 'MANUAL', 'not-run': 'NOT RUN' };
  const cls: Record<string, string> = { pass: 'pass', fail: 'fail', known: 'dim', waived: 'dim', manual: 'dim', 'not-run': 'dim' };
  const c = report.counts;
  const rows = report.rows.map((r) => {
    const how = r.checks.map((k) => `${k.kind}${k.kind === 'manual' ? '' : ` ${k.ref}`}: ${k.status}${k.note ? ` (${k.note})` : ''}`).join('\n');
    const say = r.status === 'manual' ? r.checks.find((k) => k.kind === 'manual')?.ref : (r.reason ?? r.checks.find((k) => k.status === 'fail')?.note ?? r.checks.find((k) => k.note)?.note ?? '');
    return `<tr class="${r.status === 'fail' ? 'fail' : ''}"><td class="n">${r.n}</td><td><span class="tag ${cls[r.status]}">${word[r.status]}</span></td><td>${esc(r.section)}</td><td title="${esc(how)}"><b>${esc(r.check)}</b><br><span style="color:var(--dim)">${esc(r.what)}</span></td><td>${esc(say ?? '')}</td></tr>`;
  });
  return `<h2 id="trc">The TRC, row by row</h2>
<p class="sub">${esc(source ?? '')} ${c.pass} pass, ${c.fail} fail, ${c.known} known to fail, ${c.waived} waived, ${c.manual} for a person to check, ${c['not-run']} not run. Hover a check for how it was verified.</p>
<table><thead><tr><th>#</th><th>Status</th><th>Section</th><th>Check</th><th>Note</th></tr></thead><tbody>
${rows.join('\n')}
</tbody></table>`;
}

/** The review page, whole. */
export function renderReview(data: ReviewData): string {
  const verdicts = data.cases.map(verdict);
  const ok = verdicts.filter((v) => v.ok).length;
  const mismatched = verdicts.filter((v) => v.money === 'mismatch').length;
  const failing = data.cases.filter((c) => (c.audit?.failed.length ?? 0) > 0).length;
  const index = data.cases
    .map((c, i) => {
      const v = verdicts[i]!;
      const round = c.timeline ? roundsOf(c.timeline).find((r) => !r.replay) : undefined;
      return `<tr><td><a href="#${anchor(c.id)}">${esc(TIER[c.case.tier] ?? c.case.tier)}${c.variant === 'skips' ? ' + skips' : ''}</a></td><td class="n">${esc(c.id)}</td><td>${esc(c.case.mode)}</td><td class="n">${esc(x(c.case.payout))}</td><td class="n">${esc(num(c.case.payout * c.bet))}</td><td class="n">${round?.totalWin !== undefined ? esc(num(round.totalWin)) : '?'}</td><td class="n">${round?.ms != null ? esc(secs(round.ms)) : '?'}</td><td><span class="tag ${v.ok ? 'pass' : 'fail'}">${v.ok ? 'OK' : 'LOOK'}</span></td><td>${esc(v.ok ? '' : v.text)}</td></tr>`;
    })
    .join('\n');
  const notes = [...(data.notes ?? [])];
  if (data.software) notes.unshift('This browser drew the game with a software renderer, so the timings on this page are slower than a player sees. Run the review on a machine with a GPU for timings you can trust.');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(data.title)}: review</title>
<style>${CSS}</style>
</head>
<body>
<h1>${esc(data.title)}</h1>
<p class="sub">Every kind of round the math has, played in a real browser. Generated ${esc(data.generatedAt)} from <code>${esc(data.url)}</code> and <code>${esc(data.math)}</code>.</p>
<div class="facts">
<div><b>${data.cases.length}</b><span>rounds played</span></div>
<div><b>${ok}</b><span>paid right and passed the audit</span></div>
<div><b>${mismatched}</b><span>paid something else than the math</span></div>
<div><b>${failing}</b><span>failed an audit rule</span></div>
${data.trc ? `<div><b>${data.trc.counts.pass} / 68</b><span>TRC rows pass, ${data.trc.counts.fail} fail</span></div>` : ''}
</div>
${notes.map((n) => `<p class="note">${esc(n)}</p>`).join('\n')}
<p class="sub">A lime ring in a video is where the test pressed, with the name of the press next to it. The line at the top of a video is the game's state at that frame: phase, step, mode, book, balance, win. Rendered with ${esc(data.renderer ?? 'no WebGL')} at ${data.viewport.width} by ${data.viewport.height}.</p>
<h2>Rounds</h2>
<table><thead><tr><th>Round</th><th>Case</th><th>Mode</th><th>Pays</th><th>Math says</th><th>Game paid</th><th>Took</th><th></th><th></th></tr></thead><tbody>
${index}
</tbody></table>
${data.cases.map(card).join('\n')}
${data.trc ? trcTable(data.trc, data.trcSource) : ''}
<footer>Made by <code>artubeplate test review</code>. The videos sit next to this file; nothing here loads from the network.</footer>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
