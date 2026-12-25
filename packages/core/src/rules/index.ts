// @artubeplate/core/rules: the slot CLIENT CONTRACT (`settings.config` in the manifest, schema
// `artubeplate/slot@1`) and a rules builder that turns it into the INFO window, in the order a
// player (and a TRC reviewer) reads for: the game at a glance (RTP, max win, lines or ways), how to play,
// the paytable with a worked example in money, the specials, the paylines with a winning example,
// the game's features, one section per mode (with its price), the RTP/max-win grid per mode, the
// controls and the legal text. It is the same data the math pays with, so the rules cannot drift from
// the math, and the open-slot-ui rules audit passes out of the box.

import type { BlockSpec, MenuSpec } from '@open-slot-ui/core';
import type { GameModeInfo } from '../rgs/protocol';
import { disclaimerFor } from './disclaimer';
import { copyFor, currentCopy, volatilityWord, type Copy } from '../i18n';
import { featureId, mathKey } from '../i18n/math';

export { ARTUBE_DISCLAIMER, ARTUBE_DISCLAIMERS, disclaimerFor } from './disclaimer';

export type SymbolKind = 'high' | 'mid' | 'low' | 'wild' | 'scatter' | 'special';

export interface SlotSymbol {
  id: string;
  name?: string;
  kind?: SymbolKind;
  /** Placeholder glyph (emoji / letters) for the generated tile. */
  label?: string;
  /** Tile colour (`#rrggbb`). */
  color?: string;
  /** Real art (URL), used by the paytable and, in the template, by the reels. */
  image?: string;
}

/** `settings.config` for a slot built on artubeplate. Every field but `board`+`symbols` is optional. */
export interface SlotConfig {
  schema?: string;
  title?: string;
  board: { reels: number; rows: number };
  symbols: SlotSymbol[];
  pays?: {
    /** What a paytable number multiplies: a LINE bet (total ÷ lines) or the TOTAL bet. */
    unit?: 'lineBet' | 'totalBet';
    lines?: number;
    /** A ways game (no `paylines`): the number of ways, e.g. 243 or 3125. A paytable number is
     *  the pay of one way; the rules state the ways and word the worked example as a ways win. */
    ways?: number;
    /** A game where symbols pay ANYWHERE on the board (no `paylines`, no `ways`): the count tiers,
     *  lowest first, as [from, to] (`to` at or past the board's cells means "or more"). The
     *  paytable's keys are the tiers' `from` counts; the rules head its columns "10-11", "12-13",
     *  "14+", say so in the about text and word the example as a count anywhere. */
    anywhere?: { tiers: Array<[number, number]> };
    /** A cluster game (no `paylines`, no `ways`): symbols pay in groups of TOUCHING cells
     *  (horizontally or vertically), anywhere on the board, in any shape; the tiers as for
     *  `anywhere`. The rules head the columns the same way and word the game as clusters. */
    cluster?: { tiers: Array<[number, number]> };
    /** symbol id → count → pay. */
    table: Record<string, Record<string, number>>;
  };
  /** `[line][reel] = row` (0-based). */
  paylines?: number[][];
  wild?: { symbol: string; reels?: number[]; multipliers?: number[]; multipliersAdd?: boolean };
  scatter?: { symbol: string; pays?: Record<string, number>; freeSpins?: Record<string, number> };
  freeSpins?: {
    retrigger?: number;
    /** A retrigger that depends on the scatters: count → spins added. The rules list it in place of `retrigger`. */
    retriggers?: Record<string, number>;
    sticky?: boolean;
  };
  /** The game's own mechanics, a section each in this order: a cascade, a multiplier trail, a
   *  symbol that changes. The rules show them where a game's `featureRules` go, after the
   *  paytable. `symbol` puts that symbol's tile beside the text; `{{title}}` interpolates. */
  features?: Array<{ id?: string; title: string; text: string; symbol?: string }>;
  /** Round cap, × total bet. */
  maxWin?: number;
  /** Per-mode card copy (name, description, image). */
  modes?: Record<string, { name?: string; description?: string; image?: string }>;
  /** Free-form copy keyed by topic: about, wild, scatter, freeSpins, respin, … (`{{title}}` interpolates). */
  texts?: Record<string, string>;
  /** The bonus screens: the rules before free spins play, the total after. */
  bonus?: {
    /** The bonus's name, big on its rules screen. Default "Free spins". */
    name?: string;
    /** What the bonus does, a paragraph each. Default: `texts.freeSpins`, else derived from the config. */
    rules?: string[];
  };
  /** The intro screen. Without `slides`, cards are derived from the wild, the free spins and the modes. */
  intro?: {
    /** `false` = no intro screen. */
    show?: boolean;
    subtitle?: string;
    slides?: Array<{ title: string; text: string; image?: string; symbol?: string; badge?: string }>;
  };
}

