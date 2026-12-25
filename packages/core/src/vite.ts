// @artubeplate/core/vite: the dev-server half of the local mock RGS.
//
// The game's math lives in `math/`, OUTSIDE `public/`, so it never ships in the client bundle
// (the RGS serves outcomes in production; the math is uploaded to Artube Hub separately). In
// `vite dev` this plugin serves that folder at `/__artubeplate/math/` for the in-process mock, and
// validates it on start so a broken set is loud before anyone presses spin.
//
// `artubeplate({ demoBuild: true })` also copies it into the build, for a standalone demo deploy
// that runs on the mock (never do this for the build you hand to Artube). The plugin also tells the
// core whether the mock may run at all (`__ARTUBEPLATE_MOCK__`): yes in dev and in a demo build, no
// in a plain build, where a deployed game without a session in its URL says so instead of looking for
// math that is not there.
//
// With `ARTUBE_HOST=https://<host of an Artube launch URL>` the dev server also proxies `/api/rgs`
// (HTTP + WebSocket) to that environment, so a REAL session plays from localhost with no deploy:
// open `http://localhost:8080/?sessionId=…&gameId=…` (both from the launch URL; Artube Hub's
// Play on Localhost opens exactly that, so games serve dev on 8080).
//
// With a `raw-assets/` folder the plugin also runs the ASSET PIPELINE (./assets/pipeline):
// AssetPack packs spritesheets, makes @0.5x and webp copies, encodes audio to webm (Opus) + mp3,
// and gives every file a content hash, into `public/assets/`. In `vite dev` it watches the folder
// and reloads the page on every change; `vite build` runs it once first. The game imports the
// manifest as the virtual module `artubeplate:assets`.
//
// With a `silk.config.json` the plugin also compiles the BAKED LOCALIZED TEXT (./assets/silk-build)
// with `@pixi-silk/compiler`: `.silk` bundles and atlas pages with hashed names into
// `public/assets/i18n/`, listed in the same manifest as `assets.silk`. In `vite dev` it compiles on
// start and again when the config, the strings, the theme or a font changes.
//
// With an `artubeplate.theme.json` the plugin compiles the STUDIO THEME (./theme): the module
// `artubeplate:theme` is the compiled object for `createArtubeGame({ theme })`, and importing it
// also brings the theme's fonts (the font package's CSS, or the theme's own files with hashed
// names and an `@font-face` rule each). The file's issues are logged, and an error fails a build.
// In `vite dev` a save compiles again and reloads the page. docs/THEME.md

import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, normalize, sep } from 'node:path';
import type { Plugin, ProxyOptions, ResolvedConfig } from 'vite';
import { validateDir } from './node/index';
import { ASSETS_MODULE, EMPTY_MANIFEST, buildAssets, resolveAssets, watchAssets, type AssetsOptions, type ResolvedAssets } from './assets/pipeline';
import { buildSilkText, resolveSilkText, silkInputs, silkOutLabel, type ResolvedSilkText, type SilkTextOptions } from './assets/silk-build';
import type { BakedTextManifest } from './assets/silk';

import { SPLASH_CSS, SPLASH_STYLE_ID, splashHtml, type StudioSplashLook } from './game/splash-markup';
import { THEME_FILE, compileTheme, formatThemeIssues } from './theme/compile';
import { compileThemeFile, themeModuleSource, type CompiledThemeFile } from './theme/node';
import { layOver } from './theme/apply';

export type { AssetsOptions } from './assets/pipeline';
export type { SilkTextOptions } from './assets/silk-build';
export type { StudioSplashLook } from './game/splash-markup';

/**
 * Whether a build carries the test bridge: a dev server, a build made for tests (`--mode test`,
 * `ARTUBEPLATE_TEST=1`), and nothing else. A build for Artube, or a demo deploy, never does.
 */
export function testBridge(option: boolean | undefined, env: { command: string; mode: string }): boolean {
  if (option === false) return false;
  return env.command === 'serve' || env.mode === 'test' || process.env.ARTUBEPLATE_TEST === '1';
}

