// The theme file, the Node side: read it, find out what the disk knows about its fonts, compile
// it, and write the result as a module. The Vite plugin (`artubeplate:theme`) and the CLI
// (`artubeplate theme check`, `artubeplate theme build`) are thin shells over this.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { compileTheme, weightRange, type CompileResult } from './compile';
import { readFontFile, type FontFileInfo } from './font-file';
import type { FontFacts, StudioTheme, ThemeProbe } from './types';

/** A font file the theme names, ready for an `@font-face` rule. */
export interface ThemeFontFace {
  /** Absolute path. */
  file: string;
  family: string;
  /** `woff2`, `woff`, `truetype` or `opentype`. */
  format: string;
  /** `700`, or `200 700`. */
  weight: string;
  style: string;
}

export interface CompiledThemeFile extends CompileResult {
  /** The theme file. */
  file: string;
  /** The files of `font.files` that exist, for the `@font-face` rules. */
  faces: ThemeFontFace[];
  /** The module to import for `font.package` (its CSS), when it is installed. */
  fontImport: string | null;
  /** Every file the result depends on: the theme file, the font files. */
  inputs: string[];
}

const FORMATS: Record<string, string> = { '.woff2': 'woff2', '.woff': 'woff', '.ttf': 'truetype', '.otf': 'opentype' };

// Font files do not change between two saves of the theme: one read per file and modification time.
const cache = new Map<string, { mtime: number; info: FontFileInfo | null }>();
function fontInfo(file: string): FontFileInfo | null {
  const mtime = statSync(file).mtimeMs;
  const hit = cache.get(file);
  if (hit && hit.mtime === mtime) return hit.info;
  const info = readFontFile(readFileSync(file));
  cache.set(file, { mtime, info });
  return info;
}

const factsOf = (path: string, file: string): FontFacts => {
  if (!existsSync(file) || !statSync(file).isFile()) return { path, exists: false };
  const info = fontInfo(file);
  return { path, exists: true, ...(info?.weights ? { weights: info.weights } : {}), ...(info ? { has: info.has } : {}) };
};

/** The `@font-face` rules of a font package's CSS: family, weights and file of each. */
export function fontPackageFaces(cssFile: string): FontFacts[] {
  const css = readFileSync(cssFile, 'utf8');
  const out: FontFacts[] = [];
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const rule = m[1]!;
    const family = /font-family:\s*(['"]?)([^;'"]+)\1/.exec(rule)?.[2]?.trim();
    const weights = weightRange(/font-weight:\s*([^;]+)/.exec(rule)?.[1]?.trim().replace(/^normal$/, '400').replace(/^bold$/, '700'));
    // the first url is the one a current browser takes
    const url = /url\(\s*(['"]?)([^'")]+)\1\s*\)/.exec(rule)?.[2];
    if (!url || /^(data:|https?:)/.test(url)) continue;
    const file = resolve(dirname(cssFile), url);
    const facts = factsOf(url, file);
    out.push({ ...facts, ...(family ? { family } : {}), ...(weights ? { weights } : { weights: undefined }) });
  }
  return out;
}

/** What the disk says about the fonts a theme names. `dir` is the theme file's folder. */
export function probeTheme(input: unknown, dir: string): { probe: ThemeProbe; faces: ThemeFontFace[]; fontImport: string | null; inputs: string[] } {
  const font = (typeof input === 'object' && input !== null ? ((input as StudioTheme).font ?? {}) : {}) as NonNullable<StudioTheme['font']>;
  const probe: ThemeProbe = {};
  const faces: ThemeFontFace[] = [];
  const inputs: string[] = [];
  let fontImport: string | null = null;
  if (Array.isArray(font.files)) {
    probe.files = font.files.map((f) => {
      if (typeof f !== 'object' || f === null || typeof f.path !== 'string') return { path: '', exists: false };
      const file = resolve(dir, f.path);
      const facts = factsOf(f.path, file);
      const range = weightRange(f.weight);
      const format = FORMATS[extname(file).toLowerCase()];
      if (facts.exists) inputs.push(file);
      if (facts.exists && range && format && typeof font.family === 'string' && font.family) {
        faces.push({ file, family: font.family, format, weight: range[0] === range[1] ? String(range[0]) : `${range[0]} ${range[1]}`, style: f.style === 'italic' ? 'italic' : 'normal' });
      }
      return facts;
    });
  }
  if (typeof font.package === 'string' && font.package) {
    try {
      const main = createRequire(join(dir, 'package.json')).resolve(font.package);
      fontImport = font.package;
      // a package whose main file is not CSS is imported as it is, and nothing is known about its files
      probe.package = extname(main) === '.css' ? fontPackageFaces(main) : [];
    } catch {
      probe.package = false;
    }
  }
  return { probe, faces, fontImport, inputs };
}

/** Read and compile a theme file. A file that is not JSON gives one error issue and an empty theme. */
export function compileThemeFile(file: string): CompiledThemeFile {
  const path = resolve(file);
  let input: unknown = {};
  let broken: string | null = null;
  try {
    input = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    broken = e instanceof Error ? e.message : String(e);
  }
  const found = probeTheme(input, dirname(path));
  const result = compileTheme(input, found.probe);
  if (broken) result.issues.unshift({ severity: 'error', code: 'value', path: '', message: `cannot read the theme file: ${broken}` });
  return { ...result, file: path, faces: found.faces, fontImport: found.fontImport, inputs: [path, ...found.inputs] };
}

export const THEME_FONTS_STYLE_ID = 'artubeplate-theme-fonts';

/**
 * The compiled theme as the module `artubeplate:theme`, for Vite: the font package's CSS and the
 * theme's own font files are imported (Vite gives each a hashed name), one `@font-face` rule per
 * file goes into the page, and the default export is the compiled object.
 */
export function themeModuleSource(compiled: CompiledThemeFile): string {
  const lines: string[] = [];
  if (compiled.fontImport) lines.push(`import ${JSON.stringify(compiled.fontImport)};`);
  compiled.faces.forEach((f, i) => lines.push(`import font${i} from ${JSON.stringify(`${f.file.split('\\').join('/')}?url`)};`));
  if (compiled.faces.length) {
    const rules = compiled.faces.map((f, i) => `"@font-face{font-family:" + ${JSON.stringify(JSON.stringify(f.family))} + ";src:url(" + JSON.stringify(font${i}) + ") format(\\"${f.format}\\");font-weight:${f.weight};font-style:${f.style};font-display:swap}"`);
    lines.push(
      `if (typeof document !== "undefined" && !document.getElementById(${JSON.stringify(THEME_FONTS_STYLE_ID)})) {`,
      `  const style = document.createElement("style");`,
      `  style.id = ${JSON.stringify(THEME_FONTS_STYLE_ID)};`,
      `  style.textContent = ${rules.join(' + ')};`,
      `  document.head.append(style);`,
      `}`,
    );
  }
  lines.push(`export default ${JSON.stringify(compiled.theme)};`);
  return `${lines.join('\n')}\n`;
}

/**
 * The compiled theme as a TypeScript module, for a game that does not use the Vite plugin. It
 * holds the object alone: such a game imports and loads its font files itself.
 */
export function themeTsSource(compiled: CompiledThemeFile, from = 'artubeplate.theme.json'): string {
  return [
    `// Written by \`artubeplate theme build\` from ${from}. Do not edit: change the theme file and build again.`,
    `import type { CompiledTheme } from '@artubeplate/core/theme';`,
    '',
    `const theme: CompiledTheme = ${JSON.stringify(compiled.theme, null, 2)};`,
    '',
    'export default theme;',
    '',
  ].join('\n');
}
