// The animations the kit's tweener is checked on: every ease the kit names, every way it
// places a tween on a timeline, staggers, repeats, kills, zero durations and callback order.
// A scene builds its animations on an engine, the runner steps the clock and takes a sample
// after every step. tween-parity.test.ts compares the samples with the recorded ones.

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The calls a scene makes: `tweens` fits. */
export interface Engine {
  to(target: any, vars: any): any;
  from(target: any, vars: any): any;
  fromTo(target: any, from: any, to: any): any;
  set(target: any, vars: any): any;
  timeline(vars?: any): any;
  delayedCall(seconds: number, callback: () => void): any;
  killTweensOf(targets: any): void;
  isTweening(target: any): boolean;
  getTweensOf(targets: any): any[];
}

export interface Scene {
  /** Milliseconds a step takes. */
  step: number;
  steps: number;
  build(g: Engine, log: (event: string) => void): { sample: () => number[]; at?: Record<number, () => void> };
}

export interface Trace {
  /** One row at the build, then one after every step. */
  samples: number[][];
  /** `step:event`, in the order they fired; step -1 is the build. */
  events: string[];
}

export function run(scene: Scene, g: Engine, tick: (ms: number) => void): Trace {
  let i = -1;
  const events: string[] = [];
  const { sample, at } = scene.build(g, (event) => events.push(`${i}:${event}`));
  const samples = [sample()];
  for (i = 0; i < scene.steps; i++) {
    at?.[i]?.();
    tick(scene.step);
    samples.push(sample());
  }
  return { samples, events };
}

export const EASES: (string | undefined)[] = [
  undefined,
  'none',
  'linear',
  'power1.in',
  'power1.out',
  'power1.inOut',
  'power2',
  'power2.in',
  'power2.out',
  'power2.inOut',
  'power3.in',
  'power3.out',
  'power3.inOut',
  'power4.in',
  'power4.out',
  'power4.inOut',
  'sine.in',
  'sine.out',
  'sine.inOut',
  'expo.in',
  'expo.out',
  'expo.inOut',
  'circ.in',
  'circ.out',
  'circ.inOut',
  'back.in',
  'back.out',
  'back.inOut',
  'back.in(1.6)',
  'back.in(1.7)',
  'back.inOut(1.7)',
  'back.out(1.3)',
  'back.out(1.4)',
  'back.out(1.5)',
  'back.out(1.6)',
  'back.out(1.7)',
  'back.out(1.8)',
  'back.out(2)',
  'back.out(2.2)',
  'back.out(2.4)',
  'back.out(2.5)',
  'back.out(2.6)',
  'back.out(3)',
  'elastic.in',
  'elastic.out',
  'elastic.inOut',
  'elastic.out(1, 0.4)',
  'elastic.out(1, 0.5)',
  'elastic.out(1.2, 0.3)',
  'elastic.in(1, 0.3)',
  'elastic.inOut(1, 0.45)',
  'bounce.in',
  'bounce.out',
  'bounce.inOut',
  'steps(1)',
  'steps(5)',
];

const P = () => ({ x: 0, y: 0, z: 0, alpha: 1 });

export const SCENES: Record<string, Scene> = {};

for (const ease of EASES) {
  SCENES[`ease ${ease ?? '(default)'}`] = {
    step: 40,
    steps: 27,
    build: (g) => {
      const o = { v: 0 };
      g.to(o, ease === undefined ? { v: 100, duration: 1 } : { v: 100, duration: 1, ease });
      return { sample: () => [o.v] };
    },
  };
}