export interface ArtubeplatePluginOptions {
  /** The math folder (default: `$ARTUBEPLATE_MATH`, else `math`, relative to the Vite root). */
  mathDir?: string;
  /** URL prefix it is served under (default `/__artubeplate/math/`). */
  base?: string;
  /** Validate the set when the dev server starts (default true). */
  validate?: boolean;
  /** Copy the math into the build output too (a mock-only demo deploy). Default false. */
  demoBuild?: boolean;
  /**
   * The test bridge (`window.__ARTUBEPLATE__`, the round timeline: docs/TESTING.md). Default: on in
   * `vite dev`, in `vite build --mode test` and with `ARTUBEPLATE_TEST=1`; never in any other build.
   * `false` leaves it out of those too.
   */
  testing?: boolean;
  /**
   * Proxy `/api/rgs` (the RGS hub, HTTP + WebSocket) to this Artube environment in `vite dev`:
   * the host of a launch URL the Artube team gave you. Default: `$ARTUBE_HOST`. Dev server only.
   */
  rgsHost?: string;
  /**
   * The asset pipeline (AssetPack): `raw-assets/` → `public/assets/`, with the manifest as the
   * module `artubeplate:assets`. On whenever the folder exists; `false` turns it off. Needs the
   * `@assetpack/core` package.
   */
  assets?: AssetsOptions | false;
  /**
   * Baked localized text (`@pixi-silk/compiler`): `silk.config.json`, the strings and the theme →
   * hashed `.silk` bundles and atlas pages in `public/assets/i18n/`, listed as `assets.silk` in
   * `artubeplate:assets`. On whenever the config file exists; `false` turns it off.
   */
  silk?: SilkTextOptions | false;
  /**
   * The studio theme file, relative to the Vite root. Default `artubeplate.theme.json`. It
   * compiles into the module `artubeplate:theme`. Without the file that module is the empty
   * theme, which changes nothing. `false` turns the step off.
   */
  theme?: string | false;
}

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

/** Serve files of `dir` under `prefix` (dev only). */
function serveFolder(prefix: string, dir: string, fallbackType = 'application/octet-stream') {
  return (req: { url?: string }, res: { statusCode: number; setHeader(k: string, v: string): void; end(b?: string): void }, next: () => void): void => {
    const url = (req.url ?? '').split('?')[0]!;
    if (!url.startsWith(prefix)) return next();
    const rel = decodeURIComponent(url.slice(prefix.length));
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      res.end(`artubeplate: ${rel} is not in ${dir}`);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', CONTENT_TYPES[extname(file).toLowerCase()] ?? fallbackType);
    createReadStream(file).pipe(res as never);
  };
}

