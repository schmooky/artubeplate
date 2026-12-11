// Baked localized text: the build step (silk.config.json → hashed files and `assets.silk`) and
// the run-time helper (`loadBakedText`: the locale's fallback chain, hashed URLs, no data: URL).
//
// The compiler is faked: a game folder gets a stand-in `@pixi-silk/compiler` package, so the
// plugin finds it the way it finds a game's own devDependency. The run-time half reads the
// storybook's real `.silk` bundles (compiled from Montserrat and Noto Sans Arabic).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, type Plugin } from 'vite';
import { silkBundleLoader } from 'pixi-silk/i18n/pixi';
import { artubeplate } from '../src/vite';
import { compileSilkText, contentHash, hashedName, resolveSilkText, silkInputs, writeSilkText, SilkTextError, type SilkCompiled, type SilkCompiler } from '../src/assets/silk-build';
import { loadBakedText, localeChain, type AssetsWithText, type BakedTextManifest } from '../src/assets';

const BAKED = join(__dirname, '../../../storybook/src/stories/fonts/baked');
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
const HASHED = (name: string, ext: string): RegExp => new RegExp(`^${name}-[0-9a-f]{10}\\.${ext}$`);

const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'artubeplate-silk-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

const write = (path: string, text: string): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

/** A stand-in `@pixi-silk/compiler` in the game's node_modules. It records every import. */
function fakeCompilerPackage(root: string): void {
  const pkg = join(root, 'node_modules/@pixi-silk/compiler');
  write(join(pkg, 'package.json'), JSON.stringify({ name: '@pixi-silk/compiler', version: '0.1.0', type: 'module', exports: { '.': './index.mjs' } }));
  write(
    join(pkg, 'index.mjs'),
    `import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
(globalThis.__fakeSilkCompilerLoads ??= []).push(import.meta.url);
const bytes = (s) => new TextEncoder().encode(s);
export async function loadProject({ config, strings, theme }) {
  const c = JSON.parse(readFileSync(config, 'utf8'));
  return { config: c, root: dirname(resolve(config)), theme: JSON.parse(readFileSync(theme, 'utf8')), catalog: { diagnostics: [], text: readFileSync(strings, 'utf8') } };
}
export function compileProject(p) {
  const locales = Object.keys(p.config.locales);
  return { bundles: new Map(locales.map((l) => [l, bytes(l + ':' + p.catalog.text)])), atlas: ['latin-0.webp'], dts: '// typed keys\\n', diagnostics: [] };
}
export async function encodeAtlasPages(atlas) { return new Map(atlas.map((f) => [f, bytes('page ' + f)])); }
export function formatDiagnostic(d) { return d.code + ': ' + d.message; }
`,
  );
}

const loads = (root: string): string[] => ((globalThis as { __fakeSilkCompilerLoads?: string[] }).__fakeSilkCompilerLoads ?? []).filter((u) => decodeURIComponent(u).includes(root));

/** A game folder: the fake compiler, and the three inputs unless `config` is false. */
function gameFolder(config = true): string {
  const root = tempDir();
  fakeCompilerPackage(root);
  write(join(root, 'package.json'), JSON.stringify({ name: 'game', private: true, type: 'module' }));
  if (config) {
    write(join(root, 'silk.config.json'), JSON.stringify({ sourceLocale: 'en', locales: { en: {}, ar: {} }, fonts: [{ file: 'fonts/Sans.ttf', family: 'Sans' }] }));
    write(join(root, 'strings.xlsx'), 'v1');
    write(join(root, 'theme.json'), JSON.stringify({ $silk: 2, base: { family: 'Sans' }, styles: {} }));
  }
  return root;
}

type Hook = (...args: unknown[]) => unknown;
const hook = (p: Plugin, name: keyof Plugin): Hook => {
  const h = p[name] as Hook | { handler: Hook };
  return typeof h === 'function' ? h : h.handler;
};
const quiet = { info() {}, warn() {}, error() {} };

