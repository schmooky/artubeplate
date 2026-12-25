// createArtubeGame: the one-call façade. `start()` runs the whole Artube boot with zero game
// involvement:
//
//   Artube loader → connect (real SignalR hub, or the mock playing the game's own math) →
//   `session` → HUD (open-slot-ui DOM, built from the SESSION: currency, bets, modes, prices,
//   RTP) → the game's scene → idle, then the operator's free-rounds offer and a round left
//   unseen by a reload.
//
// …and then it owns the platform's rules for the life of the session: stake by INDEX, never
// replay a spin, reconnect → `session` → replace state, free rounds (`betIndex: null`, activate
// once per connection, re-activate after a reconnect), errors by `errorId`, the max-win cap
// modal, one-connection-per-session, session end, demo sessions, autoplay, speed + slam-stop,
// buy features and lucky bets, audio, gamification.
//
// The game supplies config + a pure `interpretBook` + `mountView` (+ its Present phase, audio).

import { mountDomHud, type DomHud, type DomHudOptions } from '@open-slot-ui/dom';
import { configureTypography } from '../ui/typography';
import { ensureFonts } from '../ui/fonts';
import { activeTheme, setActiveTheme } from '../theme/active';
import { applyThemeVars, themeWithFont, themedConfig, themedLoader, themedMenu, themedPaint } from '../theme/apply';
import type { CompiledTheme } from '../theme/types';
import type { CurrencySpec } from '@open-slot-ui/core';
import { readRuntime, isArtubeLaunch, urlParam, MOCK_ALLOWED, type RuntimeConfig } from '../rgs/runtime';
import { loadNetwork, type CreateNetworkOptions } from '../rgs/index';
import type { MockRgs, MockRgsOptions } from '../rgs/MockRgs';
import type { RgsTransport } from '../rgs/network';
import { RgsError, RGS_ERRORS, rgsErrorFrom } from '../rgs/errors';
import type { FreeRoundCampaign, GameModeInfo, SessionResponse } from '../rgs/protocol';
import { RootStore } from '../stores/index';
import { RealTicker, type Ticker } from '../engine/ticker';
import { TurboClock, type TurboState } from '../engine/turbo';
import { makeStep } from '../engine/step';
import { FSM, type AudioPort, type Phase, type PhaseContext, type ViewHooks } from '../engine/fsm';
import { defaultPhases, SettlePhase } from '../engine/phases';
import { playGuarded } from '../engine/roundGuard';
import { presentRgsError } from '../engine/errors';
import { exactMoney, type GameRound, type InterpretBook, type RoundInfo } from '../engine/round';
import type { HudPort } from '../engine/hud-port';
import { currencyFor } from '../currency';
import { artubeplateSkinCss } from '../skin';
import { fitToSlot } from '../skin/fit';
import { bindMixerToHud, startMusicOnFirstGesture, type MixerLike } from '../audio/bind';
import { bindAutoplayStop, mountBarButtons, scopeSpeedLevel } from '../hud/bar-buttons';
import { bindInputSounds, type InputSoundMap } from '../audio/inputs';
import type { GameAudioOptions, SoundEntry } from '../audio';
import { resolveGameConfig, type GameConfig } from './config';
import { BAR_COPY, buildSpec, buyCardsFor, baseModeOf } from './spec';
import { ENGLISH, loadCopy, say, setCurrentCopy, type Copy, type MessageVars } from '../i18n';
import { frcChoice, frcNotice, rememberFrcChoice } from './frc';
import { domHudPort, hudDirection, livesPips } from './hudAdapter';
import { createGameLoader, studioScreens, type GameLoader, type LoaderOptions } from './loader';
import { bootScreen } from './bootError';
import { gamificationView, startGamification, type GamificationOptions, type GamificationView } from './gamification';
import { autoplayLoop } from './autoplay';
import type { GameOrientation, PortraitFrame, PortraitOptions } from './portrait';
import type { DevTools, DevToolsOptions } from '../dev/tools';
import type { DevIsles, DevIslesOptions } from '../dev/isles';
import type { GameStage, PixiOptions } from '../pixi/stage';
import type { SilkHud, SilkHudOptions } from '../hud/silk-hud';
import type { MountSilkMenuOptions, MountedSilkMenu } from '../menu';
import type { TestKit, TestingOptions } from '../testing/kit';
import type { RoundTimeline } from '../testing/timeline';

declare const __ARTUBEPLATE_MOCK__: boolean | undefined;
// Set by the Vite plugin: true on a dev server and in a build made for tests, false in every other
// build, which then has no test kit in it at all (../testing/kit). Undefined without the plugin.
declare const __ARTUBEPLATE_TEST__: boolean | undefined;

/** Declarative audio: the core builds the zvuk mixer (in its own lazy chunk) and wires it. */
export interface AudioSpec extends GameAudioOptions {
  sounds: SoundEntry[];
  inputSounds?: InputSoundMap;
  /** A `kind:'music'` entry the core starts on the first user gesture. */
  bgm?: string;
  bgmFadeIn?: number;
  /**
   * Beds under the music (`kind:'music'` entries, an ambience track say) the core starts on the
   * first user gesture beside the bgm. They loop on the MUSIC row and are never crossfaded.
   */
  ambience?: string | string[];
  /** Seconds the beds fade in over. Default 2. */
  ambienceFadeIn?: number;
}

/** Handed to `mountView`: everything the scene needs, after the session is known. */
export interface ViewContext {
  config: GameConfig;
  stores: RootStore;
  hud: DomHud;
  ticker: Ticker;
  /**
   * A text of the game in the language it shows: the game's own (`messages`, `loadMessages`), the
   * kit's, else English, with `{{placeholders}}` filled. The key itself where no one has it.
   */
  t(key: string, vars?: MessageVars): string;
  /** The words behind `t`: the language shown (`copy.language`), its direction, `copy.text` for a math text. */
  copy: Copy;
  audio: AudioPort | null;
  turbo: TurboState;
  loader: GameLoader;
  /** The session as the RGS sent it. */
  session: SessionResponse;
  /** `gameSettings.config`: the manifest's `settings.config`, verbatim. */
  gameConfig: unknown;
  /** `mock` when running on the local mock RGS. */
  transport: 'artube' | 'mock';
  /**
   * The game's Pixi application, made by the core (`pixi` option): draw the scene on it. The HUD
   * and the dev isles have their own layers above whatever the game adds to `app.stage`. Null
   * with `pixi: false`.
   */
  app: GameStage['app'] | null;
  /**
   * What draws the game: `kind` is `'webgl2'`, `'webgl1'` or `'canvas'`, and `lowEnd` is true on
   * Canvas, where a game leaves out its heavy effects. Null with `pixi: false`. docs/RENDERERS.md
   */
  renderer: GameStage['renderer'] | null;
  /** The application with its HUD and overlay layers and its frame gate (`stage.hold()`). */
  stage: GameStage | null;
  /** The portrait column, with `orientation: 'portrait'` (its backdrop, its turn prompt). Else null. */
  portrait: PortraitFrame | null;
  /** The round's timeline while it is recorded (tests, a dev build): name the scene's own moments on it. */
  timeline?: RoundTimeline;
}

/** Dev tools on the mock RGS, and how they show on screen. */
export interface DevOptions extends DevToolsOptions {
  /** The pixi-silk isles (stats, cheats) on the core's stage. `false`: the headless tools only. */
  isles?: DevIslesOptions | false;
}

