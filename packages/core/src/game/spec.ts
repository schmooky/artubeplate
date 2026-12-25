// Session + game config → the open-slot-ui UISpec and the buy-sheet cards. Everything money- or
// mode-shaped comes from the SESSION (the platform owns bets, currency, modes, prices, RTP); the
// game config only adds names, copy, rules and feel.

import type { BuyFeature } from '@open-slot-ui/dom';
import { LABEL_KEYS, resolveHudChrome, type BlockSpec, type GameFacts, type GameModeFact, type HudChromeSpec, type MenuItemSpec, type MenuSpec, type UISpec } from '@open-slot-ui/core';
import type { GameModeInfo, SessionResponse } from '../rgs/protocol';
import { rulesKit, type GameConfig, type RulesKit } from './config';
import { currencyFor } from '../currency';
import { buildSlotRules, parseSlotConfig, rulesGaps, rulesGapsMessage, type RulesExtras } from '../rules';
import { keyboardless, type HudChannel } from '../menu/keyboard';
import { createCopy, currentCopy, EN, kitMessages, shownLanguage, volatilityWord, type Copy } from '../i18n';
import { mathKey } from '../i18n/math';

export { shownLanguage } from '../i18n';

/**
 * The bar's own English copy (BONUS BUY, BUY BONUS, PRESS PLAY TO SPIN!, BALANCE…) from
 * open-slot-ui's label table. Seeded under the game's messages so a host dictionary (which the
 * core always passes) still reads like the classic bar instead of falling to sentence case.
 */
const HUD_COPY: Record<string, string> = Object.fromEntries(
  Object.entries(LABEL_KEYS as Record<string, { en?: string }>).flatMap(([key, entry]) => (entry.en ? [[key, entry.en]] : [])),
);

/** The bar library's English labels: the lowest layer of every text. */
export const BAR_COPY: Readonly<Record<string, string>> = HUD_COPY;

/**
 * The words of a game for a language from what is in memory, with no download: the kit's file for
 * the language when it was loaded, the game's `messages`. `createArtubeGame` loads them first
 * (`loadCopy`) and passes the result; this is what a test or a tool gets without.
 */
export function copyOf(language: string, config: Pick<GameConfig, 'messages' | 'languages' | 'featureCounter'>): Copy {
  const messages = config.messages ?? {};
  const label = config.featureCounter?.label;
  const counter = label ? { free_spins_label_uc: label.toUpperCase() } : undefined;
  const english = [HUD_COPY, EN, messages.en, counter];
  const shown = shownLanguage(language, messages, config.languages);
  const kit = shown === 'en' ? undefined : kitMessages(shown);
  const own = messages[shown];
  if (shown === 'en' || (!kit && !Object.keys(own ?? {}).length)) return createCopy('en', english);
  // The counter's caption is the game's English: it stands until the game translates the key.
  return createCopy(shown, english, [kit, counter, own]);
}

/** The dictionary the bar is given: the language's texts over the English ones, key by key. */
export function messagesFor(copy: Copy): Record<string, Record<string, string>> {
  return copy.language === 'en' ? { en: { ...copy.english } } : { en: { ...copy.english }, [copy.language]: { ...copy.messages } };
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).replace(/[_-]+/g, ' ');

/** The base mode: `base` if the maths has one, else the first `None` mode, else the first mode. */
export function baseModeOf(modes: GameModeInfo[]): GameModeInfo | undefined {
  return modes.find((m) => m.id === 'base' && m.type === 'None') ?? modes.find((m) => m.type === 'None') ?? modes[0];
}

/**
 * The cards the buy sheet offers: every `BuyFeature` mode is a one-shot BUY (price =
 * priceMultiplier × bet), every `LuckyBet` mode an activatable BOOST (its `cost` is the surcharge
 * over a base spin; the HUD adds the bet back and shows the full price per round, which is what
 * the mode is charged). They come in the session's order, or cheapest first with
 * `config.buyOrder: 'price'`.
 */
