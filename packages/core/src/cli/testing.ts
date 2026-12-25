// artubeplate test review / test cases / trc check: the testing commands of the CLI (docs/TESTING.md).
//
//   artubeplate test review --url <url> --math <dir> [options]   play every kind of round, record it, write the review page
//   artubeplate test cases --math <dir> [--scenarios <file>]     the rounds the tests play, picked from the math
//   artubeplate trc check [<game dir>] [--math <dir>]            the rows of the TRC that can be read off the game's folder
//
// `test review` needs `@playwright/test` installed next to the game; the others need nothing.

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { loadArtifactDir } from '../node';
import { pickCases, type CaseScenario } from '../testing/cases';
import { staticChecks } from '../testing/node/static';
import { TRC, trcKey } from '../testing/trc';

/**
 * A game's named rounds from a file: a JSON list, or a module that exports `SCENARIOS`,
 * `scenarios` or a default (TypeScript too, where Node runs it). Each is `{ name, mode, where }`.
 */
async function loadScenarios(file: string): Promise<CaseScenario[]> {
  const path = resolve(file);
  if (!existsSync(path)) throw new Error(`no scenarios file at ${path}`);
  let list: unknown;
  if (path.endsWith('.json')) list = JSON.parse(readFileSync(path, 'utf8'));
  else {
    let mod: Record<string, unknown>;
    try {
      mod = (await import(pathToFileURL(path).href)) as Record<string, unknown>;
    } catch (e) {
      throw new Error(`could not load ${path}: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}\n  Give a .json list or a module Node can run, or let the game carry them (testing: { scenarios }).`);
    }
    list = mod.SCENARIOS ?? mod.scenarios ?? mod.default;
  }
  const ok = (x: unknown): x is CaseScenario => {
    const s = x as Partial<CaseScenario> | null;
    return !!s && typeof s.name === 'string' && typeof s.mode === 'string' && (typeof s.where === 'string' || typeof s.where === 'function');
  };
  if (!Array.isArray(list) || !list.every(ok)) throw new Error(`${path} must hold a list of { name, mode, where } (as SCENARIOS, scenarios or the default export)`);
  return list;
}

export const TESTING_HELP = `
  artubeplate test review --url <url> --math <dir> [--out <dir>] [--start "<command>"] [--skips]
                          [--case <mode:row>]... [--mode <name>]... [--speed 0|1|2] [--viewport 1280x720]
                          [--root <game dir>] [--trc <report.json>] [--gpu software] [--headed]
                          [--scenarios <file>]
  artubeplate test cases --math <dir> [--scenarios <file>] [--mode <name>]... [--json]
  artubeplate trc check [<game dir>] [--math <dir>] [--thumbnails <dir>] [--languages en,de] [--locales <dir>] [--json]

review       plays one round of every kind the math has (no win, small win, big win, bonus,
             retrigger, largest win, for each mode) in a real browser, records a video of each
             with a ring wherever the test pressed, and writes one static page: a card a round
             with the video, the timeline as lanes, the audit and what the math says it pays.
             The game must be running as a dev or test build on the mock RGS with that math.
  --url <url>               where the game runs (http://localhost:8080/?intro=0)
  --math <dir>              its math folder
  --out <dir>               where the page and the videos go (default artubeplate-review)
  --start "<command>"       start the game with this command, wait for --url, stop it at the end
  --skips                   also play each round with a press at every step that can be skipped
  --case, --mode            only these cases (base:119) or modes
  --speed 0|1|2             the speed the rounds play at (default 0: what a player watches)
  --root <game dir>         the game's folder, for the static rows of the TRC
  --trc <report.json>       show this TRC report (test-results/trc/report.json of a conformance run)
  --gpu software            force the software renderer (default: the machine's GPU)
  --scenarios <file>        the game's named rounds, each { name, mode, where }: a .json list or
                            a module that exports SCENARIOS. A game that carries its own needs none.
cases        lists the rounds the tests and the review play, picked from the math alone: per
             mode a no win, a small win, a big win, a bonus, a retrigger and the largest win,
             then every scenario of --scenarios. A scenario no row fits is an error. No browser.
trc check    the rows of the checklist that need no browser: the three thumbnails (row 5), a
             buy option for every bonus of the math (row 39), the RTP inside 95 to 98% and equal
             to the declared one (row 68). Exit code 1 when one fails.
`;