export interface CreateArtubeGameOptions<T = unknown, V = unknown, P = unknown> {
  config: GameConfig;
  /**
   * One font family for every text: the bar, its menus and dialogs, the canvas menu, and the
   * canvas text roles (`label`, `WinBox`, the intro, announcers). The same as setting
   * `config.spec.theme.type.family` and calling `configureTypography({ fontFamily })`. A family
   * named in the config's theme wins for the bar. The font files are yours to ship and load
   * (`ensureFonts`, docs/FONTS.md).
   */
  font?: string;
  /**
   * The studio's theme, compiled from `artubeplate.theme.json`: the default export of
   * `artubeplate:theme` with the Vite plugin, or the module `artubeplate theme build` writes. It
   * is the default look of the bar, the painted bar, the canvas menu, the intro, the announcers,
   * the loading screens and the canvas text, and its font faces are awaited before the game
   * mounts. Anything set here or in the config (`config.spec.theme`, `paint.theme`, a menu or
   * intro theme, `font`) wins over it, key by key. docs/THEME.md
   */
  theme?: CompiledTheme;
  /** The book payload (`spinResult.payload`, typed `P`) → your model. Pure. */
  interpretBook: InterpretBook<T, P>;
  /** Mount your scene; the returned object is `ctx.view` in the phases (may implement ViewHooks). */
  mountView: (host: HTMLElement, ctx: ViewContext) => V | Promise<V>;
  /** Your Present phase (+ any overrides). Idle/Spin/Settle are provided. */
  phases?: Phase<T, V, P>[];
  audio?: AudioPort | AudioSpec | null;
  /** Override the transport entirely (tests). */
  network?: RgsTransport;
  /** Override launch params (tests / embedding). */
  runtime?: Partial<RuntimeConfig>;
  /** Defaults for the local mock RGS (the math URL, starting balance…); the URL's knobs win. */
  mock?: MockRgsOptions;
  /** Options for the real SignalR client. */
  artube?: CreateNetworkOptions['artube'];
  /** Where the HUD mounts (default `document.body`). */
  hudHost?: HTMLElement;
  /** Where the scene mounts (default `hudHost`). */
  sceneHost?: HTMLElement;
  /**
   * `portrait`: an upright game only. It lives in a column of the portrait aspect; a wider screen
   * shows the game's picture, blurred, at the sides, and a phone held sideways is asked to turn
   * upright while the game waits. The HUD is the upright phone bar. `hudHost` and `sceneHost`
   * move into the column. `any` (the default): the game lays out for any screen. docs/PORTRAIT.md
   */
  orientation?: GameOrientation;
  /** The column's shape, the side backdrop and the turn prompt, with `orientation: 'portrait'`. */
  portrait?: PortraitOptions;
  /** Passthrough to `mountDomHud` (icons, keyboard, motion, channel…). */
  hudOptions?: Omit<DomHudOptions, 'container' | 'skin' | 'features' | 'onBuy'>;
  /**
   * The bar's direction. `auto` (the default) follows the HUD language: Arabic, Hebrew, Persian,
   * Urdu and their kin mirror the bar, in HTML and in the Silk paint. `ltr` keeps it as it is in
   * every language; `rtl` mirrors it in every language.
   */
  dir?: 'ltr' | 'rtl' | 'auto';
  /**
   * The loading screens. `manual: true`: the game calls `ctx.loader.done()` when its art is in.
   * `studio`: the studio's own screen after the Artube one (a logo over a blurred picture, a
   * progress bar, an exit that hands over to the intro), or a screen object of your own.
   * `artube: false`: no Artube screen (only where the platform has agreed to that).
   */
  loader?: LoaderOptions;
  /** The platform's gamification widget, started only when the session carries a token. */
  gamification?: GamificationOptions | false;
  /**
   * Dev tools on the mock RGS (`game.dev`): cheats built from the math this game ships with (win
   * tiers, the books' events, and the game's own `custom` ones) and the mock's scripted network
   * trouble. Never present on a real launch, nor in a build for Artube (no mock, no math).
   * `false` leaves them out of a mock launch too. On the core's stage they show as pixi-silk
   * isles: frame stats on the left edge, the cheats on the right (the key under Esc opens them).
   * `?stats=1` shows the stats isle on any launch.
   */
  dev?: DevOptions | false;
  /**
   * The Pixi application the core makes for the game, the HUD and the dev isles (`ctx.app` in
   * `mountView`): Pixi's own options plus `maxResolution`, `renderOnDemand` and `lowEnd`.
   * `false`: the game keeps its own renderer and the core makes none.
   */
  pixi?: PixiOptions | false;
  /**
   * How the bar is painted. `'silk'` (the default when the kit owns the Pixi stage): pixi-silk
   * draws it on the game's canvas and the HTML bar stays as the invisible layout, input and
   * accessibility layer. `'dom'`: the HTML bar shows as it is. `?hud=dom` in the URL forces the
   * HTML bar for one launch. An object is `'silk'` with options (theme, painters, skins).
   */
  paint?: 'silk' | 'dom' | SilkHudOptions;
  /**
   * The menu (settings, paytable, rules). `'silk'` (the default when the kit owns the Pixi stage):
   * a panel on the game's canvas drawn with pixi-silk, with rich text in any script, and the game
   * frozen into one picture behind it. `'dom'`: open-slot-ui's HTML menu. `?menu=dom` in the URL
   * forces the HTML menu for one launch. An object is `'silk'` with options (sections, theme, freeze).
   */
  menu?: 'silk' | 'dom' | MountSilkMenuOptions;
  /**
   * Whose bar the player sees. `'stock'` (the default): the kit's bar. `'own'`: the game lays out
   * its own from the blocks in `@artubeplate/core/hud` (docs/LAYOUT.md). The stock bar is then not
   * drawn and takes no taps, but stays for the keyboard and screen readers, and its panels
   * (autoplay, menu, buy) still open. `?hud=dom` in the URL brings the stock bar back for one launch.
   */
  bar?: 'stock' | 'own';
  /**
   * The test kit: the round timeline and the bridge on `window.__ARTUBEPLATE__` (docs/TESTING.md).
   * With the artubeplate Vite plugin it is on in `vite dev` and in a build made for tests, and
   * never in any other build, whatever is set here. `false` leaves it out of those too. Without
   * the plugin (a unit test that imports the core's source) `true` or options turn it on.
   */
  testing?: boolean | TestingOptions;
}

export interface GameSnapshot {
  phase: string;
  balance: number;
  bet: number;
  betIndex: number;
  lastWin: number;
  currency: string | null;
  spinning: boolean;
  freeRounds: FreeRoundCampaign | null;
  freeRoundsActive: boolean;
  transport: 'artube' | 'mock';
}

export interface ArtubeGame {
  start(): Promise<void>;
  dispose(): void;
  /** Current phase + store values (for harnesses and tests: no screenshots needed). */
  inspect(): GameSnapshot;
  /** Spin exactly as the spin button does (only from idle). */
  requestSpin(): boolean;
  /** Play a mode once (a bought feature) exactly as the buy sheet does. */
  requestBuy(modeId: string): boolean;
  /** The transport. In local dev it is the MockRgs instance (script it: forceRow, failNext…). */
  readonly network: RgsTransport;
  /** The HUD, once mounted. */
  readonly hud: DomHud | null;
  /** The dev tools, once the game runs on the mock RGS (see `CreateArtubeGameOptions.dev`); else null. */
  readonly dev: DevTools | null;
  /** The core's Pixi stage, once made (see `CreateArtubeGameOptions.pixi`); else null. */
  readonly stage: GameStage | null;
  /** The dev isles on that stage, once mounted; else null. */
  readonly isles: DevIsles | null;
  /** The Silk HUD, when the bar is painted on the canvas. Null with `paint: 'dom'` or no stage. */
  readonly silkHud: SilkHud | null;
  /** The canvas menu, once mounted. Null with `menu: 'dom'` or no stage. */
  readonly silkMenu: MountedSilkMenu | null;
  /** The portrait column, once started with `orientation: 'portrait'`; else null. */
  readonly portrait: PortraitFrame | null;
  /** The test kit (timeline, bridge, controls), in dev and test builds once started; else null. */
  readonly testing: TestKit | null;
}

const LAST_SEEN_KEY = 'artubeplate.lastRound';

// The last round this player saw to the end, per GAME and kept across sessions: Artube's
// `session` hands back the player's last round even in a brand-new session, so "you missed this"
// must mean missed on this device, not "new tab".
function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the unseen-round replay won't be offered */
  }
}

