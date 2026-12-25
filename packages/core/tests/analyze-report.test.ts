// The HTML report: its order (verdict, what to fix, headline numbers, coverage, details), the
// explanation each headline number carries, the folded details, the look of the kit, and a page
// that holds everything it needs (no request leaves it, data is escaped, tags are balanced).

import { describe, expect, it } from 'vitest';
import { CORE_IDS } from '../src/analyze/core';
import { COVERAGE_IDS } from '../src/analyze/coverage';
import { renderReportHtml } from '../src/analyze/html';
import { overviewOf } from '../src/analyze/overview';
import type { AnalysisReport } from '../src/analyze/types';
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
/** The page with every folded block cut out: what is on screen before a click. */
function unfolded(html: string): string {
  let out = visible(html);
  for (let before = ''; before !== out; ) {
    before = out;
    out = out.replace(/<details\b[^>]*>(?:(?!<details\b)[\s\S])*?<\/details>/g, '');
  }
  return out;
}
const words = (html: string): number => html.replace(/<title>[^<]*<\/title>|<desc>[^<]*<\/desc>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

describe('the HTML report', () => {
  // A report of version 2, as an older release saved it: the views build the overview from its modes.
  const report = fullReport();
  const html = renderReportHtml(report);
  const overview = overviewOf(report);

  it('reads in the order of a review: verdict, what to fix, headline numbers, coverage, details', () => {
    const at = ['id="verdict"', 'id="fix"', 'id="numbers"', 'id="coverage"', 'id="details"'].map((id) => html.indexOf(id));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toContain('Math analysis: Fixture game');
    expect(html).toContain(overview.verdict.title);
    expect(html).toContain(overview.verdict.summary.replace(/"/g, '&quot;'));
    // One line for each mode on what it feels like.
    for (const m of report.modes) expect(html).toMatch(new RegExp(`<li><b>${m.name}<small>`));
  });

  it('shows every headline number in every mode, with its own explanation', () => {
    const cards = [...html.matchAll(/<article class="num [a-z]+" id="n-([a-zA-Z]+)"[^>]*>([\s\S]*?)<\/article>/g)];
    expect(cards.map((c) => c[1])).toEqual([...CORE_IDS]);
    for (const [, id, body] of cards) {
      for (const part of ['Means', 'Healthy', 'When off', 'Lever']) expect(body, `${id}: ${part}`).toMatch(new RegExp(`<dt>${part}</dt><dd>[^<]{20,}</dd>`));
      // One value for each mode, with the line that explains it.
      expect(body!.match(/<td class="v">/g), id).toHaveLength(report.modes.length);
      expect(body, id).toMatch(/<p class="q">[^<]+\?<\/p>/);
    }
  });

  it('lists what to fix once for each problem, with the feeling and the change', () => {
    const cards = [...html.matchAll(/<li class="(error|warn)" data-fix="([^"]+)">([\s\S]*?)<\/li>/g)];
    expect(cards.map((c) => c[2])).toEqual(overview.fixes.map((f) => f.id));
    expect(cards.length).toBeGreaterThan(0);
    // Errors come first.
    const severities = cards.map((c) => c[1]);
    expect(severities.lastIndexOf('error')).toBeLessThan(severities.includes('warn') ? severities.indexOf('warn') : severities.length);
    for (const c of cards) expect(c[3], c[2]).toContain('<dt>Change</dt>');
    // A note is not a thing to fix: the notes are folded under the list.
    const notes = report.issues.filter((i) => i.severity === 'info').length;
    expect(html).toContain(`Also noted: ${notes} smaller finding`);
  });

  it('fills in the coverage checklist, problems first and the lines that pass folded', () => {
    const lines = [...html.matchAll(/data-coverage="([a-zA-Z]+)" data-status="(pass|warn|fail|skip)"/g)];
    expect(lines.map((l) => l[1]).sort()).toEqual([...COVERAGE_IDS].sort());
    const firstPass = lines.findIndex((l) => l[2] === 'pass');
    if (firstPass >= 0) expect(lines.slice(firstPass).every((l) => l[2] === 'pass')).toBe(true);
    const section = /<section id="coverage">[\s\S]*?<\/section>/.exec(html)![0];
    expect(unfolded(section)).not.toContain('data-status="pass"');
  });

  it('keeps the details folded, and far fewer charts than numbers', () => {
    expect(html).not.toMatch(/<details[^>]*\bopen\b/);
    const kinds = [...new Set([...html.matchAll(/data-chart="([a-z]+)"/g)].map((m) => m[1]!))];
    // Six kinds, and a seventh only when the report has a baseline.
    expect(kinds.filter((k) => k !== 'compare').sort()).toEqual(['channels', 'feature', 'money', 'stages', 'survival', 'tiers']);
    // A chart title is a question, with one sentence that says how to read it.
    const titles = [...html.matchAll(/<figcaption><h4>([^<]*)<\/h4><p>([^<]*)<\/p>/g)];
    expect(titles.length).toBeLessThanOrEqual(1 + 6 * report.modes.length);
    for (const t of titles) {
      expect(t[1], t[1]).toMatch(/\?$/);
      expect(t[2]!.length, t[1]).toBeGreaterThan(20);
    }
    // The first screen is short: the demoted numbers are one click away, not gone.
    expect(words(unfolded(html))).toBeLessThan(2500);
    for (const kept of ['Wins below the price of the round', 'Rounds between two real wins', 'Blank teases', 'Delight ÷ letdown in teased rounds', 'kinds of session', 'Books unlike the others', 'Checks of the calculation']) expect(html, kept).toContain(kept);
  });

  it('looks like the kit: dark, lime as the one accent, hard edges, no gradient', () => {
    const css = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    expect(css).toContain('--bg:#050603');
    expect(css).toContain('--accent:#dcfa43');
    expect(css).toContain('border-radius:0');
    expect(css.match(/border-radius:[^;}]+/g)!.every((r) => r === 'border-radius:0')).toBe(true);
    expect(html).not.toMatch(/gradient|\brx="/);
    // No blue anywhere: every colour is the page, the text, the accent or a status.
    const colours = new Set((css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((c) => c.toLowerCase()));
    for (const c of colours) expect(['#050603', '#0b0e05', '#171d0c', '#f3f6e8', '#dcfa43', '#0e1203', '#ffb84d', '#ff6b6b', '#fff', '#e9ecdf', '#5d7200', '#9a5b00', '#b3261e'], c).toContain(c);
  });

  it('records the cascade time and the limits of the feel rules when the report has them', () => {
    expect(html).toContain('2.5 s a free spin, 1.5 s a cascade step');
    expect(html).toContain('Spoiler: the screen tells less than 90% of what is to come');
    expect(html).toContain('Dead steps: at most 15% of the steps');
    // An old report has neither.
    const old = renderReportHtml(minimalReport());
    expect(old).toContain('2.5 s a free spin</td>');
    expect(old).not.toContain('cascade step');
    expect(old).not.toContain('Dead steps: at most');
  });

  it('links nowhere outside the page and to no anchor that is missing', () => {
    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]!));
    const links = [...html.matchAll(/\bhref="#?([^"]+)"/g)];
    expect(links.length).toBeGreaterThan(10);
    for (const m of links) expect(ids.has(m[1]!.replace(/^#/, '')), m[0]).toBe(true);
  });

  it('holds everything it needs: no request leaves the page, one inline script', () => {
    for (const r of [report, minimalReport()]) {
      const out = renderReportHtml(r);
      expect(out.startsWith('<!doctype html>')).toBe(true);
      expect(out).not.toMatch(/<link|<img|<iframe|@import|url\(|http/i);
      expect(out.match(/<script\b[^>]*>/gi)).toEqual(['<script>']);
      expect(unbalanced(out)).toBeNull();
    }
  });

  it('prints no NaN, undefined or null, and no dash or dot the style rule bans', () => {
    for (const r of [report, minimalReport()]) {
      const text = visible(renderReportHtml(r));
      expect(text).not.toMatch(/NaN|undefined|Infinity|\[object|>null<|\bnull\b/);
      expect(text).not.toMatch(/[—–\u00b7\u2022]/);
    }
  });

  it('renders the least report without empty sections', () => {
    const out = renderReportHtml(minimalReport());
    expect(out).toContain('id="m1"');
    expect(out).toContain('Payout: the win sizes and the tail');
    expect(out).not.toContain('The round, step by step');
    expect(out).not.toContain('Rounds to read');
    expect(out).not.toMatch(/<figure[^>]*>\s*<\/figure>/);
    // Every headline number is still there: the ones it cannot measure say why.
    for (const id of CORE_IDS) expect(out, id).toContain(`id="n-${id}"`);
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
    base.notes.push(`Note ${bad}`);
    for (const i of hostile.issues) {
      if (i.mode === 'base') i.mode = base.name;
      i.message = `${i.message} ${bad}`;
      i.knob = `${i.knob} ${bad}`;
    }
    const out = renderReportHtml(hostile);
    expect(out).not.toContain('<script>alert(1)</script>');
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(out).not.toMatch(/<img/i);
    expect(out).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(out.match(/<script\b[^>]*>/gi)).toEqual(['<script>']);
    expect(unbalanced(out)).toBeNull();
  });
});