export function buyCardsFor(session: SessionResponse, config: GameConfig, copy: Copy = currentCopy()): BuyFeature[] {
  const modes = session.gameSettings.gameModes.filter((m) => m.type !== 'None');
  // By what one round costs, the boosts at their full price. The sort is stable, so equal prices
  // keep the platform's order, and it sorts the filtered copy: the session's list stays as sent.
  if (config.buyOrder === 'price') modes.sort((a, b) => a.priceMultiplier - b.priceMultiplier);
  const out: BuyFeature[] = [];
  for (const m of modes) {
    const mode = config.modes?.[m.id] ?? {};
    const variant = m.type === 'BuyFeature' ? 'buy' : 'boost';
    const cost = variant === 'buy' ? m.priceMultiplier : Math.max(0, m.priceMultiplier - 1);
    // The game's own words translate under the mode's keys (`math.mode.<id>.name`); the kit's are its own.
    const vol = mode.volatility
      ? copy.text(mathKey.modeVolatility(m.id), mode.volatility)
      : m.volatility
        ? copy.t('buy.volatility', { level: copy.language === 'en' ? m.volatility : volatilityWord(copy, m.volatility) })
        : undefined;
    const name = copy.text(mathKey.modeName(m.id), mode.name ?? cap(m.id));
    out.push({
      id: m.id,
      name,
      variant,
      cost: Number(cost.toFixed(6)),
      ...(mode.image ? { image: mode.image } : {}),
      ...(mode.description ? { description: copy.text(mathKey.modeDescription(m.id), mode.description) } : {}),
      ...(vol ? { volatility: vol } : {}),
      // The confirm step says what happens, with the price in it (`{{price}}` interpolates).
      confirm: mode.confirm ? copy.text(mathKey.modeConfirm(m.id), mode.confirm) : copy.t(variant === 'buy' ? 'buy.confirm.buy' : 'buy.confirm.boost', { name }),
    });
  }
  return out;
}

/** Declared facts for the rules audit + the auto RTP/max-win grid, one row per mode. */
export function factsFor(session: SessionResponse, config: GameConfig, copy: Copy = currentCopy()): GameFacts {
  const modes: GameModeFact[] = session.gameSettings.gameModes.map((m) => ({
    id: m.id,
    name: copy.text(mathKey.modeName(m.id), config.modes?.[m.id]?.name ?? cap(m.id)),
    kind: m.type === 'BuyFeature' ? 'buy' : m.type === 'LuckyBet' ? 'boost' : 'base',
    cost: m.type === 'LuckyBet' ? Math.max(0, m.priceMultiplier - 1) : m.priceMultiplier,
    rtp: m.rtp,
    ...(config.maxWinX ? { maxWinX: config.maxWinX } : {}),
  }));
  const base = baseModeOf(session.gameSettings.gameModes);
  return {
    modes,
    ...(config.freeSpins !== undefined ? { freeSpins: config.freeSpins } : {}),
    ...(base?.volatility ? { volatility: base.volatility } : {}),
    ...(config.maxWinX ? { maxWinCapX: config.maxWinX } : {}),
  };
}

/** The SPACEBAR TO SPIN row of the ☰ menu. The HUD owns it (open-slot-ui ≥ 0.17): `ui.spacebar`
 *  holds the state, the keyboard handler obeys it, and the row is dropped on a touch device. The
 *  core only adds the row and gives it the skin's keycap glyph (`-off`, and `-on` when it is on). */
export const SPACEBAR_ROW: MenuItemSpec = { id: 'spacebar', kind: 'spacebar', icon: 'icon-spacebar-off' };

/**
 * The menu the HUD would build by itself, with SPACEBAR TO SPIN added before INFO. A game
 * that writes its own `hud.menu` keeps it as written; a jurisdiction that bans the spacebar, or a
 * HUD without the ☰ menu, gets no row.
 */
export function withSpacebarRow(hud: HudChromeSpec, config: GameConfig): HudChromeSpec {
  if (hud.menu || config.jurisdiction?.disabledSpacebar || hud.features?.menu === false) return hud;
  const rows: MenuItemSpec[] = resolveHudChrome(hud).menu.map((r) => ({
    id: r.id,
    kind: r.kind,
    ...(r.speed ? { speed: r.speed } : {}),
    label: r.label,
    icon: r.icon,
    ...(r.href ? { href: r.href, target: r.target } : {}),
  }));
  const at = rows.findIndex((r) => r.kind === 'info');
  rows.splice(at < 0 ? rows.length : at, 0, SPACEBAR_ROW);
  return { ...hud, menu: rows };
}

export interface SpecInput {
  session: SessionResponse;
  config: GameConfig;
  language: string;
  /** The words the game shows (`loadCopy`). Default: what is in memory for `language` ({@link copyOf}). */
  copy?: Copy;
  lobbyUrl?: string;
  cards: BuyFeature[];
  /**
   * The layout the HUD was asked for, if any (`?channel=`; not the portrait column, which has the
   * touch bar on a computer too). With `'mobile'`,
   * or on a touch device when none is forced, the rules say nothing of the spacebar: the same
   * rule the menu drops its SPACEBAR TO SPIN row by (`keyboardless`).
   */
  channel?: HudChannel;
  /** What only the caller knows is on (the promotions widget): laid over what the spec says. */
  extras?: RulesExtras;
  /**
   * Told what Artube's TRC asks of the rules and the core could not write (a line per gap, with
   * its row), when the core writes the rules itself. `createArtubeGame` passes `console.warn` on
   * the mock, so a game in development hears it and a deployed build stays quiet.
   */
  warn?: (message: string) => void;
}