/** Runs the plugin's build hooks on `root` without Vite and returns the manifest module's value. */
async function manifestOf(root: string, p: Plugin = artubeplate({ validate: false })): Promise<AssetsWithText> {
  hook(p, 'configResolved')({ root, publicDir: join(root, 'public'), command: 'build', logger: quiet, build: { outDir: 'dist' } });
  await hook(p, 'buildStart')();
  const code = (await hook(p, 'load')(hook(p, 'resolveId')('artubeplate:assets'))) as string;
  return JSON.parse(code.replace(/^export default /, '').replace(/;$/, '')) as AssetsWithText;
}

const compiled = (over: Partial<SilkCompiled> = {}): SilkCompiled => ({
  bundles: new Map([
    ['en', bytes('en v1')],
    ['ar', bytes('ar v1')],
  ]),
  pages: new Map([
    ['latin-0.webp', bytes('latin v1')],
    ['arabic-0.webp', bytes('arabic v1')],
  ]),
  dts: '// keys v1\n',
  defaultLocale: 'en',
  incomplete: [],
  theme: { $silk: 2 },
  warnings: [],
  ...over,
});

describe('baked text: the build step', () => {
  it('names a file by a hash of its bytes, kept before the extension', () => {
    expect(contentHash(bytes('a'))).toMatch(/^[0-9a-f]{10}$/);
    expect(contentHash(bytes('a'))).toBe(contentHash(bytes('a')));
    expect(contentHash(bytes('a'))).not.toBe(contentHash(bytes('b')));
    expect(hashedName('en.silk', bytes('a'))).toMatch(HASHED('en', 'silk'));
    expect(hashedName('atlas/latin-0.webp', bytes('a'))).toMatch(HASHED('atlas/latin-0', 'webp'));
  });

  it('reads silk.config.json, strings.xlsx and theme.json at the root, writes to public/assets/i18n', () => {
    const r = resolveSilkText('/game', '/game/public/assets');
    expect(r).toMatchObject({ config: '/game/silk.config.json', strings: '/game/strings.xlsx', theme: '/game/theme.json', outDir: '/game/public/assets/i18n', prefix: 'i18n', dts: '/game/src/silk-messages.d.ts', allowCsv: false });
    const moved = resolveSilkText('/game', '/game/public/assets', { config: 'text/silk.config.json', strings: 'sheets/all.xlsx', output: 'baked/', dts: false });
    expect(moved).toMatchObject({ strings: '/game/sheets/all.xlsx', theme: '/game/text/theme.json', outDir: '/game/public/assets/baked', prefix: 'baked', dts: null });
  });

  it('writes hashed bundles and pages and lists them in the manifest entry', () => {
    const root = tempDir();
    const r = resolveSilkText(root, join(root, 'public/assets'));
    const entry = writeSilkText(r, compiled({ incomplete: ['ar'] }));
    expect(entry.defaultLocale).toBe('en');
    expect(entry.incomplete).toEqual(['ar']);
    expect(entry.theme).toEqual({ $silk: 2 });
    expect(Object.keys(entry.locales)).toEqual(['ar', 'en']);
    expect(entry.locales.en).toMatch(/^i18n\/en-[0-9a-f]{10}\.silk$/);
    // a page is listed under the name the bundles give it
    expect(Object.keys(entry.pages)).toEqual(['atlas/arabic-0.webp', 'atlas/latin-0.webp']);
    expect(entry.pages['atlas/latin-0.webp']).toMatch(/^i18n\/atlas\/latin-0-[0-9a-f]{10}\.webp$/);
    for (const path of [...Object.values(entry.locales), ...Object.values(entry.pages)]) expect(existsSync(join(root, 'public/assets', path)), path).toBe(true);
    expect(readFileSync(join(root, 'public/assets', entry.locales.en!), 'utf8')).toBe('en v1');
    expect(readFileSync(join(root, 'src/silk-messages.d.ts'), 'utf8')).toBe('// keys v1\n');
  });

  it('a new compile gives a changed file a new name and removes the old one', () => {
    const root = tempDir();
    const r = resolveSilkText(root, join(root, 'public/assets'));
    const before = writeSilkText(r, compiled());
    write(join(r.outDir, 'notes.txt'), 'not ours');
    const after = writeSilkText(r, compiled({ bundles: new Map([['en', bytes('en v2')], ['ar', bytes('ar v1')]]) }));
    expect(after.locales.en).not.toBe(before.locales.en);
    expect(after.locales.ar).toBe(before.locales.ar);
    expect(after.pages).toEqual(before.pages);
    expect(existsSync(join(root, 'public/assets', before.locales.en!))).toBe(false);
    expect(readdirSync(r.outDir).sort()).toEqual(['atlas', 'notes.txt', after.locales.ar!.slice(5), after.locales.en!.slice(5)].sort());
  });

  it('stops on a lint error with every error listed, and finds locales with missing keys', async () => {
    const root = gameFolder();
    const r = resolveSilkText(root, join(root, 'public/assets'));
    const project = { config: { sourceLocale: 'en' }, theme: {}, catalog: { diagnostics: [] as { severity: string; code: string; message: string; locale?: string }[] } };
    const compiler: SilkCompiler = {
      loadProject: async () => project,
      compileProject: () => ({ bundles: new Map([['en', bytes('en')]]), atlas: null, dts: '', diagnostics: [] }),
      encodeAtlasPages: async () => new Map(),
      formatDiagnostic: (d) => `${d.code}: ${d.message}`,
    };
    project.catalog.diagnostics = [
      { severity: 'warning', code: 'missing-translation', message: 'no ar text', locale: 'ar' },
      { severity: 'warning', code: 'missing-translation', message: 'no ar text', locale: 'ar' },
    ];
    const ok = await compileSilkText(r, compiler);
    expect(ok.incomplete).toEqual(['ar']);
    // once, though the compiler reports it twice
    expect(ok.warnings).toEqual(['missing-translation: no ar text']);
    project.catalog.diagnostics.push({ severity: 'error', code: 'undeclared-slot', message: '{x} is not declared' });
    const failed = await compileSilkText(r, compiler).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(SilkTextError);
    expect((failed as SilkTextError).message).toContain('undeclared-slot: {x} is not declared');
    rmSync(r.strings);
    await expect(compileSilkText(r, compiler)).rejects.toThrow(/needs its strings/);
  });

  it('watches the config, the strings, the theme and the fonts the config lists', () => {
    const root = gameFolder();
    expect(silkInputs(resolveSilkText(root, join(root, 'public/assets')))).toEqual(['silk.config.json', 'strings.xlsx', 'theme.json', 'fonts/Sans.ttf'].map((f) => join(root, f)));
  });
});

