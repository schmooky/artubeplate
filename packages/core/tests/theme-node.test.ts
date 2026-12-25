// The theme file on disk: reading font files without a font library, probing a font package,
// the module the Vite plugin serves, the baked text step, and the CLI.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { build, type Plugin } from 'vite';
import { artubeplate, silkThemeFromKit, studioSplash, THEME_MODULE } from '../src/vite';
import { compileTheme } from '../src/theme';
import { readFontFile } from '../src/theme/font-file';
import { compileThemeFile, fontPackageFaces, themeModuleSource, themeTsSource } from '../src/theme/node';

// A real font to read: the showcase game's, from its node_modules.
const GAME = join(__dirname, '../../create-artubeplate/template');
const FONT_PACKAGE = join(GAME, 'node_modules/@fontsource-variable/stack-sans-notch');
const LATIN = join(FONT_PACKAGE, 'files/stack-sans-notch-latin-wght-normal.woff2');
const haveFont = existsSync(LATIN);

const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'artubeplate-theme-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const write = (path: string, text: string | Uint8Array): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

/** A game folder with a theme file, and the real font as `fonts/Brand.woff2` when asked. */
function gameFolder(theme: object | string, font = false): string {
  const root = tempDir();
  write(join(root, 'package.json'), JSON.stringify({ name: 'game', private: true, type: 'module' }));
  write(join(root, 'artubeplate.theme.json'), typeof theme === 'string' ? theme : JSON.stringify(theme));
  if (font) write(join(root, 'fonts/Brand.woff2'), readFileSync(LATIN));
  return root;
}

type Hook = (...args: unknown[]) => unknown;
const hook = (p: Plugin, name: keyof Plugin): Hook => {
  const h = p[name] as Hook | { handler: Hook };
  return typeof h === 'function' ? h : h.handler;
};
const logger = (): { lines: string[]; info(m: string): void; warn(m: string): void; error(m: string): void } => {
  const lines: string[] = [];
  return { lines, info: () => {}, warn: (m) => void lines.push(`warn ${m.trim()}`), error: (m) => void lines.push(`error ${m.trim()}`) };
};
const resolved = (root: string, log = logger(), command = 'build'): object => ({ root, publicDir: join(root, 'public'), command, logger: log, build: { outDir: 'dist' } });
const loadTheme = async (p: Plugin): Promise<string> => (await hook(p, 'load').call({ addWatchFile() {} }, hook(p, 'resolveId')(THEME_MODULE))) as string;

describe.skipIf(!haveFont)('reading a font file', () => {
  it('a .woff2: the characters it holds and the weights of its axis', () => {
    const info = readFontFile(readFileSync(LATIN))!;
    expect(info.weights).toEqual([200, 700]);
    for (const ch of 'Aa09&§¶#*!×€') expect(info.has(ch.codePointAt(0)!), ch).toBe(true);
    for (const ch of 'Яł₽中') expect(info.has(ch.codePointAt(0)!), ch).toBe(false);
  });

  it('the Latin Extended file holds what the Latin one lacks', () => {
    const info = readFontFile(readFileSync(join(FONT_PACKAGE, 'files/stack-sans-notch-latin-ext-wght-normal.woff2')))!;
    expect(info.has('ł'.codePointAt(0)!)).toBe(true);
    expect(info.has('Я'.codePointAt(0)!)).toBe(false);
  });

  it('is null for what is not a font, and never throws', () => {
    expect(readFontFile(new TextEncoder().encode('not a font'))).toBeNull();
    expect(readFontFile(new Uint8Array(200))).toBeNull();
    expect(readFontFile(readFileSync(LATIN).subarray(0, 300))).toBeNull();
  });

  it('reads a font package`s CSS: one entry per @font-face rule', () => {
    const faces = fontPackageFaces(join(FONT_PACKAGE, 'index.css'));
    expect(faces.map((f) => [f.family, f.weights, f.exists])).toEqual([
      ['Stack Sans Notch Variable', [200, 700], true],
      ['Stack Sans Notch Variable', [200, 700], true],
    ]);
    expect(faces.some((f) => f.has?.('ł'.codePointAt(0)!))).toBe(true);
  });
});

