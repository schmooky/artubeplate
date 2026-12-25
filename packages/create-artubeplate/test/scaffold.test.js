// node --test: the scaffolder end to end, into temp folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, readdirSync, writeFileSync, mkdirSync, copyFileSync, lstatSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeName, titleOf, mathKind, coreSpec, vendoredCore, pickTemplate } from '../index.js';

const here = dirname(fileURLToPath(import.meta.url));
const bin = join(here, '..', 'index.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'create-artubeplate-'));

test('names', () => {
  assert.equal(sanitizeName('My Lucky_Cats!'), 'my-lucky-cats');
  assert.equal(titleOf('lucky-cats'), 'Lucky Cats');
});

test('--core: a range stays, a local tarball/folder becomes an absolute file: spec', () => {
  assert.match(coreSpec(undefined), /^\^/);
  assert.equal(coreSpec('^0.2.0'), '^0.2.0');
  assert.equal(coreSpec('next'), 'next');
  assert.equal(coreSpec('./packs/core.tgz', '/work'), 'file:/work/packs/core.tgz');
  assert.equal(coreSpec('file:../core', '/work/games'), 'file:/work/core');
  assert.equal(coreSpec('artubeplate-core-0.1.0.tgz', '/w'), 'file:/w/artubeplate-core-0.1.0.tgz');
});

test('--core with a tarball: vendored into the project with a relative spec', () => {
  assert.equal(vendoredCore(undefined), null);
  assert.equal(vendoredCore('^0.2.0'), null);
  assert.equal(vendoredCore('../core', '/w'), null);
  assert.deepEqual(vendoredCore('./packs/artubeplate-core-0.1.0.tgz', '/work'), { from: '/work/packs/artubeplate-core-0.1.0.tgz', spec: 'file:vendor/artubeplate-core-0.1.0.tgz' });
  const root = tmp();
  writeFileSync(join(root, 'artubeplate-core-0.1.0.tgz'), 'not really a tarball');
  const out = execFileSync('node', [bin, 'v', '--yes', '--core', './artubeplate-core-0.1.0.tgz'], { cwd: root, encoding: 'utf8' });
  const pkg = JSON.parse(readFileSync(join(root, 'v', 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies['@artubeplate/core'], 'file:vendor/artubeplate-core-0.1.0.tgz');
  assert.equal(readFileSync(join(root, 'v', 'vendor', 'artubeplate-core-0.1.0.tgz'), 'utf8'), 'not really a tarball');
  assert.match(out, /vendor\/artubeplate-core-0\.1\.0\.tgz/);
  assert.throws(() => execFileSync('node', [bin, 'w', '--yes', '--core', './missing.tgz'], { cwd: root, stdio: 'pipe' }));
});

test("ready for Artube's pipeline: no CI file of its own, dev on Hub's localhost port, dist ignored at the root only", () => {
  const root = tmp();
  const out = execFileSync('node', [bin, 'ship', '--yes'], { cwd: root, encoding: 'utf8' });
  const dir = join(root, 'ship');
  assert.ok(!existsSync(join(dir, '.gitlab-ci.yml')));
  assert.match(readFileSync(join(dir, 'vite.config.ts'), 'utf8'), /port: 8080/);
  assert.match(readFileSync(join(dir, '.gitignore'), 'utf8'), /^\/dist$/m);
  assert.doesNotMatch(out, /R2_GAME_ID|gameServerId/);
  assert.match(out, /npm ci/);
});

test('scaffolds the template: name substituted, workspace dep pinned, .gitignore restored, sample math present', () => {
  const root = tmp();
  execFileSync('node', [bin, 'lucky-cats', '--yes'], { cwd: root, stdio: 'pipe' });
  const dir = join(root, 'lucky-cats');
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'lucky-cats');
  assert.match(pkg.dependencies['@artubeplate/core'], /^\^/);
  assert.ok(existsSync(join(dir, '.gitignore')));
  assert.ok(!existsSync(join(dir, 'node_modules')));
  assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /<title>Lucky Cats<\/title>/);
  assert.deepEqual(readdirSync(join(dir, 'math')).sort(), ['books_base.jsonl.zst', 'books_buyfs.jsonl.zst', 'index.json', 'lookUpTable_base_0.csv.zst', 'lookUpTable_buyfs_0.csv.zst']);
});

test('ships the source sound and thumbnails, never the asset pipeline\'s output or the review screenshots', () => {
  const root = tmp();
  execFileSync('node', [bin, 'p', '--yes'], { cwd: root, encoding: 'utf8' });
  const dir = join(root, 'p');
  // The showcase draws its symbols in code: the sounds are all it has to pack.
  assert.ok(existsSync(join(dir, 'raw-assets', 'README.md')), 'where art and sound go');
  assert.ok(readdirSync(join(dir, 'raw-assets', 'audio{m}', 'reels')).some((f) => f.endsWith('.wav')), 'sounds to encode');
  assert.deepEqual(readdirSync(join(dir, 'raw-assets', 'audio{m}', 'music')).sort(), ['base.mp3', 'bonus.mp3']);
  assert.ok(existsSync(join(dir, 'src', 'scene', 'TypeSymbol.ts')), 'the symbol drawn in code');
  // The three variants of Artube's checklist: 301×180 and 400×535 (JPEG or PNG) with their PSD, and the 56×56 PNG.
  const thumbs = readdirSync(join(dir, 'thumbnails'));
  for (const name of ['thumbnail-301x180', 'thumbnail-400x535']) {
    assert.ok(thumbs.some((f) => f === `${name}.jpg` || f === `${name}.png`), name);
    assert.ok(thumbs.includes(`${name}.psd`), `${name}.psd`);
  }
  assert.ok(thumbs.includes('thumbnail-56x56.png'), 'thumbnail-56x56.png');
  const icon = readFileSync(join(dir, 'thumbnails', 'thumbnail-56x56.png'));
  assert.equal(icon.subarray(1, 4).toString('latin1'), 'PNG', 'the icon is copied as bytes, not as text');
  assert.deepEqual([icon.readUInt32BE(16), icon.readUInt32BE(20)], [56, 56]);
  assert.ok(!existsSync(join(dir, 'public', 'assets')), 'public/assets is generated, not copied');
  assert.ok(!existsSync(join(dir, '.assetpack')), 'the pipeline cache is not copied');
  assert.ok(!existsSync(join(dir, 'review')), 'the review screenshots are not copied');
  const gitignore = readFileSync(join(dir, '.gitignore'), 'utf8');
  assert.match(gitignore, /^\/public\/assets\/$/m);
  assert.match(gitignore, /^\.assetpack\/$/m);
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.ok(pkg.devDependencies['@assetpack/core'], 'the pipeline is a dev dependency');
});

test('--math with an Artube set replaces the sample (only the referenced files) and writes .env', async () => {
  const root = tmp();
  const src = join(root, 'their-math');
  mkdirSync(src);
  const tpl = join(here, '..', 'template', 'math');
  for (const f of readdirSync(tpl)) if (f.includes('base') || f === 'index.json') copyFileSync(join(tpl, f), join(src, f));
  const idx = JSON.parse(readFileSync(join(src, 'index.json'), 'utf8'));
  idx.settings.gameModes = idx.settings.gameModes.filter((m) => m.name === 'base');
  idx.modes = idx.modes.filter((m) => m.name === 'base');
  writeFileSync(join(src, 'index.json'), JSON.stringify(idx));
  writeFileSync(join(src, 'notes.txt'), 'not part of the set');
  assert.equal(await mathKind(src), 'artube');
  execFileSync('node', [bin, 'g', '--yes', '--math', src, '--game-server-id', 'srv-42'], { cwd: root, stdio: 'pipe' });
  assert.deepEqual(readdirSync(join(root, 'g', 'math')).sort(), ['books_base.jsonl.zst', 'index.json', 'lookUpTable_base_0.csv.zst']);
  assert.equal(readFileSync(join(root, 'g', '.env'), 'utf8').trim(), 'VITE_GAME_SERVER_ID=srv-42');
});

test('--math with a Stake folder is staged for conversion', async () => {
  const root = tmp();
  const src = join(root, 'stake');
  mkdirSync(src);
  writeFileSync(join(src, 'index.json'), JSON.stringify({ modes: [{ name: 'base', cost: 1, events: 'books_base.jsonl.zst', weights: 'lookUpTable_base_0.csv' }] }));
  writeFileSync(join(src, 'lookUpTable_base_0.csv'), '1,1,0');
  writeFileSync(join(src, 'books_base.jsonl.zst'), 'x');
  assert.equal(await mathKind(src), 'stake');
  const out = execFileSync('node', [bin, 's', '--yes', '--math', src], { cwd: root, encoding: 'utf8' });
  assert.match(out, /math:from-stake/);
  assert.ok(existsSync(join(root, 's', 'math-stake', 'lookUpTable_base_0.csv')));
});

test('refuses a non-empty target', () => {
  const root = tmp();
  mkdirSync(join(root, 'taken'));
  writeFileSync(join(root, 'taken', 'x'), '1');
  assert.throws(() => execFileSync('node', [bin, 'taken', '--yes'], { cwd: root, stdio: 'pipe' }));
});

// ── the two games ──────────────────────────────────────────────────────────

const rushMath = join(here, '..', 'template', 'math');
const linesMath = join(here, '..', 'template-lines', 'math');
/** A math folder with this `settings.config` and nothing else. */
const mathWith = (config) => {
  const dir = tmp();
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ settings: { betCredit: 100, gameModes: [], ...(config === undefined ? {} : { config }) }, modes: [] }));
  return dir;
};
/** Every file under `dir`, as paths from it. */
const filesOf = (dir, rel = '') => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesOf(dir, join(rel, e.name)) : [join(rel, e.name)]));

