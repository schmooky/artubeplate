// The test kit a game carries in dev and test builds: one timeline recorder and the test bridge.
//
// `createArtubeGame` loads this module with a dynamic import behind the `__ARTUBEPLATE_TEST__`
// define, so a build for Artube does not contain it (tests/bridge-build.test.ts proves it). It
// records the game's rounds on a timeline (./timeline, ./instrument) and puts one object on
// `window.__ARTUBEPLATE__`: the bridge.
//
// THE BRIDGE is how a test, a Playwright driver or an agent with any browser tool drives a game
// without knowing its UI. Everything in and out is JSON:
//
//   state()                 what the game is doing now
//   controls()              the controls on screen, each with its rectangle (for a real click)
//   act(action, args)       do what the player would: spin, stop, skip, buy, setBet, openMenu…
//   timeline(opts)          the recorded events
//   audit(opts)             the TRC timeline audit of what was recorded
//   cases() / play(case)    the rounds worth seeing, from the math, and a way to play one (mock RGS)
//   scenarios(list)         the rounds the game names itself: add to them, or read them
//   mock(method, ...args)   script the mock RGS: failNext, simulateOutage, closeSession…
//
// Actions go through the HUD's own logic (the same calls a tap ends in), so they obey the same
// locks a player meets, and a game that lays out its own bar passes the same tests.

import { applySettings, captureSettings, type Settings } from '@open-slot-ui/core';
import type { DomHud } from '@open-slot-ui/dom';
import type { FSM, Phase, PhaseContext } from '../engine/fsm';
import type { GameSnapshot } from '../game/createArtubeGame';
import type { LoaderOptions } from '../game/loader';
import type { MockRgs } from '../rgs/MockRgs';
import type { RgsTransport } from '../rgs/network';
import { auditTimeline, type AuditOptions, type AuditReport } from './audit';
import { caseFacts, findCase, pickCases, type CaseOptions, type CaseScenario, type CaseSelector, type TestCase } from './cases';
import { instrumentRound, type InstrumentedRound } from './instrument';
import { TimelineRecorder, type CaseFacts, type InputAction, type RoundTimeline, type Timeline, type TimelineMeta, type TimelineRecorderOptions } from './timeline';
import { currentCopy, KIT_LANGUAGES, primaryLanguage } from '../i18n';
import { mathTexts } from '../i18n/math';

export const BRIDGE_VERSION = 1;
/** The bridge's name on `window`. */
export const BRIDGE_GLOBAL = '__ARTUBEPLATE__';

export interface BridgeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BridgeControl {
  /** `spin`, `stop`, `autoplay`, `menu`, `bet+`, `bet-`, `buy`, `sound`, `turbo`, `game`, `notice:0`…, the readouts `balance`, `bet`, `win`, or a game's own. */
  id: string;
  label?: string;
  /** What it reads, for a readout (`balance`, `bet`, `win`) or a counter. */
  text?: string;
  /** A switch that is on (a sound or speed button). */
  on?: boolean;
  /** Where it is on screen, in CSS pixels of the viewport; null when it is not laid out. */
  rect: BridgeRect | null;
  visible: boolean;
  /** It would answer a press now. */
  enabled: boolean;
  /** Something lies over it (a loader that has not left, a dialog): a real press would not reach it. */
  covered?: boolean;
  /** `hud`: the kit's bar. `game`: registered by the game. */
  source: 'hud' | 'game';
}

export interface BridgeNotice {
  id: number;
  title?: string;
  message: string;
  actions: string[];
  blocking: boolean;
  busy: boolean;
}

export interface BridgeState {
  version: typeof BRIDGE_VERSION;
  /** The game reached its first idle: it can be played. */
  ready: boolean;
  /** Something that is not the game lies over it (a loading screen on its way out): a real press would not land yet. */
  covered: boolean;
  /** The round machine's phase; `boot` before it runs. */
  phase: string;
  /** A spin would be taken now. */
  idle: boolean;
  /** Rounds started since the page loaded. */
  round: number;
  inRound: boolean;
  /** The bar's state (`idle`, `spin`, `featurePlay`, `hidden`…), once a round has set one. */
  hud: string | null;
  /** The spin button's face. */
  spin: 'idle' | 'busy' | 'stoppable';
  balance: number;
  bet: number;
  betIndex: number;
  /** The bets the session allows. */
  bets: number[];
  lastWin: number;
  currency: string | null;
  /** The boost that is on (a LuckyBet mode), or null. */
  mode: string | null;
  modes: Array<{ id: string; type: string; price: number }>;
  autoplay: { active: boolean; remaining: number };
  freeRounds: { active: boolean; remaining: number | null };
  /** The game marked a bonus (`ctx.turbo.feature(true)`). */
  feature: boolean;
  /** The speed level in force: 0 normal, 1 turbo, 2 super turbo. */
  speed: number;
  notices: BridgeNotice[];
  /** The bar's dialog, when one is up: a notice, or an error the server sent (`error` on the timeline). */
  dialog: { blocking: boolean; actions: string[] } | null;
  menuOpen: boolean;
  /** The panels of the bar that are open, by id (the buy sheet, the autoplay panel, the menu). */
  panels: string[];
  /** The menu was asked for during a round and opens when the round ends. */
  menuPending: boolean;
  /** A step that is open waits for the player (`'player'`) or goes on by itself (`'timer'`). */
  waiting: 'player' | 'timer' | null;
  /** What the player chose: sound, the speeds, spacebar to spin. Null before the HUD is up. */
  settings: Settings | null;
  /** The language in use, and the ones the game claims (`GameConfig.languages`, default the kit's 27). */
  locale: string | null;
  locales: string[];
  /** What draws the game: the rung of the renderer ladder (docs/RENDERERS.md). Null without the core's stage. */
  renderer: { kind: 'webgpu' | 'webgl2' | 'webgl1' | 'canvas'; lowEnd: boolean; maxFps: number | null } | null;
  /** The keys that read in English though the language in use is not English. Empty when it is all translated. */
  untranslated: string[];
  /** The innermost step the game is in (`reels`, `wins`, `screen`…), when it names its steps. */
  step: string | null;
  /** The boot failed with this screen. */
  error: { title: string; message: string } | null;
  transport: 'mock' | 'artube';
  /** The case forced last (`play` / `force`). */
  case: CaseFacts | null;
  /** The recorder's clock, ms. */
  t: number;
  /** The number of the last event recorded: pass it as `timeline({ since })`. */
  seq: number;
}

