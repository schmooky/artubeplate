#!/usr/bin/env node
// artubeplate: the math tooling CLI.
//
//   artubeplate math validate <dir>            the Hub's checks and the math rows of Artube's TRC, locally (exit 1 on failure)
//   artubeplate math stats <dir>               the same report without failing
//   artubeplate math from-stake <dir> --out <dir> [options]
//   artubeplate math pack <dir> --out <dir>    compress/normalize a hand-made set
//   artubeplate math analyze <dir>             is the math sound, how will it feel, what to change
//   artubeplate test review --url … --math …   every kind of round on video, on one page (./testing)
//   artubeplate trc check [<game dir>]         the TRC rows that need no browser (./testing)
//   artubeplate theme check [file]             what is wrong with the studio theme file (exit 1 on an error)
//   artubeplate theme build [file] --out <f>   the compiled theme as a TypeScript module (docs/THEME.md)
//
// Zero dependencies beyond Node ≥ 22.15 (node:zlib zstd).

import { parseArgs } from 'node:util';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { validateDir, convertStake, packDir, ensureConfig } from '../node';
import { oddsText } from '../math/validate';
import { readReader, runAnalyze } from './analyze';
import { MANIFEST_MODE_TYPES, VOLATILITIES, type ManifestModeType, type ValidationReport, type Volatility } from '../math/types';
import { trcFailed, type TrcStatus } from '../math/trc';
import { THEME_FILE } from '../theme/compile';
import { compileThemeFile, themeTsSource } from '../theme/node';

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string) => (s: string | number): string => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = paint('1');
const dim = paint('2');
const red = paint('31');
const green = paint('32');
const yellow = paint('33');
const cyan = paint('36');