test('which game: a math that pays on lines gets the lines game, Artube Rush\'s own kind gets Artube Rush, the flag wins', async () => {
  assert.equal((await pickTemplate()).id, 'ways');
  assert.equal((await pickTemplate({ mathDir: rushMath, kind: 'artube' })).id, 'ways');
  assert.equal((await pickTemplate({ mathDir: linesMath, kind: 'artube' })).id, 'lines');
  assert.equal((await pickTemplate({ mathDir: mathWith({ pays: { lines: 20, table: {} } }), kind: 'artube' })).id, 'lines');
  assert.equal((await pickTemplate({ mathDir: mathWith({ paylines: [[1, 1, 1]] }), kind: 'artube' })).id, 'lines');
  assert.equal((await pickTemplate({ mathDir: mathWith({ pays: { ways: 243, table: {} } }), kind: 'artube' })).id, 'ways');
  assert.equal((await pickTemplate({ mathDir: mathWith({ cascade: {} }), kind: 'artube' })).id, 'ways');
  // Paylines decide, whatever else the config names.
  assert.equal((await pickTemplate({ mathDir: mathWith({ cascade: {}, paylines: [[0, 0, 0]] }), kind: 'artube' })).id, 'lines');
  // Neither lines nor ways nor a cascade, and no config at all: the plain game.
  assert.equal((await pickTemplate({ mathDir: mathWith({ board: { reels: 5, rows: 3 } }), kind: 'artube' })).id, 'lines');
  const bare = await pickTemplate({ mathDir: mathWith(undefined), kind: 'artube' });
  assert.equal(bare.id, 'lines');
  assert.match(bare.why, /no settings\.config/);
  assert.equal((await pickTemplate({ mathDir: tmp(), kind: 'stake' })).id, 'lines');
  assert.equal((await pickTemplate({ flag: 'ways', mathDir: linesMath, kind: 'artube' })).id, 'ways');
  assert.equal((await pickTemplate({ flag: 'lines' })).id, 'lines');
  await assert.rejects(pickTemplate({ flag: 'cluster' }), /ways or lines/);
});