export type BridgeAction = 'spin' | 'stop' | 'skip' | 'buy' | 'setBet' | 'openMenu' | 'closeMenu' | 'autoplay' | 'stopAutoplay' | 'setTurbo' | 'setSetting' | 'menu' | 'answer' | 'continue' | (string & {});

/** One control of the menu: a switch, a slider, a choice or a row that does something. */
export interface BridgeMenuRow {
  id: string;
  type: 'toggle' | 'slider' | 'choice' | 'action';
  label: string;
  value?: boolean | number | string;
  enabled: boolean;
}

/** One tab of the menu, as data: its controls and every text it shows, as shown. */
export interface BridgeMenuSection {
  id: string;
  title: string;
  rows: BridgeMenuRow[];
  /** The texts, block by block (`type` is the block's kind: heading, paragraph, table, callout…). */
  blocks: Array<{ id?: string; type: string; text: string[] }>;
}

export interface BridgeResult {
  ok: boolean;
  /** Why not, in plain words. */
  reason?: string;
}

export interface BridgeProbe {
  t: number;
  domNodes: number;
  /** Pixi display objects on the core's stage; null when the game has its own renderer. */
  displayObjects: number | null;
  /** Callbacks on the stage's ticker; null without the core's stage. */
  tickerListeners: number | null;
  /** `performance.memory.usedJSHeapSize` where the browser has it; else null. */
  heapBytes: number | null;
  /** Frame times since the last `probe()`, once `probe({ frames: true })` started the sampling. */
  frames: { count: number; avgMs: number; p95Ms: number; maxMs: number } | null;
  events: number;
}

/** The JSON surface on `window.__ARTUBEPLATE__`. docs/TESTING.md */
export interface TestBridge {
  readonly version: typeof BRIDGE_VERSION;
  state(): BridgeState;
  controls(): BridgeControl[];
  act(action: BridgeAction, args?: Record<string, unknown>): BridgeResult;
  timeline(opts?: { since?: number; round?: number; clear?: boolean }): Timeline;
  audit(opts?: AuditOptions): AuditReport;
  mark(name: string, data?: Record<string, unknown>): void;
  probe(opts?: { frames?: boolean }): BridgeProbe;
  /** The menu's tabs (settings, paytable, rules) as data. Null when the game has a menu of its own. */
  menu(): BridgeMenuSection[] | null;
  /** The representative rounds of the math, and the game's named scenarios (mock RGS only). */
  cases(opts?: CaseOptions): Promise<TestCase[]>;
  /**
   * The rounds the game names itself. With a list, those are added (one of the same name and mode
   * is replaced): a driver outside the page gives them with `where` as text. Returns what is known.
   */
  scenarios(add?: ReadonlyArray<CaseScenario>): Array<{ name: string; mode: string; about?: string }>;
  /** The next round of the case's mode is that row. Nothing starts. Mock RGS only. */
  force(what: CaseSelector): Promise<BridgeResult & { case?: TestCase }>;
  /** `force`, then start the round the way a player reaches that mode: a spin, a boost and a spin, or a buy. */
  play(what: CaseSelector): Promise<BridgeResult & { case?: TestCase }>;
  /** Call one of the mock RGS's scripting methods (`MOCK_METHODS`). Mock RGS only. */
  mock(method: string, ...args: unknown[]): unknown;
  /** Rows of a mode by payout (in bets) and by the event types their books have. Mock RGS only. */
  rows(mode: string, filter?: { minX?: number; maxX?: number; has?: string[]; lacks?: string[]; limit?: number }): Promise<number[]>;
}

/** The mock's scripting methods the bridge lets through. */
export const MOCK_METHODS = ['forceRow', 'failNext', 'setBalance', 'externalBalanceChange', 'simulateNoAnswer', 'simulateSlowAnswer', 'simulateOutage', 'simulateReconnect', 'closeSession', 'replaceConnection'] as const;

export interface GameControl {
  label?: string;
  /** Where it is on screen now, in CSS pixels of the viewport. */
  rect?: () => BridgeRect | null;
  enabled?: () => boolean;
  /** What a readout shows (`balance`, `bet`, `win`). */
  text?: () => string;
  /** Whether a switch is on (`sound`, `turbo`). */
  on?: () => boolean;
  /** What a press does, for a driver with no pointer (headless tests). Return false when it was not taken. */
  act?: (args?: Record<string, unknown>) => boolean | void;
}

/** Where a game with controls of its own tells the tests about them. */
export interface ControlRegistry {
  /** `register('spin', { rect: () => button.getBounds() })`. Returns the unregister. */
  register(id: string, control: GameControl): () => void;
}

export interface TestingOptions {
  /** Put the bridge on `window` (default true). `false`: the kit is on `game.testing` only. */
  bridge?: boolean;
  /** The recorder to use, or options for a new one. */
  recorder?: TimelineRecorder | TimelineRecorderOptions;
  /** Facts for the audit that the game's own options do not say (a test that boots without a loader). */
  meta?: Partial<TimelineMeta>;
  /**
   * The rounds this game names itself (`{ name, mode, where }`): they join the cases the bridge
   * offers, so the suites, the review and an agent play them without knowing the game.
   */
  scenarios?: ReadonlyArray<CaseScenario>;
}

/** What the core hands the kit about one game. */
export interface KitGame {
  inspect(): GameSnapshot;
  readonly network: RgsTransport;
  readonly hud: DomHud | null;
  readonly stage: { app: unknown; renderer?: { kind: 'webgpu' | 'webgl2' | 'webgl1' | 'canvas'; lowEnd: boolean; maxFps: number | null } } | null;
  readonly silkMenu: { isOpen: { value: boolean } } | null;
}

export interface TestKit {
  readonly recorder: TimelineRecorder;
  /**
   * What the game's phases and scene are handed as `ctx.timeline`. It writes to the recorder while
   * this game lives: a phase still running when the game is disposed (a reload in a headless test,
   * a hot swap in dev) writes nothing into the rounds of the game that replaced it.
   */
  readonly roundTimeline: RoundTimeline;
  readonly bridge: TestBridge;
  readonly controls: ControlRegistry;
  /** The timeline so far. */
  timeline(opts?: { since?: number; round?: number }): Timeline;
  /** The audit of the timeline so far, with what the game declares in `config.audit`. */
  audit(opts?: AuditOptions): AuditReport;
  // The rest is for the core.
  /** @internal */
  boot(screen: { error: (...args: never[]) => unknown }): void;
  /** @internal */
  hud(hud: DomHud, hooks: { buy: (id: string) => void; sceneHost: HTMLElement }): void;
  /** @internal The canvas menu's sections pass through here, so the bridge can read them. */
  menu<S, U>(custom?: (defaults: S[], ui: U) => readonly S[]): (defaults: S[], ui: U) => readonly S[];
  /** @internal */
  attach(ctx: object, fsm: object, phases: ReadonlyArray<{ name: string }>, extra?: { loader?: LoaderOptions | undefined }): void;
  /** @internal */
  dispose(): void;
}

