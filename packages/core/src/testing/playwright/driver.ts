// The game driver: what a Playwright test (or the video review) holds to play a game.
//
// It talks to the game through the test bridge on `window.__ARTUBEPLATE__` (../kit), never through
// selectors or pixel positions, so a game with a bar of its own is driven by the same code. Where
// a real press matters (the spin button, the menu button, a screen that waits for a tap) it asks
// the bridge where the control is and clicks there with the real mouse.

import type { Page } from '@playwright/test';
import type { AuditOptions, AuditReport } from '../audit';
import type { CaseOptions, CaseScenario, CaseSelector, TestCase } from '../cases';
import type { BridgeAction, BridgeControl, BridgeMenuSection, BridgeProbe, BridgeRect, BridgeResult, BridgeState } from '../kit';
import { roundsOf, type RoundView, type Timeline, type TimelineEvent } from '../timeline';
import { isSoftwareRenderer } from './gpu';

/** The bridge's name on `window` (`BRIDGE_GLOBAL` in ../kit; tests/bridge.test.ts keeps them the same). */
export const BRIDGE = '__ARTUBEPLATE__';

export interface GameDriverOptions {
  /** Where the game is, relative to Playwright's `baseURL`, with the query every test opens it with. Default `/`. */
  url?: string;
  /** Draw a ring and the action's name wherever the driver clicks or presses, and a caption with the game's state: for video. */
  marker?: boolean;
  /** How long the ring is on screen before the click lands, ms. Default 350 with `marker`, else 0. */
  markerMs?: number;
  /** Console errors that are not the game's fault, by text. */
  ignoreErrors?: Array<string | RegExp>;
  /** How long a wait may take, ms. Default 60 000. */
  timeout?: number;
  /**
   * How long the game may take from the page opening to its first idle, ms. It is its own bound,
   * apart from `timeout` and from Playwright's assertion timeout: a load is slow on a busy machine
   * or a software renderer for reasons no assertion is about. Default 120 000, or
   * `ARTUBEPLATE_BOOT_TIMEOUT`.
   */
  bootTimeout?: number;
  /** Called with every load the driver waited for (the fixture extends the test's time by it). */
  onLoad?: (load: GameLoad) => void;
  /**
   * Rounds the game names (`{ name, mode, where, about? }`), given to the game after every load:
   * `cases()` lists them, `forceRound('trigger')` and `playRound('buyfs:cap')` find them, the TRC
   * suite plays each. `where` must be text here (a JavaScript expression over `book`, `mult`,
   * `payout`, `row`): a function does not cross into the page. A game can also carry its own
   * (`createArtubeGame({ testing: { scenarios } })`), and then nothing is needed here.
   */
  scenarios?: ReadonlyArray<CaseScenario>;
}

/** One load of the game, as the driver saw it and as the game recorded it (the `boot` event). */
export interface GameLoad {
  /** From the navigation to the game being playable, as the test waited, ms. */
  waitedMs: number;
  /** From the page's navigation start to the first idle, as the page measured it, ms. */
  sinceLoadMs: number | null;
  /** The longest gap between two frames while the game loaded, ms. */
  longestFrameMs: number | null;
  /** What draws WebGL in this browser (`UNMASKED_RENDERER_WEBGL`), or null with no WebGL. */
  renderer: string | null;
  /** The rung of the kit's renderer ladder the game took (docs/RENDERERS.md). Null without the core's stage, or when the game did not start. */
  rendererKind: 'webgpu' | 'webgl2' | 'webgl1' | 'canvas' | null;
  /** That renderer is a software one: every timing of this run is the renderer's, not the game's. */
  software: boolean;
  /** Console and uncaught errors the page logged while it loaded, unless the open allowed them (`strict: false`). */
  errors?: string[];
}

export interface OpenOptions {
  /** Wait until the game can be played. Default true; false returns once the page is loaded. */
  ready?: boolean;
  /** Console and page errors during the load fail the open (TRC 23). False for a test of a boot that fails on purpose. Default true. */
  strict?: boolean;
  /** Tap an intro screen away (a step the game marks `waits: 'player'`). Default true. */
  intro?: boolean;
  timeout?: number;
}

export interface PageProblem {
  kind: 'console' | 'pageerror' | 'request';
  text: string;
  /** It happened before the game was ready. */
  duringLoad: boolean;
  /** Where an uncaught error was thrown, as the page gives it. */
  stack?: string;
  /** What the page was fetching at that moment, and what it had just fetched: paths, newest last. */
  loading?: string[];
  loaded?: string[];
}