test('--math with a lines math scaffolds the lines game: whole, with the shared files, with nothing of Artube Rush', () => {
  const root = tmp();
  const out = execFileSync('node', [bin, 'lucky-lines', '--yes', '--math', linesMath], { cwd: root, encoding: 'utf8' });
  assert.match(out, /Game: the lines game \(the math pays on lines\)/);
  const dir = join(root, 'lucky-lines');
  const files = filesOf(dir);
  // Its own files.
  for (const f of ['src/main.ts', 'src/game/model.ts', 'src/game/scenarios.ts', 'src/scene/Lines.ts', 'src/phases/round.ts', 'vite.config.ts', 'tsconfig.json', 'index.html', '.gitignore', '.env.example', 'README.md', 'public/favicon.svg']) assert.ok(files.includes(f), f);
  // What it takes from the game beside it: sounds and the thumbnails.
  const shared = JSON.parse(readFileSync(join(here, '..', 'template-lines', 'shared.json'), 'utf8'));
  for (const path of shared.paths) {
    const theirs = filesOf(join(here, '..', 'template', path));
    assert.ok(theirs.length > 0, path);
    for (const f of theirs) assert.ok(files.includes(join(path, f)), join(path, f));
  }
  // A math of the studio's own: the game's words stay in 27 languages, the example math's
  // translations go, and the game claims English until the new math's texts are translated.
  assert.equal(readdirSync(join(dir, 'src', 'locales')).length, 27);
  const theirs = JSON.parse(readFileSync(join(here, '..', 'template-lines', 'src', 'locales', 'es.json'), 'utf8'));
  const ours = JSON.parse(readFileSync(join(dir, 'src', 'locales', 'es.json'), 'utf8'));
  assert.ok(Object.keys(theirs).some((key) => key.startsWith('math.')));
  assert.deepEqual(Object.keys(ours), Object.keys(theirs).filter((key) => !key.startsWith('math.')));
  assert.equal(ours['game.freeSpins'], theirs['game.freeSpins']);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'src', 'languages.json'), 'utf8')), ['en']);
  assert.match(out, /starts in English/);
  assert.deepEqual(readdirSync(join(dir, 'raw-assets', 'audio{m}', 'music')).sort(), ['base.mp3', 'bonus.mp3']);
  assert.ok(readdirSync(join(dir, 'thumbnails')).includes('thumbnail-56x56.png'));
  // Real files, not links, and no note of where they came from.
  for (const f of files) assert.ok(lstatSync(join(dir, f)).isFile(), f);
  assert.ok(!files.includes('shared.json'));
  // Nothing that only Artube Rush has.
  for (const f of ['src/scene/Trail.ts', 'src/scene/Masthead.ts', 'src/scene/Stamp.ts', 'src/phases/cascade.ts', 'src/game/progress.ts', 'src/game/intro.ts', 'src/ui/FreeSpinsCard.ts']) assert.ok(!files.includes(f), f);
  assert.ok(!existsSync(join(dir, 'public', 'assets')));
  assert.ok(!existsSync(join(dir, 'node_modules')));
  // Every file its sources import is there.
  for (const f of files.filter((x) => x.startsWith('src/') && x.endsWith('.ts'))) {
    for (const [, spec] of readFileSync(join(dir, f), 'utf8').matchAll(/from '(\.[^']+)'/g)) {
      const base = join(dirname(join(dir, f)), spec);
      assert.ok(['.ts', '', '/index.ts'].some((ext) => existsSync(base + ext)), `${f} imports ${spec}`);
    }
  }
  // The project is the user's: name, title, the core pinned, their math.
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'lucky-lines');
  assert.match(pkg.dependencies['@artubeplate/core'], /^\^/);
  for (const script of ['dev', 'build', 'math:check']) assert.ok(pkg.scripts[script], script);
  assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /<title>Lucky Lines<\/title>/);
  assert.doesNotMatch(readFileSync(join(dir, 'src', 'config.ts'), 'utf8'), /\{\{name\}\}/);
  assert.deepEqual(readdirSync(join(dir, 'math')).sort(), readdirSync(linesMath).sort());
});

