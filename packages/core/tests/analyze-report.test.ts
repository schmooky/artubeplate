// The HTML report: its sections, its finding cards, the parts of the charts the findings mark, and
// a page that holds everything it needs (no request leaves it, data is escaped, tags are balanced).

import { describe, expect, it } from 'vitest';
import { renderReportHtml } from '../src/analyze/html';
import type { AnalysisReport, Issue } from '../src/analyze/types';
import { fullReport, minimalReport } from './fixtures/analyze-report';

function unbalanced(html: string): string | null {
  const stack: string[] = [];
  const voids = new Set(['meta', 'br', 'hr', 'img', 'input', 'link']);
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*?(\/?)>/g)) {
    const [, close, tag, self] = m as unknown as [string, string, string, string];
    if (self === '/' || voids.has(tag)) continue;
    if (close) {
      const open = stack.pop();
      if (open !== tag) return `</${tag}> closes <${open ?? 'nothing'}> at ${m.index}`;
    } else stack.push(tag);
  }
  return stack.length ? `unclosed <${stack.join('>, <')}>` : null;
}

/** The text a reader sees: the page without its style sheet and its script. */
const visible = (html: string): string => html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, '');

interface Card {
  id: string;
  severity: string;
  finding: string;
  body: string;
}

function cards(html: string): Card[] {
  return [...html.matchAll(/<article class="fd (error|warn|info)" id="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)].map((m) => ({ severity: m[1]!, id: m[2]!, body: m[3]!, finding: /<code>([^<]*)<\/code>/.exec(m[3]!)![1]! }));
}

/** The attributes of the element with this id. */
function element(html: string, id: string): string | null {
  const m = new RegExp(`<[a-zA-Z]+\\b([^<>]*\\bid="${id}"[^<>]*)>`).exec(html);
  return m ? m[1]! : null;
}

describe('the HTML report', () => {
  const report = fullReport();
  const html = renderReportHtml(report);

  it('has every section, and in each mode the feel of the round as charts', () => {
    for (const heading of [
      'Math analysis: Fixture game',
      'Verdict',
      'The numbers on one page',
      'Mode: base',
      'Mode: bonus buy',
      'Payout',
      'Events',
      'Belief',
      'Prospect: the round as the player lives it',
      'The round audit',
      'Sessions',
      'Limits',
    ])
      expect(html, heading).toContain(heading);
    for (const chart of [
      'Win tiers: which wins carry the RTP?',
      'At each stage: what is won, what is hoped for, what can still be dreamed of?',
      'When does the round give its result away?',
      'The chain Free spin: does each link earn the next?',
      'What does each mechanic give for the time it takes?',
      'Do two mechanics pay in the same rounds?',
      'The round audit: which types of round take time and tell nothing?',
      'Session types: what do the typical sessions look like?',
    ])
      expect(html, chart).toContain(chart);
    // A chart title is a question, with one sentence that says how to read it.
    const titles = [...html.matchAll(/<figcaption><h4>([^<]*)/g)].map((m) => m[1]!.trim());
    expect(titles.length).toBeGreaterThan(15);
    for (const t of titles) expect(t, t).toMatch(/\?$/);
  });

  it('gives each finding a card with what is wrong, what the player feels and what to change', () => {
    const list = cards(html);
    expect(list.map((c) => c.finding).sort()).toEqual(report.issues.map((i) => i.id).sort());
    for (const c of list) {
      const issue = report.issues.find((i) => i.id === c.finding)!;
      expect(c.severity, c.finding).toBe(issue.severity);
      expect(c.body, c.finding).toContain('<dt>Wrong</dt>');
      expect(c.body, c.finding).toContain('<dt>Change</dt>');
      if (issue.feel) expect(c.body, c.finding).toContain('<dt>Player feels</dt>');
    }
  });

  it('marks the part a finding names, in the colour of the finding, and links the card to it', () => {
    const list = cards(html);
    const named = report.issues.filter((i): i is Issue & { where: NonNullable<Issue['where']> } => !!i.where);
    expect(named.length).toBeGreaterThan(10);
    for (const issue of named) {
      const card = list.find((c) => c.finding === issue.id)!;
      const link = /<a class="go" href="#([^"]+)">Show the part in its chart<\/a>/.exec(card.body);
      expect(link, `${issue.id} links to its part`).not.toBeNull();
      const attrs = element(html, link![1]!);
      expect(attrs, `${issue.id}: the anchor ${link![1]} exists`).not.toBeNull();
      expect(attrs!, issue.id).toMatch(/class="[^"]*\bpart\b/);
      expect(attrs!, issue.id).toMatch(/\bmk-(error|warn|info)\b/);
      expect(attrs!.match(/data-finding="([^"]*)"/)?.[1]?.split(' '), issue.id).toContain(issue.id);
      // A warning or an error marks its part in its own colour, or a worse one when parts merge.
      if (issue.severity === 'error') expect(attrs!, issue.id).toContain('mk-error');
      if (issue.severity === 'warn') expect(attrs!, issue.id).toMatch(/mk-(warn|error)/);
    }
    // The cards of the bonus buy mode mark parts of its own charts.
    const oneJump = list.find((c) => c.finding === 'one-jump')!;
    expect(oneJump.body).toMatch(/href="#m2-/);
  });

  it('marks the cell a finding is about, not only its row', () => {
    // spoiler: foresight at "Reel 4"; dead-steps: open at "Free spin 10"; dead-mechanic: time of "Wild collector".
    const row = (name: string): string => new RegExp(`<tr class="part mk-warn"[^>]*><td class="nw">${name} <[\\s\\S]*?</tr>`).exec(html)?.[0] ?? '';
    const cell = (text: string): RegExp => new RegExp(`<td class="bc mk-warn"><div class="bv"><span>${text}</span>`);
    expect(row('Reel 4')).toMatch(cell('93%'));
    expect(row('Free spin 10')).toMatch(cell('0%'));
    expect(row('Wild collector')).toMatch(cell('4%'));
    // Only that cell: the other numbers of the row keep the neutral colour.
    expect(row('Reel 4').match(/mk-warn/g)).toHaveLength(2);
  });

  it('prints the dream as banked plus the best rest, where its marker sits', () => {
    // "Free spin 9": banked 190×, the 1 in 100 best rest 300×: the round can still end at 490×.
    const stage = report.modes[0]!.prospect!.stages.find((s) => s.stage === 'Free spin 9')!;
    expect(stage.banked + stage.dream).toBe(490);
    const row = new RegExp(`<td class="nw">Free spin 9</td>[\\s\\S]*?</tr>`).exec(html)![0];
    expect(row).toContain('dream <b>490×</b>');
  });

  it('records the cascade time and the limits of the feel rules when the report has them', () => {
    expect(html).toContain('2.5 s a free spin, 1.5 s a cascade step');
    expect(html).toContain('Limits of the feel rules');
    expect(html).toContain('Spoiler: the screen tells less than 90% of what is to come');
    expect(html).toContain('Dead steps: at most 15% of the steps');
    // An old report has neither.
    const old = renderReportHtml(minimalReport());
    expect(old).toContain('2.5 s a free spin</td>');
    expect(old).not.toContain('cascade step');
    expect(old).not.toContain('Limits of the feel rules');
  });

  it('links nowhere outside the page and to no anchor that is missing', () => {
    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]!));
    for (const m of html.matchAll(/\b(?:href|data-go)="#?([^"]+)"/g)) expect(ids.has(m[1]!.replace(/^#/, '')), m[0]).toBe(true);
  });

  it('holds everything it needs: no request leaves the page, one inline script', () => {
    for (const r of [report, minimalReport()]) {
      const out = renderReportHtml(r);
      expect(out.startsWith('<!doctype html>')).toBe(true);
      expect(out).not.toMatch(/<link|<img|<iframe|@import|url\(|http/i);
      expect(out.match(/<script\b[^>]*>/gi)).toEqual(['<script>']);
      expect(out).toContain('prefers-color-scheme:dark');
      expect(unbalanced(out)).toBeNull();
    }
  });

  it('prints no NaN, undefined or null, and no dash or dot the style rule bans', () => {
    for (const r of [report, minimalReport()]) {
      const text = visible(renderReportHtml(r));
      expect(text).not.toMatch(/NaN|undefined|Infinity|\[object|>null<|\bnull\b/);
      expect(text).not.toMatch(/[—–·]/);
    }
  });

  it('renders the least report without empty sections', () => {
    const out = renderReportHtml(minimalReport());
    expect(out).toContain('Mode: base');
    expect(out).not.toContain('Prospect:');
    expect(out).not.toContain('The round audit');
    expect(out).not.toMatch(/<figure[^>]*>\s*<\/figure>/);
  });

  it('escapes every name from the data', () => {
    const bad = '<img src=x onerror="alert(1)">';
    const hostile: AnalysisReport = structuredClone(report);
    hostile.title = `<script>alert(1)</script>`;
    const base = hostile.modes[0]!;
    base.name = `a"b${bad}`;
    base.prospect!.stages[0]!.stage = `Reel ${bad}`;
    base.prospect!.channels[0]!.mechanic = `Spin ${bad}`;
    base.prospect!.chains[0]!.name = `Chain ${bad}`;
    base.audit!.clusters[0]!.name = `Type ${bad}`;
    for (const i of hostile.issues) {
      if (i.mode === 'base') i.mode = base.name;
    }
    hostile.issues[0]!.message = `Wrong ${bad}`;
    hostile.issues[2]!.where = { kind: 'cluster', name: base.audit!.clusters[0]!.name };
    const out = renderReportHtml(hostile);
    expect(out).not.toContain('<script>alert(1)</script>');
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(out).not.toMatch(/<img/i);
    expect(out).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(out.match(/<script\b[^>]*>/gi)).toEqual(['<script>']);
    expect(unbalanced(out)).toBeNull();
    // The finding still marks the renamed type of round.
    const card = cards(out).find((c) => c.finding === hostile.issues[2]!.id)!;
    expect(card.body).toContain('Show the part in its chart');
  });
});
