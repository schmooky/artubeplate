// The video review: every representative round of a math folder, played in a real browser and
// recorded, then one static page to read them on (../node/review-page).
//
//   await runReview({ url: 'http://localhost:8080/', math: 'math', out: 'artubeplate-review' });
//
// or `artubeplate test review --url … --math …` (docs/TESTING.md). The game must be a dev or test
// build on the mock RGS, playing the same math folder: the rounds are forced through the bridge.

import { chromium, type Browser } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { loadArtifactDir } from '../../node';
import { mergeAudits, type AuditConfig, type AuditReport } from '../audit';
import { pickCases, type CaseScenario, type TestCase } from '../cases';
import { renderReview, verdict, type ReviewCase, type ReviewData } from '../node/review-page';
import { staticChecks } from '../node/static';
import type { TimelineEvent } from '../timeline';
import { trcReport, type TrcCheckResult, type TrcReport } from '../trc';
import { GameDriver } from './driver';
import { gpuArgs, isSoftwareRenderer } from './gpu';

export interface ReviewOptions extends AuditConfig {
  /** Where the game runs: a dev server or a test build, on the mock RGS. */
  url: string;
  /** The game's math folder: the cases are picked from it. */
  math: string;
  /** Where the page and the videos go. Default `artubeplate-review`. */
  out?: string;
  /** Only these cases (`base:119`, or a scenario's name), or only these modes. Default: every representative case. */
  cases?: string[];
  modes?: string[];
  /**
   * Rounds the game names (`{ name, mode, where, about? }`): each gets a card. The scenarios a game
   * carries itself (`testing: { scenarios }`) are read off the page and need not be given here.
   */
  scenarios?: ReadonlyArray<CaseScenario>;
  /** Also play each case with a press at every step that can be skipped. */
  skips?: boolean;
  /** 0 normal (the default: a review watches what a player watches), 1 turbo, 2 super turbo. */
  speed?: number;
  viewport?: { width: number; height: number };
  /** The game's folder, for the static rows of the TRC (thumbnails). */
  root?: string;
  /** A TRC report of a conformance run (`test-results/trc/report.json`) to show instead of this run's own. */
  trc?: string;
  /** The longest one case may take, ms. Default 300 000. */
  caseTimeout?: number;
  bootTimeout?: number;
  headed?: boolean;
  /** `software` forces the software renderer. Default: the machine's GPU where it has one. */
  gpu?: string;
  /** Hear what the run is doing. */
  log?: (line: string) => void;
}