/** A page problem as text: the error, where it was thrown, and what the page was fetching then. */
export function describeProblem(p: PageProblem): string {
  const lines = [`  ${p.kind}: ${p.text}`];
  for (const line of (p.stack ?? '').split('\n').slice(0, 14)) if (line.trim() && !line.includes(p.text)) lines.push(`      ${line.trim()}`);
  if (p.loading?.length) lines.push(`      still fetching: ${p.loading.join(', ')}`);
  if (p.loaded?.length) lines.push(`      just fetched: ${p.loaded.join(', ')}`);
  return lines.join('\n');
}

export interface PlayedRound {
  case: TestCase | null;
  round: RoundView;
  timeline: Timeline;
  audit: AuditReport;
}

/** How `finishRound` gets a round to its end. */
export interface FinishOptions {
  /** Tap the screens that wait for the player. Default true. */
  screens?: boolean;
  /** How long such a screen stays up before the tap, ms. Default 900. */
  screenMs?: number;
  /** Answer the notices in the round's way with their first button. Default true. */
  notices?: boolean;
  /** The longest the round may take, ms. Default 240 000. */
  timeout?: number;
  /** Called once with every event of the round as it is seen: press here to skip at a moment. */
  onEvent?: (event: TimelineEvent, state: BridgeState) => Promise<void> | void;
}

