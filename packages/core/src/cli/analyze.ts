// `artubeplate math analyze <dir>`: the Node shell over @artubeplate/core/analyze. It reads the
// folder, measures it, writes report.json and report.html and prints the summary. All the method
// is in src/analyze (which has no Node API); this file only touches the disk and the terminal.

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { loadArtifactDir, validateDir } from '../node';
import { analyzeMath, BASELINE_VERSIONS, FEEL_LIMITS, hasIssueAtLeast, headlineSpec, readerOptionsFromJson, renderReportHtml, renderSummary, REPORT_VERSION, type AnalysisReport, type AnalyzeOptions, type ArtubeReaderOptions, type ContractResult, type SummaryPaint, type Target } from '../analyze';

export interface AnalyzeCommand {
  dir: string;
  modes?: string[];
  out?: string;
  k?: string;
  sessions?: string;
  seed?: string;
  baseline?: string;
  /** A JSON file of your own limits: `{ "hitRate": { "min": 0.25 }, "base.rtp": { "min": 0.96 } }`. A limit on a headline number replaces its built-in healthy range. */
  targets?: string;
  /** A JSON file of reader options: which symbol starts the feature, which events are steps. See `readReader`. */
  reader?: string;
  /** A JSON file of limits of the feel rules: `{ "deadSteps": 0.2, "oneJump": 0.8 }`. See `readFeel`. */
  feel?: string;
  /** Print every fix, the full explanation of every headline number, every coverage line and the notes. */
  verbose?: boolean;
  /** Skip the Hub upload checks (`math validate`) that fill the first line of the coverage checklist. */
  noValidate?: boolean;
  json?: boolean;
  noHtml?: boolean;
  failOn?: string;
  paint: SummaryPaint;
}

function whole(value: string | undefined, name: string, min: number): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new Error(`--${name} expects a whole number of ${min} or more, got "${value}"`);
  return n;
}

/** True when `path` is `dir` or a path below it. */
function isInside(dir: string, path: string): boolean {
  const rel = relative(dir, path);
  return rel === '' || !(rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel));
}

/** `--targets`: your own limits, as `{ "<metric>" | "<mode>.<metric>": { "min"?: n, "max"?: n } }`. */
async function readTargets(path: string): Promise<Record<string, Target>> {
  let data: unknown;
  try {
    data = JSON.parse(await readFile(resolve(path), 'utf8'));
  } catch (err) {
    throw new Error(`--targets: cannot read ${path} as JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`--targets: ${path} must hold an object like { "ldwRate": { "max": 0.3 } }`);
  const out: Record<string, Target> = {};
  for (const [key, value] of Object.entries(data)) {
    const metric = key.slice(key.indexOf('.') + 1);
    if (!headlineSpec(metric)) throw new Error(`--targets: "${key}" names no metric (see docs/ANALYZER.md for the ids, for example rtp, hitRate, featureShare, lasting)`);
    const limit = value as { min?: unknown; max?: unknown } | null;
    const ok = (v: unknown): boolean => v === undefined || (typeof v === 'number' && Number.isFinite(v));
    if (!limit || typeof limit !== 'object' || !ok(limit.min) || !ok(limit.max) || (limit.min === undefined && limit.max === undefined)) throw new Error(`--targets: "${key}" must be { "min": number } and/or { "max": number }`);
    out[key] = { ...(limit.min !== undefined ? { min: limit.min as number } : {}), ...(limit.max !== undefined ? { max: limit.max as number } : {}) };
  }
  return out;
}

/**
 * `--reader`: how to read the books of this game, as JSON. The same options as the `reader`
 * settings of the library, with field names where the library takes a function:
 * `{ "scatter": "S", "triggerCount": 3, "featureEvent": "bonusStart",
 *    "stepEvents": { "tumbleBoard": false, "respin": { "label": "Respin", "mechanic": "holdAndWin", "fact": "left", "money": "win" } } }`.
 */
async function readReader(path: string): Promise<ArtubeReaderOptions> {
  let data: unknown;
  try {
    data = JSON.parse(await readFile(resolve(path), 'utf8'));
  } catch (err) {
    throw new Error(`--reader: cannot read ${path} as JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  try {
    return readerOptionsFromJson(data);
  } catch (err) {
    throw new Error(`--reader: ${path}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * `--feel`: your own limits of the feel rules, as `{ "<limit>": number }`, for example
 * `{ "deadSteps": 0.2, "hopeTime": 0.02 }`. A limit you leave out keeps its default.
 */
async function readFeel(path: string): Promise<NonNullable<AnalyzeOptions['feel']>> {
  let data: unknown;
  try {
    data = JSON.parse(await readFile(resolve(path), 'utf8'));
  } catch (err) {
    throw new Error(`--feel: cannot read ${path} as JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`--feel: ${path} must hold an object like { "deadSteps": 0.2 }`);
  const names = Object.keys(FEEL_LIMITS);
  const out: NonNullable<AnalyzeOptions['feel']> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!names.includes(key)) throw new Error(`--feel: "${key}" is not a limit of the feel rules (the limits are: ${names.join(', ')})`);
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`--feel: "${key}" must be a number`);
    out[key as keyof typeof out] = value;
  }
  return out;
}