const safe = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch {
    return null;
  }
};

const rectOf = (el: Element | null | undefined): BridgeRect | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
};

const shown = (el: Element | null | undefined, rect: BridgeRect | null): boolean => {
  if (!el || !rect || rect.width <= 0 || rect.height <= 0) return false;
  try {
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  } catch {
    return true;
  }
};

/** What a press at the middle of a rectangle would land on. Null where the page has no hit testing (jsdom). */
const hit = (rect: BridgeRect | null): Element | null => {
  if (!rect || typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') return null;
  try {
    return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  } catch {
    return null;
  }
};
/** Something else lies over the element: a press at its middle would not reach it. */
const covered = (el: Element, rect: BridgeRect | null): boolean => {
  const top = hit(rect);
  return !!top && top !== el && !el.contains(top);
};

/** The kit's bar: which element is which control. */
const STOCK: Array<{ id: string; selector: string; control?: string }> = [
  { id: 'spin', selector: '#PlaceBetBtn', control: 'spin' },
  { id: 'stop', selector: '#StopBtn' },
  { id: 'autoplay', selector: '#AutoplayBtn' },
  { id: 'menu', selector: '#MainMenuToggle' },
  { id: 'bet+', selector: '#BetAmountIncrease', control: 'betPlus' },
  { id: 'bet-', selector: '#BetAmountDecrease', control: 'betMinus' },
  { id: 'buy', selector: '#FeatureBuyToggle', control: 'bonusButton' },
  // `Bar…`: the kit's own sound and speed buttons on the bar (../hud/bar-buttons).
  { id: 'sound', selector: '#BarSoundBtn, #SoundBtn, #SoundToggleBtn, #MuteBtn' },
  { id: 'turbo', selector: '#BarTurboBtn, #TurboBtn, #SpeedBtn, #TurboToggleBtn' },
  { id: 'balance', selector: '#BalanceValue' },
  { id: 'bet', selector: '#BetAmountValue' },
  { id: 'win', selector: '#WinAmountValue' },
  { id: 'freeRounds', selector: '#FreeRoundsCounterValue' },
];
const READOUTS = new Set(['balance', 'bet', 'win', 'freeRounds']);

/** Every text of a menu block, as it is shown. */
function blockText(block: unknown, out: string[] = []): string[] {
  if (!block || typeof block !== 'object') return out;
  for (const [key, value] of Object.entries(block as Record<string, unknown>)) {
    if (key === 'value' || key === 'image' || key === 'icon' || key === 'source' || typeof value === 'function') continue;
    if (typeof value === 'string') {
      if (key === 'text' || key === 'title' || key === 'label' || key === 'hint' || key === 'caption') out.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string') out.push(item);
        else blockText(item, out);
      }
    } else if (key === 'text' || key === 'content') blockText(value, out);
  }
  return out;
}

const bound = (value: unknown): { get: () => unknown; set: (v: unknown) => void } | null => {
  const v = value as { get?: () => unknown; set?: (x: unknown) => void; value?: unknown } | null;
  if (!v || typeof v !== 'object') return null;
  if (typeof v.get === 'function') return { get: () => v.get!(), set: (x) => v.set?.(x) };
  if ('value' in v) return { get: () => v.value, set: (x) => void (v.value = x) };
  return null;
};
const flag = (value: unknown): boolean => (value === undefined ? true : typeof value === 'boolean' ? value : !!bound(value)?.get());

/** A stretch with no frame this long is recorded as a `stall`, ms. */
const STALL_MS = 500;