describe('baked text: the Vite plugin', () => {
  it('without silk.config.json: no step, the compiler is never imported, the manifest is unchanged', async () => {
    const root = gameFolder(false);
    const p = artubeplate({ validate: false });
    const config = hook(p, 'config')({ root }, { command: 'serve', mode: 'development' }) as { optimizeDeps: { include: string[] } };
    expect(config.optimizeDeps.include).not.toContain('pixi-silk/i18n/pixi');
    expect(await manifestOf(root, p)).toEqual({ bundles: [] });
    expect(loads(root)).toEqual([]);
    expect(existsSync(join(root, 'public/assets/i18n'))).toBe(false);
  });

  it('with silk.config.json: compiles through the game\'s compiler and adds `silk` beside `bundles`', async () => {
    const root = gameFolder();
    const m = await manifestOf(root);
    expect(loads(root)).toHaveLength(1);
    expect(m.bundles).toEqual([]);
    expect(m.silk?.defaultLocale).toBe('en');
    expect(m.silk?.locales.en).toMatch(/^i18n\/en-[0-9a-f]{10}\.silk$/);
    expect(readFileSync(join(root, 'public/assets', m.silk!.locales.ar!), 'utf8')).toBe('ar:v1');
    expect(readFileSync(join(root, 'src/silk-messages.d.ts'), 'utf8')).toBe('// typed keys\n');
  });

  it('`silk: false` turns the step off', async () => {
    const root = gameFolder();
    expect(await manifestOf(root, artubeplate({ validate: false, silk: false }))).toEqual({ bundles: [] });
    expect(loads(root)).toEqual([]);
  });

  it('a build ships the hashed files from public/ and the manifest in the JS, with no data: URL', async () => {
    const root = gameFolder();
    write(join(root, 'main.js'), "import assets from 'artubeplate:assets';\nconsole.log(assets);\n");
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [artubeplate({ validate: false })],
      build: { outDir: join(root, 'dist'), minify: false, rollupOptions: { input: join(root, 'main.js') } },
    });
    const shipped = readdirSync(join(root, 'dist/assets/i18n'));
    expect(shipped.filter((f) => f.endsWith('.silk')).sort()).toEqual([expect.stringMatching(HASHED('ar', 'silk')), expect.stringMatching(HASHED('en', 'silk'))]);
    expect(readdirSync(join(root, 'dist/assets/i18n/atlas'))).toEqual([expect.stringMatching(HASHED('latin-0', 'webp'))]);
    const js = readdirSync(join(root, 'dist/assets')).filter((f) => f.endsWith('.js'));
    const code = js.map((f) => readFileSync(join(root, 'dist/assets', f), 'utf8')).join('\n');
    // the bundles are a few bytes, well under Vite's 4 KB inline limit, and still plain paths
    for (const f of shipped.filter((x) => x.endsWith('.silk'))) expect(code).toContain(`i18n/${f}`);
    expect(code).not.toContain('data:');
  }, 120_000);
});

