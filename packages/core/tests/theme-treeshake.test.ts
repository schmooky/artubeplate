// The theme compiler runs at build time. A game ships the compiled object and the few merges of
// `createArtubeGame`, never the compiler: not without a theme, and not with one.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { build, type Rollup } from 'vite';

const FIXTURES = join(__dirname, 'fixtures/treeshake');
/** Strings only the compiler carries. */
const COMPILER = ['is not a colour', 'unknown key: nothing reads it', 'the theme file must hold one JSON object'];
/** Node's side of it: reading font files. */
const NODE = ['brotliDecompress', 'node:zlib'];

async function bundle(entry: string): Promise<string> {
  const result = (await build({
    root: FIXTURES,
    configFile: false,
    logLevel: 'silent',
    define: { __ARTUBEPLATE_MOCK__: 'false', __ARTUBEPLATE_TEST__: 'false' },
    build: { write: false, rollupOptions: { input: join(FIXTURES, entry) } },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[];
  return (Array.isArray(result) ? result : [result])
    .flatMap((o) => o.output)
    .filter((f): f is Rollup.OutputChunk => f.type === 'chunk')
    .map((f) => f.code)
    .join('\n');
}

describe('tree-shaking: the theme compiler stays out of a game', () => {
  it('a game without a theme has none of it', async () => {
    const code = await bundle('game.ts');
    for (const marker of [...COMPILER, ...NODE]) expect(code, marker).not.toContain(marker);
  }, 120_000);

  it('a game with a compiled theme has the object and none of the compiler', async () => {
    const code = await bundle('theme-game.ts');
    expect(code).toContain('--ap-accent');
    for (const marker of [...COMPILER, ...NODE]) expect(code, marker).not.toContain(marker);
  }, 120_000);

  it('the compiler alone is pure: it bundles for a browser with nothing of Node', async () => {
    const code = await bundle('theme-compile.ts');
    // the markers are real: a build that does use the compiler has them
    for (const marker of COMPILER) expect(code, marker).toContain(marker);
    for (const marker of NODE) expect(code, marker).not.toContain(marker);
  }, 120_000);
});