/** Wait until a URL answers. */
async function reachable(url: string, timeoutMs: number, alive: () => boolean): Promise<void> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (res.status < 500) return;
    } catch {
      /* not up yet */
    }
    if (!alive()) throw new Error('the --start command ended before the game answered');
    if (Date.now() > end) throw new Error(`the game did not answer at ${url} within ${Math.round(timeoutMs / 1000)} s`);
    await new Promise((r) => setTimeout(r, 400));
  }
}

function stop(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  try {
    // the command runs in a shell of its own group: the whole group goes, the dev server included
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

async function review(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      url: { type: 'string' },
      math: { type: 'string' },
      out: { type: 'string', short: 'o' },
      start: { type: 'string' },
      skips: { type: 'boolean' },
      case: { type: 'string', multiple: true },
      mode: { type: 'string', multiple: true },
      speed: { type: 'string' },
      viewport: { type: 'string' },
      root: { type: 'string' },
      trc: { type: 'string' },
      gpu: { type: 'string' },
      headed: { type: 'boolean' },
      timeout: { type: 'string' },
      scenarios: { type: 'string' },
    },
  });
  if (!values.url || !values.math) throw new Error('test review needs --url <where the game runs> and --math <its math folder>');
  if (!existsSync(resolve(values.math))) throw new Error(`no math folder at ${resolve(values.math)}`);
  const size = /^(\d+)x(\d+)$/.exec(values.viewport ?? '');
  if (values.viewport && !size) throw new Error('--viewport is <width>x<height>, for example 1280x720');

  const scenarios = values.scenarios ? await loadScenarios(values.scenarios) : null;

  let runReview: typeof import('../testing/playwright/review').runReview;
  try {
    ({ runReview } = await import('../testing/playwright/review'));
  } catch (e) {
    throw new Error(`test review plays the game in a browser and needs Playwright: npm i -D @playwright/test && npx playwright install chromium\n  (${e instanceof Error ? e.message.split('\n')[0] : String(e)})`);
  }

  let server: ChildProcess | null = null;
  if (values.start) {
    console.log(`starting: ${values.start}`);
    server = spawn(values.start, { shell: true, stdio: 'ignore', detached: process.platform !== 'win32' });
  }
  const done = (): void => {
    if (server) stop(server);
  };
  process.once('SIGINT', () => {
    done();
    process.exit(130);
  });
  try {
    await reachable(values.url, values.start ? 120_000 : 5000, () => !server || server.exitCode === null);
    const result = await runReview({
      url: values.url,
      math: values.math,
      ...(values.out ? { out: values.out } : {}),
      ...(values.case ? { cases: values.case } : {}),
      ...(values.mode ? { modes: values.mode } : {}),
      ...(values.skips ? { skips: true } : {}),
      ...(values.speed ? { speed: Number(values.speed) } : {}),
      ...(size ? { viewport: { width: Number(size[1]), height: Number(size[2]) } } : {}),
      ...(values.root ? { root: values.root } : {}),
      ...(values.trc ? { trc: values.trc } : {}),
      ...(values.gpu ? { gpu: values.gpu } : {}),
      ...(values.headed ? { headed: true } : {}),
      ...(values.timeout ? { caseTimeout: Number(values.timeout) * 1000 } : {}),
      ...(scenarios ? { scenarios } : {}),
      log: (line) => console.log(line),
    });
    console.log(`\nrendered with ${result.data.renderer ?? 'no WebGL'}${result.data.software ? ' (software: the timings are slower than a player sees)' : ''}`);
    console.log(`${result.data.cases.length} rounds, ${result.problems.length} to look at`);
    for (const p of result.problems) console.log(`  ${p}`);
    console.log(`\nthe review: ${result.page}`);
    return result.problems.length ? 1 : 0;
  } finally {
    done();
  }
}