/** The dev-server proxy that sends `/api/rgs` to a real Artube environment. */
export function rgsProxy(host: string): Record<string, ProxyOptions> {
  const target = new URL(/^https?:\/\//.test(host) ? host : `https://${host}`).origin;
  return {
    '/api/rgs': {
      target,
      changeOrigin: true,
      secure: true,
      ws: true,
      // The hub sees its own origin, as it would for the game served from the Artube CDN.
      headers: { origin: target },
      rewriteWsOrigin: true,
      // Any affinity cookie the environment sets must come back through localhost.
      cookieDomainRewrite: '',
    },
  };
}

export const MATH_URL = '/__artubeplate/math/';

/** The module a game imports the compiled studio theme from. */
export const THEME_MODULE = 'artubeplate:theme';

/** Where the baked text step finds the theme's text styles when the game has no `theme.json` of its own. */
export const silkThemeFromKit = (root: string): string => join(root, 'node_modules', '.artubeplate', 'silk-theme.json');

export function artubeplate(opts: ArtubeplatePluginOptions = {}): Plugin {
  const base = opts.base ?? MATH_URL;
  let config: ResolvedConfig;
  let dir = '';
  const rgsHost = opts.rgsHost ?? process.env.ARTUBE_HOST;
  const assetOpts = opts.assets === false ? null : (opts.assets ?? {});
  let assets: ResolvedAssets | null = null;
  let manifest: unknown = EMPTY_MANIFEST;
  let manifestReady: Promise<unknown> = Promise.resolve(EMPTY_MANIFEST);
  let stopWatch: (() => Promise<void>) | null = null;
  const silkOpts = opts.silk === false ? null : (opts.silk ?? {});
  // null without a silk.config.json: no step, and the compiler is never imported
  let silk: ResolvedSilkText | null = null;
  let silkReady: Promise<BakedTextManifest | null> = Promise.resolve(null);
  const RESOLVED = `\0${ASSETS_MODULE}`;
  const RESOLVED_THEME = `\0${THEME_MODULE}`;
  // null with `theme: false` or without the file: the module is then the empty theme
  let themeFile: string | null = null;
  // the baked text step takes the kit's compiled text theme: the game has no theme.json of its own
  let silkWearsTheme = false;
  /** Compile the theme file and say what is wrong with it. The same issues are not printed twice in a row. */
  let lastIssues = '';
  const compileStudioTheme = (): CompiledThemeFile | null => {
    if (!themeFile || !existsSync(themeFile)) return null;
    const compiled = compileThemeFile(themeFile);
    const lines = formatThemeIssues(compiled.issues);
    const said = lines.join('\n');
    if (said !== lastIssues) {
      const name = relative(config.root, themeFile).split(sep).join('/');
      for (const line of lines) {
        if (line.startsWith('error')) config.logger.error(`  [artubeplate] ${name}: ${line}`);
        else config.logger.warn(`  [artubeplate] ${name}: ${line}`);
      }
      lastIssues = said;
    }
    if (silkWearsTheme && silk) {
      const text = `${JSON.stringify(compiled.theme.silkText, null, 2)}\n`;
      if (!existsSync(silk.theme) || readFileSync(silk.theme, 'utf8') !== text) {
        mkdirSync(dirname(silk.theme), { recursive: true });
        writeFileSync(silk.theme, text);
      }
    }
    return compiled;
  };
  return {
    name: 'artubeplate',
    config(user, env) {
      const mock = env.command === 'serve' || !!opts.demoBuild;
      // The core reaches some packages only through dynamic imports (the mock's zstd decoder, the
      // pylinka GPU particles, the zvuk mixer, pixi-silk's baked text). Vite's dev server would find
      // them late, re-bundle and reload the page on a fresh cache, so pre-bundle them up front:
      // fzstd always (the core's own dependency), the optional peers when the game has them installed.
      const root = resolve(user.root ?? process.cwd());
      const installed = (name: string): boolean => existsSync(join(root, 'node_modules', name, 'package.json'));
      const bakedText = !!silkOpts && existsSync(resolve(root, silkOpts.config ?? 'silk.config.json'));
      const lazy = [
        '@artubeplate/core > fzstd',
        ...(installed('@pylinka/core') ? ['@pylinka/core/pixi'] : []),
        ...(installed('@schmooky/zvuk') ? ['@schmooky/zvuk'] : []),
        ...(bakedText && installed('pixi-silk') ? ['pixi-silk/i18n/pixi'] : []),
      ];
      return {
        define: { __ARTUBEPLATE_MOCK__: JSON.stringify(mock), __ARTUBEPLATE_TEST__: JSON.stringify(testBridge(opts.testing, env)) },
        ...(env.command === 'serve' ? { optimizeDeps: { include: lazy } } : {}),
        ...(rgsHost ? { server: { proxy: rgsProxy(rgsHost) } } : {}),
      };
    },
    configResolved(c) {
      config = c;
      // `ARTUBEPLATE_MATH=../other-set npm run dev` plays another math folder without editing anything.
      dir = resolve(c.root, opts.mathDir ?? process.env.ARTUBEPLATE_MATH ?? 'math');
      const publicDir = c.publicDir || resolve(c.root, 'public');
      if (assetOpts) assets = resolveAssets(c.root, publicDir, assetOpts);
      if (silkOpts) {
        // into the folder the other assets go to (`public/assets`), even with `assets: false`
        const r = resolveSilkText(c.root, resolve(publicDir, (opts.assets || {}).output ?? 'assets'), silkOpts);
        silk = existsSync(r.config) ? r : null;
      }
      if (opts.theme !== false) {
        const file = resolve(c.root, opts.theme ?? THEME_FILE);
        themeFile = existsSync(file) ? file : null;
        // The game's own theme.json wins. Without one the baked text wears the studio theme.
        if (silk && themeFile && !existsSync(silk.theme)) {
          silk = { ...silk, theme: silkThemeFromKit(c.root) };
          silkWearsTheme = true;
        }
      }
    },
    resolveId(id) {
      return id === ASSETS_MODULE ? RESOLVED : id === THEME_MODULE ? RESOLVED_THEME : null;
    },
    async load(id) {
      if (id === RESOLVED_THEME) {
        const compiled = compileStudioTheme();
        if (!compiled) return `export default ${JSON.stringify(compileTheme({}).theme)};`;
        // A watching build compiles again when the theme or a font file changes. The dev server has its own watch below.
        if (config.command === 'build') for (const file of compiled.inputs) this.addWatchFile(file);
        return themeModuleSource(compiled);
      }
      if (id !== RESOLVED) return null;
      const [pack, text] = await Promise.all([manifestReady, silkReady]);
      // `silk` is one more key beside Pixi's `bundles`: code that reads only `bundles` sees no change
      manifest = text ? { ...(pack as object), silk: text } : pack;
      return `export default ${JSON.stringify(manifest)};`;
    },
    async buildStart() {
      if (config.command !== 'build') return;
      // Before the baked text, which may wear it. A theme file with an error does not ship.
      const studio = compileStudioTheme();
      const wrong = studio?.issues.filter((i) => i.severity === 'error') ?? [];
      if (wrong.length) throw new Error(`artubeplate: ${relative(config.root, themeFile!)} has ${wrong.length} error(s)\n${formatThemeIssues(wrong).map((l) => `  ${l}`).join('\n')}`);
      if (assets && assetOpts && existsSync(assets.entry)) {
        const t0 = Date.now();
        manifestReady = buildAssets(assets, assetOpts);
        manifest = await manifestReady;
        config.logger.info(`  [artubeplate] assets built into ${assets.output} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      }
      // After AssetPack: on a cold cache it empties its output folder first.
      if (silk) {
        const t0 = Date.now();
        const s = silk;
        const run = buildSilkText(s, config.root);
        silkReady = run.then((r) => r.manifest);
        const { manifest: text, warnings } = await run;
        for (const w of warnings) config.logger.warn(`  [artubeplate] ${w}`);
        config.logger.info(`  [artubeplate] baked text (${Object.keys(text.locales).join(', ')}) built into ${silkOutLabel(config.root, s)} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      }
    },
    async closeBundle() {
      await stopWatch?.();
    },
    configureServer(server) {
      // set by the baked text block below: compile the baked text again, then reload
      let rebuildSilk: (() => void) | null = null;
      if (themeFile) {
        const file = themeFile;
        const first = compileStudioTheme();
        const watched = new Set(first?.inputs ?? [file]);
        server.watcher.add([...watched]);
        config.logger.info(`\n  [artubeplate] theme ${relative(config.root, file).split(sep).join('/')} → ${THEME_MODULE}`);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onFile = (changed: string): void => {
          if (!watched.has(resolve(changed))) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            // the theme may name other font files now
            for (const f of compileStudioTheme()?.inputs ?? []) {
              if (watched.has(f)) continue;
              watched.add(f);
              server.watcher.add(f);
            }
            const mod = server.moduleGraph.getModuleById(RESOLVED_THEME);
            if (mod) server.moduleGraph.invalidateModule(mod);
            // with baked text in the theme's styles, the reload comes after its compile
            if (silkWearsTheme && rebuildSilk) rebuildSilk();
            else server.ws.send({ type: 'full-reload' });
            config.logger.info('  [artubeplate] theme changed: compiled, reloading');
          }, 60);
        };
        for (const event of ['add', 'change', 'unlink'] as const) server.watcher.on(event, onFile);
        server.httpServer?.once('close', () => clearTimeout(timer));
      }
      if (assets && assetOpts && existsSync(assets.entry)) {
        const a = assets;
        manifestReady = watchAssets(a, assetOpts, (m) => {
          manifest = m;
          const mod = server.moduleGraph.getModuleById(RESOLVED);
          if (mod) server.moduleGraph.invalidateModule(mod);
          manifestReady = Promise.resolve(m);
          server.ws.send({ type: 'full-reload' });
          config.logger.info('  [artubeplate] raw-assets changed: rebuilt, reloading');
        }).then((w) => {
          stopWatch = w.stop;
          server.httpServer?.once('close', () => void w.stop());
          return w.ready;
        });
        config.logger.info(`\n  [artubeplate] watching ${a.entry} → ${a.output}`);
      }
      if (silk) {
        const s = silk;
        const log = config.logger;
        const compile = async (): Promise<BakedTextManifest | null> => {
          try {
            const { manifest: text, warnings } = await buildSilkText(s, config.root);
            for (const w of warnings) log.warn(`  [artubeplate] ${w}`);
            return text;
          } catch (e) {
            // the page keeps the last good bundles; the next save tries again
            log.error(`  [artubeplate] ${(e instanceof Error ? e.message : String(e)).replace(/^artubeplate: /, '')}`);
            return null;
          }
        };
        // After AssetPack's first build (`manifestReady`, set above): on a cold cache it empties its output folder.
        const first = async (): Promise<BakedTextManifest | null> => {
          if (silkWearsTheme) compileStudioTheme();
          const text = await compile();
          if (text) log.info(`\n  [artubeplate] baked text (${Object.keys(text.locales).join(', ')}) in ${silkOutLabel(config.root, s)}, watching ${s.config}`);
          return text;
        };
        silkReady = manifestReady.then(first, first);
        const watched = new Set(silkInputs(s));
        server.watcher.add([...watched]);
        let timer: ReturnType<typeof setTimeout> | undefined;
        let queue: Promise<unknown> = silkReady;
        const schedule = (): void => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            queue = queue.then(async () => {
              const text = await compile();
              // the config may list other fonts now
              for (const f of silkInputs(s)) {
                if (watched.has(f)) continue;
                watched.add(f);
                server.watcher.add(f);
              }
              if (!text) return;
              silkReady = Promise.resolve(text);
              const mod = server.moduleGraph.getModuleById(RESOLVED);
              if (mod) server.moduleGraph.invalidateModule(mod);
              server.ws.send({ type: 'full-reload' });
              log.info('  [artubeplate] baked text changed: compiled, reloading');
            });
          }, 100);
        };
        rebuildSilk = schedule;
        const onFile = (file: string): void => {
          if (watched.has(resolve(file))) schedule();
        };
        for (const event of ['add', 'change', 'unlink'] as const) server.watcher.on(event, onFile);
        server.httpServer?.once('close', () => clearTimeout(timer));
      }
      if (rgsHost) {
        const target = Object.values(rgsProxy(rgsHost))[0]!.target as string;
        config.logger.info(`\n  [artubeplate] /api/rgs → ${target} (the REAL RGS). Open this page with ?sessionId=…&gameId=… from a launch URL.`);
      }
      if (opts.validate !== false) {
        void validateDir(dir)
          .then((r) => {
            const log = config.logger;
            if (r.ok) log.info(`\n  [artubeplate] math OK: ${r.modes.map((m) => `${m.name} ${m.actualRtp}%`).join(', ')} (served at ${base})`);
            else {
              log.warn(`\n  [artubeplate] math/ FAILS the Hub checks (the mock may still run):`);
              for (const i of r.issues.filter((x) => x.level === 'error').slice(0, 12)) log.warn(`    ✖ ${i.message}`);
              log.warn('    run `npm run math:check` for the full report');
            }
          })
          .catch((e: unknown) => config.logger.warn(`  [artubeplate] cannot read ${dir}: ${e instanceof Error ? e.message : String(e)}`));
      }
      server.middlewares.use(serveFolder(base, dir));
    },
    async writeBundle(output) {
      if (!opts.demoBuild || !existsSync(dir)) return;
      const outDir = output.dir ?? resolve(config.root, config.build.outDir);
      await cp(dir, join(outDir, base.replace(/^\/|\/$/g, '')), { recursive: true });
      config.logger.warn(`  [artubeplate] demoBuild: math copied into the build. Do NOT upload this build to Artube.`);
    },
  };
}

