// The per-game configuration handed to `createArtubeGame`. Everything MONEY- or MODE-shaped comes
// from the RGS session (bets, currency, modes, RTP, prices); this is only what the platform
// cannot know: names, card copy, rules, feel.

import { formatAmount, type BlockSpec, type HudChromeSpec, type JurisdictionConfig, type MenuSpec, type UISpec } from '@open-slot-ui/core';
import type { SessionResponse } from '../rgs/protocol';
import type { BarButtonsOptions } from '../hud/bar-buttons';
import { KIT_RULES_EXTRAS, type RulesExtras } from '../rules';
import { currencyFor } from '../currency';
import type { AuditConfig } from '../testing/audit';
import { copyFor, type Copy, type Messages } from '../i18n';

/**
 * What a game's rules (and `fromSession`) are handed, so the numbers a TRC reviewer checks come
 * out right without each game re-deriving them from the session.
 */
export interface RulesKit {
  /** The session's default bet (the bet the player starts on). */
  readonly bet: number;
  /** `x` times the default bet, in the session's currency ("€16.00"), for worked examples. */
  money(x: number): string;
  /**
   * What ONE round of a mode costs, as a multiple of the bet ("2×"). A buy's price, and for a
   * boost (lucky bet, ante) the FULL price per round, not the surcharge: the rules template's
   * `{{cost.<id>}}` is the surcharge (open-slot-ui's definition), which reads wrong as a price.
   */
  price(modeId: string): string;
  /**
   * What the game has switched on: hold to spin, the speeds, autoplay and its limits, the buy
   * menu, the bar's sound and turbo buttons, the promotions widget. Pass it to `buildSlotRules`
   * (`extras: kit.extras`) and the rules describe exactly those. Inside `fromSession` it is the
   * kit's defaults, as the config is not final there: a game that needs the final one gives
   * `rules` as a function.
   */
  readonly extras: RulesExtras;
  /**
   * The language the game shows for this session (`buildSlotRules({ language })`): the session's
   * (`?lng=`) when the game speaks it (`GameConfig.languages`), else `en`.
   */
  readonly language: string;
  /** The words of that language: `copy.t('game.freeSpins')`, `copy.text(key, english)`. */
  readonly copy: Copy;
}

const timesText = (x: number): string => `${x.toLocaleString('en-US', { maximumFractionDigits: 2 })}×`;

/** The kit for a session. `extras` and `language` are what `buildSpec` knows of the game by then. */
export function rulesKit(session: SessionResponse, extras: RulesExtras = KIT_RULES_EXTRAS, language = 'en', copy: Copy = copyFor(language)): RulesKit {
  const ss = session.sessionSettings;
  const bet = ss.allowedBets[ss.defaultBetIndex] ?? ss.allowedBets[0] ?? 1;
  const currency = currencyFor(ss.currency, ss.currencyMinimalUnit);
  return {
    bet,
    money: (x) => formatAmount(x * bet, currency, { round: 'down' }),
    price: (id) => timesText(session.gameSettings.gameModes.find((m) => m.id === id)?.priceMultiplier ?? 1),
    extras,
    language: copy.language,
    copy,
  };
}

/** Copy + art for one mode's buy/boost card (keyed by the manifest mode name). */
export interface ModeCopy {
  /** Card title. Default: the mode id, capitalized. */
  name?: string;
  /** The line under the title. */
  description?: string;
  /** Card art (URL or data URI). */
  image?: string;
  /** "Volatility: High" line (default: the manifest's volatility). */
  volatility?: string;
  /** Confirm-step body; `{{price}}` interpolates. */
  confirm?: string;
}

