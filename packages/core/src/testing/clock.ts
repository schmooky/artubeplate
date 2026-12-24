// A virtual clock for headless rounds.
//
// A round waits in real time: `ctx.turbo.delay` is a `setTimeout`, the reels and the HUD use
// `requestAnimationFrame`, the round's length is read from `performance.now()`. A test that waited
// for those would take as long as the game does, and would time differently on every machine.
// `installVirtualClock()` puts all of them on one clock that only moves when the test says so:
// a two minute bonus plays in a few milliseconds, and "skip 300 ms into the win show" means the
// same thing on every run.
//
// It replaces the globals while it is installed and puts them back on `uninstall()`. Promise
// chains and real I/O (a dynamic import, a file read) still run for real between two timers.

type AnyFn = (...args: unknown[]) => void;

interface Timer {
  id: number;
  at: number;
  fn: AnyFn;
  args: unknown[];
  /** > 0: an interval. */
  every: number;
  frame: boolean;
}

export interface VirtualClock {
  /** Virtual milliseconds since the clock was installed. */
  now(): number;
  /** Timers waiting to fire. */
  pending(): number;
  /** Let promise chains and real I/O settle without moving the clock. */
  flush(): Promise<void>;
  /** Move the clock on by `ms`, firing every timer on the way in order. */
  advance(ms: number): Promise<void>;
  /**
   * Run timers until `done()` is true. Returns false when it still is not after `maxMs` of virtual
   * time (default ten minutes), or when nothing is left to wait for.
   */
  runUntil(done: () => boolean, opts?: { maxMs?: number }): Promise<boolean>;
  /** Put the real timers back. */
  uninstall(): void;
}

export interface VirtualClockOptions {
  /** One animation frame, ms. Default 16. */
  frameMs?: number;
}

/** One clock at a time: a second one would take the first one's timers away. */
let active = false;

const GLOBAL_KEYS = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'] as const;

/** Replace the timers, `performance.now` and `Date.now` with a clock the test moves. */
export function installVirtualClock(options: VirtualClockOptions = {}): VirtualClock {
  if (active) throw new Error('[artubeplate] a virtual clock is already installed: dispose the scenario that holds it before starting another');
  active = true;
  const g = globalThis as unknown as Record<string, unknown> & { window?: Record<string, unknown>; performance?: { now: () => number } };
  const frameMs = options.frameMs ?? 16;
  const real = {
    setTimeout: g.setTimeout as (fn: () => void, ms?: number) => unknown,
    setImmediate: g.setImmediate as ((fn: () => void) => unknown) | undefined,
    perfNow: g.performance?.now,
    dateNow: Date.now,
  };
  const saved = new Map<string, unknown>();
  const savedWindow = new Map<string, unknown>();
  const epoch = Date.now();
  const perfStart = g.performance ? g.performance.now() : 0;
  let now = 0;
  let nextId = 1;
  let installed = true;
  const timers = new Map<number, Timer>();

  const add = (fn: unknown, delay: number, args: unknown[], every: number, frame: boolean): number => {
    if (typeof fn !== 'function') return 0;
    const id = nextId++;
    timers.set(id, { id, at: now + Math.max(0, Number(delay) || 0), fn: fn as AnyFn, args, every, frame });
    return id;
  };
  const drop = (id: unknown): void => void timers.delete(Number(id));
  const fakes: Record<(typeof GLOBAL_KEYS)[number], unknown> = {
    setTimeout: (fn: unknown, ms?: number, ...args: unknown[]) => add(fn, ms ?? 0, args, 0, false),
    clearTimeout: drop,
    setInterval: (fn: unknown, ms?: number, ...args: unknown[]) => add(fn, ms ?? 0, args, Math.max(1, Number(ms) || 0), false),
    clearInterval: drop,
    requestAnimationFrame: (fn: unknown) => add(fn, frameMs - (now % frameMs) || frameMs, [], 0, true),
    cancelAnimationFrame: drop,
  };
  for (const key of GLOBAL_KEYS) {
    saved.set(key, g[key]);
    g[key] = fakes[key];
    if (g.window && g.window !== g) {
      savedWindow.set(key, g.window[key]);
      g.window[key] = fakes[key];
    }
  }
  const perf = g.performance;
  const perfOwnNow = !!perf && Object.prototype.hasOwnProperty.call(perf, 'now');
  if (perf) {
    try {
      Object.defineProperty(perf, 'now', { configurable: true, writable: true, value: () => perfStart + now });
    } catch {
      /* a frozen performance object: the round's own length is then real time */
    }
  }
  Date.now = () => epoch + Math.floor(now);

  const yieldReal = (): Promise<void> => new Promise((resolve) => (real.setImmediate ? real.setImmediate(resolve) : real.setTimeout(resolve, 0)));
  const sleepReal = (ms: number): Promise<void> => new Promise((resolve) => real.setTimeout(resolve, ms));

  const flush = async (): Promise<void> => {
    await yieldReal();
    await yieldReal();
  };

  const earliest = (): Timer | null => {
    let best: Timer | null = null;
    for (const t of timers.values()) if (!best || t.at < best.at || (t.at === best.at && t.id < best.id)) best = t;
    return best;
  };

  const fire = (t: Timer): void => {
    if (t.every > 0) t.at = now + t.every;
    else timers.delete(t.id);
    try {
      if (t.frame) t.fn(perfStart + now);
      else t.fn(...t.args);
    } catch (e) {
      // As a real timer would: the error is reported, the clock goes on.
      console.error('[artubeplate] a timer threw', e);
    }
  };

  const advance = async (ms: number): Promise<void> => {
    const target = now + Math.max(0, ms);
    for (;;) {
      await flush();
      const next = earliest();
      if (!next || next.at > target) break;
      now = Math.max(now, next.at);
      fire(next);
    }
    now = target;
    await flush();
  };

  const runUntil = async (done: () => boolean, opts: { maxMs?: number } = {}): Promise<boolean> => {
    const limit = now + (opts.maxMs ?? 600_000);
    let idle = 0;
    for (;;) {
      await flush();
      if (done()) return true;
      if (!installed) return false;
      const next = earliest();
      if (!next) {
        // Nothing on the clock: real I/O may still be on its way (a dynamic import, a file).
        if (++idle > 400) return false;
        await sleepReal(idle < 50 ? 0 : 5);
        continue;
      }
      idle = 0;
      if (next.at > limit) {
        now = limit;
        return false;
      }
      // Before a long jump, one real turn of the event loop: I/O that is about to land (a file,
      // a dynamic import) lands at the time it was asked for, not after the jump.
      if (next.at - now >= 200) {
        await sleepReal(0);
        if (done()) return true;
        const again = earliest();
        if (again && again !== next) continue;
      }
      now = Math.max(now, next.at);
      fire(next);
    }
  };

  return {
    now: () => now,
    pending: () => timers.size,
    flush,
    advance,
    runUntil,
    uninstall() {
      if (!installed) return;
      installed = false;
      active = false;
      for (const [key, value] of saved) g[key] = value;
      if (g.window) for (const [key, value] of savedWindow) g.window[key] = value;
      if (perf && real.perfNow) {
        try {
          if (perfOwnNow) Object.defineProperty(perf, 'now', { configurable: true, writable: true, value: real.perfNow });
          else delete (perf as { now?: unknown }).now;
        } catch {
          /* nothing to put back */
        }
      }
      Date.now = real.dateNow;
      timers.clear();
    },
  };
}