/** The English word of the bar for a label key (`super_turbo_uc` gives SUPER TURBO), or the text itself. */
const wordOf = (key: string): string => HUD_COPY[key] ?? key;

/**
 * What the game has switched on, read off the spec the HUD is mounted with (so it cannot say
 * something the HUD does not do) and the game's config: the rules describe these and nothing
 * else (`RulesExtras`, Artube TRC "Additional Functionality"). `more` is laid over the result.
 *
 * The spacebar is a desktop control: on a device with no keyboard (`keyboardless(channel)`: the
 * HUD forced to the touch layout, or a finger for a pointer and no hover) it is not an extra, so
 * the rules shown there do not mention it (Artube TRC, "Cross-platform Check": desktop controls
 * are not displayed on mobile). `channel` is the layout the HUD is forced to, if any.
 */
export function rulesExtrasFor(spec: Pick<UISpec, 'hud' | 'autoplay' | 'spin' | 'jurisdiction'>, config: GameConfig, more: RulesExtras = {}, channel?: HudChannel): Required<RulesExtras> {
  const chrome = resolveHudChrome(spec.hud);
  const ban = spec.jurisdiction ?? {};
  const f = chrome.features;
  const menu = f.menu !== false;
  const speeds = ban.disabledTurbo ? [] : chrome.speeds;
  const auto = spec.autoplay;
  const buttons = config.barButtons === false ? { sound: false, turbo: false } : (config.barButtons ?? {});
  return {
    slamStop: !ban.disabledSlamstop,
    holdToSpin: spec.spin?.press === 'hold-to-spin' && !ban.disabledSpacebar,
    speeds: speeds.map((s) => wordOf(s.name)),
    // One switch per scope shows only when the menu row opens into them.
    bonusSpeed: menu && chrome.speedRow === 'expand' && speeds.some((s) => s.scopes.includes('base') && s.scopes.includes('bonus')),
    autoplay:
      f.autoplay === false || ban.disabledAutoplay
        ? false
        : {
            ...(auto?.options?.length ? { counts: [...auto.options] } : {}),
            advanced: f.autoplayAdvanced !== false,
            ...(auto?.lossLimits?.length ? { lossLimits: [...auto.lossLimits] } : {}),
            ...(auto?.winLimits?.length ? { winLimits: [...auto.winLimits] } : {}),
            requireLimits: !!auto?.requireLimits,
            stopOnAnyWin: !!auto?.stopOnAnyWin,
            stopOnFeature: true,
          },
    buyMenu: f.buyFeature !== false && !ban.disabledBuyFeature,
    spacebar: menu && !ban.disabledSpacebar && chrome.menu.some((row) => row.kind === 'spacebar') && !keyboardless(channel),
    sound: menu && chrome.menu.some((row) => row.kind === 'sound'),
    music: menu && chrome.menu.some((row) => row.kind === 'music'),
    soundButton: buttons.sound !== false,
    turboButton: buttons.turbo !== false && speeds.length > 0,
    bonusSkip: !!config.bonusSkip,
    gamification: false,
    lobby: menu && chrome.menu.some((row) => row.kind === 'lobby'),
    history: menu && chrome.menu.some((row) => row.kind === 'history'),
    fullscreen: f.fullscreen === true && !ban.disabledFullscreen,
    ...more,
  };
}

/**
 * The rules the core writes when the game gives none: `buildSlotRules` on the session and the
 * math's `settings.config`, with the example in money, the maximum multiplier (the math's, else
 * `config.maxWinX`), every extra that is on and the disclaimer in the language the game shows
 * ({@link shownLanguage}). `warn`
 * hears what Artube's TRC asks of the paytable (row 43) and the rules (row 44) and is missing.
 */
export function defaultRules(session: SessionResponse, config: GameConfig, kit: RulesKit, warn?: (message: string) => void): MenuSpec {
  const { config: slot, issues } = parseSlotConfig(session.gameSettings.config);
  const modes = session.gameSettings.gameModes;
  const names = Object.fromEntries(Object.entries(config.modes ?? {}).flatMap(([id, copy]) => (copy?.name ? [[id, copy.name]] : [])));
  const freeSpins = config.freeSpins === false ? false : config.freeSpins ? true : undefined;
  if (warn) {
    const gaps = rulesGaps({ slot, modes, money: kit.money, ...(config.maxWinX ? { maxWinX: config.maxWinX } : {}), ...(freeSpins !== undefined ? { freeSpins } : {}) });
    if (!slot) gaps.unshift({ row: 43, message: `the math's settings.config is not a slot config (${issues.join('; ')}), so the rules have no paytable: write config.rules yourself` });
    if (gaps.length) warn(rulesGapsMessage(gaps, config.title));
  }
  return buildSlotRules({ slot, modes, names, title: config.title, money: kit.money, ...(config.maxWinX ? { maxWinX: config.maxWinX } : {}), extras: kit.extras, copy: kit.copy });
}