test('the lines game in this repository carries no copy of a shared file: each is a link to the template\'s', () => {
  const lines = join(here, '..', 'template-lines');
  const shared = JSON.parse(readFileSync(join(lines, 'shared.json'), 'utf8'));
  assert.equal(shared.from, '../template');
  for (const path of shared.paths) {
    assert.ok(lstatSync(join(lines, path)).isSymbolicLink(), `${path} is a link`);
    assert.ok(existsSync(join(lines, shared.from, path)), `${path} exists in the template`);
  }
  // And no link the list does not name: the scaffolder would leave it out.
  const links = (rel = '') =>
    readdirSync(join(lines, rel), { withFileTypes: true }).flatMap((e) => {
      if (['node_modules', 'dist', '.assetpack'].includes(e.name) || join(rel, e.name) === 'public/assets') return [];
      if (e.isSymbolicLink()) return [join(rel, e.name)];
      return e.isDirectory() ? links(join(rel, e.name)) : [];
    });
  assert.deepEqual(links().sort(), [...shared.paths].sort());
});

test('an Artube Rush math, and no math, scaffold Artube Rush. --template overrides both ways', () => {
  const root = tmp();
  const rush = execFileSync('node', [bin, 'a', '--yes', '--math', rushMath], { cwd: root, encoding: 'utf8' });
  assert.match(rush, /Game: Artube Rush \(the math has cascades or pays on ways\)/);
  assert.ok(existsSync(join(root, 'a', 'src', 'scene', 'Trail.ts')));
  assert.ok(!existsSync(join(root, 'a', 'src', 'scene', 'Lines.ts')));
  assert.match(execFileSync('node', [bin, 'b', '--yes'], { cwd: root, encoding: 'utf8' }), /Game: Artube Rush \(no --math was given\)/);
  // The lines game with no math of the user's: its sample math.
  const plain = execFileSync('node', [bin, 'c', '--yes', '--template', 'lines'], { cwd: root, encoding: 'utf8' });
  assert.match(plain, /Game: the lines game \(--template lines\)/);
  assert.ok(existsSync(join(root, 'c', 'src', 'scene', 'Lines.ts')));
  assert.deepEqual(readdirSync(join(root, 'c', 'math')).sort(), readdirSync(linesMath).sort());
  // Artube Rush on a lines math, when asked for.
  execFileSync('node', [bin, 'd', '--yes', '--template', 'ways', '--math', linesMath], { cwd: root, stdio: 'pipe' });
  assert.ok(existsSync(join(root, 'd', 'src', 'scene', 'Trail.ts')));
  assert.ok(readdirSync(join(root, 'd', 'math')).includes('books_luckybet.jsonl.zst'));
  assert.throws(() => execFileSync('node', [bin, 'e', '--yes', '--template', 'cluster'], { cwd: root, stdio: 'pipe' }));
});