export interface GameConfig {
  title: string;
  version?: string;
  /**
   * A fallback for the hub's `game` parameter. A real Artube launch carries it in the URL as
   * `?gameId=` (the publicGameId; `<publicGameId>-stage` on Stage), which always wins; this is
   * for hand-made local URLs without one.
   */
  gameServerId?: string;
  /** Card copy per mode id (buy features and lucky bets come from the session's gameModes). */
  modes?: Record<string, ModeCopy>;
  /**
   * The order of the buy sheet's cards. `'session'` (the default) keeps the order of the session's
   * gameModes. `'price'` lists them by what one round costs the player, cheapest first: the mode's
   * `priceMultiplier`, which for a lucky bet is its full price per round (the price its card shows),
   * not the surcharge in the card's `cost`. Equal prices keep the session's order.
   */
  buyOrder?: 'session' | 'price';
  /**
   * The INFO window: an open-slot-ui MenuSpec (paytable → rules), plain blocks, or a function of
   * the session, so the rules can be built from the modes, prices and RTPs the platform sent
   * (see `buildSlotRules` in `@artubeplate/core/rules`).
   *
   * Leave it out and the core writes the rules itself with `buildSlotRules`, from the session and
   * the math's `settings.config` (schema `artubeplate/slot@1`): the paytable with an example in
   * money, the modes and their prices, the RTP, the maximum multiplier, what triggers the free
   * spins, every extra that is on, and the disclaimer in the session's language when the game has
   * `messages` for that language (else in English, like the rest of the game). On the mock it
   * says in the console, with the row of Artube's TRC, what it could not write. A game that gives
   * its own rules keeps full control of them, and the duty to state all of that.
   */
  rules?: MenuSpec | BlockSpec[] | ((session: SessionResponse, kit: RulesKit) => MenuSpec | BlockSpec[]);
  /** Maximum win as × base bet, shown in the MAX WIN overlay and the rules. */
  maxWinX?: number;
  /** Free-spins facts for the rules audit (`false` = the game has none). */
  freeSpins?: { count?: number; retrigger?: boolean } | false;
  /**
   * The in-feature counter next to TOTAL WIN (`hud.setFreeSpins(n)` drives it). By default it is
   * "FREE SPINS" with a number; a Hold & Win sets `{ label: 'Respins', lives: 3 }` for its lives:
   * the caption changes and `lives` pips (lit up to n) replace the number.
   */
  featureCounter?: { label?: string; lives?: number };
  /**
   * The languages the game speaks, by code. Default: the 27 the kit ships (`KIT_LANGUAGES`). A
   * session in any other language is shown English, the disclaimer included. `['en']` is an
   * English only game. docs/LANGUAGES.md
   */
  languages?: readonly string[];
  /**
   * The game's own texts per language, by key, laid over the kit's: a kit key to change a text
   * of the bar, the dialogs or the rules; a `math.*` key to translate a text the math's config
   * writes; any key of the game's own for `ctx.t(key)`.
   */
  messages?: Record<string, Record<string, string>>;
  /**
   * The game's texts for one language, loaded when a session needs them, so a session downloads
   * its own language only: `(language) => import(`./locales/${language}.json`)`. Laid over
   * `messages[language]`. Not called for English.
   */
  loadMessages?: (language: string) => Promise<Messages | { default: Messages } | null | undefined> | Messages | null | undefined;
  /** Delay multipliers per speed level (off / turbo / super). Default `[1, 0.4, 0.12]`. */
  turboSpeeds?: number[];
  /** Pause between autoplay spins (ms, turbo-scaled). Default 250. */
  autoplayGapMs?: number;
  /** Autoplay responsible-gambling stops offered in the panel (× bet). */
  autoplay?: { lossLimits?: number[]; winLimits?: number[]; requireLimits?: boolean; stopOnAnyWin?: boolean };
  /** A round never settles faster than this (ms): a compliance floor some markets set. */
  minRoundMs?: number;
  /**
   * Let the player skip inside a bonus (Space, the spin button's STOP, a tap on the game).
   * Default false: a bonus has no spin button and plays out at its own pace.
   */
  bonusSkip?: boolean;
  /**
   * What this game declares for the timeline audit (`@artubeplate/core/testing`): the rules it does
   * not follow, each with the reason (`waive: { 'round.min-duration': 'an instant game' }`), and
   * limits of its own. A waived rule shows in every report as waived. docs/TESTING.md
   */
  audit?: AuditConfig;
  /** Compliance switches applied at boot (e.g. `{ displayRTP: true }`). */
  jurisdiction?: JurisdictionConfig;
  /** HUD chrome overrides (features, speeds, menu rows, readouts, dock). */
  hud?: HudChromeSpec;
  /**
   * The bar's own SOUND and TURBO buttons (hud/bar-buttons.ts). Both are on by default: Artube's
   * TRC asks for a sound switch in the interface and for a turbo button that shows its state.
   * `{ sound: false }` or `{ turbo: false }` removes one, `false` removes both: for a studio that
   * places its own (the TRC rows are then its to meet). The menu's rows stay either way.
   */
  barButtons?: BarButtonsOptions | false;
  /** Any other open-slot-ui UISpec fields, merged last (escape hatch). */
  spec?: Partial<UISpec>;
  /**
   * Derive config from the SESSION once it arrives, e.g. title, max win, card copy and rules
   * from the math's `settings.config` (`session.gameSettings.config`). Merged over this config.
   */
  fromSession?: (session: SessionResponse, kit: RulesKit) => Partial<Omit<GameConfig, 'fromSession'>>;
}

/** The effective config for a session: `config` with `fromSession(session)` merged over it. */
export function resolveGameConfig(config: GameConfig, session: SessionResponse): GameConfig {
  const extra = config.fromSession?.(session, rulesKit(session));
  if (!extra) return config;
  const defined = Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined));
  return { ...config, ...defined, modes: { ...config.modes, ...extra.modes } };
}