describe('compileThemeFile', () => {
  it('a file that is not JSON is one error and the empty theme', () => {
    const root = gameFolder('{ "color": ');
    const r = compileThemeFile(join(root, 'artubeplate.theme.json'));
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatchObject({ severity: 'error', code: 'value' });
    expect(r.theme).toEqual(compileTheme({}).theme);
  });

  it('a font file that is not there, and a package that is not installed, are errors', () => {
    const root = gameFolder({ font: { family: 'Brand', files: [{ path: 'fonts/Nope.woff2' }], package: '@fontsource/nope' } });
    const r = compileThemeFile(join(root, 'artubeplate.theme.json'));
    expect(r.issues.map((i) => `${i.severity} ${i.code} ${i.path}`)).toEqual(['error font-file font.files[0].path', 'error font-package font.package']);
    expect(r.faces).toEqual([]);
    expect(r.fontImport).toBeNull();
  });

  it.skipIf(!haveFont)('checks weights and glyphs against the real file', () => {
    const root = gameFolder({ font: { family: 'Brand', files: [{ path: 'fonts/Brand.woff2', weight: '200 700' }], weights: { body: 400, display: 900 }, glyphs: '§Я' } }, true);
    const r = compileThemeFile(join(root, 'artubeplate.theme.json'));
    expect(r.issues.map((i) => `${i.code} ${i.path}: ${i.message}`)).toEqual([
      'font-weight font.weights.display: the font has no weight 900 (it has 200 to 700): the browser draws the nearest one',
      'glyph font.glyphs: the font files do not hold Я (U+042F): they are drawn in the fallback font',
    ]);
    expect(r.faces).toEqual([{ file: join(root, 'fonts/Brand.woff2'), family: 'Brand', format: 'woff2', weight: '200 700', style: 'normal' }]);
    expect(r.inputs).toEqual([join(root, 'artubeplate.theme.json'), join(root, 'fonts/Brand.woff2')]);
  });
});

describe('the module `artubeplate:theme`', () => {
  it('without a theme file it is the empty theme, and says nothing', async () => {
    const root = tempDir();
    const log = logger();
    const p = artubeplate({ validate: false });
    hook(p, 'configResolved')(resolved(root, log));
    await hook(p, 'buildStart')();
    expect(await loadTheme(p)).toBe(`export default ${JSON.stringify(compileTheme({}).theme)};`);
    expect(log.lines).toEqual([]);
  });

  it('with a theme file it is the compiled object, and the warnings are logged once', async () => {
    const root = gameFolder({ color: { accent: '#dcfa43', onAccent: '#2e3b00', nope: 1 }, shape: { radius: 0 } });
    const log = logger();
    const p = artubeplate({ validate: false });
    hook(p, 'configResolved')(resolved(root, log));
    await hook(p, 'buildStart')();
    const code = await loadTheme(p);
    const theme = JSON.parse(code.trim().replace(/^export default /, '').replace(/;$/, '')) as ReturnType<typeof compileTheme>['theme'];
    expect(theme.bar).toEqual({ color: { accent: '#dcfa43', accentText: '#2e3b00' }, radius: { pill: 0, card: 0 } });
    expect(log.lines).toEqual(['warn [artubeplate] artubeplate.theme.json: warn  unknown-key color.nope: unknown key: nothing reads it (known: ground, surface, line, text, muted, accent, onAccent, feature, onFeature, danger)']);
  });

  it('a theme file with an error fails the build, and `theme: false` turns the step off', async () => {
    const root = gameFolder({ color: { accent: 'lime' } });
    const p = artubeplate({ validate: false });
    hook(p, 'configResolved')(resolved(root));
    await expect(hook(p, 'buildStart')()).rejects.toThrow(/artubeplate\.theme\.json has 1 error\(s\)\n\s+error value color\.accent/);
    const off = artubeplate({ validate: false, theme: false });
    hook(off, 'configResolved')(resolved(root));
    await hook(off, 'buildStart')();
    expect(await loadTheme(off)).toBe(`export default ${JSON.stringify(compileTheme({}).theme)};`);
  });

  it('another file name is an option', async () => {
    const root = tempDir();
    write(join(root, 'look/studio.json'), JSON.stringify({ shape: { radius: 4 } }));
    const p = artubeplate({ validate: false, theme: 'look/studio.json' });
    hook(p, 'configResolved')(resolved(root));
    expect(await loadTheme(p)).toContain('"radius":{"pill":4,"card":4}');
  });

  it('imports a font package`s CSS and each font file, and writes one @font-face rule per file', () => {
    const source = themeModuleSource({
      ...compileTheme({ font: { family: 'Brand Sans' } }),
      file: '/game/artubeplate.theme.json',
      inputs: [],
      fontImport: '@fontsource/brand',
      faces: [{ file: '/game/fonts/Brand.woff2', family: 'Brand Sans', format: 'woff2', weight: '200 700', style: 'normal' }],
    });
    expect(source).toContain('import "@fontsource/brand";');
    expect(source).toContain('import font0 from "/game/fonts/Brand.woff2?url";');
    // run it against a stand-in document: the rule it writes
    const added: { id: string; textContent: string }[] = [];
    const document = { getElementById: () => null, createElement: () => ({ id: '', textContent: '' }), head: { append: (s: { id: string; textContent: string }) => void added.push(s) } };
    const body = source.replace(/^import "@fontsource\/brand";\n/, '').replace(/^import font0 from .*\n/, '').replace(/export default [^\n]*\n$/, '');
    new Function('document', 'font0', body)(document, '/assets/Brand-abc123.woff2');
    expect(added).toEqual([{ id: 'artubeplate-theme-fonts', textContent: '@font-face{font-family:"Brand Sans";src:url("/assets/Brand-abc123.woff2") format("woff2");font-weight:200 700;font-style:normal;font-display:swap}' }]);
  });

  it.skipIf(!haveFont)('a build ships the font file under a hashed name, with its rule and the compiled object in the JS', async () => {
    const root = gameFolder({ color: { accent: '#dcfa43' }, font: { family: 'Brand', files: [{ path: 'fonts/Brand.woff2', weight: '200 700' }] } }, true);
    write(join(root, 'main.js'), "import theme from 'artubeplate:theme';\nconsole.log(theme);\n");
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [artubeplate({ validate: false })],
      build: { outDir: join(root, 'dist'), minify: false, rollupOptions: { input: join(root, 'main.js') } },
    });
    const files = readdirSync(join(root, 'dist/assets'));
    const font = files.find((f) => f.endsWith('.woff2'));
    expect(font).toMatch(/^Brand-[\w-]{8,}\.woff2$/);
    expect(readFileSync(join(root, 'dist/assets', font!)).equals(readFileSync(LATIN))).toBe(true);
    const code = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(root, 'dist/assets', f), 'utf8')).join('\n');
    expect(code).toContain(font!);
    expect(code).toContain('@font-face{font-family:');
    expect(code).toContain('"400 1em Brand"');
    // the compiler stays at build time: only its result is in the bundle
    expect(code).not.toContain('is not a colour');
  }, 120_000);
});

