// Baked localized text, the Node side: `silk.config.json` → `.silk` bundles and atlas pages with
// content-hashed names, in the folder the other assets go to.
//
//   silk.config.json, strings.xlsx, theme.json   (next to vite.config.ts)
//     → @pixi-silk/compiler, run in-process by the artubeplate Vite plugin
//     → public/assets/i18n/en-<hash>.silk, ar-<hash>.silk, atlas/latin-0-<hash>.webp
//
// The compiler names its files by locale and page only (`en.silk`, `atlas/latin-0.webp`). The
// Artube CDN caches every file by name for a year, so every name written here carries a hash of
// its bytes. A bundle still names its pages by the plain names: the manifest maps each plain name
// to the hashed file, and `loadBakedText` (./silk) hands Silk the hashed URL of each page.
//
// The files live in `public/`, so Vite never imports them and never inlines a small one as a
// `data:` URL (the `.silk` loader only knows a URL that ends in `.silk`).
//
// `@pixi-silk/compiler` is an optional peer dependency, loaded only when the config file exists.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BakedTextManifest } from './silk';

export interface SilkTextOptions {
  /** The compiler's config, relative to the Vite root. Default `silk.config.json`. No file, no step. */
  config?: string;
  /** The strings sheet, relative to the Vite root. Default `strings.xlsx` next to the config. */
  strings?: string;
  /** The theme, relative to the Vite root. Default `theme.json` next to the config. */
  theme?: string;
  /** Accept a `.csv` strings file (UTF-8 with a byte order mark), as `silk compile --allow-csv`. Default false. */
  allowCsv?: boolean;
  /** The folder inside the assets output. Default `i18n` (`public/assets/i18n`). */
  output?: string;
  /**
   * Where the typed keys (`messages.d.ts` of the compiler) are written, relative to the Vite root.
   * Default `src/silk-messages.d.ts`. `false`: not written.
   */
  dts?: string | false;
}

export interface ResolvedSilkText {
  config: string;
  strings: string;
  theme: string;
  allowCsv: boolean;
  /** The output folder (`<root>/public/assets/i18n`). */
  outDir: string;
  /** The same folder relative to the assets output (`i18n`): manifest paths start with it. */
  prefix: string;
  dts: string | null;
}

export function resolveSilkText(root: string, assetsOutput: string, opts: SilkTextOptions = {}): ResolvedSilkText {
  const config = resolve(root, opts.config ?? 'silk.config.json');
  const next = (file: string): string => join(dirname(config), file);
  const prefix = (opts.output ?? 'i18n').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  return {
    config,
    strings: opts.strings ? resolve(root, opts.strings) : next('strings.xlsx'),
    theme: opts.theme ? resolve(root, opts.theme) : next('theme.json'),
    allowCsv: !!opts.allowCsv,
    outDir: resolve(assetsOutput, prefix),
    prefix,
    dts: opts.dts === false ? null : resolve(root, opts.dts ?? 'src/silk-messages.d.ts'),
  };
}

/** A problem the compiler reports. */
export interface SilkDiagnostic {
  severity: string;
  code: string;
  message: string;
  locale?: string;
  key?: string;
}

interface SilkProject {
  config: { sourceLocale?: string };
  theme: unknown;
  catalog: { diagnostics: SilkDiagnostic[] };
}

/** What the kit takes from `@pixi-silk/compiler` (written against 0.1.0). */
export interface SilkCompiler {
  loadProject(options: { config: string; strings: string; theme: string; allowCsv?: boolean }): Promise<SilkProject>;
  compileProject(project: SilkProject): { bundles: Map<string, Uint8Array>; atlas: unknown; dts: string; diagnostics: SilkDiagnostic[] };
  encodeAtlasPages(atlas: unknown): Promise<Map<string, Uint8Array>>;
  formatDiagnostic?(d: SilkDiagnostic): string;
}

const COMPILER = '@pixi-silk/compiler';

/**
 * The compiler, as the game installed it (resolved from the Vite root first, so a game's own
 * devDependency is found whatever the package manager's layout), else as the core can reach it.
 */
export async function loadSilkCompiler(root: string): Promise<SilkCompiler> {
  let path: string | null = null;
  try {
    path = createRequire(join(root, 'package.json')).resolve(COMPILER);
  } catch {
    // not in the game's node_modules: try from the core below
  }
  if (path) return (await import(pathToFileURL(path).href)) as SilkCompiler;
  try {
    return (await import(/* @vite-ignore */ COMPILER)) as SilkCompiler;
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_MODULE_NOT_FOUND' && String((e as Error).message).includes(COMPILER)) {
      throw new Error(`artubeplate: baked text (silk.config.json) needs the compiler: npm install -D ${COMPILER} sharp`);
    }
    throw e;
  }
}

/** Raised when the strings, the theme or the config do not compile. `message` lists the errors. */
export class SilkTextError extends Error {
  override name = 'SilkTextError';
  constructor(
    message: string,
    readonly diagnostics: SilkDiagnostic[],
  ) {
    super(message);
  }
}

/** One compile, in memory. */
export interface SilkCompiled {
  /** `.silk` bundles by name (the app's locale code: `en`, `ar`). */
  bundles: Map<string, Uint8Array>;
  /** Atlas pages by file name inside `atlas/` (`latin-0.webp`). */
  pages: Map<string, Uint8Array>;
  /** `messages.d.ts`: the keys and their values, typed. */
  dts: string;
  /** `sourceLocale` of the config, else `en`. */
  defaultLocale: string;
  /** Locales that lack some keys (`missing-translation` warnings). */
  incomplete: string[];
  /** The theme file, parsed. */
  theme: unknown;
  /** Warnings, formatted. */
  warnings: string[];
}