/** The rounds the tests play, picked from a math folder: no browser, no game. */
async function cases(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { math: { type: 'string' }, scenarios: { type: 'string' }, mode: { type: 'string', multiple: true }, json: { type: 'boolean' } } });
  if (!values.math) throw new Error('test cases needs --math <the math folder>');
  if (!existsSync(resolve(values.math))) throw new Error(`no math folder at ${resolve(values.math)}`);
  const scenarios = values.scenarios ? await loadScenarios(values.scenarios) : [];
  const math = await loadArtifactDir(resolve(values.math));
  const picked = await pickCases(math, { ...(values.mode ? { modes: values.mode } : {}), ...(scenarios.length ? { scenarios } : {}) });
  if (values.json) {
    console.log(JSON.stringify(picked, null, 2));
    return 0;
  }
  const odds = (p: number): string => (p > 0 ? `1 in ${Math.max(1, Math.round(1 / p)).toLocaleString('en-US')}` : '-');
  const rows = picked.map((c) => [c.id, c.tags.filter((t) => t !== 'scenario').join(', ') || '-', c.name ?? '-', `${Number(c.payout.toFixed(2))}x`, `${Number(c.cost.toFixed(2))}x`, c.freeSpins !== undefined ? `${c.freeSpins}${c.retriggers ? ` +${c.retriggers} retrigger${c.retriggers === 1 ? '' : 's'}` : ''}` : '-', odds(c.probability)]);
  const head = ['case', 'picked as', 'scenario', 'pays', 'costs', 'free spins', 'chance'];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: string[]): string => cells.map((c, i) => c.padEnd(width[i]!)).join('  ').trimEnd();
  console.log(line(head));
  for (const r of rows) console.log(line(r));
  console.log(`\n${picked.length} rounds from ${[...math.modes.keys()].join(', ')}${scenarios.length ? `; all ${scenarios.length} scenarios have a round` : ''}. Play one: forceRound('<case>') in a test, ?force=<case> in the dev build.`);
  return 0;
}

async function check(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { math: { type: 'string' }, thumbnails: { type: 'string' }, languages: { type: 'string' }, locales: { type: 'string' }, json: { type: 'boolean' } } });
  const root = resolve(positionals[0] ?? '.');
  const checks = await staticChecks({ root, ...(values.math ? { math: resolve(values.math) } : {}), ...(values.thumbnails ? { thumbnails: resolve(values.thumbnails) } : {}), ...(values.languages ? { languages: values.languages.split(',').map((l) => l.trim()).filter(Boolean) } : {}), ...(values.locales ? { locales: resolve(values.locales) } : {}) });
  const rows = TRC.flatMap((r) => r.verify.filter((v) => v.kind === 'static').map((v) => ({ n: r.n, check: r.check, ref: v.ref, ...checks[trcKey('static', v.ref)]! })));
  if (values.json) console.log(JSON.stringify(rows, null, 2));
  else {
    console.log(`TRC rows read off ${root}:\n`);
    for (const r of rows) console.log(`  ${r.status === 'pass' ? 'pass' : 'FAIL'}  ${String(r.n).padStart(2)}  ${r.check}${r.note ? `\n            ${r.note}` : ''}`);
    console.log(`\nThe other ${68 - new Set(rows.map((r) => r.n)).size} rows need the game running: see docs/TESTING.md (conformance suites, test review).`);
  }
  return rows.some((r) => r.status === 'fail') ? 1 : 0;
}

/** `argv` from the command's first word on (`test review …`, `trc check …`). Returns the exit code. */
export async function runTesting(argv: string[]): Promise<number> {
  const [group, cmd, ...rest] = argv;
  if (group === 'test' && cmd === 'review') return review(rest);
  if (group === 'test' && cmd === 'cases') return cases(rest);
  if (group === 'trc' && cmd === 'check') return check(rest);
  throw new Error(`unknown command "${[group, cmd].filter(Boolean).join(' ')}". The testing commands:\n${TESTING_HELP}`);
}
