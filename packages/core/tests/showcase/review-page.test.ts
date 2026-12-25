// @vitest-environment jsdom
//
// The review page: one static file a person reads a whole game on. Here it is built from rounds
// played headless; `artubeplate test review` builds the same page from rounds in a real browser.
import { beforeAll, describe, expect, it } from 'vitest';
import { pickCases, type TestCase } from '../../src/testing/cases';
import { lanesSvg, renderReview, verdict, type ReviewCase, type ReviewData } from '../../src/testing/node/review-page';
import { createScenario } from '../../src/testing/scenario';
import { roundsOf } from '../../src/testing/timeline';
import { trcReport } from '../../src/testing/trc';
import { loadTemplateMath } from '../helpers';
import { showcase } from './showcase-headless';

let cases: TestCase[];
let played: ReviewCase[];

beforeAll(async () => {
  const math = await loadTemplateMath();
  cases = await pickCases(math, { modes: ['base'] });
  played = [];
  for (const c of cases.filter((x) => ['no-win', 'small', 'bonus'].includes(x.tier))) {
    const s = await createScenario({ game: showcase().game, math });
    const before = s.state();
    await s.play(c.id);
    played.push({ id: c.id, case: c, variant: 'normal', video: `video/${c.id.replace(':', '_')}.webm`, videoOffsetMs: 1500, timeline: s.timeline(), audit: s.audit(), bet: before.bet, balanceBefore: before.balance, balanceAfter: s.state().balance });
    s.dispose();
    document.body.innerHTML = '';
  }
}, 180_000);

const data = (over: Partial<ReviewData> = {}): ReviewData => ({
  title: 'Whisker Pharaoh',
  url: 'http://localhost:8080/?intro=0',
  math: 'math',
  generatedAt: '2026-12-24 12:00 UTC',
  renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)',
  software: false,
  viewport: { width: 1280, height: 720 },
  cases: played,
  ...over,
});

describe('verdict', () => {
  it('ok when the game paid what the math says and the audit passed', () => {
    for (const c of played) expect(verdict(c)).toEqual({ ok: true, money: 'match', text: 'Paid what the math says. The audit passed.' });
  });

  it('a mismatch when the round paid something else', () => {
    const c = structuredClone(played[1]!);
    c.case.payout += 1;
    expect(verdict(c)).toMatchObject({ ok: false, money: 'mismatch', text: expect.stringMatching(/^The math says 1\.30, the game paid 0\.30\.$/) });
  });

  it('not ok when an audit rule failed, when the round did not end, and when the case could not be played', () => {
    const failed = structuredClone(played[1]!);
    failed.audit!.failed = ['skip.honoured'];
    expect(verdict(failed)).toMatchObject({ ok: false, money: 'match', text: 'Paid what the math says. 1 audit rule failed.' });
    const open = structuredClone(played[1]!);
    open.timeline!.events = open.timeline!.events.filter((e) => e.type !== 'round:end');
    expect(verdict(open)).toMatchObject({ ok: false, text: 'The round did not end.' });
    expect(verdict({ ...played[0]!, error: 'the game did not load' })).toMatchObject({ ok: false, text: 'Not played: the game did not load' });
  });
});

describe('the lanes', () => {
  it('draw a round as lanes of phases, steps, presses, the server and money, each bar with its time', () => {
    const bonus = played.find((c) => c.case.tier === 'bonus')!;
    const round = roundsOf(bonus.timeline!)[0]!;
    const svg = lanesSvg(bonus.timeline!, round);
    for (const lane of ['phase', 'step', 'input', 'server', 'money', 'reels']) expect(svg, lane).toContain(`>${lane}</text>`);
    expect(svg).toContain('<title>phase spin:');
    expect(svg).toContain('<title>bonus:enter');
    expect(svg).toMatch(/data-t="\d+"/);
    expect(svg).toContain('class="playhead"');
    // one bar a phase
    expect(svg.match(/<title>phase /g)).toHaveLength(round.phases.length);
  });
});

describe('the page', () => {
  it('has a card a case with its video, what the math says, what the game paid, the lanes and the audit', () => {
    const html = renderReview(data());
    expect(html.match(/<section class="card/g)).toHaveLength(played.length);
    for (const c of played) {
      expect(html).toContain(`<video src="${c.video}"`);
      // the browser's own controls would lie over the game's buttons: the page has its bar under the picture
      expect(html).not.toMatch(/<video[^>]*\scontrols/);
      expect(html).toContain(`data-offset="1500"`);
    }
    expect(html).toContain('<dt>Math says</dt><dd>0.3x the bet = 0.30</dd>');
    expect(html).toContain('<dt>Game paid</dt><dd>0.30</dd>');
    expect(html).toContain('Audit of this round');
    expect(html).toContain('<svg class="lanes"');
    expect(html).toContain('Whisker Pharaoh');
    expect(html.match(/<span class="tag pass">OK<\/span>/g)!.length).toBe(played.length * 2); // the index and the cards
  });

  it('is one static file: no script, style, font or picture from the network', () => {
    const html = renderReview(data());
    expect(html).not.toMatch(/<link\b/);
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/@import|url\(\s*['"]?https?:/);
    expect(html.match(/https?:\/\/[^\s"<]+/g)!.every((u) => u.startsWith('http://localhost:8080/'))).toBe(true); // the game's own address, as text
  });

  it('looks as asked: dark, one accent, square corners', () => {
    const html = renderReview(data());
    const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    expect(css).toContain('--lime:#dcfa43');
    expect(css).toContain('*{box-sizing:border-box;border-radius:0}');
    expect(css.match(/border-radius:[^;}]+/g)).toEqual(['border-radius:0']);
    // the colours: black, greys, white, and the one lime
    const colours = new Set((css.match(/#[0-9a-f]{3,6}\b/gi) ?? []).map((c) => c.toLowerCase()));
    for (const colour of colours) {
      const hex = colour.length === 4 ? colour.replace(/[0-9a-f]/g, (d) => d + d) : colour;
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
      expect(colour === '#dcfa43' || (r === g && g === b), `${colour} is neither lime nor a grey`).toBe(true);
    }
    expect(html).not.toContain('\u2014'); // no em dash
  });

  it('shows the 68 rows of the checklist when it has a report', () => {
    const html = renderReview(data({ trc: trcReport(), trcSource: 'From the rounds on this page only.' }));
    expect(html).toContain('The TRC, row by row');
    const table = html.slice(html.indexOf('id="trc"'));
    expect(table.match(/<tr class="/g)).toHaveLength(68);
    expect(table).toContain('NOT RUN');
    expect(table).toContain('MANUAL');
  });

  it('says so when a software renderer drew the game, and when a case has a problem', () => {
    const bad = structuredClone(played[1]!);
    bad.case.payout += 1;
    const html = renderReview(data({ software: true, renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))', cases: [bad] }));
    expect(html).toContain('software renderer');
    expect(html).toContain('<span class="tag fail">LOOK</span>');
    expect(html).toContain('The math says 1.30, the game paid 0.30.');
  });

  it('escapes what comes from the game', () => {
    const odd = structuredClone(played[0]!);
    odd.error = '<img src=x onerror=alert(1)>';
    const html = renderReview(data({ title: 'A & B <b>', cases: [odd] }));
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('A &amp; B &lt;b&gt;');
  });
});