test('a Stake folder is staged in the lines game', () => {
  const root = tmp();
  const src = join(root, 'stake');
  mkdirSync(src);
  writeFileSync(join(src, 'index.json'), JSON.stringify({ modes: [{ name: 'base', cost: 1, events: 'books_base.jsonl.zst', weights: 'lookUpTable_base_0.csv' }] }));
  writeFileSync(join(src, 'lookUpTable_base_0.csv'), '1,1,0');
  writeFileSync(join(src, 'books_base.jsonl.zst'), 'x');
  const out = execFileSync('node', [bin, 's', '--yes', '--math', src], { cwd: root, encoding: 'utf8' });
  assert.match(out, /Game: the lines game \(the math is a Stake Engine folder\)/);
  assert.ok(existsSync(join(root, 's', 'src', 'scene', 'Lines.ts')));
  assert.ok(existsSync(join(root, 's', 'math-stake', 'lookUpTable_base_0.csv')));
});

test('with no --math each game keeps its 27 languages, math texts included; with --math Artube Rush starts in English too', () => {
  const root = tmp();
  for (const [name, flag, from] of [['rush', 'ways', 'template'], ['plain', 'lines', 'template-lines']]) {
    const out = execFileSync('node', [bin, name, '--yes', '--template', flag], { cwd: root, encoding: 'utf8' });
    assert.doesNotMatch(out, /starts in English/);
    const dir = join(root, name);
    assert.equal(JSON.parse(readFileSync(join(dir, 'src', 'languages.json'), 'utf8')).length, 27);
    for (const code of ['de', 'hi', 'ur']) {
      const copy = JSON.parse(readFileSync(join(dir, 'src', 'locales', `${code}.json`), 'utf8'));
      assert.deepEqual(copy, JSON.parse(readFileSync(join(here, '..', from, 'src', 'locales', `${code}.json`), 'utf8')));
      assert.ok(Object.keys(copy).some((key) => key.startsWith('math.')), `${from} ${code}`);
    }
  }
  execFileSync('node', [bin, 'own-ways', '--yes', '--template', 'ways', '--math', linesMath], { cwd: root, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'own-ways', 'src', 'languages.json'), 'utf8')), ['en']);
  assert.ok(!Object.keys(JSON.parse(readFileSync(join(root, 'own-ways', 'src', 'locales', 'de.json'), 'utf8'))).some((key) => key.startsWith('math.')));
});

test('both games list the same languages, and share their own words in each', () => {
  const list = (t) => JSON.parse(readFileSync(join(here, '..', t, 'src', 'languages.json'), 'utf8'));
  assert.deepEqual(list('template-lines'), list('template'));
  for (const code of list('template')) {
    const words = (t) => Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(here, '..', t, 'src', 'locales', `${code}.json`), 'utf8'))).filter(([key]) => !key.startsWith('math.')));
    assert.deepEqual(words('template-lines'), words('template'), code);
  }
});