export interface SlotConfigResult {
  config: SlotConfig | null;
  issues: string[];
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validate a raw `gameSettings.config` against the slot schema. Never throws. */
export function parseSlotConfig(raw: unknown): SlotConfigResult {
  const issues: string[] = [];
  if (!isRec(raw)) return { config: null, issues: ['settings.config is missing or not an object'] };
  const board = raw.board;
  if (!isRec(board) || !Number.isInteger(board.reels) || !Number.isInteger(board.rows) || (board.reels as number) < 1 || (board.rows as number) < 1)
    issues.push('config.board must be { reels, rows } positive integers');
  if (!Array.isArray(raw.symbols) || !raw.symbols.length) issues.push('config.symbols must list the symbols (id + name)');
  else if (!(raw.symbols as unknown[]).every((s) => isRec(s) && typeof s.id === 'string')) issues.push('every config.symbols entry needs a string id');
  if (raw.paylines !== undefined && !(Array.isArray(raw.paylines) && raw.paylines.every((l) => Array.isArray(l))))
    issues.push('config.paylines must be an array of [row per reel] arrays');
  if (issues.length) return { config: null, issues };
  return { config: raw as unknown as SlotConfig, issues };
}

/** Default tile colours by kind (used when a symbol has none). */
export const KIND_COLORS: Record<SymbolKind, string> = {
  high: '#b23a48',
  mid: '#2b6cb0',
  low: '#3a404c',
  wild: '#f2f4f7',
  scatter: '#161b26',
  special: '#7b4bd6',
};

/** A self-contained placeholder tile (SVG data URI) for a symbol: colour + glyph. */
export function symbolTile(sym: SlotSymbol, size = 160): string {
  if (sym.image) return sym.image;
  const bg = sym.color ?? KIND_COLORS[sym.kind ?? 'low'];
  const dark = luminance(bg) > 0.6;
  const label = (sym.label ?? sym.id).slice(0, 6);
  const fs = label.length > 3 ? 34 : label.length > 1 ? 52 : 72;
  const esc = label.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 160 160"><rect x="4" y="4" width="152" height="152" rx="22" fill="${bg}"/><rect x="4" y="4" width="152" height="152" rx="22" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="4"/><text x="80" y="${80 + fs * 0.35}" font-family="Montserrat,system-ui,sans-serif" font-size="${fs}" font-weight="900" text-anchor="middle" fill="${dark ? '#12151b' : '#ffffff'}" stroke="${dark ? 'none' : 'rgba(0,0,0,0.45)'}" stroke-width="6" paint-order="stroke">${esc}</text></svg>`,
  )}`;
}

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.3;
  const n = parseInt(m[1]!, 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).replace(/[_-]+/g, ' ');
const num = (n: number): string => n.toLocaleString('en-US');
const times = (x: number): string => `${num(+x.toFixed(2))}×`;

/** One intro card (the shape `IntroScene` in `@artubeplate/core/scenes` takes). */
export interface IntroSlideSpec {
  title: string;
  text: string;
  image?: string;
  badge?: string;
}

/** "Scatter" → "Scatters" (a name that already ends in s is left alone). English only. */
const plural = (name: string): string => (/s$/i.test(name) ? name : `${name}s`);

/** A symbol's name in the copy's language: the game's translation, the kit's word for a plain Wild or Scatter, else as the math wrote it. */
const symbolName = (c: Copy, s: SlotSymbol | undefined, fallback: string): string => (s?.name ? c.text(mathKey.symbol(s.id), s.name) : fallback);

/** The name for several of a symbol. English adds its s; another language has the kit's plural for a plain Wild or Scatter, else the name as it is. */
function symbolNames(c: Copy, s: SlotSymbol | undefined, kind: 'wild' | 'scatter'): string {
  const many = c.t(kind === 'wild' ? 'name.wilds' : 'name.scatters');
  if (!s?.name) return many;
  const key = mathKey.symbol(s.id);
  if (c.language === 'en') return plural(c.text(key, s.name));
  return !c.has(key) && s.name.trim().toLowerCase() === kind ? many : c.text(key, s.name);
}

/** A mode's name: the game's (`names`), the math's, else its id with a capital; translated under `math.mode.<id>.name`. */
const modeName = (c: Copy, id: string, slot: SlotConfig | null, names?: Record<string, string>): string => c.text(mathKey.modeName(id), names?.[id] ?? slot?.modes?.[id]?.name ?? cap(id));

/**
 * The intro cards for a slot: `config.intro.slides` when the math provides them (a `symbol` id
 * becomes that symbol's tile), else up to three derived from the config and the session's modes:
 * the wild, the free spins, and the max win with the buy/boost prices. In `copy`'s language
 * (default: the running game's); the math's own slides translate under `math.intro.<n>.title`
 * and `.text`.
 */
export function buildIntroSlides({ slot, modes, names, title, copy }: { slot: SlotConfig | null; modes: GameModeInfo[]; names?: Record<string, string>; title: string; copy?: Copy }): IntroSlideSpec[] {
  const c = copy ?? currentCopy();
  const sym = new Map((slot?.symbols ?? []).map((s) => [s.id, s]));
  const custom = slot?.intro?.slides;
  if (custom?.length) {
    return custom.slice(0, 3).map((s, i) => {
      const tile = s.symbol ? sym.get(s.symbol) : undefined;
      const image = s.image ?? (tile ? symbolTile(tile, 320) : undefined);
      return { title: c.text(mathKey.introTitle(i + 1), s.title, { title }), text: c.text(mathKey.introText(i + 1), s.text, { title }), ...(image ? { image } : {}), ...(s.badge ? { badge: s.badge } : {}) };
    });
  }
  const nameOf = (id: string): string => modeName(c, id, slot, names);
  const slides: IntroSlideSpec[] = [];
  const wild = slot?.wild ? sym.get(slot.wild.symbol) : undefined;
  if (slot?.wild && wild) {
    const mults = slot.wild.multipliers ?? [];
    const reels = slot.wild.reels?.length && slot.wild.reels.length < slot.board.reels ? c.and(slot.wild.reels.map((r) => String(r + 1))) : '';
    const name = symbolName(c, wild, c.t('name.wild'));
    slides.push({
      title: mults.length ? c.t('intro.wild.title.mult', { wild: name }) : name,
      text: c.join([
        c.t(reels ? 'intro.wild.lands.reels' : 'intro.wild.lands', { wild: symbolName(c, wild, c.t('name.theWild')), reels }),
        mults.length > 0 && c.t(slot.wild.multipliersAdd ? 'intro.wild.carries.add' : 'intro.wild.carries', { list: c.or(mults.map((m) => `×${m}`)) }),
      ]),
      image: symbolTile(wild, 320),
    });
  }
  const scatter = slot?.scatter ? sym.get(slot.scatter.symbol) : undefined;
  const awards = Object.entries(slot?.scatter?.freeSpins ?? {});
  if (scatter && awards.length) {
    slides.push({
      title: c.t('name.freeSpins'),
      text: c.join([
        c.t('intro.fs.award', { counts: c.or(awards.map(([n]) => n)), scatters: symbolNames(c, scatter, 'scatter'), spins: c.or(awards.map(([, n]) => String(n))) }),
        slot?.freeSpins?.sticky && c.t('intro.fs.sticky'),
        slot?.freeSpins?.retrigger ? c.t('intro.fs.retrigger', { spins: slot.freeSpins.retrigger }) : '',
      ]),
      image: symbolTile(scatter, 320),
    });
  }
  const buy = modes.find((m) => m.type === 'BuyFeature');
  const boost = modes.find((m) => m.type === 'LuckyBet');
  if (slot?.maxWin || buy || boost) {
    const top = `${num(slot?.maxWin ?? 0)}×`;
    const parts = c.join([
      buy && c.t('intro.buy', { name: nameOf(buy.id), x: times(buy.priceMultiplier) }),
      boost && c.t(slot?.modes?.[boost.id]?.description ? 'intro.boost' : 'intro.boost.odds', { name: nameOf(boost.id), x: times(boost.priceMultiplier) }),
    ]);
    slides.push({
      title: slot?.maxWin ? c.t('intro.max.title', { x: top }) : c.t('intro.features'),
      text: parts || c.t('intro.max.text', { x: top }),
      badge: slot?.maxWin ? top : '★',
    });
  }
  return slides.slice(0, 3);
}

/** The bonus's name for its rules screen (`bonus.name`, default "Free spins"), in `copy`'s language (default: the running game's). */
export function bonusName(slot: SlotConfig | null, copy?: Copy): string {
  const c = copy ?? currentCopy();
  return slot?.bonus?.name ? c.text(mathKey.bonusName, slot.bonus.name) : c.t('name.freeSpins');
}

/**
 * What the bonus does, a paragraph each, for its rules screen: `bonus.rules`, else the
 * `texts.freeSpins` copy, else lines derived from sticky wilds, wild multipliers and retriggers.
 * In `copy`'s language (default: the running game's).
 */
export function bonusRules(slot: SlotConfig | null, title = '', copy?: Copy): string[] {
  const c = copy ?? currentCopy();
  if (slot?.bonus?.rules?.length) return slot.bonus.rules.map((r, i) => c.text(mathKey.bonusRule(i + 1), r, { title }));
  const text = slot?.texts?.freeSpins;
  if (text) return [c.text(mathKey.text('freeSpins'), text, { title })];
  const sym = new Map((slot?.symbols ?? []).map((s) => [s.id, s]));
  const wild = slot?.wild ? sym.get(slot.wild.symbol) : undefined;
  const scatter = slot?.scatter ? sym.get(slot.scatter.symbol) : undefined;
  const lines: string[] = [];
  if (slot?.freeSpins?.sticky) lines.push(c.t('bonus.sticky', { wild: symbolName(c, wild, c.t('name.wild')) }));
  const mults = slot?.wild?.multipliers ?? [];
  if (mults.length) lines.push(c.t(slot?.wild?.multipliersAdd ? 'bonus.mult.add' : 'bonus.mult', { wilds: symbolName(c, wild, c.t('name.wilds')), list: c.or(mults.map((m) => `×${m}`)) }));
  const least = Math.min(...Object.keys(slot?.scatter?.freeSpins ?? {}).map(Number).filter(Number.isFinite));
  if (slot?.freeSpins?.retrigger) {
    const scatters = symbolNames(c, scatter, 'scatter');
    lines.push(Number.isFinite(least) ? c.t('bonus.retrigger', { count: least, scatters, spins: slot.freeSpins.retrigger }) : c.t('bonus.retrigger.any', { scatters, spins: slot.freeSpins.retrigger }));
  }
  return lines.length ? lines : [c.t('bonus.plain')];
}

/** What the autoplay panel offers, for the rules to state. */
export interface AutoplayRules {
  /** The run lengths the panel offers (10, 25, 50, 100). */
  counts?: number[];
  /** The panel has an ADVANCED section with the stops below. Default true. */
  advanced?: boolean;
  /** The loss limits it offers, in bets. A typed amount is always possible. */
  lossLimits?: number[];
  /** The single win limits it offers, in bets. */
  winLimits?: number[];
  /** Both limits must be chosen before a run may start (a jurisdiction rule). */
  requireLimits?: boolean;
  /** The panel offers STOP ON ANY WIN. */
  stopOnAnyWin?: boolean;
  /** The panel offers STOP ON SPECIAL FEATURE WIN. Default true. */
  stopOnFeature?: boolean;
}

/**
 * What the game has switched on beyond the bare round: the rules describe each of these and
 * nothing that is off (Artube's TRC, "Additional Functionality": whatever the checklist does not
 * cover is described in the game rules and works as described there). `createArtubeGame` fills
 * this from the session and the game's config (`RulesKit.extras`); without it the rules describe
 * the kit's defaults ({@link KIT_RULES_EXTRAS}).
 */
export interface RulesExtras {
  /** The spin button stops the reels at once while they spin (off where a jurisdiction bans it). */
  slamStop?: boolean;
  /** The spin button held down keeps spinning (the kit's default, `spin.press: 'hold-to-spin'`). */
  holdToSpin?: boolean;
  /** The speeds the HUD has, by name and in order: `['Turbo', 'Super turbo']`. Empty: no turbo. */
  speeds?: string[];
  /** Each speed has a switch for the bonus apart from the base game's. */
  bonusSpeed?: boolean;
  /** Autoplay and what its panel offers, or `false` where there is none. */
  autoplay?: AutoplayRules | false;
  /** The buy button and its buy menu. Mentioned only for a game with a buy feature or a boost. */
  buyMenu?: boolean;
  /** SPACEBAR TO SPIN, the desktop option. */
  spacebar?: boolean;
  /** The menu's SOUND switch, and its MUSIC switch. */
  sound?: boolean;
  music?: boolean;
  /** The bar's own sound button, and its turbo button (`GameConfig.barButtons`). */
  soundButton?: boolean;
  turboButton?: boolean;
  /** A bonus can be hurried: the spacebar, a tap on the game (`GameConfig.bonusSkip`). */
  bonusSkip?: boolean;
  /** The platform's promotions widget is on for this session (tournaments, prize drops). */
  gamification?: boolean;
  /** The menu has HOME, back to the operator's lobby. */
  lobby?: boolean;
  /** The menu has HISTORY, the player's past rounds (off in the kit: Artube keeps it on the platform). */
  history?: boolean;
  /** The HUD has its fullscreen switch (off in the kit: the operator's frame owns fullscreen). */
  fullscreen?: boolean;
}

/** The extras of a game on the kit's defaults: what `createArtubeGame` turns on by itself. */
export const KIT_RULES_EXTRAS: Readonly<Required<RulesExtras>> = {
  slamStop: true,
  holdToSpin: true,
  speeds: ['Turbo', 'Super turbo'],
  bonusSpeed: true,
  autoplay: {},
  buyMenu: true,
  spacebar: true,
  sound: true,
  music: true,
  soundButton: true,
  turboButton: true,
  bonusSkip: false,
  gamification: false,
  lobby: false,
  history: false,
  fullscreen: false,
};

export interface BuildRulesInput {
  slot: SlotConfig | null;
  /** The session's modes (RTP, price, type): the platform's truth. */
  modes: GameModeInfo[];
  /** Display names per mode id (default: slot.modes[id].name, then the capitalized id). */
  names?: Record<string, string>;
  title: string;
  /** The game's own feature sections (its mechanic: a hold & win, a bonus wheel…), shown right
   *  after how to play, where a player looks for the mechanic. */
  featureRules?: BlockSpec[];
  /** Extra blocks appended after the controls (a studio's own closing sections). */
  extraRules?: BlockSpec[];
  /** `x` times the default bet in the session's currency (`RulesKit.money`): with it the
   *  paytable gets a worked example in money, as TRC reviewers look for. */
  money?: (x: number) => string;
  /** The round cap as × bet when the math's config states none (`GameConfig.maxWinX`). */
  maxWinX?: number;
  /** What the game has switched on (`RulesKit.extras`). Default: the kit's own defaults. */
  extras?: RulesExtras;
  /** The language of the rules, the disclaimer included: `RulesKit.language`. Its words must be
   *  in memory, as the running game's are (elsewhere: `await loadKitMessages(language)` first),
   *  else the rules are English. Default: the running game's language. */
  language?: string;
  /** The words themselves (`RulesKit.copy`), in place of `language`. */
  copy?: Copy;
  /** The operator's own disclaimer, in place of the kit's. */
  disclaimer?: string;
}

/** A piece the TRC asks of the paytable or the rules that these inputs cannot give. */
export interface RulesGap {
  /** The row of Artube's TRC ("Checklist #2") that asks for it. */
  row: number;
  /** What is missing and where to put it, one sentence. */
  message: string;
}

/**
 * What Artube's TRC asks of the paytable (row 43) and the rules (row 44) that `buildSlotRules`
 * cannot write from these inputs: no paytable, no money example, no maximum multiplier, no RTP,
 * free spins with nothing that says what triggers them. Empty when the rules will have it all.
 * `freeSpins` says the game has free spins even though the math's config names no trigger
 * (`GameConfig.freeSpins`).
 */
export function rulesGaps({ slot, modes, money, maxWinX, freeSpins }: Pick<BuildRulesInput, 'slot' | 'modes' | 'money' | 'maxWinX'> & { freeSpins?: boolean }): RulesGap[] {
  const gaps: RulesGap[] = [];
  const table = slot?.pays?.table ?? {};
  const pays = Object.values(table).some((byCount) => Object.keys(byCount ?? {}).length > 0);
  if (!pays) gaps.push({ row: 43, message: 'the paytable has no symbol payouts: give the math config (settings.config) its pays.table' });
  if (!money) gaps.push({ row: 43, message: 'the paytable has no example in money, so it shows no currency: pass money (RulesKit.money) to buildSlotRules' });
  if (!(Number(slot?.maxWin) > 0 || Number(maxWinX) > 0)) gaps.push({ row: 44, message: 'the rules state no maximum multiplier: set maxWin in the math config, or GameConfig.maxWinX' });
  const base = modes.find((m) => m.type === 'None') ?? modes[0];
  if (!base || !(Number(base.rtp) > 0)) gaps.push({ row: 44, message: 'the rules state no RTP: the session has no game mode with one' });
  const triggers = Object.keys(slot?.scatter?.freeSpins ?? {}).length > 0;
  const has = freeSpins ?? !!slot?.freeSpins;
  if (has && !triggers && !slot?.texts?.freeSpins?.trim()) {
    gaps.push({ row: 44, message: 'the game has free spins and the rules do not say what triggers or retriggers them: set scatter.freeSpins in the math config, or texts.freeSpins' });
  }
  return gaps;
}

/** `gaps` as one loud console message, a line per gap with its TRC row. */
export function rulesGapsMessage(gaps: readonly RulesGap[], title = ''): string {
  return [`[artubeplate] THE GAME RULES${title ? ` OF ${title.toUpperCase()}` : ''} DO NOT MEET ARTUBE'S TRC:`, ...gaps.map((g) => `  TRC row ${g.row}: ${g.message}.`), '  A game that passes its own config.rules is not checked.'].join('\n');
}