const HELP = `
${bold('artubeplate')}: Artube RGS math tooling

${bold('Usage')}
  artubeplate math validate ${cyan('<dir>')} [--json] [--no-books-check] [--reader <file.json>]
  artubeplate math stats ${cyan('<dir>')}
  artubeplate math from-stake ${cyan('<stake publish_files>')} --out ${cyan('<dir>')} [options]
  artubeplate math pack ${cyan('<dir>')} --out ${cyan('<dir>')}
  artubeplate math config ${cyan('<dir>')} [--force] [--title <name>]
  artubeplate math analyze ${cyan('<dir>')} [--mode <name>]... [--out <dir>] [--k <n>] [--sessions <n>]
                           [--seed <n>] [--baseline <dir>] [--targets <file.json>] [--reader <file.json>]
                           [--feel <file.json>] [--verbose] [--json] [--no-html] [--no-validate]
                           [--fail-on error|warn]

  artubeplate test review --url ${cyan('<url>')} --math ${cyan('<dir>')} [--out <dir>] [--start "<command>"] [--skips]
  artubeplate trc check ${cyan('[<game dir>]')} [--math <dir>] [--json]        (docs/TESTING.md)

  artubeplate theme check ${cyan('[file]')} [--json]                           (docs/THEME.md)
  artubeplate theme build ${cyan('[file]')} --out ${cyan('<file.ts>')}

${bold('validate')}   runs every check Artube Hub runs on upload: the file set (index.json + a
             weights/books pair per mode, nothing extra), one zstd stream per file, the
             weights rules (integers, no header, no zero weights, one weight per multiplier,
             ≤ 10,000 multipliers), the books envelope (one JSON object/array per line,
             ≤ 96 KiB, depth ≤ 64), positional line counts, RTP recomputed exactly
             from the weights (±0.50 pp), and the payout step (whole cents on Artube's
             bet ladder: 0.10× is fine at Bet Factor 1.0, 0.05/0.04/0.02× warn with the
             Bet Factor to ask for, finer fails). Then the rows of Artube's TRC that a math
             folder can prove, each with an id and pass, warn or fail: rtp-range (row 68: every
             mode inside 95% to 98% and as declared), feature-buy (row 39: every bonus feature
             in the books has its own mode of type Purchase) and rules-inputs (rows 43 and 44:
             settings.config carries what the paytable and the rules must show). Exit code 1
             if the Hub would reject the set or a TRC row fails. --json prints them as "trc".
  --no-books-check          check the envelope of the books only: no payout cross-check, and
                            the feature row of the TRC is skipped
  --reader <file.json>      how to read the events of this game (the same file as for analyze)

${bold('config')}     writes a starter settings.config (board + symbols, inferred from the base
             mode's books) into index.json when the set has none. The client needs it.

${bold('analyze')}    says whether the math is sound, what it will feel like and what to change, on
             one screen: a verdict, what to fix, nine headline numbers for each bet mode
             (each with what it means and its healthy range) and a coverage checklist that
             shows the analysis is complete. Writes report.html and report.json to --out;
             the report keeps every other measurement, collapsed. See docs/ANALYZER.md.
  --out <dir>               where the report goes (default: <dir>-analysis, next to the math
                            folder; a folder inside <dir> is refused: a math folder holds
                            only the set, and it is what you upload)
  --mode <name>             analyze this mode only (repeatable; default: all)
  --k <n>                   round clusters (default 10, limited by the number of books)
  --sessions <n>            simulated sessions for each mode (default 10000; 0 skips them)
  --seed <n>                seed of every random draw (default 1): same seed, same report
  --baseline <dir>          the previous version: its centres and scale are kept, and the
                            report shows how the shares moved (a saved report.json works too)
  --targets <file.json>     your own limits: { "hitRate": { "min": 0.25 }, "base.rtp": { "min": 0.96 } };
                            a number outside its limit is a warning, and a limit on a headline
                            number replaces its built-in healthy range
  --reader <file.json>      how to read the books of this game: the scatter, the event that starts
                            the feature, and the events that are steps of a round, for example
                            { "stepEvents": { "respin": { "label": "Respin", "mechanic": "holdAndWin",
                            "fact": "left", "money": "win" } } }
  --feel <file.json>        your own limits of the feel rules, for example { "deadSteps": 0.2,
                            "hopeTime": 0.02 }; the report records the limits it used
  --verbose                 print every fix, the full explanation of every headline number,
                            every coverage line and the smaller notes
  --json                    print the JSON report instead of the summary
  --no-html                 write report.json only
  --no-validate             skip the Hub upload checks (the first line of the coverage checklist)
  --fail-on error|warn      exit code 1 when a finding of that severity or worse exists

${bold('from-stake')} options
  --bet-credit <n>          credits per base bet (default 100: Stake payouts are ×100)
  --type <mode>=<type>      None | LuckyBet | Purchase (repeatable; default by price)
  --volatility <v|mode=v>   ${VOLATILITIES.join(' | ')}
  --config <file.json>      settings.config for the client (board, symbols, paytable…);
                            omitted → a starter config is inferred from the books
  --equalize <how>          flatten (default) | replicate: rows sharing a payout must share a weight
  --max-copies <n>          replicate budget per row (default 32)
`;