export function installTestKit(game: KitGame, options: TestingOptions = {}): TestKit {
  const recorder = options.recorder instanceof TimelineRecorder ? options.recorder : new TimelineRecorder(options.recorder);
  const disposers: Array<() => void> = [];
  const custom = new Map<string, GameControl>();
  let hud: DomHud | null = null;
  let buy: ((id: string) => void) | null = null;
  let sceneHost: HTMLElement | null = null;
  let ctx: PhaseContext | null = null;
  let instrumented: InstrumentedRound | null = null;
  let bootError: { title: string; message: string } | null = null;
  let ready = false;
  let skips = 0;
  let via: 'hud' | 'bridge' = 'hud';
  let lastCase: TestCase | null = null;
  const openSteps: string[] = [];
  let frameTimes: number[] | null = null;
  let frameHandle = 0;
  let bootNet: (() => void) | null = null;

  // Frames, as the player sees them. While the game loads (TRC 23): how long to the first idle and
  // the longest stretch with no frame drawn. All along: every stretch of STALL_MS or more with no
  // frame is a `stall` on the timeline, so the audit can tell a slow game from a slow machine. A
  // real browser only: a test on a virtual clock has no frames.
  const load = { frames: 0, longest: 0, last: 0, handle: 0, hidden: false, on: recorder.clock === 'real' && typeof requestAnimationFrame === 'function' && typeof performance !== 'undefined' && typeof document !== 'undefined' };
  if (load.on) {
    const frame = (t: number): void => {
      if (load.last) {
        const gap = t - load.last;
        if (!ready) load.longest = Math.max(load.longest, gap);
        if (gap >= STALL_MS) recorder.record({ type: 'stall', ms: Math.round(gap), ...(load.hidden ? { hidden: true } : {}) });
      }
      load.last = t;
      load.hidden = document.hidden;
      if (!ready) load.frames++;
      load.handle = requestAnimationFrame(frame);
    };
    const hidden = (): void => void (load.hidden ||= document.hidden);
    document.addEventListener('visibilitychange', hidden);
    load.handle = requestAnimationFrame(frame);
    disposers.push(() => {
      cancelAnimationFrame(load.handle);
      document.removeEventListener('visibilitychange', hidden);
    });
  }
  let menuSections: readonly unknown[] | null = null;
  const waits = new Map<string, 'player' | 'timer'>();
  const panels = new Set<string>();

  disposers.push(
    recorder.on((e) => {
      if (e.type === 'turbo' && e.what === 'skip') skips++;
      else if (e.type === 'step') {
        if (e.edge === 'start') {
          openSteps.push(`${e.id}:${e.kind}`);
          if (e.data?.waits === 'player' || e.data?.waits === 'timer') waits.set(`${e.id}:${e.kind}`, e.data.waits);
        } else {
          const i = openSteps.indexOf(`${e.id}:${e.kind}`);
          if (i >= 0) openSteps.splice(i, 1);
          waits.delete(`${e.id}:${e.kind}`);
        }
      } else if (e.type === 'round:end') {
        openSteps.length = 0;
        waits.clear();
      }
    }),
  );

  const mock = (): MockRgs | null => (game.network.kind === 'mock' && typeof (game.network as MockRgs).forceRow === 'function' ? (game.network as MockRgs) : null);
  const phase = (): string => game.inspect().phase;

  /** An input as the player made it. Whether it was taken is known once the game has heard it. */
  const input = (action: InputAction, detail: string | undefined, taken: () => boolean): void => {
    const e: { accepted: boolean } = recorder.record({ type: 'input', action, accepted: false as boolean, via, ...(detail ? { detail } : {}) });
    queueMicrotask(() => {
      e.accepted = taken();
    });
  };

  const state = (): BridgeState => {
    const snap = game.inspect();
    if (snap.phase === 'idle') ready = true;
    const ui = hud?.ui;
    const session = ctx?.stores.session.current.get();
    const turbo = ctx?.turbo as { inFeature?: boolean; level?: number } | undefined;
    const campaign = snap.freeRounds as { roundsLeft?: number } | null;
    return {
      version: BRIDGE_VERSION,
      ready,
      covered: overlaid(),
      phase: snap.phase,
      idle: snap.phase === 'idle' && !snap.spinning && !bootError,
      round: recorder.rounds,
      inRound: instrumented?.inRound() ?? false,
      hud: instrumented?.hudState() ?? hud?.root.dataset.state ?? null,
      spin: instrumented?.spinFace() ?? 'idle',
      balance: snap.balance,
      bet: snap.bet,
      betIndex: snap.betIndex,
      bets: session?.sessionSettings.allowedBets ?? [],
      lastWin: snap.lastWin,
      currency: snap.currency,
      mode: ctx?.stores.ui.activeMode.get() ?? null,
      modes: (session?.gameSettings.gameModes ?? []).map((m) => ({ id: m.id, type: m.type, price: m.priceMultiplier })),
      autoplay: { active: !!ui?.autoplay.isActive, remaining: ui?.autoplay.count.get() ?? 0 },
      freeRounds: { active: snap.freeRoundsActive, remaining: campaign?.roundsLeft ?? null },
      feature: !!turbo?.inFeature,
      speed: turbo?.level ?? 0,
      notices: (instrumented?.notices() ?? []).map((n) => ({
        id: n.id,
        message: n.request.message,
        actions: (n.request.actions ?? (n.request.busy ? [] : [{ label: 'OK' }])).map((a) => a.label),
        blocking: !!n.request.blocking || !!n.request.busy,
        busy: !!n.request.busy,
        ...(n.request.title ? { title: n.request.title } : {}),
      })),
      dialog: ui?.noticePanel.isOpen ? { blocking: !!ui.noticeBlocking.get(), actions: ui.noticeActions.get().map((a) => String((a as { label?: unknown }).label ?? '')) } : null,
      menuOpen: !!(game.silkMenu?.isOpen.value || ui?.mainMenuPanel.isOpen),
      panels: [...panels],
      menuPending: !!(game.silkMenu as { pending?: boolean } | null)?.pending,
      waiting: waits.size ? ([...waits.values()].includes('player') ? 'player' : 'timer') : null,
      settings: ui ? safe(() => captureSettings(ui)) : null,
      locale: ui ? safe(() => ui.locale.get()) : null,
      renderer: game.stage?.renderer ? { kind: game.stage.renderer.kind, lowEnd: game.stage.renderer.lowEnd, maxFps: game.stage.renderer.maxFps } : null,
      locales: [...new Set(['en', ...((ctx?.config as { languages?: readonly string[] } | undefined)?.languages ?? KIT_LANGUAGES).map(primaryLanguage)])],
      untranslated: safe(() => untranslatedIn(ctx?.config, session?.gameSettings.config)) ?? [],
      step: openSteps.length ? openSteps[openSteps.length - 1]!.split(':').slice(1).join(':') : null,
      error: bootError,
      transport: snap.transport,
      case: lastCase ? caseFacts(lastCase) : null,
      t: recorder.time(),
      seq: recorder.position,
    };
  };

  const menu = (): BridgeMenuSection[] | null => {
    if (!menuSections) return null;
    return menuSections.map((raw) => {
      const section = raw as { id: string; title: string; content: readonly unknown[] };
      const rows: BridgeMenuRow[] = [];
      const blocks: BridgeMenuSection['blocks'] = [];
      const walk = (list: readonly unknown[]): void => {
        for (const b of list) {
          const block = b as { id?: string; type: string; label?: string; value?: unknown; enabled?: unknown; content?: readonly unknown[] };
          if (block.type === 'toggle' || block.type === 'slider' || block.type === 'choice' || block.type === 'action') {
            const value = bound(block.value)?.get();
            rows.push({ id: block.id ?? block.label ?? '', type: block.type, label: block.label ?? '', enabled: flag(block.enabled), ...(value !== undefined ? { value: value as boolean | number | string } : {}) });
          } else if (block.type === 'group' && block.content) walk(block.content);
          const title = (block as { title?: unknown }).title;
          const text = block.type === 'group' ? (typeof title === 'string' ? [title] : []) : blockText(block);
          if (text.length) blocks.push({ type: block.type, text, ...(block.id ? { id: block.id } : {}) });
        }
      };
      walk(section.content ?? []);
      return { id: section.id, title: section.title, rows, blocks };
    });
  };

  /** A row of the menu by its id, as the menu itself holds it. */
  const menuRow = (id: string): { type: string; value?: unknown; enabled?: unknown; onPress?: () => void } | null => {
    const find = (list: readonly unknown[]): unknown => {
      for (const b of list) {
        const block = b as { id?: string; type: string; content?: readonly unknown[] };
        if (block.id === id && block.type !== 'group') return block;
        const inner = block.content ? find(block.content) : null;
        if (inner) return inner;
      }
      return null;
    };
    for (const section of menuSections ?? []) {
      const found = find((section as { content: readonly unknown[] }).content ?? []);
      if (found) return found as { type: string };
    }
    return null;
  };

  /**
   * Something that is neither the game nor its bar lies over the middle of the game: a loading
   * screen that has not left yet. The game may be at idle behind it; a player cannot press yet.
   */
  const overlaid = (): boolean => {
    if (!sceneHost) return false;
    const top = hit(rectOf(sceneHost.querySelector('canvas') ?? sceneHost));
    return !!top && !sceneHost.contains(top) && !(hud?.root.contains(top) ?? false) && top !== document.body && top !== document.documentElement;
  };

  const controls = (): BridgeControl[] => {
    const out: BridgeControl[] = [];
    const root = hud?.root;
    const ui = hud?.ui as unknown as Record<string, { interactable?: boolean } | undefined> | undefined;
    if (root) {
      for (const s of STOCK) {
        if (custom.has(s.id)) continue;
        const el = root.querySelector(s.selector);
        if (!el) continue;
        const rect = rectOf(el);
        const visible = shown(el, rect);
        const under = visible && covered(el, rect);
        const label = el.getAttribute('aria-label') ?? undefined;
        const enabled = visible && !under && !(el as HTMLButtonElement).disabled && (s.control ? ui?.[s.control]?.interactable !== false : true);
        const pressed = el.getAttribute('aria-pressed') ?? el.getAttribute('aria-checked');
        out.push({
          id: s.id,
          rect,
          visible,
          enabled: READOUTS.has(s.id) ? false : enabled,
          source: 'hud',
          ...(under ? { covered: true } : {}),
          ...(label ? { label } : {}),
          ...(READOUTS.has(s.id) ? { text: el.textContent ?? '' } : s.id === 'autoplay' ? { text: root.querySelector('#AutoplayBtnCounter')?.textContent ?? '' } : {}),
          ...(pressed !== null ? { on: pressed === 'true' } : {}),
        });
      }
      root.ownerDocument.querySelectorAll('#DialogWindow.is-visible .Dialog__action').forEach((el, i) => {
        const rect = rectOf(el);
        out.push({ id: `notice:${i}`, rect, visible: shown(el, rect), enabled: true, source: 'hud', label: el.textContent ?? '' });
      });
    }
    if (sceneHost && !custom.has('game')) {
      const rect = rectOf(sceneHost.querySelector('canvas') ?? sceneHost);
      const under = overlaid();
      out.push({ id: 'game', rect, visible: !!rect && rect.width > 0 && rect.height > 0, enabled: !under, source: 'hud', label: 'The game', ...(under ? { covered: true } : {}) });
    }
    for (const [id, c] of custom) {
      let rect: BridgeRect | null = null;
      try {
        rect = c.rect?.() ?? null;
      } catch {
        rect = null;
      }
      out.push({
        id,
        rect,
        visible: !!rect && rect.width > 0 && rect.height > 0,
        enabled: c.enabled ? !!c.enabled() : !READOUTS.has(id),
        source: 'game',
        ...(c.label ? { label: c.label } : {}),
        ...(c.text ? { text: safe(() => c.text!()) ?? '' } : {}),
        ...(c.on ? { on: !!safe(() => c.on!()) } : {}),
      });
    }
    return out;
  };

  const no = (reason: string): BridgeResult => ({ ok: false, reason });
  const yes: BridgeResult = { ok: true };

  /** What the timeline calls a bridge action that the game refused. */
  const REFUSED: Record<string, InputAction> = { spin: 'spin', stop: 'stop', skip: 'skip', buy: 'buy', setBet: 'bet', autoplay: 'autoplay:start', stopAutoplay: 'autoplay:stop', openMenu: 'menu', closeMenu: 'menu', menu: 'menu', setTurbo: 'turbo', setSetting: 'menu', answer: 'notice', continue: 'continue' };

  // A press the game refused is on the timeline too: a review sees what was tried in a locked
  // state, and that nothing came of it.
  const act = (action: BridgeAction, args: Record<string, unknown> = {}): BridgeResult => {
    const from = recorder.position;
    const result = perform(action, args);
    if (!result.ok && !recorder.export({ since: from }).events.some((e) => e.type === 'input')) {
      recorder.record({ type: 'input', action: REFUSED[action] ?? 'click', accepted: false, via: 'bridge', detail: `${action}: ${result.reason ?? 'refused'}` });
    }
    return result;
  };

  const perform = (action: BridgeAction, args: Record<string, unknown> = {}): BridgeResult => {
    const ui = hud?.ui;
    if (!ui) return no(bootError ? `the game did not start: ${bootError.title}` : 'the game has not started yet');
    const own = custom.get(action);
    via = 'bridge';
    try {
      // A control of the game's own answers for itself.
      if (own?.act) {
        const before = { rounds: recorder.rounds, skips };
        const taken = own.act(args) !== false;
        if (action === 'spin' || action === 'stop' || action === 'skip') return taken && (recorder.rounds > before.rounds || skips > before.skips) ? yes : no(`the game's "${action}" control did not take it`);
        return taken ? yes : no(`the game's "${action}" control did not take it`);
      }
      switch (action) {
        case 'spin': {
          if (phase() !== 'idle') return no(`a round is in play (${phase()})`);
          const before = recorder.rounds;
          ui.spin.activate();
          return recorder.rounds > before ? yes : no('the spin button did not take the spin (locked, a notice is up, or the session is over)');
        }
        case 'stop': {
          if (phase() === 'idle') return no('no round is in play');
          const before = skips;
          ui.spin.activate();
          return skips > before ? yes : no('the spin button did not stop the round (it is not in its stop state, or a bonus does not allow it)');
        }
        case 'skip': {
          const before = skips;
          ui.bus.emit('skipRequested', undefined);
          return skips > before ? yes : no(phase() === 'idle' ? 'no round is in play' : 'the game did not take the skip (a bonus that does not allow it)');
        }
        case 'buy': {
          const id = String(args.id ?? args.mode ?? '');
          if (!id) return no('buy needs { id }');
          if (!ctx?.stores.session.mode(id)) return no(`the session has no mode "${id}"`);
          if (!ui.bonusButton.interactable) return no('the buy button is locked');
          const before = { rounds: recorder.rounds, mode: ctx.stores.ui.activeMode.get() };
          const e: { accepted: boolean } = recorder.record({ type: 'input', action: 'buy', accepted: false as boolean, via: 'bridge', detail: id });
          buy?.(id);
          e.accepted = recorder.rounds > before.rounds || ctx.stores.ui.activeMode.get() !== before.mode;
          return e.accepted ? yes : no('the buy was not taken');
        }
        case 'setBet': {
          const levels = ctx?.stores.session.current.get()?.sessionSettings.allowedBets ?? [];
          const from = ui.betStepper.index.get();
          const target = typeof args.index === 'number' ? args.index : typeof args.value === 'number' ? levels.indexOf(args.value) : typeof args.step === 'number' ? from + args.step : NaN;
          if (!Number.isInteger(target) || target < 0 || target >= ui.betStepper.count) return no('no such bet: setBet takes { index }, { value } or { step }');
          for (let i = 0; i < 200 && ui.betStepper.index.get() !== target; i++) {
            const button = target > ui.betStepper.index.get() ? ui.betPlus : ui.betMinus;
            const at = ui.betStepper.index.get();
            if (!button.interactable) break;
            button.activate();
            if (ui.betStepper.index.get() === at) break;
          }
          const moved = ui.betStepper.index.get() !== from;
          if (moved || target === from) recorder.record({ type: 'input', action: 'bet', accepted: ui.betStepper.index.get() === target, via: 'bridge', detail: String(target) });
          return ui.betStepper.index.get() === target ? yes : no('the bet is locked');
        }
        case 'openMenu':
        case 'closeMenu': {
          const want = action === 'openMenu';
          const open = (): boolean => !!(game.silkMenu?.isOpen.value || ui.mainMenuPanel.isOpen);
          if (open() !== want) ui.mainMenuPanel.toggle();
          return yes;
        }
        case 'autoplay': {
          const count = Number(args.count ?? 10);
          if (ui.autoplay.isActive) return no('autoplay is already running');
          if (phase() !== 'idle' || !ui.autoplayMenuButton.interactable) return no('autoplay cannot start now');
          if (typeof args.stopOnFeature === 'boolean') ui.stopOnFeature.set(args.stopOnFeature);
          if (typeof args.stopOnAnyWin === 'boolean') ui.stopOnAnyWin.set(args.stopOnAnyWin);
          const limits = { ...(typeof args.lossLimit === 'number' ? { lossLimit: args.lossLimit } : {}), ...(typeof args.singleWinLimit === 'number' ? { singleWinLimit: args.singleWinLimit } : {}) };
          ui.autoplay.begin(count, limits);
          return ui.autoplay.isActive ? yes : no('autoplay did not start');
        }
        case 'stopAutoplay': {
          if (!ui.autoplay.isActive) return no('autoplay is not running');
          ui.autoplay.stop();
          return yes;
        }
        case 'setTurbo': {
          // 0 normal, 1 turbo, 2 super turbo; in the base game, in the bonus, or (the default) in both.
          const level = Number(args.level ?? 1);
          const scopes = args.scope === 'bonus' ? (['bonus'] as const) : args.scope === 'base' ? (['base'] as const) : (['base', 'bonus'] as const);
          for (const scope of scopes) ui.speeds.forEach((s, i) => s[scope].set(i + 1 === level));
          return yes;
        }
        case 'setSetting': {
          // What the menu's own rows end in: sound, music, the mute, spacebar to spin.
          const next: Settings = {};
          if (typeof args.muted === 'boolean') next.muted = args.muted;
          if (typeof args.spacebar === 'boolean') next.spacebar = args.spacebar;
          if (typeof args.sfx === 'number') next.sfx = args.sfx;
          if (typeof args.music === 'number') next.music = args.music;
          if (!Object.keys(next).length) return no('setSetting takes { muted }, { spacebar }, { sfx } or { music }');
          applySettings(ui, next);
          return yes;
        }
        case 'menu': {
          // A row of the menu by its id: set a switch, a slider or a choice, or press an action.
          const row = menuRow(String(args.id ?? ''));
          if (!row) return no(menuSections ? `the menu has no row "${String(args.id ?? '')}"` : 'the game has a menu of its own: the bridge cannot read it');
          if (!flag(row.enabled)) return no('the row is disabled');
          if (row.type === 'action') row.onPress?.();
          else {
            const value = bound(row.value);
            if (!value) return no('the row has no value');
            value.set(args.value ?? !value.get());
          }
          return yes;
        }
        case 'answer': {
          const open = instrumented?.notices() ?? [];
          const notice = typeof args.id === 'number' ? open.find((n) => n.id === args.id) : open[open.length - 1];
          if (!notice) return no('no notice is up');
          if (notice.request.busy) return no('the notice is a spinner: it has no answer');
          const labels = (notice.request.actions ?? [{ label: 'OK' }]).map((a) => a.label);
          const index = typeof args.label === 'string' ? labels.findIndex((l) => l.toLowerCase() === String(args.label).toLowerCase()) : Number(args.index ?? 0);
          if (index < 0 || index >= labels.length) return no(`the notice offers ${labels.join(', ')}`);
          recorder.record({ type: 'input', action: 'notice', accepted: true, via: 'bridge', detail: labels[index]! });
          notice.answer(index);
          return yes;
        }
        case 'continue': {
          // A screen that waits for a tap takes it anywhere on the game.
          const target = sceneHost?.querySelector('canvas') ?? sceneHost;
          const rect = rectOf(target);
          if (!target || !rect) return no('the game has no surface to tap: register a "continue" control');
          const at = { clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2, bubbles: true, cancelable: true };
          recorder.record({ type: 'input', action: 'continue', accepted: true, via: 'bridge', x: at.clientX, y: at.clientY });
          const P = (typeof PointerEvent === 'function' ? PointerEvent : MouseEvent) as typeof MouseEvent;
          for (const type of ['pointerdown', 'pointerup']) target.dispatchEvent(new P(type, { ...at, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 } as MouseEventInit));
          target.dispatchEvent(new MouseEvent('click', at));
          return yes;
        }
        default:
          return no(`no such action "${action}". The actions: spin, stop, skip, buy, setBet, openMenu, closeMenu, autoplay, stopAutoplay, setTurbo, setSetting, menu, answer, continue${custom.size ? `, ${[...custom.keys()].join(', ')}` : ''}`);
      }
    } finally {
      via = 'hud';
    }
  };

  const probe = (opts: { frames?: boolean } = {}): BridgeProbe => {
    const app = game.stage?.app as { stage?: { children?: unknown[] }; ticker?: { count?: number } } | undefined;
    const count = (node: { children?: unknown[] } | undefined): number => {
      if (!node) return 0;
      let n = 1;
      for (const c of node.children ?? []) n += count(c as { children?: unknown[] });
      return n;
    };
    let frames: BridgeProbe['frames'] = null;
    if (frameTimes) {
      const sorted = [...frameTimes].sort((a, b) => a - b);
      frames = sorted.length
        ? { count: sorted.length, avgMs: sorted.reduce((s, v) => s + v, 0) / sorted.length, p95Ms: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!, maxMs: sorted[sorted.length - 1]! }
        : { count: 0, avgMs: 0, p95Ms: 0, maxMs: 0 };
      frameTimes.length = 0;
    }
    if (opts.frames && !frameTimes && typeof requestAnimationFrame === 'function') {
      const times: number[] = (frameTimes = []);
      let last = 0;
      const tick = (t: number): void => {
        if (last) times.push(t - last);
        if (times.length > 20_000) times.splice(0, 10_000);
        last = t;
        frameHandle = requestAnimationFrame(tick);
      };
      frameHandle = requestAnimationFrame(tick);
    }
    const memory = (globalThis.performance as unknown as { memory?: { usedJSHeapSize?: number } } | undefined)?.memory;
    return {
      t: recorder.time(),
      domNodes: typeof document !== 'undefined' ? document.getElementsByTagName('*').length : 0,
      displayObjects: app?.stage ? count(app.stage) : null,
      tickerListeners: typeof app?.ticker?.count === 'number' ? app.ticker.count : null,
      heapBytes: typeof memory?.usedJSHeapSize === 'number' ? memory.usedJSHeapSize : null,
      frames,
      events: recorder.position,
    };
  };

  /** The game's own scenarios, and those a driver added, ride along with whatever the caller asks for. */
  const named: CaseScenario[] = [...(options.scenarios ?? [])];
  const caseOptions = (opts: CaseOptions = {}): CaseOptions => ({ ...opts, ...(named.length || opts.scenarios?.length ? { scenarios: [...named, ...(opts.scenarios ?? [])] } : {}) });
  const scenarios = (add: ReadonlyArray<CaseScenario> = []): Array<{ name: string; mode: string; about?: string }> => {
    for (const one of add) {
      if (!one || typeof one.name !== 'string' || typeof one.mode !== 'string' || (typeof one.where !== 'string' && typeof one.where !== 'function')) {
        throw new Error('[artubeplate] a scenario is { name, mode, where }, with `where` a function or the text of a JavaScript expression (a function does not cross into a page: give it to the game, `testing: { scenarios }`)');
      }
      const at = named.findIndex((x) => x.name === one.name && x.mode === one.mode);
      if (at >= 0) named[at] = one;
      else named.push(one);
    }
    return named.map((x) => ({ name: x.name, mode: x.mode, ...(x.about ? { about: x.about } : {}) }));
  };

  const needMock = (): MockRgs => {
    const m = mock();
    if (!m) throw new Error('[artubeplate] this needs the mock RGS: a real session cannot be scripted');
    return m;
  };

  const force = async (what: CaseSelector): Promise<BridgeResult & { case?: TestCase }> => {
    const m = mock();
    if (!m) return no('only the mock RGS can force a round');
    let found: TestCase | null;
    try {
      found = await findCase(await m.math(), what, caseOptions());
    } catch (e) {
      return no(e instanceof Error ? e.message : String(e));
    }
    if (!found) return no(`the math has no round for ${JSON.stringify(what)}`);
    m.forceRow(found.mode, found.row);
    lastCase = found;
    recorder.record({ type: 'case', facts: caseFacts(found) });
    return { ok: true, case: found };
  };

  const play = async (what: CaseSelector): Promise<BridgeResult & { case?: TestCase }> => {
    if (phase() !== 'idle') return no(`a round is in play (${phase()})`);
    const forced = await force(what);
    if (!forced.ok || !forced.case) return forced;
    const c = forced.case;
    const active = ctx?.stores.ui.activeMode.get() ?? null;
    let started: BridgeResult;
    if (c.modeType === 'Purchase') started = act('buy', { id: c.mode });
    else {
      // SPIN plays whatever mode is on: put the right one on first (a boost, or none).
      if (c.modeType === 'LuckyBet' && active !== c.mode) act('buy', { id: c.mode });
      else if (c.modeType === 'None' && active) hud?.ui.bus.emit('buttonActivated', { id: 'disable-modifier' });
      started = act('spin');
    }
    if (!started.ok) {
      // The row must not wait for some later round.
      const queue = (mock() as unknown as { forceQueue?: Array<{ mode: string; row: number }> } | null)?.forceQueue;
      const i = queue ? queue.findIndex((f) => f.mode === c.mode && f.row === c.row) : -1;
      if (queue && i >= 0) queue.splice(i, 1);
      return { ...started, case: c };
    }
    return { ok: true, case: c };
  };

  const bridge: TestBridge = {
    version: BRIDGE_VERSION,
    state,
    controls,
    act,
    timeline(opts = {}) {
      const t = recorder.export(opts);
      if (opts.clear) recorder.clear();
      return t;
    },
    audit: (opts) => auditTimeline(recorder.export(), opts ?? {}),
    mark: (name, data) => recorder.mark(name, data),
    probe,
    menu,
    cases: async (opts) => pickCases(await needMock().math(), caseOptions(opts)),
    scenarios,
    force,
    play,
    mock(method, ...args) {
      const m = needMock();
      if (!(MOCK_METHODS as readonly string[]).includes(method)) throw new Error(`[artubeplate] mock("${method}"): not one of ${MOCK_METHODS.join(', ')}`);
      const out = (m as unknown as Record<string, (...a: unknown[]) => unknown>)[method]!(...args);
      // The scripting methods return the mock itself for chaining: that is not data.
      return out === m || out instanceof Promise ? undefined : out;
    },
    async rows(mode, filter = {}) {
      const art = await needMock().math();
      const m = art.modes.get(mode);
      if (!m) return [];
      const rows = await needMock().rowsWhere(mode, (mult, book) => {
        const x = mult / art.betCredit;
        if (filter.minX !== undefined && x < filter.minX) return false;
        if (filter.maxX !== undefined && x > filter.maxX) return false;
        if (filter.has?.some((t) => !book.includes(`"${t}"`))) return false;
        if (filter.lacks?.some((t) => book.includes(`"${t}"`))) return false;
        return true;
      });
      return filter.limit ? rows.slice(0, filter.limit) : rows;
    },
  };

  if (options.bridge !== false && typeof window !== 'undefined') {
    const w = window as unknown as Record<string, unknown>;
    w[BRIDGE_GLOBAL] = bridge;
    disposers.push(() => {
      if (w[BRIDGE_GLOBAL] === bridge) delete w[BRIDGE_GLOBAL];
    });
  }

  let live = true;
  const roundTimeline: RoundTimeline = {
    mark: (name, data) => void (live && recorder.mark(name, data)),
    step: (kind, data) => (live ? recorder.step(kind, data) : () => {}),
    during: (kind, work, data) => (live ? recorder.during(kind, work, data) : typeof work === 'function' ? work() : work),
    reelStop: (reel) => void (live && recorder.reelStop(reel)),
  };

  return {
    recorder,
    roundTimeline,
    bridge,
    controls: {
      register(id, control) {
        custom.set(id, control);
        return () => {
          if (custom.get(id) === control) custom.delete(id);
        };
      },
    },
    timeline: (opts) => recorder.export(opts),
    audit: (opts) => auditTimeline(recorder.export(), opts ?? {}),
    menu(custom) {
      return (defaults, ui) => {
        const out = custom ? custom(defaults, ui) : defaults;
        menuSections = out;
        return out;
      };
    },
    boot(screen) {
      // The first connection: a retry while the game loads is on the timeline (TRC 23).
      try {
        bootNet = game.network.on('connecting', () => void recorder.record({ type: 'net', event: 'connecting', detail: 'boot' }));
      } catch {
        bootNet = null;
      }
      const s = screen as unknown as { error: (opts: { title: string; message: string }) => unknown };
      const orig = s.error.bind(s);
      s.error = (opts) => {
        bootError = { title: opts.title, message: opts.message };
        recorder.record({ type: 'boot', stage: 'error', title: opts.title, message: opts.message });
        return orig(opts);
      };
    },
    hud(mounted, hooks) {
      hud = mounted;
      buy = hooks.buy;
      sceneHost = hooks.sceneHost;
      // The campaign counter is written on the HUD itself, not through the round's port.
      const setFreeRounds = mounted.setFreeRounds.bind(mounted);
      mounted.setFreeRounds = (n: number) => {
        recorder.record({ type: 'counter', target: 'freeRounds', value: n });
        setFreeRounds(n);
      };
      disposers.push(() => {
        mounted.setFreeRounds = setFreeRounds;
      });
      // An error the bar shows by itself (an autoplay run the balance cannot pay) is on the timeline too.
      const bar = mounted.ui as unknown as { showRgsError: (code: string, opts?: unknown) => void };
      const showRgsError = bar.showRgsError.bind(bar);
      bar.showRgsError = (code, opts) => {
        const last = recorder.last;
        if (!(last && last.type === 'error' && last.code === code)) recorder.record({ type: 'error', code });
        showRgsError(code, opts);
      };
      disposers.push(() => {
        delete (bar as { showRgsError?: unknown }).showRgsError;
      });
      // Registered before the game's own listeners: an input is on the timeline before what it causes.
      disposers.push(
        mounted.on('spinRequested', () => {
          const before = { rounds: recorder.rounds, skips };
          if (phase() === 'idle') input('spin', undefined, () => recorder.rounds > before.rounds);
          else input('stop', undefined, () => skips > before.skips);
        }),
        mounted.on('skipRequested', () => {
          const before = skips;
          input('skip', undefined, () => skips > before);
        }),
        mounted.on('autoplayStarted', (p) => input('autoplay:start', String(p.count), () => true)),
        mounted.on('autoplayStopped', () => input('autoplay:stop', undefined, () => true)),
        mounted.on('holdSpinStarted', () => input('hold:start', undefined, () => true)),
        mounted.on('holdSpinStopped', () => input('hold:stop', undefined, () => true)),
        mounted.on('cardActivated', ({ id }) => input('buy', id, () => true)),
        // A notice opening its panel is the game speaking, not the player.
        mounted.on('panelToggled', ({ id, open }) => {
          if (open) panels.add(id);
          else panels.delete(id);
          if (!/notice/i.test(id)) input('menu', `${id} ${open ? 'open' : 'closed'}`, () => true);
        }),
        mounted.on('turboChanged', ({ id, index }) => input('turbo', `${id} ${index}`, () => true)),
      );
    },
    attach(context, fsm, phases, extra = {}) {
      ctx = context as PhaseContext;
      Object.assign(recorder.meta, { loader: { artube: extra.loader?.artube !== false } }, options.meta);
      bootNet?.();
      bootNet = null;
      instrumented = instrumentRound({ recorder, fsm: fsm as unknown as FSM, ctx, phases: phases as unknown as ReadonlyArray<Phase>, counters: !!hud });
      Object.assign(recorder.meta, options.meta);
      disposers.push(() => instrumented?.dispose());
      // The first idle: the game can be played.
      const off = recorder.on((e) => {
        if (e.type !== 'phase' || e.name !== 'idle') return;
        off();
        queueMicrotask(() => {
          ready = true;
          recorder.record({ type: 'boot', stage: 'ready', ...(load.on ? { sinceLoadMs: Math.round(performance.now()), longestFrameMs: Math.round(load.longest), frames: load.frames } : {}) });
        });
      });
      disposers.push(off);
    },
    dispose() {
      live = false;
      if (frameHandle && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frameHandle);
      for (const d of disposers.splice(0).reverse()) {
        try {
          d();
        } catch {
          /* one part failing to let go must not keep the rest */
        }
      }
    },
  };
}

/** The texts of the running game that read in English though it shows another language. */
function untranslatedIn(config: unknown, mathConfig: unknown): string[] {
  const copy = currentCopy();
  if (copy.language === 'en') return [];
  const modes = (config as { modes?: Record<string, { name?: string; description?: string; volatility?: string; confirm?: string }> } | undefined)?.modes;
  return [...Object.keys(copy.english).filter((key) => !copy.has(key)), ...Object.entries(mathTexts(mathConfig, modes)).filter(([key, text]) => copy.lacks(key, text)).map(([key]) => key)];
}