function isAudioSpec(a: unknown): a is AudioSpec {
  return !!a && typeof a === 'object' && Array.isArray((a as AudioSpec).sounds);
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The HUD's font family when the game's theme sets one (the boot screen wears it too). */
function themeFont(config: GameConfig): string | undefined {
  const family = (config.spec?.theme as { type?: { family?: unknown } } | undefined)?.type?.family;
  return typeof family === 'string' && family ? family : undefined;
}

/** The config with `family` as the HUD theme's font, unless the theme names one already. */
function withFont(config: GameConfig, family: string): GameConfig {
  if (themeFont(config)) return config;
  const spec = (config.spec ?? {}) as Record<string, unknown> & { theme?: Record<string, unknown> & { type?: Record<string, unknown> } };
  return { ...config, spec: { ...spec, theme: { ...spec.theme, type: { ...spec.theme?.type, family } } } } as GameConfig;
}

/** The bar's buttons are glyph-only: give each an accessible name, in the language the game shows. */
const ariaLabels = (): Record<string, string> => ({
  PlaceBetBtn: say('aria.spin'),
  StopBtn: say('aria.stop'),
  StartAutoplayBtn: say('aria.autoplay.start'),
  StopAutoplayBtn: say('aria.autoplay.stop'),
  AutoplayBtn: say('aria.autoplay'),
  MainMenuToggle: say('aria.menu'),
  BetAmountIncrease: say('aria.bet.up'),
  BetAmountDecrease: say('aria.bet.down'),
  FeatureBuyToggle: say('aria.buy'),
  FeatureBuyAmountIncrease: say('aria.bet.up'),
  FeatureBuyAmountDecrease: say('aria.bet.down'),
});
function labelHud(root: HTMLElement): void {
  for (const [id, label] of Object.entries(ariaLabels())) root.querySelector(`[id="${id}"]`)?.setAttribute('aria-label', label);
}

/** How often an idle, visible game reads the wallet again (see `refreshBalance`). */
const BALANCE_POLL_MS = 30_000;

export function createArtubeGame<T = unknown, V = unknown, P = unknown>(options: CreateArtubeGameOptions<T, V, P>): ArtubeGame {
  // The theme goes under everything the game set itself. The `font` option is the game's own too.
  const theme = options.theme ? themeWithFont(options.theme, options.font) : null;
  const themed = theme ? { ...options, config: themedConfig(options.config, theme), ...(options.loader ? { loader: themedLoader(options.loader, theme) } : {}) } : options;
  const opts = options.font ? { ...themed, config: withFont(themed.config, options.font) } : themed;
  if (theme) {
    configureTypography(theme.typography);
    setActiveTheme(theme);
  }
  if (options.font) configureTypography({ fontFamily: options.font });
  const runtime = readRuntime({ overrides: opts.runtime, ...(opts.config.gameServerId ? { gameServerId: opts.config.gameServerId } : {}) });
  const lastSeenKey = (): string => `${LAST_SEEN_KEY}.${runtime.game || opts.config.title}`;
  const stores = new RootStore();
  const ticker = new RealTicker();
  const turbo = new TurboClock(opts.config.turboSpeeds);
  /** The effective config (the game's, merged with `fromSession` once the session is known). */
  let config: GameConfig = opts.config;
  let audio: AudioPort | null = opts.audio && !isAudioSpec(opts.audio) ? opts.audio : null;
  const disposers: Array<() => void> = [];
  let destroyStage: (() => void) | null = null;
  /** A full-screen panel (the canvas menu) is up or asked for: automatic rounds wait for it. */
  let panelHold: () => boolean = () => false;
  let hud: DomHud | null = null;
  let dev: DevTools | null = null;
  let stage: GameStage | null = null;
  let isles: DevIsles | null = null;
  let silkHud: SilkHud | null = null;
  let silkMenu: MountedSilkMenu | null = null;
  let portrait: PortraitFrame | null = null;
  let kit: TestKit | null = null;
  /** The turn prompt is up (a portrait game on a phone held sideways): automatic rounds wait. */
  const turnHold = (): boolean => !!portrait?.turned;
  let port: HudPort | null = null;
  let fsm: FSM<T, V, P> | null = null;
  let ctx: PhaseContext<T, V, P> | null = null;
  let currency: CurrencySpec = currencyFor('EUR');
  let settle: SettlePhase<T, V, P> | null = null;
  /** Once the session is over (closed, replaced, fatal) nothing else is shown or sent. */
  let terminal = false;
  let recovering: Promise<void> | null = null;

  /** A transport that refuses everything with `err`: what the game holds until `start()` has
   *  picked the real one, or when it could not (a real launch with no game id). */
  const refusing = (err: unknown, kind: RgsTransport['kind']): RgsTransport => ({
    kind,
    connect: () => Promise.reject(err),
    session: () => Promise.reject(err),
    spin: () => Promise.reject(err),
    balance: () => Promise.reject(err),
    activateFreeRoundCampaign: () => Promise.reject(err),
    on: () => () => {},
    dispose: async () => {},
  });
  const networkOptions: CreateNetworkOptions = { ...(opts.mock ? { mock: opts.mock } : {}), ...(opts.artube ? { artube: opts.artube } : {}) };
  /** The game's own transport, or the one `start()` loads for this launch (see `loadNetwork`). */
  let network: RgsTransport = opts.network ?? refusing(new Error('[artubeplate] the game has not started'), runtime.mock ? 'mock' : 'artube');

  // ── helpers ──────────────────────────────────────────────────────────────────
  /** The end of this game's session on this page: a blocking notice with RELOAD (Artube QA: every
   *  error dialog has one; on a session the platform ended, the reload says so again). */
  const fatal = (title: string, message: string): void => {
    if (terminal) return;
    terminal = true;
    revealHud(); // a fatal notice must be seen even over an intro screen
    hud?.ui.autoplay.stop();
    void port?.notice({ title, message, actions: [{ label: say('notice.reload'), primary: true }], blocking: true }).then((i) => {
      if (i === 0) location.reload();
    });
  };

  /**
   * The connection is down, the way Artube's reconnect spec shows it: a blocking spinner while
   * the automatic reconnect tries (`busy`), then, if that gave up, the popup with RELOAD (the
   * player can always start over). Neither is terminal: it goes away by itself when the connection
   * comes back, and the game carries on from what `session` says.
   */
  let connectionNoticeUp = false;
  let connectionNoticeToken = 0;
  const showConnectionNotice = (req: { busy: true; message: string; keepAutoplay?: boolean } | { busy?: false; message: string }): number => {
    if (terminal || !port) return -1;
    revealHud();
    if (!(req.busy && req.keepAutoplay)) hud?.ui.autoplay.stop();
    const token = ++connectionNoticeToken;
    connectionNoticeUp = true;
    const shown = req.busy
      ? port.notice({ message: req.message, busy: true, actions: [], blocking: true })
      : port.notice({ title: say('connection.lost.title'), message: req.message, actions: [{ label: say('notice.reload'), primary: true }], blocking: true });
    void shown.then((i) => {
      if (token === connectionNoticeToken) connectionNoticeUp = false;
      if (!req.busy && i === 0) location.reload();
    });
    return token;
  };
  const showReconnecting = (): void => void showConnectionNotice({ busy: true, message: say('connection.reconnecting') });
  const showConnectionLost = (message: string): void => void showConnectionNotice({ message });
  /**
   * A spin the server has not answered for a while: a blocking spinner. It goes when the answer
   * comes (the round plays on, an autoplay run with it); if the client gives up on the answer,
   * "Reconnecting…" takes its place and `session` says what happened to the round.
   */
  let waitingToken = -1;
  const showWaiting = (on: boolean): void => {
    if (on) waitingToken = showConnectionNotice({ busy: true, message: say('connection.waiting'), keepAutoplay: true });
    else if (connectionNoticeUp && waitingToken === connectionNoticeToken) hideConnectionLost();
  };
  const hideConnectionLost = (): void => {
    if (!connectionNoticeUp) return;
    connectionNoticeUp = false;
    connectionNoticeToken++;
    port?.hideNotice();
  };
  /**
   * Read the wallet's balance and show it: between rounds only (a round in flight owns the
   * balance until its settle), when the transport can send, one read at a time. A failed read
   * changes nothing: the next one, or the next round's answer, brings the balance.
   */
  let balanceRead: Promise<void> | null = null;
  const between = (): boolean => !!fsm && fsm.current === 'idle' && !stores.ui.spinning.get();
  const refreshBalance = (): Promise<void> => {
    if (balanceRead) return balanceRead;
    if (terminal || recovering || network.connected === false || !between()) return Promise.resolve();
    balanceRead = (async () => {
      try {
        const { balance } = await network.balance();
        if (between() && Number.isFinite(balance)) stores.balance.balance.set(balance);
      } catch {
        /* the next read, or the next round, brings it */
      }
    })().finally(() => {
      balanceRead = null;
    });
    return balanceRead;
  };

  /** Resolve once the transport can send again (it says so through `connected`). */
  const untilConnected = async (): Promise<void> => {
    while (!terminal && network.connected === false) await new Promise((r) => setTimeout(r, 500));
  };

  /**
   * The HUD stays hidden until the view is playable (an intro screen may cover the game first).
   * Not via `visibility` (the HUD toggles that itself while its skin loads): transparent, inert
   * and click-through, so taps on the intro never reach an invisible button.
   */
  let hudHidden = false;
  const hideHud = (): void => {
    if (!hud) return;
    hudHidden = true;
    hud.root.inert = true;
    hud.root.style.opacity = '0';
    hud.root.style.pointerEvents = 'none';
  };
  const revealHud = (): void => {
    const root = hud?.root;
    if (!root || !hudHidden) return;
    hudHidden = false;
    root.inert = false;
    root.style.pointerEvents = '';
    root.style.transition = 'opacity 0.35s ease';
    requestAnimationFrame(() => (root.style.opacity = '1'));
    root.addEventListener(
      'transitionend',
      () => {
        root.style.transition = '';
        root.style.opacity = '';
      },
      { once: true },
    );
  };

  /** Apply a (fresh) session to the stores + HUD. `replace` = after a reconnect. */
  const applySession = (s: SessionResponse, replace: boolean): void => {
    stores.session.current.set(s);
    const ss = s.sessionSettings;
    currency = currencyFor(ss.currency, ss.currencyMinimalUnit);
    stores.ui.baseMode = baseModeOf(s.gameSettings.gameModes)?.id ?? 'base';
    stores.balance.balance.set(s.balance);
    if (hud && replace) {
      hud.setCurrency(currency);
      const levels = ss.allowedBets.length ? ss.allowedBets : [1];
      // Keep the player's bet if it is still offered, else the session default.
      const keep = levels.indexOf(stores.balance.bet.get());
      const idx = keep >= 0 ? keep : Math.max(0, Math.min(levels.length - 1, ss.defaultBetIndex));
      hud.ui.betStepper.setLevels(levels, idx);
      syncBetFromHud();
    }
    stores.frc.campaign.set(s.freeRoundCampaign);
  };

  /** Read the base bet + index from the HUD's stepper (the source of truth for the stake). */
  const syncBetFromHud = (): void => {
    if (!hud) return;
    stores.balance.betIndex.set(hud.ui.betStepper.index.get());
    stores.balance.bet.set(hud.ui.betStepper.value);
    applyBetDisplay();
  };

  /** The bet readout shows the EFFECTIVE stake while a lucky bet (ante) is on. */
  const applyBetDisplay = (): void => {
    if (!hud) return;
    if (stores.frc.active) {
      hud.ui.bet.set(stores.frc.campaign.get()?.bet ?? stores.balance.bet.get());
      hud.ui.bet.setEmphasis(false);
      return;
    }
    const ante = stores.ui.activeMode.get();
    const mult = ante ? (stores.session.mode(ante)?.priceMultiplier ?? 1) : 1;
    hud.ui.bet.set(exactMoney(stores.balance.bet.get() * mult));
    hud.ui.bet.setEmphasis(mult !== 1);
  };

  /**
   * Round controls: bet steppers, the buy button and the autoplay button are off while a round
   * runs, autoplay is on, or free rounds play. SPIN stays live (mid-round it is the slam-stop), and
   * so does STOP of a running autoplay (the HUD never locks that). An open buy or autoplay sheet
   * closes. The HUD root says so too (`data-round-busy`), for a game's own styling.
   */
  const syncControls = (): void => {
    if (!hud) return;
    const u = hud.ui;
    const busy = stores.ui.spinning.get() || stores.frc.active || terminal || u.autoplay.isActive;
    if (hud.root.dataset.roundBusy !== String(busy)) hud.root.dataset.roundBusy = String(busy);
    if (busy) {
      u.betPlus.disable();
      u.betMinus.disable();
      u.bonusButton.disable();
      u.autoplayMenuButton.disable();
      if (u.autoplayPanel.isOpen && !u.autoplay.isActive) u.autoplayPanel.closePanel();
      if (hud.root.querySelector('#FeatureBuyWindow.is-visible')) (hud.root.querySelector('#FeatureBuyClose') as HTMLElement | null)?.click();
    } else {
      u.betStepper.canInc ? u.betPlus.enable() : u.betPlus.disable();
      u.betStepper.canDec ? u.betMinus.enable() : u.betMinus.disable();
      u.bonusButton.enable();
      u.autoplayMenuButton.enable();
    }
  };

  const clearAnte = (): void => {
    if (!hud || !stores.ui.activeMode.get()) return;
    stores.ui.activeMode.set(null);
    hud.ui.setBetModifier(null);
    applyBetDisplay();
  };

  // ── free rounds ──────────────────────────────────────────────────────────────
  let frcPrevBetIndex: number | null = null;
  const enterFreeRounds = (c: FreeRoundCampaign): void => {
    if (!hud) return;
    clearAnte();
    stores.frc.campaign.set(c);
    stores.frc.activated.set(true);
    // Remember the player's own bet, once (a re-activation after a reconnect must not
    // overwrite it with the campaign's).
    if (frcPrevBetIndex === null) frcPrevBetIndex = stores.balance.betIndex.get();
    const idx = stores.session.allowedBets.indexOf(c.bet);
    if (idx >= 0) hud.ui.betStepper.setIndex(idx);
    hud.setFreeRounds(c.roundsLeft);
    hud.setTotalWin(c.totalWin);
    applyBetDisplay();
    syncControls();
  };
  const exitFreeRounds = (): void => {
    if (!hud) return;
    stores.frc.activated.set(false);
    hud.setFreeRounds(0);
    hud.setTotalWin(0);
    if (frcPrevBetIndex !== null) hud.ui.betStepper.setIndex(frcPrevBetIndex);
    frcPrevBetIndex = null;
    syncBetFromHud();
    syncControls();
  };

  const activateCampaign = async (c: FreeRoundCampaign): Promise<void> => {
    if (!port) return;
    if (!stores.session.allowedBets.includes(c.bet)) {
      // The docs: a campaign whose bet is not in allowedBets is an error, so never activate it.
      console.warn(`[artubeplate] free rounds bet ${c.bet} is not in allowedBets: the campaign is not activated`);
      await port.notice({ title: say('frc.title'), message: say('frc.unplayable') });
      return;
    }
    try {
      const state = await network.activateFreeRoundCampaign(c.campaignId);
      enterFreeRounds(state ?? c);
    } catch (e) {
      const err = rgsErrorFrom(e, 'activateFreeRoundCampaign');
      if (err.errorId === RGS_ERRORS.FRC_ALREADY_ACTIVE) enterFreeRounds(c); // already on: keep spinning
      else {
        await presentRgsError(port, err);
        if (err.errorId === RGS_ERRORS.FRC_PLAYED_OUT || err.errorId === RGS_ERRORS.FRC_NOT_FOUND || err.errorId === RGS_ERRORS.FRC_UNAVAILABLE) {
          stores.frc.campaign.set(null);
          exitFreeRounds();
        }
      }
    }
  };

  /**
   * The operator's campaign at the start of a session, or silently again after a reconnect.
   * Every new session opens with the offer, a campaign started in an earlier session included
   * (it says what is left). A reload after accepting says where the campaign stands and carries
   * on. Once declined, it is not offered again in this session. See ./frc.
   */
  const offerCampaign = async (reactivate: boolean): Promise<void> => {
    const c = stores.frc.campaign.get();
    if (!port || !c || c.isComplete || c.roundsLeft <= 0 || terminal) return;
    // A reconnect: Artube's activation is per connection, so activate again, with no second offer.
    if (reactivate) return activateCampaign(c);
    const before = frcChoice(runtime.sessionId, c.campaignId);
    if (before === 'declined') return;
    const choice = await port.notice(frcNotice(c, before === 'accepted' ? 'resume' : 'offer', port.format));
    if (terminal) return;
    if (before === 'accepted' || choice === 0) {
      rememberFrcChoice(runtime.sessionId, c.campaignId, 'accepted');
      await activateCampaign(c);
    } else if (choice === 1) rememberFrcChoice(runtime.sessionId, c.campaignId, 'declined');
  };

  // ── rounds: free-rounds bookkeeping, the unseen-round replay ───────────────────
  const afterRound = async (r: GameRound<T, P>): Promise<void> => {
    if (r.replay) return;
    storageSet(lastSeenKey(), r.roundId);
    if (r.freeRound) {
      const c = stores.frc.campaign.get();
      if (c) {
        hud?.setFreeRounds(c.roundsLeft);
        hud?.setTotalWin(c.totalWin);
        if (c.isComplete || c.roundsLeft <= 0) {
          hud?.ui.autoplay.stop();
          await port!.notice({ title: say('frc.complete.title'), message: say('frc.complete.message', { amount: port!.format(c.totalWin) }) });
          stores.frc.campaign.set(null);
          exitFreeRounds();
        }
      }
    }
  };

  /** Build a round from a restored one (session.round) so the Present phase can replay it. */
  const restoredToRound = (s: SessionResponse): GameRound<T, P> | null => {
    const rr = s.round;
    if (!rr || rr.payload === undefined) return null;
    const mode = stores.session.mode(rr.gameMode ?? stores.ui.baseMode);
    const bet = rr.bet ?? stores.balance.bet.get();
    const info: RoundInfo = {
      roundId: rr.roundId ?? 'restored',
      mode: mode?.id ?? stores.ui.baseMode,
      modeType: mode?.type ?? 'None',
      bet,
      priceMultiplier: mode?.priceMultiplier ?? 1,
      stake: 0, // already paid and settled: the replay must not count it again
      multiplier: rr.winMultiplier ?? (bet > 0 && rr.totalWin ? rr.totalWin / bet : 0),
      totalWin: rr.totalWin ?? 0,
      maxWinReached: false,
      freeRound: false,
    };
    try {
      return { ...info, data: opts.interpretBook(rr.payload as P, info), balance: s.balance, raw: rr.raw as GameRound<T, P>['raw'], replay: true };
    } catch {
      return null;
    }
  };

  /** Resolve once the round machine is back at idle (or after `ms`). */
  const whenIdle = async (ms = 8000): Promise<boolean> => {
    if (!fsm) return false;
    // In the same task as the machine's step to idle: what follows (an offer to watch the last
    // round) is up before the player can press the bar that idle has just opened.
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([fsm.entered('idle'), new Promise<void>((r) => (timer = setTimeout(r, ms)))]);
    clearTimeout(timer);
    return fsm.current === 'idle';
  };

  /** A restored round the player has not seen (a reload mid-animation) → offer the replay. */
  const offerUnseenRound = async (s: SessionResponse): Promise<void> => {
    const rr = s.round;
    if (!rr?.roundId || !port || !fsm || !ctx) return;
    if (storageGet(lastSeenKey()) === rr.roundId) return;
    storageSet(lastSeenKey(), rr.roundId);
    // Free rounds play themselves: no replay prompt in their way. That round is already in the
    // balance and in the campaign's win.
    if (stores.frc.active) return;
    const round = restoredToRound(s);
    if (!round) return;
    const choice = await port.notice({
      title: say('lastRound.title'),
      message: round.totalWin > 0 ? say('lastRound.message.win', { amount: port.format(round.totalWin) }) : say('lastRound.message'),
      actions: [{ label: say('lastRound.watch'), primary: true }, { label: say('lastRound.skip') }],
    });
    if (choice !== 0) return;
    await replayRound(round);
  };

  /** Play a settled round through Present (`replay`: no money, history or net position). */
  const replayRound = async (round: GameRound<T, P>): Promise<void> => {
    if (!fsm || !ctx || !(await whenIdle())) return;
    hud?.ui.lock();
    try {
      ctx.round = round;
      stores.ui.spinning.set(true);
      await fsm.transition('present');
    } finally {
      hud?.ui.unlock();
      if (fsm.current !== 'idle') await fsm.transition('idle');
    }
  };

  /**
   * RECOVERY: the spin's outcome is unknown, or the connection came back. Never resend the
   * spin: wait for the connection, re-read `session`, replace local state wholesale, restore
   * free rounds (activation is per connection), and show what the platform says happened.
   */
  const recover = (reason: string, opts: { notice?: { title: string; message: string } } = {}): Promise<void> => {
    if (recovering) return recovering;
    recovering = (async () => {
      if (terminal || !port) return;
      console.info(`[artubeplate] recovering (${reason})`);
      hud?.ui.autoplay.stop();
      const wasFrc = stores.frc.activated.get();
      let s: SessionResponse | null = null;
      for (let failures = 0; !terminal; ) {
        try {
          s = await network.session();
          break;
        } catch (e) {
          const err = rgsErrorFrom(e, 'session');
          if (err.sessionOver) {
            await presentRgsError(port, err);
            terminal = true;
            return;
          }
          // No connection: wait for it to come back, however long that takes. The connection
          // notice (with RELOAD) is up meanwhile, and the transport keeps trying. Counting these
          // as failures gave up after ~20 s and stranded a game whose network came back later.
          if (network.connected === false) {
            await untilConnected();
            continue;
          }
          if (++failures >= 6) break;
          await new Promise((r) => setTimeout(r, 1000 * failures));
        }
      }
      if (!s) {
        if (!terminal) fatal(say('connection.lost.title'), say('connection.lost.unreachable'));
        return;
      }
      hideConnectionLost();
      applySession(s, true);
      stores.frc.activated.set(false);
      if (wasFrc && s.freeRoundCampaign && !s.freeRoundCampaign.isComplete) await offerCampaign(true);
      else if (wasFrc) exitFreeRounds();
      syncControls();
      if (opts.notice && !terminal) await port.notice({ ...opts.notice, actions: [{ label: say('notice.ok'), primary: true }] });
      // What the platform says happened, shown once the interrupted round has wound down.
      const restored = s;
      void whenIdle().then((idle) => (idle ? offerUnseenRound(restored) : undefined));
    })().finally(() => {
      recovering = null;
    });
    return recovering;
  };

  // ── audio ────────────────────────────────────────────────────────────────────
  let audioLoaded: Promise<unknown> = Promise.resolve();
  const resolveAudio = async (): Promise<void> => {
    if (!isAudioSpec(opts.audio)) return;
    try {
      const { createGameAudio } = await import('../audio');
      const mixer = createGameAudio(opts.audio);
      audioLoaded = mixer.load(opts.audio.sounds).catch((e) => console.warn('[artubeplate] some sounds failed to load', e));
      audio = mixer;
    } catch (e) {
      console.warn('[artubeplate] audio unavailable, the game continues silently', e);
    }
  };

  // ── the boot ─────────────────────────────────────────────────────────────────
  let loader: GameLoader | null = null;

  async function start(): Promise<void> {
    // The theme's font faces load while the game connects, and are in before the bar is laid out.
    const themeFonts = theme?.fonts.faces.length ? ensureFonts(theme.fonts.faces, { text: theme.fonts.glyphs }) : null;
    if (theme && typeof document !== 'undefined') disposers.push(applyThemeVars(theme, document.documentElement));
    // The test kit: dev and test builds only. The define is false in any other build, and the
    // import below is then not in the bundle at all.
    if ((typeof __ARTUBEPLATE_TEST__ === 'boolean' ? __ARTUBEPLATE_TEST__ : !!opts.testing) && opts.testing !== false && !kit) {
      const made = (kit = (await import('../testing/kit')).installTestKit(game, typeof opts.testing === 'object' ? opts.testing : {}));
      disposers.push(() => made.dispose());
    }
    // The transport for this launch. The mock RGS is a dynamic import that a build for Artube does
    // not contain at all; a real launch with no game id fails here and is reported below.
    if (!opts.network) {
      try {
        network = await loadNetwork(runtime, networkOptions);
      } catch (e) {
        network = refusing(e, 'artube');
      }
    }
    // The words first: every screen from here on, the turn prompt and a boot error included, is
    // in the language the game shows. One small download for a session that is not English.
    const wordsOf = (game: GameConfig): Promise<Copy> =>
      loadCopy({
        language: runtime.language,
        ...(game.languages ? { languages: game.languages } : {}),
        ...(game.messages ? { messages: game.messages } : {}),
        ...(game.loadMessages ? { loadMessages: game.loadMessages } : {}),
        // The feature counter's caption is the game's English: it stands in every language until the game translates the key.
        ...(game.featureCounter?.label ? { own: { free_spins_label_uc: game.featureCounter.label.toUpperCase() } } : {}),
        bar: BAR_COPY,
      });
    let copy = await wordsOf(opts.config);
    setCurrentCopy(copy);
    disposers.push(() => setCurrentCopy(ENGLISH));
    const turnPrompt = (): Record<string, Record<string, string>> => ({ en: { ...copy.english }, [copy.language]: { ...copy.messages } });
    // A portrait game: the column first, so the loading screens, the HUD and the scene start in it.
    if (opts.orientation === 'portrait' && !portrait) {
      const { mountPortrait } = await import('./portrait');
      // The first studio splash's picture stands at the sides until the game gives its own.
      const fallbackBackdrop = studioScreens(opts.loader).map((s) => ('show' in s ? undefined : s.background)).find(Boolean);
      const font = opts.font ?? themeFont(opts.config);
      portrait = mountPortrait({
        ...(theme?.css['--ap-ground'] ? { color: theme.css['--ap-ground'] } : {}),
        ...opts.portrait,
        ...(opts.hudHost ? { hudHost: opts.hudHost } : {}),
        ...(opts.sceneHost ? { sceneHost: opts.sceneHost } : {}),
        ...(fallbackBackdrop ? { fallbackBackdrop } : {}),
        messages: turnPrompt(),
        ...(font ? { font } : {}),
        language: copy.language,
      });
    }
    const hudHost = portrait?.hudHost ?? opts.hudHost ?? document.body;
    const sceneHost = portrait?.sceneHost ?? opts.sceneHost ?? hudHost;
    loader = await createGameLoader(portrait ? portrait.loaderOptions(opts.loader) : opts.loader);
    loader.setProgress(0.05);
    const phases = [...defaultPhases<T, V, P>(), ...(opts.phases ?? [])];
    settle = phases.filter((p): p is SettlePhase<T, V, P> => p instanceof SettlePhase).pop() ?? null;
    const machine = (fsm = new FSM<T, V, P>(phases));
    await resolveAudio();
    loader.setProgress(0.15);

    // The first connection is tried again behind the loader (the transport's short backoff, no
    // spinner over the loader); if the game cannot start, the boot's own screen says so in the
    // HUD's dialog look, with RELOAD. A session the platform refuses is not retried: it says so at once.
    const font = themeFont(opts.config);
    const boot = bootScreen(portrait?.column ?? document.body, font ? { font } : {});
    kit?.boot(boot);
    let session: SessionResponse;
    try {
      await network.connect();
      loader.setProgress(0.35);
      session = await network.session();
      loader.setProgress(0.55);
    } catch (e) {
      loader.remove();
      const err = e instanceof RgsError ? e : rgsErrorFrom(e);
      const noSession = !runtime.sessionId && network.kind === 'artube';
      const mathFailed = network.kind === 'mock' && !err.sessionOver && !err.transport;
      console.error('[artubeplate] the game could not start', e);
      // The player sees what to do, never a code: the detail is for the developer cases only.
      boot.error(
        err.sessionOver
          ? { title: say('session.ended.title'), message: say('session.ended.message') }
          : noSession
            ? {
                title: 'No game session',
                message: 'Open the game from the casino, or from Artube Hub with PLAY or DEMO: the launch URL carries the session (?sessionId=…).',
                detail: errText(e),
              }
            : mathFailed
              ? {
                  title: 'Cannot load the math',
                  message: 'The local mock RGS could not read the math folder. Run `npm run math:check`, and make sure the dev server serves math/ (the artubeplate Vite plugin).',
                  detail: errText(e),
                }
              : err.transport
                ? { title: say('boot.noConnection.title'), message: say('boot.noConnection.message') }
                : { title: say('boot.failed.title'), message: say('boot.failed.message') },
      );
      return;
    }

    applySession(session, false);
    // The effective config: the game's own, plus whatever it derives from the session's math.
    await themeFonts;
    config = resolveGameConfig(opts.config, session);
    // What the session's math added (its own messages, a narrower list of languages) counts too.
    if (config.messages !== opts.config.messages || config.languages !== opts.config.languages || config.loadMessages !== opts.config.loadMessages || config.featureCounter?.label) {
      copy = await wordsOf(config);
      setCurrentCopy(copy);
    }
    portrait?.localize(turnPrompt(), copy.language);
    const cards = buyCardsFor(session, config, copy);
    // The promotions widget starts only with a token and never on the mock (see below): the
    // rules mention it exactly then.
    const widgetOn = !!session.gamificationToken && opts.gamification !== false && network.kind !== 'mock';
    // The layout the HUD is forced to, if any: the operator's `?channel=`, over the game's own
    // `hudOptions.channel`. The portrait column is an upright phone on any device: the touch
    // bar, never the desktop plate.
    const askedChannel = runtime.channel ?? opts.hudOptions?.channel;
    const forcedChannel = portrait ? ('mobile' as const) : askedChannel;
    // Whether there is a keyboard is the device's to say, not the layout's: a portrait game on a
    // computer has the phone bar and a spacebar. So the canvas menu and the rules (SPACEBAR TO
    // SPIN, and the word of it) follow what was asked for, and with nothing asked, the device.
    const keysChannel = portrait ? askedChannel : forcedChannel;
    const spec = buildSpec({
      session,
      config,
      language: copy.language,
      copy,
      ...(runtime.lobbyUrl ? { lobbyUrl: runtime.lobbyUrl } : {}),
      cards,
      ...(keysChannel ? { channel: keysChannel } : {}),
      extras: { gamification: widgetOn },
      // In development (the mock) the console says what Artube's TRC asks of the rules and the
      // core could not write, with the row. A deployed build has no mock and stays quiet.
      ...(network.kind === 'mock' ? { warn: (message: string) => console.warn(message) } : {}),
    });
    const hudObj = (hud = mountDomHud(spec, {
      // What the player chose comes back on the next visit, per game: sound, music, the mute,
      // every speed switch and SPACEBAR TO SPIN (the HUD keeps them; a game may pass its own).
      persist: `artubeplate.hud.${runtime.game || opts.config.title}`,
      ...opts.hudOptions,
      container: hudHost,
      // One look, built in: the classic slot bar (see ../skin).
      skin: { css: artubeplateSkinCss },
      ...(forcedChannel ? { channel: forcedChannel } : {}),
      features: cards,
      onBuy: (id) => onBuy(id),
    }));
    port = domHudPort(hudObj, () => currency);
    kit?.hud(hudObj, { buy: onBuy, sceneHost });
    if (portrait) disposers.push(portrait.bindHud(hudObj));
    if (config.featureCounter?.lives) disposers.push(livesPips(hudObj, config.featureCounter.lives));
    hudObj.root.lang = copy.language;
    // The page too: the browser picks a script's face and letter forms by it (Urdu, Chinese against
    // Japanese), and a screen reader its voice.
    if (typeof document !== 'undefined') document.documentElement.lang = copy.language;
    labelHud(hudObj.root);
    // The bar's own SOUND and TURBO buttons, on the HUD's own controls (Artube TRC: sound in the
    // interface, a turbo button that shows its state). A game that places its own turns them off.
    if (config.barButtons !== false) disposers.push(mountBarButtons(hudObj, config.barButtons ?? {}));
    // The autoplay button is the run's stop: through a run it says so (a stop glyph, its name).
    disposers.push(bindAutoplayStop(hudObj, say('aria.autoplay')));
    disposers.push(hudDirection(hudObj, opts.dir));
    // The stake's box is narrow: its value shrinks to fit whatever the platform's font (../skin/fit).
    const betValue = hudObj.root.querySelector<HTMLElement>('#BetAmountValue');
    if (betValue) disposers.push(fitToSlot(betValue));
    // A bar of the game's own: the stock one is unseen and click-through, kept for the keyboard (../hud/own-bar).
    const ownBar = opts.bar === 'own' && urlParam('hud') !== 'dom';
    if (ownBar) disposers.push((await import('../hud/own-bar')).hideStockBar(hudObj));
    hideHud();
    // A page still titled with a scaffold placeholder takes the game's name.
    if (!document.title || document.title.includes('{{')) document.title = config.title;
    // BALANCE, WIN and TOTAL WIN at the currency's minimal unit, rounded down (Artube's checklist:
    // never more than the player has; 1449.987 KRW reads 1,449). open-slot-ui would otherwise show
    // a sub-unit amount in full ("1,449.987"), as Stake asks.
    for (const v of [hudObj.ui.balance, hudObj.ui.win, hudObj.ui.totalWin]) v.autoPrecision = false;
    hudObj.setCurrency(currency);
    hudObj.setBalance(session.balance);
    // The top win is in the rules (TRC 44). Its line in the top strip is opt in.
    if (config.maxWinX && config.hud?.features?.maxWin === true) hudObj.setMaxWin(config.maxWinX);
    syncBetFromHud();
    loader.setProgress(0.7);

    // The one Pixi application: the game's scene, the HUD and the dev isles draw on it. It starts
    // on the best renderer the device has (WebGL2, WebGL1, Canvas 2D: ../pixi/renderer). A device
    // where none starts gets the boot's own notice, never a blank page.
    if (opts.pixi !== false) {
      const { createStage } = await import('../pixi/stage');
      // `?renderer=webgl1|canvas` in dev and in a demo build: the lower rungs on a good device.
      const asked = MOCK_ALLOWED ? urlParam('renderer') : undefined;
      let made: GameStage;
      try {
        made = stage = await createStage(sceneHost, { ...(opts.pixi || {}), ...(asked ? { renderer: asked as NonNullable<PixiOptions['renderer']> } : {}) });
      } catch (e) {
        loader.remove();
        console.error('[artubeplate] the game could not start: no renderer', e);
        boot.error({ title: say('boot.failed.title'), message: say('boot.noRenderer.message') });
        return;
      }
      try {
        // Destroyed last (see `dispose`): what draws on the stage is taken down before it.
        destroyStage = () => made.destroy();
        // The bar on the canvas. The HTML bar is already mounted: Silk paints what it lays out.
        if (opts.paint !== 'dom' && urlParam('hud') !== 'dom') {
          const { mountSilkHud } = await import('../hud/silk-hud');
          // With a bar of the game's own, Silk paints only the strip at the top.
          const own = ownBar ? { roots: ['#CoreOverlay'] } : {};
          const painted = (silkHud = mountSilkHud(made, hudObj, { ...own, ...themedPaint(typeof opts.paint === 'object' ? opts.paint : {}, theme) }));
          disposers.push(() => painted.destroy());
        }
      } catch (e) {
        console.warn('[artubeplate] the bar could not be painted on the canvas (the HTML bar is shown)', e);
      }
    }

    const view = await opts.mountView(sceneHost, {
      app: stage?.app ?? null,
      stage,
      portrait,
      config,
      stores,
      hud: hudObj,
      ticker,
      t: copy.t,
      copy,
      audio,
      turbo,
      loader,
      session,
      gameConfig: session.gameSettings.config,
      transport: network.kind,
      renderer: stage?.renderer ?? null,
      ...(kit ? { timeline: kit.roundTimeline } : {}),
    });
    loader.setProgress(0.9);

    ctx = {
      config,
      stores,
      network,
      hud: port,
      ticker,
      view,
      audio,
      turbo,
      interpretBook: opts.interpretBook,
      fsm: machine,
      round: null,
      recover,
      afterRound,
      // One step of the round: named on the timeline when one is recorded, and where a skip ends.
      step: makeStep(turbo, kit?.roundTimeline),
      ...(kit ? { timeline: kit.roundTimeline } : {}),
    };
    machine.bind(ctx);
    kit?.attach(ctx, machine, phases, { loader: opts.loader });

    // ── store → HUD ──────────────────────────────────────────────────────────────
    disposers.push(stores.balance.balance.subscribe((b) => hudObj.setBalance(b)));
    disposers.push(stores.ui.spinning.subscribe(syncControls));
    disposers.push(stores.ui.activeMode.subscribe(applyBetDisplay));
    // The stepper is the base-bet source of truth; its value lands a tick after the index.
    disposers.push(hudObj.ui.betStepper.index.subscribe(() => queueMicrotask(syncBetFromHud)));

    // ── spin, slam-stop, speed ────────────────────────────────────────────────────
    const view_ = (): ViewHooks | null => view as unknown as ViewHooks | null;
    // The menu on the canvas, over a still picture of the game. Unmounted before the stage goes.
    if (stage && opts.menu !== 'dom' && urlParam('menu') !== 'dom') {
      try {
        const [{ mountSilkMenu }, { guardSilkGlyphs }] = await Promise.all([import('../menu'), import('../silk/glyph-guard')]);
        const unguard = guardSilkGlyphs(stage.app);
        const mounted = (silkMenu = mountSilkMenu(stage, hudObj, {
          onFreeze: (frozen) => view_()?.onFreeze?.(frozen),
          // A tap on the menu during a round is kept and answered when the round ends. Between
          // the rounds of an autoplay run or a free-rounds campaign it opens at once, and the
          // run waits for it to close (`panelHold`).
          busy: () => stores.ui.spinning.get(),
          whenBusy: 'defer',
          // the rules audit's warnings, on the mock only (a build for Artube has no mock)
          audit: network.kind === 'mock',
          ...(keysChannel ? { channel: keysChannel } : {}),
          ...themedMenu(typeof opts.menu === 'object' ? opts.menu : {}, theme),
          ...(kit ? { sections: kit.menu(typeof opts.menu === 'object' ? opts.menu.sections : undefined) } : {}),
        }));
        panelHold = () => mounted.isOpen.value || mounted.pending;
        disposers.unshift(() => {
          panelHold = () => false;
          mounted.unmount();
          unguard();
        });
      } catch (e) {
        console.warn('[artubeplate] the canvas menu could not start: the HTML menu stays', e);
      }
    }
    // PRESS PLAY TO SPIN! stays on the bar until the first round starts (a spin, a buy, a replay).
    let greeting = true;
    disposers.push(
      stores.ui.spinning.subscribe((spinning) => {
        if (!spinning || !greeting) return;
        greeting = false;
        hudObj.ui.clearFeedback();
      }),
    );
    const beginSpin = (): boolean => {
      if (machine.current !== 'idle' || terminal || recovering) return false;
      turbo.resetSkip();
      settle?.markStart(ticker.now());
      void playGuarded(machine, ctx!, () => hudObj.ui.autoplay.stop());
      return true;
    };
    // A bonus plays out unless the game allows skipping it. It starts when the game says so
    // (`ctx.turbo.feature(true)`), which is before its first screen hides the bar: a slam during
    // the bonus's intro (its trigger, its BONUS GAME slam) is a slam in the bonus too.
    const inBonus = (): boolean => {
      const state = hudObj.root.dataset.state ?? '';
      return turbo.inFeature || state.startsWith('feature') || state === 'hidden';
    };
    // The slam's cue (`inputSounds.skip`) plays here, once for every slam that lands: the round
    // button and the spacebar slam through spinRequested, an autoplay tap through skipRequested.
    const slamCue = isAudioSpec(opts.audio) ? opts.audio.inputSounds?.skip : undefined;
    const slam = (): void => {
      if (machine.current === 'idle') return;
      if (inBonus() && !config.bonusSkip) return;
      turbo.skip();
      if (slamCue) audio?.play(slamCue, { bus: 'ui' });
      view_()?.slamStop?.();
    };
    // In the STOP state the spin button emits spinRequested again: mid-round that IS the slam.
    disposers.push(hudObj.on('spinRequested', () => (machine.current === 'idle' ? void beginSpin() : slam())));
    disposers.push(hudObj.on('skipRequested', slam));
    // The bonus bar has no spin button: where the game allows skipping, a tap on the game skips.
    if (config.bonusSkip) {
      const tapToSkip = (e: PointerEvent): void => {
        if (!inBonus()) return;
        if ((e.target as Element | null)?.closest?.('button, a, input, label, li, .Modal, #DialogWindow')) return;
        slam();
      };
      window.addEventListener('pointerdown', tapToSkip);
      disposers.push(() => window.removeEventListener('pointerdown', tapToSkip));
    }
    // The menu's switches and the bar's turbo button move the same controls: one way in.
    const syncSpeed = (): void => {
      turbo.setLevel(scopeSpeedLevel(hudObj.ui, 'base'), 'base');
      turbo.setLevel(scopeSpeedLevel(hudObj.ui, 'bonus'), 'bonus');
    };
    // The speed switches came back from the last visit with the HUD (`persist` above).
    for (const s of hudObj.ui.speeds) disposers.push(s.base.state.subscribe(syncSpeed), s.bonus.state.subscribe(syncSpeed));
    syncSpeed();
    // A round finishes at the speed it started with; a turbo change counts from the next round.
    disposers.push(stores.ui.spinning.subscribe((spinning) => turbo.hold(spinning)));

    // With the frame gate on (`pixi.renderOnDemand`, `pixi.lowEnd`) every frame of a round is
    // drawn: reels, wins and counters move without asking. Between rounds the gate closes again.
    let releaseFrames: (() => void) | null = null;
    disposers.push(
      stores.ui.spinning.subscribe((spinning) => {
        if (spinning && !releaseFrames) releaseFrames = stage?.hold() ?? null;
        else if (!spinning && releaseFrames) {
          releaseFrames();
          releaseFrames = null;
          stage?.invalidate();
        }
      }),
      () => releaseFrames?.(),
    );

    // iOS Safari ignores `user-scalable=no`: no pinch-zoom on the page either (the HUD and the
    // game canvases refuse it already). Panning stays, so the rules still scroll.
    for (const el of [document.documentElement, document.body]) el.style.touchAction = 'pan-x pan-y';
    const noPinch = (e: Event): void => e.preventDefault();
    const noTwoFingers = (e: TouchEvent): void => {
      if (e.touches.length > 1) e.preventDefault();
    };
    document.addEventListener('gesturestart', noPinch, { passive: false });
    document.addEventListener('gesturechange', noPinch, { passive: false });
    document.addEventListener('touchmove', noTwoFingers, { passive: false });
    disposers.push(() => {
      document.removeEventListener('gesturestart', noPinch);
      document.removeEventListener('gesturechange', noPinch);
      document.removeEventListener('touchmove', noTwoFingers);
    });

    // SPACEBAR TO SPIN is the HUD's own (`ui.spacebar`, kept with the other settings). A demo
    // session says so in the currency itself (1.00 DEMO, ../currency): never `data-demo` on the
    // root, which would draw the HUD's DEMO pill as well.
    disposers.push(hudObj.on('autoplayStarted', syncControls), hudObj.on('autoplayStopped', syncControls));

    // ── hold to spin: the spin button held down plays rounds until it is let go, at the
    //    autoplay pace (the HUD arms the press, `spin.press` in the spec) ──
    let holding = false;
    disposers.push(
      hudObj.on('holdSpinStarted', () => {
        holding = true;
        turbo.setAutoplay(true);
        if (machine.current === 'idle') void beginSpin();
      }),
    );
    disposers.push(
      hudObj.on('holdSpinStopped', () => {
        holding = false;
        if (!hudObj.ui.autoplay.isActive) turbo.setAutoplay(false);
      }),
    );
    const gapMs = config.autoplayGapMs ?? 250;
    // ── autoplay: the HUD owns the run (its count, its limits, its stop); the core plays it and
    //    ends it on what only the core sees: a bonus, a win, a notice, a balance (./autoplay) ──
    disposers.push(
      autoplayLoop({
        ui: hudObj.ui,
        turbo,
        stores,
        beginSpin,
        idle: () => machine.current === 'idle',
        terminal: () => terminal,
        holding: () => holding,
        noFunds: () => port?.showRgsError('ERR_IPB'),
        gapMs,
        paused: () => panelHold() || turnHold(),
      }),
    );

    // ── operator free rounds play themselves: the first right after activation, each next one
    //    once the last has settled. Never over a notice (the summary, an error), never during a
    //    recovery and never alongside the player's own autoplay. It waits those out rather than
    //    giving up, so the campaign never stalls. SPIN still slam-stops the round in play. ──────
    let frcQueued = false;
    const frcNext = (): void => {
      if (frcQueued) return;
      frcQueued = true;
      void (async () => {
        await turbo.delay(gapMs);
        while (stores.frc.active && !terminal && (hudObj.ui.noticePanel.isOpen || recovering || machine.current !== 'idle' || panelHold() || turnHold()))
          await new Promise((r) => setTimeout(r, 200));
        frcQueued = false;
        if (!stores.frc.active || terminal || hudObj.ui.autoplay.isActive) return;
        beginSpin();
      })();
    };
    disposers.push(stores.frc.activated.subscribe((on) => on && frcNext()));
    // …and while they do, a bonus inside one continues by itself, as in autoplay.
    disposers.push(stores.frc.activated.subscribe((on) => turbo.setFreeRounds(on)));
    disposers.push(hudObj.on('autoplayStopped', () => stores.frc.active && frcNext()));
    let frcWasSpinning = false;
    disposers.push(
      stores.ui.spinning.subscribe((spinning) => {
        const settled = frcWasSpinning && !spinning;
        frcWasSpinning = spinning;
        if (settled && stores.frc.active) frcNext();
      }),
    );

    // ── buy features + lucky bets (from the session's gameModes) ─────────────────────────
    function onBuy(id: string): void {
      const mode = stores.session.mode(id);
      if (!mode || machine.current !== 'idle' || stores.frc.active) return;
      if (mode.type === 'LuckyBet') {
        stores.ui.activeMode.set(id);
        hudObj.ui.setBetModifier({ id, name: config.modes?.[id]?.name ?? id, cost: Math.max(0, mode.priceMultiplier - 1) });
        applyBetDisplay();
        return;
      }
      clearAnte(); // a buy plays at the base bet
      stores.ui.oneShotMode.set(id);
      beginSpin();
    }
    disposers.push(
      hudObj.on('buttonActivated', ({ id }) => {
        if (id === 'disable-modifier') clearAnte();
        else if (id === 'lobby' && runtime.lobbyUrl) {
          try {
            (window.top ?? window).location.href = runtime.lobbyUrl;
          } catch {
            window.location.href = runtime.lobbyUrl;
          }
        }
      }),
    );

    // ── dev tools (the mock only): cheats from the shipped math, scripted network trouble ──
    // The same define that keeps the mock out of a build for Artube keeps these out too.
    if ((typeof __ARTUBEPLATE_MOCK__ !== 'boolean' || __ARTUBEPLATE_MOCK__) && network.kind === 'mock' && opts.dev !== false && typeof (network as MockRgs).math === 'function') {
      try {
        const { createDevTools } = await import('../dev/tools');
        const modes = (): GameModeInfo[] => stores.session.current.get()?.gameSettings.gameModes ?? [];
        dev = createDevTools(
          network as MockRgs,
          {
            modes,
            activeMode: () => stores.ui.activeMode.get() ?? baseModeOf(modes())?.id ?? 'base',
            idle: () => machine.current === 'idle' && !terminal && !recovering && !stores.frc.active,
            spin: beginSpin,
            buy: (id) => {
              clearAnte(); // a buy plays at the base bet
              stores.ui.oneShotMode.set(id);
              return beginSpin();
            },
            boost: (id) => (id ? onBuy(id) : clearAnte()),
          },
          opts.dev || {},
        );
        // `?cheat=base:win:max`: the first round of that mode is that outcome, as `?force=` does by row.
        for (const id of runtime.mockLaunch.cheats ?? []) {
          const run = await dev.arm(id).catch(() => null);
          if (!run) console.warn(`[artubeplate] ?cheat=${id}: no such cheat in this math (see game.dev.cheats())`);
        }
      } catch (e) {
        console.warn('[artubeplate] dev tools unavailable', e);
      }
    }
    // The isles: the cheats wherever the dev tools are, the frame stats there and with `?stats=1`.
    const islesOpts = opts.dev === false ? false : (opts.dev?.isles ?? {});
    if (stage && islesOpts !== false && (dev || urlParam('stats') === '1')) {
      try {
        const { mountDevIsles } = await import('../dev/isles');
        const mounted = (isles = mountDevIsles(stage.app, stage.overlay, dev, {
          // What a cheat did, on the HUD's message line (and in the console, for a log).
          notify: (text) => {
            console.info(`[artubeplate] ${text}`);
            hudObj.showFeedback(text, { ms: 2200 });
          },
          ...islesOpts,
          // The bar's repaints per second beside the frame stats: 0 while nothing on it changes.
          stats:
            islesOpts.stats === false || !silkHud
              ? islesOpts.stats
              : { ...(typeof islesOpts.stats === 'object' ? islesOpts.stats : {}), meters: [...((typeof islesOpts.stats === 'object' && islesOpts.stats.meters) || []), { title: 'HUD/S', value: silkHud.repaintRate }] },
        }));
        disposers.push(() => mounted.destroy());
      } catch (e) {
        console.warn('[artubeplate] dev isles unavailable', e);
      }
    }

    // ── the connection's life ─────────────────────────────────────────────────────
    // Lost: autoplay stops and a notice with RELOAD blocks the game (the spacebar too: the HUD
    // answers no key while a notice is up). Back: the notice goes by itself and `recover` reads
    // `session` (the balance, the round that was in flight, free rounds) and the game goes on.
    disposers.push(
      network.on('waiting', ({ on }) => {
        if (!terminal) showWaiting(on);
      }),
      network.on('reconnecting', () => {
        if (terminal) return;
        hudObj.ui.autoplay.stop();
        showReconnecting();
      }),
      network.on('reconnected', () => {
        if (terminal) return;
        hideConnectionLost();
        void recover('reconnected');
      }),
      network.on('closed', ({ retrying }) => {
        if (terminal) return;
        // The reconnect's own attempts ran out, but the transport keeps trying: say so, keep
        // RELOAD in reach, and carry on by ourselves when the network is back.
        if (retrying) {
          showConnectionLost(say('connection.lost.retrying'));
          return;
        }
        fatal(say('connection.lost.title'), say('connection.lost.dropped'));
      }),
      network.on('sessionClosed', () => fatal(say('session.ended.title'), say('session.ended.message'))),
      network.on('replaced', () =>
        fatal(say('session.elsewhere.title'), say('session.elsewhere.message')),
      ),
      // A HINT (may arrive out of order): only applied when no round is in flight.
      network.on('balanceChanged', ({ balance }) => {
        if (machine.current === 'idle' && !stores.ui.spinning.get()) stores.balance.balance.set(balance);
      }),
    );

    // ── the wallet, read again between rounds ────────────────────────────────────
    // A deposit in the lobby or a withdrawal changes the wallet outside the game, and the
    // platform's NotifyBalanceChanged is a hint that may never come (QA: after topping up, the
    // game showed the old balance until a reload, and a bar showing MORE than the wallet holds
    // ends in "insufficient funds"). Between rounds the core reads `balance` when the game comes
    // back into view and every 30 s while it sits idle and visible; the spin phase reads it too
    // before it refuses a spin for want of funds, and after the server refuses one.
    const onVisible = (): void => {
      if (document.visibilityState !== 'hidden') void refreshBalance();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const balanceTimer = setInterval(onVisible, BALANCE_POLL_MS);
    disposers.push(() => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      clearInterval(balanceTimer);
    });

    // ── audio wiring ──────────────────────────────────────────────────────────────
    const mixer = audio as unknown as MixerLike | null;
    if (mixer && typeof mixer.setGroupLevel === 'function') {
      disposers.push(bindMixerToHud(mixer, hudObj));
      // Silent while a portrait game asks for the phone to be turned upright.
      if (portrait) disposers.push(portrait.bindAudio(mixer, () => hudObj.ui.muted.get()));
      const spec = isAudioSpec(opts.audio) ? opts.audio : null;
      const bgm = spec?.bgm;
      const beds = spec?.ambience === undefined ? [] : [spec.ambience].flat();
      if ((bgm || beds.length) && audio)
        disposers.push(
          startMusicOnFirstGesture(audio, mixer, hudObj, {
            loaded: audioLoaded,
            ...(bgm ? { bgm } : {}),
            ...(spec?.bgmFadeIn ? { fadeIn: spec.bgmFadeIn } : {}),
            ...(beds.length ? { ambience: beds } : {}),
            ...(spec?.ambienceFadeIn ? { ambienceFadeIn: spec.ambienceFadeIn } : {}),
          }),
        );
      else if (typeof mixer.unlock === 'function') {
        const off = hudObj.on('spinRequested', () => {
          void mixer.unlock!();
          off();
        });
        disposers.push(off);
      }
    }
    if (audio && isAudioSpec(opts.audio) && opts.audio.inputSounds) {
      // Every cue but the slam's, which the slam plays itself (above), so it never sounds twice.
      const inputs = { ...opts.audio.inputSounds };
      delete inputs.skip;
      disposers.push(bindInputSounds(audio, hudObj, inputs));
    }

    // ── gamification (only with a token; never blocks) ─────────────────────────────
    // The widget's position functions see the HUD's own layout (its channel, not a guess from the
    // pointer); `?gamificationEnv=` overrides the environment read from the host.
    if (session.gamificationToken && opts.gamification !== false) {
      if (network.kind === 'mock') console.info('[artubeplate] gamification token present: the widget is skipped on the mock RGS');
      else {
        const widget: GamificationOptions = { ...(opts.gamification || {}), ...(runtime.gamificationEnv ? { env: runtime.gamificationEnv } : {}) };
        const view = (): GamificationView => ({ ...gamificationView(), touch: hudObj.root.dataset.channel === 'mobile' });
        void startGamification({ token: session.gamificationToken, sessionId: runtime.sessionId ?? '', lang: runtime.language, options: widget, view }).then((d) => disposers.push(d));
      }
    }

    if (!opts.loader?.manual) await loader.done();
    // An intro (or any screen before the game) holds the first idle until the player is in.
    const playable = (view as unknown as ViewHooks | null)?.whenPlayable?.();
    if (playable) await playable.catch((e) => console.warn('[artubeplate] whenPlayable failed, starting anyway', e));
    revealHud();
    await machine.transition('idle');
    syncControls();
    // Desktop only: the touch bar keeps the space over the spin button clear.
    const greet = (): void => {
      if (greeting && !terminal && hudObj.root.dataset.channel !== 'mobile') hudObj.showFeedback('press_play', { ms: 0 });
    };
    // A demo session says "DEMO" where the currency would be; no extra notice over the bar.
    greet();

    // After the game is on screen: the operator's free rounds first (the offer opens every
    // session), then a round the player never saw, unless free rounds now play.
    await offerCampaign(false);
    await offerUnseenRound(session);
  }

  function dispose(): void {
    terminal = true; // tearing down is not a lost connection
    // One part failing to let go must not leave the rest mounted.
    const quietly = (d: () => void): void => {
      try {
        d();
      } catch (e) {
        console.warn('[artubeplate] dispose', e);
      }
    };
    for (const d of disposers.splice(0)) quietly(d);
    if (theme && activeTheme() === theme) setActiveTheme(null);
    // The Pixi stage after everything that draws on it (the Silk HUD, the menu, the isles).
    if (destroyStage) quietly(destroyStage);
    destroyStage = null;
    hud?.dispose();
    // The portrait column last: the game's own hosts go back where they were.
    if (portrait) quietly(() => portrait!.destroy());
    portrait = null;
    void network.dispose();
  }

  function inspect(): GameSnapshot {
    return {
      phase: fsm?.current ?? 'boot',
      balance: stores.balance.balance.get(),
      bet: stores.balance.bet.get(),
      betIndex: stores.balance.betIndex.get(),
      lastWin: stores.balance.lastWin.get(),
      currency: stores.session.current.get()?.sessionSettings.currency ?? null,
      spinning: stores.ui.spinning.get(),
      freeRounds: stores.frc.campaign.get(),
      freeRoundsActive: stores.frc.active,
      transport: network.kind,
    };
  }

  function requestSpin(): boolean {
    if (!fsm || !ctx || fsm.current !== 'idle' || terminal) return false;
    turbo.resetSkip();
    settle?.markStart(ticker.now());
    void playGuarded(fsm, ctx, () => hud?.ui.autoplay.stop());
    return true;
  }

  function requestBuy(modeId: string): boolean {
    if (!fsm || fsm.current !== 'idle' || stores.frc.active || !stores.session.mode(modeId)) return false;
    stores.ui.oneShotMode.set(modeId);
    return requestSpin();
  }

  const game: ArtubeGame = {
    start,
    dispose,
    inspect,
    requestSpin,
    requestBuy,
    get network() {
      return network;
    },
    get hud() {
      return hud;
    },
    get dev() {
      return dev;
    },
    get stage() {
      return stage;
    },
    get silkHud() {
      return silkHud;
    },
    get silkMenu() {
      return silkMenu;
    },
    get portrait() {
      return portrait;
    },
    get isles() {
      return isles;
    },
    get testing() {
      return kit;
    },
  };
  return game;
}

export { isArtubeLaunch };