function printReport(r: ValidationReport, strict: boolean): void {
  if (r.manifest) {
    const s = r.manifest.settings;
    console.log(`${dim('index.json')}  ${r.manifest.modes.length} mode(s), betCredit ${s.betCredit}${s.config === undefined ? yellow('  (no settings.config)') : ''}`);
  }
  if (r.modes.length) {
    const head = ['mode', 'type', 'price', 'RTP decl', 'RTP calc', 'rows', 'mults', 'hit', 'max win', 'max odds', 'step'];
    const rows = r.modes.map((m) => [
      m.name,
      m.type,
      `${+m.priceMultiplier.toFixed(4)}×`,
      m.declaredRtp.toFixed(2),
      `${m.actualRtpExact.toFixed(3)} ${m.passed ? '✔' : '✖'}`,
      String(m.rows),
      String(m.distinctMultipliers),
      `${(m.hitRate * 100).toFixed(1)}%`,
      `${+m.maxWinX.toFixed(2)}×`,
      oddsText(m.maxWinProbability),
      m.payoutStep ? `${+m.payoutStep.bets.toFixed(4)}×${m.payoutStep.betFactor === 1 ? '' : m.payoutStep.betFactor === null ? ' ✖' : ` (BF ${m.payoutStep.betFactor.toFixed(1)})`}` : '-',
    ]);
    const widths = head.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i]!.length)));
    const line = (cells: string[]): string => cells.map((c, i) => c.padEnd(widths[i]!)).join('  ');
    console.log(`\n${bold(line(head))}`);
    for (const [i, row] of rows.entries()) {
      const text = line(row);
      console.log(r.modes[i]!.passed ? text : red(text));
    }
    console.log(dim(`\n  tail (P of a win ≥ k× base bet): ${r.modes.map((m) => `${m.name}: ${m.tail.map((t) => `≥${t.x}× ${oddsText(t.probability)}`).join(', ')}`).join('; ')}`));
  }
  const errors = r.issues.filter((i) => i.level === 'error');
  const warns = r.issues.filter((i) => i.level === 'warn');
  if (r.issues.length) console.log('');
  for (const i of [...errors, ...warns]) {
    const where = [i.mode && `mode ${i.mode}`, i.file, i.line && `line ${i.line}`].filter(Boolean).join(', ');
    const tag = i.level === 'error' ? red('✖ error') : yellow('! warn ');
    console.log(`${tag} ${dim(`[${i.code}]`)} ${i.message}${where ? dim(`  (${where})`) : ''}`);
  }
  // The rows of Artube's TRC a math folder can prove: one line each, then what is not a pass.
  const trc = r.trc ?? [];
  const sign: Record<TrcStatus, string> = { pass: green('✔'), warn: yellow('!'), fail: red('✖'), skip: dim('-') };
  if (trc.length) {
    const idWidth = Math.max(...trc.map((c) => c.id.length));
    const rowsOf = (rows: number[]): string => `row${rows.length > 1 ? 's' : ''} ${rows.join(', ')}`;
    const rowWidth = Math.max(...trc.map((c) => rowsOf(c.rows).length));
    console.log(`\n${bold('TRC')}  ${dim("the rows of Artube's checklist a math folder can prove")}`);
    for (const c of trc) {
      console.log(`  ${sign[c.status]} ${c.id.padEnd(idWidth)}  ${dim(rowsOf(c.rows).padEnd(rowWidth))}  ${c.status === 'pass' || c.status === 'skip' ? c.reason : c.label}`);
      if (c.status === 'warn' || c.status === 'fail') for (const i of c.items) if (i.status === 'warn' || i.status === 'fail') console.log(`      ${sign[i.status]} ${dim(`[${i.id}]`)} ${i.reason}`);
    }
  }
  const trcFails = trc.filter((c) => c.status === 'fail').length;
  const trcWarns = trc.filter((c) => c.status === 'warn').length;
  const notes = warns.length + trcWarns;
  console.log('');
  if (r.ok && !trcFails) console.log(green(bold('✔ READY')) + dim(`: the set passes every rule the Hub checks${trc.length ? ' and the TRC rows a math folder can prove' : ''}${notes ? ` (${notes} warning(s))` : ''}.`));
  else if (r.ok) console.log((strict ? red : yellow)(bold('✖ FAILED')) + dim(`: the Hub would accept the upload; ${trcFails} row(s) of Artube's TRC fail, and the review would send the game back.`));
  else console.log((strict ? red : yellow)(bold('✖ FAILED')) + dim(`: ${errors.length} error(s); the Hub would reject this set${trcFails ? `, and ${trcFails} row(s) of the TRC fail` : ''}.`));
}

/** The set is not ready: the Hub would reject it, or a row of the TRC fails. */
const notReady = (r: ValidationReport): boolean => !r.ok || trcFailed(r.trc);

function kv(list: string[] | undefined, name: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of list ?? []) {
    const eq = item.indexOf('=');
    if (eq < 1) throw new Error(`--${name} expects <mode>=<value>, got "${item}"`);
    out[item.slice(0, eq)] = item.slice(eq + 1);
  }
  return out;
}