export type StateTest = Partial<BridgeState> | ((s: BridgeState) => boolean);
export type EventTest = Partial<TimelineEvent> | ((e: TimelineEvent) => boolean);

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** What the page draws for a video: a ring where the driver clicks, the action's name, a caption. */
function overlay(): void {
  const w = window as unknown as Record<string, unknown>;
  if (w.__ARTUBEPLATE_MARK__) return;
  const LIME = '#dcfa43';
  let root: HTMLDivElement | null = null;
  let caption: HTMLDivElement | null = null;
  let note = '';
  const mount = (): HTMLDivElement | null => {
    if (root?.isConnected) return root;
    if (!document.body) return null;
    root = document.createElement('div');
    root.id = 'artubeplate-review-overlay';
    root.setAttribute('aria-hidden', 'true');
    root.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;font:600 13px/1.3 ui-monospace,Menlo,Consolas,monospace;';
    caption = document.createElement('div');
    caption.style.cssText = `position:absolute;left:0;top:0;max-width:100%;padding:6px 10px;background:#0b0b0b;color:${LIME};border:2px solid ${LIME};border-left:0;border-top:0;white-space:pre;`;
    root.appendChild(caption);
    document.body.appendChild(root);
    return root;
  };
  w.__ARTUBEPLATE_MARK__ = (x: number, y: number, label: string, ms = 1100): void => {
    const host = mount();
    if (!host) return;
    const ring = document.createElement('div');
    ring.style.cssText = `position:absolute;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border:4px solid ${LIME};border-radius:50%;box-shadow:0 0 0 2px #0b0b0b,inset 0 0 0 2px #0b0b0b;`;
    const dot = document.createElement('div');
    dot.style.cssText = `position:absolute;left:${x - 4}px;top:${y - 4}px;width:8px;height:8px;background:${LIME};outline:2px solid #0b0b0b;`;
    const tag = document.createElement('div');
    tag.textContent = label;
    const below = y + 60 < window.innerHeight;
    tag.style.cssText = `position:absolute;left:${Math.max(4, Math.min(window.innerWidth - 180, x - 40))}px;top:${below ? y + 30 : y - 54}px;padding:3px 8px;background:${LIME};color:#0b0b0b;border:2px solid #0b0b0b;text-transform:uppercase;letter-spacing:.04em;`;
    host.append(ring, dot, tag);
    setTimeout(() => {
      ring.remove();
      dot.remove();
      tag.remove();
    }, ms);
  };
  w.__ARTUBEPLATE_CAPTION__ = (text: string): void => {
    note = text;
  };
  let drawn = 0;
  const tick = (now: number): void => {
    const host = mount();
    const bridge = w.__ARTUBEPLATE__ as { state(): Record<string, unknown> } | undefined;
    // ten times a second is enough for a caption, and reading the state is not free
    if (host && caption && now - drawn >= 100) {
      drawn = now;
      let line = '';
      try {
        const s = bridge?.state();
        if (s) {
          const c = s.case as { id?: string; bookId?: number } | null;
          const step = s.step ? ` > ${String(s.step)}` : '';
          line = `${String(s.phase)}${step}${s.mode ? `   boost ${String(s.mode)}` : ''}   ${c ? `book ${c.id}` : 'no case'}   balance ${Number(s.balance).toFixed(2)}   win ${Number(s.lastWin).toFixed(2)}`;
        }
      } catch {
        line = '';
      }
      const text = note ? `${note}\n${line}` : line;
      if (caption.textContent !== text) caption.textContent = text;
      caption.style.display = text ? 'block' : 'none';
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export class GameDriver {
  readonly page: Page;
  readonly options: GameDriverOptions;
  private problems: PageProblem[] = [];
  private loading = true;
  private overlayOn = false;
  private navigatedAt = 0;
  private rendererName: string | null | undefined;
  /** Every load this driver waited for, in order. */
  readonly loads: GameLoad[] = [];

  constructor(page: Page, options: GameDriverOptions = {}) {
    this.page = page;
    this.options = options;
    const ignored = (text: string): boolean => (options.ignoreErrors ?? []).some((p) => (typeof p === 'string' ? text.includes(p) : p.test(text)));
    // What the page is fetching, so an error during load can say what was on its way in.
    const pending = new Set<string>();
    const done: string[] = [];
    const path = (url: string): string => {
      try {
        const u = new URL(url);
        return u.pathname + u.search;
      } catch {
        return url;
      }
    };
    page.on('request', (r) => pending.add(path(r.url())));
    const over = (url: string): void => {
      const p = path(url);
      if (pending.delete(p) && done.push(p) > 8) done.shift();
    };
    page.on('requestfinished', (r) => over(r.url()));
    page.on('requestfailed', (r) => over(r.url()));
    const now = (): Pick<PageProblem, 'loading' | 'loaded'> => ({ loading: [...pending].slice(-8), loaded: [...done] });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const text = m.text();
      if (!ignored(text)) this.problems.push({ kind: 'console', text, duringLoad: this.loading, ...now() });
    });
    page.on('pageerror', (e) => {
      const text = e.message;
      if (!ignored(text)) this.problems.push({ kind: 'pageerror', text, duringLoad: this.loading, ...(e.stack ? { stack: e.stack } : {}), ...now() });
    });
  }

  // ── opening the game ────────────────────────────────────────────────────────

  /** The game's address with a query added: `url({ balance: 5 })`, `url('frc=3&frcBet=0.5')`. */
  url(query: string | Record<string, string | number | boolean> = {}): string {
    const base = this.options.url ?? '/';
    const absolute = /^[a-z]+:\/\//i.test(base);
    const u = new URL(base, 'http://game.invalid');
    const add = typeof query === 'string' ? new URLSearchParams(query.replace(/^[?&]/, '')) : new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
    for (const [k, v] of add) u.searchParams.set(k, v);
    return absolute ? u.toString() : `${u.pathname}${u.search}${u.hash}`;
  }

  /** Load the game and wait until it can be played. Errors in the console during the load fail it. */
  async open(query: string | Record<string, string | number | boolean> = {}, opts: OpenOptions = {}): Promise<BridgeState | null> {
    this.loading = true;
    this.problems = [];
    if (this.options.marker && !this.overlayOn) {
      this.overlayOn = true;
      await this.page.addInitScript(overlay);
    }
    this.navigatedAt = Date.now();
    await this.page.goto(this.url(query), { timeout: this.bootTimeout(opts) });
    if (opts.ready === false) return null;
    return this.waitReady(opts);
  }

  /** Reload the page, as a player does, and wait for the game again. */
  async reload(opts: OpenOptions = {}): Promise<BridgeState | null> {
    this.loading = true;
    this.navigatedAt = Date.now();
    await this.page.reload({ timeout: this.bootTimeout(opts) });
    if (opts.ready === false) return null;
    return this.waitReady(opts);
  }

  /** Wait for the game on a page that is loading (after `open(…, { ready: false })` or a reload). */
  async waitReady(opts: OpenOptions = {}): Promise<BridgeState> {
    const timeout = this.bootTimeout(opts);
    const end = (this.navigatedAt || Date.now()) + timeout;
    let state: BridgeState | null = null;
    let tapped = 0;
    for (;;) {
      state = await this.peek();
      if (state?.error) throw new Error(`the game did not start: ${state.error.title}. ${state.error.message}`);
      // Ready, and the loading screen has left: a real press lands on the game from here on.
      if (state?.ready && !state.covered) break;
      // An intro that waits for a tap is part of the load.
      if (state && opts.intro !== false && state.waiting === 'player' && Date.now() - tapped > 1200) {
        tapped = Date.now();
        await this.continue('enter the game');
      }
      if (Date.now() > end) throw new Error(state ? `the game was not ready after ${timeout} ms (${state.ready ? 'it is at idle, and something still lies over it: a loading screen that does not leave?' : ''}phase "${state.phase}"${state.step ? `, step "${state.step}"` : ''})` : `no test bridge on the page after ${timeout} ms: is the game a dev or test build? (docs/TESTING.md)`);
      await sleep(100);
    }
    this.loading = false;
    await this.noteLoad(opts.strict !== false);
    if (this.options.scenarios?.length) await this.scenarios(this.options.scenarios);
    if (opts.strict !== false) {
      const bad = this.problems.filter((p) => p.duringLoad);
      if (bad.length) throw new Error(`the game logged ${bad.length} error${bad.length === 1 ? '' : 's'} while it loaded (TRC 23):\n${bad.map(describeProblem).join('\n')}`);
    }
    return state;
  }

  private bootTimeout(opts: OpenOptions): number {
    return opts.timeout ?? this.options.bootTimeout ?? (Number(process.env.ARTUBEPLATE_BOOT_TIMEOUT) || 120_000);
  }

  /** What draws WebGL in this browser: a GPU's name, or a software renderer's. Null with no WebGL. */
  async renderer(): Promise<string | null> {
    if (this.rendererName !== undefined) return this.rendererName;
    this.rendererName = await this.page
      .evaluate(() => {
        try {
          const canvas = document.createElement('canvas');
          const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
          if (!gl) return null;
          const info = gl.getExtension('WEBGL_debug_renderer_info');
          const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          return name;
        } catch {
          return null;
        }
      })
      .catch(() => null);
    return this.rendererName;
  }

  private async noteLoad(strict: boolean): Promise<void> {
    const waitedMs = this.navigatedAt ? Date.now() - this.navigatedAt : 0;
    this.navigatedAt = 0;
    const timeline = await this.timeline().catch(() => null);
    const ready = timeline?.events.find((e) => e.type === 'boot' && e.stage === 'ready') as Extract<TimelineEvent, { type: 'boot' }> | undefined;
    const renderer = await this.renderer();
    const errors = strict ? this.problems.filter((p) => p.duringLoad).map((p) => p.text) : [];
    const rendererKind = (await this.state().catch(() => null))?.renderer?.kind ?? null;
    const load: GameLoad = { waitedMs, sinceLoadMs: ready?.sinceLoadMs ?? null, longestFrameMs: ready?.longestFrameMs ?? null, renderer, rendererKind, software: isSoftwareRenderer(renderer), ...(errors.length ? { errors } : {}) };
    this.loads.push(load);
    this.options.onLoad?.(load);
  }

  /** Console errors and uncaught errors of the page so far. */
  errors(): PageProblem[] {
    return [...this.problems];
  }

  // ── the bridge ──────────────────────────────────────────────────────────────

  /** Call a method of the bridge. */
  call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    return this.page.evaluate(
      async ([name, m, a]) => {
        const bridge = (window as unknown as Record<string, Record<string, (...x: unknown[]) => unknown> | undefined>)[name];
        if (!bridge) throw new Error(`no test bridge (window.${name}): the game is not a dev or test build, or it has not started`);
        return (await bridge[m]!(...a)) as never;
      },
      [BRIDGE, method, args] as const,
    ) as Promise<T>;
  }

  /** The state, or null while the page has no bridge yet. */
  private async peek(): Promise<BridgeState | null> {
    try {
      return await this.page.evaluate((name) => {
        const bridge = (window as unknown as Record<string, { state(): unknown } | undefined>)[name];
        return bridge ? (bridge.state() as never) : null;
      }, BRIDGE);
    } catch {
      return null; // the page is navigating
    }
  }

  state(): Promise<BridgeState> {
    return this.call<BridgeState>('state');
  }

  controls(): Promise<BridgeControl[]> {
    return this.call<BridgeControl[]>('controls');
  }

  async control(id: string): Promise<BridgeControl | null> {
    return (await this.controls()).find((c) => c.id === id) ?? null;
  }

  /** Do what the player would, through the game's own logic. */
  act(action: BridgeAction, args: Record<string, unknown> = {}): Promise<BridgeResult> {
    return this.call<BridgeResult>('act', action, args);
  }

  timeline(opts: { since?: number; round?: number; clear?: boolean } = {}): Promise<Timeline> {
    return this.call<Timeline>('timeline', opts);
  }

  /** The TRC audit of everything the page has recorded. */
  audit(opts: Pick<AuditOptions, 'waive' | 'limits'> = {}): Promise<AuditReport> {
    return this.call<AuditReport>('audit', opts);
  }

  async balance(): Promise<number> {
    return (await this.state()).balance;
  }

  menu(): Promise<BridgeMenuSection[] | null> {
    return this.call<BridgeMenuSection[] | null>('menu');
  }

  probe(opts: { frames?: boolean } = {}): Promise<BridgeProbe> {
    return this.call<BridgeProbe>('probe', opts);
  }

  /** The representative rounds of the game's math (mock RGS). */
  cases(opts: Omit<CaseOptions, 'reader'> = {}): Promise<TestCase[]> {
    return this.call<TestCase[]>('cases', opts);
  }

  /** Rows of a mode by payout (in bets) and by the events their books have (mock RGS). */
  /** The rounds the game names itself; with a list, those are added first (`where` as text). */
  scenarios(add: ReadonlyArray<CaseScenario> = []): Promise<Array<{ name: string; mode: string; about?: string }>> {
    const bad = add.find((x) => typeof x.where !== 'string');
    if (bad) throw new Error(`the scenario "${bad.name}" has a function for its test: from a test file write \`where\` as the text of a JavaScript expression, or give the scenario to the game (testing: { scenarios })`);
    return this.call('scenarios', [...add]);
  }

  rows(mode: string, filter: { minX?: number; maxX?: number; has?: string[]; lacks?: string[]; limit?: number } = {}): Promise<number[]> {
    return this.call<number[]>('rows', mode, filter);
  }

  /** Script the mock RGS: `mock('failNext', 500)`, `mock('simulateOutage', 3000, { at: 'now' })`. */
  mock(method: string, ...args: unknown[]): Promise<unknown> {
    return this.call('mock', method, ...args);
  }

  // ── waiting ─────────────────────────────────────────────────────────────────

  /** Wait until the state has these values, or passes the test. */
  async waitForState(want: StateTest, opts: { timeout?: number; what?: string } = {}): Promise<BridgeState> {
    const timeout = opts.timeout ?? this.options.timeout ?? 60_000;
    const test = typeof want === 'function' ? want : (s: BridgeState): boolean => Object.entries(want).every(([k, v]) => JSON.stringify((s as unknown as Record<string, unknown>)[k]) === JSON.stringify(v));
    const end = Date.now() + timeout;
    let last: BridgeState | null = null;
    for (;;) {
      last = await this.peek();
      if (last && test(last)) return last;
      if (Date.now() > end) throw new Error(`waited ${timeout} ms for ${opts.what ?? (typeof want === 'function' ? 'a state' : JSON.stringify(want))}; the game is at phase "${last?.phase ?? '?'}"${last?.step ? `, step "${last.step}"` : ''}${last?.notices.length ? `, notice "${last.notices[0]!.title ?? last.notices[0]!.message}"` : ''}`);
      await sleep(50);
    }
  }

  /** Wait until a spin would be taken. */
  waitIdle(timeout?: number): Promise<BridgeState> {
    return this.waitForState((s) => s.idle, { what: 'the game to be idle', ...(timeout ? { timeout } : {}) });
  }

  /** Wait for an event on the timeline after `since` (default: from now). Nothing between two looks is missed. */
  async waitForEvent<E extends TimelineEvent = TimelineEvent>(want: EventTest, opts: { since?: number; timeout?: number; what?: string } = {}): Promise<E> {
    const timeout = opts.timeout ?? this.options.timeout ?? 60_000;
    const test = typeof want === 'function' ? want : (e: TimelineEvent): boolean => Object.entries(want).every(([k, v]) => JSON.stringify((e as unknown as Record<string, unknown>)[k]) === JSON.stringify(v));
    let since = opts.since ?? (await this.state()).seq;
    const end = Date.now() + timeout;
    for (;;) {
      const t = await this.timeline({ since });
      const hit = t.events.find(test);
      if (hit) return hit as E;
      if (t.events.length) since = t.events[t.events.length - 1]!.seq;
      if (Date.now() > end) throw new Error(`waited ${timeout} ms for ${opts.what ?? (typeof want === 'function' ? 'an event' : JSON.stringify(want))} on the timeline`);
      await sleep(50);
    }
  }

  // ── pressing ────────────────────────────────────────────────────────────────

  /**
   * Show where the driver presses (with `marker`). The ring comes up a moment before the press, so
   * a viewer sees it land. With `lead` false the press is not held back: one aimed at a moment of
   * a round (a stop, a skip) must land in it, and the ring stays on screen after it.
   */
  async mark(x: number, y: number, label: string, lead = true): Promise<void> {
    if (!this.options.marker) return;
    await this.page.evaluate(([px, py, text]) => (window as unknown as { __ARTUBEPLATE_MARK__?: (x: number, y: number, l: string) => void }).__ARTUBEPLATE_MARK__?.(px, py, text), [x, y, label] as const).catch(() => undefined);
    if (lead) await sleep(this.options.markerMs ?? 350);
  }

  /** A line of text on the video, above the game's state (with `marker`). */
  async caption(text: string): Promise<void> {
    if (!this.options.marker) return;
    await this.page.evaluate((t) => (window as unknown as { __ARTUBEPLATE_CAPTION__?: (t: string) => void }).__ARTUBEPLATE_CAPTION__?.(t), text).catch(() => undefined);
  }

  private centre(rect: BridgeRect): { x: number; y: number } {
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }

  /** Click a control for real, in the middle of the rectangle the game reports for it. False when it is not on screen. */
  async click(id: string, label = id, lead = true): Promise<boolean> {
    const c = await this.control(id);
    if (!c?.rect || !c.visible) return false;
    const { x, y } = this.centre(c.rect);
    await this.mark(x, y, label, lead);
    await this.page.mouse.click(x, y);
    return true;
  }

  /** Press a key for real. */
  async press(key: string, label = `key ${key}`): Promise<void> {
    const size = this.page.viewportSize() ?? { width: 800, height: 600 };
    await this.mark(size.width / 2, size.height - 90, label);
    await this.page.keyboard.press(key);
  }

  /** What changed on the timeline after a press: did a round start, did a skip land. */
  private async after(since: number, test: (e: TimelineEvent) => boolean, waitMs = 1500): Promise<boolean> {
    const end = Date.now() + waitMs;
    for (;;) {
      const t = await this.timeline({ since });
      if (t.events.some(test)) return true;
      if (Date.now() > end) return false;
      await sleep(30);
    }
  }

  /** Start a round: a real click on the spin button where the game shows one, else through the bridge. */
  async spin(): Promise<BridgeResult> {
    const c = await this.control('spin');
    if (!c?.rect || !c.visible || !c.enabled) return this.act('spin');
    const { seq } = await this.state();
    await this.click('spin');
    return (await this.after(seq, (e) => e.type === 'round:start')) ? { ok: true } : { ok: false, reason: 'the click on the spin button started no round' };
  }

  /** Stop the reels with the spin button (a slam). */
  async stop(): Promise<BridgeResult> {
    const c = (await this.control('stop')) ?? (await this.control('spin'));
    if (!c?.rect || !c.visible || !c.enabled) return this.act('stop');
    const { seq } = await this.state();
    await this.click(c.id, 'stop', false);
    return (await this.after(seq, (e) => e.type === 'turbo' && e.what === 'skip')) ? { ok: true } : { ok: false, reason: 'the click on the spin button stopped nothing' };
  }

  /** Skip what is playing, as a tap on the game does. */
  async skip(): Promise<BridgeResult> {
    const c = await this.control('game');
    if (c?.rect) await this.mark(this.centre(c.rect).x, this.centre(c.rect).y, 'skip', false);
    return this.act('skip');
  }

  /** Buy a feature, or switch a boost on or off, by the mode's id. */
  async buy(id: string): Promise<BridgeResult> {
    const c = await this.control('buy');
    if (c?.rect && c.visible) await this.mark(this.centre(c.rect).x, this.centre(c.rect).y, `buy ${id}`);
    return this.act('buy', { id });
  }

  /** Set the bet: a value of the ladder, or `{ index }`, or `{ step: 1 }` for one up. */
  async setBet(bet: number | { index?: number; value?: number; step?: number }): Promise<BridgeResult> {
    const args = typeof bet === 'number' ? { value: bet } : bet;
    const c = await this.control((args.step ?? 1) < 0 ? 'bet-' : 'bet+');
    if (c?.rect && c.visible) await this.mark(this.centre(c.rect).x, this.centre(c.rect).y, 'bet');
    return this.act('setBet', args);
  }

  /** Open the menu: a real click on its button where the game shows one. During a round the menu may wait for the round to end. */
  async openMenu(): Promise<BridgeResult> {
    const before = await this.state();
    if (before.menuOpen) return { ok: true };
    if (!(await this.click('menu'))) return this.act('openMenu');
    const end = Date.now() + 2000;
    for (;;) {
      const s = await this.state();
      if (s.menuOpen || s.menuPending) return { ok: true };
      if (Date.now() > end) return { ok: false, reason: 'the click on the menu button opened nothing' };
      await sleep(50);
    }
  }

  closeMenu(): Promise<BridgeResult> {
    return this.act('closeMenu');
  }

  /** Start an autoplay run of `count` rounds. */
  async autoplay(count: number, opts: { stopOnFeature?: boolean; lossLimit?: number; singleWinLimit?: number } = {}): Promise<BridgeResult> {
    const c = await this.control('autoplay');
    if (c?.rect && c.visible) await this.mark(this.centre(c.rect).x, this.centre(c.rect).y, `autoplay ${count}`);
    return this.act('autoplay', { count, ...opts });
  }

  /** Stop the run: a real click on the autoplay button where the game shows one. */
  async stopAutoplay(): Promise<BridgeResult> {
    if (!(await this.state()).autoplay.active) return { ok: false, reason: 'autoplay is not running' };
    if (!(await this.click('autoplay', 'stop autoplay'))) return this.act('stopAutoplay');
    const end = Date.now() + 1500;
    while (Date.now() < end) {
      if (!(await this.state()).autoplay.active) return { ok: true };
      await sleep(50);
    }
    return { ok: false, reason: 'the click on the autoplay button did not stop the run' };
  }

  /** Speed: 0 normal, 1 turbo, 2 super turbo; in the base game, the bonus, or both (the default). */
  setTurbo(level: number, scope?: 'base' | 'bonus'): Promise<BridgeResult> {
    return this.act('setTurbo', { level, ...(scope ? { scope } : {}) });
  }

  /** Answer the notice that is up, by its button's label or index: a real click where the button is on screen. */
  async answer(choice: string | number = 0): Promise<BridgeResult> {
    const state = await this.state();
    const notice = state.notices[state.notices.length - 1];
    if (!notice) {
      // The bar's own dialog (an error the server sent) has buttons too.
      if (state.dialog && (await this.click(`notice:${typeof choice === 'number' ? choice : 0}`, 'ok'))) return { ok: true };
      return { ok: false, reason: 'no notice is up' };
    }
    const index = typeof choice === 'number' ? choice : notice.actions.findIndex((a) => a.toLowerCase() === choice.toLowerCase());
    if (index < 0) return { ok: false, reason: `the notice offers ${notice.actions.join(', ')}` };
    const button = (await this.controls()).find((c) => c.id.startsWith('notice:') && (c.label ?? '').trim().toLowerCase() === (notice.actions[index] ?? '').toLowerCase());
    if (button?.rect && button.visible) {
      const { seq } = state;
      const { x, y } = this.centre(button.rect);
      await this.mark(x, y, notice.actions[index] ?? 'ok');
      await this.page.mouse.click(x, y);
      if (await this.after(seq, (e) => e.type === 'notice:end', 1500)) return { ok: true };
    }
    return this.act('answer', { id: notice.id, index });
  }

  /** Tap the game: what sends a screen that waits for the player on its way. */
  async continue(label = 'continue'): Promise<BridgeResult> {
    if (await this.click('continue', label)) return { ok: true };
    if (await this.click('game', label)) return { ok: true };
    return this.act('continue');
  }

  // ── whole rounds ────────────────────────────────────────────────────────────

  /**
   * Make the next round a given one (mock RGS): a book id (`forceRound(144)`: the first mode that
   * has it, the base game first, or the mode you name), a case (`'max'`, `'<mode>:bonus'`,
   * `{ mode, feature: true }`) or one of the game's own scenarios by its name (`'trigger'`).
   */
  async forceRound(what: CaseSelector | number, mode?: string): Promise<TestCase> {
    const selector: CaseSelector = typeof what === 'number' ? { ...(mode ? { mode } : {}), bookId: what } : what;
    const r = await this.call<BridgeResult & { case?: TestCase }>('force', selector);
    if (!r.ok || !r.case) throw new Error(`forceRound(${JSON.stringify(what)}): ${r.reason ?? 'no such round'}`);
    return r.case;
  }

  /** Start the round a case names, the way a player reaches its mode: a spin, a boost and a spin, or a buy. */
  async startRound(what: CaseSelector | number, mode?: string): Promise<TestCase> {
    await this.waitIdle();
    const c = await this.forceRound(what, mode);
    const state = await this.state();
    let started: BridgeResult;
    if (c.modeType === 'Purchase') started = await this.buy(c.mode);
    else {
      if (c.modeType === 'LuckyBet' && state.mode !== c.mode) await this.buy(c.mode);
      else if (c.modeType === 'None' && state.mode) await this.buy(state.mode); // the boost off
      started = await this.spin();
    }
    if (!started.ok) throw new Error(`the round ${c.id} did not start: ${started.reason ?? 'the game did not take it'}`);
    return c;
  }

  /**
   * Play the round in play to its end: tap the screens that wait for the player, answer the
   * notices in its way, and return what was recorded.
   */
  async finishRound(opts: FinishOptions = {}): Promise<{ round: RoundView; timeline: Timeline }> {
    const timeout = opts.timeout ?? 240_000;
    const end = Date.now() + timeout;
    let waitingSince = 0;
    const n = (await this.state()).round;
    // The round is read once, then only what is new: a round of free spins and cascades holds
    // thousands of events, and it is looked at ten times a second.
    let seen: number | null = null;
    let ended = false;
    for (;;) {
      const s = await this.state();
      const fresh: TimelineEvent[] = seen === null ? (await this.timeline({ round: n })).events : (await this.timeline({ since: seen })).events;
      if (seen === null) seen = 0;
      for (const e of fresh) {
        seen = Math.max(seen, e.seq);
        if (e.round !== n) continue;
        if (e.type === 'round:end') ended = true;
        if (opts.onEvent) await opts.onEvent(e, s);
      }
      if (ended && s.idle) {
        const t = await this.timeline({ round: n });
        const round = roundsOf(t).find((r) => r.n === n);
        if (round && round.end !== null) return { round, timeline: t };
      }
      if (opts.screens !== false && s.waiting === 'player') {
        waitingSince ||= Date.now();
        if (Date.now() - waitingSince >= (opts.screenMs ?? 900)) {
          await this.continue();
          waitingSince = Date.now();
        }
      } else waitingSince = 0;
      if (opts.notices !== false && s.notices.some((x) => !x.busy)) await this.answer(0);
      if (Date.now() > end) throw new Error(`round ${n} had not ended after ${timeout} ms: phase "${s.phase}"${s.step ? `, step "${s.step}"` : ''}`);
      await sleep(100);
    }
  }

  /**
   * Play the round in play until an event fits, tapping the screens and answering the notices in
   * its way as `finishRound` does. Returns the event, or null when the round ended without one:
   * the way to get to a moment deep in a round (the second free spin, the bonus's end) and press there.
   */
  async playUntil(test: EventTest, opts: FinishOptions & { since?: number } = {}): Promise<TimelineEvent | null> {
    const timeout = opts.timeout ?? 240_000;
    const end = Date.now() + timeout;
    const fits = typeof test === 'function' ? test : (e: TimelineEvent): boolean => Object.entries(test).every(([k, v]) => (e as unknown as Record<string, unknown>)[k] === v);
    let since = opts.since ?? (await this.state()).seq;
    let waitingSince = 0;
    for (;;) {
      const s = await this.state();
      const t = await this.timeline({ since });
      for (const e of t.events) {
        since = e.seq;
        if (fits(e)) return e;
        if (e.type === 'round:end') return null;
      }
      if (s.idle && !s.inRound && !t.events.length && s.seq <= since) return null;
      if (opts.screens !== false && s.waiting === 'player') {
        waitingSince ||= Date.now();
        if (Date.now() - waitingSince >= (opts.screenMs ?? 900)) {
          await this.continue();
          waitingSince = Date.now();
        }
      } else waitingSince = 0;
      if (opts.notices !== false && s.notices.some((x) => !x.busy)) await this.answer(0);
      if (Date.now() > end) throw new Error(`waited ${timeout} ms for a moment of the round; the game is at phase "${s.phase}"${s.step ? `, step "${s.step}"` : ''}`);
      await sleep(60);
    }
  }

  /** A whole round of a case, with its timeline and its audit. */
  async playRound(what: CaseSelector | number, opts: FinishOptions & { mode?: string } = {}): Promise<PlayedRound> {
    const c = await this.startRound(what, opts.mode);
    const { round, timeline } = await this.finishRound(opts);
    return { case: c, round, timeline, audit: await this.audit() };
  }
}