export interface ReviewResult {
  /** The page. */
  page: string;
  data: ReviewData;
  /** Cases that did not pay what the math says, failed the audit, or could not be played. */
  problems: string[];
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const fileName = (id: string): string => id.replace(/[^a-z0-9._+-]+/gi, '_');

/** What is pressed where, in the pass with skips. */
function skipper(game: GameDriver): (e: TimelineEvent) => Promise<void> {
  return async (e) => {
    if (e.type === 'hud:spin' && e.face === 'stoppable') await game.stop();
    else if (e.type === 'step' && e.edge === 'start' && e.kind !== 'reels' && e.data?.waits !== 'player') await game.skip();
  };
}

async function playCase(browser: Browser, options: ReviewOptions, c: TestCase, variant: ReviewCase['variant'], videoDir: string): Promise<{ result: ReviewCase; renderer: string | null }> {
  const viewport = options.viewport ?? { width: 1280, height: 720 };
  const id = variant === 'skips' ? `${c.id}+skips` : c.id;
  const context = await browser.newContext({ viewport, recordVideo: { dir: videoDir, size: viewport } });
  const page = await context.newPage();
  const openedAt = Date.now();
  const game = new GameDriver(page, { url: options.url, marker: true, markerMs: 450, ...(options.bootTimeout ? { bootTimeout: options.bootTimeout } : {}) });
  const result: ReviewCase = { id, case: c, variant, video: null, videoOffsetMs: 0, timeline: null, audit: null, bet: 1, balanceBefore: 0, balanceAfter: null };
  let renderer: string | null = null;
  try {
    // a console error during the load is the conformance suite's to fail on; a review still shows the round
    const state = await game.open({}, { strict: false });
    if (!state) throw new Error('the game did not load');
    const now = await game.state();
    result.videoOffsetMs = Date.now() - openedAt - now.t;
    renderer = await game.renderer();
    if (now.transport !== 'mock') throw new Error('the game is not on the mock RGS: a review forces its rounds, so it needs a dev or test build with the math folder');
    if (options.speed) await game.setTurbo(options.speed);
    result.bet = now.bet;
    result.balanceBefore = now.balance;
    await game.caption(`${c.label}${variant === 'skips' ? '  (a press at every step)' : ''}`);
    await sleep(600);
    await game.playRound(c.id, { timeout: options.caseTimeout ?? 300_000, screenMs: variant === 'skips' ? 500 : 1800, ...(variant === 'skips' ? { onEvent: skipper(game) } : {}) });
    await sleep(1200); // the end of the round stays on screen for a moment
  } catch (e) {
    result.error = (e instanceof Error ? e.message : String(e)).split('\n')[0]!;
  }
  try {
    result.timeline = await game.timeline();
    result.audit = await game.audit({ ...(options.waive ? { waive: options.waive } : {}), ...(options.limits ? { limits: options.limits } : {}) });
    result.balanceAfter = (await game.state()).balance;
  } catch {
    /* the page is gone, or it never had a bridge: the card says what happened */
  }
  const video = page.video();
  await context.close(); // the video is written when the context closes
  try {
    const recorded = await video?.path();
    if (recorded && existsSync(recorded)) {
      const named = join(videoDir, `${fileName(id)}.webm`);
      rmSync(named, { force: true });
      renameSync(recorded, named);
      result.video = named;
    }
  } catch {
    result.video = null;
  }
  return { result, renderer };
}

/** The cases a game's own scenarios pick, read off its bridge. None when the game carries none (or does not load). */
async function scenariosOnPage(browser: Browser, options: ReviewOptions): Promise<TestCase[]> {
  const context = await browser.newContext({ viewport: options.viewport ?? { width: 1280, height: 720 } });
  try {
    const game = new GameDriver(await context.newPage(), { url: options.url, ...(options.bootTimeout ? { bootTimeout: options.bootTimeout } : {}) });
    if (!(await game.open({}, { strict: false }))) return [];
    if (!(await game.scenarios()).length) return [];
    return (await game.cases()).filter((c) => c.tags.includes('scenario'));
  } catch {
    return [];
  } finally {
    await context.close();
  }
}

/** Play the representative cases of a math folder in a browser, record them, and write the review page. */
export async function runReview(options: ReviewOptions): Promise<ReviewResult> {
  const log = options.log ?? (() => {});
  const out = resolve(options.out ?? 'artubeplate-review');
  const mathDir = resolve(options.math);
  const videoDir = join(out, 'video');
  mkdirSync(videoDir, { recursive: true });

  const math = await loadArtifactDir(mathDir);
  const scenarios = (options.scenarios ?? []).filter((x) => !options.modes || options.modes.includes(x.mode));
  let cases = await pickCases(math, { ...(options.modes ? { modes: options.modes } : {}), ...(scenarios.length ? { scenarios } : {}) });

  const browser = await chromium.launch({ headless: !options.headed, args: gpuArgs(options.gpu) });
  const played: ReviewCase[] = [];
  let renderer: string | null = null;
  try {
    // The rounds the game names itself, when it carries them: read off the page once, before the first video.
    for (const own of await scenariosOnPage(browser, options)) {
      if (options.modes && !options.modes.includes(own.mode)) continue;
      const at = cases.findIndex((c) => c.id === own.id);
      if (at >= 0) cases[at] = { ...cases[at]!, ...(own.name ? { name: own.name } : {}), ...(own.about ? { about: own.about } : {}), tags: [...new Set([...cases[at]!.tags, ...own.tags])], label: own.label };
      else cases.push(own);
    }
    if (options.cases?.length) cases = cases.filter((c) => options.cases!.includes(c.id) || (c.name !== undefined && (options.cases!.includes(c.name) || options.cases!.includes(`${c.mode}:${c.name}`))));
    if (!cases.length) throw new Error('review: no case to play (check --case and --mode against the math folder)');
    log(`${cases.length} case${cases.length === 1 ? '' : 's'} from ${mathDir}`);

    for (const c of cases) {
      for (const variant of options.skips ? (['normal', 'skips'] as const) : (['normal'] as const)) {
        // a round with nothing in it has nothing to skip but the reels: once is enough
        if (variant === 'skips' && c.tier === 'no-win') continue;
        log(`  ${c.label}${variant === 'skips' ? ' (with skips)' : ''}`);
        const one = await playCase(browser, options, c, variant, videoDir);
        renderer ??= one.renderer;
        if (one.result.video) one.result.video = relative(out, one.result.video).split('\\').join('/');
        played.push(one.result);
        const v = verdict(one.result);
        log(`    ${v.ok ? 'ok' : 'LOOK'}: ${v.text}`);
      }
    }
  } finally {
    await browser.close();
  }

  // The 68 rows: a conformance run's report when one is given, else what this run can say itself
  // (the timeline audit of the rounds it played and the static checks).
  let trc: TrcReport | null = null;
  let trcSource = '';
  if (options.trc && existsSync(resolve(options.trc))) {
    const saved = JSON.parse(readFileSync(resolve(options.trc), 'utf8')) as { report?: TrcReport };
    trc = saved.report ?? null;
    trcSource = `From the conformance run (${options.trc}).`;
  }
  if (!trc) {
    const audits = played.map((p) => p.audit).filter((a): a is AuditReport => !!a);
    const checks: Record<string, TrcCheckResult> = options.root ? await staticChecks({ root: resolve(options.root), math: mathDir }) : {};
    trc = trcReport({ audit: audits.length ? mergeAudits(audits) : null, checks });
    trcSource = 'From the rounds on this page only: the timeline audit and the static checks. Run the conformance suites for the rows marked not run.';
  }

  const title = played.find((p) => p.timeline?.meta.game)?.timeline?.meta.game ?? 'Game';
  const data: ReviewData = {
    title,
    url: options.url,
    math: options.math,
    generatedAt: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
    renderer,
    software: isSoftwareRenderer(renderer),
    viewport: options.viewport ?? { width: 1280, height: 720 },
    cases: played,
    trc,
    trcSource,
  };
  const page = join(out, 'index.html');
  writeFileSync(page, renderReview(data));
  writeFileSync(join(out, 'review.json'), JSON.stringify(data));
  const problems = played.map((p) => ({ p, v: verdict(p) })).filter(({ v }) => !v.ok).map(({ p, v }) => `${p.id}: ${v.text}`);
  return { page, data, problems };
}