async function main(): Promise<void> {
  // The testing commands have their own file and their own options (docs/TESTING.md).
  if (process.argv[2] === 'test' || process.argv[2] === 'trc') {
    const { runTesting } = await import('./testing');
    process.exitCode = await runTesting(process.argv.slice(2));
    return;
  }
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      'no-books-check': { type: 'boolean' },
      out: { type: 'string', short: 'o' },
      'bet-credit': { type: 'string' },
      type: { type: 'string', multiple: true },
      volatility: { type: 'string', multiple: true },
      config: { type: 'string' },
      equalize: { type: 'string' },
      'max-copies': { type: 'string' },
      force: { type: 'boolean' },
      title: { type: 'string' },
      mode: { type: 'string', multiple: true },
      k: { type: 'string' },
      sessions: { type: 'string' },
      seed: { type: 'string' },
      baseline: { type: 'string' },
      'no-html': { type: 'boolean' },
      'no-validate': { type: 'boolean' },
      'fail-on': { type: 'string' },
      targets: { type: 'string' },
      reader: { type: 'string' },
      feel: { type: 'string' },
      verbose: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [group, cmd, dir] = positionals;
  if (values.help || !group || group === 'help') return void console.log(HELP);

  // The studio theme (docs/THEME.md). `[file]` defaults to artubeplate.theme.json in this folder.
  if (group === 'theme') {
    if (cmd !== 'check' && cmd !== 'build') throw new Error('usage: artubeplate theme check [file] [--json], or: artubeplate theme build [file] --out <file.ts>');
    if (cmd === 'build' && !values.out) throw new Error('usage: artubeplate theme build [file] --out <file.ts>');
    const file = resolve(dir ?? THEME_FILE);
    const name = relative(process.cwd(), file) || file;
    // a file that is not there is an error of its own, not an empty theme
    await readFile(file).catch(() => {
      throw new Error(`${name} does not exist`);
    });
    const compiled = compileThemeFile(file);
    const errors = compiled.issues.filter((i) => i.severity === 'error');
    const warnings = compiled.issues.filter((i) => i.severity === 'warn');
    if (values.json && cmd === 'check') console.log(JSON.stringify({ file, issues: compiled.issues }, null, 2));
    else {
      for (const i of [...errors, ...warnings]) console.log(`${i.severity === 'error' ? red('✖') : yellow('!')} ${bold(i.code)}${i.path ? ` ${cyan(i.path)}` : ''}: ${i.message}`);
      console.log(`${errors.length ? red('✖') : green('✔')} ${name}: ${errors.length} error(s), ${warnings.length} warning(s)`);
    }
    if (errors.length) {
      process.exitCode = 1;
      return;
    }
    if (cmd === 'build') {
      const out = resolve(values.out!);
      await mkdir(dirname(out), { recursive: true });
      await writeFile(out, themeTsSource(compiled, name));
      console.log(`${green('✔')} ${relative(process.cwd(), out) || out}`);
    }
    return;
  }
  if (group !== 'math' || !cmd) throw new Error(`unknown command "${positionals.join(' ')}". See \`artubeplate help\`.`);

  if (cmd === 'validate' || cmd === 'stats') {
    if (!dir) throw new Error(`usage: artubeplate math ${cmd} <dir>`);
    const report = await validateDir(resolve(dir), {
      crossCheckBooks: !values['no-books-check'],
      ...(values.reader ? { reader: await readReader(values.reader) } : {}),
      onProgress: values.json ? undefined : (m) => process.stderr.write(dim(`  ${m}\n`)),
    });
    if (values.json) console.log(JSON.stringify(report, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
    else printReport(report, cmd === 'validate');
    if (cmd === 'validate' && notReady(report)) process.exitCode = 1;
    return;
  }

  if (cmd === 'from-stake') {
    if (!dir || !values.out) throw new Error('usage: artubeplate math from-stake <stake publish_files> --out <dir>');
    const types = kv(values.type, 'type');
    for (const [m, t] of Object.entries(types))
      if (!(MANIFEST_MODE_TYPES as readonly string[]).includes(t)) throw new Error(`--type ${m}=${t}: must be ${MANIFEST_MODE_TYPES.join(' | ')}`);
    const vols = values.volatility ?? [];
    let volatility: Volatility | Record<string, Volatility> | undefined;
    if (vols.length === 1 && !vols[0]!.includes('=')) volatility = vols[0] as Volatility;
    else if (vols.length) volatility = kv(vols, 'volatility') as Record<string, Volatility>;
    for (const v of typeof volatility === 'string' ? [volatility] : Object.values(volatility ?? {}))
      if (!(VOLATILITIES as readonly string[]).includes(v)) throw new Error(`--volatility "${v}": must be one of ${VOLATILITIES.join(', ')}`);
    const equalize = (values.equalize ?? 'flatten') as 'flatten' | 'replicate';
    if (equalize !== 'flatten' && equalize !== 'replicate') throw new Error('--equalize must be flatten or replicate');
    const out = resolve(values.out);
    console.log(dim(`Converting ${dir} → ${out}`));
    await convertStake({
      input: resolve(dir),
      out,
      betCredit: values['bet-credit'] ? Number(values['bet-credit']) : 100,
      types: types as Record<string, ManifestModeType>,
      ...(volatility ? { volatility } : {}),
      ...(values.config ? { config: JSON.parse(await readFile(resolve(values.config), 'utf8')) } : {}),
      equalize,
      ...(values['max-copies'] ? { maxCopies: Number(values['max-copies']) } : {}),
      log: (m) => console.log(m),
    });
    console.log(dim('\nValidating the result…'));
    const report = await validateDir(out);
    printReport(report, true);
    if (notReady(report)) process.exitCode = 1;
    return;
  }

  if (cmd === 'pack') {
    if (!dir || !values.out) throw new Error('usage: artubeplate math pack <dir> --out <dir>');
    await packDir(resolve(dir), resolve(values.out), (m) => console.log(m));
    const report = await validateDir(resolve(values.out));
    printReport(report, true);
    if (notReady(report)) process.exitCode = 1;
    return;
  }

  if (cmd === 'config') {
    if (!dir) throw new Error('usage: artubeplate math config <dir> [--force] [--title <name>]');
    const r = await ensureConfig(resolve(dir), { ...(values.force ? { force: true } : {}), ...(values.title ? { title: values.title } : {}) });
    for (const n of r.notes) console.log(`${r.status === 'written' ? green('✔') : yellow('-')} ${n}`);
    return;
  }

  if (cmd === 'analyze') {
    if (!dir) throw new Error('usage: artubeplate math analyze <dir> [--mode <name>]... [--out <dir>] [--k <n>] [--sessions <n>] [--seed <n>] [--baseline <dir>] [--targets <file.json>] [--reader <file.json>] [--feel <file.json>] [--verbose] [--json] [--no-html] [--no-validate] [--fail-on error|warn]');
    const code = await runAnalyze({
      dir,
      ...(values.mode ? { modes: values.mode } : {}),
      ...(values.out ? { out: values.out } : {}),
      ...(values.k !== undefined ? { k: values.k } : {}),
      ...(values.sessions !== undefined ? { sessions: values.sessions } : {}),
      ...(values.seed !== undefined ? { seed: values.seed } : {}),
      ...(values.baseline ? { baseline: values.baseline } : {}),
      ...(values.targets ? { targets: values.targets } : {}),
      ...(values.reader ? { reader: values.reader } : {}),
      ...(values.feel ? { feel: values.feel } : {}),
      ...(values.verbose ? { verbose: true } : {}),
      ...(values.json ? { json: true } : {}),
      ...(values['no-html'] ? { noHtml: true } : {}),
      ...(values['no-validate'] ? { noValidate: true } : {}),
      ...(values['fail-on'] !== undefined ? { failOn: values['fail-on'] } : {}),
      paint: { bold, dim, red, yellow, green, cyan },
    });
    if (code) process.exitCode = code;
    return;
  }

  throw new Error(`unknown math command "${cmd}". See \`artubeplate help\`.`);
}

main().catch((err: unknown) => {
  console.error(red(`\n✖ ${err instanceof Error ? err.message : String(err)}\n`));
  process.exit(2);
});
