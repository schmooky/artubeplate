// Records tests/fixtures/tween-parity.json: what GSAP writes and fires on every scene in
// tween-parity.scenarios.ts, and every ease sampled across its range. tween-parity.test.ts holds
// the kit's tweener to those numbers.
//
// GSAP is not a dependency of the kit, so this is run by hand, with a copy of GSAP 3.15 from
// anywhere (Node 24 reads the scenes' TypeScript as it is):
//
//   npm install --prefix /tmp/gsap gsap@3.15.1
//   node packages/core/tests/tween-parity.record.mjs /tmp/gsap/node_modules/gsap
//
// With no flag it writes nothing: it plays every scene on GSAP and lists what differs from the
// fixture. `--add` records the scenes the fixture does not have yet and leaves the others as
// they are; `--all` records everything again. A scene where the kit departs from GSAP on purpose
// does not belong in the fixture: it is pinned in tween.test.ts, with the reason.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EASES, SCENES, run } from './tween-parity.scenarios.ts';

const [gsapDir, flag] = process.argv.slice(2);
if (!gsapDir || (flag && flag !== '--add' && flag !== '--all')) {
  console.error('usage: node tween-parity.record.mjs <path to the gsap package> [--add | --all]');
  process.exit(2);
}
const FIXTURE = fileURLToPath(new URL('./fixtures/tween-parity.json', import.meta.url));
const require = createRequire(import.meta.url);
const bundle = join(resolve(gsapDir), 'dist/gsap.js');

/**
 * A GSAP that has played nothing yet, on a clock stepped by hand: its own ticker never moves
 * the root and a late frame is not shortened. Every scene gets its own, because GSAP keeps
 * state between animations (after any tween made with `overwrite: true`, killTweensOf no
 * longer finds one target of a stagger).
 */
function freshGsap() {
  delete require.cache[bundle];
  const { gsap } = require(bundle);
  gsap.ticker.remove(gsap.updateRoot);
  gsap.ticker.lagSmoothing(0);
  gsap.config({ autoSleep: 0 });
  gsap.to({}, { duration: 0.001 }).kill(); // wakes GSAP's ticker now, not inside the scene
  gsap.updateRoot(0);
  return gsap;
}

function record(scene) {
  const gsap = freshGsap();
  let seconds = 0;
  return run(scene, gsap, (ms) => {
    seconds += ms / 1000;
    gsap.updateRoot(seconds);
  });
}

const gsap = freshGsap();
const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const eases = {};
for (const ease of EASES) {
  const name = ease ?? 'power1.out';
  const fn = gsap.parseEase(name);
  eases[name] = Array.from({ length: 21 }, (_, i) => fn(i / 20));
}
const scenes = {};
for (const [name, scene] of Object.entries(SCENES)) scenes[name] = record(scene);

const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1e-9 || (Number.isNaN(v) && Number.isNaN(b[i])));
const differs = [];
for (const [name, row] of Object.entries(eases)) if (!recorded.eases[name] || !same(row, recorded.eases[name])) differs.push(`ease ${name}`);
const missing = Object.keys(scenes).filter((name) => !recorded.scenes[name]);
const gone = Object.keys(recorded.scenes).filter((name) => !scenes[name]);
for (const [name, trace] of Object.entries(scenes)) {
  const was = recorded.scenes[name];
  if (!was) continue;
  const ok = was.samples.length === trace.samples.length && trace.samples.every((row, i) => same(row, was.samples[i])) && JSON.stringify(was.events) === JSON.stringify(trace.events);
  if (!ok) differs.push(`scene "${name}"`);
}
console.log(`${Object.keys(scenes).length} scenes and ${Object.keys(eases).length} eases played on GSAP ${gsap.version}.`);
console.log(differs.length ? `Not what the fixture holds:\n  ${differs.join('\n  ')}` : 'Everything the fixture holds is what GSAP does.');
if (missing.length) console.log(`Not in the fixture yet:\n  ${missing.join('\n  ')}`);
if (gone.length) console.log(`In the fixture, no longer a scene:\n  ${gone.join('\n  ')}`);

if (flag) {
  const out = flag === '--all' ? { eases, scenes } : { eases: recorded.eases, scenes: { ...recorded.scenes } };
  if (flag === '--add') for (const name of missing) out.scenes[name] = scenes[name];
  const rows = (o) => Object.entries(o).map(([name, value]) => `    ${JSON.stringify(name)}: ${JSON.stringify(value)}`).join(',\n');
  writeFileSync(FIXTURE, `{\n  "eases": {\n${rows(out.eases)}\n  },\n  "scenes": {\n${rows(out.scenes)}\n  }\n}\n`);
  console.log(flag === '--all' ? 'Fixture written again from GSAP.' : `Fixture: ${missing.length} scene(s) added.`);
}
// GSAP's own tickers would keep the process alive.
process.exit(!flag && (differs.length || missing.length || gone.length) ? 1 : 0);