describe('the studio splash in index.html', () => {
  it('wears the theme under its own look', () => {
    const root = gameFolder({ color: { ground: '#101010', accent: '#dcfa43' }, shape: { radius: 4 } });
    const p = studioSplash({ title: 'Game', accent: '#ffffff' });
    hook(p, 'configResolved')({ root });
    const html = (p.transformIndexHtml as { handler: (html: string) => string }).handler('<html><head></head><body></body></html>');
    expect(html).toContain('--ap-splash-color: #101010');
    expect(html).toContain('--ap-splash-accent: #ffffff');
    expect(html).toContain('--ap-splash-bar-r: 4px');
  });
});

describe('the baked text step', () => {
  /** A stand-in `@pixi-silk/compiler`: its bundle is the theme it was given. */
  function fakeCompiler(root: string): void {
    const pkg = join(root, 'node_modules/@pixi-silk/compiler');
    write(join(pkg, 'package.json'), JSON.stringify({ name: '@pixi-silk/compiler', version: '0.1.0', type: 'module', exports: { '.': './index.mjs' } }));
    write(
      join(pkg, 'index.mjs'),
      `import { readFileSync } from 'node:fs';
export async function loadProject({ config, theme }) { return { config: JSON.parse(readFileSync(config, 'utf8')), theme: JSON.parse(readFileSync(theme, 'utf8')), catalog: { diagnostics: [] } }; }
export function compileProject(p) { return { bundles: new Map([['en', new TextEncoder().encode(JSON.stringify(p.theme))]]), atlas: [], dts: '', diagnostics: [] }; }
export async function encodeAtlasPages() { return new Map(); }
`,
    );
    write(join(root, 'silk.config.json'), JSON.stringify({ sourceLocale: 'en', locales: { en: {} } }));
    write(join(root, 'strings.xlsx'), 'v1');
  }
  const bakedTheme = async (root: string): Promise<unknown> => {
    const p = artubeplate({ validate: false, silk: { dts: false } });
    hook(p, 'configResolved')(resolved(root));
    await hook(p, 'buildStart')();
    const assets = JSON.parse(((await hook(p, 'load')(hook(p, 'resolveId')('artubeplate:assets'))) as string).replace(/^export default /, '').replace(/;$/, '')) as { silk: { theme: unknown } };
    return assets.silk.theme;
  };

  it('wears the studio theme when the game has no theme.json', async () => {
    const root = gameFolder({ color: { text: '#f3f6e8', accent: '#dcfa43' }, font: { family: 'Brand', weights: { display: 800 } } });
    fakeCompiler(root);
    expect(await bakedTheme(root)).toEqual({ $silk: 2, base: { family: 'Brand', weight: 800, fill: '#f3f6e8' }, styles: { accent: { fill: '#dcfa43' } } });
    expect(JSON.parse(readFileSync(silkThemeFromKit(root), 'utf8'))).toMatchObject({ $silk: 2, base: { family: 'Brand' } });
  });

  it('the game`s own theme.json wins', async () => {
    const root = gameFolder({ color: { text: '#f3f6e8' }, font: { family: 'Brand' } });
    fakeCompiler(root);
    write(join(root, 'theme.json'), JSON.stringify({ $silk: 2, base: { family: 'Mine' }, styles: {} }));
    expect(await bakedTheme(root)).toEqual({ $silk: 2, base: { family: 'Mine' }, styles: {} });
    expect(existsSync(silkThemeFromKit(root))).toBe(false);
  });
});