/** A baseline is a math folder (analyzed here with the same options) or a saved report.json. */
async function readBaseline(path: string, options: AnalyzeOptions, progress: (m: string) => void): Promise<AnalysisReport> {
  const full = resolve(path);
  const info = await stat(full).catch(() => null);
  if (!info) throw new Error(`--baseline: no such file or folder: ${path}`);
  if (info.isDirectory()) {
    const artifact = await loadArtifactDir(full);
    // The baseline's own modes: a mode the new version adds has nothing to compare with.
    const modes = options.modes?.filter((m) => artifact.modes.has(m));
    return analyzeMath(artifact, { ...options, ...(modes ? { modes } : {}), onProgress: (m) => progress(`baseline ${m}`) });
  }
  let report: unknown;
  try {
    report = JSON.parse(await readFile(full, 'utf8'));
  } catch (err) {
    throw new Error(`--baseline: ${path} is not a JSON report (${err instanceof Error ? err.message : String(err)})`);
  }
  const r = report as Partial<AnalysisReport> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.modes)) throw new Error(`--baseline: ${path} is not a report of \`artubeplate math analyze\``);
  if (!BASELINE_VERSIONS.includes(r.version as number)) throw new Error(`--baseline: ${path} is report version ${String(r.version)}; this tool reads versions ${BASELINE_VERSIONS.join(' and ')} (it writes ${REPORT_VERSION}). Analyze the baseline folder again.`);
  return r as AnalysisReport;
}

/** The Hub's upload checks on the folder, as the coverage checklist reads them. */
async function contractOf(dir: string, progress: (m: string) => void): Promise<ContractResult> {
  const v = await validateDir(dir, { onProgress: (m) => progress(`validate ${m}`) });
  // The same message in several modes is one line.
  const lines = (level: 'error' | 'warn'): string[] => {
    const byText = new Map<string, string[]>();
    for (const i of v.issues) if (i.level === level) byText.set(i.message, [...(byText.get(i.message) ?? []), ...(i.mode ? [i.mode] : [])]);
    return [...byText].map(([message, modes]) => (modes.length ? `${modes.join(', ')}: ${message}` : message));
  };
  return { ok: v.ok, errors: lines('error'), warnings: lines('warn') };
}

/** Runs the command. Returns the exit code: 1 when a finding at or above `--fail-on` exists. */
export async function runAnalyze(cmd: AnalyzeCommand): Promise<number> {
  const failOn = cmd.failOn;
  if (failOn !== undefined && failOn !== 'error' && failOn !== 'warn') throw new Error(`--fail-on must be error or warn, got "${failOn}"`);
  // `resolve` drops a trailing slash, so `math/` writes to `math-analysis/`: a sibling. A math
  // folder holds index.json and one weights/books pair for each mode, and nothing else: `math
  // validate` rejects an extra entry, and the folder is what goes into a Hub upload.
  const dir = resolve(cmd.dir);
  const out = resolve(cmd.out ?? `${dir}-analysis`);
  if (isInside(dir, out)) throw new Error(`--out ${out} is inside the math folder ${dir}. A math folder holds only index.json and the weights and books of each mode: \`artubeplate math validate\` rejects anything else, and the folder is what you upload. Choose a folder outside it (the default is ${dir}-analysis).`);

  // Progress goes to stderr, and only once the run is long: a small set prints its summary alone.
  const started = Date.now();
  const progress = (message: string): void => {
    if (Date.now() - started >= 1000) process.stderr.write(cmd.paint.dim(`  ${message}\n`));
  };

  const k = whole(cmd.k, 'k', 1);
  const sessions = whole(cmd.sessions, 'sessions', 0);
  const seed = whole(cmd.seed, 'seed', 0);
  const targets = cmd.targets ? await readTargets(cmd.targets) : undefined;
  const reader = cmd.reader ? await readReader(cmd.reader) : undefined;
  const feel = cmd.feel ? await readFeel(cmd.feel) : undefined;
  const options: AnalyzeOptions = {
    ...reader,
    ...(feel ? { feel } : {}),
    ...(cmd.modes?.length ? { modes: cmd.modes } : {}),
    ...(targets ? { targets } : {}),
    ...(k !== undefined ? { k } : {}),
    ...(sessions !== undefined ? { sessions } : {}),
    ...(seed !== undefined ? { seed } : {}),
    onProgress: progress,
  };

  // The loader reports a missing folder as a failed fetch of index.json; say it in plain words.
  const folder = await stat(dir).catch(() => null);
  if (!folder?.isDirectory()) throw new Error(`no such math folder: ${cmd.dir}`);
  // The Hub's upload checks first: they are the first line of the coverage checklist, and a set
  // they reject may not load at all.
  const contract = cmd.noValidate ? undefined : await contractOf(dir, progress);
  let artifact: Awaited<ReturnType<typeof loadArtifactDir>>;
  try {
    artifact = await loadArtifactDir(dir);
  } catch (err) {
    if (contract?.errors.length) throw new Error(`the math folder does not pass \`artubeplate math validate\` and cannot be analysed: ${contract.errors[0]}`);
    throw err;
  }
  const baseline = cmd.baseline ? await readBaseline(cmd.baseline, options, progress) : undefined;
  const report = await analyzeMath(artifact, { ...options, ...(baseline ? { baseline } : {}), ...(contract ? { contract } : {}) });

  await mkdir(out, { recursive: true });
  const jsonPath = join(out, 'report.json');
  const htmlPath = join(out, 'report.html');
  const json = JSON.stringify(report, null, 2);
  await writeFile(jsonPath, `${json}\n`);
  if (!cmd.noHtml) await writeFile(htmlPath, renderReportHtml(report));

  if (cmd.json) console.log(json);
  else {
    console.log(renderSummary(report, cmd.paint, { verbose: cmd.verbose === true }));
    console.log(`${cmd.paint.bold('Report')}  ${cmd.noHtml ? jsonPath : htmlPath}`);
    if (!cmd.noHtml) console.log(cmd.paint.dim(`        ${jsonPath}`));
  }
  return failOn && hasIssueAtLeast(report, failOn) ? 1 : 0;
}
