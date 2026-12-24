// The kit's tweener against recorded numbers.
//
// fixtures/tween-parity.json holds, for every scene in tween-parity.scenarios.ts, what the
// animations wrote at every step and which callbacks fired in which order, plus every ease
// sampled across its range. The numbers were recorded from GSAP 3.15 when the kit moved from it
// to its own tweener (4.0), with both engines run side by side on these scenes: an animation
// written for the one plays the same on the other. A change to the tweener that moves any of
// these numbers changes how every game on the kit looks.
//
// tween-parity.record.mjs is the recorder: given a copy of GSAP it plays every scene on it, says
// whether the fixture still holds what GSAP does, and records a new scene.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EASES, SCENES, run, type Trace } from './tween-parity.scenarios';
import { MotionClock } from '../src/motion/clock';
import { resolveEase } from '../src/motion/ease';

const recorded = JSON.parse(readFileSync(join(__dirname, 'fixtures/tween-parity.json'), 'utf8')) as {
  eases: Record<string, number[]>;
  scenes: Record<string, Trace>;
};

function play(name: string): Trace {
  const clock = new MotionClock();
  clock.drive(null);
  return run(SCENES[name]!, clock.tweens, (ms) => clock.tick(ms));
}

describe('eases: the curve behind every name', () => {
  for (const ease of EASES) {
    const name = ease ?? 'power1.out';
    it(name, () => {
      const row = recorded.eases[name]!;
      expect(row).toHaveLength(21);
      const fn = resolveEase(name);
      for (let i = 0; i <= 20; i++) expect(fn(i / 20), `at ${i / 20}`).toBeCloseTo(row[i]!, 12);
    });
  }
});

describe('animations: what they write and what they fire, step by step', () => {
  it('every recorded scene is still played, and every scene is recorded', () => {
    expect(Object.keys(SCENES).sort()).toEqual(Object.keys(recorded.scenes).sort());
  });

  for (const name of Object.keys(SCENES)) {
    it(name, () => {
      const want = recorded.scenes[name]!;
      const got = play(name);
      expect(got.samples).toHaveLength(want.samples.length);
      const off: string[] = [];
      for (let s = 0; s < want.samples.length; s++) {
        const a = want.samples[s]!;
        const b = got.samples[s]!;
        expect(b).toHaveLength(a.length);
        for (let k = 0; k < a.length; k++) if (!(Math.abs(a[k]! - b[k]!) <= 1e-6)) off.push(`step ${s - 1}, value ${k}: recorded ${a[k]}, got ${b[k]}`);
      }
      expect(off).toEqual([]);
      expect(got.events).toEqual(want.events);
    });
  }
});