const formatWith = (c: SilkCompiler) => (d: SilkDiagnostic): string => c.formatDiagnostic?.(d) ?? `${d.severity} ${d.code}: ${d.message}`;

/** Lint and compile the project in memory. Throws a `SilkTextError` on any error. */
export async function compileSilkText(r: ResolvedSilkText, compiler: SilkCompiler): Promise<SilkCompiled> {
  const format = formatWith(compiler);
  const fail = (what: string, all: SilkDiagnostic[]): never => {
    const errors = all.filter((d) => d.severity === 'error');
    throw new SilkTextError(`artubeplate: baked text ${what}: ${errors.length} error(s)\n${errors.map((d) => `  ${format(d)}`).join('\n')}`, errors);
  };
  for (const [what, file] of [['strings', r.strings], ['theme', r.theme]] as const) {
    if (!existsSync(file)) throw new SilkTextError(`artubeplate: baked text needs its ${what}: ${file} is missing`, []);
  }
  const project = await compiler.loadProject({ config: r.config, strings: r.strings, theme: r.theme, allowCsv: r.allowCsv });
  const lint = project.catalog.diagnostics;
  if (lint.some((d) => d.severity === 'error')) fail('does not lint', lint);
  const result = compiler.compileProject(project);
  if (result.diagnostics.some((d) => d.severity === 'error')) fail('does not compile', result.diagnostics);
  const pages = await compiler.encodeAtlasPages(result.atlas);
  const all = [...lint, ...result.diagnostics];
  const incomplete = [...new Set(all.filter((d) => d.code === 'missing-translation' && d.locale).map((d) => d.locale!))].sort();
  return {
    bundles: result.bundles,
    pages,
    dts: result.dts,
    defaultLocale: project.config.sourceLocale ?? 'en',
    incomplete,
    theme: project.theme,
    // the compile repeats the lint's diagnostics
    warnings: [...new Set(all.filter((d) => d.severity !== 'error').map(format))],
  };
}

/** A short hash of the bytes, in hex: the part of a file name that changes when the file does. */
export function contentHash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 10);
}

/** `atlas/latin-0.webp` + bytes → `atlas/latin-0-<hash>.webp`. */
export function hashedName(file: string, bytes: Uint8Array): string {
  const ext = extname(file);
  return `${file.slice(0, file.length - ext.length)}-${contentHash(bytes)}${ext}`;
}

/** A file this step wrote: a name, a dash, ten hex digits, a bundle or page extension. */
const OURS = /-[0-9a-f]{10}\.(silk|webp|png)$/;

/**
 * Write a compile into the output folder under hashed names, remove the files of earlier compiles,
 * write the typed keys, and return the manifest entry (`assets.silk`).
 */
export function writeSilkText(r: ResolvedSilkText, c: SilkCompiled): BakedTextManifest {
  const atlasDir = join(r.outDir, 'atlas');
  mkdirSync(atlasDir, { recursive: true });
  const keep = new Set<string>();
  const put = (file: string, bytes: Uint8Array): string => {
    const name = hashedName(file, bytes);
    const path = join(r.outDir, ...name.split('/'));
    keep.add(path);
    // same name, same bytes: nothing to write
    if (!existsSync(path)) writeFileSync(path, bytes);
    return r.prefix ? `${r.prefix}/${name}` : name;
  };
  const locales: Record<string, string> = {};
  for (const [name, bytes] of [...c.bundles].sort(([a], [b]) => (a < b ? -1 : 1))) locales[name] = put(`${name}.silk`, bytes);
  const pages: Record<string, string> = {};
  for (const [file, bytes] of [...c.pages].sort(([a], [b]) => (a < b ? -1 : 1))) pages[`atlas/${file}`] = put(`atlas/${file}`, bytes);
  for (const dir of [r.outDir, atlasDir]) {
    for (const f of readdirSync(dir)) {
      const path = join(dir, f);
      if (OURS.test(f) && !keep.has(path)) rmSync(path);
    }
  }
  if (r.dts && (!existsSync(r.dts) || readFileSync(r.dts, 'utf8') !== c.dts)) {
    mkdirSync(dirname(r.dts), { recursive: true });
    writeFileSync(r.dts, c.dts);
  }
  return {
    defaultLocale: c.defaultLocale,
    locales,
    pages,
    ...(c.incomplete.length ? { incomplete: c.incomplete } : {}),
    ...(c.theme !== undefined ? { theme: c.theme as BakedTextManifest['theme'] } : {}),
  };
}

/** One build of the baked text: compile, write, the manifest entry. */
export async function buildSilkText(r: ResolvedSilkText, root: string, compiler?: SilkCompiler): Promise<{ manifest: BakedTextManifest; warnings: string[] }> {
  const compiled = await compileSilkText(r, compiler ?? (await loadSilkCompiler(root)));
  return { manifest: writeSilkText(r, compiled), warnings: compiled.warnings };
}

/**
 * The files a compile reads, to watch in dev: the config, the strings, the theme and the font
 * files the config lists (read from a JSON config; a `.mjs` or `.ts` config gives the first three).
 */
export function silkInputs(r: ResolvedSilkText): string[] {
  const files = [r.config, r.strings, r.theme];
  if (extname(r.config) === '.json' && existsSync(r.config)) {
    try {
      const config = JSON.parse(readFileSync(r.config, 'utf8')) as { fonts?: { file?: unknown }[] };
      for (const f of config.fonts ?? []) if (typeof f.file === 'string') files.push(resolve(dirname(r.config), f.file));
    } catch {
      // a config that does not parse: the compile reports it
    }
  }
  return [...new Set(files)];
}

/** `outDir` relative to the Vite root, for logs. */
export const silkOutLabel = (root: string, r: ResolvedSilkText): string => relative(root, r.outDir).split(sep).join('/');
