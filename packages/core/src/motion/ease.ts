// Easing curves for the kit's tweener, by name.
//
// The names are the ones GSAP made common, so a config written for it (and motion-style.json,
// whose ease tokens are in that notation) reads the same here: `none` / `linear`, `power0` to
// `power4` (also `quad`, `cubic`, `quart`, `quint`, `strong`), `sine`, `expo`, `circ`, `back`,
// `elastic`, `bounce`, each with `.in`, `.out` or `.inOut` (a bare name is `.out`), and
// `steps(n)`. `back` takes an overshoot (`back.out(1.7)`), `elastic` an amplitude and a period
// (`elastic.out(1, 0.4)`). An ease may also be a function of 0..1.
//
// The curves are the same formulas, written the same way, so the numbers match to the last bit.
// A name this file cannot read throws when the tween is made, not in the middle of it.

/** An easing curve: time 0..1 in, eased progress out. */
export type EaseFunction = (t: number) => number;
/** A curve, or its name (see the top of this file). */
export type Ease = string | EaseFunction;

/** What a tween runs on when it names no ease. */
export const DEFAULT_EASE = 'power1.out';

const TINY = 1e-8;
const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

type Trio = { in: EaseFunction; out: EaseFunction; inOut: EaseFunction };

const fromIn = (easeIn: EaseFunction, out?: EaseFunction, inOut?: EaseFunction): Trio => ({
  in: easeIn,
  out: out ?? ((p) => 1 - easeIn(1 - p)),
  inOut: inOut ?? ((p) => (p < 0.5 ? easeIn(p * 2) / 2 : 1 - easeIn((1 - p) * 2) / 2)),
});

const inOutFromOut =
  (out: EaseFunction): EaseFunction =>
  (p) =>
    p < 0.5 ? (1 - out(1 - p * 2)) / 2 : 0.5 + out((p - 0.5) * 2) / 2;

const power = (n: number): Trio =>
  fromIn(
    n === 1 ? (p) => p : (p) => Math.pow(p, n),
    (p) => 1 - Math.pow(1 - p, n),
    (p) => (p < 0.5 ? Math.pow(p * 2, n) / 2 : 1 - Math.pow((1 - p) * 2, n) / 2),
  );

function back(type: 'in' | 'out' | 'inOut', overshoot = 1.70158): EaseFunction {
  const out: EaseFunction = (p) => (p ? --p * p * ((overshoot + 1) * p + overshoot) + 1 : 0);
  return type === 'out' ? out : type === 'in' ? (p) => 1 - out(1 - p) : inOutFromOut(out);
}

function elastic(type: 'in' | 'out' | 'inOut', amplitude?: number, period?: number): EaseFunction {
  const a = amplitude ?? Number.NaN;
  const p1 = a >= 1 ? a : 1;
  let p2 = (period || (type !== 'inOut' ? 0.3 : 0.45)) / (a < 1 ? a : 1);
  const p3 = (p2 / TAU) * (Math.asin(1 / p1) || 0);
  const out: EaseFunction = (p) => (p === 1 ? 1 : p1 * Math.pow(2, -10 * p) * Math.sin((p - p3) * p2) + 1);
  const ease: EaseFunction = type === 'out' ? out : type === 'in' ? (p) => 1 - out(1 - p) : inOutFromOut(out);
  p2 = TAU / p2;
  return ease;
}

const bounceOut: EaseFunction = (() => {
  const n = 7.5625;
  const c = 2.75;
  const n1 = 1 / c;
  const n2 = 2 * n1;
  const n3 = 2.5 * n1;
  return (p: number): number =>
    p < n1 ? n * p * p : p < n2 ? n * Math.pow(p - 1.5 / c, 2) + 0.75 : p < n3 ? n * (p -= 2.25 / c) * p + 0.9375 : n * Math.pow(p - 2.625 / c, 2) + 0.984375;
})();

function steps(count = 1): EaseFunction {
  const p1 = 1 / count;
  const p2 = count + 1;
  const max = 1 - TINY;
  return (p) => ((p2 * Math.min(max, Math.max(0, p))) | 0) * p1;
}

const linear: EaseFunction = (p) => p;

function families(): Record<string, Trio> {
  const p1 = power(2);
  const p2 = power(3);
  const p3 = power(4);
  const p4 = power(5);
  return {
    power0: power(1),
    power1: p1,
    quad: p1,
    power2: p2,
    cubic: p2,
    power3: p3,
    quart: p3,
    power4: p4,
    quint: p4,
    strong: p4,
    sine: fromIn((p) => (p === 1 ? 1 : -Math.cos(p * HALF_PI) + 1)),
    expo: fromIn((p) => Math.pow(2, 10 * (p - 1)) * p + p * p * p * p * p * p * (1 - p)),
    circ: fromIn((p) => -(Math.sqrt(1 - p * p) - 1)),
    bounce: fromIn((p) => 1 - bounceOut(1 - p), bounceOut),
  };
}

let table: Record<string, Trio> | undefined;
let cache: Map<string, EaseFunction> | undefined;

const NAME = /^([a-z0-9]+)(?:\.(in|out|inOut))?(?:\(([^)]*)\))?$/;

function parse(name: string): EaseFunction | null {
  if (name === 'none' || name === 'linear') return linear;
  const m = NAME.exec(name);
  if (!m) return null;
  const family = m[1]!;
  const type = (m[2] ?? 'out') as 'in' | 'out' | 'inOut';
  const args = m[3] === undefined ? [] : m[3].split(',').map((s) => Number(s));
  if (args.some((n) => Number.isNaN(n))) return null;
  if (family === 'steps') return m[2] === undefined && args.length <= 1 ? steps(args[0]) : null;
  if (family === 'back') return args.length <= 1 ? back(type, args[0]) : null;
  if (family === 'elastic') return args.length <= 2 ? elastic(type, args[0], args[1]) : null;
  if (args.length || m[3] !== undefined) return null;
  return (table ??= families())[family]?.[type] ?? null;
}

/** The function behind an ease. Throws on a name it cannot read. */
export function resolveEase(ease: Ease | undefined): EaseFunction {
  if (typeof ease === 'function') return ease;
  const name = ease ?? DEFAULT_EASE;
  if (typeof name !== 'string') throw new Error(`motion: an ease is a name or a function, got ${typeof name}`);
  cache ??= new Map();
  let fn = cache.get(name);
  if (!fn) {
    const parsed = parse(name);
    if (!parsed) {
      throw new Error(
        `motion: unknown ease "${name}". Use none, power1 to power4, sine, expo, circ, back, elastic or bounce with .in, .out or .inOut, steps(n), or a function.`,
      );
    }
    fn = parsed;
    cache.set(name, fn);
  }
  return fn;
}