/** A Silk without a GPU: it keeps the bundles in use and loads their pages as the real one does. */
class FakeSilk {
  bundles = new Map<string, { id: string; url: string; pages(): { file: string }[] }>();
  released: string[] = [];
  prepared: unknown[] = [];
  async addBundle(bundle: { id: string; url: string; pages(): { file: string }[] }, loadPage: (url: string, page: { file: string }) => Promise<unknown>): Promise<void> {
    for (const page of bundle.pages()) await loadPage(bundle.url.replace(/[^/]*$/, page.file), page);
    this.bundles.set(bundle.id, bundle);
  }
  releaseBundle(bundle: { id: string }): void {
    this.bundles.delete(bundle.id);
    this.released.push(bundle.id);
  }
  createTheme(data: unknown): { data: unknown } {
    return { data };
  }
  async prepare(options: unknown): Promise<object> {
    this.prepared.push(options);
    return {};
  }
}

describe('baked text: loadBakedText', () => {
  let manifest: AssetsWithText;
  let fetched: string[];
  let root: string;

  beforeEach(() => {
    root = tempDir();
    const r = resolveSilkText(root, join(root, 'public/assets'));
    const file = (f: string): Uint8Array => new Uint8Array(readFileSync(join(BAKED, f)));
    const entry: BakedTextManifest = writeSilkText(r, {
      ...compiled(),
      bundles: new Map([['en', file('en.silk')], ['ar', file('ar.silk')]]),
      pages: new Map([['latin-0.webp', file('atlas/latin-0.webp')], ['arabic-0.webp', file('atlas/arabic-0.webp')]]),
      theme: JSON.parse(readFileSync(join(BAKED, 'theme.json'), 'utf8')),
    });
    manifest = { bundles: [], silk: entry };
    fetched = [];
    // the page's origin is the game folder: `assets/...` is `public/assets/...`
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      const path = join(root, 'public', url);
      return existsSync(path) ? new Response(readFileSync(path)) : new Response('missing', { status: 404 });
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1 }));
  });

  it('picks the best locale of the chain: the code, its language, then the default locale', () => {
    expect(localeChain('ar-EG', ['en', 'ar'], 'en')).toEqual(['ar', 'en']);
    expect(localeChain('zh-Hant-TW', ['en', 'zh', 'zh-Hant'], 'en')).toEqual(['zh-Hant', 'zh', 'en']);
    expect(localeChain('PT_br', ['pt-BR', 'pt', 'en'], 'en')).toEqual(['pt-BR', 'pt', 'en']);
    expect(localeChain('fr', ['en', 'ar'], 'en')).toEqual(['en']);
    expect(localeChain(undefined, ['en', 'ar'], 'en')).toEqual(['en']);
    expect(localeChain('en', ['en'], 'en')).toEqual(['en']);
    expect(localeChain('fr', ['de'], 'en')).toEqual([]);
  });

  it('loads one bundle and its pages by their hashed URLs', async () => {
    const silk = new FakeSilk();
    const text = await loadBakedText(manifest, { locale: 'ar-EG', silk: silk as never });
    expect(text.locale).toBe('ar');
    expect(text.chain).toEqual(['ar', 'en']);
    expect(text.rtl).toBe(true);
    expect(text.fallbackLocale).toBeUndefined();
    expect(text.bundle.id).toBe('ar');
    expect([...silk.bundles.keys()]).toEqual(['ar']);
    expect(fetched).toEqual([`assets/${manifest.silk!.locales.ar}`, `assets/${manifest.silk!.pages['atlas/arabic-0.webp']}`, `assets/${manifest.silk!.pages['atlas/latin-0.webp']}`]);
    expect(text.theme).toEqual({ data: manifest.silk!.theme });
  });

  it('never fetches a data: URL, and the bundle URL is one the .silk loader recognises', async () => {
    await loadBakedText(manifest, { locale: 'en', silk: new FakeSilk() as never });
    expect(fetched.length).toBeGreaterThan(0);
    for (const url of fetched) expect(url).not.toMatch(/^data:/);
    expect(silkBundleLoader.test(fetched[0]!)).toBe(true);
    // the storybook's en.silk is 4.2 KB, ar.silk 5.8 KB: a smaller bundle is the case that broke with ?url
    expect(readFileSync(join(root, 'public', fetched[0]!)).byteLength).toBeLessThan(8192);
  });

  it('takes the HUD\'s locale signal, and the URL\'s ?lng= by default', async () => {
    expect((await loadBakedText(manifest, { locale: { get: () => 'ar' }, silk: new FakeSilk() as never })).locale).toBe('ar');
    expect((await loadBakedText(manifest, { locale: { get: () => 'fr' }, silk: new FakeSilk() as never })).locale).toBe('en');
    vi.stubGlobal('window', { location: { search: '?sessionId=s&lng=ar-SA' } });
    expect((await loadBakedText(manifest, { silk: new FakeSilk() as never })).locale).toBe('ar');
    vi.stubGlobal('window', { location: { search: '' } });
    expect((await loadBakedText(manifest, { silk: new FakeSilk() as never })).locale).toBe('en');
  });

  it('loads the default locale as well when the build found keys missing in the chosen one', async () => {
    const silk = new FakeSilk();
    const text = await loadBakedText({ ...manifest, silk: { ...manifest.silk!, incomplete: ['ar'] } }, { locale: 'ar', silk: silk as never });
    expect(text.fallbackLocale).toBe('en');
    expect([...silk.bundles.keys()].sort()).toEqual(['ar', 'en']);
    await text.prepare({ messages: { title: { key: 'bonus.title' } } });
    expect(silk.prepared[0]).toMatchObject({ locale: 'ar', fallbackLocale: 'en', theme: { data: manifest.silk!.theme }, messages: { title: { key: 'bonus.title' } } });
    text.release();
    expect(silk.released.sort()).toEqual(['ar', 'en']);
    // `fallback: false` keeps it to one download
    expect((await loadBakedText({ ...manifest, silk: { ...manifest.silk!, incomplete: ['ar'] } }, { locale: 'ar', silk: new FakeSilk() as never, fallback: false })).fallbackLocale).toBeUndefined();
  });

  it('reuses a bundle the Silk already has, and releases only what it added', async () => {
    const silk = new FakeSilk();
    const first = await loadBakedText(manifest, { locale: 'en', silk: silk as never });
    const count = fetched.length;
    const again = await loadBakedText(manifest, { locale: 'en', silk: silk as never });
    expect(fetched.length).toBe(count);
    expect(again.bundle).toBe(first.bundle);
    again.release();
    expect(silk.released).toEqual([]);
  });

  it('says what is wrong: no baked text in the manifest, a page the manifest lacks', async () => {
    await expect(loadBakedText({ bundles: [] }, { silk: new FakeSilk() as never })).rejects.toThrow(/no baked text.*silk\.config\.json/);
    const pages = { ...manifest.silk!.pages };
    delete pages['atlas/latin-0.webp'];
    await expect(loadBakedText({ ...manifest, silk: { ...manifest.silk!, pages } }, { locale: 'en', silk: new FakeSilk() as never })).rejects.toThrow(/atlas\/latin-0\.webp/);
  });
});