Object.assign(SCENES, {
  'to: delay, a relative value, callbacks': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, {
        x: 100,
        y: '-=50',
        duration: 0.4,
        delay: 0.15,
        ease: 'power2.out',
        onStart: () => log('start'),
        onUpdate: () => log('update'),
        onComplete: () => log('complete'),
      });
      return { sample: () => [o.x, o.y, t.progress(), t.duration(), t.totalDuration(), +t.isActive(), +g.isTweening(o)] };
    },
  },
  'to: the default duration and ease': {
    step: 50,
    steps: 12,
    build: (g) => {
      const o = P();
      g.to(o, { x: 100 });
      return { sample: () => [o.x] };
    },
  },
  'from: the start pose is written when it is made': {
    step: 50,
    steps: 10,
    build: (g, log) => {
      const o = { x: 10, y: 20 };
      const t = g.from(o, { x: 200, y: '+=30', duration: 0.3, ease: 'power1.in', onStart: () => log('start'), onComplete: () => log('complete') });
      return { sample: () => [o.x, o.y, t.progress()] };
    },
  },
  'from: with a delay': {
    step: 50,
    steps: 12,
    build: (g) => {
      const o = { x: 10, y: 20 };
      g.from(o, { x: 200, y: '-=30', duration: 0.3, delay: 0.2 });
      return { sample: () => [o.x, o.y] };
    },
  },
  'from: immediateRender false waits for its start': {
    step: 50,
    steps: 12,
    build: (g) => {
      const o = { x: 10 };
      g.from(o, { x: 200, duration: 0.3, delay: 0.2, immediateRender: false });
      return { sample: () => [o.x] };
    },
  },
  'fromTo: with a delay': {
    step: 50,
    steps: 12,
    build: (g, log) => {
      const o = { x: 3, y: 4 };
      g.fromTo(o, { x: -50, y: '+=6' }, { x: 50, y: 0, duration: 0.3, delay: 0.1, ease: 'back.out(1.7)', onStart: () => log('start'), onUpdate: () => log('update'), onComplete: () => log('complete') });
      return { sample: () => [o.x, o.y] };
    },
  },
  'fromTo: immediateRender false': {
    step: 50,
    steps: 12,
    build: (g) => {
      const o = { x: 3 };
      g.fromTo(o, { x: -50 }, { x: 50, duration: 0.3, delay: 0.1, immediateRender: false });
      return { sample: () => [o.x] };
    },
  },
  'zero duration: now, and after a delay': {
    step: 50,
    steps: 8,
    build: (g, log) => {
      const a = P();
      const b = P();
      const c = P();
      g.to(a, { x: 5, duration: 0, onStart: () => log('a start'), onUpdate: () => log('a update'), onComplete: () => log('a complete') });
      g.to(b, { x: 6, duration: 0, delay: 0.2, onComplete: () => log('b complete') });
      g.set(c, { x: 7, y: '+=3', onComplete: () => log('c complete') });
      g.fromTo(c, { z: 1 }, { z: 2, duration: 0, delay: 0.1 });
      return { sample: () => [a.x, b.x, c.x, c.y, c.z] };
    },
  },
  'delayedCall: zero, later, killed': {
    step: 50,
    steps: 8,
    build: (g, log) => {
      g.delayedCall(0.2, () => log('later'));
      g.delayedCall(0, () => log('zero'));
      const killed = g.delayedCall(0.1, () => log('never'));
      g.delayedCall(0.05, () => log('at 0.05'));
      g.delayedCall(0.125, () => log('between frames'));
      return { sample: () => [], at: { 1: () => killed.kill() } };
    },
  },
  'repeat: twice': {
    step: 30,
    steps: 24,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 0.2, repeat: 2, ease: 'none', onStart: () => log('start'), onComplete: () => log('complete') });
      return { sample: () => [o.x, t.progress(), t.totalProgress(), t.totalDuration()] };
    },
  },
  'repeat: yoyo with a repeat delay': {
    step: 30,
    steps: 40,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 0.2, repeat: 3, yoyo: true, repeatDelay: 0.07, ease: 'power1.in', onComplete: () => log('complete') });
      return { sample: () => [o.x, t.progress(), t.totalProgress()] };
    },
  },
  'repeat: for ever, yoyo': {
    step: 50,
    steps: 30,
    build: (g) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 0.25, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      return { sample: () => [o.x, t.repeat(), +t.isActive()] };
    },
  },
  'repeat: a step that lands on every boundary': {
    step: 100,
    steps: 10,
    build: (g) => {
      const o = P();
      g.to(o, { x: 100, duration: 0.2, repeat: 3, yoyo: true, ease: 'none' });
      const p = P();
      g.to(p, { x: 100, duration: 0.2, repeat: 3, ease: 'none' });
      return { sample: () => [o.x, p.x] };
    },
  },
  'callbacks: two tweens that end on one frame': {
    step: 50,
    steps: 6,
    build: (g, log) => {
      const a = P();
      const b = P();
      g.to(a, { x: 1, duration: 0.2, onStart: () => log('a start'), onUpdate: () => log('a update'), onComplete: () => log('a complete') });
      g.to(b, { x: 1, duration: 0.2, onStart: () => log('b start'), onUpdate: () => log('b update'), onComplete: () => log('b complete') });
      return { sample: () => [a.x, b.x] };
    },
  },
  'pause and resume': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 0.5, ease: 'none', onComplete: () => log('complete') });
      return { sample: () => [o.x, +t.paused(), +t.isActive()], at: { 3: () => t.pause(), 7: () => t.resume() } };
    },
  },
  'a tween made paused, played later': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 0.3, ease: 'none', paused: true, onStart: () => log('start'), onComplete: () => log('complete') });
      const f = g.fromTo(o, { y: 5 }, { y: 50, duration: 0.2, ease: 'none', paused: true });
      return { sample: () => [o.x, o.y], at: { 4: () => t.play(), 6: () => f.play() } };
    },
  },
  'timeScale: changed while it plays': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 1, ease: 'none', onComplete: () => log('complete') });
      return { sample: () => [o.x, t.timeScale()], at: { 2: () => t.timeScale(2), 5: () => t.timeScale(0.5), 9: () => t.timeScale(4) } };
    },
  },
  'progress(1): jumps to the end': {
    step: 50,
    steps: 6,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 1, onStart: () => log('start'), onUpdate: () => log('update'), onComplete: () => log('complete') });
      const u = g.to(o, { y: 100, duration: 1, delay: 0.5, onStart: () => log('u start'), onComplete: () => log('u complete') });
      return { sample: () => [o.x, o.y, t.progress(), u.progress()], at: { 2: () => t.progress(1), 3: () => u.progress(1) } };
    },
  },
  'kill: onInterrupt, and not after the end': {
    step: 50,
    steps: 10,
    build: (g, log) => {
      const o = P();
      const t = g.to(o, { x: 100, duration: 1, ease: 'none', onInterrupt: () => log('t interrupt'), onComplete: () => log('t complete') });
      const u = g.to(o, { y: 100, duration: 0.2, ease: 'none', onInterrupt: () => log('u interrupt'), onComplete: () => log('u complete') });
      const w = g.to(o, { z: 100, duration: 0.2, delay: 0.3, ease: 'none', onInterrupt: () => log('w interrupt') });
      return { sample: () => [o.x, o.y, o.z], at: { 3: () => t.kill(), 4: () => w.kill(), 6: () => u.kill() } };
    },
  },
  'overwrite: true kills the other tweens of the target': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const o = P();
      g.to(o, { x: 100, y: 100, duration: 1, ease: 'none', onInterrupt: () => log('first interrupt'), onComplete: () => log('first complete') });
      return {
        sample: () => [o.x, o.y, g.getTweensOf(o).length],
        at: { 3: () => g.to(o, { x: -100, duration: 0.3, ease: 'none', overwrite: true, onComplete: () => log('second complete') }) },
      };
    },
  },
  'overwrite: fromTo with overwrite at the root': {
    step: 50,
    steps: 12,
    build: (g) => {
      const o = P();
      g.fromTo(o, { alpha: 0 }, { alpha: 1, duration: 0.5, ease: 'none' });
      return { sample: () => [o.alpha, g.getTweensOf(o).length], at: { 4: () => g.fromTo(o, { alpha: 0.9 }, { alpha: 0.1, duration: 0.2, ease: 'none', overwrite: true }) } };
    },
  },
  'no overwrite: the later tween wins the frame': {
    step: 50,
    steps: 14,
    build: (g) => {
      const o = P();
      g.to(o, { x: 100, duration: 0.6, ease: 'none' });
      return { sample: () => [o.x], at: { 3: () => g.to(o, { x: -100, duration: 0.2, ease: 'none' }) } };
    },
  },
  'killTweensOf: one target of two': {
    step: 50,
    steps: 12,
    build: (g, log) => {
      const a = P();
      const b = P();
      g.to([a, b], { x: 100, duration: 0.5, ease: 'none', onInterrupt: () => log('interrupt'), onComplete: () => log('complete') });
      g.to(a, { y: 100, duration: 0.5, ease: 'none', onInterrupt: () => log('a interrupt') });
      return { sample: () => [a.x, a.y, b.x, +g.isTweening(b)], at: { 3: () => g.killTweensOf(a) } };
    },
  },
  'killTweensOf: inside a timeline, the rest plays on': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const a = P();
      const b = P();
      const tl = g.timeline({ onComplete: () => log('complete'), onInterrupt: () => log('interrupt') });
      tl.to(a, { x: 100, duration: 0.3, ease: 'none' }).to(b, { x: 100, duration: 0.3, ease: 'none' }).to(a, { y: 100, duration: 0.2, ease: 'none' }, 0.1);
      return { sample: () => [a.x, a.y, b.x, tl.duration(), tl.progress()], at: { 2: () => g.killTweensOf(a) } };
    },
  },
  'isTweening: only while it plays': {
    step: 50,
    steps: 12,
    build: (g) => {
      const o = P();
      const p = P();
      g.to(o, { x: 1, duration: 0.2, delay: 0.15 });
      const tl = g.timeline({ paused: true });
      tl.to(p, { x: 1, duration: 0.2 });
      return { sample: () => [+g.isTweening(o), +g.isTweening(p), g.getTweensOf(o).length, g.getTweensOf(p).length], at: { 5: () => tl.play() } };
    },
  },

  'timeline: every way to place a child': {
    step: 50,
    steps: 26,
    build: (g, log) => {
      const a = P();
      const b = P();
      const tl = g.timeline({ onStart: () => log('start'), onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, onComplete: () => log('a.x') })
        .to(b, { x: 50, duration: 0.3, ease: 'back.out(1.7)' }, '<0.1')
        .to(a, { y: 10, duration: 0.1 }, '+=0.05')
        .fromTo(b, { y: -10 }, { y: 10, duration: 0.2 }, 0.05)
        .set(a, { z: 1 }, 0.3)
        .call(() => log('call'), [], 0.25)
        .addLabel('ready', 0.4)
        .to(a, { z: 5, duration: 0.2 }, 'ready')
        .to(b, { z: 2, duration: 0.1 }, 'ready+=0.1')
        .to(a, { x: 0, duration: 0.1 }, '>')
        .to(b, { x: 0, duration: 0.1 }, '-=0.05')
        .to(a, { alpha: 0, duration: 0.1 }, '<')
        .to(b, { alpha: 0, duration: 0.1 }, '>0.05')
        .to(a, { y: 0, duration: 0.1 }, '<-0.05')
        .call(() => log('last call'));
      return { sample: () => [a.x, a.y, a.z, a.alpha, b.x, b.y, b.z, b.alpha, tl.duration(), tl.totalDuration(), tl.progress(), tl.time(), +tl.isActive()] };
    },
  },
  'timeline: made paused, played later': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const b = { x: 3, y: 4 };
      const tl = g.timeline({ paused: true, onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' })
        .fromTo(b, { x: -5 }, { x: 5, duration: 0.2, ease: 'none' }, 0.3)
        .fromTo(b, { y: -5 }, { y: 5, duration: 0.2, ease: 'none', immediateRender: false }, 0.3)
        .from(a, { y: 40, duration: 0.2, ease: 'none' }, 0.1)
        .set(a, { z: 9 }, 0.2)
        .call(() => log('call'), [], 0.1);
      return { sample: () => [a.x, a.y, a.z, b.x, b.y, tl.progress(), +tl.paused(), +tl.isActive()], at: { 3: () => tl.play() } };
    },
  },
  'timeline: set and call at 0 wait for the first frame': {
    step: 50,
    steps: 6,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline();
      tl.set(a, { x: 5 })
        .call(() => log('call at 0'))
        .set(a, { y: 6, immediateRender: true }, 0.1)
        .to(a, { z: 1, duration: 0 }, 0.1)
        .to(a, { alpha: 0, duration: 0 });
      return { sample: () => [a.x, a.y, a.z, a.alpha, tl.duration()] };
    },
  },
  'timeline: relative values start from where the tween before left it': {
    step: 50,
    steps: 14,
    build: (g) => {
      const o = P();
      const tl = g.timeline();
      tl.to(o, { x: 100, duration: 0.2, ease: 'none' }).to(o, { x: '+=50', y: '-=20', duration: 0.2, ease: 'none' }).to(o, { x: '-=150', duration: 0.2, ease: 'power2.in' });
      return { sample: () => [o.x, o.y] };
    },
  },
  'timeline: from with a stagger': {
    step: 40,
    steps: 16,
    build: (g, log) => {
      const a = { y: 10, alpha: 1 };
      const b = { y: 20, alpha: 1 };
      const c = { y: 30, alpha: 1 };
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.from([a, b, c], { y: '+=40', alpha: 0, duration: 0.2, stagger: 0.05, ease: 'power2.out', onComplete: () => log('stagger complete') }, 0.1);
      return { sample: () => [a.y, a.alpha, b.y, b.alpha, c.y, c.alpha, tl.duration()] };
    },
  },
  'stagger: at the root': {
    step: 40,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const b = P();
      const c = P();
      const t = g.to([a, b, c], { x: 10, duration: 0.2, stagger: 0.1, ease: 'power1.inOut', delay: 0.05, onStart: () => log('start'), onComplete: () => log('complete') });
      return { sample: () => [a.x, b.x, c.x, t.duration(), t.progress()] };
    },
  },
  'stagger: fromTo on a timeline': {
    step: 40,
    steps: 16,
    build: (g) => {
      const a = P();
      const b = P();
      const c = P();
      const tl = g.timeline();
      tl.to(a, { z: 1, duration: 0.1 }).fromTo([a, b, c], { x: -10, alpha: 0 }, { x: 10, alpha: 1, duration: 0.2, stagger: 0.06, ease: 'back.out(2)' }, '<0.05');
      return { sample: () => [a.x, a.alpha, b.x, b.alpha, c.x, c.alpha, tl.duration()] };
    },
  },
  'stagger: every target loops on its own': {
    step: 50,
    steps: 30,
    build: (g) => {
      const a = P();
      const b = P();
      const c = P();
      const t = g.to([a, b, c], { alpha: 0.2, duration: 0.2, ease: 'sine.inOut', stagger: { each: 0.05, repeat: -1, yoyo: true } });
      return { sample: () => [a.alpha, b.alpha, c.alpha, +g.isTweening(a)], at: { 24: () => t.kill() } };
    },
  },
  'stagger: killTweensOf one of its targets': {
    step: 40,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const b = P();
      const c = P();
      g.to([a, b, c], { x: 10, duration: 0.3, stagger: 0.1, ease: 'none', onComplete: () => log('complete'), onInterrupt: () => log('interrupt') });
      return { sample: () => [a.x, b.x, c.x], at: { 3: () => g.killTweensOf(b) } };
    },
  },
  'stagger: killTweensOf its last target': {
    step: 40,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const b = P();
      const c = P();
      const t = g.to([a, b, c], { x: 10, duration: 0.3, stagger: 0.1, ease: 'none', onComplete: () => log('complete'), onInterrupt: () => log('interrupt') });
      return { sample: () => [a.x, b.x, c.x, t.duration(), t.progress()], at: { 4: () => g.killTweensOf(c) } };
    },
  },
  'stagger: killTweensOf every target': {
    step: 40,
    steps: 8,
    build: (g, log) => {
      const a = P();
      const b = P();
      g.to([a, b], { x: 10, duration: 0.3, stagger: 0.1, ease: 'none', onComplete: () => log('complete'), onInterrupt: () => log('interrupt') });
      return { sample: () => [a.x, b.x, g.getTweensOf(a).length], at: { 3: () => g.killTweensOf([a, b]) } };
    },
  },
  'timeline: repeats for ever, with a delay and a repeat delay': {
    step: 50,
    steps: 40,
    build: (g, log) => {
      const a = P();
      const b = { x: 7, y: 8 };
      const tl = g.timeline({ repeat: -1, repeatDelay: 0.15, delay: 0.1 });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' })
        .set(a, { y: 5 }, 0.1)
        .call(() => log('call'), [], 0.25)
        .fromTo(b, { x: -5 }, { x: 5, duration: 0.2, ease: 'none' }, 0.2)
        .fromTo(b, { y: -5 }, { y: 5, duration: 0.2, ease: 'none', immediateRender: false }, 0.2)
        .to(a, { x: '+=20', z: 3, duration: 0.1, ease: 'none' });
      return { sample: () => [a.x, a.y, a.z, b.x, b.y, tl.duration(), tl.repeat(), tl.progress()] };
    },
  },
  'timeline: repeats twice': {
    step: 50,
    steps: 24,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ repeat: 2, onStart: () => log('start'), onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none', onStart: () => log('child start'), onComplete: () => log('child complete') })
        .call(() => log('call'))
        .set(a, { y: 1 })
        .to(a, { y: 10, duration: 0.1, ease: 'none' });
      return { sample: () => [a.x, a.y, tl.duration(), tl.totalDuration(), tl.progress(), tl.totalProgress()] };
    },
  },
  'timeline: a loop built from sets, calls and tweens of one pose': {
    step: 50,
    steps: 40,
    build: (g, log) => {
      const pose = { x: 0, y: 0, scale: 1, angle: 0 };
      const tl = g.timeline({ repeat: -1 });
      tl.call(() => log('beat'), [], 0);
      tl.set(pose, { scale: 1.2 }, 0);
      tl.to(pose, { scale: 1, duration: 0.3, ease: 'power2.out' }, 0);
      tl.to(pose, { y: -12, duration: 0.2, ease: 'sine.inOut' }, 0.1);
      tl.to(pose, { y: 0, duration: 0.2, ease: 'sine.inOut' }, 0.3);
      tl.to(pose, { angle: 8, duration: 0.15, ease: 'back.out(1.8)' }, 0.2);
      tl.to(pose, { angle: 0, duration: 0.15, ease: 'power2.in' }, 0.35);
      if (tl.duration() < 0.7) tl.set({}, {}, 0.7);
      return { sample: () => [pose.x, pose.y, pose.scale, pose.angle, tl.duration()] };
    },
  },
  'timeline: progress(1) on a paused one, and totalProgress(1) quietly': {
    step: 50,
    steps: 6,
    build: (g, log) => {
      const a = P();
      const b = P();
      const one = g.timeline({ paused: true, onComplete: () => log('one complete') });
      one.to(a, { x: 100, duration: 0.5, onComplete: () => log('one child') }).call(() => log('one call'), [], 0.2);
      const two = g.timeline({ onComplete: () => log('two complete') });
      two.to(b, { x: 100, duration: 0.5, onComplete: () => log('two child') }).call(() => log('two call'), [], 0.4);
      return {
        sample: () => [a.x, b.x, one.progress(), two.progress(), one.totalProgress(), two.totalProgress()],
        at: { 1: () => one.progress(1), 2: () => two.totalProgress(1, true) },
      };
    },
  },
  'timeline: timeScale': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.4, ease: 'none' }).to(a, { y: 100, duration: 0.4, ease: 'none' });
      tl.timeScale(2);
      return { sample: () => [a.x, a.y, tl.timeScale(), tl.progress()], at: { 3: () => tl.timeScale(0.5) } };
    },
  },
  'timeline: time() and seek() forward': {
    step: 50,
    steps: 8,
    build: (g, log) => {
      const a = P();
      const b = P();
      const one = g.timeline({ paused: true });
      one.to(a, { x: 100, duration: 0.4, ease: 'none', onComplete: () => log('one child') }).call(() => log('one call'), [], 0.1);
      const two = g.timeline({ paused: true });
      two.to(b, { x: 100, duration: 0.4, ease: 'none', onComplete: () => log('two child') }).call(() => log('two call'), [], 0.1);
      return {
        sample: () => [a.x, b.x, one.time(), two.time()],
        at: { 1: () => one.time(0.2), 2: () => two.seek(0.2), 3: () => one.time(0.4), 4: () => two.seek(0.4), 5: () => one.play(), 6: () => two.play() },
      };
    },
  },
  'timeline: time() back shows the earlier pose': {
    step: 50,
    steps: 10,
    build: (g) => {
      const a = P();
      const b = { x: 3, y: 4 };
      const tl = g.timeline({ paused: true });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' })
        .set(a, { y: 5 }, 0.1)
        .fromTo(b, { x: -5 }, { x: 5, duration: 0.2, ease: 'none' }, 0.2)
        .to(a, { x: 0, z: 9, duration: 0.2, ease: 'none' });
      return {
        sample: () => [a.x, a.y, a.z, b.x, tl.time(), tl.progress()],
        at: { 0: () => tl.time(0.5), 1: () => tl.time(0.15), 2: () => tl.time(0.05), 3: () => tl.seek(0.3), 4: () => tl.time(0), 5: () => tl.play(), 8: () => tl.play(0) },
      };
    },
  },
  'timeline: one timeline on another': {
    step: 50,
    steps: 20,
    build: (g, log) => {
      const a = P();
      const b = P();
      const c = P();
      const one = g.timeline({ onComplete: () => log('one complete') });
      one.to(a, { x: 100, duration: 0.2, ease: 'none' }).call(() => log('one call'));
      const two = g.timeline({ onStart: () => log('two start'), onComplete: () => log('two complete') });
      two.to(b, { x: 100, duration: 0.2, ease: 'none' }).fromTo(b, { y: 5 }, { y: 50, duration: 0.1, ease: 'none' });
      const three = g.timeline();
      three.to(c, { x: 100, duration: 0.3, ease: 'power2.in' });
      const all = g.timeline({ onComplete: () => log('all complete') });
      all.add(one, 0).add(two, 0.12).add(three, '<0.05').add(() => log('fn'), '+=0.1');
      return { sample: () => [a.x, b.x, b.y, c.x, all.duration(), all.progress(), one.progress(), +two.isActive()] };
    },
  },
  'timeline: an empty set makes it longer': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 1, duration: 0.2 });
      tl.set({}, {}, 0.5);
      return { sample: () => [a.x, tl.duration(), tl.progress()] };
    },
  },
  'timeline: killed in the middle': {
    step: 50,
    steps: 10,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete'), onInterrupt: () => log('interrupt') });
      tl.to(a, { x: 100, duration: 0.5, ease: 'none', onInterrupt: () => log('child interrupt') }).call(() => log('call'), [], 0.4);
      return { sample: () => [a.x, g.getTweensOf(a).length], at: { 4: () => tl.kill() } };
    },
  },
  'timeline: calls and ends that share a time fire in order': {
    step: 50,
    steps: 10,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onStart: () => log('tl start'), onUpdate: () => log('tl update'), onComplete: () => log('tl complete') });
      tl.call(() => log('call 1'), [], 0.2)
        .to(a, { x: 1, duration: 0.2, onStart: () => log('x start'), onComplete: () => log('x complete') }, 0)
        .call(() => log('call 2'), [], 0.2)
        .to(a, { y: 1, duration: 0.1, onStart: () => log('y start'), onComplete: () => log('y complete') }, 0.2)
        .call(() => log('call 3'), [], 0.3)
        .call(() => log('call 0'), [], 0);
      return { sample: () => [a.x, a.y] };
    },
  },
  'timeline: empty, with an onComplete': {
    step: 50,
    steps: 4,
    build: (g, log) => {
      const tl = g.timeline({ onComplete: () => log('complete') });
      const later = g.timeline({ paused: true, onComplete: () => log('later complete') });
      return { sample: () => [tl.duration(), tl.progress(), later.progress()], at: { 2: () => later.play() } };
    },
  },
  'timeline: a child added after it ended plays on': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' });
      return { sample: () => [a.x, a.y, tl.duration(), tl.progress()], at: { 7: () => tl.to(a, { y: 100, duration: 0.2, ease: 'none' }) } };
    },
  },
  'timeline: children added while it plays': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.6, ease: 'none' });
      return {
        sample: () => [a.x, a.y, a.z, tl.duration()],
        at: { 3: () => tl.to(a, { y: 100, duration: 0.2, ease: 'none' }, 0.1), 5: () => tl.fromTo(a, { z: 10 }, { z: 20, duration: 0.2, ease: 'none' }) },
      };
    },
  },
  'timeline: a tween on it repeats and yoyos': {
    step: 50,
    steps: 20,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.1, repeat: 3, yoyo: true, ease: 'none', onComplete: () => log('wobble complete') }).to(a, { y: 100, duration: 0.2, ease: 'none' });
      return { sample: () => [a.x, a.y, tl.duration()] };
    },
  },
  'timeline: paused and resumed in the middle': {
    step: 50,
    steps: 18,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.4, ease: 'none' }).call(() => log('call'), [], 0.3);
      return { sample: () => [a.x, tl.progress(), +tl.paused()], at: { 3: () => tl.pause(), 8: () => tl.play() } };
    },
  },
  'timeline: play(0) after it ended': {
    step: 50,
    steps: 18,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' }).call(() => log('call'), [], 0.1);
      return { sample: () => [a.x, tl.progress()], at: { 8: () => tl.play(0) } };
    },
  },
  'timeline: a delay': {
    step: 50,
    steps: 12,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ delay: 0.2, onStart: () => log('start'), onComplete: () => log('complete') });
      tl.fromTo(a, { x: 10 }, { x: 100, duration: 0.2, ease: 'none' });
      return { sample: () => [a.x, tl.progress(), +tl.isActive()] };
    },
  },
  'timeline: eventCallback replaces a callback': {
    step: 50,
    steps: 8,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('first') });
      tl.to(a, { x: 1, duration: 0.2 });
      const before = tl.eventCallback('onComplete');
      tl.eventCallback('onComplete', () => {
        log('second');
        before();
      });
      const t = g.to(a, { y: 1, duration: 0.2 });
      t.eventCallback('onComplete', () => log('tween'));
      const none = g.to(a, { z: 1, duration: 0.2, onComplete: () => log('never') });
      none.eventCallback('onComplete', null);
      return { sample: () => [a.x, +(tl.eventCallback('onInterrupt') === undefined)] };
    },
  },
  'made in a callback: tweens, calls and sets chained from onComplete': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const b = P();
      g.to(a, {
        x: 100,
        duration: 0.2,
        ease: 'none',
        onComplete: () => {
          log('first');
          g.set(a, { z: 7 });
          g.to(a, { y: 100, duration: 0.2, ease: 'none', onComplete: () => log('second') });
          g.fromTo(b, { x: 50 }, { x: 0, duration: 0.2, ease: 'none' });
          g.delayedCall(0.1, () => log('called'));
          g.delayedCall(0, () => log('called at once'));
        },
      });
      g.to(b, { y: 10, duration: 0.6, ease: 'none' });
      return { sample: () => [a.x, a.y, a.z, b.x, b.y] };
    },
  },
  'made in a callback: a timeline built and played from a call': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline();
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' }).call(() => {
        const next = g.timeline({ onComplete: () => log('next complete') });
        next.fromTo(a, { y: 10 }, { y: 100, duration: 0.2, ease: 'none' }).to(a, { z: 5, duration: 0.1, ease: 'none' }, '<0.1');
      });
      return { sample: () => [a.x, a.y, a.z] };
    },
  },
  'killed from a callback: itself, its timeline, another tween': {
    step: 50,
    steps: 12,
    build: (g, log) => {
      const a = P();
      const b = P();
      const c = P();
      let frames = 0;
      const self = g.to(a, { x: 100, duration: 1, ease: 'none', onUpdate: () => void (++frames === 3 && self.kill()), onInterrupt: () => log('self interrupt') });
      const tl = g.timeline({ onInterrupt: () => log('tl interrupt'), onComplete: () => log('tl complete') });
      tl.to(b, { x: 100, duration: 0.4, ease: 'none' })
        .call(() => tl.kill(), [], 0.2)
        .to(b, { y: 100, duration: 0.2, ease: 'none' }, 0.2);
      const other = g.to(c, { x: 100, duration: 1, ease: 'none', onInterrupt: () => log('other interrupt') });
      g.delayedCall(0.3, () => other.kill());
      g.delayedCall(0.4, () => g.killTweensOf(c));
      g.to(c, { y: 100, duration: 1, ease: 'none', onInterrupt: () => log('c.y interrupt') });
      return { sample: () => [a.x, b.x, b.y, c.x, c.y] };
    },
  },
  'timeline: paused from its own call, played on later': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' })
        .call(() => {
          log('hold');
          tl.pause();
        })
        .to(a, { y: 100, duration: 0.2, ease: 'none' })
        .call(() => log('after'), [], '<');
      return { sample: () => [a.x, a.y, tl.progress(), +tl.paused()], at: { 9: () => tl.play() } };
    },
  },
  'timeline: a child with a delay, and a call with arguments': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline();
      tl.to(a, { x: 100, duration: 0.2, delay: 0.1, ease: 'none' })
        .to(a, { y: 100, duration: 0.2, delay: 0.05, ease: 'none' }, '<')
        .call((one: number, two: string) => log(`call ${one} ${two}`), [1, 'two'], 0.15)
        .to(a, { z: 1, duration: 0.1, ease: 'none' });
      return { sample: () => [a.x, a.y, a.z, tl.duration()] };
    },
  },
  'timeline: two fromTo of one property': {
    step: 50,
    steps: 14,
    build: (g) => {
      const a = { x: 1, y: 1 };
      const tl = g.timeline();
      tl.fromTo(a, { x: 10 }, { x: 20, duration: 0.2, ease: 'none' }).fromTo(a, { x: 30 }, { x: 40, duration: 0.2, ease: 'none' }, 0.3);
      tl.fromTo(a, { y: 10 }, { y: 20, duration: 0.2, ease: 'none' }).fromTo(a, { y: 30 }, { y: 40, duration: 0.2, ease: 'none', immediateRender: false }, 0.3);
      return { sample: () => [a.x, a.y] };
    },
  },
  'timeline: a tween that repeats for ever, and what is placed after it': {
    step: 50,
    steps: 16,
    build: (g) => {
      const a = P();
      const b = P();
      const tl = g.timeline();
      tl.to(a, { x: 100, duration: 0.2, repeat: -1, yoyo: true, ease: 'none' }, 0.1).to(b, { x: 100, duration: 0.2, ease: 'none' }).to(b, { y: 100, duration: 0.2, ease: 'none' }, '<0.1');
      return { sample: () => [a.x, b.x, b.y, tl.duration() > 1e9 ? 1 : 0] };
    },
  },
  'timeline: a child killed while it plays': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' });
      const long = g.to(a, { y: 100, duration: 0.6, ease: 'none', onInterrupt: () => log('long interrupt') });
      tl.add(long, 0);
      return { sample: () => [a.x, a.y, tl.duration(), tl.progress()], at: { 6: () => long.kill() } };
    },
  },
  'timeline: play() after the end changes nothing': {
    step: 50,
    steps: 10,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 0.2, ease: 'none' });
      const t = g.to(a, { y: 100, duration: 0.2, ease: 'none', onComplete: () => log('tween complete') });
      return { sample: () => [a.x, a.y, tl.progress(), +tl.isActive()], at: { 6: () => (tl.play(), t.play()), 7: () => (tl.pause(), tl.resume()) } };
    },
  },
  'to: reads where its target is when it starts, not when it is made': {
    step: 50,
    steps: 12,
    build: (g) => {
      const o = P();
      g.to(o, { x: 100, y: '+=10', duration: 0.2, delay: 0.2, ease: 'none' });
      return { sample: () => [o.x, o.y], at: { 2: () => ((o.x = 50), (o.y = 5)) } };
    },
  },
  'timeline: only calls and sets at 0': {
    step: 50,
    steps: 4,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ onStart: () => log('start'), onComplete: () => log('complete') });
      tl.call(() => log('one'))
        .set(a, { x: 1 })
        .call(() => log('two'));
      const paused = g.timeline({ paused: true, onComplete: () => log('paused complete') });
      paused.call(() => log('three')).set(a, { y: 1 });
      return { sample: () => [a.x, a.y, tl.duration()], at: { 2: () => paused.play() } };
    },
  },
  'timeline: the motion rig pattern, played then skipped': {
    step: 50,
    steps: 12,
    build: (g, log) => {
      const pose = { x: 0, y: 0, scale: 1 };
      const tl = g.timeline({ repeat: 0 });
      tl.call(() => log('cue'), [], 0);
      tl.set(pose, { scale: 0 }, 0);
      tl.to(pose, { scale: 1, duration: 0.3, ease: 'back.out(1.8)' }, 0);
      tl.to(pose, { y: -30, duration: 0.2, ease: 'power2.out' }, 0.3);
      tl.call(() => log('land'), [], 0.5);
      tl.to(pose, { y: 0, duration: 0.2, ease: 'power2.in' }, 0.5);
      tl.eventCallback('onComplete', () => log('complete'));
      return { sample: () => [pose.x, pose.y, pose.scale, tl.progress()], at: { 4: () => tl.progress(1) } };
    },
  },
  'paused: jumped quietly to the end and killed, without ever playing': {
    step: 50,
    steps: 4,
    build: (g, log) => {
      const a = P();
      const b = { x: 3, y: 4 };
      const tl = g.timeline({ paused: true, onComplete: () => log('complete'), onInterrupt: () => log('interrupt') });
      tl.fromTo(a, { alpha: 0 }, { alpha: 1, duration: 0.3 })
        .to(a, { x: 100, duration: 0.3, onComplete: () => log('child') }, '<0.1')
        .set(b, { x: 9 }, 0.2)
        .from(b, { y: 40, duration: 0.2 }, 0.1)
        .call(() => log('call'), [], 0.2);
      const t = g.to(a, { y: 50, duration: 0.5, paused: true, onComplete: () => log('tween complete') });
      return {
        sample: () => [a.alpha, a.x, a.y, b.x, b.y, tl.totalProgress(), t.totalProgress(), g.getTweensOf(a).length],
        at: { 1: () => (tl.totalProgress(1, true).kill(), t.totalProgress(1, true).kill()) },
      };
    },
  },
  'paused: given a speed, then played': {
    step: 50,
    steps: 16,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ paused: true });
      tl.to(a, { x: 100, duration: 0.4, ease: 'none' }).call(() => log('call'), [], 0.2);
      const t = g.to(a, { y: 100, duration: 0.4, ease: 'none', paused: true });
      const done = (name: string, anim: any): void => {
        const own = anim.eventCallback('onComplete');
        anim.eventCallback('onComplete', () => {
          own?.();
          log(name);
        });
      };
      return {
        sample: () => [a.x, a.y, tl.totalDuration(), tl.totalProgress(), t.totalProgress()],
        at: {
          2: () => {
            tl.timeScale(1 / 0.4);
            done('timeline', tl);
            tl.play();
          },
          3: () => {
            t.timeScale(0.5);
            done('tween', t);
            t.play();
          },
        },
      };
    },
  },
  'paused: jumped to the end while it plays, with and without callbacks': {
    step: 50,
    steps: 6,
    build: (g, log) => {
      const a = P();
      const b = P();
      const loud = g.timeline({ paused: true, onComplete: () => log('loud complete') });
      loud.to(a, { x: 100, duration: 0.5, ease: 'none' }).call(() => log('loud call'), [], 0.4);
      const quiet = g.timeline({ paused: true, onComplete: () => log('quiet complete') });
      quiet.to(b, { x: 100, duration: 0.5, ease: 'none' }).call(() => log('quiet call'), [], 0.4);
      loud.play();
      quiet.play();
      return { sample: () => [a.x, b.x, loud.totalProgress(), quiet.totalProgress()], at: { 2: () => (loud.totalProgress(1, false), quiet.totalProgress(1, true)), 3: () => (loud.kill(), quiet.kill()) } };
    },
  },
  'paused: a timeline with no length finished with progress(1)': {
    step: 50,
    steps: 4,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ paused: true, onComplete: () => log('complete'), onInterrupt: () => log('interrupt') });
      tl.set(a, { x: 5 })
        .call(() => log('call'))
        .fromTo(a, { y: 1 }, { y: 2, duration: 0 });
      const empty = g.timeline({ paused: true, onComplete: () => log('empty complete') });
      return {
        sample: () => [a.x, a.y, tl.duration(), tl.progress(), empty.progress()],
        at: { 1: () => (tl.progress(1).kill(), empty.progress(1).kill()) },
      };
    },
  },
  'paused: played from 0 at a speed, the way a transition plays its timeline': {
    step: 50,
    steps: 14,
    build: (g, log) => {
      const a = { x: 3, y: 4, alpha: 1 };
      const tl = g.timeline({ paused: true });
      tl.fromTo(a, { alpha: 0 }, { alpha: 1, duration: 0.3, ease: 'none' })
        .from(a, { y: '-=260', duration: 0.6, ease: 'back.out(1.4)' }, 0)
        .to(a, { x: 100, duration: 0.2, ease: 'power3.out' }, '+=0.1')
        .call(() => log('call'), [], 0.5);
      return {
        sample: () => [a.x, a.y, a.alpha, tl.progress()],
        at: {
          2: () => {
            tl.eventCallback('onComplete', () => log('resolved'));
            tl.timeScale(1 / 0.4).play(0);
          },
        },
      };
    },
  },
  'timeline: no length, repeated with a repeat delay': {
    step: 25,
    steps: 22,
    build: (g, log) => {
      const a = P();
      const alone = g.timeline({ repeat: 2, repeatDelay: 0.1 }).call(() => log('alone'));
      const inner = g.timeline({ repeat: 2, repeatDelay: 0.1 }).set(a, { y: '+=1' }).call(() => log('inner'));
      const outer = g.timeline({ onComplete: () => log('outer complete') });
      outer.add(inner, 0.2).to(a, { x: 10, duration: 0.1, ease: 'none' });
      return { sample: () => [alone.duration(), alone.totalDuration(), inner.totalDuration(), outer.duration(), a.x, a.y] };
    },
  },
  'killed, then moved to its end by hand': {
    step: 100,
    steps: 7,
    build: (g, log) => {
      const a = P();
      const b = P();
      const tl = g.timeline({ onComplete: () => log('timeline complete'), onInterrupt: () => log('timeline interrupt') });
      tl.to(a, { x: 100, duration: 1, ease: 'none', onComplete: () => log('x complete') }).call(() => log('call'), [], 0.5);
      const t = g.to(b, { y: 100, duration: 1, ease: 'none', onComplete: () => log('y complete'), onInterrupt: () => log('y interrupt') });
      return { sample: () => [a.x, b.y, tl.progress(), t.progress()], at: { 2: () => (tl.kill(), t.kill()), 4: () => (tl.progress(1), t.progress(1)) } };
    },
  },
  'timeline: repeated with a repeat delay, jumped to its very end': {
    step: 100,
    steps: 6,
    build: (g, log) => {
      const a = P();
      const tl = g.timeline({ repeat: 1, repeatDelay: 0.3, onComplete: () => log('complete') });
      tl.to(a, { x: 100, duration: 1, ease: 'none', onStart: () => log('x start'), onComplete: () => log('x complete') }).call(() => log('call'), [], 0.5);
      return { sample: () => [a.x, tl.totalProgress()], at: { 2: () => tl.totalProgress(1) } };
    },
  },
} satisfies Record<string, Scene>);