describe('the module `artubeplate theme build` writes', () => {
  it('is the compiled object, typed', () => {
    const compiled = { ...compileTheme({ shape: { radius: 4 } }), file: '/game/artubeplate.theme.json', inputs: [], fontImport: null, faces: [] };
    const source = themeTsSource(compiled);
    expect(source).toContain("import type { CompiledTheme } from '@artubeplate/core/theme';");
    expect(source).toContain('const theme: CompiledTheme = {');
    expect(source).toContain('export default theme;');
    const object = JSON.parse(source.slice(source.indexOf('= {') + 2, source.lastIndexOf('};') + 1)) as unknown;
    expect(object).toEqual(compiled.theme);
  });
});

// The CLI runs from the built package: skipped when nothing is built.
const CLI = join(__dirname, '../dist/cli.js');
describe.skipIf(!existsSync(CLI) || !readFileSync(CLI, 'utf8').includes('theme'))('artubeplate theme (the built CLI)', () => {
  const run = (args: string[], cwd: string): { status: number | null; out: string } => {
    const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };

  it('check prints the issues: 0 with warnings alone, 1 on an error', () => {
    const ok = gameFolder({ color: { accent: '#dcfa43', nope: 1 } });
    const fine = run(['theme', 'check'], ok);
    expect(fine.status).toBe(0);
    expect(fine.out).toContain('unknown-key color.nope');
    expect(fine.out).toContain('artubeplate.theme.json: 0 error(s), 1 warning(s)');
    const bad = run(['theme', 'check', 'artubeplate.theme.json'], gameFolder({ color: { accent: 'lime' } }));
    expect(bad.status).toBe(1);
    expect(bad.out).toContain('value color.accent');
    expect(run(['theme', 'check', 'missing.json'], ok).status).toBe(2);
    const json = JSON.parse(execFileSync(process.execPath, [CLI, 'theme', 'check', '--json'], { cwd: ok, encoding: 'utf8' })) as { issues: unknown[] };
    expect(json.issues).toHaveLength(1);
  });

  it('build writes the module, and nothing on an error', () => {
    const root = gameFolder({ shape: { radius: 4 } });
    expect(run(['theme', 'build', '--out', 'src/theme.gen.ts'], root).status).toBe(0);
    expect(readFileSync(join(root, 'src/theme.gen.ts'), 'utf8')).toContain('"pill": 4');
    const bad = gameFolder({ shape: { radius: -4 } });
    expect(run(['theme', 'build', '--out', 'src/theme.gen.ts'], bad).status).toBe(1);
    expect(existsSync(join(bad, 'src/theme.gen.ts'))).toBe(false);
    expect(run(['theme', 'build'], root).status).toBe(2);
  });
});