export function buildSpec({ session, config, language, copy: given, lobbyUrl, cards, channel, extras, warn }: SpecInput): UISpec {
  const copy = given ?? copyOf(language, config);
  const ss = session.sessionSettings;
  const base = baseModeOf(session.gameSettings.gameModes);
  const levels = ss.allowedBets.length ? ss.allowedBets : [1];
  const index = Math.max(0, Math.min(levels.length - 1, ss.defaultBetIndex));

  const autoplayCounts = ss.availableAutoSpinCounts?.filter((n) => n > 0) ?? [];
  const spec: UISpec = {
    currency: currencyFor(ss.currency, ss.currencyMinimalUnit),
    betLadder: { levels, index },
    autoplay: {
      options: autoplayCounts.length ? autoplayCounts : [10, 25, 50, 100],
      lossLimits: config.autoplay?.lossLimits ?? [5, 20, 50],
      winLimits: config.autoplay?.winLimits ?? [10, 20, 75],
      ...(config.autoplay?.requireLimits ? { requireLimits: true } : {}),
      ...(config.autoplay?.stopOnAnyWin ? { stopOnAnyWin: true } : {}),
      // Artube's TRC checklist: "selecting the number of spins starts an autoplay sequence",
      // and in a round "spin may only fast-forward the current animation, and autoplay may
      // only stop the current autoplay session": the autoplay button counts the run down and
      // stops it, the spin button (and the spacebar) only slam.
      startOnSelect: true,
      stopControl: 'autoplay-button',
    },
    ...(base ? { rtp: base.rtp } : {}),
    // The spin button held down keeps spinning (the HUD fires holdSpinStarted/Stopped; the core runs the rounds).
    spin: { press: 'hold-to-spin' },
    game: { name: config.title, version: config.version ?? '1.0.0' },
    // The HUD's own defaults (the reference layout): the ☰ menu (sound, music, turbo, super turbo,
    // info, and HOME when the operator gave a lobby: the core navigates the TOP window on its
    // press) and the readouts (free rounds, balance, bet, total win, win).
    hud: withSpacebarRow(
      {
        // An operator's free rounds play by themselves, so TOTAL WIN | FREE ROUNDS take the round
        // button's place while they last (the HUD's own box). A game may say 'inline'.
        freeRounds: 'takeover',
        // Opening TURBO / SUPER TURBO in the menu shows their switches without turning them on
        // (QA: "navigating to the turbo settings activates those modes"), and a tap on the game
        // closes the menu or the autoplay panel.
        speedRow: 'expand',
        closeOnOutsideTap: true,
        ...config.hud,
        features: {
          buyFeature: cards.length > 0,
          lobby: !!lobbyUrl,
          // The operator's iframe owns fullscreen; the game does not draw its own toggle.
          fullscreen: false,
          // Artube keeps the round history on the platform: no in-game HISTORY row or window.
          history: false,
          // The rules state the top win (TRC 44). The line in the top strip is opt in:
          // `hud.features.maxWin: true`.
          maxWin: false,
          superTurbo: true,
          ...config.hud?.features,
        },
      },
      config,
    ),
    facts: factsFor(session, config, copy),
    // The bar speaks the language the game shows, so an English only game does not mirror for Arabic.
    locale: { locale: copy.language, messages: messagesFor(copy) },
    // The core locks the round's controls itself (bet, buy) and keeps SPIN live for slam-stop.
    lockDuringSpin: false,
    ...(config.jurisdiction ? { jurisdiction: config.jurisdiction } : {}),
    ...config.spec,
    // The buy colours are open-slot-ui's own unless the game's theme sets featureBuy /
    // featureBuyText (the buy button, and the accents while a lucky bet or a bought feature is on).
    ...(config.spec?.theme ? { theme: config.spec.theme } : {}),
  };
  // The rules, written last: they describe the HUD as it is mounted, so they read the finished
  // spec. A game's own rules get the same facts through the kit; with none given (and no menu of
  // its own in `config.spec`) the core writes them, which is the path that meets Artube's TRC.
  const kit = rulesKit(session, rulesExtrasFor(spec, config, extras, channel), copy.language, copy);
  const own = typeof config.rules === 'function' ? config.rules(session, kit) : config.rules;
  const rules = own ?? (spec.menu || spec.rules ? undefined : defaultRules(session, config, kit, warn));
  const menu: MenuSpec | undefined = Array.isArray(rules) ? { rules: rules as BlockSpec[] } : (rules as MenuSpec | undefined);
  // As before: a menu in `config.spec` (the escape hatch, merged last) wins over `config.rules`.
  return menu && !config.spec?.menu ? { ...spec, menu } : spec;
}