/** Build the INFO window as an open-slot-ui MenuSpec: one rules document, paytable included. */
export function buildSlotRules({ slot: given, modes, names, title, featureRules, extraRules, money, maxWinX, extras, language, disclaimer, copy }: BuildRulesInput): MenuSpec {
  // The words: the caller's, else those in memory for `language`, else the running game's. One
  // language from the first heading to the disclaimer.
  const c = copy ?? (language === undefined ? currentCopy() : copyFor(language));
  const semi = c.t('list.semi');
  const comma = c.t('list.sep');
  // The cap the game's config states stands in where the math's config has none.
  const slot = given && !given.maxWin && Number(maxWinX) > 0 ? { ...given, maxWin: Number(maxWinX) } : given;
  const capX = slot?.maxWin ?? (Number(maxWinX) > 0 ? Number(maxWinX) : 0);
  // What is switched on: the caller's word, over the kit's defaults.
  const x: Required<RulesExtras> = { ...KIT_RULES_EXTRAS, ...extras };
  const nameOf = (id: string): string => modeName(c, id, slot, names);
  /** The math's own words on a topic (`texts.<topic>`), translated under `math.text.<topic>`. */
  const t = (topic: string): string => (slot?.texts?.[topic] ? c.text(mathKey.text(topic), slot.texts[topic]!, { title }) : '');
  /** "5,000× the bet". */
  const xBet = (value: string): string => c.t('rules.xBet', { x: value });
  const volatility = (v: string): string => volatilityWord(c, v);
  const rules: BlockSpec[] = [];
  // One document, in this order: the library would title a separate paytable array "Paytable"
  // and its audit reads only the rules, so the paytable blocks go into the rules too.
  const paytable = rules;
  const base = modes.find((m) => m.type === 'None') ?? modes[0];
  // A ways game: `pays.ways` with no paylines (a game with paylines reads as a line game).
  const declared = slot?.paylines?.length ? undefined : slot?.pays?.ways;
  const ways = typeof declared === 'number' && Number.isInteger(declared) && declared > 0 ? declared : 0;
  // A pay-anywhere game: `pays.anywhere.tiers` with no paylines and no ways; a cluster game the
  // same with `pays.cluster.tiers` (the symbols must touch).
  const tierSource = slot?.pays?.anywhere?.tiers ?? slot?.pays?.cluster?.tiers ?? [];
  const tiers = !slot?.paylines?.length && !ways ? tierSource.filter((x) => Array.isArray(x) && x.length === 2) : [];
  const anywhere = tiers.length > 0;
  const cluster = anywhere && !slot?.pays?.anywhere?.tiers?.length;
  const cells = slot ? slot.board.reels * slot.board.rows : 0;
  /** "10-11", "14+": the tier a paytable count (its `from`) names. */
  const tierLabel = (count: number): string => {
    const tier = tiers.find(([from]) => from === count);
    if (!tier) return `${count}+`;
    const [from, to] = tier;
    // "5" for a tier of one size, "8-9" for a range, "20+" for one that reaches the board's end.
    return to === from ? `${from}` : to >= cells || to < from ? `${from}+` : `${from}-${to}`;
  };

  // ── at a glance: the numbers a player (and a reviewer) looks for first ─────────
  const glance: Array<{ label: string; value: string }> = [];
  if (base) glance.push({ label: c.t('rtp_label'), value: `${(base.rtp <= 1 ? base.rtp * 100 : base.rtp).toFixed(2)}%` });
  if (capX) glance.push({ label: c.t('rules.maxWin'), value: xBet(`${num(capX)}×`) });
  if (base?.volatility) glance.push({ label: c.t('rules.volatility'), value: volatility(base.volatility) });
  if (slot) glance.push({ label: c.t('rules.board'), value: c.t('rules.board.value', { reels: slot.board.reels, rows: slot.board.rows }) });
  if (slot?.paylines?.length) glance.push({ label: c.t('rules.paylines'), value: c.t('rules.paylines.fixed', { count: slot.paylines.length }) });
  if (ways) glance.push({ label: c.t('rules.ways'), value: num(ways) });
  if (anywhere) glance.push({ label: c.t('rules.pays'), value: c.t(cluster ? 'rules.pays.clusters' : 'rules.pays.anywhere', { count: tiers[0]![0] }) });
  if (glance.length) paytable.push({ kind: 'stat-grid', id: 'glance', items: glance });

  // ── how to play ────────────────────────────────────────────────────────────────
  paytable.push({ kind: 'heading', id: 'r-about-h', text: c.t('rules.howToPlay') });
  const board = slot ? `${slot.board.reels}×${slot.board.rows}` : '';
  paytable.push({
    kind: 'text',
    id: 'r-about',
    ...(base ? { explains: base.id } : {}),
    text:
      t('about') ||
      (cluster
        ? c.t('rules.about.cluster', { title, board, count: tiers[0]![0] })
        : anywhere
          ? c.t('rules.about.anywhere', { title, board, count: tiers[0]![0] })
          : ways
            ? c.t('rules.about.ways', { title, board, ways: num(ways) })
            : !slot
              ? c.t('rules.about.none', { title })
              : slot.paylines?.length
                ? c.t('rules.about.lines', { title, board, lines: slot.paylines.length })
                : c.t('rules.about.plain', { title, board })),
  });
  paytable.push({
    kind: 'steps',
    id: 'r-how',
    ordered: true,
    items: [c.t('rules.step.bet'), c.t(x.spacebar ? 'rules.step.spin.spacebar' : 'rules.step.spin'), c.t('rules.step.win')],
  });

  if (slot) {
    const sym = new Map(slot.symbols.map((s) => [s.id, s]));
    const lines = slot.pays?.lines ?? slot.paylines?.length ?? 1;
    const perTotal = (pay: number): number => (slot.pays?.unit === 'lineBet' ? pay / lines : pay);
    const table = slot.pays?.table ?? {};
    const counts = [...new Set(Object.values(table).flatMap((byCount) => Object.keys(byCount)))].sort((a, b) => Number(b) - Number(a));
    const paying = slot.symbols.filter((s) => table[s.id] && Object.keys(table[s.id]!).length);
    if (paying.length) {
      paytable.push({ kind: 'heading', id: 'pt-h', text: c.t('rules.paytable') });
      paytable.push({
        kind: 'text',
        id: 'pt-note',
        text: slot.pays?.unit === 'lineBet' ? c.t('rules.paytable.note.line', { lines }) : c.t('rules.paytable.note'),
      });
      paytable.push({
        kind: 'symbols',
        id: 'pt-symbols',
        counts: counts.map((n) => (anywhere ? tierLabel(Number(n)) : `${n}×`)),
        rows: paying.map((s) => ({
          icon: symbolTile(s),
          name: symbolName(c, s, s.id),
          pays: counts.map((n) => {
            const p = table[s.id]?.[n];
            return p === undefined ? '-' : times(perTotal(p));
          }),
        })),
      });
      // A worked example in money: the best symbol's longest win, at the default bet. In a ways
      // game the win is one symbol per reel (one way), and a second one on the first reel doubles it.
      const best = paying
        .flatMap((s) => Object.entries(table[s.id] ?? {}).map(([n, p]) => ({ s, c: Number(n), x: perTotal(p) })))
        .sort((a, b) => b.c - a.c || b.x - a.x)[0];
      if (money && best) {
        const size = tierLabel(best.c);
        const facts = { bet: money(1), count: best.c, symbol: symbolName(c, best.s, best.s.id), x: times(best.x), win: money(best.x) };
        paytable.push({
          kind: 'text',
          id: 'pt-example',
          text: anywhere
            ? c.t(cluster ? 'rules.example.cluster' : 'rules.example.anywhere', { ...facts, count: size.endsWith('+') ? c.t('list.orMore', { count: size.slice(0, -1) }) : size })
            : ways
              ? c.join([
                  c.t(best.c >= slot.board.reels ? 'rules.example.ways.all' : 'rules.example.ways.first', facts),
                  slot.board.rows > 1 && c.t('rules.example.ways.two', { x: times(best.x * 2), win: money(best.x * 2) }),
                ])
              : c.t('rules.example.line', facts),
        });
      }
    }
    if (slot.wild && sym.get(slot.wild.symbol)) {
      const w = sym.get(slot.wild.symbol)!;
      const wild = symbolName(c, w, c.t('name.wild'));
      const mults = slot.wild.multipliers ?? [];
      paytable.push({ kind: 'heading', id: 'pt-wild-h', text: wild });
      paytable.push({
        kind: 'media',
        id: 'pt-wild',
        src: symbolTile(w),
        width: 96,
        height: 96,
        side: 'left',
        text:
          t('wild') ||
          c.join([
            slot.scatter ? c.t('rules.wild.subs.except', { wild, scatter: symbolName(c, sym.get(slot.scatter.symbol), c.t('name.scatter')) }) : c.t('rules.wild.subs', { wild }),
            mults.length > 0 && c.t(slot.wild.multipliersAdd ? 'rules.wild.mult.add' : 'rules.wild.mult', { list: mults.map((m) => `${m}×`).reduce((head, last) => c.t('list.or', { head, last })) }),
          ]),
      });
    }
    if (slot.scatter && sym.get(slot.scatter.symbol)) {
      const s = sym.get(slot.scatter.symbol)!;
      const fs = Object.entries(slot.scatter.freeSpins ?? {});
      const paid = { counts: Object.keys(slot.scatter.pays ?? {}).join(comma) || '3', scatter: symbolName(c, s, c.t('name.scatters')) };
      paytable.push({ kind: 'heading', id: 'pt-scatter-h', text: symbolName(c, s, c.t('name.scatter')) });
      paytable.push({
        kind: 'media',
        id: 'pt-scatter',
        src: symbolTile(s),
        width: 96,
        height: 96,
        side: 'left',
        text:
          t('scatter') ||
          (fs.length ? c.t('rules.scatter.payAward', { ...paid, awards: fs.map(([n, spins]) => c.t('rules.scatter.award', { spins, count: n })).join(comma) }) : c.t('rules.scatter.pay', paid)),
      });
    }
    if (slot.paylines?.length) {
      paytable.push({ kind: 'heading', id: 'pt-lines-h', text: c.t('rules.paylines.heading', { count: slot.paylines.length }) });
      paytable.push({ kind: 'text', id: 'pt-lines-note', text: c.t('rules.paylines.note', { count: Math.min(3, slot.board.reels) }) });
      paytable.push({ kind: 'paylines', id: 'pt-lines', reels: slot.board.reels, rows: slot.board.rows, lines: slot.paylines });
      // A winning example a reviewer looks for: the best symbol along the first line.
      const best = paying
        .flatMap((s) => Object.entries(table[s.id] ?? {}).map(([n, p]) => ({ s, c: Number(n), x: perTotal(p) })))
        .sort((a, b) => b.c - a.c || b.x - a.x)[0];
      const line = slot.paylines[0];
      if (best && line) {
        const short = (best.s.label ?? best.s.name ?? best.s.id).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase() || best.s.id.slice(0, 3).toUpperCase();
        const facts = { count: best.c, symbol: symbolName(c, best.s, best.s.id), x: times(best.x) };
        paytable.push({
          kind: 'grid',
          id: 'pt-example-grid',
          reels: slot.board.reels,
          rows: slot.board.rows,
          cells: line.slice(0, best.c).map((row, reel) => [reel, row] as [number, number]),
          // The symbol's art in every lit cell (the paytable's icon); the short name is its alt text.
          icon: symbolTile(best.s),
          symbol: short,
          label: money ? c.t('rules.paylines.example.money', { ...facts, win: money(best.x), bet: money(1) }) : c.t('rules.paylines.example', facts),
        });
      }
    }
  }

  // ── rules: the game's features first, where a player looks for the mechanic ───────
  if (featureRules?.length) rules.push(...featureRules);
  // The mechanics the math's config describes itself: one heading and one paragraph each.
  (slot?.features ?? []).forEach((f, i) => {
    if (!f || typeof f.title !== 'string' || typeof f.text !== 'string' || !f.title.trim() || !f.text.trim()) return;
    const id = `r-feature-${featureId(f, i)}`;
    const tile = f.symbol ? slot?.symbols.find((s) => s.id === f.symbol) : undefined;
    const body = c.text(mathKey.featureText(featureId(f, i)), f.text, { title });
    rules.push({ kind: 'heading', id: `${id}-h`, text: c.text(mathKey.featureTitle(featureId(f, i)), f.title, { title }) });
    rules.push(tile ? { kind: 'media', id, src: symbolTile(tile), width: 96, height: 96, side: 'left', text: body } : { kind: 'text', id, text: body });
  });
  if (slot?.texts?.respin) {
    rules.push({ kind: 'heading', id: 'r-respin-h', text: c.t('name.respin') });
    rules.push({ kind: 'text', id: 'r-respin', text: t('respin') });
  }
  if (slot?.scatter?.freeSpins && Object.keys(slot.scatter.freeSpins).length) {
    rules.push({ kind: 'heading', id: 'r-fs-h', text: c.t('rules.freeSpins') });
    const awards = Object.entries(slot.scatter.freeSpins).map(([n, spins]) => c.t('rules.fs.award', { count: n, spins }));
    // A retrigger by scatter count is listed count by count; a flat one as "+N each time".
    const table = Object.entries(slot.freeSpins?.retriggers ?? {}).filter(([, n]) => Number(n) > 0);
    const again = table.length
      ? c.t('rules.fs.retrigger.table', { list: table.map(([n, spins]) => c.t('rules.fs.retrigger.item', { count: n, spins })).join(semi) })
      : slot.freeSpins?.retrigger
        ? c.t('rules.fs.retrigger.flat', { spins: slot.freeSpins.retrigger })
        : c.t('rules.fs.retrigger.none');
    rules.push({
      kind: 'text',
      id: 'r-fs',
      // The tags say what the text states: the audit's own reading of it knows English only.
      covers: ['freespins', 'freespins:count', 'freespins:retrigger'],
      text: c.join([t('freeSpins'), c.t('rules.fs.awards', { list: awards.join(semi) }), again]),
    });
  } else if (slot?.texts?.freeSpins?.trim()) {
    // No scatter table to read the trigger from (a feature of another kind): the math's own
    // words say what triggers and retriggers the free spins.
    rules.push({ kind: 'heading', id: 'r-fs-h', text: c.t('rules.freeSpins') });
    rules.push({ kind: 'text', id: 'r-fs', covers: ['freespins'], text: t('freeSpins') });
  }

  // Prices are `{{price.<id>}}`: the HUD fills them from the live facts, so the copy can never
  // state a price other than the one a round is charged at.
  // ── one section per extra mode (buy features, lucky bets), each stating its price, after the
  //    feature descriptions (the mechanic a player reads for first) ──
  for (const m of modes) {
    if (m.id === base?.id) continue;
    const name = nameOf(m.id);
    const desc = slot?.modes?.[m.id]?.description;
    // A buy mode named "Buy …" already (the game's own name) is not "Buy Buy …".
    const named = /^buy\b/i.test(c.language === 'en' ? name : (names?.[m.id] ?? slot?.modes?.[m.id]?.name ?? ''));
    rules.push({ kind: 'heading', id: `r-mode-${m.id}-h`, text: m.type === 'BuyFeature' && !named ? c.t('rules.mode.buy', { name }) : name });
    rules.push({
      kind: 'text',
      id: `r-mode-${m.id}`,
      explains: m.id,
      covers: [`cost:${m.id}`],
      text: c.join([desc && c.text(mathKey.modeDescription(m.id), desc), c.t(m.type === 'BuyFeature' ? 'rules.mode.buy.text' : 'rules.mode.boost.text', { name, price: `{{price.${m.id}}}` })]),
    });
  }

  // ── the numbers, one block per mode (RTP, max win, volatility, price) ───────────
  const pct = (rtp: number): string => `${(rtp <= 1 ? rtp * 100 : rtp).toFixed(2)}%`;
  rules.push({ kind: 'heading', id: 'r-stats-h', text: c.t('rules.stats') });
  rules.push({
    kind: 'text',
    id: 'r-stats-note',
    text: c.join([c.t('rules.stats.note'), capX > 0 && c.t('rules.stats.cap', { x: times(capX) }), c.t('rules.stats.operators')]),
  });
  for (const m of modes) {
    const isBase = m.id === base?.id;
    rules.push({ kind: 'subheading', id: `r-stats-${m.id}-h`, text: isBase ? c.t('name.baseGame') : nameOf(m.id) });
    rules.push({
      kind: 'stat-grid',
      id: `r-stats-${m.id}`,
      covers: [`rtp:${m.id}`, `maxwin:${m.id}`],
      items: [
        { label: c.t('rtp_label'), value: pct(m.rtp) },
        ...(capX ? [{ label: c.t('rules.maxWin'), value: xBet(`${num(capX)}×`) }] : []),
        ...(m.volatility ? [{ label: c.t('rules.volatility'), value: volatility(m.volatility) }] : []),
        { label: c.t(m.type === 'BuyFeature' ? 'rules.price' : 'rules.roundCost'), value: xBet(times(m.priceMultiplier)) },
      ],
    });
  }

  // ── the controls as this HUD has them: every extra that is on, and none that is off ──────
  // A control is named as the bar labels it: the same key, so the rules and the bar agree in
  // every language.
  const buys = modes.filter((m) => m.type === 'BuyFeature');
  const boosts = modes.filter((m) => m.type === 'LuckyBet');
  const buyMenu = x.buyMenu
    ? [...buys.map((b) => c.t('rules.ctl.buy.item', { name: nameOf(b.id), x: times(b.priceMultiplier) })), ...boosts.map((b) => c.t('rules.ctl.buy.boost', { name: nameOf(b.id), x: times(b.priceMultiplier) }))]
    : [];
  const SPEED_LABELS: Record<string, string> = { TURBO: 'turbo', 'SUPER TURBO': 'super_turbo_uc' };
  const speeds = x.speeds
    .map((name) => name.trim().toUpperCase())
    .filter(Boolean)
    .map((name) => (SPEED_LABELS[name] ? c.t(SPEED_LABELS[name]!) : name));
  const sound = c.t('sound');
  const music = c.t('music');
  const controls: Array<{ term: string; text: string }> = [];
  controls.push({
    term: c.t('rules.term.spin'),
    text: c.join([c.t('rules.ctl.spin'), x.slamStop && c.t('rules.ctl.spin.stop'), x.holdToSpin && c.t('rules.ctl.spin.hold')]),
  });
  controls.push({ term: c.t('bet_past'), text: c.t('rules.ctl.bet') });
  if (x.autoplay) {
    const a = x.autoplay;
    // The panel's chips are multiples of the bet ("20×"), and so is the number typed into CUSTOM.
    const bets = (xs: number[] | undefined): string => (xs?.length ? c.t('rules.ctl.autoplay.bets', { list: c.or(xs.map(num)) }) : c.t('rules.ctl.autoplay.bets.any'));
    const stops = [
      c.t('rules.ctl.autoplay.loss', { label: c.t('loss_limit'), bets: bets(a.lossLimits) }),
      c.t('rules.ctl.autoplay.win', { label: c.t('win_limit'), bets: bets(a.winLimits) }),
      ...(a.stopOnAnyWin ? [c.t('rules.ctl.autoplay.anyWin', { label: c.t('autoplay_any_win_stop') })] : []),
      ...(a.stopOnFeature === false ? [] : [c.t('rules.ctl.autoplay.feature', { label: c.t('autoplay_feature_stop') })]),
    ];
    controls.push({
      term: c.t('autoplay'),
      text: c.join([
        a.counts?.length ? c.t('rules.ctl.autoplay.open', { counts: c.or(a.counts.map(String)) }) : c.t('rules.ctl.autoplay.open.any'),
        a.advanced !== false && c.t('rules.ctl.autoplay.advanced', { label: c.t('autoplay_menu_advanced'), stops: stops.join(semi) }),
        a.advanced !== false && a.requireLimits && c.t('rules.ctl.autoplay.required'),
        c.t('rules.ctl.autoplay.ends'),
        x.slamStop && c.t('rules.ctl.autoplay.hurry'),
      ]),
    });
  }
  if (buyMenu.length) controls.push({ term: c.t('feature_buy_action_uc'), text: c.t('rules.ctl.buy', { label: c.t('feature_buy_action_uc'), list: buyMenu.join(semi) }) });
  if (x.sound || x.soundButton) {
    controls.push({
      term: sound,
      text: c.join([
        x.soundButton ? (x.sound ? c.t('rules.ctl.sound.button.menu', { sound }) : c.t('rules.ctl.sound.button')) : c.t('rules.ctl.sound.menu', { sound }),
        x.music && c.t('rules.ctl.sound.music', { music }),
      ]),
    });
  }
  if (speeds.length) {
    const cycle = [c.t('rules.ctl.speed.off'), ...speeds, c.t('rules.ctl.speed.off')].join(comma);
    controls.push({
      term: speeds[0]!,
      text: c.join([
        c.t(speeds.length > 2 ? 'rules.ctl.speed.more' : speeds.length > 1 ? 'rules.ctl.speed.two' : 'rules.ctl.speed.one', { first: speeds[0]!, rest: c.and(speeds.slice(1)) }),
        x.turboButton && c.t('rules.ctl.speed.button', { cycle }),
        c.t(x.bonusSpeed ? (speeds.length > 1 ? 'rules.ctl.speed.scopes.each' : 'rules.ctl.speed.scopes.one') : 'rules.ctl.speed.menu'),
        c.t('rules.ctl.speed.next'),
      ]),
    });
  }
  const menu = [
    ...(x.sound ? [x.music ? c.t('rules.ctl.menu.soundMusic', { sound, music }) : c.t('rules.ctl.menu.switch', { label: sound })] : x.music ? [c.t('rules.ctl.menu.switch', { label: music })] : []),
    ...(speeds.length ? [x.bonusSpeed ? c.t('rules.ctl.menu.speeds.scopes', { speeds: c.and(speeds) }) : c.and(speeds)] : []),
    ...(x.spacebar ? [c.t('rules.ctl.menu.spacebar', { label: c.t('spacebar_uc') })] : []),
    ...(x.history ? [c.t('rules.ctl.menu.history', { label: c.t('history') })] : []),
    c.t('rules.ctl.menu.info', { label: c.t('info_uc') }),
    ...(x.lobby ? [c.t('rules.ctl.menu.home', { label: c.t('home') })] : []),
  ];
  controls.push({ term: c.t('rules.term.menu'), text: c.t('rules.ctl.menu', { list: menu.join(semi) }).replace(/^./u, (first) => c.upper(first)) });
  if (x.spacebar) controls.push({ term: c.t('rules.term.spacebar'), text: c.t(x.slamStop ? 'rules.ctl.spacebar.stop' : 'rules.ctl.spacebar', { label: c.t('spacebar_uc') }) });
  if (x.bonusSkip) controls.push({ term: c.t('rules.term.skip'), text: c.t(x.spacebar ? 'rules.ctl.skip.spacebar' : 'rules.ctl.skip') });
  if (x.fullscreen) controls.push({ term: c.t('rules.term.fullscreen'), text: c.t('rules.ctl.fullscreen') });
  if (x.gamification) controls.push({ term: c.t('rules.term.promotions'), text: c.t('rules.ctl.promotions') });
  controls.push({ term: `${c.t('balance')}${comma}${c.t('win_uc')}`, text: c.t('rules.ctl.balance', { balance: c.t('balance'), win: c.t('win_uc') }) });
  rules.push({ kind: 'heading', id: 'r-controls-h', text: c.t('rules.controls') });
  rules.push({ kind: 'kv', id: 'r-controls', covers: ['controls'], items: controls });
  if (extraRules?.length) rules.push(...extraRules);
  rules.push({ kind: 'heading', id: 'r-legal-h', text: c.t('rules.general') });
  // The disclaimer in the same language as the rest: the operator's own, the game's under
  // `rules.disclaimer` (a language the kit does not ship), else the kit's.
  rules.push({ kind: 'legal', id: 'r-legal', text: disclaimer?.trim() || (c.has('rules.disclaimer') ? c.t('rules.disclaimer') : disclaimerFor(c.language)) });

  return { rules };
}
