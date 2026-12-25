// What a game imports is what it ships.
// - A build for Artube never ships the mock RGS: `loadNetwork` imports it behind the
//   `__ARTUBEPLATE_MOCK__` define, which the artubeplate Vite plugin sets false for a plain build
//   (true for `vite dev` and demo builds).
// - A game animates on the kit's own tweener and ships no GSAP: the tweener is in the build
//   once, in the chunk that loads with the stage, not in the code a page runs first.
// - The scenes and fx subpaths only bring what is used: the scene director alone carries no
//   shader transitions and no tweener, the particle blitter alone carries no pylinka.
// - The assets subpath stays out of a game that does not import it, and its runtime side never
//   carries the Node-side AssetPack pipeline (which only the Vite plugin imports).
// Each case bundles a fixture in fixtures/treeshake with Vite (minified, as for production) and
// reads the output. Every marker is also checked present in a build that does use it, so a
// marker that never appears cannot make a check pass.
import { describe, it, expect } from 'vitest';
import { build, type Rollup } from 'vite';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

const FIXTURES = join(__dirname, 'fixtures/treeshake');

/** Strings only the mock RGS, its math loader or fzstd carry (method names survive minifying). */
const MOCK = [
  'forceRow', // MockRgs's QA API
  'simulateReconnect',
  'mock: injected error', // MockRgs's scripted failures
  'cannot fetch', // the math loader (math/artifact)
  'invalid zstd data', // fzstd
  'Platform closes the session', // dev/tools: the network cheats
  'no-answer-played', // dev/tools: a network cheat's id
];
const SHADERS = 'transition(vUV)'; // scenes/shaders: the transition fragment wrapper
const TWEENER = 'motion: unknown ease'; // motion/ease: what an ease it cannot read throws
const GSAP = /GreenSock|gsap/i; // the library the kit animated with before 4.0, by any of its names
const PYLINKA = /pylinka/i;
const ASSETS = 'webm|mp3|m4a|ogg|wav|flac'; // assets/index: what counts as an audio file
const PIPELINE = 'artubeplate-manifest.json'; // assets/pipeline: the AssetPack manifest it writes

async function chunks(entry: string, mock = false): Promise<Rollup.OutputChunk[]> {
  const result = (await build({
    root: FIXTURES,
    configFile: false,
    logLevel: 'silent',
    // the two constants the artubeplate Vite plugin defines: a build for Artube has both false
    // (the test kit has its own proof in bridge-production.test.ts)
    define: { __ARTUBEPLATE_MOCK__: JSON.stringify(mock), __ARTUBEPLATE_TEST__: 'false' },
    build: { write: false, rollupOptions: { input: join(FIXTURES, entry) } },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[];
  return (Array.isArray(result) ? result : [result]).flatMap((o) => o.output).filter((f): f is Rollup.OutputChunk => f.type === 'chunk');
}

async function bundle(entry: string, mock = false): Promise<string> {
  return (await chunks(entry, mock)).map((f) => f.code).join('\n');
}

describe('tree-shaking: the mock RGS stays out of a build for Artube', () => {
  it('a plain build of a game has no MockRgs, no math loader and no fzstd', async () => {
    const code = await bundle('game.ts');
    for (const marker of MOCK) expect(code, marker).not.toContain(marker);
    // …nor anything from the scenes or fx subpaths it does not import.
    expect(code).not.toContain(SHADERS);
    expect(code).not.toMatch(PYLINKA);
    expect(code).not.toContain(ASSETS);
  }, 120_000);

  it('a plain build of a game animates on the kit`s tweener, once, and ships no GSAP', async () => {
    const built = await chunks('game.ts');
    const code = built.map((f) => f.code).join('\n');
    expect(code).not.toMatch(GSAP);
    // One copy, in a chunk fetched with the stage: not in what the page runs before the loader shows.
    const withTweener = built.filter((f) => f.code.includes(TWEENER));
    expect(withTweener).toHaveLength(1);
    expect(withTweener[0]!.code.split(TWEENER)).toHaveLength(2);
    expect(withTweener[0]!.isEntry).toBe(false);
    expect(built.filter((f) => f.isEntry).every((f) => !f.code.includes(TWEENER))).toBe(true);
  }, 120_000);

  it('a dev or demo build of the same game still has them', async () => {
    const code = await bundle('game.ts', true);
    for (const marker of MOCK) expect(code, marker).toContain(marker);
  }, 120_000);
});

describe('tree-shaking: the scenes and fx subpaths bring only what is used', () => {
  it('the scene director alone: no shader transitions, no tweener', async () => {
    const code = await bundle('scenes-director.ts');
    expect(code).not.toContain(SHADERS);
    expect(code).not.toContain(TWEENER);
    const all = await bundle('scenes-all.ts');
    expect(all).toContain(SHADERS);
    expect(all).toContain(TWEENER);
  }, 120_000);

  it('the particle blitter alone: no pylinka', async () => {
    expect(await bundle('fx-blitter.ts')).not.toMatch(PYLINKA);
    expect(await bundle('fx-all.ts')).toMatch(PYLINKA);
  }, 120_000);
});

describe('tree-shaking: the assets subpath', () => {
  it('its runtime side is only in a game that imports it, and never carries the Node pipeline', async () => {
    const code = await bundle('assets-all.ts');
    expect(code).toContain(ASSETS); // …and the game build above does not
    expect(code).not.toContain(PIPELINE);
    expect(readFileSync(join(__dirname, '../src/assets/pipeline.ts'), 'utf8')).toContain(PIPELINE); // the marker is real
  }, 120_000);
});