/**
 * Writes the studio loading screen into index.html, so it is on screen from the first paint,
 * before any script has loaded. Give `createArtubeGame({ loader: { studio } })` the same look: at
 * run time it takes this element over (progress, the exit) and builds none of its own.
 *
 * It runs before Vite's own HTML step, so `logo` and `background` are paths as you would write
 * them in index.html (`/studio.svg` from `public/`, or `/src/art/splash.webp` to have it hashed).
 * The screen sits UNDER the Artube loader where both are in the page.
 *
 * With an `artubeplate.theme.json` in the Vite root, the theme's ground, accent, font and corner
 * radius stand under `look`, as they do under `loader.studio` at run time.
 */
export function studioSplash(input: StudioSplashLook = {}): Plugin {
  let look = input;
  return {
    name: 'artubeplate:studio-splash',
    configResolved(c) {
      const file = resolve(c.root, THEME_FILE);
      if (existsSync(file)) look = layOver(compileThemeFile(file).theme.splash as StudioSplashLook, input);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const style = `<style id="${SPLASH_STYLE_ID}">${SPLASH_CSS}</style>`;
        const markup = splashHtml(look, { visible: true });
        const withStyle = html.includes('</head>') ? html.replace('</head>', `${style}</head>`) : style + html;
        return /<body[^>]*>/.test(withStyle) ? withStyle.replace(/<body[^>]*>/, (m) => m + markup) : withStyle + markup;
      },
    },
  };
}

export default artubeplate;
